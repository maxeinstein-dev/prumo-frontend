import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { check, checkAsync, frontSrc } from './harness.mts';

// Página de apresentação: quem abre a raiz do site sem ter entrado vê o que é o Prumo, com prints da demonstração,
// "Ver demonstração" (/demo) e "Entrar" (/login). No app Android a raiz segue indo para o login.
// A demonstração aceita abrir direto numa tela do app: /demo?tela=/app/transactions (só rotas /app).

console.log('\n[apresentação] raiz do site e atalhos da demonstração');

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

check('a página existe, leva à demonstração e ao login, e os prints que ela usa estão em public/', () => {
  const src = readFileSync(frontSrc('pages/Apresentacao.tsx'), 'utf8');
  assert.match(src, /to="\/demo"|href="\/demo"/, 'sem o link para /demo');
  assert.match(src, /to="\/login"|href="\/login"/, 'sem o link para /login');
  const images = [...src.matchAll(/["'`](\/apresentacao\/[^"'`]+)["'`]/g)].map((m) => m[1]);
  assert.ok(images.length >= 3, `poucos prints: ${images.join(', ')}`);
  for (const img of images) assert.ok(existsSync(root + 'public' + img), `print ausente: ${img}`);
  // Cada print vem com um texto alternativo de verdade nos dois idiomas, e a imagem usa esse texto.
  for (const img of images) {
    const key = new RegExp(`image: '${img}', alt: t\\.([A-Za-z]+)`).exec(src)?.[1];
    assert.ok(key, `print sem texto alternativo: ${img}`);
    for (const lang of ['pt-BR', 'en-US']) {
      const text = JSON.parse(readFileSync(frontSrc(`i18n/${lang}.json`), 'utf8'))[key];
      assert.ok(typeof text === 'string' && text.length >= 20, `${key} curto ou ausente em ${lang}`);
    }
  }
  assert.match(src, /alt=\{f\.alt\}/, 'a imagem não usa o texto alternativo');
});

// Em inglês os prints eram as telas em português. Cada print tem a versão em inglês em public/apresentacao/en/, e a
// página escolhe pelo idioma em vigor.
await checkAsync('os prints seguem o idioma: em inglês vêm de /apresentacao/en/, em português ficam como estão', async () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const R: any = await import(pathToFileURL(frontSrc('utils/landingRoute.ts')).href);
  assert.equal(R.presentationShot('/apresentacao/inicio.webp', 'en-US'), '/apresentacao/en/inicio.webp');
  assert.equal(R.presentationShot('/apresentacao/inicio.webp', 'pt-BR'), '/apresentacao/inicio.webp');
  const src = readFileSync(frontSrc('pages/Apresentacao.tsx'), 'utf8');
  for (const img of [...src.matchAll(/["'`](\/apresentacao\/[^"'`]+)["'`]/g)].map((m) => m[1])) {
    assert.ok(existsSync(root + 'public' + R.presentationShot(img, 'en-US')), `print em inglês ausente: ${img}`);
  }
  assert.match(src, /src=\{presentationShot\(f\.image, locale\)\}/, 'a imagem não escolhe o print pelo idioma');
});

check('App.tsx: a raiz mostra a apresentação quando publicHomeTarget pede', () => {
  const app = readFileSync(frontSrc('App.tsx'), 'utf8');
  assert.match(app, /=== 'presentation'/);
  assert.match(app, /<Apresentacao \/>/);
});

check('os links para a demonstração recarregam a página (o demo liga na carga, não numa troca de rota)', () => {
  const src = readFileSync(frontSrc('pages/Apresentacao.tsx'), 'utf8');
  assert.doesNotMatch(src, /<Link[^>]*to=\{?["'`]?\/demo/, 'um Link do roteador para /demo não liga o demo');
  assert.doesNotMatch(src, /<Link[^>]*to=\{f\.demo\}/, 'os atalhos de cada tela usam Link');
  assert.match(src, /<a[^>]*href="\/demo"/);
  assert.match(src, /<a[^>]*href=\{f\.demo\}/);
});
