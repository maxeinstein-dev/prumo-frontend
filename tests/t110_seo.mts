import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { check, checkAsync } from './harness.mts';

// SEO e prévia de link (LinkedIn, WhatsApp, X). O mesmo index.html serve o /demo, o login e o app, então as tags
// valem para todos. O título cabe no card (o LinkedIn corta perto de 60).

console.log('\n[seo] index.html, imagem de prévia, robots e sitemap');

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (rel: string) => readFileSync(root + rel, 'utf8');
const SITE = 'https://prumo.maxsueleinstein.dev';
const PRODUCT_PAGE = 'https://maxsueleinstein.dev/prumo/';
const html = read('index.html');

const meta = (attr: 'name' | 'property', key: string): string | null => {
  const tag = new RegExp(`<meta[^>]*${attr}="${key.replace(/[:]/g, '\\:')}"[^>]*>`).exec(html)?.[0];
  return tag ? /content="([^"]*)"/.exec(tag)?.[1] ?? null : null;
};

check('título curto, que cabe no card do LinkedIn, e descrição curta', () => {
  const title = /<title>([^<]*)<\/title>/.exec(html)?.[1] ?? '';
  assert.ok(title.startsWith('Prumo'), title);
  assert.ok(title.length <= 60, `título com ${title.length} caracteres: ${title}`);
  const description = meta('name', 'description') ?? '';
  assert.ok(description.length >= 50 && description.length <= 160, `descrição com ${description.length} caracteres`);
});

// A prévia é uma só para os dois idiomas (um endereço, sem /en): em inglês, para a divulgação (decisão de 08/12). O
// LinkedIn guarda a imagem pelo endereço: o ?v=2 obriga a buscar a imagem nova em vez da de antes.
const PREVIEW = 'Accounts, cards, investments and household cash flow in one place. Public demo with fictitious data.';

check('prévia do link em inglês: título, descrição e JSON-LD, com a frase da imagem', () => {
  const title = /<title>([^<]*)<\/title>/.exec(html)?.[1] ?? '';
  assert.equal(title, 'Prumo — your finances in one place');
  assert.equal(meta('property', 'og:title'), title);
  assert.equal(meta('name', 'twitter:title'), title);
  for (const value of [meta('name', 'description'), meta('property', 'og:description'), meta('name', 'twitter:description')]) {
    assert.equal(value, PREVIEW);
  }
  assert.doesNotMatch(meta('property', 'og:image:alt') ?? '', /[áàâãéêíóôõúç]|extratos|cartões/i);
  const data = JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)?.[1] ?? '{}');
  assert.equal(data.description, PREVIEW);
  assert.deepEqual(data.inLanguage, ['en-US', 'pt-BR']);
});

// O <title> fixo serve à prévia (em inglês); na aba, o título segue o idioma escolhido.
await checkAsync('o título da aba segue o idioma: o do index.html em inglês, "suas finanças" em português', async () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const A: any = await import(pathToFileURL(root + 'src/utils/appTexts.ts').href);
  const en = JSON.parse(read('src/i18n/en-US.json'));
  const title = /<title>([^<]*)<\/title>/.exec(html)?.[1] ?? '';
  assert.equal(A.appText(en, 'appDocTitle'), title);
  assert.equal(A.appText(null, 'appDocTitle'), 'Prumo — suas finanças em um só lugar');
  assert.match(read('src/context/I18nContext.tsx'), /document\.title = appText\(translations\[locale\], 'appDocTitle'\)/);
});

// A página de produto saiu do site e foi para o portfólio (maxsueleinstein.dev/prumo/); a raiz manda quem não entrou
// para lá. O index.html serve /demo, /login e o app: sem canonical (o /demo segue indexável por conta própria), e a
// prévia de link aponta para a página de produto.
check('sem canonical; og:url e o JSON-LD apontam para a página de produto no portfólio', () => {
  assert.doesNotMatch(html, /<link rel="canonical"/);
  assert.equal(meta('property', 'og:url'), PRODUCT_PAGE);
});

check('Open Graph completo, com a imagem de 1200x630 e texto alternativo', () => {
  assert.equal(meta('property', 'og:type'), 'website');
  assert.equal(meta('property', 'og:site_name'), 'Prumo');
  assert.equal(meta('property', 'og:locale'), 'en_US');
  assert.equal(meta('property', 'og:locale:alternate'), 'pt_BR');
  assert.ok((meta('property', 'og:title') ?? '').length > 0 && (meta('property', 'og:title') ?? '').length <= 60);
  assert.ok((meta('property', 'og:description') ?? '').length > 0);
  assert.equal(meta('property', 'og:image'), `${SITE}/og.png?v=2`);
  assert.equal(meta('property', 'og:image:width'), '1200');
  assert.equal(meta('property', 'og:image:height'), '630');
  assert.ok((meta('property', 'og:image:alt') ?? '').length >= 10);
});

check('Twitter Card de imagem grande, com título, descrição e imagem', () => {
  assert.equal(meta('name', 'twitter:card'), 'summary_large_image');
  assert.ok(meta('name', 'twitter:title'));
  assert.ok(meta('name', 'twitter:description'));
  assert.equal(meta('name', 'twitter:image'), `${SITE}/og.png?v=2`);
});

check('JSON-LD SoftwareApplication válido (aplicativo de finanças, web e Android, gratuito, com autor)', () => {
  const raw = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)?.[1];
  assert.ok(raw, 'sem JSON-LD');
  const data = JSON.parse(raw);
  assert.equal(data['@context'], 'https://schema.org');
  assert.equal(data['@type'], 'SoftwareApplication');
  assert.equal(data.name, 'Prumo');
  assert.equal(data.applicationCategory, 'FinanceApplication');
  assert.equal(data.operatingSystem, 'Web, Android');
  assert.equal(data.url, PRODUCT_PAGE);
  assert.equal(data.author['@type'], 'Person');
  assert.equal(data.author.url, 'https://maxsueleinstein.dev');
  assert.equal(String(data.offers.price), '0');
});

check('public/og.png é um PNG de 1200x630', () => {
  const png = readFileSync(root + 'public/og.png');
  assert.equal(png.subarray(1, 4).toString(), 'PNG');
  assert.equal(png.readUInt32BE(16), 1200);
  assert.equal(png.readUInt32BE(20), 630);
});

check('robots.txt libera o site, fecha o app logado e o login, e aponta o sitemap', () => {
  const robots = read('public/robots.txt');
  assert.match(robots, /^User-agent: \*$/m);
  assert.match(robots, /^Allow: \/$/m);
  for (const closed of ['/app/', '/login']) assert.match(robots, new RegExp(`^Disallow: ${closed}$`, 'm'), closed);
  assert.doesNotMatch(robots, /^Disallow: \/demo/m, 'a demonstração precisa ser indexável');
  assert.match(robots, new RegExp(`^Sitemap: ${SITE}/sitemap.xml$`, 'm'));
});

check('sitemap.xml lista só a demonstração (a raiz leva ao portfólio), e nada do app logado', () => {
  const sitemap = read('public/sitemap.xml');
  const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  assert.deepEqual(urls, [`${SITE}/demo`]);
  assert.match(sitemap, /^<\?xml version="1.0" encoding="UTF-8"\?>/);
});
