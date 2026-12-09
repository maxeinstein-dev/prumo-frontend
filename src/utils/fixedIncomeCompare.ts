import { investTx } from './investTexts';
import type { CentsFormatter } from './homeMobile';
import { indexerText, parseDecimal, type Indexer } from './investments';
import { dayMonthYear, appLocale } from './locale';

/**
 * P29 L18: the comparator of fixed-income offers (specs/investimentos-carteira-fase2.md section 8b), in a sheet opened
 * from "Nova posição". The user types two or three offers; POST /investments/fixed-income/compare answers the gross, the
 * tax and the net at the maturity of each at today's CDI and IPCA. The screen only shows it. Arithmetic, not advice.
 */

export type OfferProduct = 'CDB' | 'LCA' | 'LCI';
export const OFFER_PRODUCTS: readonly OfferProduct[] = ['CDB', 'LCA', 'LCI'];

export interface OfferForm {
  product: OfferProduct;
  indexer: Indexer;
  rateText: string;
  monthsText: string;
  amountCents: number;
}

export const emptyOffer = (product: OfferProduct = 'CDB'): OfferForm => ({ product, indexer: 'CDI', rateText: '', monthsText: '24', amountCents: 100000 });

export type OfferErrors = Partial<Record<'rate' | 'months' | 'amount', string>>;

export interface OfferBody {
  product: OfferProduct;
  indexer: Indexer;
  rate: number;
  days: number;
  amount: number;
}

/** Months to days by 365 / 12 a month: 24 months = 730 days. */
const monthsToDays = (months: number): number => Math.round((months * 365) / 12);

/** Two or three offers, each with a rate, a term of 1 to 600 months and an amount; errors by offer, in order. */
export function offersBody(forms: readonly OfferForm[]): { ok: true; body: { offers: OfferBody[] } } | { ok: false; errors: OfferErrors[] } {
  const errors: OfferErrors[] = forms.map(() => ({}));
  const offers: OfferBody[] = [];
  forms.forEach((f, i) => {
    const rate = parseDecimal(f.rateText, 4);
    const months = /^\s*\d+\s*$/.test(f.monthsText) ? Number(f.monthsText) : NaN;
    if (rate === null || rate <= 0) errors[i]!.rate = investTx('invEnterRate');
    if (!Number.isInteger(months) || months < 1 || months > 600) errors[i]!.months = investTx('invTermRange');
    if (!(f.amountCents > 0)) errors[i]!.amount = investTx('invEnterValue');
    if (Object.keys(errors[i]!).length === 0) offers.push({ product: f.product, indexer: f.indexer, rate: rate!, days: monthsToDays(months), amount: f.amountCents / 100 });
  });
  if (forms.length < 2 || forms.length > 3 || errors.some((e) => Object.keys(e).length > 0)) return { ok: false, errors };
  return { ok: true, body: { offers } };
}

export interface OfferResult {
  product: OfferProduct;
  indexer: Indexer;
  rate: number;
  days: number;
  amountCents: number;
  maturityDate: string;
  grossCents: number;
  taxCents: number;
  netCents: number;
  equivalentCdiPct: number | null;
}

export interface ComparisonData {
  available: boolean;
  offers: OfferResult[];
  bestIndex: number | null;
  cdiDate: string | null;
  ipca12mPct: number | null;
}

/** "2 anos", "18 meses", "10 dias". */
export function termText(days: number): string {
  if (days >= 365 && days % 365 === 0) return days === 365 ? investTx('invOneYear') : investTx('invYearsCount', { count: days / 365 });
  const months = Math.round((days * 12) / 365);
  if (days >= 28 && Math.abs(monthsToDays(months) - days) <= 1) return months === 1 ? investTx('invOneMonth') : investTx('invMonthsCount', { count: months });
  return days === 1 ? investTx('invOneDay') : investTx('invDaysCount', { count: days });
}

const dayText = (day: string): string => `${dayMonthYear(day)}`;
const pctText = (pct: number): string => pct.toLocaleString(appLocale(), { maximumFractionDigits: 1 });

/** The offers side by side: net at the maturity, the tax (or "isenta" and its CDB equivalent) and the one that yields more. */
export function comparisonView(data: ComparisonData, money: CentsFormatter) {
  if (!data.available) return { rows: [], note: investTx('invNoIndexesSaved') };
  const rows = data.offers.map((o, i) => {
    const rate = indexerText(o.indexer, o.rate).replace(/^Prefixado /, 'prefixado ');
    const exempt = o.product !== 'CDB';
    const extra = exempt
      ? investTx('invExemptEq', { eq: o.equivalentCdiPct !== null ? investTx('invEquivalentCdb', { pct: pctText(o.equivalentCdiPct) }) : '' })
      : `IR ${money(o.taxCents)}`;
    return {
      title: `${o.product} ${rate} · ${termText(o.days)}`,
      detail: investTx('invNetAtMaturityLine', { amount: money(o.amountCents), extra: extra }),
      value: money(o.netCents),
      best: data.offers.length > 1 && i === data.bestIndex,
    };
  });
  const since = data.cdiDate ? investTx('invCdiKept', { date: dayText(data.cdiDate) }) : '';
  return { rows, note: investTx('invNotRecommendation', { since: since }) };
}
