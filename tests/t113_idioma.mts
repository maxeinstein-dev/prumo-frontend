import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// Inglês, fase 1 (specs/estudo-ingles.md): o idioma deixa de ser fixo. Vale o que a pessoa escolheu no seletor; sem
// escolha, o navegador decide (pt* → português, o resto → inglês). A apresentação e o demo saem nos dois idiomas.

console.log('\n[idioma] escolha, seletor, apresentação e demonstração');

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const L: any = await import(pathToFileURL(frontSrc('utils/locale.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const A: any = await import(pathToFileURL(frontSrc('demo/demoApi.ts')).href);
const read = (rel: string) => readFileSync(frontSrc(rel), 'utf8');
const json = (name: string) => JSON.parse(read(`i18n/${name}.json`));
const NOW = new Date('2026-12-08T15:00:00Z');

check('os idiomas oferecidos são português e inglês', () => {
  assert.deepEqual(L.SUPPORTED_LOCALES, ['pt-BR', 'en-US']);
});

check('resolveLocale: a escolha salva vale; sem ela, o navegador decide; sem nada, português', () => {
  assert.equal(L.resolveLocale({ saved: 'en-US', browser: ['pt-BR'] }), 'en-US');
  assert.equal(L.resolveLocale({ saved: 'pt-BR', browser: ['en-US'] }), 'pt-BR');
  assert.equal(L.resolveLocale({ saved: 'fr-FR', browser: ['pt-PT'] }), 'pt-BR', 'escolha salva fora da lista é ignorada');
  assert.equal(L.resolveLocale({ saved: null, browser: ['pt'] }), 'pt-BR');
  assert.equal(L.resolveLocale({ saved: null, browser: ['en-GB', 'pt-BR'] }), 'en-US', 'vale o primeiro idioma do navegador');
  assert.equal(L.resolveLocale({ saved: null, browser: ['de-DE'] }), 'en-US');
  assert.equal(L.resolveLocale({ saved: null, browser: [] }), 'pt-BR');
});

check('o inglês tem todas as chaves do português, sem texto vazio', () => {
  const flat = (o: Record<string, unknown>, prefix = ''): Record<string, unknown> =>
    Object.entries(o).reduce<Record<string, unknown>>((acc, [k, v]) => {
      if (v && typeof v === 'object' && !Array.isArray(v)) Object.assign(acc, flat(v as Record<string, unknown>, `${prefix}${k}.`));
      else acc[`${prefix}${k}`] = v;
      return acc;
    }, {});
  const pt = flat(json('pt-BR'));
  const en = flat(json('en-US'));
  const missing = Object.keys(pt).filter((k) => typeof en[k] !== 'string' || (en[k] as string).trim() === '');
  assert.deepEqual(missing, [], 'chaves sem inglês');
});

check('o provedor de idioma não fixa mais o português: usa a escolha salva e o navegador, e grava a escolha', () => {
  const src = read('context/I18nContext.tsx');
  assert.doesNotMatch(src, /export const APP_LOCALE: Locale = 'pt-BR'/);
  assert.match(src, /currentLocale\(\)|resolveLocale\(/);
  assert.match(src, /LOCALE_STORAGE_KEY/);
  assert.match(src, /documentElement\.lang/, 'o <html lang> acompanha o idioma');
});

check('o seletor de idioma aparece na apresentação, na faixa do demo e em Ajustes', () => {
  for (const rel of ['pages/Apresentacao.tsx', 'demo/DemoNotice.tsx', 'pages/Settings.tsx']) {
    assert.match(read(rel), /<LanguageSwitcher\b/, rel);
  }
});

check('apresentação e faixa do demo vêm das traduções (nada de texto fixo em português)', () => {
  const pres = read('pages/Apresentacao.tsx');
  for (const fixed of ['Ver demonstração', 'O mês de uma vez', 'Como é feito']) assert.ok(!pres.includes(fixed), `texto fixo: ${fixed}`);
  assert.match(pres, /useI18n\(\)/);
  const notice = read('demo/DemoNotice.tsx');
  assert.ok(!notice.includes('Sair da demonstração'), 'texto fixo na faixa do demo');
  assert.match(notice, /useI18n\(\)/);
  for (const key of ['presentationHeadline', 'presentationSeeDemo', 'demoNoticeText', 'demoNoticeLeave']) {
    assert.ok(json('pt-BR')[key] && json('en-US')[key], `chave ${key} faltando`);
  }
});

check('o demo responde no idioma pedido: transações e recusa de gravação', () => {
  const get = (locale: string) => A.handleDemoRequest({ method: 'get', url: '/transactions', params: { limit: 500 } }, NOW, locale).body.data;
  const en = get('en-US').map((t: { description: string }) => t.description);
  const pt = get('pt-BR').map((t: { description: string }) => t.description);
  assert.ok(en.includes('Salary') && !en.includes('Salário'), 'demo em inglês sem "Salary"');
  assert.ok(pt.includes('Salário'), 'demo em português perdeu "Salário"');
  const refusedEn = A.handleDemoRequest({ method: 'post', url: '/transactions', data: '{}' }, NOW, 'en-US');
  assert.match(refusedEn.body.error.message, /demo/i);
  assert.doesNotMatch(refusedEn.body.error.message, /demonstração/);
  const people = A.handleDemoRequest({ method: 'get', url: '/people/balances' }, NOW, 'en-US').body.data;
  assert.ok(people.every((b: { person: { name: string } }) => /sample/.test(b.person.name)), 'nomes do demo sem "sample" em inglês');
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const M: any = await import(pathToFileURL(frontSrc('demo/demoMode.ts')).href);

check('o demo leva junto o idioma escolhido na apresentação (só essa chave sai do armazenamento real)', () => {
  const store = (seed: Record<string, string>) => {
    const map = new Map(Object.entries(seed));
    return { get length() { return map.size; }, key: (i: number) => [...map.keys()][i] ?? null, getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => { map.set(k, v); }, removeItem: (k: string) => { map.delete(k); }, clear: () => map.clear() } as Storage;
  };
  const win = {
    localStorage: store({ [L.LOCALE_STORAGE_KEY]: 'en-US', prumo_token: 'REAL' }), sessionStorage: store({}),
    fetch: async () => new Response('{}'), location: { pathname: '/demo', search: '' },
    history: { replaceState: () => {} },
  };
  M.installDemo(win, { apiBaseUrl: 'https://api.example.test', now: NOW });
  assert.equal(win.localStorage.getItem(L.LOCALE_STORAGE_KEY), 'en-US');
  assert.notEqual(win.localStorage.getItem('prumo_token'), 'REAL');
});

check('trocar o idioma recarrega os dados já buscados (o demo e a API respondem no idioma novo)', () => {
  const src = read('context/I18nContext.tsx');
  assert.match(src, /invalidateQueries\(/, 'a troca de idioma não recarrega os dados');
});

// Checagem geral (09/12/2026): na tela Gastos as linhas de teto ficavam em português depois de trocar para inglês,
// porque um useMemo não dependia do idioma. Há ~200 useMemo nas telas; em vez de caçar um a um, o provedor remonta o
// app quando o idioma muda, e todo texto guardado é refeito. O cache dos dados fica (está acima do provedor).
check('trocar o idioma remonta as telas: nenhum texto fica guardado no idioma anterior', () => {
  const src = read('context/I18nContext.tsx');
  assert.match(src, /<Fragment key=\{locale\}>\s*\{children\}\s*<\/Fragment>/, 'o provedor não remonta os filhos ao trocar o idioma');
});
