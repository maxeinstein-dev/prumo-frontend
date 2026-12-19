import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { check, checkAsync, frontSrc } from './harness.mts';

// P49 ticket 01 (erros por código): a tela nunca mostra texto do servidor. O interceptor de utils/api.ts passa a criar o
// erro por utils/apiError.ts › toApiError(status, corpo): `message` é sempre do app, escolhida pelo código; a frase do
// servidor fica em `serverMessage`/`serverDetails`, só para log. Três partes de guarda (specs/planos/P49):
// 1. comportamento: uma sentinela em todo lugar onde o servidor escreve texto nunca chega a `message`;
// 2. varredura de src: ninguém lê o corpo cru do erro nem a frase do servidor (serverMessage/serverDetails) fora de
//    utils/apiError.ts e de quem só a escreve no console (SERVER_MESSAGE_CONSOLE, lista fechada); nenhum
//    `err instanceof Error ? err.message : <frase>` à mão (getErrorMessage decide);
// 3. lista honesta: SERVER_MESSAGE_CONSOLE só lista arquivo que existe, com motivo, e que de fato escreve a frase no
//    console, só no console. Desde o ticket 21 a ponte SERVER_MESSAGE_READERS (quem ainda lia a frase) não existe mais.
// Todos os valores são inventados. API_ERROR_MODULE aponta para uma cópia alterada do módulo (sabotagem).

console.log('\n[erros por código] a tela nunca mostra texto do servidor (P49 ticket 01)');

const SENTINEL = 'SERVIDOR_NAO_PODE_APARECER';

/**
 * Files that may write the server's English sentence (`serverMessage`/`serverDetails`) to the console, and only to the
 * console (every line that names it calls console.*), with the reason. Closed list: no screen reads the sentence (P49
 * ticket 21 removed the bridge SERVER_MESSAGE_READERS). Empty today: nobody logs it besides utils/apiError.ts.
 */
export const SERVER_MESSAGE_CONSOLE: Record<string, string> = {};

/** Files where `x instanceof Error ? x.message : …` is not a text for the screen (closed list, with the reason). */
export const ERROR_MESSAGE_BY_HAND: Record<string, string> = {
  'main.tsx': 'os avisos globais de erro só testam se é falha ao carregar um pedaço do app (Sentry), nada vai para a tela',
};

/** Codes only the app emits (the demonstration's invented server): they have a text and are not in the backend copy. */
export const APP_ONLY_CODES: Record<string, string> = {
  DEMO_READ_ONLY: 'demo/demoApi.ts',
  DEMO_NOT_AVAILABLE: 'demo/demoApi.ts',
};

const modPath = process.env.API_ERROR_MODULE || frontSrc('utils/apiError.ts');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let A: any = null;
try {
  A = await import(pathToFileURL(modPath).href);
} catch (e) {
  console.log(`       utils/apiError.ts não carregou: ${(e as Error).message.split('\n')[0]}`);
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const L: any = await import(pathToFileURL(frontSrc('utils/locale.ts')).href);
const need = () => assert.ok(A && typeof A.toApiError === 'function', 'utils/apiError.ts não exporta toApiError');
const inPt = <T,>(fn: () => T): T => { L.setActiveLocale('pt-BR'); return fn(); };
const inEn = <T,>(fn: () => T): T => { L.setActiveLocale('en-US'); try { return fn(); } finally { L.setActiveLocale('pt-BR'); } };
const env = (code: string, message = SENTINEL, extra: Record<string, unknown> = {}) => ({ success: false, error: { code, message, ...extra } });

// ---- 1. comportamento ------------------------------------------------------------------------------------------------

check('toApiError: a frase do servidor vai para serverMessage, nunca para message (409 CONFLICT)', () => {
  need();
  const e = inPt(() => A.toApiError(409, env('CONFLICT')));
  assert.ok(e instanceof Error);
  assert.doesNotMatch(e.message, new RegExp(SENTINEL));
  assert.equal(e.serverMessage, SENTINEL);
  assert.equal(e.status, 409);
  assert.equal(e.code, 'CONFLICT');
  assert.equal(e.data, undefined, 'o corpo cru sai do erro');
});

check('toApiError: a sentinela em qualquer lugar onde o servidor escreve texto nunca chega a message', () => {
  need();
  const bodies: Array<[string, number, unknown]> = [
    ['error.message', 400, env('BAD_REQUEST')],
    ['error.message com código desconhecido', 409, env('PAYER_SOMETHING_NEW')],
    ['error.message sem código', 409, { success: false, error: { message: SENTINEL } }],
    ['message na raiz', 400, { success: false, message: SENTINEL }],
    ['error como texto', 400, { success: false, error: SENTINEL }],
    ['valores de details', 400, env('VALIDATION_ERROR', 'Validation failed', { details: { amount: [SENTINEL], _root: [SENTINEL] } })],
    ['5xx com frase', 500, env('INTERNAL_ERROR')],
    ['5xx sem código', 503, { message: SENTINEL }],
    ['código com texto e params', 409, env('PERSON_IS_SELF', SENTINEL, { params: { name: 'Fulano Exemplo' } })],
  ];
  for (const [label, status, body] of bodies) {
    for (const run of [inPt, inEn]) {
      const e = run(() => A.toApiError(status, body));
      assert.doesNotMatch(e.message, new RegExp(SENTINEL), `${label}: a frase do servidor apareceu`);
      assert.ok(e.message.trim().length > 0, `${label}: message vazia`);
      const kept = JSON.stringify([e.serverMessage, e.serverDetails]);
      assert.match(kept, new RegExp(SENTINEL), `${label}: a frase do servidor sumiu do log`);
    }
  }
});

check('validação: "Confira estes campos: Valor, Data." pelas chaves, nunca o texto do zod; sem campo traduzido, a frase de dados', () => {
  need();
  const details = { amount: [SENTINEL], 'splits.0.date': ['x'], cursor: ['y'] };
  const e = inPt(() => A.toApiError(400, env('VALIDATION_ERROR', 'Validation failed', { details })));
  assert.equal(e.message, 'Confira estes campos: Valor, Data.');
  assert.equal(e.specific, true);
  assert.deepEqual(e.fields, ['amount', 'splits.0.date', 'cursor']);
  const only = inPt(() => A.toApiError(400, env('VALIDATION_ERROR', 'Validation failed', { details: { cursor: ['y'] } })));
  assert.equal(only.message, 'Confira os dados e tente de novo.');
  assert.equal(only.specific, false);
  const none = inPt(() => A.toApiError(400, env('VALIDATION_ERROR', 'Validation failed')));
  assert.equal(none.message, 'Confira os dados e tente de novo.');
});

check('validação: até quatro campos, na ordem em que vieram, sem repetir', () => {
  need();
  const details = { 'splits.0.amount': ['a'], 'splits.1.amount': ['a'], fromAccountId: ['b'], sourceAccountId: ['b'], date: ['c'], name: ['d'], email: ['e'] };
  const e = inPt(() => A.toApiError(400, env('VALIDATION_ERROR', 'Validation failed', { details })));
  assert.equal(e.message, 'Confira estes campos: Valor, Conta de origem, Data, Nome.');
});

check('código desconhecido no formato aparece discreto; fora do formato ou com mais de 60 caracteres não aparece', () => {
  need();
  assert.equal(inPt(() => A.toApiError(409, env('PAYER_SOMETHING_NEW')).message), 'Não foi possível concluir. (código PAYER_SOMETHING_NEW)');
  const long = 'A'.repeat(61);
  for (const bad of ['payer_from_bank', 'A B', '<b>X</b>', long, 'X']) {
    const e = inPt(() => A.toApiError(409, env(bad)));
    assert.equal(e.message, 'Não foi possível concluir.', `código ${bad.slice(0, 20)} apareceu`);
    assert.equal(e.specific, false);
  }
  assert.equal(inPt(() => A.toApiError(409, env('A'.repeat(60))).message), `Não foi possível concluir. (código ${'A'.repeat(60)})`);
  assert.equal(inPt(() => A.toApiError(400, { success: false }).message), 'Não foi possível concluir.');
  assert.equal(inPt(() => A.toApiError(404, '<html>not found</html>').message), 'Não foi possível concluir.');
});

check('códigos genéricos conhecidos têm frase própria e não mostram o código', () => {
  need();
  const conflict = inPt(() => A.toApiError(409, env('CONFLICT')));
  assert.equal(conflict.message, 'Isso mudou ou já existe. Atualize a tela e tente de novo.');
  assert.equal(inPt(() => A.toApiError(403, env('FORBIDDEN')).message), 'Você não tem permissão para isso.');
  assert.equal(inPt(() => A.toApiError(404, env('NOT_FOUND')).message), 'Isso não existe mais.');
  for (const code of ['BAD_REQUEST', 'CONFLICT', 'NOT_FOUND', 'UNAUTHORIZED', 'INVALID_TOKEN', 'FORBIDDEN', 'INSUFFICIENT_ROLE', 'TOO_MANY_REQUESTS', 'RATE_LIMIT_EXCEEDED', 'PAYLOAD_TOO_LARGE', 'UNSUPPORTED_MEDIA_TYPE', 'INTERNAL_ERROR']) {
    const e = inPt(() => A.toApiError(400, env(code)));
    assert.doesNotMatch(e.message, /código|Não foi possível concluir\.$/, code);
    assert.ok(!e.message.includes(code), `${code} aparece na frase`);
  }
  assert.equal(inPt(() => A.toApiError(404, env('TRANSACTION_NOT_FOUND')).message), 'Essa transação não existe mais.');
  assert.equal(inPt(() => A.toApiError(400, env('PERSON_IS_SELF')).message), 'Você não pode dividir um gasto com você mesmo.');
});

check('5xx sem código conhecido segue com o texto de servidor de hoje', () => {
  need();
  assert.equal(inPt(() => A.toApiError(500, { success: false }).message), 'Erro no servidor (500).');
  assert.equal(inPt(() => A.toApiError(503, '<html>waking</html>').message), 'Erro no servidor (503).');
});

check('getErrorMessage: erro genérico dá a frase da tela (com o código quando houver); erro específico dá a message', () => {
  need();
  const fallback = 'Não foi possível carregar a revisão';
  assert.equal(inPt(() => A.getErrorMessage(A.toApiError(409, env('PAYER_SOMETHING_NEW')), fallback)), 'Não foi possível carregar a revisão. (código PAYER_SOMETHING_NEW)');
  assert.equal(inPt(() => A.getErrorMessage(A.toApiError(400, { success: false }), fallback)), fallback);
  assert.equal(inPt(() => A.getErrorMessage(A.toApiError(409, env('payer')), `${fallback}.`)), `${fallback}.`);
  const specific = inPt(() => A.toApiError(400, env('PERSON_IS_SELF')));
  assert.equal(inPt(() => A.getErrorMessage(specific, fallback)), specific.message);
  assert.equal(A.getErrorMessage(new Error('Sem conexão com o servidor.'), fallback), 'Sem conexão com o servidor.');
  assert.equal(A.getErrorMessage(null, fallback), fallback);
  assert.equal(A.getErrorMessage('texto', fallback), fallback);
});

check('components/people/ui.tsx reexporta o getErrorMessage de utils/apiError.ts', () => {
  const ui = readFileSync(frontSrc('components/people/ui.tsx'), 'utf8');
  assert.match(ui, /export \{[^}]*\bgetErrorMessage\b[^}]*\} from '\.\.\/\.\.\/utils\/apiError'/);
  assert.doesNotMatch(ui, /export const getErrorMessage/);
});

check('em inglês as mesmas entradas dão texto em inglês', () => {
  need();
  const details = { amount: ['x'], 'splits.0.date': ['x'], cursor: ['y'] };
  assert.equal(inEn(() => A.toApiError(400, env('VALIDATION_ERROR', 'Validation failed', { details })).message), 'Check these fields: Amount, Date.');
  assert.equal(inEn(() => A.toApiError(400, env('VALIDATION_ERROR', 'Validation failed', { details: { cursor: ['y'] } })).message), 'Check the data and try again.');
  assert.equal(inEn(() => A.toApiError(409, env('PAYER_SOMETHING_NEW')).message), 'Could not complete the action. (code PAYER_SOMETHING_NEW)');
  assert.equal(inEn(() => A.toApiError(409, env('a b')).message), 'Could not complete the action.');
  assert.equal(inEn(() => A.toApiError(404, env('TRANSACTION_NOT_FOUND')).message), 'This transaction no longer exists.');
  assert.equal(inEn(() => A.getErrorMessage(A.toApiError(409, env('PAYER_SOMETHING_NEW')), 'Could not load the review')), 'Could not load the review. (code PAYER_SOMETHING_NEW)');
  for (const m of [inEn(() => A.toApiError(409, env('CONFLICT')).message), inEn(() => A.toApiError(403, env('FORBIDDEN')).message)]) {
    assert.doesNotMatch(m, /[áàâãéêíóôõúç]|Não|não/, m);
  }
});

// ---- catálogo: a cópia do backend e os textos ------------------------------------------------------------------------

const catalog = JSON.parse(readFileSync(new URL('./backend-error-codes.json', import.meta.url), 'utf8')) as Array<{ code: string; status: number; params: string[] }>;
const en = JSON.parse(readFileSync(frontSrc('i18n/en-US.json'), 'utf8')) as Record<string, unknown>;
const ptJson = JSON.parse(readFileSync(frontSrc('i18n/pt-BR.json'), 'utf8')) as Record<string, unknown>;

await checkAsync('todo código da cópia do catálogo tem texto em português e em inglês; todo err_<CÓDIGO> está na cópia', async () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const T: any = await import(pathToFileURL(frontSrc('utils/errorTexts.ts')).href);
  const pt = T.ERROR_TEXTS_PT as Record<string, string>;
  const own = new Set<string>(T.CODES_WITH_OWN_RULE ?? []);
  const problems: string[] = [];
  for (const { code, status, params } of catalog) {
    if (!/^[A-Z][A-Z0-9_]+$/.test(code) || code.length > 60) problems.push(`${code}: fora do formato`);
    if (!(status >= 400 && status < 600)) problems.push(`${code}: status ${status}`);
    if (!Array.isArray(params)) problems.push(`${code}: params não é lista`);
    if (own.has(code)) continue;
    const key = `err_${code}`;
    if (typeof pt[key] !== 'string' || !pt[key].trim()) problems.push(`${code}: sem português (${key})`);
    if (typeof en[key] !== 'string' || !(en[key] as string).trim()) problems.push(`${code}: sem inglês (${key})`);
  }
  const known = new Set(catalog.map((c) => c.code));
  for (const key of Object.keys(pt).filter((k) => k.startsWith('err_'))) {
    const code = key.slice(4);
    if (!known.has(code) && !(code in APP_ONLY_CODES)) problems.push(`${key}: código fora da cópia do catálogo (texto órfão)`);
  }
  for (const [key, value] of Object.entries(pt)) {
    if (ptJson[key] !== value) problems.push(`${key}: pt-BR.json diferente de errorTexts.ts`);
  }
  assert.deepEqual(problems, [], problems.join(' | '));
});

// P49 ticket 07: a placeholder of a code's text is a param the backend sends; `{x:money}` is the only format (reais)
await checkAsync('todo {marcador} de um err_<CÓDIGO> é um params do código no catálogo (pt e en); só ":money" como formato', async () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const T: any = await import(pathToFileURL(frontSrc('utils/errorTexts.ts')).href);
  const pt = T.ERROR_TEXTS_PT as Record<string, string>;
  const paramsOf = new Map(catalog.map((c) => [c.code, new Set(c.params)]));
  const problems: string[] = [];
  for (const [lang, texts] of [['pt', pt], ['en', en]] as const) {
    for (const [key, value] of Object.entries(texts)) {
      if (!key.startsWith('err_') || typeof value !== 'string') continue;
      const declared = paramsOf.get(key.slice(4));
      if (!declared) continue; // only the app emits it (APP_ONLY_CODES)
      for (const [, name, format] of value.matchAll(/\{(\w+)(?::(\w+))?\}/g)) {
        if (!declared.has(name)) problems.push(`${key} (${lang}): {${name}} não é params do código`);
        if (format !== undefined && format !== 'money') problems.push(`${key} (${lang}): formato :${format} desconhecido`);
      }
    }
  }
  assert.deepEqual(problems, [], problems.join(' | '));
});

check('a cópia do catálogo está em ordem e sem código repetido; os códigos só do app são emitidos pela demonstração', () => {
  const codes = catalog.map((c) => c.code);
  assert.deepEqual(codes, [...codes].sort(), 'em ordem alfabética');
  assert.equal(new Set(codes).size, codes.length, 'código repetido');
  for (const [code, file] of Object.entries(APP_ONLY_CODES)) {
    assert.ok(!codes.includes(code), `${code} está no catálogo do backend: tire de APP_ONLY_CODES`);
    assert.match(readFileSync(frontSrc(file), 'utf8'), new RegExp(`'${code}'`), `${file} não emite ${code}`);
  }
});

check('com BACKEND_DIR, a cópia é idêntica ao error-codes.json do backend', () => {
  const dir = process.env.BACKEND_DIR;
  if (!dir) {
    console.log('       (BACKEND_DIR não definido: a cópia não foi comparada com o backend)');
    return;
  }
  const file = join(dir, 'error-codes.json');
  if (!existsSync(file)) {
    console.log(`       (${file} não existe ainda: ticket 02)`);
    return;
  }
  assert.deepEqual(catalog, JSON.parse(readFileSync(file, 'utf8')));
});

// ---- 2. varredura de src ---------------------------------------------------------------------------------------------

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
const rel = (file: string) => file.split(String.fromCharCode(92)).join('/').split('/src/').pop() as string;
const srcRoot = process.env.ERRORS_SCAN_DIR || frontSrc('');
const allFiles = () =>
  walk(srcRoot)
    .map((f) => [f, rel(f)] as const)
    .filter(([, r]) => /\.(ts|tsx)$/.test(r) && !r.startsWith('i18n/') && r !== 'utils/apiError.ts');
const appFiles = () => allFiles().filter(([, r]) => !r.startsWith('demo/'));
const filesOf = (hits: string[]) => [...new Set(hits.map((h) => h.split(':')[0]))].join(', ');
const codeLines = (file: string) =>
  readFileSync(file, 'utf8').split('\n').map((line, i) => [line, i + 1] as const).filter(([line]) => !/^\s*(\/\/|\*|\/\*)/.test(line));

check('guarda: ninguém em src lê a frase do servidor (serverMessage/serverDetails) fora de utils/apiError.ts e do console', () => {
  const hits: string[] = [];
  for (const [file, r] of allFiles()) {
    const consoleOnly = r in SERVER_MESSAGE_CONSOLE;
    for (const [line, n] of codeLines(file)) {
      if (/\bserver(Message|Details)\b/.test(line) && !(consoleOnly && /\bconsole\.\w+\(/.test(line))) hits.push(`${r}:${n}: ${line.trim().slice(0, 80)}`);
    }
  }
  assert.deepEqual(hits, [], `a tela leria a frase do servidor em ${filesOf(hits)}`);
});

check('guarda: nenhum `err instanceof Error ? err.message : …` à mão (getErrorMessage decide a frase)', () => {
  const hits: string[] = [];
  for (const [file, r] of allFiles()) {
    if (r in ERROR_MESSAGE_BY_HAND) continue;
    for (const [line, n] of codeLines(file)) if (/instanceof Error\s*\?\s*[\w.]+\.message\s*:/.test(line)) hits.push(`${r}:${n}: ${line.trim().slice(0, 80)}`);
  }
  assert.deepEqual(hits, [], `frase de erro montada à mão em ${filesOf(hits)}`);
});

check('guarda: ninguém lê o corpo cru do erro (response.data.error/message, .error.message)', () => {
  const hits: string[] = [];
  for (const [file, r] of appFiles()) {
    for (const [line, n] of codeLines(file)) {
      if (/\bresponse\??\.data\??\.(error|message)\b/.test(line) || /\.error\??\.message\b/.test(line)) hits.push(`${r}:${n}: ${line.trim().slice(0, 80)}`);
    }
  }
  assert.deepEqual(hits, [], `leitura do corpo cru do erro em ${filesOf(hits)}`);
});

check('guarda: o interceptor de utils/api.ts cria o erro por toApiError e não monta new Error( com a frase', () => {
  const api = readFileSync(frontSrc('utils/api.ts'), 'utf8');
  assert.match(api, /toApiError\(/, 'utils/api.ts não chama toApiError(');
  assert.doesNotMatch(api, /new Error\(/, 'utils/api.ts monta new Error(');
});

// ---- 3. lista honesta ------------------------------------------------------------------------------------------------

check('SERVER_MESSAGE_CONSOLE e ERROR_MESSAGE_BY_HAND: arquivo existe, tem motivo e de fato faz o que a lista diz', () => {
  const problems: string[] = [];
  for (const [r, why] of Object.entries(SERVER_MESSAGE_CONSOLE)) {
    const path = frontSrc(r);
    if (!existsSync(path)) { problems.push(`${r}: não existe`); continue; }
    if (why.trim().length < 20) problems.push(`${r}: motivo curto demais`);
    if (!codeLines(path).some(([line]) => /\bserver(Message|Details)\b/.test(line) && /\bconsole\.\w+\(/.test(line))) problems.push(`${r}: não escreve a frase no console (tire da lista)`);
  }
  for (const [r, why] of Object.entries(ERROR_MESSAGE_BY_HAND)) {
    const path = frontSrc(r);
    if (!existsSync(path)) { problems.push(`${r}: não existe`); continue; }
    if (why.trim().length < 20) problems.push(`${r}: motivo curto demais`);
    if (!codeLines(path).some(([line]) => /instanceof Error\s*\?\s*[\w.]+\.message\s*:/.test(line))) problems.push(`${r}: não tem o padrão (tire da lista)`);
  }
  assert.deepEqual(problems, [], problems.join(' | '));
});

// ---- quem devolve a message de propósito (agora sempre texto do app) -------------------------------------------------

await checkAsync('categoryFailureMessage, shareFailureMessage e personMeFailureMessage nunca devolvem a frase do servidor', async () => {
  need();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const C: any = await import(pathToFileURL(frontSrc('utils/categoryManager.ts')).href);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const P: any = await import(pathToFileURL(frontSrc('utils/people.ts')).href);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const E: any = await import(pathToFileURL(frontSrc('utils/errorTexts.ts')).href);
  for (const [status, code] of [[400, 'BAD_REQUEST'], [409, 'PAYER_SOMETHING_NEW'], [400, 'x y'], [404, 'NOT_FOUND'], [400, 'PERSON_IS_SELF']] as const) {
    const e = inPt(() => A.toApiError(status, env(code)));
    for (const text of [inPt(() => C.categoryFailureMessage(e, 'Tela')), inPt(() => P.shareFailureMessage(e, 'Tela')), inPt(() => P.personMeFailureMessage(e))]) {
      assert.doesNotMatch(text, new RegExp(SENTINEL), `${code}: ${text}`);
    }
  }
  assert.equal(inPt(() => C.categoryFailureMessage(A.toApiError(409, env('CATEGORY_NAME_TAKEN')))), inPt(() => E.errorText('err_CATEGORY_NAME_TAKEN')));
  assert.equal(inPt(() => P.shareFailureMessage(A.toApiError(400, env('PERSON_IS_SELF')), 'Tela')), 'Você não pode dividir um gasto com você mesmo.');
});
