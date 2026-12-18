import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P49 ticket 14 (erros por código): as recusas das posições e dos movimentos de investimento (criar posição, compra,
// venda, provento, cotação manual, encerrar, apagar movimento) chegam com código próprio, e investmentErrorText decide
// pelo código, nunca pela frase em inglês: com uma frase qualquer do servidor, cada código dá o texto do app. Ficam por
// status só o 403 (editor) e o 5xx. Tickers e valores inventados.
console.log('\n[erros por código] investimentos: posições e movimentos (P49 ticket 14)');

const modPath = process.env.INVESTMENTS_MODULE || frontSrc('utils/investments.ts');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let I: any = null;
try {
  I = await import(pathToFileURL(modPath).href);
} catch (e) {
  console.log(`       utils/investments.ts não carregou: ${(e as Error).message.split('\n')[0]}`);
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const A: any = await import(pathToFileURL(frontSrc('utils/apiError.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const L: any = await import(pathToFileURL(frontSrc('utils/locale.ts')).href);
const ptBR = JSON.parse(readFileSync(frontSrc('i18n/pt-BR.json'), 'utf8'));
const enUS = JSON.parse(readFileSync(frontSrc('i18n/en-US.json'), 'utf8'));
const inPt = <R,>(fn: () => R): R => { L.setActiveLocale('pt-BR'); return fn(); };
const inEn = <R,>(fn: () => R): R => { L.setActiveLocale('en-US'); try { return fn(); } finally { L.setActiveLocale('pt-BR'); } };
const SENTENCE = 'SERVER_SENTENCE_NEVER_SHOWN';
const refusal = (status: number, code: string, params?: Record<string, unknown>) =>
  A.toApiError(status, { success: false, error: { code, message: SENTENCE, ...(params ? { params } : {}) } });
const need = () => assert.ok(I && typeof I.investmentErrorText === 'function', 'utils/investments.ts não exporta investmentErrorText');
/** The text the investment screens show for a failure (before ticket 14 the function also took the screen's context). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const text = (err: unknown): string => (I.investmentErrorText.length >= 2 ? I.investmentErrorText('movement', err) : I.investmentErrorText(err));

const AREA_CODES: Array<[number, string]> = [
  [400, 'POSITION_ACCOUNT_NOT_INVESTMENT'], [400, 'POSITION_ACCOUNT_INACTIVE'], [400, 'POSITION_FIXED_INCOME_NO_TICKER'],
  [400, 'POSITION_FIXED_INCOME_FIELDS'], [400, 'POSITION_TICKER_REQUIRED'], [400, 'POSITION_COIN_CODE_INVALID'],
  [400, 'POSITION_ONLY_FIXED_INCOME_FIELDS'], [409, 'POSITION_EXISTS'], [400, 'POSITION_NOT_EMPTY'], [400, 'POSITION_CLOSED'],
  [400, 'POSITION_QUANTITY_TOO_LARGE'], [400, 'MOVEMENT_CRYPTO_NO_INCOME'], [400, 'MOVEMENT_ONLY_AMOUNT'],
  [400, 'MOVEMENT_AMOUNT_REQUIRED'], [400, 'MOVEMENT_QUANTITY_REQUIRED'], [400, 'MOVEMENT_PRICE_REQUIRED'],
  [400, 'MOVEMENT_AMOUNT_ROUNDS_TO_ZERO'], [409, 'MOVEMENT_EXISTS'], [400, 'MOVEMENT_DELETE_BREAKS_SALE'],
  [400, 'QUOTE_ONLY_STOCK_EXCHANGE'],
];

check('cada recusa da área dá o texto do app pelo código, com uma frase qualquer do servidor (pt e en)', () => {
  need();
  for (const [status, code] of AREA_CODES) {
    assert.ok(typeof ptBR[`err_${code}`] === 'string' && typeof enUS[`err_${code}`] === 'string', `${code}: sem texto`);
    assert.equal(inPt(() => text(refusal(status, code))), ptBR[`err_${code}`], code);
    assert.equal(inEn(() => text(refusal(status, code))), enUS[`err_${code}`], code);
  }
});

check('as frases que as regex pegavam continuam com o mesmo sentido, agora pelo código', () => {
  need();
  // /sell more|more than|exceed|insufficient/ -> POSITION_SELL_TOO_MUCH (o "more than" do limite de cotas era outra recusa)
  assert.match(inPt(() => text(refusal(400, 'POSITION_SELL_TOO_MUCH', { holds: 7, selling: 9, date: '2026-02-10' }))), /venda é maior do que a quantidade/);
  assert.doesNotMatch(inPt(() => text(refusal(400, 'POSITION_QUANTITY_TOO_LARGE', { max: 90000000 }))), /venda/);
  // /closed/ -> POSITION_CLOSED; /inactive/ -> POSITION_ACCOUNT_INACTIVE; /stock exchange|closed/ da cotação -> QUOTE_ONLY_STOCK_EXCHANGE
  assert.match(inPt(() => text(refusal(400, 'POSITION_CLOSED'))), /encerrada/);
  assert.match(inPt(() => text(refusal(400, 'POSITION_ACCOUNT_INACTIVE'))), /inativa/);
  assert.match(inPt(() => text(refusal(400, 'QUOTE_ONLY_STOCK_EXCHANGE'))), /cotação/);
  // contexto + status: o 409 de criar posição e o de movimento repetido viram dois códigos
  assert.match(inPt(() => text(refusal(409, 'POSITION_EXISTS'))), /já existe uma posição aberta/i);
  assert.match(inPt(() => text(refusal(409, 'MOVEMENT_EXISTS'))), /já foi registrado/);
  // encerrar com saldo e apagar movimento que sustenta venda
  assert.match(inPt(() => text(refusal(400, 'POSITION_NOT_EMPTY'))), /Venda ou resgate tudo/);
  assert.match(inPt(() => text(refusal(400, 'MOVEMENT_DELETE_BREAKS_SALE'))), /venda posterior/);
});

check('a venda maior que a posição mostra a quantidade que havia (params.holds), sem marcador sobrando', () => {
  need();
  const pt = inPt(() => text(refusal(400, 'POSITION_SELL_TOO_MUCH', { holds: 7, selling: 9, date: '2026-02-10' })));
  assert.match(pt, /\b7\b/);
  assert.ok(!/[{}]/.test(pt) && !pt.includes(SENTENCE), pt);
  const en = inEn(() => text(refusal(400, 'POSITION_SELL_TOO_MUCH', { holds: 7, selling: 9, date: '2026-02-10' })));
  assert.match(en, /\b7\b/);
});

check('classe que não combina com o tipo: a classe e o tipo vêm de params, nas palavras do app', () => {
  need();
  const pt = inPt(() => text(refusal(400, 'POSITION_CLASS_MISMATCH', { assetClass: 'STOCK', kind: 'FIXED_INCOME' })));
  assert.match(pt, /Ações/);
  assert.match(pt, /renda fixa/);
  assert.ok(!/STOCK|FIXED_INCOME|[{}]/.test(pt), pt);
  const en = inEn(() => text(refusal(400, 'POSITION_CLASS_MISMATCH', { assetClass: 'ETF', kind: 'CRYPTO' })));
  assert.match(en, /ETFs/);
  assert.match(en, /crypto/);
});

check('ficam por status só o 403 (editor) e o 5xx; sem resposta, a frase da rede; nada em inglês do servidor', () => {
  need();
  assert.equal(inPt(() => text(refusal(403, 'INSUFFICIENT_ROLE'))), ptBR.invOnlyEditorChange);
  assert.equal(inPt(() => text(refusal(500, 'INTERNAL_ERROR'))), ptBR.invServerError);
  assert.equal(inPt(() => text(new Error('Sem conexão com o servidor.'))), 'Sem conexão com o servidor.');
  assert.match(inPt(() => text(null)), /tente de novo/i);
  // 404 por recurso: o texto do código (ticket 02)
  assert.equal(inPt(() => text(refusal(404, 'POSITION_NOT_FOUND'))), ptBR.err_POSITION_NOT_FOUND);
  // um código que o app ainda não conhece: a frase da tela, com o código
  const unknown = inPt(() => text(refusal(400, 'POSITION_SOMETHING_NEW')));
  assert.match(unknown, /POSITION_SOMETHING_NEW/);
  assert.ok(!unknown.includes(SENTENCE), unknown);
});

check('utils/investments.ts não lê a frase do servidor nem tem as regex de antes', () => {
  const src = readFileSync(modPath, 'utf8');
  assert.ok(!/\bserver(Message|Details)\b/.test(src), 'utils/investments.ts ainda lê serverMessage');
  assert.ok(!/sell more|stock exchange\|closed|\/inactive\/|\/future\//.test(src), 'utils/investments.ts ainda tem as regex da frase');
});
