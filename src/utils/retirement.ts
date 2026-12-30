/**
 * The retirement goal defined by a monthly income (specs/tickets/aposentadoria-aporte-necessario): the form and the body of
 * the request, the sentence of the card, why the number changed, and the preview of an extra amount or another monthly
 * one. The numbers on the card come from the server (`retirement` of GET /savings-goals); the math here is only for what
 * is being typed, mirrored from the backend's savings-goals.retirement.ts, and nothing of it is saved.
 * Everything is in the money of today: a projection, never a promise nor a recommendation. No React.
 */
import { decimalText, parseTypedNumber } from './locale';
import type { GoalsTextKey } from './savingsGoalsTexts';

type Status = 'reached' | 'on_track' | 'contribute' | 'past_due';

/** `retirement` of GET /savings-goals, in money units. */
export interface GoalRetirement {
  /** As typed, in the money of `incomeMonth`. */
  monthlyIncome: number;
  incomeMonth: string;
  /** The same income in the money of today (IPCA). */
  incomeToday: number;
  realRatePct: number;
  targetAge: number | null;
  monthsLeft: number;
  status: Status;
  /** null when no month is left. */
  requiredMonthly: number | null;
  /** The number at the start of the month before; null on a goal created this month. */
  previous: RetirementPrevious | null;
  /** The new money of the last full months and the income it would give at the date. */
  pace: { months: number; average: number; incomeAtDate: number } | null;
  /** The goal to complete first. */
  priorityGoal: { id: string; name: string } | null;
}

export interface RetirementPrevious {
  month: string;
  requiredMonthly: number;
  change: number;
  direction: 'up' | 'down' | 'same';
  reason: 'nothing_kept' | 'taken_out' | 'kept' | 'kept_less' | 'assets' | null;
  contributed: number;
}

const MONTHS = 12;
const toCents = (amount: number): number => Math.round(amount * 100);

export const DEFAULT_REAL_RATE_PCT = 5;

/* ---------- preview math (mirrors the server) ---------- */

export function retirementTargetCents(incomeCents: number, realRatePct: number): number {
  return Math.round((incomeCents * MONTHS * 100) / realRatePct);
}

const growthOf = (realRatePct: number, months: number) => ({
  monthly: (1 + realRatePct / 100) ** (1 / MONTHS) - 1,
  growth: (1 + realRatePct / 100) ** (months / MONTHS),
});

export function retirementNumbers(p: { incomeCents: number; realRatePct: number; months: number; balanceCents: number }): { requiredCents: number | null; status: Status } {
  const targetCents = retirementTargetCents(p.incomeCents, p.realRatePct);
  if (p.balanceCents >= targetCents) return { requiredCents: 0, status: 'reached' };
  if (p.months <= 0) return { requiredCents: null, status: 'past_due' };
  const { monthly, growth } = growthOf(p.realRatePct, p.months);
  const requiredCents = Math.round(((targetCents - p.balanceCents * growth) * monthly) / (growth - 1));
  return requiredCents <= 0 ? { requiredCents: 0, status: 'on_track' } : { requiredCents, status: 'contribute' };
}

type Premises = Pick<GoalRetirement, 'incomeToday' | 'realRatePct' | 'monthsLeft'>;

/** The contribution a month with `extraCents` more kept today; null while there is nothing to show. */
export function simulateExtra(p: { view: Premises; balanceCents: number; extraCents: number }): { status: Status; requiredCents: number; lessCents: number } | null {
  if (!(p.extraCents > 0)) return null;
  const at = (balanceCents: number) => retirementNumbers({ incomeCents: toCents(p.view.incomeToday), realRatePct: p.view.realRatePct, months: p.view.monthsLeft, balanceCents });
  const now = at(p.balanceCents);
  const next = at(p.balanceCents + p.extraCents);
  if (now.requiredCents === null || next.requiredCents === null) return null;
  return { status: next.status, requiredCents: next.requiredCents, lessCents: now.requiredCents - next.requiredCents };
}

/** The income at the date (cents) keeping `monthlyCents` a month; null while there is nothing to show. */
export function simulateMonthly(p: { view: Premises; balanceCents: number; monthlyCents: number }): number | null {
  if (!(p.monthlyCents > 0) || p.view.monthsLeft <= 0) return null;
  const { monthly, growth } = growthOf(p.view.realRatePct, p.view.monthsLeft);
  const kept = p.balanceCents * growth + (p.monthlyCents * (growth - 1)) / monthly;
  return Math.round((kept * p.view.realRatePct) / 100 / MONTHS);
}

/* ---------- form ---------- */

export interface RetirementDraft {
  income: number | null;
  /** As typed: '5' or '4,5'. */
  rateText: string;
  /** 'YYYY-MM' */
  month: string | null;
  /** Optional: only a label of the sentence, the app does not keep the birth date. */
  ageText: string;
}
export type RetirementError = 'income' | 'rate' | 'date' | 'age';

export const emptyRetirementDraft = (): RetirementDraft => ({ income: null, rateText: String(DEFAULT_REAL_RATE_PCT), month: null, ageText: '' });

/** The form from a goal; one that is not a retirement yet starts empty, with its date kept. */
export function retirementDraftOf(goal: { targetDate?: Date; retirement?: GoalRetirement | null } | null | undefined): RetirementDraft {
  const date = goal?.targetDate;
  const month = date ? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}` : null;
  const r = goal?.retirement;
  if (!r) return { ...emptyRetirementDraft(), month };
  return { income: r.monthlyIncome, rateText: decimalText(r.realRatePct), month, ageText: r.targetAge === null ? '' : String(r.targetAge) };
}

/** The rate typed, within what the server takes (0.1 to 20% a year), or null. */
export function rateOf(d: Pick<RetirementDraft, 'rateText'>): number | null {
  const rate = parseTypedNumber(d.rateText);
  return rate !== null && rate >= 0.1 && rate <= 20 ? rate : null;
}

const ageOf = (d: RetirementDraft): number | null => (/^\d{1,3}$/.test(d.ageText.trim()) ? Number(d.ageText) : null);

/** What the form still misses. The date needs at least one month ahead, or there is no contribution to compute. */
export function retirementErrors(d: RetirementDraft, currentMonth: string): RetirementError[] {
  const errors: RetirementError[] = [];
  if (!d.income || d.income <= 0) errors.push('income');
  if (!d.month || !/^\d{4}-(0[1-9]|1[0-2])$/.test(d.month) || d.month <= currentMonth) errors.push('date');
  const age = ageOf(d);
  if (d.ageText.trim() !== '' && (age === null || age < 1 || age > 120)) errors.push('age');
  if (rateOf(d) === null) errors.push('rate');
  return errors;
}

/** The retirement fields of the request; an empty age is cleared on update and left out on create. */
export function retirementPayload(d: RetirementDraft, mode: 'create' | 'update'): { monthlyIncome: number; realRatePct: number; targetAge?: number | null } {
  const age = ageOf(d);
  return { monthlyIncome: d.income ?? 0, realRatePct: rateOf(d) ?? 0, ...(age !== null ? { targetAge: age } : mode === 'update' ? { targetAge: null } : {}) };
}

/* ---------- sentences: the key of the text and what fills it ---------- */

type Sentence = [GoalsTextKey, Record<string, string | number>];
type Money = (amount: number) => string;
/** 'YYYY-MM' as 'MM/yyyy'. */
export const monthLabel = (month: string): string => `${month.slice(5, 7)}/${month.slice(0, 4)}`;

/** The one sentence of the card. `date` is the month of the goal as 'MM/yyyy'. A reached goal shows its badge instead. */
export function headline(r: GoalRetirement, date: string, money: Money): Sentence {
  const income = money(r.incomeToday);
  if (r.status === 'on_track') return ['goalsRetOnTrack', { income, date }];
  if (r.requiredMonthly === null) return ['goalsRetPastDue', {}];
  const amount = money(r.requiredMonthly);
  return r.targetAge !== null ? ['goalsRetHeadlineAge', { age: r.targetAge, income, amount }] : ['goalsRetHeadline', { income, date, amount }];
}

const CHANGE_KEY: Record<NonNullable<RetirementPrevious['reason']>, GoalsTextKey> = {
  nothing_kept: 'goalsRetUpNothing',
  taken_out: 'goalsRetUpTakenOut',
  kept_less: 'goalsRetUpLess',
  kept: 'goalsRetDownKept',
  assets: 'goalsRetUpAssets',
};

/** Why the number moved since the start of the month before. */
export function changeText(p: RetirementPrevious, money: Money): Sentence {
  const month = monthLabel(p.month);
  if (p.direction === 'same' || !p.reason) return ['goalsRetSame', { month }];
  const key = p.reason === 'assets' && p.direction === 'down' ? 'goalsRetDownAssets' : CHANGE_KEY[p.reason];
  return [key, { change: money(p.change), contributed: money(p.contributed), month }];
}
