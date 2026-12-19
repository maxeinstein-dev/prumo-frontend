/**
 * P48 ticket 07: "Lançar a partir deste" on the next occurrence of a recurrence in the Fluxo. GET /dashboard/cash-flow
 * sends `launch` only on that event; the button opens the usual form (TransactionModal, through its prefill) filled with
 * the forecast, and saving sends `occurrenceOf` so the server links the entry and moves the recurrence on in one go.
 * P48 ticket 08: the same on a 13th, vacation or FGTS birthday withdrawal of an employment (`launch.kind === 'payroll'`):
 * saving sends `payrollEvent` so the server marks the entry as covering that event (the forecast leaves the Fluxo).
 * No React here, so tests/t187_lancar_da_recorrencia.mts and t205_lancar_da_renda.mts run it under tsx (LAUNCH_MODULE
 * points them at a mutated copy).
 */
import { appTx } from './appTexts';
import type { CashFlowEvent, CashFlowLaunch } from './cashFlow';
import { monthKeyOf } from './referenceMonth';

/** What POST /transactions receives to make the entry that occurrence. */
export interface OccurrenceOf {
  recurringId: string;
  /** 'YYYY-MM-DD' of the occurrence: the server refuses (409) when the recurrence already moved past it. */
  dueDate: string;
}

/** What POST /transactions receives to make the entry cover an event of an employment (P48 08). */
export interface PayrollEventRef {
  employmentId: string;
  /** vacation:<id>, thirteenth:<year>:<1|2> or fgts_birthday:<year>: the server refuses (409) a second entry for it. */
  key: string;
}

/** The values the form opens with: `occurrenceOf` for a recurrence, `payrollEvent` and `competenceMonth` for an event of an employment. */
export interface LaunchPrefill {
  type: 'INCOME' | 'EXPENSE';
  amount: number;
  description: string;
  category: string;
  accountId: string;
  date: Date;
  occurrenceOf?: OccurrenceOf;
  payrollEvent?: PayrollEventRef;
  /** 'YYYY-MM' of the event: the reference month when the entry is dated in another month (see launchReference). */
  competenceMonth?: string;
}

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const filled = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '';

/**
 * The `launch` of an event when it is one this build knows (a recurrence, with an id, a day, income or expense and a
 * positive amount); null otherwise, so an older server, an invoice or the following occurrence never show the button.
 */
export function launchOf(event: Pick<CashFlowEvent, 'launch'> | null | undefined): CashFlowLaunch | null {
  const launch = event?.launch;
  if (!launch || typeof launch !== 'object') return null;
  if (launch.kind === 'recurrence') {
    if (!filled(launch.recurringId)) return null;
    if (launch.type !== 'INCOME' && launch.type !== 'EXPENSE') return null;
  } else if (launch.kind === 'payroll') {
    // P48 08: an event of an employment is always an income
    if (!filled(launch.employmentId) || !filled(launch.eventKey) || launch.type !== 'INCOME') return null;
  } else {
    return null;
  }
  if (!filled(launch.accountId)) return null;
  if (typeof launch.dueDate !== 'string' || !DAY_RE.test(launch.dueDate)) return null;
  if (typeof launch.amount !== 'number' || !Number.isFinite(launch.amount) || launch.amount <= 0) return null;
  return launch;
}

/** 'YYYY-MM-DD' as a local Date at midnight (the form works with local days). */
const localDay = (key: string): Date => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
};

/**
 * The form's values: type, account, category, description and amount forecast; the date is the forecast one when it is
 * today or already passed, else today ("Pago" then follows the rule of the future date the form already has).
 */
export function launchPrefill(launch: CashFlowLaunch, todayKey: string): LaunchPrefill {
  const day = launch.dueDate <= todayKey ? launch.dueDate : todayKey;
  const base = {
    type: launch.type,
    amount: launch.amount,
    description: launch.description ?? '',
    category: launch.categoryName ?? '',
    accountId: launch.accountId,
    date: localDay(day),
  };
  if (launch.kind === 'payroll') {
    return { ...base, payrollEvent: { employmentId: launch.employmentId, key: launch.eventKey }, competenceMonth: launch.dueDate.slice(0, 7) };
  }
  return { ...base, occurrenceOf: { recurringId: launch.recurringId, dueDate: launch.dueDate } };
}

/**
 * P48 08 (user's decision, 18/12/2026): an entry covering an event dated in another month than the event's comes with the
 * reference month filled with the event's month (editable); in the same month it stays off. Null without an event month
 * (a recurrence): the form keeps its usual rule.
 */
export function launchReference(eventMonth: string | undefined, date: Date): { enabled: boolean; month: string } | null {
  if (!eventMonth) return null;
  return { enabled: monthKeyOf(date) !== eventMonth, month: eventMonth };
}

/** The name of the event an entry covers, from its key (the "Cobre" line of the entry); null for a key this build does not know. */
export function payrollEventLabel(key: string | null | undefined): string | null {
  if (typeof key !== 'string') return null;
  if (/^vacation:./.test(key)) return appTx('appPayrollEventVacation');
  const thirteenth = /^thirteenth:\d{4}:([12])$/.exec(key);
  if (thirteenth) return appTx('appPayrollEventThirteenth', { n: thirteenth[1] });
  if (/^fgts_birthday:\d{4}$/.test(key)) return appTx('appPayrollEventFgts');
  return null;
}
