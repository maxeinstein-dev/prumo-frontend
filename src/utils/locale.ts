/**
 * The language of the app (specs/estudo-ingles.md). What the person picked in the selector wins; with no choice, the
 * browser decides (pt* → Portuguese, anything else → English); with nothing at all, Portuguese. Pure apart from
 * `currentLocale`, which reads the browser (tests/t113_idioma.mts).
 */

export const SUPPORTED_LOCALES = ['pt-BR', 'en-US'] as const;
export type AppLocale = (typeof SUPPORTED_LOCALES)[number];

/** localStorage key holding the choice made in the selector. */
export const LOCALE_STORAGE_KEY = 'prumo_locale';

export function isAppLocale(value: unknown): value is AppLocale {
  return typeof value === 'string' && (SUPPORTED_LOCALES as readonly string[]).includes(value);
}

export function resolveLocale(input: { saved: string | null | undefined; browser: readonly string[] }): AppLocale {
  if (isAppLocale(input.saved)) return input.saved;
  const first = input.browser.find((l) => typeof l === 'string' && l.trim() !== '');
  if (!first) return 'pt-BR';
  return first.toLowerCase().startsWith('pt') ? 'pt-BR' : 'en-US';
}

/** The language in effect now, from the saved choice and the browser. */
export function currentLocale(): AppLocale {
  if (typeof window === 'undefined') return 'pt-BR';
  let saved: string | null = null;
  try {
    saved = window.localStorage.getItem(LOCALE_STORAGE_KEY);
  } catch {
    saved = null;
  }
  const nav = window.navigator;
  const browser = nav ? (nav.languages && nav.languages.length > 0 ? nav.languages : [nav.language]) : [];
  return resolveLocale({ saved, browser });
}

let active: AppLocale | null = null;

/** Called by I18nProvider whenever the language changes, so code outside React formats in the same language. */
export function setActiveLocale(locale: AppLocale): void {
  active = locale;
}

/** The language to format money, numbers and dates in (phase 2): the provider's, else the saved choice or browser. */
export function appLocale(): AppLocale {
  return active ?? currentLocale();
}
