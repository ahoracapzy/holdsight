// Translations other than English. A key missing from a language falls back to English, but the unit test
// (test/locales.test.mjs) requires every language to be complete, so that never happens in a release.
// To add a language: create locales/<code>.ts, import it below and add a line to LANGUAGES in i18n.ts.

import type { TranslationKey } from './i18n.js';
import { ar } from './locales/ar.js';
import { de } from './locales/de.js';
import { es } from './locales/es.js';
import { fa } from './locales/fa.js';
import { fr } from './locales/fr.js';
import { hi } from './locales/hi.js';
import { id } from './locales/id.js';
import { it } from './locales/it.js';
import { ja } from './locales/ja.js';
import { ko } from './locales/ko.js';
import { nl } from './locales/nl.js';
import { pl } from './locales/pl.js';
import { pt } from './locales/pt.js';
import { ru } from './locales/ru.js';
import { tr } from './locales/tr.js';
import { uk } from './locales/uk.js';
import { vi } from './locales/vi.js';
import { zh } from './locales/zh.js';

export const LOCALES: Record<string, Partial<Record<TranslationKey, string>>> = { ar, de, es, fa, fr, hi, id, it, ja, ko, nl, pl, pt, ru, tr, uk, vi, zh };
