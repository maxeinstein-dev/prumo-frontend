/**
 * Proventos e rendimentos (GET /investments/income): pure helpers of the sheet that shows, for the last 3, 6 or 12
 * months, the income of the assets and the yield of the accounts, month by month and by asset. Every number comes
 * from the server in cents; here only the window, the shares and the labels are made.
 */
import { investMonthLong, investMonthShort, investTx } from './investTexts';
import type { CentsFormatter } from './homeMobile';

export interface IncomeSummaryAsset { positionId: string | null; ticker: string | null; name: string; amountCents: number }
export interface IncomeSummaryAccount { accountId: string; name: string; amountCents: number }
export interface IncomeSummaryMonth {
  month: string;
  totalCents: number;
  accountYieldCents: number;
  assetsCents: number;
  assets: IncomeSummaryAsset[];
  accounts: IncomeSummaryAccount[];
}
export interface IncomeSummaryData {
  from: string;
  months: number;
  byMonth: IncomeSummaryMonth[];
  totals: { totalCents: number; accountYieldCents: number; assetsCents: number; assets: IncomeSummaryAsset[]; accounts: IncomeSummaryAccount[] };
}

export const INCOME_SUMMARY_PERIODS = [3, 6, 12] as const;
export const INCOME_SUMMARY_DEFAULT = 12;

/** The first month ("YYYY-MM") of a window of `months` months that ends in the month of `today` ("YYYY-MM-DD"). */
export function incomeSummaryFrom(today: string, months: number): string {
  const index = Number(today.slice(0, 4)) * 12 + (Number(today.slice(5, 7)) - 1) - (months - 1);
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}

const monthTitle = (month: string): string => `${investMonthLong(Number(month.slice(5, 7)) - 1) ?? month} ${month.slice(0, 4)}`;
const monthLongText = (month: string): string => investTx('invMonthYearLong', { month: investMonthLong(Number(month.slice(5, 7)) - 1) ?? month, year: month.slice(0, 4) });

const assetLabel = (a: IncomeSummaryAsset): string => a.ticker ?? a.name;

/** What the sheet draws. `selected` is a month "YYYY-MM"; outside the window (or null) the last month with value. */
export function incomeSummaryView(d: IncomeSummaryData, selected: string | null, money: CentsFormatter) {
  const months = d.byMonth;
  const top = Math.max(0, ...months.map((m) => m.totalCents));
  const lastWithValue = [...months].reverse().find((m) => m.totalCents > 0) ?? months[months.length - 1];
  const chosen = months.find((m) => m.month === selected) ?? lastWithValue;
  const pct = (c: number): number => (top > 0 ? Math.round((c / top) * 100) : 0);
  const bars = months.map((m) => {
    const assetsPct = pct(m.assetsCents);
    // the account part takes what is left of the month's own height, so the two add up to the month's bar
    const accountPct = m.totalCents > 0 ? Math.max(0, pct(m.totalCents) - assetsPct) : 0;
    return { month: m.month, label: investMonthShort(Number(m.month.slice(5, 7))), title: monthTitle(m.month), totalCents: m.totalCents, assetsPct, accountPct, selected: m.month === chosen?.month };
  });
  const total = d.totals.totalCents;
  const rowsAll = [
    ...d.totals.assets.map((a) => ({ kind: 'asset' as const, label: assetLabel(a), name: a.ticker ? a.name : null, cents: a.amountCents })),
    ...d.totals.accounts.map((a) => ({ kind: 'account' as const, label: a.name, name: null, cents: a.amountCents })),
  ].sort((a, b) => b.cents - a.cents || a.label.localeCompare(b.label));
  const maxRow = rowsAll[0]?.cents ?? 0;
  const ranking = rowsAll.map((r) => ({
    kind: r.kind,
    label: r.label,
    name: r.name,
    amount: money(r.cents),
    sharePct: total > 0 ? Math.round((r.cents / total) * 100) : 0,
    barPct: maxRow > 0 ? Math.round((r.cents / maxRow) * 100) : 0,
  }));
  const detail = chosen
    ? {
        title: investTx('invEarnMonthDetail', { month: monthLongText(chosen.month) }),
        total: money(chosen.totalCents),
        assets: [...chosen.assets].sort((a, b) => b.amountCents - a.amountCents).map((a) => ({ label: assetLabel(a), name: a.ticker ? a.name : null, amount: money(a.amountCents) })),
        accounts: [...chosen.accounts].sort((a, b) => b.amountCents - a.amountCents).map((a) => ({ label: a.name, amount: money(a.amountCents) })),
        empty: chosen.totalCents === 0 ? investTx('invEarnNoneInMonth', { month: monthLongText(chosen.month) }) : null,
      }
    : null;
  return {
    empty: total === 0,
    total: money(total),
    average: money(Math.round(total / Math.max(1, d.months))),
    assets: money(d.totals.assetsCents),
    account: money(d.totals.accountYieldCents),
    bars,
    chosenMonth: chosen?.month ?? null,
    ranking,
    detail,
  };
}
