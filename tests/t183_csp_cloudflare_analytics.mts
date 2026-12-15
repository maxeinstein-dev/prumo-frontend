import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { check } from './harness.mts';

// O Cloudflare Pages injeta o Web Analytics no site: o script vem de static.cloudflareinsights.com e manda as visitas
// para cloudflareinsights.com. A CSP do index.html não listava nenhum dos dois, e o navegador bloqueava o script
// (visto no console de prumo.maxsueleinstein.dev em 15/12/2026): as visitas não eram contadas.

console.log('\n[csp] Cloudflare Web Analytics liberado');

const root = fileURLToPath(new URL('../', import.meta.url));
const html = readFileSync(root + 'index.html', 'utf8');
const csp = /<meta http-equiv="Content-Security-Policy" content="([^"]*)"/.exec(html)?.[1] ?? '';
const directive = (name: string): string[] =>
  (csp.split(';').map((d) => d.trim().split(/\s+/)).find((parts) => parts[0] === name) ?? []).slice(1);

check('CSP: o script do Cloudflare Web Analytics pode carregar', () => {
  assert.ok(csp, 'index.html sem CSP');
  assert.ok(directive('script-src').includes('https://static.cloudflareinsights.com'), `script-src: ${directive('script-src').join(' ')}`);
});

check('CSP: o Web Analytics pode enviar as visitas', () => {
  assert.ok(directive('connect-src').includes('https://cloudflareinsights.com'), `connect-src: ${directive('connect-src').join(' ')}`);
});
