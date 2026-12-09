/**
 * "Fechamento da fatura" of the card OFX preview: the OFX total against what the card holds in the statement period,
 * the delta between them and its explanation. The server computes it for the proposals ticked by default
 * (`preview.closing`); this module recomputes it for the selection on screen from the same contract, so the numbers
 * move as the user ticks and unticks. Pure, like cardOfx.ts: no React, no axios, integer cents.
 *
 * The server's formula (card-ofx-closing.ts): delta = ofxTotal - recordedTotal, and
 *   delta = uncreated + heldMatches - sheetOnlyInPeriod - foreignInPeriod - advancePayments + residual.
 * Ticking or unticking a proposal only moves what that proposal contributes to recordedTotal, uncreated, heldMatches
 * and advancePayments (sheetOnlyInPeriod and foreignInPeriod concern rows no proposal points to), so the live value is
 * the server value plus, per proposal whose tick differs from the server default, the difference of its contributions.
 * Where that cannot be done exactly (a kind this client does not know, a proposal with a ref missing from the lines,
 * a match with no target) the server value is shown and labelled "com a seleção padrão".
 */
import { importTx } from './importTexts';
import { signedCents } from './cardOfx';
import type { CardOfxGroupView, CardOfxSelection } from './cardOfx';
import { countLabel, toSignedCents } from './maxfinPayload';
import type { CardOfxClosing } from '../hooks/api/useImportCardOfx';

/** |residual| up to this is "explained" (the server's CLOSING_TOLERANCE_CENTS). */
export const CLOSING_TOLERANCE_CENTS = 5;

export interface ClosingComponentsCents {
  uncreated: number;
  heldMatches: number;
  sheetOnlyInPeriod: number;
  foreignInPeriod: number;
  advancePayments: number;
  residual: number;
}

/**
 * default: the selection is the server's default, the numbers are the server's. live: recomputed for the selection.
 * server-default: the selection differs but cannot be recomputed exactly; the numbers are the server's, for the default.
 */
export type ClosingBasis = 'default' | 'live' | 'server-default';

export interface ClosingView {
  periodStart: string;
  periodEnd: string;
  endInclusive: boolean;
  ofxCents: number;
  recordedCents: number;
  /** ofxCents - recordedCents: positive = the card holds less than the bank charged. */
  deltaCents: number;
  components: ClosingComponentsCents;
  sheetOnlyOutsideCents: number;
  /** |residual| within the tolerance. */
  explained: boolean;
  basis: ClosingBasis;
  /** Proposals whose tick differs from the server default. */
  changedGroups: number;
}

const toCentsView = (closing: CardOfxClosing): Omit<ClosingView, 'basis' | 'changedGroups'> => {
  const c = closing.components ?? ({} as CardOfxClosing['components']);
  const residual = toSignedCents(c.residual ?? 0);
  return {
    periodStart: closing.periodStart,
    periodEnd: closing.periodEnd,
    endInclusive: closing.endInclusive === true,
    ofxCents: toSignedCents(closing.ofxTotal),
    recordedCents: toSignedCents(closing.recordedTotal),
    deltaCents: toSignedCents(closing.delta),
    components: {
      uncreated: toSignedCents(c.uncreated ?? 0),
      heldMatches: toSignedCents(c.heldMatches ?? 0),
      sheetOnlyInPeriod: toSignedCents(c.sheetOnlyInPeriod ?? 0),
      foreignInPeriod: toSignedCents(c.foreignInPeriod ?? 0),
      advancePayments: toSignedCents(c.advancePayments ?? 0),
      residual,
    },
    sheetOnlyOutsideCents: toSignedCents(closing.sheetOnlyOutsidePeriod ?? 0),
    explained: Math.abs(residual) <= CLOSING_TOLERANCE_CENTS,
  };
};

/** What the server's own numbers say, with no recomputation. */
export function serverClosingView(closing: CardOfxClosing, basis: ClosingBasis = 'default', changedGroups = 0): ClosingView {
  return { ...toCentsView(closing), basis, changedGroups };
}

interface Effect {
  recorded: number;
  uncreated: number;
  held: number;
  advance: number;
}

const NO_EFFECT: Effect = { recorded: 0, uncreated: 0, held: 0, advance: 0 };

/** The proposal can be recomputed exactly: known kind, every ref among the lines, and a target when it is a match. */
function recomputable(group: CardOfxGroupView): boolean {
  if (group.section === 'other' || group.missingRefs.length > 0) return false;
  if (group.section === 'new' || group.section === 'reversal' || group.section === 'advance') return true;
  return !!group.proposal.target;
}

/**
 * What a proposal contributes to the closing when it is ticked (`selected`) or not, mirroring the server: a created
 * purchase adds its lines dated in the period to the card, an unticked one is `uncreated`; a ticked match writes
 * the result date (and, for merges and consumed futures, the bank amount) into the target and drops the absorbed
 * rows, an unticked one leaves the rows as they are and counts the difference as `heldMatches`.
 */
function effectOf(group: CardOfxGroupView, selected: boolean, inPeriod: (date: string) => boolean): Effect {
  const { proposal } = group;
  if (group.section === 'new') {
    if (!selected) return { ...NO_EFFECT, uncreated: group.netCents };
    const recorded = group.lines.reduce((sum, line) => sum + (inPeriod(line.date) ? signedCents(line.amount, line.type) : 0), 0);
    return { ...NO_EFFECT, recorded };
  }
  if (group.section === 'advance') {
    // Ticked: the credit (a negative amount) joins the card on the bank day and counts as an advance payment.
    // Unticked: nothing is recorded and the payment is not in the OFX total, so there is nothing to explain.
    if (!selected) return NO_EFFECT;
    const line = group.lines.find((l) => l.ref === proposal.refs[0]) ?? group.lines[0];
    const cents = line && inPeriod(line.date) ? signedCents(line.amount, line.type) : 0;
    return { ...NO_EFFECT, recorded: cents, advance: cents };
  }
  if (group.section === 'reversal') return selected ? NO_EFFECT : { ...NO_EFFECT, uncreated: group.netCents };
  const target = proposal.target;
  if (!target) return NO_EFFECT;
  if (selected) {
    // Merges, consumed futures, near-amount adoptions and recurrence pairings write the bank amount into the row; the other matches keep the sheet's.
    const cents = proposal.kind === 'enrich-merge' || proposal.kind === 'consume-future' || proposal.kind === 'enrich-near' || proposal.kind === 'enrich-recurrence' ? group.netCents : signedCents(target.amount, target.type);
    const counted = inPeriod(proposal.result?.date ?? target.date) ? cents : 0;
    // An advance payment line is not in the OFX total; the sheet credit it pairs with stays in the card total.
    const advance = group.lines.length > 0 && group.lines.every((line) => line.kind === 'payment') ? counted : 0;
    return { ...NO_EFFECT, recorded: counted, advance };
  }
  const standing = [target, ...(proposal.absorbed ?? [])]
    .filter((row) => inPeriod(row.date))
    .reduce((sum, row) => sum + signedCents(row.amount, row.type), 0);
  return { ...NO_EFFECT, recorded: standing, held: group.netCents - standing };
}

/**
 * The closing for the selection on screen. Null when the server sent none (an older server). With the default
 * selection the numbers are the server's own; with another they are recomputed, or, when a changed proposal cannot be
 * recomputed exactly, the server's with `basis: 'server-default'`.
 */
export function buildClosingView(
  closing: CardOfxClosing | null | undefined,
  groups: ReadonlyArray<CardOfxGroupView>,
  selection: Readonly<CardOfxSelection>,
): ClosingView | null {
  if (!closing) return null;
  const changed = groups.filter((group) => {
    const current = group.sendable && selection[group.proposal.group] === true;
    return current !== (group.proposal.defaultSelected === true);
  });
  if (changed.length === 0) return serverClosingView(closing, 'default', 0);
  if (!changed.every(recomputable)) return serverClosingView(closing, 'server-default', changed.length);

  const base = toCentsView(closing);
  const start = closing.periodStart;
  const end = closing.periodEnd;
  const inPeriod = (date: string) => date >= start && (closing.endInclusive ? date <= end : date < end);
  let recorded = base.recordedCents;
  const components = { ...base.components };
  for (const group of changed) {
    const was = effectOf(group, group.proposal.defaultSelected === true, inPeriod);
    const now = effectOf(group, group.sendable && selection[group.proposal.group] === true, inPeriod);
    recorded += now.recorded - was.recorded;
    components.uncreated += now.uncreated - was.uncreated;
    components.heldMatches += now.held - was.held;
    components.advancePayments += now.advance - was.advance;
  }
  const deltaCents = base.ofxCents - recorded;
  components.residual = deltaCents - (components.uncreated + components.heldMatches - components.sheetOnlyInPeriod - components.foreignInPeriod - components.advancePayments);
  return {
    ...base,
    recordedCents: recorded,
    deltaCents,
    components,
    explained: Math.abs(components.residual) <= CLOSING_TOLERANCE_CENTS,
    basis: 'live',
    changedGroups: changed.length,
  };
}

// ---- Texts --------------------------------------------------------------------------------------------------------

export type ClosingRowKey = keyof ClosingComponentsCents;

export interface ClosingRow {
  key: ClosingRowKey;
  label: string;
  hint: string;
  /** Its contribution to the delta, with sign (+ makes the card hold less than the bank, - more). */
  cents: number;
}

const ROW_TEXT: Record<ClosingRowKey, { label: string; hint: string; sign: 1 | -1 }> = {
  uncreated: {
    get label() { return importTx('impClosingNotImportedLabel'); },
    get hint() { return importTx('impClosingNotImportedHint'); },
    sign: 1,
  },
  heldMatches: {
    get label() { return importTx('impClosingUnpairedLabel'); },
    get hint() { return importTx('impClosingUnpairedHint'); },
    sign: 1,
  },
  sheetOnlyInPeriod: {
    get label() { return importTx('impClosingSheetNoPairLabel'); },
    get hint() { return importTx('impClosingSheetNoPairHint'); },
    sign: -1,
  },
  foreignInPeriod: {
    get label() { return importTx('impClosingOtherLabel'); },
    get hint() { return importTx('impClosingOtherHint'); },
    sign: -1,
  },
  advancePayments: {
    get label() { return importTx('impClosingAdvanceLabel'); },
    get hint() { return importTx('impClosingAdvanceHint'); },
    sign: -1,
  },
  residual: {
    get label() { return importTx('impClosingRestLabel'); },
    get hint() { return importTx('impClosingRestHint'); },
    sign: 1,
  },
};

/** The rows that explain the delta: the ones with a value, and always the residual (the last line of the account). */
export function closingRows(view: Pick<ClosingView, 'components'>): ClosingRow[] {
  const order: ClosingRowKey[] = ['uncreated', 'heldMatches', 'sheetOnlyInPeriod', 'foreignInPeriod', 'advancePayments', 'residual'];
  return order
    .filter((key) => key === 'residual' || view.components[key] !== 0)
    .map((key) => ({ key, label: ROW_TEXT[key].label, hint: ROW_TEXT[key].hint, cents: ROW_TEXT[key].sign * view.components[key] }));
}

/** Where the numbers come from, next to the title. */
export function closingBasisLabel(view: Pick<ClosingView, 'basis' | 'changedGroups'>): string {
  switch (view.basis) {
    case 'live':
      return importTx('impClosingRecalc', { count: countLabel(view.changedGroups, importTx('impClosingDiffOne'), importTx('impClosingDiffMany')) });
    case 'server-default':
      return importTx('impClosingDefaultNotRecalc');
    default:
      return importTx('impClosingDefault');
  }
}

/** One line on the state of the account: closes, or by how much and which way it does not. */
export function closingHeadline(view: Pick<ClosingView, 'deltaCents'>, formatCents: (cents: number) => string): string {
  if (view.deltaCents === 0) return importTx('impClosingMatches');
  const amount = formatCents(Math.abs(view.deltaCents));
  return view.deltaCents > 0
    ? importTx('impClosingLess', { amount })
    : importTx('impClosingMore', { amount });
}

export interface ClosingResidualStatus {
  tone: 'green' | 'yellow' | 'orange';
  /** The chip: "explicada" only when nothing is left; the cents that remain are named. */
  chip: string;
  /** The sentence under the rows. */
  verdict: string;
}

/**
 * The residual in words. `explained` is the server's flag (|residual| within 5 cents; for a recomputed selection the
 * same rule): it is shown as it is, but "explicada" is said only when no cent is left, so a residual of a few cents
 * never reads as fully accounted for.
 */
export function closingResidualStatus(
  view: Pick<ClosingView, 'explained' | 'components'>,
  formatCents: (cents: number) => string,
): ClosingResidualStatus {
  const left = Math.abs(view.components.residual);
  if (left === 0 && view.explained) return { tone: 'green', chip: importTx('impClosingChipExplained'), verdict: importTx('impClosingVerdictExplained') };
  if (view.explained) {
    return {
      tone: 'yellow',
      chip: importTx('impClosingChipTolerance', { left: formatCents(left) }),
      verdict: importTx('impClosingVerdictTolerance', { left: formatCents(left), tolerance: CLOSING_TOLERANCE_CENTS }),
    };
  }
  return {
    tone: 'orange',
    chip: importTx('impClosingChipUnexplained', { left: formatCents(left) }),
    verdict: importTx('impClosingVerdictUnexplained'),
  };
}
