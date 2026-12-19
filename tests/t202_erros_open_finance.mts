import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { check, frontSrc } from './harness.mts';

// P49 ticket 20 (erros por código): as recusas de Ajustes › Conexões (cadastrar e renovar uma conexão do Meu Pluggy,
// vincular as contas do banco às do Prumo, os cofrinhos) chegam com código próprio, e a tela mostra o texto do app pelo
// código. O nome repetido de um cofrinho vem em `params`. As falhas da Pluggy seguem com os três códigos OPEN_FINANCE_*
// (502/503), e o cartão de conexões e a parte dos cofrinhos passam o erro inteiro a getErrorMessage: código sem texto
// mostra a frase da tela com o código. Dados inventados.
console.log('\n[erros por código] Open Finance (P49 ticket 20)');

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const A: any = await import(pathToFileURL(frontSrc('utils/apiError.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const L: any = await import(pathToFileURL(frontSrc('utils/locale.ts')).href);
const ptBR = JSON.parse(readFileSync(frontSrc('i18n/pt-BR.json'), 'utf8'));
const enUS = JSON.parse(readFileSync(frontSrc('i18n/en-US.json'), 'utf8'));
const here = path.dirname(fileURLToPath(import.meta.url));
const catalog: { code: string; status: number; params: string[] }[] = JSON.parse(readFileSync(path.join(here, 'backend-error-codes.json'), 'utf8'));
const entryOf = (code: string) => {
  const entry = catalog.find((c) => c.code === code);
  assert.ok(entry, `${code} fora da cópia do catálogo (tests/backend-error-codes.json)`);
  return entry;
};
const inPt = <R,>(fn: () => R): R => { L.setActiveLocale('pt-BR'); return fn(); };
const inEn = <R,>(fn: () => R): R => { L.setActiveLocale('en-US'); try { return fn(); } finally { L.setActiveLocale('pt-BR'); } };
const refusal = (status: number, code: string, params?: Record<string, unknown>, message = 'Qualquer frase do servidor') =>
  A.toApiError(status, { success: false, error: { code, message, ...(params ? { params } : {}) } });
const FALLBACK = 'Frase da tela';

// código, status do catálogo, params
const CODES: Array<[string, number, string[]]> = [
  ['OPEN_FINANCE_LINK_TAKEN', 409, []],
  ['OPEN_FINANCE_LINK_REPEATED', 400, []],
  ['OPEN_FINANCE_SAVINGS_NAME_REPEATED', 400, ['name']],
  ['OPEN_FINANCE_ITEM_NOT_FOUND', 404, []],
];

check('cada recusa de Conexões está no catálogo com o status de sempre e tem o texto do app, em português e em inglês', () => {
  for (const [code, status, params] of CODES) {
    const entry = entryOf(code);
    assert.equal(entry.status, status, code);
    assert.deepEqual(entry.params, params, code);
    const vars = params.length ? { name: 'Cofrinho Teste' } : undefined;
    const pt = inPt(() => A.getErrorMessage(refusal(status, code, vars), FALLBACK));
    const en = inEn(() => A.getErrorMessage(refusal(status, code, vars), FALLBACK));
    assert.ok(ptBR[`err_${code}`] && enUS[`err_${code}`], `${code}: falta o texto em pt-BR.json ou en-US.json`);
    assert.notEqual(pt, FALLBACK, code);
    assert.ok(!/Qualquer frase do servidor/.test(pt + en), `${code}: a frase do servidor apareceu`);
    assert.ok(!/[áàâãéêíóôõúç{}]/i.test(en), `${code}: ${en}`);
  }
});

check('conexão já cadastrada (409): o texto diz que ela já está cadastrada, nos dois idiomas', () => {
  assert.equal(inPt(() => A.getErrorMessage(refusal(409, 'OPEN_FINANCE_LINK_TAKEN', undefined, 'This Open Finance item is already registered'), FALLBACK)),
    'Esta conexão já está cadastrada: confira o id copiado do Meu Pluggy.');
  assert.equal(inEn(() => A.getErrorMessage(refusal(409, 'OPEN_FINANCE_LINK_TAKEN'), FALLBACK)),
    'This connection is already registered: check the id copied from Meu Pluggy.');
});

check('cofrinho com nome repetido: o nome vem de params, não da frase em inglês do servidor (pt e en)', () => {
  const sentence = 'The savings name "Outro Nome" appears twice';
  assert.equal(inPt(() => A.getErrorMessage(refusal(400, 'OPEN_FINANCE_SAVINGS_NAME_REPEATED', { name: 'Cofrinho Teste' }, sentence), FALLBACK)),
    'O nome "Cofrinho Teste" aparece duas vezes nos cofrinhos: use cada nome uma vez só, contando os outros nomes.');
  assert.equal(inEn(() => A.getErrorMessage(refusal(400, 'OPEN_FINANCE_SAVINGS_NAME_REPEATED', { name: 'Cofrinho Teste' }, sentence), FALLBACK)),
    'The name "Cofrinho Teste" appears twice in the savings boxes: use each name only once, counting the other names.');
});

check('falhas da Pluggy: os códigos de sempre (502/503) dão o texto do app; código que o app não conhece dá a frase da tela', () => {
  assert.equal(entryOf('OPEN_FINANCE_NOT_CONFIGURED').status, 503);
  assert.equal(entryOf('OPEN_FINANCE_AUTH_FAILED').status, 502);
  assert.equal(entryOf('OPEN_FINANCE_UNAVAILABLE').status, 502);
  // fora de desenvolvimento o servidor manda a frase genérica de 5xx: a tela decide só pelo código
  for (const code of ['OPEN_FINANCE_NOT_CONFIGURED', 'OPEN_FINANCE_AUTH_FAILED', 'OPEN_FINANCE_UNAVAILABLE']) {
    const err = refusal(entryOf(code).status, code, undefined, 'An unexpected error occurred');
    assert.equal(inPt(() => A.getErrorMessage(err, FALLBACK)), ptBR[`err_${code}`], code);
  }
  assert.equal(inPt(() => A.getErrorMessage(refusal(400, 'OPEN_FINANCE_SOMETHING_NEW'), FALLBACK)), `${FALLBACK}. (código OPEN_FINANCE_SOMETHING_NEW)`);
});

check('o cartão de conexões e os cofrinhos passam o erro inteiro a getErrorMessage, com a frase da tela', () => {
  const card = readFileSync(frontSrc('components/openFinance/OpenFinanceCard.tsx'), 'utf8');
  const savings = readFileSync(frontSrc('components/openFinance/OpenFinanceSavingsSection.tsx'), 'utf8');
  for (const [file, src] of [['OpenFinanceCard.tsx', card], ['OpenFinanceSavingsSection.tsx', savings]] as const) {
    assert.doesNotMatch(src, /catch\s*\{/, `${file}: catch sem o erro (a tela não vê o motivo)`);
    assert.doesNotMatch(src, /serverMessage|serverDetails|err\.message|error\.message|response\.data/, `${file}: lê a frase do servidor`);
    assert.match(src, /getErrorMessage\(/, `${file}: sem getErrorMessage`);
  }
  for (const fallback of ['TX.saveFailed', 'TX.addFailed', 'TX.replaceFailed', 'TX.removeFailed', 'TX.loadError']) {
    assert.match(card, new RegExp(`getErrorMessage\\(\\w+, ${fallback.replace('.', '\\.')}\\)`), `OpenFinanceCard.tsx: ${fallback} sem getErrorMessage`);
  }
  assert.match(savings, /getErrorMessage\(\w+, TX\.saveFailed\)/);
});

check('os textos de "não configurado" e "chaves recusadas" foram movidos para err_*, não duplicados', () => {
  const invest = readFileSync(frontSrc('utils/investTexts.ts'), 'utf8');
  for (const key of ['invOfNotConfigured', 'invOfAuthFailed']) {
    assert.ok(!(key in ptBR) && !(key in enUS) && !invest.includes(key), `${key} ainda existe (o texto é o de err_*)`);
  }
});
