import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P43 L3: ETF, BDR and crypto in the figures of the portfolio. The view by sector holds only stocks, funds and fixed
// income (and says so), the sheet of returns says what has no index of its own, the lists by class show the three, and
// the colors of the eight classes stay apart under color blindness (the dataviz validator, in a small copy). Invented values only.
console.log('\n[carteira] P43 L3: ETF, BDR e Cripto nos números');

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const P: any = await import(pathToFileURL(frontSrc('utils/portfolio.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const L: any = await import(pathToFileURL(frontSrc('utils/locale.ts')).href);

const money = (cents: number): string => `R$ ${(cents / 100).toFixed(2).replace('.', ',')}`;
const inEnglish = (fn: () => void) => {
  L.setActiveLocale('en-US');
  try {
    fn();
  } finally {
    L.setActiveLocale('pt-BR');
  }
};

const figures = () => ({
  valueCents: 0, costCents: 0, contributedCents: 0, withdrawnCents: 0, incomeCents: 0, income12mCents: 0, profitCents: 0,
  capitalGainCents: 0, unrealizedCents: 0, realizedCents: 0, variationPct: null, returnPct: null,
});
const position = (id: string, assetClass: string, ticker: string, kind = 'STOCK_EXCHANGE') => ({
  id, accountId: 'acc-1', accountName: 'Corretora Exemplo', kind, assetClass, ticker, name: `${ticker} Exemplo`,
  indexer: null, rate: null, maturityDate: null, quantity: 10, avgPrice: 100, lastQuote: { price: 120, date: '2026-12-09' }, valueMark: 'MARKET',
  valueDate: '2026-12-09', estimated: false, noQuote: false, sharePct: 10, shareInClassPct: 100, ...figures(), valueCents: 120000,
});
const klass = (assetClass: string, positions: unknown[]) => ({
  assetClass, plannedPct: null, status: null, missingCents: 0, aboveCents: 0, positionsCount: positions.length, sharePct: 10, positions,
  ...figures(), valueCents: 120000 * positions.length, variationPct: 20, returnPct: 22,
});
const portfolio = (over: Record<string, unknown> = {}) => ({
  asOf: '2026-12-10', since: '2026-01-10', hasPlan: false,
  summary: { ...figures(), positionsCount: 3, cashCents: 0, hasEstimates: false, hasNoQuote: false },
  groups: [
    { group: 'VARIABLE_INCOME', valueCents: 0, sharePct: 0, plannedPct: null, classes: [
      klass('ETF', [position('p-etf', 'ETF', 'TEST39')]),
      klass('BDR', [position('p-bdr', 'BDR', 'TEST34')]),
      klass('CRYPTO', [position('p-btc', 'CRYPTO', 'BTC', 'CRYPTO')]),
    ] },
  ],
  owners: [{ userId: 'u-ana', name: 'Ana', accountsCount: 1 }], ownerUserId: 'u-ana',
  bySector: [
    { sector: 'Renda fixa', fixedIncome: true, valueCents: 800000, positionsCount: 2, sharePct: 80 },
    { sector: 'Bancos', fixedIncome: false, valueCents: 200000, positionsCount: 1, sharePct: 20 },
  ],
  ...over,
});

check('por setor: a nota diz que ETF, BDR e cripto ficam de fora, em português e em inglês', () => {
  const pt = P.sectorWhere(portfolio(), money).notes.join(' | ');
  assert.match(pt, /ETF, BDR e cripto/, pt);
  assert.match(pt, /ações, FIIs/, pt);
  inEnglish(() => {
    const en = P.sectorWhere(portfolio(), money).notes.join(' | ');
    assert.match(en, /ETFs, BDRs and crypto/, en);
    assert.match(en, /stocks, REITs \(FIIs\)/, en);
  });
});

check('por setor: com só ETF, BDR e cripto não há setor nenhum, e a tela mantém só "por tipo"', () => {
  assert.equal(P.sectorWhere(portfolio({ bySector: [] }), money), null);
});

check('rentabilidade: a nota diz que ETF, BDR e cripto não têm comparação própria e entram só no total', () => {
  const b = {
    asOf: '2026-12-07', since: '2024-07-10', days: 880, ifixAvailable: false, byClass: [],
    total: { last12m: null, last12mAvailableFrom: null, sinceStart: null, annualizedPct: null },
  };
  const pt = P.returnsSheet(b).notes.join(' | ');
  assert.match(pt, /ETF, BDR e cripto/, pt);
  inEnglish(() => {
    const en = P.returnsSheet(b).notes.join(' | ');
    assert.match(en, /ETFs, BDRs and crypto/, en);
  });
});

check('os textos novos existem nos dois idiomas', () => {
  const en = JSON.parse(readFileSync(frontSrc('i18n/en-US.json'), 'utf8'));
  const pt = JSON.parse(readFileSync(frontSrc('i18n/pt-BR.json'), 'utf8'));
  for (const key of ['invSectorNote', 'invCompareNewClassesNote']) {
    assert.equal(typeof en[key], 'string', `en-US: ${key}`);
    assert.equal(typeof pt[key], 'string', `pt-BR: ${key}`);
  }
});

check('Ativos e Rentabilidade da carteira trazem as três classes com a variação e o retorno de cada uma', () => {
  const p = portfolio();
  const block = P.assetsBlock(p, 'all', money);
  assert.deepEqual(block.map((c: { assetClass: string }) => c.assetClass), ['ETF', 'BDR', 'CRYPTO']);
  assert.ok(block.every((c: { figures: string }) => /20,0%/.test(c.figures) && /22,0%/.test(c.figures)), JSON.stringify(block.map((c: { figures: string }) => c.figures)));
  // A coin is counted in its own code, not in quotas.
  assert.match(block[2].positions[0].sub, /BTC/);
  assert.deepEqual(P.assetsBlock(p, 'CRYPTO', money).map((c: { assetClass: string }) => c.assetClass), ['CRYPTO']);
  const table = P.assetsTable(p, 'all', money);
  assert.deepEqual(table.groups.map((g: { assetClass: string }) => g.assetClass), ['ETF', 'BDR', 'CRYPTO']);
});

// ----- the colors of the eight classes -----
// A small copy of the checks of the dataviz validator (OKLab distance, Machado 2009 protan and deutan), enough to hold
// the colors apart: neighbours in the donut (the order of the screen) must differ for full color vision (>= 15) and, under
// protan and deutan, by at least 6 (the validator's floor; 8 is its target and 6-8 asks for labels, which the legend has).
const srgbToLinear = (v: number): number => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const rgb = (hex: string): [number, number, number] => [1, 3, 5].map((i) => srgbToLinear(parseInt(hex.slice(i, i + 2), 16) / 255)) as [number, number, number];
const MACHADO = {
  protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deutan: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
};
const oklab = ([r, g, b]: [number, number, number]): [number, number, number] => {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
};
const simulate = (c: [number, number, number], k: keyof typeof MACHADO): [number, number, number] => {
  const M = MACHADO[k];
  return M.map((row) => Math.min(1, Math.max(0, row[0]! * c[0] + row[1]! * c[1] + row[2]! * c[2])) ) as [number, number, number];
};
const deltaE = (a: [number, number, number], b: [number, number, number]): number => {
  const x = oklab(a);
  const y = oklab(b);
  return 100 * Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
};

const donut = readFileSync(frontSrc('components/investments/PortfolioDonut.tsx'), 'utf8');
const hexesOf = (mode: 'light' | 'dark'): Record<string, string> => {
  const block = donut.slice(donut.indexOf('export const CLASS_FILL'), donut.indexOf('const CLASS_STROKE'));
  const out: Record<string, string> = {};
  for (const line of block.split('\n')) {
    const m = /^\s*([A-Z_]+): 'bg-\[(#[0-9a-f]{6})\] dark:bg-\[(#[0-9a-f]{6})\]'/.exec(line);
    if (m) out[m[1]!] = mode === 'light' ? m[2]! : m[3]!;
  }
  return out;
};
const ORDER = ['TREASURY', 'FIXED_INCOME', 'REAL_ESTATE_FUND', 'STOCK', 'ETF', 'BDR', 'CRYPTO'];

for (const mode of ['light', 'dark'] as const) {
  check(`cores das classes (${mode}): vizinhos na rosca se distinguem, também para daltônicos`, () => {
    const hex = hexesOf(mode);
    assert.deepEqual(Object.keys(hex).sort(), [...ORDER].sort());
    for (let i = 1; i < ORDER.length; i++) {
      const a = hex[ORDER[i - 1]!]!;
      const b = hex[ORDER[i]!]!;
      const normal = deltaE(rgb(a), rgb(b));
      const cvd = Math.min(deltaE(simulate(rgb(a), 'protan'), simulate(rgb(b), 'protan')), deltaE(simulate(rgb(a), 'deutan'), simulate(rgb(b), 'deutan')));
      assert.ok(normal >= 15, `${ORDER[i - 1]} ${a} / ${ORDER[i]} ${b}: visão normal ${normal.toFixed(1)}`);
      assert.ok(cvd >= 6, `${ORDER[i - 1]} ${a} / ${ORDER[i]} ${b}: protan/deutan ${cvd.toFixed(1)}`);
    }
  });
}

check('a folha de proventos usa as mesmas cores (claro) da rosca', () => {
  const sheet = readFileSync(frontSrc('components/investments/PortfolioIncomeSheet.tsx'), 'utf8');
  const light = hexesOf('light');
  for (const c of ORDER) assert.match(sheet, new RegExp(`${c}: '${light[c]}'`), c);
});
