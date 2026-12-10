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

const DAY_KEY = /^(\d{4})-(\d{2})-(\d{2})/;

/** 'YYYY-MM-DD' (or an ISO timestamp, by its date part) as day and month in the language in effect: '10/12' in
 *  Portuguese, '12/10' in English; '' for anything else. Cut from the string, so no time zone shift. */
export function dayMonth(day: string | null | undefined): string {
  const m = DAY_KEY.exec(day ?? '');
  if (!m) return '';
  return appLocale() === 'en-US' ? `${m[2]}/${m[3]}` : `${m[3]}/${m[2]}`;
}

/** The same with the year: '10/12/2026' in Portuguese, '12/10/2026' in English; '' for anything else. */
export function dayMonthYear(day: string | null | undefined): string {
  const m = DAY_KEY.exec(day ?? '');
  if (!m) return '';
  return appLocale() === 'en-US' ? `${m[2]}/${m[3]}/${m[1]}` : `${m[3]}/${m[2]}/${m[1]}`;
}

/**
 * Cents as plain money text in the language in effect, without Intl (messages and tests stay byte-stable: a plain
 * space, never a no-break one): 'R$ 1.234,56' in Portuguese, 'R$1,234.56' in English. The minus goes before 'R$'.
 */
export function moneyPlain(cents: number, locale: AppLocale = appLocale()): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(Math.round(cents));
  const [group, decimal, prefix] = locale === 'en-US' ? [',', '.', 'R$'] : ['.', ',', 'R$ '];
  const int = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, group);
  return `${sign}${prefix}${int}${decimal}${String(abs % 100).padStart(2, '0')}`;
}

/** A number shown as text with the decimal mark of the language ('33,5' or '33.5'), as many decimals as it has. */
export function decimalText(value: number, locale: AppLocale = appLocale()): string {
  const text = String(value);
  return locale === 'en-US' ? text : text.replace('.', ',');
}

/**
 * A percentage as text with the decimal mark of the language, one decimal by default: '118,8%' in Portuguese, '118.8%'
 * in English. Not a finite number reads as zero. Screens use this, never `toFixed(1)` followed by '%' (which prints
 * the dot in Portuguese; tests/t148 guards it).
 */
export function percentLabel(value: number, locale: AppLocale = appLocale(), decimals = 1): string {
  const fixed = (Number.isFinite(value) ? value : 0).toFixed(decimals);
  return `${locale === 'en-US' ? fixed : fixed.replace('.', ',')}%`;
}

/**
 * A number typed by the user, read in the language in effect: '1.000,50' in Portuguese, '1,000.50' in English.
 * Accepts 'R$', spaces and a leading minus. With both separators, the last one is the decimal (so '1.000,50' also
 * reads in English). With one kind: repeated, it groups thousands; once, it is the language's decimal mark, or the
 * thousands mark only when followed by exactly three digits ('1.000' in Portuguese, '1,000' in English); otherwise it
 * is a decimal ('13,7' reads as 13.7 in English too). null for empty or malformed text.
 */
export function parseDecimalInput(text: string | null | undefined, locale: AppLocale = appLocale()): number | null {
  return readDecimal(text, locale, false)?.value ?? null;
}

interface DecimalRead {
  value: number;
  /** Digits after the decimal mark, as the text was read ('1.000' in Portuguese has none: it is a thousand). */
  decimals: number;
  negative: boolean;
  hadCurrency: boolean;
  /** The digits and marks as typed, without sign, R$ or spaces. */
  body: string;
  /** The number as plain digits with '.' as the decimal mark, keeping the decimals as typed ('13,70' -> '13.70'). */
  normalized: string;
}

function readDecimal(text: string | null | undefined, locale: AppLocale, money: boolean): DecimalRead | null {
  const original = String(text ?? '');
  const cleaned = original.replace(/R\$/gi, '').replace(/\s/g, '');
  const m = /^(-?)([\d.,]+)$/.exec(cleaned);
  if (!m || !/\d/.test(m[2])) return null;
  const [, sign, body] = m;
  const decimalMark = locale === 'en-US' ? '.' : ',';
  const count = (ch: string) => body.split(ch).length - 1;
  const grouped = (intPart: string, sep: string) =>
    new RegExp(`^\\d{1,3}(\\${sep}\\d{3})+$`).test(intPart) || /^\d+$/.test(intPart);
  let normalized: string;
  if (count('.') > 0 && count(',') > 0) {
    const dec = body.lastIndexOf('.') > body.lastIndexOf(',') ? '.' : ',';
    const sep = dec === '.' ? ',' : '.';
    if (count(dec) !== 1) return null;
    const [intPart, frac] = body.split(dec);
    if (!grouped(intPart, sep) || !/^\d+$/.test(frac)) return null;
    normalized = `${intPart.split(sep).join('')}.${frac}`;
  } else if (count('.') > 0 || count(',') > 0) {
    const ch = count('.') > 0 ? '.' : ',';
    if (count(ch) > 1) {
      if (!grouped(body, ch) || /^\d+$/.test(body)) return null;
      normalized = body.split(ch).join('');
    } else if ((money || ch !== decimalMark) && new RegExp(`^\\d{1,3}\\${ch}\\d{3}$`).test(body)) {
      normalized = body.replace(ch, '');
    } else {
      const [intPart, frac] = body.split(ch);
      if (!/^\d*$/.test(intPart) || !/^\d+$/.test(frac)) return null;
      normalized = `${intPart || '0'}.${frac}`;
    }
  } else {
    normalized = body;
  }
  const value = Number(`${sign}${normalized}`);
  if (!Number.isFinite(value)) return null;
  return { value, decimals: normalized.split('.')[1]?.length ?? 0, negative: sign === '-', hadCurrency: /R\$/i.test(original), body, normalized };
}

export interface TypedNumberOptions {
  locale?: AppLocale;
  /** Money rule, set by parseMoneyInput: one separator and exactly three digits after it is always thousands. */
  money?: boolean;
  /** Refuse more than this many decimals as typed (the amount fields take two). */
  maxDecimals?: number;
  /** Accept a leading minus (default: refused). */
  negative?: boolean;
  /** Accept 'R$' in the text (default: refused). */
  currency?: boolean;
  /** Only the language's own decimal mark: '1.5' is refused in Portuguese and '1,5' in English; the other mark may
   *  only group thousands ('1.500'). For fields that never took the other mark. */
  strict?: boolean;
}

/**
 * Money typed by the user: the language's reading (parseDecimalInput) with one rule more, because money has at most two
 * decimals: a single separator followed by exactly three digits is always thousands, in both languages ('1.000' and
 * '1,000' are 1000; '1,500' and '1.500' are 1500; '13,70' and '13.70' are 13.7). More than two decimals ('12,5000')
 * is refused. Percentages and quantities keep parseDecimalInput. Options as in parseTypedNumber.
 */
export function parseMoneyInput(text: string | null | undefined, options: Omit<TypedNumberOptions, 'money' | 'maxDecimals'> = {}): number | null {
  return parseTypedNumber(text, { ...options, money: true, maxDecimals: 2 });
}

/**
 * parseDecimalInput for the fields that do more than read a number: the same reading by language, but the text must
 * start with a digit ('.5' and ',5' are refused), a minus and 'R$' only when allowed, and at most `maxDecimals`
 * decimals as typed ('12,500' is three decimals, not a thousand). Each field keeps its own range and rounding.
 */
export function parseTypedNumber(text: string | null | undefined, options: TypedNumberOptions = {}): number | null {
  const locale = options.locale ?? appLocale();
  const read = readDecimal(text, locale, !!options.money);
  if (!read) return null;
  if (read.negative && !options.negative) return null;
  if (read.hadCurrency && !options.currency) return null;
  if (!/^\d/.test(read.body)) return null;
  if (options.maxDecimals !== undefined && read.decimals > options.maxDecimals) return null;
  if (options.strict) {
    const shape = locale === 'en-US' ? /^(\d{1,3}(,\d{3})+|\d+)(\.\d+)?$/ : /^(\d{1,3}(\.\d{3})+|\d+)(,\d+)?$/;
    if (!shape.test(read.body)) return null;
  }
  return read.value;
}

/** A typed amount with a minus and loose text allowed, for fields that clamp it themselves: 0 for empty or not a number. */
export function parseAmountOrZero(text: string | null | undefined, locale: AppLocale = appLocale()): number {
  return readDecimal(String(text ?? '').replace(/[^\d,.-]/g, ''), locale, true)?.value ?? 0;
}

/**
 * Text typed in a search box, as plain digits with '.' as the decimal mark ('1.000,5' -> '1000.5' in Portuguese,
 * '1,000.5' -> '1000.5' in English), keeping the decimals as typed and a trailing mark while the user is still typing
 * ('12,' -> '12.'). null when it is not a number.
 */
export function normalizeDecimalText(text: string | null | undefined, locale: AppLocale = appLocale(), money = false): string | null {
  const t = String(text ?? '').trim();
  const trailing = /[.,]$/.test(t);
  const read = readDecimal(trailing ? t.slice(0, -1) : t, locale, money);
  return read ? `${read.normalized}${trailing ? '.' : ''}` : null;
}
