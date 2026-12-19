import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, checkAsync, frontSrc } from './harness.mts';

// P50 ticket 09: the card invoice OFX only checks. The preview of a server with `check` is shown in three groups: what
// matches ("Bate"), what is missing in Prumo ("Falta no Prumo") and what Prumo has that the file does not ("Sobra no
// Prumo"), with the file total beside the Prumo total. Each missing item has its own buttons and goes alone (one group per
// confirm); closing the check sends `refsOnly` (only the refs of what matches). CARD_OFX_CHECK_MODULE points to an altered
// copy of the module (sabotage). Invented values only.
console.log('\n[OFX só confere] utils/cardOfxCheck.ts: grupos, botões de cada item e pedidos de um grupo só');

const modPath = process.env.CARD_OFX_CHECK_MODULE || frontSrc('utils/cardOfxCheck.ts');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let C: any = null;
try {
  C = await import(pathToFileURL(modPath).href);
} catch (e) {
  console.log(`       utils/cardOfxCheck.ts não carregou: ${(e as Error).message.split('\n')[0]}`);
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const L: any = await import(pathToFileURL(frontSrc('utils/locale.ts')).href);
const need = (...names: string[]) =>
  assert.ok(C && names.every((name) => typeof C[name] === 'function'), `utils/cardOfxCheck.ts não exporta ${names.join(', ')}`);
const read = (rel: string): string => readFileSync(frontSrc(rel), 'utf-8');
const inEn = <T,>(fn: () => T): T => { L.setActiveLocale('en-US'); try { return fn(); } finally { L.setActiveLocale('pt-BR'); } };

let n = 0;
const line = (memo: string, amount: number, over: Record<string, unknown> = {}) => {
  n += 1;
  return {
    ref: `ofx:Q${n}:0000000${n}`, fitid: `Q${n}`, date: '2026-09-10', amount, type: 'EXPENSE', kind: 'purchase', memo,
    merchant: memo.replace(/ - Parcela \d+\/\d+$/, ''), installment: null, status: 'proposed', group: null, ...over,
  };
};
const proposal = (group: string, kind: string, lines: Array<{ ref: string; group: string | null }>, over: Record<string, unknown> = {}) => {
  for (const l of lines) l.group = group;
  return { group, kind, refs: lines.map((l) => l.ref), defaultSelected: false, suggested: true, ambiguous: false, target: null, result: null, futureInstallments: 0, ...over };
};
const row = (id: string, description: string, amount: number, over: Record<string, unknown> = {}) => ({
  transactionId: id, description, amount, type: 'EXPENSE', date: '2026-09-08', sourceRef: null, ...over,
});

function makePreview() {
  const exact = line('Mercado Inventado', 80);
  const done = line('Padaria Ficticia', 12.43, { status: 'reconciled' });
  const fresh = line('Banca Exemplo', 25);
  const refund = line('Estorno de Streaming Ficticio', 17.37, { type: 'INCOME', kind: 'refund' });
  const parcel = line('Loja Exemplo - Parcela 1/2', 50, { installment: { number: 1, total: 2 } });
  const pair = line('Posto Inventado', 61);
  const lines = [exact, done, fresh, refund, parcel, pair];
  const proposals = [
    proposal('g-exact', 'enrich-exact', [exact], { defaultSelected: true, target: row('t-mercado', 'Mercado', 80) }),
    proposal('g-fresh', 'create', [fresh]),
    proposal('g-refund', 'create', [refund]),
    proposal('g-parcel', 'create', [parcel], { futureInstallments: 1 }),
    proposal('g-pair', 'enrich-near', [pair], { reason: 'value-differs', difference: 1, target: row('t-posto', 'Posto', 60) }),
  ];
  return {
    accountId: 'acc-card', householdId: 'h1', month: { year: 2026, month: 10 }, monthKey: '2026-10', monthSource: 'statement',
    period: { start: '2026-09-02', end: '2026-10-02' }, ofxTotal: 211.06, ledgerBalance: null, lines, proposals, sheetOnly: [], payment: null,
    categoryMap: [
      { key: 'Banca Exemplo', type: 'EXPENSE', count: 1, sections: ['credit'], suggestion: { kind: 'default', label: 'Padrão' } },
      { key: 'Posto Inventado', type: 'EXPENSE', count: 1, sections: ['credit'], suggestion: { kind: 'default', label: 'Padrão' } },
    ],
    totals: { lines: 6, reconciled: 1, proposals: 5, create: 3, sheetOnly: 0 }, warnings: [],
    check: {
      matched: [
        { group: null, refs: [done.ref], transactionId: 't-padaria', pending: false },
        { group: 'g-exact', refs: [exact.ref], transactionId: 't-mercado', pending: true },
      ],
      missing: [
        { group: 'g-fresh', kind: 'create', refs: [fresh.ref], action: 'create', fix: null },
        { group: 'g-refund', kind: 'create', refs: [refund.ref], action: 'create', fix: null },
        { group: 'g-parcel', kind: 'create', refs: [parcel.ref], action: 'create', fix: { kind: 'installments', transactionId: 't-loja', installments: 2 } },
        { group: 'g-pair', kind: 'enrich-near', refs: [pair.ref], action: 'use-bank-amount', fix: null },
      ],
      extra: [row('t-loja', 'Loja Exemplo', 100, { date: '2026-09-10' }), row('t-cafe', 'Cafe Inventado', 12)],
      statementTotal: 211.06,
      prumoTotal: 264.5,
    },
  };
}
const NO_CUSTOM = { INCOME: new Set<string>(), EXPENSE: new Set<string>() };

check('buildCheckView: sem `check` (servidor antigo) responde null e a tela segue como antes', () => {
  need('buildCheckView');
  const { check: _gone, ...old } = makePreview();
  assert.equal(C.buildCheckView(old), null);
});

check('buildCheckView: três grupos com a contagem de cada um e os dois totais em centavos', () => {
  need('buildCheckView');
  const view = C.buildCheckView(makePreview());
  assert.equal(view.matched.count, 2);
  assert.equal(view.matched.pending, 1);
  assert.equal(view.missing.length, 4);
  assert.equal(view.extra.length, 2);
  assert.equal(view.statementCents, 21106);
  assert.equal(view.prumoCents, 26450);
  assert.equal(view.differenceCents, 21106 - 26450);
  assert.deepEqual(view.missing.map((item: { lines: Array<{ memo: string }> }) => item.lines[0]!.memo),
    ['Banca Exemplo', 'Estorno de Streaming Ficticio', 'Loja Exemplo - Parcela 1/2', 'Posto Inventado']);
});

check('buildCheckView: cada item diz o que fazer, com o botão certo (lançar, estornar, parcelar, valor do banco)', () => {
  need('buildCheckView');
  const actions = C.buildCheckView(makePreview()).missing.map((item: { actions: string[] }) => item.actions);
  assert.deepEqual(actions, [['create'], ['refund'], ['split', 'create'], ['use-bank-amount', 'create-apart']]);
});

check('buildCheckView: par com valor diferente que não pode mudar de valor só oferece lançar à parte', () => {
  need('buildCheckView');
  const preview = makePreview();
  (preview.proposals[4] as Record<string, unknown>).updateBlocked = { kind: 'split', people: ['Pessoa A'] };
  const item = C.buildCheckView(preview).missing[3];
  assert.deepEqual(item.actions, ['create-apart']);
});

check('checkCorrectionRequest: "Lançar esta" manda um confirmar com um grupo só, sem pagamento e sem referências', () => {
  need('checkCorrectionRequest', 'buildCheckView');
  const preview = makePreview();
  const item = C.buildCheckView(preview).missing[0];
  const body = C.checkCorrectionRequest(preview, item, 'create', {}, NO_CUSTOM);
  assert.deepEqual(body.selectedGroups, ['g-fresh']);
  assert.equal(body.createInstead, undefined);
  assert.equal(body.payment, null);
  assert.equal(body.refsOnly, undefined);
  assert.equal(body.lines.length, 6);
  assert.deepEqual(body.categoryMap.map((entry: { key: string }) => entry.key), ['Banca Exemplo']);
});

check('checkCorrectionRequest: "Lançar à parte" vai em createInstead; "Usar o valor do banco" no grupo', () => {
  need('checkCorrectionRequest', 'buildCheckView');
  const preview = makePreview();
  const item = C.buildCheckView(preview).missing[3];
  const apart = C.checkCorrectionRequest(preview, item, 'create-apart', {}, NO_CUSTOM);
  assert.deepEqual(apart.selectedGroups, []);
  assert.deepEqual(apart.createInstead, ['g-pair']);
  assert.deepEqual(apart.categoryMap.map((entry: { key: string }) => entry.key), ['Posto Inventado']);
  const update = C.checkCorrectionRequest(preview, item, 'use-bank-amount', {}, NO_CUSTOM);
  assert.deepEqual(update.selectedGroups, ['g-pair']);
  assert.equal(update.createInstead, undefined);
  assert.equal(C.checkCorrectionRequest(preview, item, 'split', {}, NO_CUSTOM), null, '"Parcelar" is not a confirm of the import');
});

check('checkRefsRequest: fechar a conferência manda refsOnly, sem grupos, sem pagamento', () => {
  need('checkRefsRequest');
  const body = C.checkRefsRequest(makePreview());
  assert.equal(body.refsOnly, true);
  assert.deepEqual(body.selectedGroups, []);
  assert.equal(body.payment, null);
  assert.deepEqual(body.categoryMap, []);
  assert.equal(body.createInstead, undefined);
});

check('checkActionLabel: rótulos em português e inglês', () => {
  need('checkActionLabel');
  assert.equal(C.checkActionLabel('create'), 'Lançar esta');
  assert.equal(C.checkActionLabel('refund'), 'Lançar o estorno');
  assert.equal(C.checkActionLabel('split', { installments: 2 }), 'Parcelar em 2x');
  assert.equal(C.checkActionLabel('use-bank-amount'), 'Usar o valor do banco');
  assert.equal(C.checkActionLabel('same'), 'É a mesma');
  assert.equal(C.checkActionLabel('merge'), 'Juntar');
  assert.equal(inEn(() => C.checkActionLabel('create')), 'Record this one');
  assert.equal(inEn(() => C.checkActionLabel('split', { installments: 3 })), 'Split into 3 installments');
});

check('i18n: toda chave impCheck* do importTexts está no pt-BR.json e no en-US.json', () => {
  const pt = JSON.parse(read('i18n/pt-BR.json')) as Record<string, string>;
  const en = JSON.parse(read('i18n/en-US.json')) as Record<string, string>;
  const keys = [...read('utils/importTexts.ts').matchAll(/^\s+(impCheck\w+):/gm)].map((m) => m[1]!);
  assert.ok(keys.length >= 10, `few impCheck keys: ${keys.length}`);
  for (const key of keys) {
    assert.ok(typeof pt[key] === 'string' && pt[key] !== '', `pt-BR.json sem ${key}`);
    assert.ok(typeof en[key] === 'string' && en[key] !== '' && en[key] !== pt[key], `en-US.json sem ${key} em inglês`);
  }
});

await checkAsync('demo: a prévia do OFX responde a conferência inventada; concluir não grava nada; correção é recusada', async () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const A: any = await import(pathToFileURL(frontSrc('demo/demoApi.ts')).href);
  const now = new Date('2026-12-19T12:00:00Z');
  const preview = A.handleDemoRequest({ method: 'post', url: '/transactions/import/card-ofx/preview' }, now, 'pt-BR');
  assert.equal(preview.status, 200);
  const data = preview.body.data;
  const view = C.buildCheckView(data);
  assert.deepEqual([view.matched.count, view.missing.length, view.extra.length], [2, 3, 1]);
  assert.deepEqual(view.missing.map((item: { actions: string[] }) => item.actions), [['refund'], ['refund'], ['split', 'create']]);
  const refs = A.handleDemoRequest({ method: 'post', url: '/transactions/import/card-ofx/confirm', data: JSON.stringify(C.checkRefsRequest(data)) }, now, 'pt-BR');
  assert.equal(refs.status, 200);
  assert.equal(refs.body.data.created, 0);
  const fix = A.handleDemoRequest({ method: 'post', url: '/transactions/import/card-ofx/confirm', data: JSON.stringify({ selectedGroups: ['demo-refund-1'] }) }, now, 'pt-BR');
  assert.equal(fix.status, 403);
});
