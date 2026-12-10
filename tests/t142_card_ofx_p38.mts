import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P38 L2 (frontend): a card invoice OFX sent to the statement import, possible pairs with another value ("update the
// app value" / "create another" / "keep"), the closing that does not call a pending pair explained, the lines outside the
// card's window, a third person's purchase left out on purpose, and a payment above the invoice. Invented values only.
const load = async (env: string | undefined, rel: string) => import(pathToFileURL(env || frontSrc(rel)).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const C: Any = await load(process.env.CARD_OFX_MODULE, 'utils/cardOfx.ts');
const CL: Any = await load(process.env.CARD_CLOSING_MODULE, 'utils/cardOfxClosing.ts');

let n = 0;
const line = (memo: string, amount: number, o: Record<string, Any> = {}): Any => {
  n += 1;
  return {
    ref: `ofx:Q${n}:0000000${n % 10}`, fitid: `Q${n}`, date: '2026-09-12', amount, type: 'EXPENSE', kind: 'purchase', memo,
    merchant: memo, installment: null, status: 'proposed', group: null, ...o,
  };
};
const target = (id: string, description: string, amount: number, date = '2026-09-12'): Any => ({
  transactionId: id, description, amount, type: 'EXPENSE', date, sourceRef: null,
});
const prop = (group: string, kind: string, lines: Any[], o: Record<string, Any> = {}): Any => {
  for (const l of lines) l.group = group;
  return { group, kind, refs: lines.map((l) => l.ref), defaultSelected: true, ambiguous: false, target: null, result: null, futureInstallments: 0, ...o };
};

const PERIOD = { start: '2026-09-02', end: '2026-10-02' };
const mercadoBank = line('Mercado Beta', 385);
const pPair = prop('g-pair', 'enrich-near', [mercadoBank], {
  defaultSelected: false, reason: 'value-differs', difference: -35, target: target('t-mercado', 'Mercado Beta', 420),
  result: { date: '2026-09-12', description: 'Mercado Beta', notesAppend: 'Antes: Mercado Beta 420,00' },
});
const livraria = line('Livraria Nova', 40, { date: '2026-09-20' });
const pLivraria = prop('g-livraria', 'create', [livraria]);

const closingOf = (o: Record<string, Any> = {}): Any => ({
  periodStart: PERIOD.start, periodEnd: PERIOD.end, endInclusive: false, ofxTotal: 425, recordedTotal: 460, delta: -35,
  components: { outsideWindow: 0, uncreated: 0, heldMatches: -35, sheetOnlyInPeriod: 0, foreignInPeriod: 0, advancePayments: 0, residual: 0, ...(o.components ?? {}) },
  sheetOnlyOutsidePeriod: 0, pendingPairs: 1, leftOutOnPurpose: 0, explained: false, ...o,
});
const mkPreview = (o: Record<string, Any> = {}): Any => ({
  accountId: 'acc-card', householdId: 'h1', month: { year: 2026, month: 10 }, monthKey: '2026-10', monthSource: 'statement', period: PERIOD,
  ofxTotal: 425, lines: [mercadoBank, livraria], proposals: [pPair, pLivraria], sheetOnly: [], payment: null, closing: closingOf(), categoryMap: [],
  totals: { lines: 2, reconciled: 0, proposals: 2, create: 1, sheetOnly: 0 }, warnings: [], ...o,
});
const CTX = { accounts: [], customIdsByType: { INCOME: new Set<string>(), EXPENSE: new Set<string>() } };
const preview = mkPreview();
const sections = C.buildCardOfxSections(preview);
const defaults = C.reconcileGroupSelection([], {}, sections.groups);
const fmt = (cents: number) => `R$ ${(cents / 100).toFixed(2).replace('.', ',')}`;
const pairGroup = () => sections.groups.find((g: Any) => g.proposal.group === 'g-pair');

console.log('\n[P38-L2] OFX de cartão, pares possíveis, fechamento e pagamento');

check('P38-a: a card OFX is recognised by its block (CCSTMTRS / CREDITCARDMSGSRSV1), a bank statement is not', () => {
  assert.equal(C.isCardOfxText('<OFX><CREDITCARDMSGSRSV1><CCSTMTTRNRS><CCSTMTRS>'), true);
  assert.equal(C.isCardOfxText('<ofx><creditcardmsgsrsv1>'), true);
  assert.equal(C.isCardOfxText('<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS>'), false);
  assert.equal(C.isCardOfxText(''), false);
});

check('P38-b: a household\'s credit cards are what the statement import offers as the way to the invoice import', () => {
  const accounts = [{ id: 'a1', type: 'CHECKING', name: 'Conta' }, { id: 'a2', type: 'CREDIT', name: 'Cartão A' }, { id: 'a3', type: 'CREDIT', name: 'Cartão B' }];
  assert.deepEqual(C.creditCardChoices(accounts).map((a: Any) => a.id), ['a2', 'a3']);
  assert.deepEqual(C.creditCardChoices([accounts[0]]), []);
});

check('P38-c: a possible pair is a matched group, unticked, with its own reason chip and "difference X" text', () => {
  const g = pairGroup();
  assert.equal(g.section, 'matched');
  assert.equal(C.isValuePair(g.proposal), true);
  assert.equal(C.isValuePair(pLivraria), false);
  assert.equal(defaults['g-pair'], false, 'never ticked by default');
  const chip = C.proposalReasonChip(g.proposal, (v: number) => `R$ ${v}`, (d: string) => d);
  assert.equal(chip.reason, 'value-differs');
  assert.match(chip.text, /possível par/i);
  const change = C.nearChange(g.proposal, g.netCents);
  assert.deepEqual(change, { oldCents: 42000, newCents: 38500, diffCents: -3500 });
  assert.match(C.valuePairText(change, fmt), /R\$ 420,00.*R\$ 385,00.*R\$ 35,00/);
});

check('P38-d: the choice of a pair is one of update (ticked), create another (apart) or keep; never two at once', () => {
  const g = pairGroup();
  assert.equal(C.groupChoice(defaults, {}, g), 'keep');
  const upd = C.setGroupChoice(defaults, {}, g, 'update');
  assert.deepEqual([upd.selection['g-pair'], upd.apart['g-pair'] === true], [true, false]);
  assert.equal(C.groupChoice(upd.selection, upd.apart, g), 'update');
  const crt = C.setGroupChoice(upd.selection, upd.apart, g, 'create');
  assert.deepEqual([crt.selection['g-pair'], crt.apart['g-pair'] === true], [false, true]);
  assert.equal(C.groupChoice(crt.selection, crt.apart, g), 'create');
  const keep = C.setGroupChoice(crt.selection, crt.apart, g, 'keep');
  assert.deepEqual([keep.selection['g-pair'], keep.apart['g-pair'] === true], [false, false]);
});

check('P38-e: "create another" goes in createInstead (not in selectedGroups); "update" goes in selectedGroups; keep goes nowhere', () => {
  const build = (selection: Any, apart: Any) => C.buildCardOfxConfirm(preview, selection, {}, C.defaultPaymentChoice(null), { ...CTX, apart });
  const keep = build(defaults, {});
  assert.deepEqual([keep.payload.selectedGroups.includes('g-pair'), keep.payload.createInstead], [false, undefined]);
  const upd = build({ ...defaults, 'g-pair': true }, {});
  assert.equal(upd.payload.selectedGroups.includes('g-pair'), true);
  assert.equal(upd.payload.createInstead, undefined);
  const crt = build(defaults, { 'g-pair': true });
  assert.deepEqual([crt.payload.selectedGroups.includes('g-pair'), crt.payload.createInstead], [false, ['g-pair']]);
  // The estimate: update leaves one row at 385; create another keeps the 420 and adds the 385.
  assert.equal(upd.totals.prumoCents - keep.totals.prumoCents, 38500 - 42000);
  assert.equal(crt.totals.prumoCents - keep.totals.prumoCents, 38500);
  assert.equal(crt.totals.created.groups - keep.totals.created.groups, 1);
  // An apart choice for a group that is also ticked or is not a pair is not sent.
  const odd = build({ ...defaults, 'g-pair': true }, { 'g-pair': true, 'g-livraria': true });
  assert.equal(odd.payload.createInstead, undefined);
});

check('P38-f: the closing is not "explained" while a possible pair is pending, however the numbers add up', () => {
  const v = CL.buildClosingView(preview.closing, sections.groups, defaults);
  assert.equal(v.explained, false);
  assert.equal(v.pendingPairs, 1);
  assert.equal(Math.abs(v.components.residual), 0);
  const status = CL.closingResidualStatus(v, fmt);
  assert.notEqual(status.tone, 'green', 'a pending decision is not a green explanation');
  assert.match(status.chip, /decis|escolh|par/i);
});

check('P38-g: ticking the pair (update) or keeping both (create another) resolves it and the closing closes by itself', () => {
  const upd = CL.buildClosingView(preview.closing, sections.groups, { ...defaults, 'g-pair': true }, {});
  assert.equal(upd.pendingPairs, 0);
  assert.equal(upd.explained, true);
  assert.equal(upd.recordedCents, 42000 + 4000 - 3500, 'the row now holds 385 and the new purchase is counted');
  assert.equal(upd.deltaCents, 0);
  const crt = CL.buildClosingView(preview.closing, sections.groups, defaults, { 'g-pair': true });
  assert.equal(crt.pendingPairs, 0);
  assert.equal(crt.explained, true);
  assert.equal(crt.recordedCents, 42000 + 4000 + 38500);
  assert.equal(crt.deltaCents, 42500 - (42000 + 4000 + 38500));
});

check('P38-h: lines outside the card\'s window are a row of their own and an unticked purchase counts only the part inside', () => {
  const outside = line('Padaria Delta', 210, { date: '2026-10-02' });
  const pOut = prop('g-out', 'create', [outside]);
  const closing = closingOf({
    ofxTotal: 250, recordedTotal: 40, delta: 210, pendingPairs: 0, explained: true,
    components: { outsideWindow: 210, uncreated: 0, heldMatches: 0, residual: 0 },
  });
  const p = mkPreview({ lines: [livraria, outside], proposals: [pLivraria, pOut], closing });
  const s = C.buildCardOfxSections(p);
  const base = C.reconcileGroupSelection([], {}, s.groups);
  const rows = CL.closingRows({ components: CL.serverClosingView(closing).components });
  assert.ok(rows.some((r: Any) => r.key === 'outsideWindow' && r.cents === 21000), 'outsideWindow row, positive');
  // Unticking the purchase inside the window: uncreated 40; the one outside stays in its own row, not in uncreated.
  const live = CL.buildClosingView(closing, s.groups, { ...base, 'g-out': false, 'g-livraria': false });
  assert.equal(live.components.uncreated, 4000);
  assert.equal(live.components.outsideWindow, 21000);
  assert.equal(live.components.residual, 0);
});

check('P38-i: the part of the difference left out on purpose (a third person\'s purchase) is named, so it is not "unexplained"', () => {
  const closing = closingOf({
    ofxTotal: 120, recordedTotal: 30, delta: 90, pendingPairs: 0, explained: true, leftOutOnPurpose: 90,
    components: { uncreated: 90, heldMatches: 0, residual: 0 },
  });
  const view = CL.serverClosingView(closing);
  assert.equal(view.leftOutOnPurposeCents, 9000);
  assert.equal(view.explained, true);
  assert.match(CL.closingLeftOutNote(view, fmt), /R\$ 90,00/);
  assert.equal(CL.closingLeftOutNote(CL.serverClosingView(closingOf()), fmt), null);
  assert.equal(CL.closingResidualStatus(view, fmt).tone, 'green');
});

check('P38-j: third-party-paid proposals have a reason chip that says what the default does', () => {
  const create = prop('g-third', 'create', [line('Loja Gama', 90)], { defaultSelected: false, reason: 'third-party-paid' });
  const chip = C.proposalReasonChip(create, (v: number) => `R$ ${v}`, (d: string) => d);
  assert.equal(chip.reason, 'third-party-paid');
  assert.match(chip.text, /terceiro/i);
});

check('P38-k: the payment is not ticked when the server says it exceeds the invoice or is already right; the notice names both amounts', () => {
  const exceeds = { ref: 'r', amount: 2224.9, date: '2026-09-09', invoiceMonthKey: '2026-09', recorded: null, proposal: 'create', invoiceAmount: 729.9, exceedsInvoice: true, defaultApply: false };
  assert.equal(C.defaultPaymentChoice(exceeds).apply, false);
  assert.equal(C.defaultPaymentChoice({ ...exceeds, exceedsInvoice: false, defaultApply: true }).apply, true);
  assert.equal(C.defaultPaymentChoice({ ...exceeds, defaultApply: undefined }).apply, true, 'an older server: as before');
  const text = C.paymentExceedsNotice(exceeds, (v: number) => `R$ ${v}`);
  assert.match(text, /2224\.9.*729\.9/);
  assert.equal(C.paymentExceedsNotice({ ...exceeds, exceedsInvoice: false }, (v: number) => `R$ ${v}`), null);
  // The choice survives a refresh only when the payment is the same one; a payment that now exceeds loses its tick.
  const kept = C.reconcilePaymentChoice({ ref: 'r', proposal: 'create' }, { apply: true, sourceAccountId: 'acc' }, exceeds);
  assert.equal(kept.apply, true, 'same payment, the user kept it ticked');
  const fresh = C.reconcilePaymentChoice(null, { apply: true, sourceAccountId: 'acc' }, exceeds);
  assert.equal(fresh.apply, false);
});

check('P38-l: "Marcar todas" never ticks a possible pair (the amount changes only by choice), "Desmarcar" still clears it', () => {
  const all = C.selectAllGroups(defaults, sections.groups);
  assert.equal(all['g-pair'], false);
  assert.equal(all['g-livraria'], true);
  assert.equal(C.clearGroups({ ...all, 'g-pair': true }, sections.groups)['g-pair'], false);
});

// ---- Review of L2: third-party pairs move together, "Marcar todas" leaves them, live left-out, category of "create another" ----

const gama = line('Loja Gama', 90, { date: '2026-09-15' });
const advGama = line('Pagamento recebido', 90, { type: 'INCOME', kind: 'payment', date: '2026-09-16' });
const gama2 = line('Loja Delta', 90, { date: '2026-09-02' });
const pThird = prop('g-third', 'create', [gama], { defaultSelected: false, reason: 'third-party-paid' });
const pThirdFar = prop('g-third-far', 'create', [gama2], { defaultSelected: false, reason: 'third-party-paid' });
const pThirdAdv = prop('g-third-adv', 'advance-payment', [advGama], { defaultSelected: false, reason: 'third-party-paid' });
const thirdPreview = (): Any => mkPreview({
  lines: [gama, advGama, livraria], proposals: [pThird, pThirdAdv, pLivraria], ofxTotal: 130,
  closing: closingOf({ ofxTotal: 130, recordedTotal: 40, delta: 90, pendingPairs: 0, explained: true, leftOutOnPurpose: 90, components: { uncreated: 90, heldMatches: 0, residual: 0 } }),
});

check('P38-m: "Marcar todas" ticks neither a third party\'s purchase nor its payment', () => {
  const s = C.buildCardOfxSections(thirdPreview());
  const all = C.selectAllGroups(C.reconcileGroupSelection([], {}, s.groups), s.groups);
  assert.equal(all['g-third'], false);
  assert.equal(all['g-third-adv'], false);
  assert.equal(all['g-livraria'], true);
});

check('P38-n: ticking either side of a third-party pair ticks the other, unticking either unticks the other; the partner is the closest date', () => {
  const s = C.buildCardOfxSections(mkPreview({ lines: [gama, gama2, advGama], proposals: [pThird, pThirdFar, pThirdAdv] }));
  const at = (id: string) => s.groups.find((g: Any) => g.proposal.group === id);
  assert.equal(C.thirdPartyPartner(s.groups, at('g-third-adv')).proposal.group, 'g-third', '15/09 is closer to the 16/09 payment than 02/09');
  const on = C.setGroupSelectedWithPartner({}, s.groups, at('g-third'), true);
  assert.deepEqual([on['g-third'], on['g-third-adv'], on['g-third-far'] === true], [true, true, false]);
  const off = C.setGroupSelectedWithPartner(on, s.groups, at('g-third-adv'), false);
  assert.deepEqual([off['g-third'], off['g-third-adv']], [false, false]);
});

check('P38-o: ticking a third party\'s purchase recomputes the left-out part live (and the closing still closes)', () => {
  const p = thirdPreview();
  const s = C.buildCardOfxSections(p);
  const base = C.reconcileGroupSelection([], {}, s.groups);
  assert.equal(CL.buildClosingView(p.closing, s.groups, base).leftOutOnPurposeCents, 9000);
  const ticked = CL.buildClosingView(p.closing, s.groups, { ...base, 'g-third': true, 'g-third-adv': true });
  assert.equal(ticked.leftOutOnPurposeCents, 0);
  assert.equal(CL.closingLeftOutNote(ticked, fmt), null);
});

check('P38-p: the category map of the confirm covers the merchant of a pair kept apart ("create another")', () => {
  const p = mkPreview({ categoryMap: [{ key: 'Mercado Beta', type: 'EXPENSE', count: 1, sections: ['credit'], suggestion: { kind: 'default', label: 'Padrão' } }] });
  const s = C.buildCardOfxSections(p);
  const base = C.reconcileGroupSelection([], {}, s.groups);
  const built = C.buildCardOfxConfirm(p, base, {}, C.defaultPaymentChoice(null), { ...CTX, apart: { 'g-pair': true } });
  assert.deepEqual(built.payload.categoryMap.map((e: Any) => e.key), ['Mercado Beta']);
  const kept = C.buildCardOfxConfirm(p, base, {}, C.defaultPaymentChoice(null), CTX);
  assert.deepEqual(kept.payload.categoryMap, []);
});

// ---- Second review of L2 ----

const blockedLine = line('Mercado Gama', 385);
const blockedPair = (kind: string, people: string[] = []): Any => prop('g-blocked', 'enrich-near', [blockedLine], {
  defaultSelected: false, reason: 'value-differs', difference: -35, target: target('t-b', 'Mercado Gama', 420), updateBlocked: { kind, people },
});

check('P38-q: a pair whose row cannot take the amount does not offer "update": the choice falls back to keep, and the reason is the server\'s kind in words', () => {
  const p = blockedPair('split', ['Fulana']);
  const s = C.buildCardOfxSections(mkPreview({ lines: [blockedLine], proposals: [p] }));
  const g = s.groups[0];
  assert.equal(C.isUpdateBlocked(p), true);
  assert.equal(C.isUpdateBlocked(pPair), false);
  assert.match(C.updateBlockedText(p), /dividido com Fulana; ajuste pelo Extrato/);
  assert.match(C.updateBlockedText(blockedPair('split')), /dividido; ajuste pelo Extrato/);
  assert.match(C.updateBlockedText(blockedPair('installment')), /parcela; ajuste pelo Extrato/);
  assert.match(C.updateBlockedText(blockedPair('recurrence')), /recorrência; ajuste pelo Extrato/);
  assert.equal(C.updateBlockedText(pPair), null);
  const upd = C.setGroupChoice({}, {}, g, 'update');
  assert.equal(upd.selection['g-blocked'], false, 'never ticked');
  assert.equal(C.groupChoice(upd.selection, upd.apart, g), 'keep');
  assert.equal(C.groupChoice(...Object.values(C.setGroupChoice({}, {}, g, 'create')), g), 'create', 'create another stays available');
});

check('P38-r: the confirm echoes the statement\'s closing date, and a third-party pair uses the partner the server names', () => {
  const built = C.buildCardOfxConfirm(preview, defaults, {}, C.defaultPaymentChoice(null), CTX);
  assert.equal(built.payload.periodEnd, '2026-10-02');
  const a = prop('g-a', 'create', [line('Loja Gama', 50, { date: '2026-12-01' })], { defaultSelected: false, reason: 'third-party-paid', partnerGroup: 'g-pay' });
  const b = prop('g-b', 'create', [line('Loja Delta', 50, { date: '2026-12-09' })], { defaultSelected: false, reason: 'third-party-paid', partnerGroup: null });
  const pay = prop('g-pay', 'advance-payment', [line('Pagamento recebido', 50, { type: 'INCOME', kind: 'payment', date: '2026-12-10' })], { defaultSelected: false, reason: 'third-party-paid', partnerGroup: 'g-a' });
  // the lines were not passed to the preview here: build the views by hand from the proposals' own lines
  const groups = [a, b, pay].map((p) => ({ proposal: p, section: p.kind === 'create' ? 'new' : 'advance', lines: [], netCents: 5000, missingRefs: [], sendable: true, hasPayment: false }));
  const named = C.thirdPartyPartner(groups as Any, groups[2] as Any);
  assert.equal(named.proposal.group, 'g-a', 'the server says g-a, even though g-b is closer by date');
});

check('P38-s: live closing counts an installment purchase dated before the window as inside, a credit with NN/TT as outside', () => {
  const inst = line('Curso Alfa - Parcela 3/10', 100, { date: '2025-12-15', installment: { number: 3, total: 10 } });
  const credit = line('Estorno Curso Alfa - Parcela 2/10', 50, { date: '2025-12-15', type: 'INCOME', kind: 'refund', installment: { number: 2, total: 10 } });
  const pInst = prop('g-inst', 'create', [inst]);
  const pCred = prop('g-cred', 'create', [credit]);
  const closing = closingOf({ ofxTotal: 50, recordedTotal: 100, delta: -50, pendingPairs: 0, explained: true, components: { outsideWindow: -50, uncreated: 0, heldMatches: 0, residual: 0 } });
  const p = mkPreview({ lines: [inst, credit], proposals: [pInst, pCred], closing });
  const s = C.buildCardOfxSections(p);
  const base = C.reconcileGroupSelection([], {}, s.groups);
  const live = CL.buildClosingView(closing, s.groups, { ...base, 'g-inst': false, 'g-cred': false });
  assert.equal(live.components.uncreated, 10000, 'the installment purchase counts inside');
  assert.equal(live.components.outsideWindow, -5000, 'the credit stays outside');
  assert.equal(live.components.residual, 0);
});

// ---- Third review ----

check('P38-t: the confirm echoes the closing date only for a month derived from the file; a month chosen by hand sends monthSource override and no periodEnd', () => {
  const stmt = C.buildCardOfxConfirm(mkPreview({ monthSource: 'statement' }), defaults, {}, C.defaultPaymentChoice(null), CTX);
  assert.deepEqual([stmt.payload.periodEnd, stmt.payload.monthSource], ['2026-10-02', 'statement']);
  const hand = C.buildCardOfxConfirm(mkPreview({ monthSource: 'override' }), defaults, {}, C.defaultPaymentChoice(null), CTX);
  assert.deepEqual([hand.payload.periodEnd, hand.payload.monthSource], [undefined, 'override']);
});

check('P38-u: a line from an older server with no installment field is not an installment line (undefined is not null)', () => {
  const plain = line('Compra antiga', 80, { date: '2025-12-15' });
  delete plain.installment;
  const pPlain = prop('g-plain', 'create', [plain]);
  const closing = closingOf({ ofxTotal: 80, recordedTotal: 0, delta: 80, pendingPairs: 0, explained: true, components: { outsideWindow: 80, uncreated: 0, heldMatches: 0, residual: 0 } });
  const p = mkPreview({ lines: [plain], proposals: [pPlain], closing });
  const s = C.buildCardOfxSections(p);
  const base = C.reconcileGroupSelection([], {}, s.groups);
  const live = CL.buildClosingView(closing, s.groups, { ...base, 'g-plain': false });
  assert.equal(live.components.uncreated, 0, 'outside the window, not an installment');
});
