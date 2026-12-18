import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P49 ticket 08 (erros por código): as recusas do cadastro de pessoas (nome repetido, "Este sou eu" de outro usuário,
// excluir quem é dono de um trabalho), dos acertos e do "Organizar divisões" chegam com código próprio e a tela mostra o
// texto do app, em português e em inglês. O nome e o limite que vêm em `params` entram no texto. As mensagens de falha de
// Pessoas decidem pelo código (getErrorMessage), não mais pelo status 409 nem por `err.message` à mão; os textos que
// já existiam em utils/peopleTexts.ts foram movidos para os códigos. Valores inventados.
console.log('\n[erros por código] pessoas: cadastro, acertos e organizar (P49 ticket 08)');

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const A: any = await import(pathToFileURL(frontSrc('utils/apiError.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const L: any = await import(pathToFileURL(frontSrc('utils/locale.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const P: any = await import(pathToFileURL(frontSrc('utils/people.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const O: any = await import(pathToFileURL(frontSrc('utils/organizeShares.ts')).href);
const ptBR = JSON.parse(readFileSync(frontSrc('i18n/pt-BR.json'), 'utf8'));
const enUS = JSON.parse(readFileSync(frontSrc('i18n/en-US.json'), 'utf8'));
const inPt = <R,>(fn: () => R): R => { L.setActiveLocale('pt-BR'); return fn(); };
const inEn = <R,>(fn: () => R): R => { L.setActiveLocale('en-US'); try { return fn(); } finally { L.setActiveLocale('pt-BR'); } };
const refusal = (status: number, code: string, params?: Record<string, unknown>) =>
  A.toApiError(status, { success: false, error: { code, message: 'SERVER_SENTENCE_NEVER_SHOWN', ...(params ? { params } : {}) } });

const CODES: Array<[code: string, status: number, params?: Record<string, unknown>]> = [
  ['PERSON_NAME_TAKEN', 409, { name: 'Duda Teste' }],
  ['PERSON_NAME_TAKEN_MEANWHILE', 409],
  ['PERSON_LIMIT_REACHED', 400, { max: 500 }],
  ['PERSON_ALREADY_LINKED', 409],
  ['PERSON_OWNS_EMPLOYMENT', 409],
  ['PERSON_LEDGER_CURSOR_INVALID', 400],
  ['EMPLOYMENT_OWNER_REQUIRED', 400],
  ['SETTLEMENT_CATEGORY_WRONG_TYPE', 400],
  ['SETTLEMENT_AMOUNT_INVALID', 400],
  ['SETTLEMENT_LINK_PAID_BY_OTHER', 400],
  ['SETTLEMENT_LINK_NEEDS_INCOME', 400],
  ['SETTLEMENT_LINK_NEEDS_EXPENSE', 400],
  ['SETTLEMENT_LINK_TAKEN', 409],
  ['SETTLEMENT_PERSON_REMOVED', 409],
  ['ORGANIZE_DATE_RANGE_INVALID', 400],
  ['ORGANIZE_LINE_TRANSACTION_UNAVAILABLE', 400, { position: 2 }],
  ['ORGANIZE_LINE_NOT_SPLITTABLE', 400, { position: 2 }],
  ['ORGANIZE_LINE_PERSON_UNAVAILABLE', 400, { position: 2 }],
  ['ORGANIZE_LINE_PERSON_INACTIVE', 400, { position: 2, name: 'Dora Teste' }],
  ['ORGANIZE_LINE_AMOUNT_INVALID', 400, { position: 2 }],
  ['ORGANIZE_LINE_COVERED_BY_PROPOSAL', 400, { position: 2 }],
  ['ORGANIZE_LINE_REPEATED', 400, { position: 2 }],
  ['ORGANIZE_LINE_OVER_TOTAL', 400, { position: 2 }],
];

check('cada recusa da área tem o texto do app, em português e em inglês, sem marcador sobrando', () => {
  for (const [code, status, params] of CODES) {
    const pt = inPt(() => refusal(status, code, params));
    assert.equal(pt.specific, true, `${code} não tem texto do app`);
    assert.ok(typeof ptBR[`err_${code}`] === 'string' && typeof enUS[`err_${code}`] === 'string', `${code} sem texto no pt-BR.json ou no en-US.json`);
    assert.doesNotMatch(pt.message, /[{}]|SERVER_SENTENCE/, `${code}: ${pt.message}`);
    const en = inEn(() => refusal(status, code, params).message);
    assert.doesNotMatch(en, /[{}]|SERVER_SENTENCE|[áàâãéêíóôõúç]/, `${code}: ${en}`);
  }
});

check('o nome e o limite de params entram no texto (pt e en)', () => {
  assert.equal(inPt(() => refusal(409, 'PERSON_NAME_TAKEN', { name: 'Duda Teste' }).message), '"Duda Teste" já é o nome ou apelido de outra pessoa. Use outro nome.');
  assert.ok(inEn(() => refusal(409, 'PERSON_NAME_TAKEN', { name: 'Duda Teste' }).message).includes('"Duda Teste"'));
  assert.ok(inPt(() => refusal(400, 'PERSON_LIMIT_REACHED', { max: 500 }).message).includes('500 pessoas'));
  assert.ok(inEn(() => refusal(400, 'PERSON_LIMIT_REACHED', { max: 500 }).message).includes('500 people'));
  assert.ok(inPt(() => refusal(400, 'ORGANIZE_LINE_PERSON_INACTIVE', { position: 2, name: 'Dora Teste' }).message).includes('Dora Teste'));
});

check('"Este sou eu" decide pelo código PERSON_ALREADY_LINKED, não pelo status 409', () => {
  assert.equal(inPt(() => P.personMeFailureMessage(refusal(409, 'PERSON_ALREADY_LINKED'))), 'Esta pessoa já está vinculada a outro usuário.');
  assert.equal(inEn(() => P.personMeFailureMessage(refusal(409, 'PERSON_ALREADY_LINKED'))), 'This person is already linked to another user.');
  // outro 409 não vira "vinculada a outro usuário"
  assert.equal(inPt(() => P.personMeFailureMessage(refusal(409, 'PERSON_NAME_TAKEN_MEANWHILE'))), 'Já existe uma pessoa com este nome ou apelido.');
  // recusa que o app ainda não conhece: a frase da tela com o código
  assert.equal(inPt(() => P.personMeFailureMessage(refusal(409, 'PERSON_SOMETHING_NEW'))), 'Não foi possível atualizar a pessoa. (código PERSON_SOMETHING_NEW)');
});

check('salvar a pessoa decide pelo código: nome de outra pessoa, corrida pelo nome, limite da casa', () => {
  assert.equal(inPt(() => P.personSaveFailureMessage(refusal(409, 'PERSON_NAME_TAKEN', { name: 'Duda Teste' }))), '"Duda Teste" já é o nome ou apelido de outra pessoa. Use outro nome.');
  assert.equal(inPt(() => P.personSaveFailureMessage(refusal(409, 'PERSON_NAME_TAKEN_MEANWHILE'))), 'Já existe uma pessoa com este nome ou apelido.');
  assert.ok(inPt(() => P.personSaveFailureMessage(refusal(400, 'PERSON_LIMIT_REACHED', { max: 500 }))).includes('500'));
  assert.equal(inPt(() => P.personSaveFailureMessage(refusal(409, 'PERSON_SOMETHING_NEW'))), 'Não foi possível salvar a pessoa. (código PERSON_SOMETHING_NEW)');
  assert.equal(inPt(() => P.personSaveFailureMessage(null)), 'Não foi possível salvar a pessoa.');
});

check('acerto recusado mostra o texto do código; organizar mantém o "Nada foi gravado" do 4xx', () => {
  assert.equal(inPt(() => P.shareFailureMessage(refusal(409, 'SETTLEMENT_LINK_TAKEN'), 'Tela')), 'Este lançamento já está vinculado a outro acerto.');
  const organize = inPt(() => O.organizeFailureMessage(P.shareFailureMessage(refusal(400, 'ORGANIZE_LINE_OVER_TOTAL', { position: 2 }), 'Tela'), 400));
  assert.equal(organize, 'As partes de um dos lançamentos passam do valor dele. Nada foi gravado: atualize a pré-visualização.');
});

check('os textos que estavam em peopleTexts foram movidos para os códigos (não duplicados)', () => {
  const texts = readFileSync(frontSrc('utils/peopleTexts.ts'), 'utf8');
  for (const key of ['pplErrAlreadyLinked', 'pplErrPersonExists']) {
    assert.ok(!texts.includes(key), `${key} ainda está em utils/peopleTexts.ts`);
    assert.ok(!(key in ptBR) && !(key in enUS), `${key} ainda está nos arquivos de tradução`);
  }
  const people = readFileSync(frontSrc('utils/people.ts'), 'utf8');
  assert.doesNotMatch(people, /status\s*===\s*409/, 'utils/people.ts ainda decide pelo status 409');
  assert.doesNotMatch(people, /error instanceof Error && error\.message \? error\.message/, 'utils/people.ts ainda monta a mensagem à mão');
});
