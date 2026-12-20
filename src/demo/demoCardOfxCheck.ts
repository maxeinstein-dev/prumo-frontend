/**
 * P50 ticket 09: the demo answers the preview of a card invoice OFX with the check (what matches, what is missing, what is
 * extra), whatever file is sent: two refunds the bank credited that Prumo does not have, a purchase Prumo holds in cash that
 * the bank charges in 2x (P50 14: 179,99 in Prumo, 2 x 90,00 at the bank), and two lines that match. Every store and amount is invented. Closing the check (`refsOnly`)
 * answers that nothing was written; every correction is refused like every write of the demo.
 * P50 12: the first refund reads its purchase ("Estorno de: Assinatura Exemplo, <data>"); the second has two purchases of
 * the same store and opens the choice.
 */
import { DEMO_CARD_ID, DEMO_HOUSEHOLD_ID, addDays, type DemoWorld } from './demoData';
import type { CardOfxConfirmResponse, CardOfxLine, CardOfxPreviewResponse, CardOfxProposal, CardOfxRefundPurchase } from '../hooks/api/useImportCardOfx';

const line = (n: number, memo: string, amount: number, date: string, over: Partial<CardOfxLine> = {}): CardOfxLine => ({
  ref: `ofx:DEMO${n}:0000000${n}`, fitid: `DEMO${n}`, date, amount, type: 'EXPENSE', kind: 'purchase', memo,
  merchant: memo.replace(/ - Parcela \d+\/\d+$/, ''), installment: null, status: 'proposed', group: null, ...over,
});

const create = (group: string, refs: string[]): CardOfxProposal => ({
  group, kind: 'create', refs, defaultSelected: false, suggested: true, ambiguous: false, target: null, result: null, futureInstallments: 0,
});

export function demoCardOfxCheckPreview(w: DemoWorld): CardOfxPreviewResponse {
  const day = (offset: number) => addDays(w.today, offset);
  const [year, month] = w.month.split('-').map(Number) as [number, number];
  const lines = [
    line(1, 'Mercado Exemplo', 84.9, day(-12), { status: 'reconciled' }),
    line(2, 'Padaria Exemplo', 23.75, day(-9)),
    line(3, 'Estorno de Assinatura Exemplo', 39.9, day(-7), { type: 'INCOME', kind: 'refund' }),
    line(4, 'Estorno de Curso Exemplo', 59, day(-5), { type: 'INCOME', kind: 'refund' }),
    line(5, 'Loja Exemplo - Parcela 1/2', 90, day(-10), { installment: { number: 1, total: 2 } }),
  ];
  const exact: CardOfxProposal = {
    ...create('demo-exact', [lines[1]!.ref]), kind: 'enrich-exact', defaultSelected: true,
    target: { transactionId: 'demo-padaria', description: 'Padaria Exemplo', amount: 23.75, type: 'EXPENSE', date: day(-9), sourceRef: null },
    result: { date: day(-9), description: 'Padaria Exemplo', notesAppend: null },
  };
  const proposals = [
    exact,
    create('demo-refund-1', [lines[2]!.ref]),
    create('demo-refund-2', [lines[3]!.ref]),
    { ...create('demo-parcel', [lines[4]!.ref]), futureInstallments: 1 },
  ];
  for (const proposal of proposals) for (const ref of proposal.refs) lines.find((l) => l.ref === ref)!.group = proposal.group;
  // P50 12: the purchases the refunds may give back (invented).
  const purchase = (transactionId: string, description: string, offset: number, amountCents: number): CardOfxRefundPurchase => ({
    transactionId, description, date: day(offset), amountCents, categoryName: 'ENTERTAINMENT',
  });
  const assinatura = purchase('demo-assinatura', 'Assinatura Exemplo', -38, 3990);
  const cursos = [purchase('demo-curso-2', 'Curso Exemplo', -20, 11800), purchase('demo-curso-1', 'Curso Exemplo', -50, 11800)];
  const inCash = { transactionId: 'demo-loja-a-vista', description: 'Loja Exemplo', amount: 179.99, type: 'EXPENSE' as const, date: day(-10), sourceRef: null };
  return {
    accountId: DEMO_CARD_ID, householdId: DEMO_HOUSEHOLD_ID, month: { year, month }, monthKey: w.month, monthSource: 'statement',
    period: { start: day(-30), end: day(0) }, ofxTotal: 99.75, ledgerBalance: null, lines, proposals, sheetOnly: [], payment: null,
    categoryMap: [],
    totals: { lines: lines.length, reconciled: 1, proposals: proposals.length, create: 3, sheetOnly: 0 },
    warnings: [],
    check: {
      matched: [
        { group: null, refs: [lines[0]!.ref], transactionId: 'demo-mercado', pending: false },
        { group: 'demo-exact', refs: [lines[1]!.ref], transactionId: 'demo-padaria', pending: true },
      ],
      missing: [
        { group: 'demo-refund-1', kind: 'create', refs: [lines[2]!.ref], action: 'create', fix: null, refund: { origin: assinatura, candidates: [assinatura] } },
        { group: 'demo-refund-2', kind: 'create', refs: [lines[3]!.ref], action: 'create', fix: null, refund: { origin: null, candidates: cursos } },
        { group: 'demo-parcel', kind: 'create', refs: [lines[4]!.ref], action: 'create', fix: { kind: 'installments', transactionId: inCash.transactionId, installments: 2, installmentAmountCents: 9000 } },
      ],
      extra: [inCash],
      statementTotal: 99.75,
      prumoTotal: 288.64,
    },
  };
}

/** Closing the check in the demo: nothing is written, nothing is counted. */
export const DEMO_CARD_OFX_REFS_ONLY: CardOfxConfirmResponse = {
  enriched: 0, consumedFutures: 0, created: 0, futureInstallments: 0, reversalsImported: 0, payment: null, skipped: 0,
  createdCategories: [], warnings: [], refsRecorded: 0,
};

/** The confirm body asks only to close the check. */
export function isRefsOnlyConfirm(data: unknown): boolean {
  try {
    const body = typeof data === 'string' ? JSON.parse(data) : data;
    return !!body && typeof body === 'object' && (body as { refsOnly?: unknown }).refsOnly === true;
  } catch {
    return false;
  }
}
