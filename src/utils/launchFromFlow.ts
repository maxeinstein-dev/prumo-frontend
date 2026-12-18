/**
 * P48 ticket 07: "Lançar a partir deste" on the next occurrence of a recurrence in the Fluxo. GET /dashboard/cash-flow
 * sends `launch` only on that event; the button opens the usual form (TransactionModal, through its prefill) filled with
 * the forecast, and saving sends `occurrenceOf` so the server links the entry and moves the recurrence on in one go.
 * No React here, so tests/t187_lancar_da_recorrencia.mts runs it under tsx (LAUNCH_MODULE points it at a mutated copy).
 */
import type { CashFlowEvent, CashFlowLaunch } from './cashFlow';

/** What POST /transactions receives to make the entry that occurrence. */
export interface OccurrenceOf {
  recurringId: string;
  /** 'YYYY-MM-DD' of the occurrence: the server refuses (409) when the recurrence already moved past it. */
  dueDate: string;
}

/** The values the form opens with. */
export interface LaunchPrefill {
  type: 'INCOME' | 'EXPENSE';
  amount: number;
  description: string;
  category: string;
  accountId: string;
  date: Date;
  occurrenceOf: OccurrenceOf;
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
  if (launch.kind !== 'recurrence') return null;
  if (!filled(launch.recurringId) || !filled(launch.accountId)) return null;
  if (typeof launch.dueDate !== 'string' || !DAY_RE.test(launch.dueDate)) return null;
  if (launch.type !== 'INCOME' && launch.type !== 'EXPENSE') return null;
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
  return {
    type: launch.type,
    amount: launch.amount,
    description: launch.description ?? '',
    category: launch.categoryName ?? '',
    accountId: launch.accountId,
    date: localDay(day),
    occurrenceOf: { recurringId: launch.recurringId, dueDate: launch.dueDate },
  };
}
