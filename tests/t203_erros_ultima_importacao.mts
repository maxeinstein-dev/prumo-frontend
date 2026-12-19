import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P49 ticket 21: o motivo da última importação de uma conexão do Open Finance (`lastError`, gravado pelo job no servidor)
// chega num 200 de GET /open-finance/links, então nem o interceptor nem a guarda do t186 o veem. Numa falha da Pluggy é
// a frase em inglês do servidor. O backend passa a mandar `lastErrorCode` (código do catálogo) ao lado, e a tela mostra
// o texto do código; sem código (servidor antigo ou texto desconhecido), a frase da própria tela. Nunca `lastError`.
// Dados inventados; a sentinela fica no lugar do texto do servidor.
console.log('\n[erros por código] motivo da última importação do Open Finance (P49 ticket 21)');

const modPath = process.env.OPEN_FINANCE_LINKS_MODULE || frontSrc('utils/openFinanceLinks.ts');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const M: any = await import(pathToFileURL(modPath).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const L: any = await import(pathToFileURL(frontSrc('utils/locale.ts')).href);
const SENTINEL = 'SERVIDOR_NAO_PODE_APARECER';
const inPt = <R,>(fn: () => R): R => { L.setActiveLocale('pt-BR'); return fn(); };
const inEn = <R,>(fn: () => R): R => { L.setActiveLocale('en-US'); try { return fn(); } finally { L.setActiveLocale('pt-BR'); } };

check('lastErrorText: o texto do código, em português e em inglês, nunca a frase do servidor', () => {
  assert.equal(typeof M.lastErrorText, 'function', 'utils/openFinanceLinks.ts não exporta lastErrorText');
  const expected: Array<[string, string, string]> = [
    ['OPEN_FINANCE_AUTHORIZATION_EXPIRED', 'A autorização deste banco venceu: reconecte no Meu Pluggy.', "This bank's authorization expired: reconnect it in Meu Pluggy."],
    ['OPEN_FINANCE_WAITING_USER_ACTION', 'O banco espera uma ação no Meu Pluggy antes de atualizar.', 'The bank is waiting for an action in Meu Pluggy before it updates.'],
    ['OPEN_FINANCE_UNAVAILABLE', 'A Pluggy não respondeu agora. Tente de novo em instantes.', 'Pluggy did not answer right now. Try again in a moment.'],
  ];
  for (const [code, pt, en] of expected) {
    const item = { lastError: SENTINEL, lastErrorCode: code };
    assert.equal(inPt(() => M.lastErrorText(item)), pt, code);
    assert.equal(inEn(() => M.lastErrorText(item)), en, code);
  }
});

check('lastErrorText: sem código, código desconhecido ou fora do formato é a frase da tela; sem erro, nada', () => {
  for (const item of [{ lastError: SENTINEL }, { lastError: SENTINEL, lastErrorCode: null }, { lastError: SENTINEL, lastErrorCode: 'OPEN_FINANCE_SOMETHING_NEW' }, { lastError: SENTINEL, lastErrorCode: '<b>x</b>' }]) {
    const pt = inPt(() => M.lastErrorText(item));
    const en = inEn(() => M.lastErrorText(item));
    assert.equal(pt, 'A última importação não conseguiu ler esta conexão. Abra o Meu Pluggy e confira se ela está ativa.');
    assert.equal(en, 'The last import could not read this connection. Open Meu Pluggy and check that it is active.');
    assert.ok(!pt.includes(SENTINEL) && !en.includes(SENTINEL));
  }
  assert.equal(M.lastErrorText({ lastError: null, lastErrorCode: null }), null);
  assert.equal(M.lastErrorText({}), null);
});

// ---- guarda: nenhuma tela renderiza lastError ------------------------------------------------------------------------

/** Telas que podem ler um `.lastError` que não é o do Open Finance (lista fechada, com motivo). */
const OTHER_LAST_ERRORS: Record<string, string> = {
  'components/capture/CaptureDiagnostics.tsx': 'queue.lastError é a fila do leitor nativo de capturas (texto do aparelho, fora do P49)',
};

const walk = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
  const p = join(dir, name);
  return statSync(p).isDirectory() ? walk(p) : [p];
});
const rel = (file: string) => file.split(String.fromCharCode(92)).join('/').split('/src/').pop() as string;
const root = process.env.OPEN_FINANCE_SCAN_DIR || frontSrc('');

check('guarda: nenhum .tsx lê .lastError (a tela usa lastErrorText), fora da lista fechada', () => {
  const hits: string[] = [];
  for (const file of walk(root).filter((f) => f.endsWith('.tsx'))) {
    const r = rel(file);
    if (r in OTHER_LAST_ERRORS) continue;
    readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
      if (/^\s*(\/\/|\*|\/\*)/.test(line)) return;
      if (/\.lastError\b/.test(line)) hits.push(`${r}:${i + 1}: ${line.trim().slice(0, 80)}`);
    });
  }
  assert.deepEqual(hits, [], `a tela mostraria o texto do servidor em ${[...new Set(hits.map((h) => h.split(':')[0]))].join(', ')}`);
});

check('guarda: a lista fechada só tem arquivo que existe e que de fato lê .lastError', () => {
  for (const [r, why] of Object.entries(OTHER_LAST_ERRORS)) {
    assert.ok(why.length > 20, `${r}: motivo curto`);
    assert.match(readFileSync(frontSrc(r), 'utf8'), /\.lastError\b/, `${r}: não lê .lastError (tire da lista)`);
  }
});

check('o cartão de Conexões mostra o motivo por lastErrorText', () => {
  assert.match(readFileSync(frontSrc('components/openFinance/OpenFinanceCard.tsx'), 'utf8'), /lastErrorText\(/);
});
