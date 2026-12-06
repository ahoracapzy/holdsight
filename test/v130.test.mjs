import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';

import { buildDigest, digestDue } from '../dist/renderer/core/digest.js';
import { evaluateGoals, isGoal, sanitizeGoals } from '../dist/renderer/core/goals.js';
import { dataHealth } from '../dist/renderer/core/health.js';
import { DATA_SOURCES, sourceOfHost } from '../dist/renderer/core/privacy.js';
import { annualVolatility, betaTo, bestWorstDay, concentration, constantHoldingsSeries, correlationTo, dailyReturns, maxDrawdown, riskSummary, stressImpact, totalReturnPct } from '../dist/renderer/core/risk.js';

const require = createRequire(import.meta.url);
const { ALLOWED_HOSTS } = require('../electron/security.cjs');

const pts = (prices) => prices.map((price, i) => ({ t: i * 86400000, price }));

describe('risk numbers (1.3.0)', () => {
  it('prices today\'s holdings over the past days, aligned from the latest day', () => {
    const v = constantHoldingsSeries([{ amount: 2, points: pts([1, 2, 3, 4, 5, 6, 7, 8]) }, { amount: 1, points: pts([10, 10, 10, 10, 10, 10, 10]) }]);
    assert.deepEqual(v, [2 * 2 + 10, 2 * 3 + 10, 2 * 4 + 10, 2 * 5 + 10, 2 * 6 + 10, 2 * 7 + 10, 2 * 8 + 10]);
    assert.deepEqual(constantHoldingsSeries([{ amount: 1, points: pts([1, 2]) }]), [], 'too little data is left out');
    assert.deepEqual(constantHoldingsSeries([]), []);
  });

  it('daily returns skip days after a zero value', () => {
    assert.deepEqual(dailyReturns([100, 110, 99]).map((r) => Number(r.toFixed(4))), [0.1, -0.1]);
    assert.deepEqual(dailyReturns([0, 5, 10]), [1]);
  });

  it('drawdown is peak to later low, return is first to last', () => {
    assert.equal(maxDrawdown([100, 120, 90, 110]), -25);
    assert.equal(maxDrawdown([1, 2, 3]), 0);
    assert.equal(totalReturnPct([50, 75]), 50);
    assert.equal(totalReturnPct([0, 75]), null);
    const bw = bestWorstDay([0.05, -0.2, 0.01]);
    assert.equal(Number(bw.best.toFixed(6)), 5);
    assert.equal(Number(bw.worst.toFixed(6)), -20);
    assert.equal(bestWorstDay([]), null);
  });

  it('volatility needs data and is zero for a flat line', () => {
    assert.equal(annualVolatility([0.01, 0.02]), null);
    assert.equal(annualVolatility([0.01, 0.01, 0.01, 0.01, 0.01]), 0);
    assert.ok(annualVolatility([0.05, -0.05, 0.04, -0.04, 0.03, -0.03]) > 50);
  });

  it('beta and correlation against a benchmark', () => {
    const bench = [0.01, -0.02, 0.03, -0.01, 0.02, -0.03, 0.01, 0.02, -0.01, 0.015];
    const double = bench.map((r) => r * 2);
    assert.ok(Math.abs(betaTo(double, bench) - 2) < 1e-9);
    assert.ok(Math.abs(correlationTo(double, bench) - 1) < 1e-9);
    assert.equal(betaTo([0.1, 0.2], [0.1, 0.2]), null, 'fewer than 10 shared days');
    assert.equal(betaTo(bench, bench.map(() => 0)), null, 'a flat benchmark has no beta');
    assert.equal(stressImpact(1.5, -30), -45);
    assert.equal(stressImpact(5, -50), -100, 'never worse than -100%');
  });

  it('concentration', () => {
    const c = concentration([0.5, 0.5]);
    assert.equal(c.hhi, 0.5);
    assert.equal(c.effectiveCount, 2);
    assert.equal(c.top, 0.5);
    assert.equal(concentration([]).effectiveCount, 0);
  });

  it('summary puts it together', () => {
    const s = riskSummary([100, 110, 99, 120, 130, 125, 140]);
    assert.equal(s.days, 7);
    assert.equal(Number(s.returnPct.toFixed(6)), 40);
    assert.equal(Number(s.maxDrawdownPct.toFixed(6)), -10);
    assert.ok(s.volatilityPct > 0);
  });
});

describe('data health (1.3.0)', () => {
  const holding = (o) => ({ walletId: 'w', chainId: 'ethereum', kind: 'token', symbol: 'AAA', name: 'A', address: null, decimals: 18, amount: 1, priceKey: null, price: 1, value: 1, change24h: null, ...o });
  const snap = (o) => ({ fetchedAt: 1_000_000, totalUsd: 1, holdings: [holding({})], chains: [{ walletId: 'w', chainId: 'ethereum', ok: true, warnings: [], holdings: [] }], pricesIncomplete: false, ...o });

  it('good, warn, bad and unknown', () => {
    assert.equal(dataHealth(snap({}), 1_000_000 + 60_000).level, 'good');
    assert.equal(dataHealth(snap({}), 1_000_000 + 31 * 60_000).level, 'warn', 'old data');
    assert.equal(dataHealth(snap({ pricesIncomplete: true }), 1_000_000).level, 'warn');
    assert.equal(dataHealth(snap({ holdings: [holding({ price: null, value: null })] }), 1_000_000).level, 'warn');
    const bad = dataHealth(snap({ chains: [{ walletId: 'w', chainId: 'ethereum', ok: false, error: 'boom', warnings: [], holdings: [] }] }), 1_000_000);
    assert.equal(bad.level, 'bad');
    assert.equal(bad.failed, 1);
    const half = dataHealth(snap({ chains: [{ walletId: 'w', chainId: 'ethereum', ok: true, warnings: [], holdings: [] }, { walletId: 'w', chainId: 'base', ok: false, warnings: [], holdings: [] }] }), 1_000_000);
    assert.equal(half.level, 'warn');
    assert.equal(dataHealth(snap({ chains: [] }), 1_000_000).level, 'unknown', 'a saved copy has no per-network results');
  });

  it('manual holdings alone have no networks to check, but their prices still count', () => {
    const manual = (o) => snap({ chains: [], holdings: [holding({ chainId: 'manual', walletId: 'manual' })], ...o });
    const ok = dataHealth(manual({}), 1_000_000 + 60_000);
    assert.equal(ok.level, 'good');
    assert.equal(ok.manualOnly, true);
    assert.equal(dataHealth(manual({}), 1_000_000 + 31 * 60_000).level, 'warn', 'old prices');
    assert.equal(dataHealth(manual({ pricesIncomplete: true }), 1_000_000).level, 'warn');
    assert.equal(dataHealth(snap({ chains: [] }), 1_000_000).manualOnly, false, 'a wallet portfolio from the saved copy stays unknown');
  });

  it('lists unpriced holdings', () => {
    const h = dataHealth(snap({ holdings: [holding({ symbol: 'ZZZ', price: null, value: null }), holding({})] }), 1_000_000);
    assert.deepEqual(h.unpriced, [{ symbol: 'ZZZ', chainId: 'ethereum' }]);
  });
});

describe('privacy report (1.3.0)', () => {
  it('lists exactly the servers the desktop shell allows', () => {
    const listed = new Set(DATA_SOURCES.flatMap((s) => s.hosts).filter((h) => !h.startsWith('*.')));
    assert.deepEqual([...listed].sort(), [...ALLOWED_HOSTS].sort());
    assert.ok(DATA_SOURCES.some((s) => s.hosts.includes('*.blockscout.com')));
  });

  it('matches a contacted host to its source', () => {
    assert.equal(sourceOfHost('coins.llama.fi').id, 'prices');
    assert.equal(sourceOfHost('eth.blockscout.com').id, 'history');
    assert.equal(sourceOfHost('blockscout.com'), null);
    assert.equal(sourceOfHost('evil.example'), null);
    assert.equal(sourceOfHost('mempool.space').sees, 'address');
    assert.equal(sourceOfHost('coins.llama.fi').sees, 'coins');
  });
});

describe('goals (1.3.0)', () => {
  const holdings = [
    { symbol: 'BTC', amount: 0.5, value: 40000 },
    { symbol: 'btc', amount: 0.25, value: 20000 },
    { symbol: 'ETH', amount: 10, value: 30000 },
    { symbol: 'XYZ', amount: 5, value: null },
  ];
  const goal = (o) => ({ id: 'g1', kind: 'value', symbol: null, target: 100000, createdAt: 1, reachedAt: null, ...o });

  it('validates', () => {
    assert.ok(isGoal(goal({})));
    assert.ok(isGoal(goal({ kind: 'coin', symbol: 'BTC', target: 1 })));
    assert.ok(!isGoal(goal({ kind: 'coin', symbol: null })));
    assert.ok(!isGoal(goal({ kind: 'coin', symbol: 'bad symbol!' })));
    assert.ok(!isGoal(goal({ kind: 'value', symbol: 'BTC' })));
    assert.ok(!isGoal(goal({ target: 0 })));
    assert.ok(!isGoal(goal({ target: Number.NaN })));
    assert.ok(!isGoal(null));
    assert.equal(sanitizeGoals([goal({}), { junk: 1 }]).length, 1);
    assert.deepEqual(sanitizeGoals('nope'), []);
    assert.equal(sanitizeGoals(Array.from({ length: 50 }, (_, i) => goal({ id: `g${i}` }))).length, 20);
  });

  it('measures progress and remembers when a goal is reached', () => {
    const r = evaluateGoals([goal({}), goal({ id: 'g2', kind: 'coin', symbol: 'BTC', target: 0.5 }), goal({ id: 'g3', kind: 'coin', symbol: 'ETH', target: 20 })], holdings, 777);
    assert.equal(r.progress[0].current, 90000);
    assert.equal(r.progress[0].pct, 90);
    assert.equal(r.progress[1].current, 0.75);
    assert.equal(r.progress[1].pct, 100);
    assert.equal(r.progress[2].pct, 50);
    assert.deepEqual(r.newlyReached.map((g) => g.id), ['g2']);
    assert.equal(r.goals[1].reachedAt, 777);
    const again = evaluateGoals(r.goals, holdings, 999);
    assert.deepEqual(again.newlyReached, [], 'only announced once');
    assert.equal(again.goals[1].reachedAt, 777);
    const dropped = evaluateGoals(r.goals, [], 1000);
    assert.equal(dropped.progress[1].reached, true, 'stays reached when the value falls again');
  });
});

describe('weekly summary (1.3.0)', () => {
  const DAY = 86400000;
  const now = 100 * DAY;
  const holdings = [
    { symbol: 'BTC', amount: 1, value: 900, change24h: 2 },
    { symbol: 'DOGE', amount: 1, value: 90, change24h: -12 },
    { symbol: 'DUST', amount: 1, value: 1, change24h: 90 },
  ];

  it('compares with the point closest to 7 days ago', () => {
    const history = [{ t: now - 10 * DAY, v: 500 }, { t: now - 7.5 * DAY, v: 800 }, { t: now - 1 * DAY, v: 990 }];
    const d = buildDigest(holdings, history, now);
    assert.equal(Number(d.change7dPct.toFixed(2)), Number(((991 / 800 - 1) * 100).toFixed(2)));
    assert.deepEqual(d.top, { symbol: 'DOGE', movePct: -12 }, 'tiny holdings are ignored');
  });

  it('has no 7-day number without history close to that day', () => {
    assert.equal(buildDigest(holdings, [{ t: now - 1 * DAY, v: 900 }], now).change7dPct, null);
    assert.equal(buildDigest([], [], now).top, null);
  });

  it('is due after 7 days, never on the first run', () => {
    assert.equal(digestDue(true, 0, now), false);
    assert.equal(digestDue(true, now - 6 * DAY, now), false);
    assert.equal(digestDue(true, now - 7 * DAY, now), true);
    assert.equal(digestDue(false, now - 30 * DAY, now), false);
  });
});
