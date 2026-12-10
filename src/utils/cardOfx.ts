/**
 * Pure logic of the card invoice (.ofx) import: file checks, the sections of the preview, the selection by group,
 * the payment decision, the confirm payload and the numbers shown next to it (one source for both), the blocker
 * and the result texts. Like maxfinPayload.ts: no React, no axios and no `import.meta`, so it also runs under `tsx`.
 * Types come from the hook modules through type-only imports (erased at runtime).
 */
import { importTx } from './importTexts';
import { AccountType } from '../lib/enums';
import { monthKeyLabel } from './maxfinWorkbook';
import { categoryChoiceKey, countLabel, effectiveCategoryTarget, toCents, toSignedCents } from './maxfinPayload';
import type {
  MaxFinCategoryMapEntry, MaxFinCategoryMapInput, MaxFinCategoryTargetInput, MaxFinTransactionType,
} from '../hooks/api/useImportMaxFin';
import type {
  CardOfxConfirmLine, CardOfxConfirmRequest, CardOfxConfirmResponse, CardOfxLine, CardOfxPayment, CardOfxPaymentDecision,
  CardOfxPreviewResponse, CardOfxProposal, CardOfxProposalKind, CardOfxSheetOnly,
} from '../hooks/api/useImportCardOfx';
import { decimalText } from './locale';

// ---- Limits (of the upload and of the confirm endpoint) ---------------------------------------------------

export const CARD_OFX_MAX_FILE_BYTES = 5 * 1024 * 1024;
export const CARD_OFX_MAX_LINES = 1000;

// ---- File and entry points --------------------------------------------------------------------------------

const MB = 1024 * 1024;

/** Size shown to the user, rounded UP to one decimal so a file over the limit never reads as the limit itself. */
function sizeLabel(bytes: number): string {
  return `${decimalText(Number((Math.ceil((bytes / MB) * 10 - 1e-9) / 10).toFixed(1)))} MB`;
}

/** Case-insensitive. */
export function isOfxFileName(name: string): boolean {
  return name.toLowerCase().endsWith('.ofx');
}

/** Message when the file cannot be uploaded (not .ofx, or over the 5 MB limit); null when it is fine. */
export function validateCardOfxFile(file: { name: string; size: number }): string | null {
  if (!isOfxFileName(file.name)) return importTx('impCardOfxBadFormat');
  if (file.size > CARD_OFX_MAX_FILE_BYTES) {
    return importTx('impCardOfxTooBig', { size: sizeLabel(file.size), limit: CARD_OFX_MAX_FILE_BYTES / MB });
  }
  return null;
}

/**
 * The generic "Importar" hands a .ofx of a credit card account to the card invoice flow: the raw statement
 * import would record every line again and duplicate what came from the monthly sheet.
 */
export function isCardOfxHandoff(accountType: string | null | undefined, fileName: string): boolean {
  return accountType === AccountType.CREDIT && isOfxFileName(fileName);
}

/**
 * True when the text of an .ofx is a credit card statement (the CREDITCARDMSGSRSV1 / CCSTMTRS block), the same test the server applies.
 * A bank statement has BANKMSGSRSV1 / STMTRS instead. The statement import uses it to send the user to the invoice import
 * instead of reading a card invoice as account lines.
 */
export function isCardOfxText(text: string): boolean {
  return /<CCSTMTRS>|<CREDITCARDMSGSRSV1>/i.test(text);
}

/** The credit cards among the accounts: where a card invoice sent to the statement import can go. */
export function creditCardChoices<T extends { id: string; type: string }>(accounts: readonly T[]): T[] {
  return accounts.filter((account) => account.type === AccountType.CREDIT);
}

// ---- Proposal kinds ---------------------------------------------------------------------------------------

/** Where a group is shown. `other`: a kind this client does not know (shown, never sent). */
export type CardOfxGroupSection = 'matched' | 'futures' | 'new' | 'reversal' | 'advance' | 'other';

const KIND_SECTION: Record<CardOfxProposalKind, Exclude<CardOfxGroupSection, 'other'>> = {
  'enrich-exact': 'matched',
  'enrich-plan': 'matched',
  'enrich-sum': 'matched',
  'enrich-merge': 'matched',
  'enrich-neighbour': 'matched',
  'enrich-group': 'matched',
  'enrich-near': 'matched',
  'enrich-recurrence': 'matched',
  'consume-future': 'futures',
  create: 'new',
  reversal: 'reversal',
  'advance-payment': 'advance',
};

export const PROPOSAL_KIND_LABEL: Record<CardOfxProposalKind, string> = {
  'enrich-exact': 'exata',
  'enrich-plan': 'plano antecipado',
  'enrich-sum': 'soma',
  'enrich-merge': 'mesclagem',
  get 'enrich-neighbour'() { return importTx('impCardOfxAdjacentMonth'); },
  'enrich-group': 'por comerciante',
  get 'enrich-near'() { return importTx('impCardOfxCloseAmount'); },
  get 'enrich-recurrence'() { return importTx('impCardOfxRecurrence'); },
  'consume-future': 'parcela futura',
  create: 'nova',
  reversal: 'compra e estorno',
  'advance-payment': 'pagamento antecipado',
};

export function isKnownProposalKind(kind: string): kind is CardOfxProposalKind {
  return Object.prototype.hasOwnProperty.call(KIND_SECTION, kind);
}

export function proposalSection(kind: string): CardOfxGroupSection {
  return isKnownProposalKind(kind) ? KIND_SECTION[kind] : 'other';
}

// ---- Merge (enrich-merge) and reasons -----------------------------------------------------------------------

/** Rows of the sheet a merge puts together: the one that stays plus the absorbed ones (null when it is not a merge). */
export function mergeRowCount(proposal: Pick<CardOfxProposal, 'kind' | 'target' | 'absorbed'>): number | null {
  if (proposal.kind !== 'enrich-merge' || !proposal.target) return null;
  return 1 + (proposal.absorbed?.length ?? 0);
}

/** "Soma de N lançamentos da planilha" for a merge; null for any other proposal. */
export function mergeSummary(proposal: Pick<CardOfxProposal, 'kind' | 'target' | 'absorbed'>): string | null {
  const rows = mergeRowCount(proposal);
  return rows === null ? null : importTx('impCardOfxSumRows', { rows });
}
/** The rows of a merge as a phrase for the card dialog: "3 sheet transactions", or the generic word when unknown. */
export function mergeRowsPhrase(proposal: Pick<CardOfxProposal, 'kind' | 'target' | 'absorbed'>): string {
  const rows = mergeRowCount(proposal);
  return rows === null ? importTx('impCardOfxSheetTxWord') : importTx('impCardOfxRowsOfSheet', { rows });
}

/** What ticking a merge does to the sheet rows other than the one that stays; null when nothing is deleted. */
export function mergeAbsorbedNotice(proposal: Pick<CardOfxProposal, 'kind' | 'absorbed'>): string | null {
  const n = proposal.kind === 'enrich-merge' ? (proposal.absorbed?.length ?? 0) : 0;
  if (n === 0) return null;
  return importTx('impCardOfxAbsorbedNote', { count: countLabel(n, importTx('impCardOfxAbsorbedOne'), importTx('impCardOfxAbsorbedMany')), keep: n === 1 ? importTx('impCardOfxKeepOne') : importTx('impCardOfxKeepMany') });
}

/** The sheet row takes the bank amount (enrich-near): what it holds now, what it will hold and the difference, integer cents. */
export function nearChange(
  proposal: Pick<CardOfxProposal, 'kind' | 'target'>,
  lineNetCents: number,
): { oldCents: number; newCents: number; diffCents: number } | null {
  if (proposal.kind !== 'enrich-near' || !proposal.target) return null;
  const oldCents = signedCents(proposal.target.amount, proposal.target.type);
  return { oldCents, newCents: lineNetCents, diffCents: lineNetCents - oldCents };
}

/** A possible pair: same day and a similar name as a row Prumo already holds, another amount (a near-amount proposal the server never ticks). */
export function isValuePair(proposal: Pick<CardOfxProposal, 'kind' | 'reason'>): boolean {
  return proposal.kind === 'enrich-near' && proposal.reason === 'value-differs';
}

/** "No Prumo R$ 420,00, no banco R$ 385,00 (diferença −R$ 35,00)" for a possible pair. */
export function valuePairText(change: { oldCents: number; newCents: number; diffCents: number }, formatCents: (cents: number) => string): string {
  const sign = change.diffCents > 0 ? '+' : change.diffCents < 0 ? '−' : '';
  return importTx('impCardOfxValuePair', {
    from: formatCents(change.oldCents),
    to: formatCents(change.newCents),
    diff: `${sign}${formatCents(Math.abs(change.diffCents))}`,
  });
}

/**
 * A recurrence occurrence takes the bank amount (enrich-recurrence): what it holds now (the forecast), what it will hold and the
 * difference, integer cents. Same arithmetic as the near-amount adoption.
 */
export function recurrenceChange(
  proposal: Pick<CardOfxProposal, 'kind' | 'target'>,
  lineNetCents: number,
): { oldCents: number; newCents: number; diffCents: number } | null {
  if (proposal.kind !== 'enrich-recurrence' || !proposal.target) return null;
  const oldCents = signedCents(proposal.target.amount, proposal.target.type);
  return { oldCents, newCents: lineNetCents, diffCents: lineNetCents - oldCents };
}

/** "Valor: R$ 50,00 → R$ 47,90 (−R$ 2,10)", or "Valor: R$ 50,00 (igual ao previsto)" when the bank amount is the forecast one. */
export function recurrenceChangeText(change: { oldCents: number; newCents: number; diffCents: number }, formatCents: (cents: number) => string): string {
  if (change.diffCents === 0) return importTx('impCardOfxValueSame', { value: formatCents(change.newCents) });
  const sign = change.diffCents > 0 ? '+' : '−';
  return importTx('impCardOfxValueChange', { from: formatCents(change.oldCents), to: formatCents(change.newCents), diff: `${sign}${formatCents(Math.abs(change.diffCents))}` });
}

/** Visible explanation of an ambiguous recurrence pairing (unticked by the server); null for any other proposal. */
export function recurrenceAmbiguityNotice(proposal: Pick<CardOfxProposal, 'kind' | 'reason' | 'ambiguous'>): string | null {
  if (proposal.kind !== 'enrich-recurrence') return null;
  if (proposal.reason !== 'recurrence-ambiguous' && proposal.ambiguous !== true) return null;
  return importTx('impCardOfxPairRecurrenceAmbiguous');
}

/** "R$ 10,00 → R$ 10,03 (+3 centavos)" for a near-amount adoption; null for any other proposal. */
export function nearChangeText(change: { oldCents: number; newCents: number; diffCents: number }, formatCents: (cents: number) => string): string {
  const abs = Math.abs(change.diffCents);
  const sign = change.diffCents > 0 ? '+' : change.diffCents < 0 ? '−' : '';
  return `${formatCents(change.oldCents)} → ${formatCents(change.newCents)} (${sign}${abs} ${abs === 1 ? 'centavo' : 'centavos'})`;
}

/** What an advance payment line becomes. */
export function ADVANCE_PAYMENT_HEADLINE(): string {
  return importTx('impCardOfxAdvancePaymentHeadline');
}

/** One line saying what kind of match the proposal is, for the kinds that need explaining; null for the plain ones. */
export function proposalHeadline(proposal: Pick<CardOfxProposal, 'kind' | 'target' | 'absorbed'> & { reason?: string | null }): string | null {
  switch (proposal.kind) {
    case 'enrich-merge':
      return mergeSummary(proposal);
    case 'enrich-near':
      return isValuePair(proposal as Pick<CardOfxProposal, 'kind' | 'reason'>) ? importTx('impCardOfxPairHint') : importTx('impCardOfxCloseAmountHint');
    case 'enrich-recurrence':
      return importTx('impCardOfxRecurrenceHint');
    case 'enrich-neighbour':
      return importTx('impCardOfxAdjacentPurchase');
    case 'enrich-group':
      return importTx('impCardOfxSumByMerchant');
    case 'advance-payment':
      return ADVANCE_PAYMENT_HEADLINE();
    default:
      return null;
  }
}

/** For a neighbour match: the sheet month the row comes from ("setembro/2026"), from its source ref; null when unknown. */
export function neighbourMonthLabel(proposal: Pick<CardOfxProposal, 'kind' | 'target'>): string | null {
  if (proposal.kind !== 'enrich-neighbour') return null;
  const key = /^maxfin:(\d{4}-\d{2}):/.exec(proposal.target?.sourceRef ?? '')?.[1];
  return key ? monthKeyLabel(key) : null;
}

export type CardOfxReasonTone = 'orange' | 'yellow' | 'gray';

export interface CardOfxReasonChip {
  /** The reason as the server sent it. */
  reason: string;
  tone: CardOfxReasonTone;
  text: string;
  /** Longer explanation, for the tooltip. */
  title: string;
}

/**
 * Chip explaining why the server left a proposal unticked; null when it came ticked (no reason). 'sheet-residue'
 * names the card row it may be a copy of, with its amount. A reason this client does not know is shown as sent.
 */
export function proposalReasonChip(
  proposal: Pick<CardOfxProposal, 'reason' | 'counterpart'> & { kind?: string },
  formatAmount: (value: number, type: string) => string,
  formatDate: (isoDate: string) => string,
): CardOfxReasonChip | null {
  const reason = typeof proposal.reason === 'string' ? proposal.reason.trim() : '';
  if (!reason) return null;
  switch (reason) {
    case 'ambiguous':
      return {
        reason, tone: 'orange', text: importTx('impCardOfxAmbiguous'),
        title: importTx('impCardOfxAmbiguousTitle'),
      };
    case 'no-shared-words':
      return {
        reason, tone: 'yellow', text: importTx('impCardOfxNoSharedWords'),
        title: importTx('impCardOfxNoSharedWordsTitle'),
      };
    case 'mixed-categories':
      return {
        reason, tone: 'yellow', text: 'categorias diferentes',
        title: importTx('impCardOfxMixedCategoriesTitle'),
      };
    case 'sheet-residue': {
      const c = proposal.counterpart ?? null;
      if (!c) {
        return {
          reason, tone: 'orange', text: importTx('impCardOfxLeftover'),
          title: importTx('impCardOfxLeftoverTitle'),
        };
      }
      const what = `${c.description} · ${formatDate(c.date)} · ${formatAmount(c.amount, c.type)}`;
      return {
        reason, tone: 'orange', text: importTx('impCardOfxSimilarToSheet', { amount: formatAmount(c.amount, c.type) }),
        title: importTx('impCardOfxMaybeSameLeftover', { what }),
      };
    }
    case 'neighbour-weak':
      return {
        reason, tone: 'yellow', text: importTx('impCardOfxAdjacentLowSimilarity'),
        title: importTx('impCardOfxAdjacentLowSimilarityTitle'),
      };
    case 'neighbour-ambiguous':
      return {
        reason, tone: 'orange', text: importTx('impCardOfxAdjacentManyOptions'),
        title: importTx('impCardOfxAdjacentManyOptionsTitle'),
      };
    case 'neighbour-month-not-imported':
      return {
        reason, tone: 'yellow', text: importTx('impCardOfxAdjacentBillNotImported'),
        title: importTx('impCardOfxAdjacentBillNotImportedTitle'),
      };
    case 'near-amount':
      return {
        reason, tone: 'yellow', text: importTx('impCardOfxCloseAmountWeak'),
        title: importTx('impCardOfxCloseAmountWeakTitle'),
      };
    case 'near-ambiguous':
      return {
        reason, tone: 'orange', text: importTx('impCardOfxCloseAmountManyOptions'),
        title: importTx('impCardOfxCloseAmountManyTitle'),
      };
    case 'recurrence-ambiguous':
      return {
        reason, tone: 'orange', text: importTx('impCardOfxRecurrenceManyOptions'),
        title: importTx('impCardOfxRecurrenceManyTitle'),
      };
    case 'pool-too-large':
      return {
        reason, tone: 'yellow', text: importTx('impCardOfxManyMerchantPurchases'),
        title: importTx('impCardOfxManyMerchantTitle'),
      };
    case 'sheet-credit-near': {
      const c = proposal.counterpart ?? null;
      if (!c) {
        return {
          reason, tone: 'orange', text: importTx('impCardOfxLooksLikeSheetCredit'),
          title: importTx('impCardOfxLooksLikeSheetCreditTitle'),
        };
      }
      const what = `${c.description} · ${formatDate(c.date)} · ${formatAmount(c.amount, c.type)}`;
      return {
        reason, tone: 'orange', text: importTx('impCardOfxLooksLikeSheetCredit'),
        title: importTx('impCardOfxMaybeSameCredit', { what }),
      };
    }
    case 'value-differs':
      return { reason, tone: 'orange', text: importTx('impCardOfxValueDiffersChip'), title: importTx('impCardOfxValueDiffersTitle') };
    case 'third-party-paid':
      return { reason, tone: 'yellow', text: importTx('impCardOfxThirdPartyChip'), title: importTx('impCardOfxThirdPartyTitle') };
    case 'payment-ambiguous':
      return {
        reason, tone: 'orange', text: importTx('impCardOfxUnknownMainPayment'),
        title: importTx('impCardOfxUnknownMainPaymentTitle'),
      };
    case 'changed-in-statement': {
      const c = proposal.counterpart ?? null;
      const what = c ? ` como ${c.description} · ${formatDate(c.date)} · ${formatAmount(c.amount, c.type)}` : '';
      if (proposal.kind === 'advance-payment') {
        return {
          reason, tone: 'orange', text: importTx('impCardOfxAdvanceChanged'),
          title: importTx('impCardOfxPaymentRegistered', { what }),
        };
      }
      return {
        reason, tone: 'orange', text: importTx('impCardOfxPurchaseChanged'),
        title: importTx('impCardOfxPurchaseRegistered', { what }),
      };
    }
    default:
      return { reason, tone: 'gray', text: importTx('impCardOfxUnmarkedByServer'), title: importTx('impCardOfxUnmarkedByServerTitle') };
  }
}

/**
 * The recorded row a proposal may duplicate, as one visible line, for the reasons that name one ('sheet-credit-near' on
 * an advance payment, 'changed-in-statement' on a new purchase); null otherwise.
 */
export function counterpartNote(
  proposal: Pick<CardOfxProposal, 'reason' | 'counterpart'>,
  formatAmount: (value: number, type: string) => string,
  formatDate: (isoDate: string) => string,
): string | null {
  const c = proposal.counterpart ?? null;
  if (!c) return null;
  const what = `${c.description} · ${formatDate(c.date)} · ${formatAmount(c.amount, c.type)}`;
  if (proposal.reason === 'sheet-credit-near') return importTx('impCardOfxCreditInSheet', { what });
  if (proposal.reason === 'changed-in-statement') return importTx('impCardOfxAlreadyRecorded', { what });
  return null;
}

/** "Crédito de R$ 100,00 no cartão, na data do banco (05/10/2026)" for an advance payment group; null when it has no line. */
export function advancePaymentEffect(
  lines: ReadonlyArray<Pick<CardOfxLine, 'amount' | 'date'>>,
  formatAmount: (value: number) => string,
  formatDate: (isoDate: string) => string,
): string | null {
  const line = lines[0];
  return line ? importTx('impCardOfxCreditLine', { amount: formatAmount(line.amount), date: formatDate(line.date) }) : null;
}

// ---- Amounts ----------------------------------------------------------------------------------------------

/** Integer cents with the direction of the invoice: EXPENSE adds, INCOME (refund, discount, credit) subtracts. */
export function signedCents(amount: number, type: string): number {
  return type === 'INCOME' ? -toCents(amount) : toCents(amount);
}

function sumSignedCents(items: ReadonlyArray<{ amount: number; type: string }>): number {
  return items.reduce((sum, item) => sum + signedCents(item.amount, item.type), 0);
}

// ---- Sections of the preview ------------------------------------------------------------------------------

export interface CardOfxGroupView {
  proposal: CardOfxProposal;
  section: CardOfxGroupSection;
  /** Lines of the group, in statement order. */
  lines: CardOfxLine[];
  /** Refs of the proposal missing from the lines (confirm would reject the group). */
  missingRefs: string[];
  /** Can be sent: a known kind, at least one ref, every ref among the lines, the first proposal with its id. */
  sendable: boolean;
  /** Net of the lines in integer cents (purchases minus credits). */
  netCents: number;
  /** A payment line is in the group (an advance payment paired with a credit row of the sheet). */
  hasPayment: boolean;
}

export interface CardOfxSections {
  /** Every proposal, in the order of the server. */
  groups: CardOfxGroupView[];
  matched: CardOfxGroupView[];
  futures: CardOfxGroupView[];
  created: CardOfxGroupView[];
  reversal: CardOfxGroupView[];
  /** `advance-payment`: a payment line that becomes a credit on the card. */
  advance: CardOfxGroupView[];
  other: CardOfxGroupView[];
  /** Lines already in Prumo and in no proposal. */
  reconciled: CardOfxLine[];
  /** The "Pagamento recebido" line that pays the previous invoice (`payment.ref`). */
  paymentLine: CardOfxLine | null;
  /** Other payment lines in no proposal: advance payments, information only in this phase. */
  advancePayments: CardOfxLine[];
  /** Advance payments paired with a credit row of the sheet (they sit in an enrich group). */
  pairedAdvancePayments: CardOfxLine[];
  /** Lines in no proposal and of no known status (shown so nothing is hidden). */
  orphans: CardOfxLine[];
  sheetOnly: CardOfxSheetOnly[];
}

/** Groups and lines of the preview by section. Proposals point to lines through `refs`. */
export function buildCardOfxSections(
  preview: Pick<CardOfxPreviewResponse, 'lines' | 'proposals' | 'sheetOnly' | 'payment'>,
): CardOfxSections {
  const indexByRef = new Map<string, number>();
  preview.lines.forEach((line, index) => {
    if (!indexByRef.has(line.ref)) indexByRef.set(line.ref, index);
  });
  const paymentRef = preview.payment?.ref ?? null;
  const claimed = new Set<string>();
  const seenIds = new Set<string>();
  const groups: CardOfxGroupView[] = preview.proposals.map((proposal) => {
    const indexes = new Set<number>();
    const missingRefs: string[] = [];
    for (const ref of proposal.refs ?? []) {
      const index = indexByRef.get(ref);
      if (index === undefined) missingRefs.push(ref);
      else indexes.add(index);
    }
    const lines = [...indexes].sort((a, b) => a - b).map((index) => preview.lines[index]);
    for (const line of lines) claimed.add(line.ref);
    const repeated = seenIds.has(proposal.group);
    seenIds.add(proposal.group);
    const section = proposalSection(proposal.kind);
    return {
      proposal,
      section,
      lines,
      missingRefs,
      sendable: section !== 'other' && !!proposal.group && lines.length > 0 && missingRefs.length === 0 && !repeated,
      netCents: sumSignedCents(lines),
      hasPayment: lines.some((line) => line.kind === 'payment'),
    };
  });

  const sections: CardOfxSections = {
    groups,
    matched: groups.filter((g) => g.section === 'matched'),
    futures: groups.filter((g) => g.section === 'futures'),
    created: groups.filter((g) => g.section === 'new'),
    reversal: groups.filter((g) => g.section === 'reversal'),
    advance: groups.filter((g) => g.section === 'advance'),
    other: groups.filter((g) => g.section === 'other'),
    reconciled: [],
    paymentLine: null,
    advancePayments: [],
    pairedAdvancePayments: [],
    orphans: [],
    sheetOnly: preview.sheetOnly ?? [],
  };
  const advanceRefs = new Set(groups.filter((g) => g.section === 'advance').flatMap((g) => g.lines.map((line) => line.ref)));
  for (const line of preview.lines) {
    if (line.ref === paymentRef) {
      if (!sections.paymentLine) sections.paymentLine = line;
      continue;
    }
    if (claimed.has(line.ref)) {
      // Paired with a sheet credit only when an enrich group holds it (an advance-payment group has its own section).
      if (line.kind === 'payment' && !advanceRefs.has(line.ref)) sections.pairedAdvancePayments.push(line);
      continue;
    }
    if (line.status === 'reconciled') sections.reconciled.push(line);
    else if (line.kind === 'payment') sections.advancePayments.push(line);
    else sections.orphans.push(line);
  }
  return sections;
}

// ---- Selection by group -----------------------------------------------------------------------------------

/** group id -> ticked. A group goes in with all of its lines: there is no selection per line. */
export type CardOfxSelection = Record<string, boolean>;

/** Ticked by default: what the server marks, never an ambiguous proposal, never one this client cannot send. */
export function defaultGroupSelected(group: Pick<CardOfxGroupView, 'proposal' | 'sendable'>): boolean {
  return group.sendable && group.proposal.defaultSelected === true && group.proposal.ambiguous !== true;
}

export function isGroupSelected(selection: Readonly<CardOfxSelection>, group: Pick<CardOfxGroupView, 'proposal' | 'sendable'>): boolean {
  return group.sendable && selection[group.proposal.group] === true;
}

const proposalSignature = (p: Pick<CardOfxProposal, 'kind' | 'defaultSelected' | 'ambiguous'>): string =>
  `${p.kind}|${p.defaultSelected === true}|${p.ambiguous === true}`;

/**
 * Selection after a preview (re-)run: a group that is still there with the same kind and defaults keeps the
 * choice of the user; any other group gets its default; groups that cannot be sent are never ticked.
 */
export function reconcileGroupSelection(
  prevProposals: ReadonlyArray<Pick<CardOfxProposal, 'group' | 'kind' | 'defaultSelected' | 'ambiguous'>>,
  prevSelection: Readonly<CardOfxSelection>,
  nextGroups: ReadonlyArray<Pick<CardOfxGroupView, 'proposal' | 'sendable'>>,
): CardOfxSelection {
  const prev = new Map(prevProposals.map((p) => [p.group, proposalSignature(p)]));
  const next: CardOfxSelection = {};
  for (const group of nextGroups) {
    const id = group.proposal.group;
    if (Object.prototype.hasOwnProperty.call(next, id)) continue;
    if (!group.sendable) {
      next[id] = false;
      continue;
    }
    const keep = prev.get(id) === proposalSignature(group.proposal) && Object.prototype.hasOwnProperty.call(prevSelection, id);
    next[id] = keep ? prevSelection[id] === true : defaultGroupSelected(group);
  }
  return next;
}

/** Ticks or unticks one group (a group that cannot be sent stays unticked). */
export function setGroupSelected(
  selection: Readonly<CardOfxSelection>,
  group: Pick<CardOfxGroupView, 'proposal' | 'sendable'>,
  checked: boolean,
): CardOfxSelection {
  return { ...selection, [group.proposal.group]: group.sendable && checked };
}

/** A third person's purchase paid in advance, or its payment (the server holds both back, together). */
export function isThirdParty(group: Pick<CardOfxGroupView, 'proposal'>): boolean {
  return group.proposal.reason === 'third-party-paid';
}

/**
 * The other half of a third-party pair: the purchase of a payment, or the payment of a purchase. Same amount, other section, the
 * closest date first (the server's rule). Null when there is none.
 */
export function thirdPartyPartner(
  groups: ReadonlyArray<CardOfxGroupView>,
  group: CardOfxGroupView,
): CardOfxGroupView | null {
  if (!isThirdParty(group) || (group.section !== 'new' && group.section !== 'advance')) return null;
  // The server names the partner (the same pairing it used to hold both back): use it when it is there.
  const named = group.proposal.partnerGroup;
  if (named) return groups.find((other) => other.proposal.group === named) ?? null;
  const want = group.section === 'new' ? 'advance' : 'new';
  const day = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
  const mine = group.lines[0];
  const candidates = groups.filter((other) => other !== group && isThirdParty(other) && other.section === want && Math.abs(other.netCents) === Math.abs(group.netCents) && other.lines.length > 0);
  candidates.sort((a, b) => Math.abs(day(a.lines[0].date) - day(mine?.date ?? a.lines[0].date)) - Math.abs(day(b.lines[0].date) - day(mine?.date ?? b.lines[0].date)));
  return candidates[0] ?? null;
}

/** Ticks or unticks a group; a third-party purchase and its payment always move together. */
export function setGroupSelectedWithPartner(
  selection: Readonly<CardOfxSelection>,
  groups: ReadonlyArray<CardOfxGroupView>,
  group: CardOfxGroupView,
  checked: boolean,
): CardOfxSelection {
  const next = setGroupSelected(selection, group, checked);
  const partner = thirdPartyPartner(groups, group);
  return partner ? setGroupSelected(next, partner, checked) : next;
}

/** "Marcar todas": every group that can be sent, except ambiguous ones and possible pairs (those are decided one by one). */
export function selectAllGroups(
  selection: Readonly<CardOfxSelection>,
  groups: ReadonlyArray<Pick<CardOfxGroupView, 'proposal' | 'sendable'>>,
): CardOfxSelection {
  const next = { ...selection };
  for (const group of groups) {
    if (group.sendable && group.proposal.ambiguous !== true && !isValuePair(group.proposal) && !isThirdParty(group)) next[group.proposal.group] = true;
  }
  return next;
}

/** "Desmarcar todas". */
export function clearGroups(
  selection: Readonly<CardOfxSelection>,
  groups: ReadonlyArray<Pick<CardOfxGroupView, 'proposal'>>,
): CardOfxSelection {
  const next = { ...selection };
  for (const group of groups) next[group.proposal.group] = false;
  return next;
}

// ---- Possible pairs: update, create another, keep -----------------------------------------------------------

/** group id -> the user keeps this possible pair apart: the OFX line becomes a new purchase and the Prumo row keeps its amount. */
export type CardOfxApart = Record<string, boolean>;

export type CardOfxPairChoice = 'update' | 'create' | 'keep';

/** What the user chose for a possible pair: ticked = update the Prumo amount; apart = create another; neither = keep as it is. */
/** A possible pair whose Prumo row cannot take another amount (split, installment, recurrence): "update" is not offered. */
export function isUpdateBlocked(proposal: Pick<CardOfxProposal, 'updateBlocked'>): boolean {
  return !!proposal.updateBlocked;
}

/** Why the amount cannot be updated, in words ("é dividido com Fulana; ajuste pelo Extrato"); null when it can. */
export function updateBlockedText(proposal: Pick<CardOfxProposal, 'updateBlocked'>): string | null {
  const block = proposal.updateBlocked;
  if (!block) return null;
  if (block.kind === 'installment') return importTx('impCardOfxPairBlockedInstallment');
  if (block.kind === 'recurrence') return importTx('impCardOfxPairBlockedRecurrence');
  return block.people.length > 0 ? importTx('impCardOfxPairBlockedSplitWith', { people: block.people.join(', ') }) : importTx('impCardOfxPairBlockedSplit');
}

export function groupChoice(
  selection: Readonly<CardOfxSelection>,
  apart: Readonly<CardOfxApart>,
  group: Pick<CardOfxGroupView, 'proposal' | 'sendable'>,
): CardOfxPairChoice {
  if (isGroupSelected(selection, group)) return 'update';
  return group.sendable && apart[group.proposal.group] === true ? 'create' : 'keep';
}

/** Sets the choice of a possible pair; the three are exclusive, so the tick and the "apart" flag never hold together. */
export function setGroupChoice(
  selection: Readonly<CardOfxSelection>,
  apart: Readonly<CardOfxApart>,
  group: Pick<CardOfxGroupView, 'proposal' | 'sendable'>,
  choice: CardOfxPairChoice,
): { selection: CardOfxSelection; apart: CardOfxApart } {
  const id = group.proposal.group;
  return {
    selection: { ...selection, [id]: group.sendable && choice === 'update' && !isUpdateBlocked(group.proposal) },
    apart: { ...apart, [id]: group.sendable && choice === 'create' },
  };
}

/** The possible pairs kept apart (only a sendable, unticked pair counts: the server refuses anything else). */
export function apartGroups(
  groups: ReadonlyArray<CardOfxGroupView>,
  selection: Readonly<CardOfxSelection>,
  apart: Readonly<CardOfxApart> | undefined,
): CardOfxGroupView[] {
  if (!apart) return [];
  return groups.filter((group) => group.sendable && isValuePair(group.proposal) && apart[group.proposal.group] === true && !isGroupSelected(selection, group));
}

// ---- Payment of the previous invoice ----------------------------------------------------------------------

export interface CardOfxPaymentChoice {
  /** The checkbox of the payment block. */
  apply: boolean;
  /** Account the payment comes from: only used (and required) when `paymentNeedsSource`. */
  sourceAccountId: string;
}

/**
 * The payment needs a source account chosen by the user: a payment to create, and an adjustment whose recorded
 * payment has no source account (the server answers 400 for that one without it; with a recorded account it
 * reuses that one).
 */
export function paymentNeedsSource(payment: Pick<CardOfxPayment, 'proposal' | 'recorded'> | null | undefined): boolean {
  if (payment?.proposal === 'create') return true;
  return payment?.proposal === 'adjust' && !payment.recorded?.sourceAccountId;
}

/** adjust and create are the only proposals there is something to apply for ('ok' or an unknown value: nothing). */
export function isPaymentActionable(payment: Pick<CardOfxPayment, 'proposal'> | null | undefined): boolean {
  return payment?.proposal === 'adjust' || payment?.proposal === 'create';
}

/**
 * Ticked by default when there is something to apply and the server does not say otherwise (`defaultApply: false`: the payment
 * exceeds the invoice it pays); the source account starts empty (an explicit choice).
 */
export function defaultPaymentChoice(payment: Pick<CardOfxPayment, 'proposal'> & { defaultApply?: boolean } | null | undefined): CardOfxPaymentChoice {
  return { apply: isPaymentActionable(payment) && payment?.defaultApply !== false, sourceAccountId: '' };
}

/** The sentence under the payment when it is above the invoice it pays (the server leaves it unticked); null otherwise. */
export function paymentExceedsNotice(
  payment: Pick<CardOfxPayment, 'amount' | 'invoiceMonthKey'> & { exceedsInvoice?: boolean; invoiceAmount?: number | null } | null | undefined,
  formatAmount: (value: number) => string,
): string | null {
  if (!payment || payment.exceedsInvoice !== true || typeof payment.invoiceAmount !== 'number') return null;
  return importTx('impCardOfxPaymentExceeds', {
    amount: formatAmount(payment.amount),
    month: monthKeyLabel(payment.invoiceMonthKey),
    invoice: formatAmount(payment.invoiceAmount),
  });
}

/**
 * Choice after a preview (re-)run: the tick stays while the payment line and its proposal are the same; the
 * source account the user picked is always kept (it only matters for `create`).
 */
export function reconcilePaymentChoice(
  prevPayment: Pick<CardOfxPayment, 'ref' | 'proposal'> | null | undefined,
  prevChoice: CardOfxPaymentChoice,
  nextPayment: (Pick<CardOfxPayment, 'ref' | 'proposal'> & { defaultApply?: boolean }) | null | undefined,
): CardOfxPaymentChoice {
  const same = !!prevPayment && !!nextPayment && prevPayment.ref === nextPayment.ref && prevPayment.proposal === nextPayment.proposal;
  return {
    apply: isPaymentActionable(nextPayment) && (same ? prevChoice.apply : nextPayment?.defaultApply !== false),
    sourceAccountId: prevChoice.sourceAccountId,
  };
}

/** What confirm receives: `sourceAccountId` only when the payment is applied and needs a source account. */
export function paymentDecision(
  payment: Pick<CardOfxPayment, 'proposal' | 'recorded'> | null | undefined,
  choice: CardOfxPaymentChoice,
): CardOfxPaymentDecision | null {
  if (payment?.proposal !== 'adjust' && payment?.proposal !== 'create') return null;
  if (!choice.apply) return { apply: false };
  return paymentNeedsSource(payment) ? { apply: true, sourceAccountId: choice.sourceAccountId } : { apply: true };
}

export const PAYMENT_SOURCE_PROBLEM = {
  get missing() { return importTx('impCardOfxPickSourceAccount'); },
  get notFound() { return importTx('impCardOfxSourceNotFound'); },
  get isCard() { return importTx('impCardOfxSourceIsCard'); },
  get inactive() { return importTx('impCardOfxSourceInactive'); },
} as const;

export interface CardOfxAccountRef {
  id: string;
  type: string;
  /** Inactive accounts cannot pay; absent counts as active. */
  isActive?: boolean;
}

/** Why the chosen account cannot pay the invoice; null when it can. */
export function paymentSourceProblem(sourceAccountId: string, accounts: readonly CardOfxAccountRef[]): string | null {
  if (!sourceAccountId) return PAYMENT_SOURCE_PROBLEM.missing;
  const account = accounts.find((a) => a.id === sourceAccountId);
  if (!account) return PAYMENT_SOURCE_PROBLEM.notFound;
  if (account.type === AccountType.CREDIT) return PAYMENT_SOURCE_PROBLEM.isCard;
  if (account.isActive === false) return PAYMENT_SOURCE_PROBLEM.inactive;
  return null;
}

/** Accounts the payment can come from: every active account that is not a credit card (the card itself included). */
export function paymentSourceAccounts<T extends CardOfxAccountRef>(accounts: readonly T[]): T[] {
  return accounts.filter((a) => a.type !== AccountType.CREDIT && a.isActive !== false);
}

// ---- Category map -----------------------------------------------------------------------------------------

/**
 * Category map for the request: only the merchants of the ticked create proposals (the server creates every
 * `create` target it receives, used or not). Lines and entries meet by type and normalized key, like the
 * monthly sheet; the choices are the ones the sheet importer remembers for the household.
 */
export function categoryMapForCreates(
  categoryMap: readonly MaxFinCategoryMapEntry[],
  selectedCreates: ReadonlyArray<Pick<CardOfxGroupView, 'lines'>>,
  choices: Readonly<Record<string, MaxFinCategoryTargetInput>>,
  customIdsByType: Readonly<Record<MaxFinTransactionType, ReadonlySet<string>>>,
): MaxFinCategoryMapInput[] {
  const used = new Set<string>();
  for (const group of selectedCreates) {
    for (const line of group.lines) used.add(categoryChoiceKey(line.type, line.merchant));
  }
  return categoryMap
    .filter((entry) => used.has(categoryChoiceKey(entry.type, entry.key)))
    .map((entry) => ({ key: entry.key, type: entry.type, target: effectiveCategoryTarget(entry, choices, customIdsByType) }));
}

// ---- Confirm payload (single source for the numbers on screen and the request) ----------------------------

/** A preview line as confirm takes it back: the statement fields, without status and group. */
export function toConfirmLine(line: CardOfxLine): CardOfxConfirmLine {
  return {
    ref: line.ref,
    fitid: line.fitid,
    date: line.date,
    amount: line.amount,
    type: line.type,
    kind: line.kind,
    memo: line.memo,
    merchant: line.merchant,
    installment: line.installment ? { number: line.installment.number, total: line.installment.total } : null,
  };
}

export interface CardOfxConfirmContext {
  /** The accounts of the household, used to check the source account of a payment. */
  accounts: readonly CardOfxAccountRef[];
  customIdsByType: Readonly<Record<MaxFinTransactionType, ReadonlySet<string>>>;
  /** Group -> person id of the lines that belong to another person (an empty id means "mine"). */
  otherPeople?: Readonly<Record<string, string>>;
  /** Possible pairs the user keeps apart ("create another"): they go in `createInstead`, not in `selectedGroups`. */
  apart?: Readonly<CardOfxApart>;
}

/** Only a new purchase or an advance payment can belong to another person (a pairing with a sheet row keeps its own row). */
export function isOtherPersonAssignable(group: Pick<CardOfxGroupView, 'section' | 'sendable'>): boolean {
  return group.sendable && (group.section === 'new' || group.section === 'advance');
}

/** Sets (or, with an empty id, clears) the person of a group, leaving the others as they are. */
export function setOtherPerson(current: Readonly<Record<string, string>>, group: string, personId: string): Record<string, string> {
  const next = { ...current };
  if (personId === '') delete next[group];
  else next[group] = personId;
  return next;
}

/** "3 linhas de outras pessoas"; null when there is none. */
export function otherPeopleSummary(totals: { lines: number }): string | null {
  if (totals.lines <= 0) return null;
  return countLabel(totals.lines, importTx('impCardOfxOtherPersonLine'), importTx('impCardOfxOtherPeopleLines'));
}

export interface CardOfxKindTotals {
  /** Ticked groups of the kind. */
  groups: number;
  /** OFX lines they cover. */
  lines: number;
  /** Net of those lines, integer cents (purchases minus credits). */
  cents: number;
}

export interface CardOfxTotals {
  /** Groups that will be sent. */
  groups: number;
  enriched: CardOfxKindTotals;
  consumed: CardOfxKindTotals;
  created: CardOfxKindTotals & { futureInstallments: number };
  reversal: CardOfxKindTotals;
  /** Ticked advance payments: credits that will be recorded on the card (outside the OFX total). */
  advance: CardOfxKindTotals;
  /** Ticked groups (and their lines) that go to another person. */
  otherPeople: { groups: number; lines: number };
  /** Lines already in Prumo (payments excluded), at the OFX amounts. */
  reconciled: { lines: number; cents: number };
  /** Card transactions of the month that no OFX line matched (they stay as they are). */
  sheetOnly: { count: number; cents: number };
  /** The statement as the server totals it: purchases minus refunds and discounts, payments excluded. */
  ofxCents: number;
  /**
   * The invoice in Prumo after the confirm, on the same basis (payments excluded): the lines already reconciled
   * (at their OFX amounts: the stored amounts are not in the preview), every sheet row and future installment
   * a proposal points to, ticked or not (it exists either way: ticking only links and enriches it), the lines of
   * the ticked create and reversal groups (they become new transactions), and the transactions of the month that
   * no OFX line matched.
   */
  prumoCents: number;
  /** ofxCents − prumoCents. */
  differenceCents: number;
  /** What confirm does to the payment of the previous invoice. */
  payment: { action: 'adjust' | 'create' | null; cents: number };
}

export interface CardOfxBuiltConfirm {
  payload: CardOfxConfirmRequest;
  sections: CardOfxSections;
  /** Groups that will be sent, in the order of the proposals. */
  selected: CardOfxGroupView[];
  totals: CardOfxTotals;
  /** There is something that could be sent at all: a group, or a payment to adjust or create. */
  hasSelectable: boolean;
  /** Why the payment cannot go as chosen; null when it can or when it is not applied. */
  paymentProblem: string | null;
  /** Ticked groups that share an OFX line or a stored transaction with another ticked group. */
  conflicts: string[];
  /** Possible pairs kept apart: their lines become new purchases (sent in `createInstead`). */
  apart: CardOfxGroupView[];
}

const emptyKindTotals = (): CardOfxKindTotals => ({ groups: 0, lines: 0, cents: 0 });

/**
 * Builds what confirm sends AND the numbers the dialog shows, from the same groups, so they cannot diverge.
 * Every line of the preview is echoed (the server recomputes the reconciliation from them); only ticked groups
 * that can be sent go in `selectedGroups`.
 */
export function buildCardOfxConfirm(
  preview: CardOfxPreviewResponse,
  selection: Readonly<CardOfxSelection>,
  categoryChoices: Readonly<Record<string, MaxFinCategoryTargetInput>>,
  paymentChoice: CardOfxPaymentChoice,
  context: CardOfxConfirmContext,
): CardOfxBuiltConfirm {
  const sections = buildCardOfxSections(preview);
  const selected = sections.groups.filter((group) => isGroupSelected(selection, group));
  const apart = apartGroups(sections.groups, selection, context.apart);
  const apartIds = new Set(apart.map((group) => group.proposal.group));

  const enriched = emptyKindTotals();
  const consumed = emptyKindTotals();
  const created = { ...emptyKindTotals(), futureInstallments: 0 };
  const reversal = emptyKindTotals();
  const advance = emptyKindTotals();
  for (const group of selected) {
    const bucket = group.section === 'matched' ? enriched : group.section === 'futures' ? consumed : group.section === 'new' ? created : group.section === 'advance' ? advance : reversal;
    bucket.groups += 1;
    bucket.lines += group.lines.length;
    bucket.cents += group.netCents;
    if (group.section === 'new') created.futureInstallments += Math.max(0, group.proposal.futureInstallments ?? 0);
  }
  // A pair kept apart: its line is created as a new purchase beside the Prumo row, which keeps its amount.
  for (const group of apart) {
    created.groups += 1;
    created.lines += group.lines.length;
    created.cents += group.netCents;
  }

  // Ticked groups must not claim the same OFX line or the same stored transaction (e.g. two ambiguous sums).
  const conflicts = new Set<string>();
  const lineOwner = new Map<string, string>();
  const targetOwner = new Map<string, string>();
  const claim = (owners: Map<string, string>, key: string, id: string) => {
    const owner = owners.get(key);
    if (owner === undefined) owners.set(key, id);
    else if (owner !== id) {
      conflicts.add(owner);
      conflicts.add(id);
    }
  };
  for (const group of selected) {
    for (const line of group.lines) claim(lineOwner, line.ref, group.proposal.group);
    const targetId = group.proposal.target?.transactionId;
    if (targetId) claim(targetOwner, targetId, group.proposal.group);
  }

  const reconciledLines = sections.reconciled.filter((line) => line.kind !== 'payment');
  const reconciledCents = sumSignedCents(reconciledLines);
  const targets = new Set<string>();
  let prumoCents = reconciledCents;
  for (const group of sections.groups) {
    // An advance payment (paired with a sheet credit, or recorded from the OFX): payments are outside the OFX total, so outside this one too.
    if (group.hasPayment) continue;
    if ((group.proposal.kind === 'enrich-merge' || group.proposal.kind === 'enrich-near' || group.proposal.kind === 'enrich-recurrence') && group.proposal.target) {
      // A ticked merge (or near-amount adoption, or recurrence pairing) leaves ONE row with the bank amount; unticked, the row and the ones it would absorb stay as they are.
      const target = group.proposal.target;
      if (targets.has(target.transactionId)) continue;
      targets.add(target.transactionId);
      if (isGroupSelected(selection, group)) {
        prumoCents += group.netCents;
      } else {
        prumoCents += signedCents(target.amount, target.type) + sumSignedCents(group.proposal.absorbed ?? []);
        if (apartIds.has(group.proposal.group)) prumoCents += group.netCents;
      }
      continue;
    }
    if (group.section === 'matched' || group.section === 'futures') {
      const target = group.proposal.target;
      if (target && !targets.has(target.transactionId)) {
        const consumed = group.section === 'futures';
        const ticked = isGroupSelected(selection, group);
        // A future installment left alone belongs to the month of its own date, not to this invoice.
        if (consumed && !ticked && !(target.date >= preview.period.start && target.date <= preview.period.end)) continue;
        targets.add(target.transactionId);
        // Consuming a future writes the bank amount into it; every other target keeps the amount it has.
        const written = consumed && ticked ? group.lines.find((line) => line.type === target.type)?.amount : undefined;
        prumoCents += signedCents(written ?? target.amount, target.type);
      }
    } else if ((group.section === 'new' || group.section === 'reversal') && isGroupSelected(selection, group)) {
      prumoCents += group.netCents;
    }
  }
  const sheetOnly = sections.sheetOnly.filter((row) => !targets.has(row.transactionId));
  const sheetOnlyCents = sumSignedCents(sheetOnly);
  prumoCents += sheetOnlyCents;
  const ofxCents = toSignedCents(preview.ofxTotal);

  const payment = preview.payment ?? null;
  const decision = paymentDecision(payment, paymentChoice);
  const paymentAction = decision?.apply ? (payment?.proposal === 'create' ? 'create' : 'adjust') : null;
  const paymentProblem = paymentNeedsSource(payment) && paymentChoice.apply
    ? paymentSourceProblem(paymentChoice.sourceAccountId, context.accounts)
    : null;

  const assigned = selected.filter((group) => isOtherPersonAssignable(group) && (context.otherPeople?.[group.proposal.group] ?? '') !== '');
  const otherPeople = assigned.map((group) => ({ group: group.proposal.group, personId: context.otherPeople![group.proposal.group]! }));

  const payload: CardOfxConfirmRequest = {
    accountId: preview.accountId,
    monthKey: preview.monthKey,
    lines: preview.lines.map(toConfirmLine),
    ...(typeof preview.ledgerBalance === 'number' && Number.isFinite(preview.ledgerBalance) ? { ledgerBalance: preview.ledgerBalance } : {}),
    ...(typeof preview.payment?.ref === 'string' && preview.payment.ref !== '' ? { paymentLineRef: preview.payment.ref } : {}),
    selectedGroups: selected.map((group) => group.proposal.group),
    ...(apart.length > 0 ? { createInstead: apart.map((group) => group.proposal.group) } : {}),
    // The closing date only for a month derived from the file; a month chosen by hand follows the month (the server's rule).
    ...(preview.monthSource === 'override' ? { monthSource: 'override' as const } : { monthSource: 'statement' as const }),
    ...(preview.monthSource !== 'override' && typeof preview.period?.end === 'string' && preview.period.end !== '' ? { periodEnd: preview.period.end } : {}),
    categoryMap: categoryMapForCreates(
      preview.categoryMap ?? [],
      [...selected.filter((group) => group.section === 'new'), ...apart],
      categoryChoices,
      context.customIdsByType,
    ),
    payment: decision,
    ...(otherPeople.length > 0 ? { otherPeople } : {}),
  };

  return {
    payload,
    sections,
    selected,
    totals: {
      groups: selected.length + apart.length,
      enriched,
      consumed,
      created,
      reversal,
      advance,
      otherPeople: { groups: assigned.length, lines: assigned.reduce((sum, group) => sum + group.lines.length, 0) },
      reconciled: { lines: reconciledLines.length, cents: reconciledCents },
      sheetOnly: { count: sheetOnly.length, cents: sheetOnlyCents },
      ofxCents,
      prumoCents,
      differenceCents: ofxCents - prumoCents,
      payment: { action: paymentAction, cents: payment ? toCents(payment.amount) : 0 },
    },
    hasSelectable: sections.groups.some((group) => group.sendable) || isPaymentActionable(payment),
    paymentProblem,
    conflicts: [...conflicts],
    apart,
  };
}

export interface CardOfxBlocker {
  code: 'needs-refresh' | 'too-many' | 'nothing-to-do' | 'none-selected' | 'conflict' | 'payment-source';
  message: string;
}

/**
 * Why Confirm must stay disabled; null when it can go. `needsRefresh` (a confirm failed and the preview was not
 * refreshed since) is required on purpose: a caller that forgets it would let a stale preview be confirmed again.
 */
export function cardOfxConfirmBlocker(built: CardOfxBuiltConfirm | null, needsRefresh: boolean): CardOfxBlocker | null {
  // A failed confirm may have applied part of the proposals: the preview on screen is stale until it runs again.
  if (needsRefresh) return { code: 'needs-refresh', message: importTx('impPreviewRefresh') };
  if (!built) return { code: 'none-selected', message: importTx('impSelectAtLeastOneProposal') };
  const lineCount = built.payload.lines.length;
  if (lineCount > CARD_OFX_MAX_LINES) {
    return {
      code: 'too-many',
      message: importTx('impCardOfxTooManyLines', { count: lineCount, limit: CARD_OFX_MAX_LINES }),
    };
  }
  if (!built.hasSelectable) return { code: 'nothing-to-do', message: importTx('impNothingToImport') };
  if (built.selected.length === 0 && built.apart.length === 0 && built.payload.payment?.apply !== true) {
    return { code: 'none-selected', message: importTx('impSelectProposalOrPayment') };
  }
  if (built.conflicts.length > 0) {
    return {
      code: 'conflict',
      message: importTx('impTwoProposalsSameLine'),
    };
  }
  if (built.paymentProblem) return { code: 'payment-source', message: built.paymentProblem };
  return null;
}

// ---- "Novas" in a month that already has sheet rows -------------------------------------------------------

export interface CardOfxNewLinesNotice {
  /** OFX lines left without a match (the lines of the create proposals) and their net. */
  ofxLines: number;
  ofxCents: number;
  /** Transactions of the month left without a match and their net. */
  sheetRows: number;
  sheetCents: number;
}

/**
 * The server leaves the new lines unticked when the month already has sheet rows (it warns comparing what is
 * left on each side): the same comparison for the "Novas" section. Null when no create proposal comes unticked.
 */
export function newLinesNotice(sections: Pick<CardOfxSections, 'created' | 'sheetOnly'>): CardOfxNewLinesNotice | null {
  if (!sections.created.some((group) => group.sendable && group.proposal.defaultSelected !== true)) return null;
  return {
    ofxLines: sections.created.reduce((sum, group) => sum + group.lines.length, 0),
    ofxCents: sections.created.reduce((sum, group) => sum + group.netCents, 0),
    sheetRows: sections.sheetOnly.length,
    sheetCents: sumSignedCents(sections.sheetOnly),
  };
}

// ---- Labels -----------------------------------------------------------------------------------------------

export function cardOfxMonthSourceLabel(source: string): string {
  switch (source) {
    case 'statement':
      return importTx('impByStatementClosing');
    case 'override':
      return 'informado manualmente';
    default:
      return '';
  }
}

/** Marker of a credit or payment line; null for a purchase (or a kind this client does not know). */
export function lineKindLabel(kind: string): string | null {
  switch (kind) {
    case 'refund':
      return 'estorno';
    case 'discount':
      return 'desconto';
    case 'payment':
      return 'pagamento';
    default:
      return null;
  }
}

// ---- Result of a confirmed import -------------------------------------------------------------------------

export function PAYMENTS_NOT_APPLIED_TEXT(): string {
  return importTx('impCardOfxPaymentsNotApplied');
}

/** The server skipped the payment and the advance payments because the preview no longer tells them apart ("Reabra a prévia"). */
export function paymentsNotApplied(result: Pick<CardOfxConfirmResponse, 'warnings'>): boolean {
  return (result.warnings ?? []).some((warning) => /reabra a prévia/i.test(warning));
}

/** One item per thing that changed, for the result step; empty when nothing did. */
export function cardOfxResultLines(
  result: CardOfxConfirmResponse,
  formatAmount: (value: number) => string,
  formatDate: (isoDate: string) => string,
): string[] {
  const lines: string[] = [];
  if (result.enriched > 0) {
    lines.push(countLabel(result.enriched, importTx('impCardOfxEnrichedOne'), importTx('impCardOfxEnrichedMany')));
  }
  if ((result.absorbedRows ?? 0) > 0) {
    lines.push(countLabel(result.absorbedRows ?? 0, importTx('impCardOfxAbsorbedMergeOne'), importTx('impCardOfxAbsorbedMergeMany')));
  }
  if (result.consumedFutures > 0) {
    lines.push(countLabel(result.consumedFutures, importTx('impCardOfxFutureReplacedOne'), importTx('impCardOfxFutureReplacedMany')));
  }
  const futures = result.futureInstallments > 0
    ? countLabel(result.futureInstallments, importTx('impFutureGeneratedOne'), importTx('impFutureGeneratedMany'))
    : null;
  if (result.created > 0) {
    const created = countLabel(result.created, importTx('impTransactionCreatedOne'), importTx('impTransactionCreatedMany'));
    lines.push(futures ? importTx('impCreatedPlusFutures', { created, futures: countLabel(result.futureInstallments, importTx('impFutureOne'), importTx('impFutureMany')) }) : created);
  } else if (futures) {
    lines.push(futures);
  }
  if (result.reversalsImported > 0) {
    lines.push(countLabel(result.reversalsImported, importTx('impCardOfxRefundPairOne'), importTx('impCardOfxRefundPairMany')));
  }
  if ((result.advancePayments ?? 0) > 0) {
    lines.push(countLabel(result.advancePayments ?? 0, importTx('impCardOfxAdvanceRecordedOne'), importTx('impCardOfxAdvanceRecordedMany')));
  }
  if ((result.sharedWithPeople ?? 0) > 0) {
    lines.push(countLabel(result.sharedWithPeople ?? 0, importTx('impCardOfxSharedOne'), importTx('impCardOfxSharedMany')));
  }
  if ((result.settlementsRecorded ?? 0) > 0) {
    lines.push(countLabel(result.settlementsRecorded ?? 0, importTx('impCardOfxSettlementOne'), importTx('impCardOfxSettlementMany')));
  }
  if (result.payment) {
    const verb = result.payment.action === 'adjusted' ? importTx('impCardOfxAdjusted') : importTx('impCardOfxRecorded');
    lines.push(importTx('impCardOfxPaymentLine', { verb, amount: formatAmount(result.payment.amount), date: formatDate(result.payment.date) }));
  }
  const categories = result.createdCategories ?? [];
  if (categories.length > 0) {
    lines.push(`${countLabel(categories.length, 'categoria criada', 'categorias criadas')}: ${categories.map((c) => c.name).join(', ')}`);
  }
  if (result.skipped > 0) {
    lines.push(countLabel(result.skipped, importTx('impCardOfxSkippedOne'), importTx('impCardOfxSkippedMany')));
  }
  if (paymentsNotApplied(result)) lines.push(PAYMENTS_NOT_APPLIED_TEXT());
  return lines;
}

/** Toast text after a confirmed import; zero-valued parts are omitted. */
export function buildCardOfxSummary(result: CardOfxConfirmResponse, formatAmount: (value: number) => string): string {
  const parts: string[] = [];
  if (result.enriched > 0) parts.push(countLabel(result.enriched, importTx('impCardOfxEnrichedShortOne'), importTx('impCardOfxEnrichedShortMany')));
  if ((result.absorbedRows ?? 0) > 0) parts.push(countLabel(result.absorbedRows ?? 0, importTx('impCardOfxAbsorbedShortOne'), importTx('impCardOfxAbsorbedShortMany')));
  if (result.consumedFutures > 0) parts.push(countLabel(result.consumedFutures, 'parcela futura consumida', 'parcelas futuras consumidas'));
  if (result.created > 0) parts.push(countLabel(result.created, importTx('impTransactionCreatedOne'), importTx('impTransactionCreatedMany')));
  if (result.futureInstallments > 0) parts.push(countLabel(result.futureInstallments, 'parcela futura gerada', 'parcelas futuras geradas'));
  if (result.reversalsImported > 0) parts.push(countLabel(result.reversalsImported, 'compra/estorno importado', 'compras/estornos importados'));
  if ((result.advancePayments ?? 0) > 0) parts.push(countLabel(result.advancePayments ?? 0, importTx('impCardOfxAdvanceRecordedOne'), importTx('impCardOfxAdvanceRecordedMany')));
  if (result.payment) {
    parts.push(`pagamento ${result.payment.action === 'adjusted' ? importTx('impCardOfxAdjusted') : importTx('impCardOfxRecorded')} (${formatAmount(result.payment.amount)})`);
  }
  const categories = result.createdCategories?.length ?? 0;
  if (categories > 0) parts.push(countLabel(categories, 'categoria criada', 'categorias criadas'));
  if (result.skipped > 0) parts.push(countLabel(result.skipped, 'proposta ignorada', 'propostas ignoradas'));
  if (paymentsNotApplied(result)) parts.push(importTx('impCardOfxPaymentsNotAppliedShort'));
  let text = parts.length > 0 ? importTx('impCardOfxImported', { parts: parts.join(', ') }) : importTx('impCardOfxImportedNothing');
  const warnings = result.warnings?.length ?? 0;
  if (warnings > 0) text += ` ${countLabel(warnings, 'aviso', 'avisos')}.`;
  return text;
}

export const CARD_OFX_REFRESH_NOTICE =
  importTx('impCardOfxRefreshReconciled');

/** Error text for a failed confirm: the reason plus what to do next. */
export function cardOfxFailureMessage(reason: string): string {
  const head = reason.trim() || importTx('impCouldNotConfirm');
  return `${/[.!?]$/.test(head) ? head : `${head}.`} ${CARD_OFX_REFRESH_NOTICE}`;
}
