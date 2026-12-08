import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { check, checkAsync } from './harness.mts';

// O produto se chama Prumo. Nenhum arquivo versionado cita o nome antigo: nem tela, nem endereço, nem comentário,
// nem nome de pacote. Sem lista de exceções.

console.log('\n[sem o nome antigo] repositório inteiro');

const root = fileURLToPath(new URL('../', import.meta.url));
const OLD = ['r', 'e', 'c', 't', 'a'].join('');

/** O nome antigo como palavra ou identificador; não conta quando vem no meio de uma palavra (correctAnswer, directa). */
export function mentionsOldName(line: string): boolean {
  return new RegExp(`(?<![a-z])${OLD}`, 'i').test(line);
}

check('mentionsOldName acha o nome e identificadores, e ignora palavras que só o contêm', () => {
  for (const yes of [`O ${OLD[0].toUpperCase()}${OLD.slice(1)} lê`, `${OLD}_token`, `https://${OLD}-api.x.dev`, `"name": "${OLD}"`]) {
    assert.ok(mentionsOldName(yes), yes);
  }
  for (const no of ['correctAnswer', 'línea directa', 'prumo_token']) {
    assert.ok(!mentionsOldName(no), no);
  }
  assert.ok(mentionsOldName(`${OLD}angle`), 'a palavra inglesa também conta: o repositório não precisa dela');
});

check('guarda: nenhum arquivo versionado cita o nome antigo (conteúdo e caminho)', () => {
  const files = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean);
  const hits: string[] = [];
  for (const rel of files) {
    if (mentionsOldName(rel)) hits.push(`${rel} (caminho)`);
    let text: string;
    try {
      const buf = readFileSync(root + rel);
      if (buf.includes(0)) continue; // binário
      text = buf.toString('utf8');
    } catch {
      continue; // apagado no disco, ainda no índice
    }
    text.split('\n').forEach((line, i) => {
      if (mentionsOldName(line)) hits.push(`${rel}:${i + 1}: ${line.trim().slice(0, 120)}`);
    });
  }
  assert.equal(hits.length, 0, `${hits.length} linhas com o nome antigo:\n${hits.slice(0, 40).join('\n')}`);
});

// O build troca o CACHE_NAME do sw.js pela versão do app. Depois da troca de nome o sw.js passou a usar "prumo-v1",
// mas o build ainda procurava o prefixo antigo: a versão nunca entrava e o cache não mudava de uma versão para outra.
await checkAsync('o build injeta a versão do app no CACHE_NAME do sw.js', async () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const vite: any = await import(new URL('../vite.config.ts', import.meta.url).href);
  const sw = readFileSync(root + 'public/sw.js', 'utf8');
  const out = vite.injectServiceWorkerVersion(sw, '9.9.9');
  assert.match(out, /const CACHE_NAME = 'prumo-9\.9\.9';/);
});
