/**
 * Income checked against Open Finance (P29 L11, specs/investimentos-carteira-fase2.md section 2). Pure presentation of
 * GET /open-finance/investments/income and of the answer of POST /open-finance/investments/income/launch: every number
 * comes from the server, in cents. Nothing here is launched without the user's tap.
 */
import { investTx } from './investTexts';
import { dayMonthYear } from './locale';

export interface MissingIncome {
  transactionId: string;
  positionId: string;
  label: string;
  /** 'YYYY-MM-DD' */
  date: string;
  amountCents: number;
}
export interface UnseenIncome {
  movementId: string;
  positionId: string;
  label: string;
  date: string;
  amountCents: number;
}
export interface UnrecognizedIncome {
  transactionId: string;
  date: string;
  amountCents: number;
  description: string;
}
export type IncomeCheckAccount =
  | { prumoAccountId: string; accountName: string; blocked: string }
  | { prumoAccountId: string; accountName: string; blocked: null; missing: MissingIncome[]; unseen: UnseenIncome[]; unrecognized: UnrecognizedIncome[] };
export interface IncomeCheckData {
  windowDays: number;
  accounts: IncomeCheckAccount[];
}
export interface LaunchAnswer {
  launched: MissingIncome[];
  skipped: Array<{ transactionId: string; reason: 'changed' | 'already' | 'closed' }>;
}

/** The check of the accounts the screen shows, joined. */
export interface IncomeCheckScope {
  /** Accounts Pluggy could read. */
  checked: number;
  blocked: string[];
  missing: MissingIncome[];
  unseen: UnseenIncome[];
  unrecognized: UnrecognizedIncome[];
}

const dayText = (day: string): string => `${dayMonthYear(day)}`;
const byDate = <T extends { date: string }>(a: T, b: T) => b.date.localeCompare(a.date);

/** Joins the accounts in scope; null when none of them has an Open Finance link (or the check did not come). */
export function incomeCheckScope(data: IncomeCheckData | undefined | null, accountIds: readonly string[]): IncomeCheckScope | null {
  const accounts = (data?.accounts ?? []).filter((a) => accountIds.includes(a.prumoAccountId));
  if (accounts.length === 0) return null;
  const scope: IncomeCheckScope = { checked: 0, blocked: [], missing: [], unseen: [], unrecognized: [] };
  for (const a of accounts) {
    if (a.blocked !== null) {
      scope.blocked.push(a.blocked);
      continue;
    }
    scope.checked += 1;
    scope.missing.push(...a.missing);
    scope.unseen.push(...a.unseen);
    scope.unrecognized.push(...a.unrecognized);
  }
  scope.missing.sort(byDate);
  scope.unseen.sort(byDate);
  scope.unrecognized.sort(byDate);
  return scope;
}

const plural = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n} ${many}`);

/**
 * The strip over the Carteira (it takes the place of the 45-day notice of L6): what the bank shows and Prumo does not,
 * with "Conferir". The 45-day notice stays only when Pluggy could not check (out, blocked or no link).
 */
export function incomeStrip(scope: IncomeCheckScope | null, notice: string | null): { text: string; canCheck: boolean } | null {
  if (!scope || scope.checked === 0) return notice ? { text: notice, canCheck: false } : null;
  if (scope.missing.length > 0) return { text: plural(scope.missing.length, investTx('invIncomeMissingOneWord'), investTx('invIncomeMissingManyWord')), canCheck: true };
  if (scope.unseen.length > 0) return { text: plural(scope.unseen.length, investTx('invIncomeUnseenOne'), investTx('invIncomeUnseenMany')), canCheck: true };
  if (scope.unrecognized.length > 0) return { text: plural(scope.unrecognized.length, investTx('invIncomeUnrecOne'), investTx('invIncomeUnrecMany')), canCheck: true };
  return null;
}

export interface SheetRow {
  id: string;
  title: string;
  detail: string;
  amount: string;
}

export function incomeSheetRows(scope: IncomeCheckScope, money: (cents: number) => string): { missing: SheetRow[]; unseen: SheetRow[]; unrecognized: SheetRow[] } {
  return {
    missing: scope.missing.map((m) => ({ id: m.transactionId, title: m.label, detail: investTx('invPaidOnSeen', { date: dayText(m.date) }), amount: money(m.amountCents) })),
    unseen: scope.unseen.map((m) => ({ id: m.movementId, title: m.label, detail: investTx('invRecordedOnDouble', { date: dayText(m.date) }), amount: money(m.amountCents) })),
    unrecognized: scope.unrecognized.map((m) => ({
      id: m.transactionId,
      title: m.description,
      detail: investTx('invPaidNoAsset', { date: dayText(m.date) }),
      amount: money(m.amountCents),
    })),
  };
}

/** "Lançar todos": what will be launched (fund, date, value) and the total, shown before "Confirmar". */
export function launchAllConfirmation(scope: IncomeCheckScope, money: (cents: number) => string) {
  const list = scope.missing;
  return {
    ids: list.map((m) => m.transactionId),
    lines: list.map((m) => ({ id: m.transactionId, title: m.label, date: dayText(m.date), amount: money(m.amountCents) })),
    total: money(list.reduce((s, m) => s + m.amountCents, 0)),
    title: list.length === 1 ? investTx('invRecordOneIncome') : investTx('invRecordManyIncome', { count: list.length }),
  };
}

const SKIP_REASON: Record<LaunchAnswer['skipped'][number]['reason'], string> = {
  changed: investTx('invAlreadyOtherWay'),
  already: investTx('invAlreadyRecorded'),
  closed: investTx('invPositionEnded'),
};

/** The message after a launch: what was launched, and each item taken out of the list with why. */
export function launchOutcome(answer: LaunchAnswer, scope: IncomeCheckScope | null): { tone: 'success' | 'warning'; text: string } {
  const n = answer.launched.length;
  const done = n === 0 ? '' : n === 1 ? (answer.skipped.length === 0 ? investTx('invIncomeRecorded') : investTx('invOneIncomeRecorded')) : investTx('invManyIncomeRecorded', { n: n });
  if (answer.skipped.length === 0) return { tone: 'success', text: done };
  const known = new Map((scope?.missing ?? []).map((m) => [m.transactionId, m]));
  const skipped = answer.skipped.map((s) => {
    const m = known.get(s.transactionId);
    const who = m ? `${m.label} (${dayText(m.date)})` : investTx('invOneIncome');
    return investTx('invLeftList', { who: who, reason: SKIP_REASON[s.reason] });
  });
  return { tone: 'warning', text: [done, ...skipped].filter(Boolean).join(' ') };
}
