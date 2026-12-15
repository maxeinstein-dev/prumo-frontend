import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// Raiz do site e atalhos da demonstração. A demonstração aceita abrir direto numa tela do app:
// /demo?tela=/app/transactions (só rotas /app); a página de produto do portfólio usa esses atalhos.

console.log('\n[raiz] página de produto no portfólio e atalhos da demonstração');

const root = fileURLToPath(new URL('../', import.meta.url));
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const M: any = await import(pathToFileURL(frontSrc('demo/demoMode.ts')).href);

function fakeWindow(pathname: string, search: string) {
  const store = () => {
    const map = new Map<string, string>();
    return { get length() { return map.size; }, key: (i: number) => [...map.keys()][i] ?? null, getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => { map.set(k, v); }, removeItem: (k: string) => { map.delete(k); }, clear: () => map.clear() } as Storage;
  };
  const win = {
    localStorage: store(), sessionStorage: store(), fetch: async () => new Response('{}'),
    location: { pathname, search },
    history: { replaceState: (_s: unknown, _t: string, url: string) => { win.location.pathname = url; } },
  };
  return win;
}

check('demonstração: /demo?tela= abre direto numa tela do app; fora de /app, abre o Início', () => {
  const cases: Array<[string, string]> = [
    ['?tela=/app/transactions', '/app/transactions'],
    ['?tela=%2Fapp%2Fcredit-cards', '/app/credit-cards'],
    ['?tela=/login', '/app'],
    ['?tela=//exemplo.com/app', '/app'],
    ['?tela=/app/../login', '/app'],
    ['', '/app'],
  ];
  for (const [search, expected] of cases) {
    const win = fakeWindow('/demo', search);
    M.installDemo(win, { apiBaseUrl: 'https://api.example.test', now: new Date('2026-12-08T15:00:00Z') });
    assert.equal(win.location.pathname, expected, search || '(sem tela)');
  }
});

// 15/12/2026: a página de produto saiu daqui e foi para o portfólio (maxsueleinstein.dev/prumo/, no mesmo visual
// dele). Quem não entrou e abre a raiz do site vai para lá; quem entrou segue para /app, o app Android para /login, e
// /demo e /login ficam como estão. O redirect é no navegador, não no Cloudflare: lá não se sabe quem está logado.

check('App.tsx: a raiz manda quem não entrou para a página de produto no portfólio, trocando o endereço', () => {
  const app = readFileSync(frontSrc('App.tsx'), 'utf8');
  const home = /const HomeRedirect = [\s\S]*?\n\};/.exec(app)?.[0] ?? '';
  assert.match(home, /=== 'product-page'/, 'a raiz não trata a página de produto');
  assert.match(app, /window\.location\.replace\(PRODUCT_PAGE_URL\)/, 'sem o replace para a página de produto');
  assert.doesNotMatch(app, /Apresentacao/, 'a página antiga ainda é carregada');
});

check('a página antiga, os prints e os textos dela saíram do site', () => {
  assert.ok(!existsSync(frontSrc('pages/Apresentacao.tsx')), 'pages/Apresentacao.tsx ainda existe');
  assert.ok(!existsSync(root + 'public/apresentacao'), 'public/apresentacao ainda existe');
  for (const file of ['i18n/pt-BR.json', 'i18n/en-US.json', 'context/I18nContext.tsx']) {
    assert.doesNotMatch(readFileSync(frontSrc(file), 'utf8'), /presentation[A-Z]/, `textos da página antiga em ${file}`);
  }
});
