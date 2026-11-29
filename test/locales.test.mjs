import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { LANGUAGES, en } from '../dist/renderer/ui/i18n.js';
import { LOCALES } from '../dist/renderer/ui/locales.js';

const keys = Object.keys(en);
const placeholders = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');

// Strings that are legitimately identical in many languages (names, units, acronyms).
// Strings added in 1.2.0. A language may leave them out: the app then shows the English text (see t() in i18n.ts).
// Once a language does translate one, it must still be complete, keep its {placeholders} and not be empty.
const FALLBACK_OK = () => false; // every language is complete: a new English string needs all translations

const MAY_MATCH_ENGLISH = new Set(['app.name', 'assets.change', 'settings.ok', 'settings.privacy', 'nav.staking', 'assets.tokens', 'dash.stablecoins', 'dash.staked', 'assets.staked']);

describe('translations', () => {
  it('offers exactly the languages that have a translation file', () => {
    const offered = LANGUAGES.map((l) => l.code).filter((c) => c !== 'en').sort();
    assert.deepEqual(offered, Object.keys(LOCALES).sort());
  });

  for (const [code, dict] of Object.entries(LOCALES)) {
    it(`${code}: has every key, no extras, no empty values`, () => {
      const missing = keys.filter((k) => !(k in dict) && !FALLBACK_OK(k));
      const extra = Object.keys(dict).filter((k) => !(k in en));
      assert.deepEqual(missing, [], `missing keys in ${code}`);
      assert.deepEqual(extra, [], `unknown keys in ${code}`);
      for (const k of keys.filter((x) => x in dict)) {
        assert.equal(typeof dict[k], 'string', `${code}.${k}`);
        assert.ok(dict[k].trim().length > 0, `${code}.${k} is empty`);
        assert.equal(dict[k], dict[k].trim(), `${code}.${k} has stray whitespace`);
      }
    });

    it(`${code}: keeps every {placeholder}`, () => {
      for (const k of keys.filter((x) => x in dict)) assert.equal(placeholders(dict[k]), placeholders(en[k]), `${code}.${k}: "${dict[k]}" vs "${en[k]}"`);
    });

    it(`${code}: is really translated, not copied English`, () => {
      const same = keys.filter((k) => k in dict && dict[k] === en[k] && !MAY_MATCH_ENGLISH.has(k));
      assert.ok(same.length <= 12, `${code} leaves ${same.length} strings in English: ${same.slice(0, 8).join(', ')}`);
    });

    it(`${code}: protects brand names and technical terms`, () => {
      assert.ok(dict['app.name'] === 'Holdsight');
      assert.ok(dict['staking.emptyText'].includes('stETH') && dict['staking.emptyText'].includes('JitoSOL'));
      assert.ok(dict['empty.text'].includes('Holdsight') && dict['empty.text'].includes('Ethereum'));
      assert.ok(dict['wallets.addressPlaceholder'].includes('0x…'));
    });
  }
});
