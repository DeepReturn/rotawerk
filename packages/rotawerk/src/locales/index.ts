import type { Finding, Shortage } from '../check.js';
import { toHours, toTime } from '../dates.js';
import { de } from './de.js';
import { en, type Messages } from './en.js';
import { fr } from './fr.js';
import { it } from './it.js';

export type { Messages } from './en.js';
export const locales: Record<string, Messages> = { en, de, fr, it };
export const messagesFor = (language: string): Messages => (Object.hasOwn(locales, language) ? locales[language]! : en);

const fill = (text: string, a = 0, b = 0): string =>
  text.replace(/\{([ab])(?::([ht]))?\}/g, (_, key: string, kind?: string) => {
    const v = key === 'a' ? a : b;
    return kind === 'h' ? toHours(v) : kind === 't' ? toTime(v) : String(v);
  });
export const explain = (f: Pick<Finding, 'rule' | 'a' | 'b'>, language: string): string => fill(messagesFor(language).rules[f.rule], f.a, f.b);
export const explainShortage = (s: Shortage, language: string): string => fill(messagesFor(language).shortage[s.kind], s.needed, s.possible);
