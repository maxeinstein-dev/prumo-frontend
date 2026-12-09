import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// Inglês, fase 2: moeda, número e data seguem o idioma em vigor. A moeda continua BRL (os dados são do Brasil), só o
// formato muda: R$9,876.54 em inglês, R$ 9.876,54 em português. Ordenar com as regras do português (localeCompare)
// não é formatação e fica como está.

console.log('\n[idioma] moeda, número e data pelo idioma');

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const L: any = await import(pathToFileURL(frontSrc('utils/locale.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const F: any = await import(pathToFileURL(frontSrc('utils/format.ts')).href);
const NBSP = new RegExp(String.fromCharCode(0xa0), 'g');
const clean = (s: string) => s.replace(NBSP, ' ');

check('appLocale segue o idioma ativo que o provedor define', () => {
  L.setActiveLocale('en-US');
  assert.equal(L.appLocale(), 'en-US');
  L.setActiveLocale('pt-BR');
  assert.equal(L.appLocale(), 'pt-BR');
});

check('moeda: BRL no formato do idioma', () => {
  L.setActiveLocale('en-US');
  assert.equal(clean(F.formatCurrency(9876.54)), 'R$9,876.54');
  assert.equal(clean(F.formatCurrency(null)), 'R$0.00');
  L.setActiveLocale('pt-BR');
  assert.equal(clean(F.formatCurrency(9876.54)), 'R$ 9.876,54');
});

check('data: mês/dia em inglês, dia/mês em português', () => {
  const d = new Date(2026, 11, 8);
  L.setActiveLocale('en-US');
  assert.equal(F.formatDate(d), '12/08/2026');
  L.setActiveLocale('pt-BR');
  assert.equal(F.formatDate(d), '08/12/2026');
});

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });

check('guarda: nenhuma formatação para a tela com pt-BR fixo (ordenar com localeCompare pode)', () => {
  const fixed = /Intl\.(NumberFormat|DateTimeFormat)\(\s*'pt-BR'|\.toLocale(Date|Time)?String\(\s*'pt-BR'/;
  const hits: string[] = [];
  for (const file of walk(frontSrc(''))) {
    if (!/\.(ts|tsx)$/.test(file) || /[\\/]utils[\\/]locale\.ts$/.test(file)) continue;
    readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
      if (fixed.test(line)) hits.push(`${file.split(/[\\/]src[\\/]/).pop()}:${i + 1}`);
    });
  }
  assert.deepEqual(hits, [], 'formatação com pt-BR fixo');
});

check('as linhas do cartão no Início e em Cartões usam o idioma em vigor, não pt-BR fixo', () => {
  for (const rel of ['components/home/MobileCreditShare.tsx', 'components/credit-cards/MobileCreditCards.tsx']) {
    assert.doesNotMatch(readFileSync(frontSrc(rel), 'utf8'), /,\s*'pt-BR'\)/, rel);
  }
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const S: any = await import(pathToFileURL(frontSrc('utils/mobileShell.ts')).href);

check('rótulo de mês no idioma: "December 2026" em inglês, "dezembro de 2026" em português', () => {
  L.setActiveLocale('en-US');
  assert.equal(S.monthLabel('2026-12'), 'December 2026');
  L.setActiveLocale('pt-BR');
  assert.equal(S.monthLabel('2026-12'), 'dezembro de 2026');
});

check('o cabeçalho do mês, o leitor de tela do Início e os meses de Cartões usam o rótulo no idioma', () => {
  const read = (rel: string) => readFileSync(frontSrc(rel), 'utf8');
  assert.match(read('components/mobile/MonthSelector.tsx'), /monthLabel\(monthKey\)/);
  assert.match(read('components/home/MobileHome.tsx'), /<p className="sr-only">\{monthLabel\(monthKey\)\}<\/p>/);
  assert.match(read('components/credit-cards/MobileCreditCards.tsx'), /aria-label=\{`\$\{monthLabel\(row\.month\)\}/);
  assert.doesNotMatch(read('components/shared/MonthNavigator.tsx'), /locale = 'pt-BR'/, 'o navegador de meses do computador fixa o português');
});

check('data curta e completa pelo idioma: 10/12 e 10/12/2026 em português, 12/10 e 12/10/2026 em inglês', () => {
  L.setActiveLocale('pt-BR');
  assert.equal(L.dayMonth('2026-12-10'), '10/12');
  assert.equal(L.dayMonthYear('2026-12-10'), '10/12/2026');
  L.setActiveLocale('en-US');
  assert.equal(L.dayMonth('2026-12-10'), '12/10');
  assert.equal(L.dayMonthYear('2026-12-10'), '12/10/2026');
  assert.equal(L.dayMonth('2026-12-10T15:00:00.000Z'), '12/10', 'aceita data com hora (pela parte da data)');
  assert.equal(L.dayMonth('não é data'), '');
  L.setActiveLocale('pt-BR');
});

check('guarda: nenhuma data montada à mão em dia/mês (use dayMonth/dayMonthYear de utils/locale)', () => {
  const handBuilt = /slice\(8,\s?10\)\}\/\$\{[A-Za-z_.]*slice\(5,\s?7\)|format\([^)]*'dd\/MM'\)/;
  const hits: string[] = [];
  for (const file of walk(frontSrc(''))) {
    if (!/\.(ts|tsx)$/.test(file) || /[\\/]utils[\\/]locale\.ts$/.test(file)) continue;
    readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
      if (handBuilt.test(line)) hits.push(`${file.split(/[\\/]src[\\/]/).pop()}:${i + 1}`);
    });
  }
  assert.deepEqual(hits, [], 'data em dia/mês montada à mão');
});
