import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// Tela Gastos ao trocar de idioma. Em 09/12/2026, no demo em inglês, as linhas de cada teto continuavam em português
// ("Hoje R$ 232,40 de R$ 300,00", "Valor fixo de R$ 300,00", "Restaurante"), com o resto da tela já em inglês. Os
// textos passam pela tradução, mas a tela guarda as linhas num useMemo que não dependia do idioma: trocado o idioma,
// as linhas calculadas em português ficavam na tela. Todo useMemo da tela que monta texto precisa depender do idioma.

console.log('\n[gastos] linhas dos tetos acompanham a troca de idioma');

const page = readFileSync(frontSrc('pages/Spending.tsx'), 'utf8');

/** The dependency list of the useMemo assigned to `name` ("const name = useMemo(() => ..., [deps])"). */
function memoDeps(name: string): string[] {
  const start = page.indexOf(`const ${name} = useMemo(`);
  assert.ok(start >= 0, `useMemo de ${name} não encontrado em Spending.tsx`);
  let depth = 0;
  let end = -1;
  for (let i = page.indexOf('(', start); i < page.length; i += 1) {
    if (page[i] === '(') depth += 1;
    if (page[i] === ')') depth -= 1;
    if (depth === 0) { end = i; break; }
  }
  const call = page.slice(start, end);
  const deps = call.slice(call.lastIndexOf('[') + 1, call.lastIndexOf(']'));
  return deps.split(',').map((d) => d.trim()).filter(Boolean);
}

check('o idioma vem do useI18n na tela', () => {
  assert.match(page, /const \{[^}]*\blocale\b[^}]*\} = useI18n\(\)/, 'Spending.tsx não lê o idioma (locale) do useI18n');
});

// A situação de uma categoria que o Início acompanha ("Vai passar R$ 500,49 com as previsões") é o texto do Início,
// que fica em português se ninguém passar a função de texto do idioma em vigor.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const S: any = await import(pathToFileURL(frontSrc('utils/spendingScreen.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const H: any = await import(pathToFileURL(frontSrc('utils/homeTexts.ts')).href);
const EN = JSON.parse(readFileSync(frontSrc('i18n/en-US.json'), 'utf8'));

check('a situação vinda do Início sai no idioma da função de texto que a tela passa', () => {
  const rows = [{ budgetId: 'b1', categoryName: 'RESTAURANT', type: 'EXPENSE', monthlyLimit: 300, spending: 232.4, remaining: 67.6 }];
  const home = { elapsedPercent: 30, watch: { items: [], categories: [{ categoryName: 'RESTAURANT', state: 'forecast', paidCents: 23240, forecastCents: 80049, limitCents: 30000, pacePercent: 258 }] } };
  const money = (cents: number) => `$${(cents / 100).toFixed(2)}`;
  const [row] = S.categoryRows(rows, home, (n: string) => n, money, null, H.homeTx(EN));
  assert.equal(row.situation, 'Will go over by $500.49 with forecasts');
});

check('a tela passa a função de texto do Início no idioma em vigor', () => {
  assert.match(page, /categoryRows\([^)]*homeTx\(t\)\)/, 'Spending.tsx chama categoryRows sem homeTx(t)');
});

for (const name of ['rows', 'noCeiling']) {
  check(`as linhas "${name}" são recalculadas quando o idioma muda`, () => {
    assert.ok(memoDeps(name).includes('locale'), `${name}: dependências ${JSON.stringify(memoDeps(name))} sem locale`);
  });
}
