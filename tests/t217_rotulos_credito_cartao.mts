import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// Rótulos dos créditos que não são receita comum (refaz a antiga branch claude/card-credit-labels). Na linha do Extrato
// e da fatura do cartão, um crédito ganha uma palavra discreta, sem segundo número (regra do P47): "estorno" quando está
// marcado como estorno (e o nome ainda não diz isso, como o "Estorno: <compra>" do P48); "pagamento da fatura" para o
// "Pagamento recebido" do cartão; "desconto na fatura" para o "Desconto Antecipação" do cartão. Nada nos outros casos.
// CARD_CREDIT_MODULE aponta para uma cópia alterada do módulo (sabotagem). Todos os valores são inventados.
console.log('\n[rótulos de crédito] estorno, pagamento e desconto na linha do Extrato e da fatura');

const modPath = process.env.CARD_CREDIT_MODULE || frontSrc('utils/cardCredit.ts');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let C: any = null;
try {
  C = await import(pathToFileURL(modPath).href);
} catch (e) {
  console.log(`       utils/cardCredit.ts não carregou: ${(e as Error).message.split('\n')[0]}`);
}
const need = (...names: string[]) =>
  assert.ok(C && names.every((name) => typeof C[name] === 'function'), `utils/cardCredit.ts não exporta ${names.join(', ')}`);

const read = (rel: string): string => readFileSync(frontSrc(rel), 'utf-8');
const json = (name: string) => JSON.parse(read(`i18n/${name}.json`)) as Record<string, string>;

const credit = (over: Record<string, unknown> = {}) => ({ type: 'INCOME', description: 'Crédito qualquer', isRefund: false, onCard: true, ...over });

check('cardCreditKind: receita marcada como estorno é "refund", no cartão ou na conta', () => {
  need('cardCreditKind');
  assert.equal(C.cardCreditKind(credit({ description: 'Livraria de exemplo', isRefund: true })), 'refund');
  assert.equal(C.cardCreditKind(credit({ description: 'Livraria de exemplo', isRefund: true, onCard: false })), 'refund');
});

check('cardCreditKind: estorno cujo nome já diz "Estorno" não ganha rótulo (não duplica o "Estorno: <compra>" do P48)', () => {
  need('cardCreditKind');
  assert.equal(C.cardCreditKind(credit({ description: 'Estorno: Loja Inventada', isRefund: true })), null);
  assert.equal(C.cardCreditKind(credit({ description: 'ESTORNO DE COMPRA INVENTADA', isRefund: true })), null);
  assert.equal(C.cardCreditKind(credit({ description: 'Refund: Sample store', isRefund: true })), null);
});

check('cardCreditKind: "Pagamento recebido" do cartão é "payment", sem ligar para caixa e acento', () => {
  need('cardCreditKind');
  assert.equal(C.cardCreditKind(credit({ description: 'Pagamento recebido' })), 'payment');
  assert.equal(C.cardCreditKind(credit({ description: '  PAGAMENTO RECEBIDO  ' })), 'payment');
});

check('cardCreditKind: "Desconto Antecipação" do cartão é "discount", com ou sem acento', () => {
  need('cardCreditKind');
  assert.equal(C.cardCreditKind(credit({ description: 'Desconto Antecipação' })), 'discount');
  assert.equal(C.cardCreditKind(credit({ description: 'DESCONTO ANTECIPACAO' })), 'discount');
  assert.equal(C.cardCreditKind(credit({ description: 'Desconto por antecipação' })), 'discount');
});

check('cardCreditKind: nada nos outros casos', () => {
  need('cardCreditKind');
  assert.equal(C.cardCreditKind(credit({ description: 'Pagamento recebido', onCard: false })), null, 'Pix "Pagamento recebido" na conta é receita');
  assert.equal(C.cardCreditKind(credit({ description: 'Pagamento recebido', type: 'EXPENSE' })), null, 'despesa não leva rótulo');
  assert.equal(C.cardCreditKind(credit({ description: 'Livraria de exemplo', type: 'EXPENSE', isRefund: true })), null, 'estorno é receita');
  assert.equal(C.cardCreditKind(credit({ description: 'Loja Pagamento recebido' })), null, 'só no começo do nome');
  assert.equal(C.cardCreditKind(credit()), null, 'crédito comum');
  assert.equal(C.cardCreditKind(credit({ description: undefined })), null, 'sem nome');
});

check('cardCreditLabel: uma palavra, sem número, nos dois idiomas', () => {
  need('cardCreditLabel');
  const pt = json('pt-BR');
  const en = json('en-US');
  const text = (key: string) => pt[key] ?? key;
  assert.equal(C.cardCreditLabel('refund', text), 'estorno');
  assert.equal(C.cardCreditLabel('payment', text), 'pagamento da fatura');
  assert.equal(C.cardCreditLabel('discount', text), 'desconto na fatura');
  assert.equal(C.cardCreditLabel(null, text), '');
  assert.equal(C.cardCreditLabel('payment'), 'pagamento da fatura', 'sem tradução, o português');
  for (const kind of ['refund', 'payment', 'discount']) {
    const enText = C.cardCreditLabel(kind, (key: string) => en[key] ?? `FALTA ${key}`);
    assert.ok(enText && !enText.startsWith('FALTA') && !/\d/.test(enText), `inglês de ${kind}: ${enText}`);
  }
});

check('Extrato: a página passa o rótulo para a linha e a linha o mostra', () => {
  const page = read('pages/Transactions.tsx');
  assert.match(page, /creditLabel:\s*cardCreditLabel\(\s*cardCreditKind\(/, 'Transactions.tsx não monta o creditLabel da linha');
  const list = read('components/transactions/MobileExtrato.tsx');
  assert.match(list, /data-testid="extrato-credit-label"/, 'MobileExtrato não mostra o rótulo');
});

check('Fatura do cartão: a conversão guarda isRefund e a lista mostra o rótulo', () => {
  const page = read('pages/CreditCards.tsx');
  assert.match(page, /isRefund:\s*t\.isRefund === true/, 'CreditCards.tsx perde isRefund ao converter a linha da fatura');
  const list = read('components/credit-cards/MobileCreditCards.tsx');
  assert.match(list, /data-testid="card-credit-label"/, 'a lista da fatura não mostra o rótulo');
  assert.match(list, /cardCreditKind\(\{[^}]*onCard:\s*true/, 'a lista da fatura não usa cardCreditKind');
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const A: any = await import(pathToFileURL(frontSrc('demo/demoApi.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const D: any = await import(pathToFileURL(frontSrc('demo/demoData.ts')).href);
const NOW = new Date('2026-12-19T15:00:00Z');

check('demo: o Extrato e a fatura do mês têm um crédito de cada tipo no cartão', () => {
  need('cardCreditKind');
  type Row = { type: string; description: string; isRefund?: boolean; accountId?: string };
  const kinds = (rows: Row[]) => rows.map((r) => C.cardCreditKind({ ...r, onCard: r.accountId === D.DEMO_CARD_ID })).filter(Boolean).sort();
  const list: Row[] = A.handleDemoRequest({ method: 'get', url: '/transactions', params: { startDate: '2026-12-01', endDate: '2026-12-31', limit: 500 } }, NOW, 'pt-BR').body.data;
  assert.deepEqual(kinds(list), ['discount', 'payment', 'refund'], 'Extrato do demo');
  const inv = A.handleDemoRequest({ method: 'get', url: `/transactions/credit-cards/${D.DEMO_CARD_ID}/invoice/2026-12`, params: {} }, NOW, 'pt-BR').body.data;
  assert.deepEqual(kinds(inv.invoiceTransactions), ['discount', 'payment', 'refund'], 'fatura do demo');
});

check('demo: os créditos não mudam os totais das outras telas (fatura e Início)', () => {
  const inv = A.handleDemoRequest({ method: 'get', url: `/transactions/credit-cards/${D.DEMO_CARD_ID}/invoice/2026-12`, params: {} }, NOW, 'pt-BR').body.data;
  const world = D.buildWorld(NOW);
  assert.equal(inv.total, D.invoiceExpenses(world.transactions, '2026-12'), 'total da fatura mudou');
  assert.ok(!world.transactions.some((t: { description: string }) => /Pagamento recebido|Desconto Antecipa/.test(t.description)), 'os créditos entraram no mundo do demo (mudariam o Início)');
});
