import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P39 L2: categorias essenciais. "Onde cortar" não oferece "Cancelei" no que é essencial (moradia, saúde, educação e o
// que o usuário marcar), mostra isso como "para renegociar" fora da economia anual, e Ajustes > Categorias ganha o
// interruptor "Essencial" das categorias de despesa. Valores inventados.
const R: any = await import(pathToFileURL(frontSrc('utils/review.ts')).href);
const S: any = await import(pathToFileURL(frontSrc('utils/spendingScreen.ts')).href);
const C: any = await import(pathToFileURL(frontSrc('utils/categoryManager.ts')).href);
const T: any = await import(pathToFileURL(frontSrc('utils/reviewTexts.ts')).href);
const P: any = await import(pathToFileURL(frontSrc('utils/peopleTexts.ts')).href);
const en = JSON.parse(readFileSync(frontSrc('i18n/en-US.json'), 'utf8')) as Record<string, string>;
const pt = JSON.parse(readFileSync(frontSrc('i18n/pt-BR.json'), 'utf8')) as Record<string, string>;

console.log('\n[t144] categorias essenciais');

const sug = (kind: string, key: string, o: Record<string, unknown> = {}) => ({
  kind, key, label: `Item ${key}`, categoryName: null, monthlyCents: null, yearlyCents: null, oneOffCents: null, transactionIds: [], detail: {}, essential: false, ...o,
});

check('canDecide: uma cobrança essencial não tem "Cancelei"', () => {
  assert.equal(R.canDecide(sug('FIXED', 'rent', { yearlyCents: 180000, essential: true })), false);
  assert.equal(R.canDecide(sug('FIXED', 'tv', { yearlyCents: 4788, essential: false })), true);
  // uma resposta de servidor antigo, sem o campo, continua valendo como antes
  const old = sug('FIXED', 'tv', { yearlyCents: 4788 });
  delete (old as Record<string, unknown>).essential;
  assert.equal(R.canDecide(old), true);
});

check('spendingSections: a fixa essencial sai de "cortar" e vai para "renegociar"', () => {
  const rent = sug('FIXED', 'rent', { yearlyCents: 180000, monthlyCents: 15000, essential: true });
  const tv = sug('FIXED', 'tv', { yearlyCents: 4488, monthlyCents: 374 });
  const ant = sug('ANT', 'a', { yearlyCents: 600 });
  const s = S.spendingSections([rent, tv, ant], new Set());
  assert.deepEqual(s.cut.map((x: { key: string }) => x.key), ['tv', 'a']);
  assert.deepEqual(s.renegotiate.map((x: { key: string }) => x.key), ['rent']);
});

check('spendingSections: sem essenciais, "renegociar" fica vazio e nada muda em "cortar"', () => {
  const s = S.spendingSections([sug('FIXED', 'f', { yearlyCents: 1200 }), sug('ANT', 'a', { yearlyCents: 600 })], new Set());
  assert.deepEqual(s.renegotiate, []);
  assert.deepEqual(s.cut.map((x: { key: string }) => x.key), ['f', 'a']);
});

check('hasCut: só ter algo para renegociar já mostra o bloco', () => {
  assert.equal(S.hasCut({ cut: [], decisions: [], renegotiate: [{}] }), true);
  assert.equal(S.hasCut({ cut: [], decisions: [], renegotiate: [] }), false);
  assert.equal(S.hasCut({ cut: [], decisions: [] }), false);
});

check('canMarkEssential: só categoria de despesa, sem as marcas de movimento', () => {
  const cat = (o: Record<string, unknown>) => ({ id: 'X', name: 'X', type: 'EXPENSE', isSystem: true, ...o });
  assert.equal(C.canMarkEssential(cat({ id: 'HOUSING' })), true);
  assert.equal(C.canMarkEssential(cat({ id: '9f1c', isSystem: false })), true);
  assert.equal(C.canMarkEssential(cat({ id: 'SALARY', type: 'INCOME' })), false);
  assert.equal(C.canMarkEssential(cat({ id: 'TRANSFER' })), false);
  assert.equal(C.canMarkEssential(cat({ id: 'ALLOCATION' })), false);
});

check('essentialRequest: PUT /categories/:id/essential com a casa e o novo valor', () => {
  assert.deepEqual(C.essentialRequest({ id: 'HOUSING' }, true, 'hh-1'), { path: '/categories/HOUSING/essential', body: { householdId: 'hh-1', essential: true } });
  assert.deepEqual(C.essentialRequest({ id: 'abc' }, false, undefined), { path: '/categories/abc/essential', body: { essential: false } });
});

check('isEssentialCategory: lê a marca da categoria, sem marca é não essencial', () => {
  assert.equal(C.isEssentialCategory({ isEssential: true }), true);
  assert.equal(C.isEssentialCategory({ isEssential: false }), false);
  assert.equal(C.isEssentialCategory({}), false);
});

check('os textos novos existem em português e em inglês, e ninguém mostra o nome da chave', () => {
  const reviewKeys = ['reviewRenegotiateTitle', 'reviewRenegotiateHint', 'reviewPerMonth'];
  const peopleKeys = ['pplCmgEssential', 'pplCmgEssentialHelp', 'pplCmgEssentialOf', 'pplCmgEssentialErr'];
  for (const k of reviewKeys) {
    assert.ok(T.REVIEW_TEXTS_PT[k], `pt ${k}`);
    assert.ok(en[k] && en[k] !== T.REVIEW_TEXTS_PT[k], `en ${k}`);
  }
  for (const k of peopleKeys) {
    assert.ok(P.PEOPLE_TEXTS_PT[k], `pt ${k}`);
    assert.ok(en[k] && en[k] !== P.PEOPLE_TEXTS_PT[k], `en ${k}`);
    assert.equal(pt[k], P.PEOPLE_TEXTS_PT[k], `pt-BR.json ${k}`);
  }
});
