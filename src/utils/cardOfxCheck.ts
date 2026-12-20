/**
 * P50 ticket 09: the card invoice OFX only checks. With a server that answers `check`, the dialog shows three groups
 * instead of the ticked proposals: what matches ("Bate"), what is missing in Prumo ("Falta no Prumo", each item with its
 * own buttons, applied alone) and what Prumo has that the file does not ("Sobra no Prumo", information only). Closing the
 * check sends `refsOnly` (the server records only the refs of what matches). Pure: no React, no network.
 *
 * P50 12: the refund item reads the purchase it probably gives back (`refund`, the rule of the refund captures of P50 07).
 * With one candidate "Lançar o estorno" sends it in `refundOf` (the credit is recorded linked, P48 01); with several, the
 * button opens the choice (the candidates and "Sem compra de origem"); without any, the credit is recorded loose.
 */
import type {
  CardOfxCheckMissing,
  CardOfxConfirmRequest,
  CardOfxLine,
  CardOfxPreviewResponse,
  CardOfxProposal,
  CardOfxSheetOnly,
} from '../hooks/api/useImportCardOfx';
import type { MaxFinCategoryTargetInput, MaxFinTransactionType } from '../hooks/api/useImportMaxFin';
import { buildCardOfxConfirm, defaultPaymentChoice, isValuePair, isUpdateBlocked, toConfirmLine } from './cardOfx';
import { refundOriginOf, refundOptionsOf, refundOriginText, type RefundOriginOption } from './captureRefund';
import { importTx } from './importTexts';

/** A button of a missing item. 'split' is the P48 installment plan of the row Prumo holds in cash (not a confirm). */
export type CheckActionId = 'create' | 'refund' | 'create-pair' | 'advance' | 'split' | 'use-bank-amount' | 'create-apart' | 'same' | 'merge';

export interface CheckItemView {
  key: string;
  group: string | null;
  lines: CardOfxLine[];
  proposal: CardOfxProposal | null;
  actions: CheckActionId[];
  fix: CardOfxCheckMissing['fix'];
  /** P50 12: the refund item's purchase (`origin`, one candidate only) and the ones the user may pick; null when the server reads none. */
  refund: { origin: RefundOriginOption | null; options: RefundOriginOption[] } | null;
}

export interface CheckView {
  matched: { count: number; pending: number; lines: CardOfxLine[] };
  missing: CheckItemView[];
  extra: CardOfxSheetOnly[];
  statementCents: number;
  prumoCents: number;
  /** statement - Prumo (positive: the bank charged more than Prumo holds). */
  differenceCents: number;
}

const cents = (value: number) => Math.round(value * 100);

function actionsOf(missing: CardOfxCheckMissing, proposal: CardOfxProposal | null, lines: CardOfxLine[]): CheckActionId[] {
  if (!proposal || !missing.group) return [];
  const split: CheckActionId[] = missing.fix?.kind === 'installments' ? ['split'] : [];
  switch (missing.action) {
    case 'create':
      if (proposal.kind === 'reversal') return ['create-pair'];
      if (proposal.kind === 'advance-payment') return ['advance'];
      if (lines.length > 0 && lines.every((line) => line.kind === 'refund' || line.kind === 'discount')) return ['refund'];
      return [...split, 'create'];
    case 'use-bank-amount':
      if (isValuePair(proposal)) return [...split, ...(isUpdateBlocked(proposal) ? [] : ['use-bank-amount' as const]), 'create-apart'];
      return ['use-bank-amount'];
    case 'same':
      return ['same'];
    case 'merge':
      return ['merge'];
    default:
      return [];
  }
}

/** P50 12: the server's reading of a refund item, in the shape of a refund capture's (the same checks: id and amount). */
function refundReadingOf(item: CardOfxCheckMissing): CheckItemView['refund'] {
  const raw = item.refund;
  if (!raw || typeof raw !== 'object') return null;
  const parsed = { kind: 'REFUND', refundOf: raw.origin, refundCandidates: raw.candidates };
  return { origin: refundOriginOf(parsed), options: refundOptionsOf(parsed) };
}

/** The purchase "Lançar o estorno" links the credit to before the user chooses: the one candidate, else none. */
export function refundPick(item: Pick<CheckItemView, 'refund'>): string | null {
  return item.refund?.origin?.transactionId ?? null;
}

/** Several purchases and none read: the button opens the choice instead of recording. */
export function refundNeedsChoice(item: Pick<CheckItemView, 'refund'>): boolean {
  return !!item.refund && !item.refund.origin && item.refund.options.length > 0;
}

/** "Estorno de: Streaming Exemplo, 10/09/2026" (the date in the language in effect). */
export function refundOfLabel(origin: RefundOriginOption): string {
  return importTx('impCheckRefundOf', { purchase: refundOriginText(origin) });
}

/** The three groups of the check; null for a server before P50 09 (the dialog keeps the old screen). */
export function buildCheckView(preview: Pick<CardOfxPreviewResponse, 'lines' | 'proposals' | 'check'>): CheckView | null {
  const check = preview.check;
  if (!check) return null;
  const lineByRef = new Map(preview.lines.map((line) => [line.ref, line]));
  const proposalByGroup = new Map(preview.proposals.map((proposal) => [proposal.group, proposal]));
  const missing = check.missing.map((item, index) => {
    const lines = item.refs.map((ref) => lineByRef.get(ref)).filter((line): line is CardOfxLine => line !== undefined);
    const proposal = item.group ? proposalByGroup.get(item.group) ?? null : null;
    return { key: item.group ?? `line:${item.refs[0] ?? index}`, group: item.group, lines, proposal, actions: actionsOf(item, proposal, lines), fix: item.fix, refund: refundReadingOf(item) };
  });
  const statementCents = cents(check.statementTotal);
  const prumoCents = cents(check.prumoTotal);
  return {
    matched: {
      count: check.matched.length,
      pending: check.matched.filter((item) => item.pending).length,
      lines: check.matched.flatMap((item) => item.refs.map((ref) => lineByRef.get(ref)).filter((line): line is CardOfxLine => line !== undefined)),
    },
    missing,
    extra: check.extra,
    statementCents,
    prumoCents,
    differenceCents: statementCents - prumoCents,
  };
}

const NO_PAYMENT = defaultPaymentChoice(null);

/**
 * The confirm of one correction: the group alone (or in `createInstead` for "record apart"), no payment, no person.
 * Null for 'split', which is not a confirm of the import (PUT /transactions/:id/installment-plan).
 */
export function checkCorrectionRequest(
  preview: CardOfxPreviewResponse,
  item: Pick<CheckItemView, 'group'>,
  action: CheckActionId,
  categoryChoices: Readonly<Record<string, MaxFinCategoryTargetInput>>,
  customIdsByType: Readonly<Record<MaxFinTransactionType, ReadonlySet<string>>>,
  /** P50 12: the purchase the refund gives back ('refund' only; null = "Sem compra de origem"). */
  options: { refundOfTransactionId?: string | null } = {},
): CardOfxConfirmRequest | null {
  if (action === 'split' || !item.group) return null;
  const apart = action === 'create-apart';
  const built = buildCardOfxConfirm(
    preview,
    apart ? {} : { [item.group]: true },
    categoryChoices,
    NO_PAYMENT,
    { accounts: [], customIdsByType, apart: apart ? { [item.group]: true } : {} },
  );
  const refundOf = action === 'refund' && options.refundOfTransactionId ? [{ group: item.group, transactionId: options.refundOfTransactionId }] : null;
  return { ...built.payload, payment: null, ...(refundOf ? { refundOf } : {}) };
}

/** Closing the check: only the refs of what matches (the server records them without touching any row). */
export function checkRefsRequest(preview: CardOfxPreviewResponse): CardOfxConfirmRequest {
  return {
    accountId: preview.accountId,
    monthKey: preview.monthKey,
    lines: preview.lines.map(toConfirmLine),
    ...(typeof preview.ledgerBalance === 'number' && Number.isFinite(preview.ledgerBalance) ? { ledgerBalance: preview.ledgerBalance } : {}),
    ...(typeof preview.payment?.ref === 'string' && preview.payment.ref !== '' ? { paymentLineRef: preview.payment.ref } : {}),
    selectedGroups: [],
    ...(preview.monthSource === 'override' ? { monthSource: 'override' as const } : { monthSource: 'statement' as const }),
    ...(preview.monthSource !== 'override' && preview.period?.end ? { periodEnd: preview.period.end } : {}),
    categoryMap: [],
    payment: null,
    refsOnly: true,
  };
}

/** There is something for "Concluir" to record. */
export function hasPendingRefs(view: CheckView | null): boolean {
  return !!view && view.matched.pending > 0;
}

export function checkActionLabel(action: CheckActionId, vars: { installments?: number } = {}): string {
  switch (action) {
    case 'create': return importTx('impCheckActionCreate');
    case 'refund': return importTx('impCheckActionRefund');
    case 'create-pair': return importTx('impCheckActionPair');
    case 'advance': return importTx('impCheckActionAdvance');
    case 'split': return importTx('impCheckActionSplit', { count: vars.installments ?? 2 });
    case 'use-bank-amount': return importTx('impCheckActionUseBank');
    case 'create-apart': return importTx('impCheckActionApart');
    case 'same': return importTx('impCheckActionSame');
    case 'merge': return importTx('impCheckActionMerge');
  }
}

type SplitFix = NonNullable<CardOfxCheckMissing['fix']>;

/** P50 14: "Parcelar em Nx" asks the plan with the bank installment when the fix carries it (the total takes the cents). */
export function splitPlanRequest(fix: SplitFix): { transactionId: string; installments: number; installmentAmountCents?: number } {
  return {
    transactionId: fix.transactionId,
    installments: fix.installments,
    ...(typeof fix.installmentAmountCents === 'number' && fix.installmentAmountCents > 0 ? { installmentAmountCents: fix.installmentAmountCents } : {}),
  };
}

/**
 * P50 14: what the split does to the purchase of `rowAmount` (reais) with the bank installment: the installment, the new
 * total and the difference, in reais. Null when the fix divides the total as it is.
 */
export function splitBankTotals(rowAmount: number, fix: SplitFix): { installment: number; total: number; difference: number } | null {
  const cents = fix.installmentAmountCents;
  if (typeof cents !== 'number' || cents <= 0) return null;
  const totalCents = cents * fix.installments;
  return { installment: cents / 100, total: totalCents / 100, difference: Math.abs(totalCents - Math.round(rowAmount * 100)) / 100 };
}
