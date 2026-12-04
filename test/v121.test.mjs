import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { PORTFOLIO_DROP_CHOICES, portfolioAlertStep } from '../dist/renderer/core/alerts.js';

describe('portfolio drop alert (1.2.1)', () => {
  it('stays quiet when it is switched off or there is no change number', () => {
    assert.deepEqual(portfolioAlertStep(-50, 0, false), { fire: false, fired: false });
    assert.deepEqual(portfolioAlertStep(null, 10, false), { fire: false, fired: false });
    assert.deepEqual(portfolioAlertStep(Number.NaN, 10, false), { fire: false, fired: false });
  });

  it('fires once when the drop reaches the limit', () => {
    assert.deepEqual(portfolioAlertStep(-4.9, 5, false), { fire: false, fired: false });
    assert.deepEqual(portfolioAlertStep(-5, 5, false), { fire: true, fired: true });
    assert.deepEqual(portfolioAlertStep(-8, 5, true), { fire: false, fired: true });
  });

  it('arms itself again only after a real recovery', () => {
    assert.deepEqual(portfolioAlertStep(-4, 5, true), { fire: false, fired: true });
    assert.deepEqual(portfolioAlertStep(-2.4, 5, true), { fire: false, fired: false });
    assert.deepEqual(portfolioAlertStep(-6, 5, false), { fire: true, fired: true });
  });

  it('only offers sensible limits', () => {
    assert.deepEqual(PORTFOLIO_DROP_CHOICES, [0, 5, 10, 15, 20, 30]);
  });
});
