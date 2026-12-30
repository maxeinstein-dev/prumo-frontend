/**
 * Pure logic of the savings ("cofrinhos") part of Settings > Open Finance (P25 L2c) and of the sync line of each
 * connection. No React, so tests/t73_open_finance_savings.mts runs it under tsx (OPEN_FINANCE_SAVINGS_MODULE points
 * it at a mutated copy).
 *
 * GET /open-finance/savings answers the register; PUT replaces it whole. Each savings: name, other names it had
 * (aliases), whether it is Prumo money, and an approximate balance with its day (both or neither). The balance keeps
 * itself up to date with the named moves; it only splits the daily yield of the savings.
 */
import { decimalText, parseMoneyInput, parseTypedNumber } from './locale';
import { investTx } from './investTexts';
import { formatCaptureDateTime } from './captureInbox';

export interface SavingsServer {
  name: string;
  aliases: string[];
  inPrumo: boolean;
  approxCents: number | null;
  asOf: string | null;
  /** Percent of the CDI; null = not said. An older server sends none of the fields below. */
  ratePercent?: number | null;
  /** The goal it is part of. */
  goalId?: string | null;
  /** Set while it is a reserve outside the account, also after its goal was deleted. */
  goalSince?: string | null;
  /** The last estimate read from the bank and when. */
  estimatedCents?: number | null;
  estimatedAt?: string | null;
}

/** `goalId` of a row whose goal was deleted: the money is still outside the account until the user says otherwise. */
export const GOAL_GONE = 'gone';

export interface SavingsRow {
  name: string;
  /** Comma separated. */
  aliases: string;
  inPrumo: boolean;
  /** Reais with comma ("512,30"); '' = unknown. */
  balance: string;
  /** 'YYYY-MM-DD'; '' = unknown. */
  asOf: string;
  /** Percent of the CDI as typed; '' = not said. */
  rate?: string;
  /** '' = none; GOAL_GONE = its goal was deleted. */
  goalId?: string;
}

/** Linking to a goal takes the savings out of the account balance (the server refuses both). */
export function withGoal(row: SavingsRow, goalId: string): SavingsRow {
  return { ...row, goalId, inPrumo: goalId ? false : row.inPrumo };
}

const fold = (text: string): string => text.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();

function centsToText(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  return `${sign}${Math.floor(abs / 100)},${String(abs % 100).padStart(2, '0')}`;
}

/** "38.250,75" / "512,30" (Portuguese), "38,250.75" (English) -> reais; null when it is not a number. */
function parseReais(text: string): number | null {
  const value = parseMoneyInput(text, { negative: true });
  return value === null ? null : Math.round(value * 100) / 100;
}

const parseRate = (text: string | undefined): number | null => parseTypedNumber(text, { maxDecimals: 2 });

const splitAliases = (text: string): string[] => [...new Set(text.split(',').map((a) => a.trim()).filter(Boolean))];

export function draftFromSavings(savings: readonly SavingsServer[]): SavingsRow[] {
  return savings.map((s) => ({
    name: s.name,
    aliases: s.aliases.join(', '),
    inPrumo: s.inPrumo,
    balance: s.approxCents === null ? '' : centsToText(s.approxCents),
    asOf: s.asOf ?? '',
    ...(s.goalId !== undefined && {
      rate: s.ratePercent === null || s.ratePercent === undefined ? '' : decimalText(s.ratePercent),
      goalId: s.goalId ?? (s.goalSince ? GOAL_GONE : ''),
    }),
  }));
}

export function isSavingsChanged(rows: readonly SavingsRow[], savings: readonly SavingsServer[]): boolean {
  return JSON.stringify(buildSavingsBody(rows)) !== JSON.stringify(buildSavingsBody(draftFromSavings(savings)));
}

/** First problem that would make the server refuse the list (or mislead the yield split), in Portuguese; null = fine. */
export function savingsError(rows: readonly SavingsRow[]): string | null {
  const seen = new Set<string>();
  for (const row of rows) {
    if (!row.name.trim()) return investTx('invSavingsNameNeeded');
    const hasBalance = row.balance.trim() !== '';
    const hasDay = row.asOf.trim() !== '';
    if (hasBalance && !hasDay) return investTx('invEnterBalanceDate', { name: row.name.trim() });
    if (hasDay && !hasBalance) return investTx('invEnterBalanceOfDate', { name: row.name.trim() });
    if (hasBalance && parseReais(row.balance) === null) return investTx('invBalanceInvalid', { name: row.name.trim() });
    if (row.goalId && !hasBalance) return investTx('invSavGoalNeedsBalance', { name: row.name.trim() });
    if (row.rate?.trim() && !(parseRate(row.rate)! > 0 && parseRate(row.rate)! <= 1000)) return investTx('invSavRateInvalid', { name: row.name.trim() });
    for (const name of [row.name, ...splitAliases(row.aliases)]) {
      const key = fold(name);
      if (seen.has(key)) return investTx('invNameRepeated', { name: name.trim() });
      seen.add(key);
    }
  }
  return null;
}

export function buildSavingsBody(rows: readonly SavingsRow[]) {
  return {
    savings: rows.map((row) => {
      const balance = parseReais(row.balance);
      const asOf = row.asOf.trim();
      return {
        name: row.name.trim(),
        aliases: splitAliases(row.aliases),
        inPrumo: row.inPrumo,
        approxBalance: balance !== null && asOf ? balance : null,
        balanceAsOf: balance !== null && asOf ? asOf : null,
        ...(row.rate !== undefined && { ratePercent: row.rate.trim() ? parseRate(row.rate) : null }),
        // A deleted goal: without the key the server keeps the savings outside the account
        ...(row.goalId !== undefined && row.goalId !== GOAL_GONE && { savingsGoalId: row.goalId || null }),
      };
    }),
  };
}

/** The sync line of a connection on the screen. */
export function syncText(item: { lastSyncAt: string | null }): string {
  return item.lastSyncAt ? investTx('invReadOn', { when: formatCaptureDateTime(item.lastSyncAt) }) : investTx('invNotReadYet');
}
