/**
 * Presentation of the Carteira screen (P29 L5, specs/investimentos-carteira.md section 6). Pure: no React, so
 * tests/t88_portfolio_screen.mts runs it under tsx (PORTFOLIO_SCREEN_MODULE points it at a mutated copy).
 *
 * Every number comes calculated from GET /investments/portfolio and /investments/portfolio/evolution, in whole cents and
 * one-decimal percentages; this file only turns them into text. The planned share is the user's plan, never advice.
 */
import type { CentsFormatter } from './homeMobile';
import { indexerText, investmentsPath, quoteIsStale, type Indexer, type PositionKind } from './investments';
import { appLocale } from './locale';

export type AssetClass = 'TREASURY' | 'FIXED_INCOME' | 'REAL_ESTATE_FUND' | 'STOCK' | 'OTHER';
export type PortfolioGroupId = 'FIXED_INCOME' | 'VARIABLE_INCOME' | 'OTHER';
export type PlanStatus = 'BELOW' | 'ON' | 'ABOVE';
export type Filter = 'all' | AssetClass;

export interface Figures {
  valueCents: number;
  costCents: number;
  contributedCents: number;
  withdrawnCents: number;
  incomeCents: number;
  income12mCents: number;
  profitCents: number;
  capitalGainCents: number;
  unrealizedCents: number;
  realizedCents: number;
  variationPct: number | null;
  returnPct: number | null;
  /** L15: the IR the open fixed income would pay today, and the net next to the gross (older answers lack them). */
  estimatedTaxCents?: number;
  netValueCents?: number;
  netProfitCents?: number;
}

/** L15: the estimated tax of a fixed-income title (null on the stock exchange). */
export interface PositionTax {
  estimatedCents: number;
  ratePct: number | null;
  days: number | null;
  exempt: boolean;
  nextRate: { date: string; ratePct: number } | null;
}

/** L18: how to read the rate of a fixed-income title, at today's CDI and IPCA (an estimate). */
export interface PositionRates {
  /** The % of the CDI a taxed CDB would need; null when it cannot be told. */
  equivalentCdiPct: number | null;
  /** Not a CDI title: the equivalence depends on today's levels. */
  estimated: boolean;
  exempt: boolean;
  remainingDays: number | null;
  /** The IR of a CDB for the days left to the maturity. */
  irRatePct: number | null;
  maturity: { date: string; grossCents: number; taxCents: number; netCents: number } | null;
}

/** L15: a DARF still to pay, of the sales with gain of a month. */
export interface DarfEstimate {
  month: string;
  dueDate: string;
  amountCents: number;
  gainCents: number;
  tickers: string[];
}

export interface PortfolioPosition extends Figures {
  id: string;
  accountId: string;
  accountName: string;
  kind: PositionKind;
  assetClass: AssetClass;
  ticker: string | null;
  name: string;
  indexer: Indexer | null;
  rate: number | null;
  maturityDate: string | null;
  quantity: number | null;
  avgPrice: number | null;
  lastQuote: { price: number; date: string } | null;
  valueMark: string;
  valueDate: string | null;
  estimated: boolean;
  noQuote: boolean;
  sharePct: number;
  shareInClassPct: number;
  tax?: PositionTax | null;
  /** L17: the sector the user chose (older answers may lack it). */
  sector?: string | null;
  /** L18; absent on an older server. */
  rates?: PositionRates | null;
}

export interface PortfolioClass extends Figures {
  assetClass: AssetClass;
  plannedPct: number | null;
  status: PlanStatus | null;
  missingCents: number;
  positionsCount: number;
  sharePct: number;
  positions: PortfolioPosition[];
}

export interface PortfolioData {
  asOf: string;
  since: string | null;
  hasPlan: boolean;
  summary: Figures & { positionsCount: number; cashCents: number; hasEstimates: boolean; hasNoQuote: boolean };
  groups: Array<{ group: PortfolioGroupId; valueCents: number; sharePct: number; plannedPct: number | null; classes: PortfolioClass[] }>;
  owners: Array<{ userId: string; name: string; accountsCount: number }>;
  ownerUserId: string | null;
  /** L6: funds with no income for too long (older answers may lack it). */
  incomeWarnings?: IncomeWarning[];
  /** L15: whether the server has the tax table; without it nothing about tax is shown. */
  hasTaxTable?: boolean;
  darf?: DarfEstimate[];
  /** L17: where the money is by sector; absent on a server before L17. */
  bySector?: SectorShare[];
}

export interface SectorShare {
  /** 'Renda fixa' for fixed income and treasury; null = no sector chosen. */
  sector: string | null;
  fixedIncome: boolean;
  valueCents: number;
  positionsCount: number;
  sharePct: number;
}

export interface EvolutionPoint {
  date: string;
  appliedCents: number;
  gainCents: number;
  valueCents: number;
  empty: boolean;
  noQuote: boolean;
  estimated: boolean;
}

export interface EvolutionData {
  granularity: 'month' | 'day';
  short: boolean;
  points: EvolutionPoint[];
  returns: { last12mPct: number | null; last12mAvailableFrom: string | null; totalPct: number | null; since: string | null };
  assetClass: AssetClass | null;
  period: string;
}

export const CLASS_LABEL: Record<AssetClass, string> = {
  TREASURY: 'Tesouro Direto',
  FIXED_INCOME: 'CDB, LCA e LCI',
  REAL_ESTATE_FUND: 'FIIs',
  STOCK: 'Ações',
  OTHER: 'Outros',
};
/** Short names for the filter chips. */
export const CLASS_CHIP: Record<AssetClass, string> = {
  TREASURY: 'Tesouro',
  FIXED_INCOME: 'CDB/LCA/LCI',
  REAL_ESTATE_FUND: 'FIIs',
  STOCK: 'Ações',
  OTHER: 'Outros',
};
export const GROUP_LABEL: Record<PortfolioGroupId, string> = {
  FIXED_INCOME: 'Renda fixa',
  VARIABLE_INCOME: 'Renda variável',
  OTHER: 'Outros',
};
const CLASS_ORDER: readonly AssetClass[] = ['TREASURY', 'FIXED_INCOME', 'REAL_ESTATE_FUND', 'STOCK', 'OTHER'];

export type Tone = 'up' | 'down' | 'flat';
export const toneOf = (n: number | null | undefined): Tone => (n === null || n === undefined || n === 0 ? 'flat' : n > 0 ? 'up' : 'down');

/** '12,3%', '+12,3%' with a sign, '–' for nothing. */
export function pctText(n: number | null | undefined, opts: { sign?: boolean } = {}): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '–';
  const body = `${Math.abs(n).toFixed(1).replace('.', ',')}%`;
  if (n < 0) return `-${body}`;
  return opts.sign && n > 0 ? `+${body}` : body;
}

/** A whole percentage of the plan ('20%'), or with its decimals when it has them ('33,33%'). */
const planText = (n: number): string => `${Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0$/, '').replace('.', ',')}%`;

const signedMoney = (cents: number, money: CentsFormatter): string => `${cents > 0 ? '+' : ''}${money(cents)}`;

/** 'YYYY-MM-DD' -> 'DD/MM/YYYY'. */
const dayText = (day: string): string => `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}`;

export function statusText(status: PlanStatus | null): string | null {
  if (status === 'BELOW') return 'abaixo do planejado';
  if (status === 'ABOVE') return 'acima do planejado';
  if (status === 'ON') return 'no planejado';
  return null;
}

const allClasses = (p: PortfolioData): PortfolioClass[] => p.groups.flatMap((g) => g.classes);
export const classOf = (p: PortfolioData, c: AssetClass): PortfolioClass | null => allClasses(p).find((x) => x.assetClass === c) ?? null;

/** The chips at the top: everything, then the classes in the order of the screen ("other" only when it is there). */
export function filterOptions(p: PortfolioData): Array<{ value: Filter; label: string }> {
  const present = new Set(allClasses(p).map((c) => c.assetClass));
  return [
    { value: 'all', label: 'Todos' },
    ...CLASS_ORDER.filter((c) => c !== 'OTHER' || present.has('OTHER')).map((c) => ({ value: c as Filter, label: CLASS_CHIP[c] })),
  ];
}

/** The person selector: only when more than one person owns investment accounts. */
export function ownerOptions(p: PortfolioData): Array<{ value: string; label: string }> | null {
  if (p.owners.length <= 1) return null;
  return [...p.owners.map((o) => ({ value: o.userId, label: o.name })), { value: 'all', label: 'Todos' }];
}

/* ---------- quanto tenho ---------- */

export interface HeaderRow {
  id: 'profit' | 'income' | 'return';
  title: string;
  detail: string;
  amount: string;
  tone: Tone;
  /** L13: the sheet the line opens. */
  opens?: 'income' | 'return';
}

function returnRow(evo: EvolutionData | null, bench?: BenchmarksData | null): HeaderRow {
  if (!evo) return { id: 'return', title: 'Rentabilidade em 12 meses', detail: '', amount: '…', tone: 'flat' };
  const r = evo.returns;
  const parts: string[] = [];
  const ofCdi = bench?.total.last12m?.pctOfCdi;
  if (r.last12mPct !== null && ofCdi !== null && ofCdi !== undefined) parts.push(`${ofCdi}% do CDI`);
  if (r.last12mPct === null && r.last12mAvailableFrom) parts.push(`disponível a partir de ${dayText(r.last12mAvailableFrom)}`);
  parts.push(r.totalPct === null ? 'desde o início: depois do primeiro mês' : `${pctText(r.totalPct, { sign: true })} desde o início`);
  return { id: 'return', title: 'Rentabilidade em 12 meses', detail: parts.join(' · '), amount: pctText(r.last12mPct, { sign: true }), tone: toneOf(r.last12mPct), opens: 'return' };
}

export function headerBlock(p: PortfolioData, filter: Filter, evo: EvolutionData | null, money: CentsFormatter, bench?: BenchmarksData | null) {
  const klass = filter === 'all' ? null : classOf(p, filter);
  const f: Figures = filter === 'all' ? p.summary : (klass ?? (p.summary as Figures));
  const count = filter === 'all' ? p.summary.positionsCount : (klass?.positionsCount ?? 0);
  const label = filter === 'all' ? null : CLASS_LABEL[filter];
  let share: string | null = null;
  if (klass) {
    share = `${pctText(klass.sharePct)} da carteira`;
    if (p.hasPlan && klass.plannedPct !== null) share += ` · planejado ${planText(klass.plannedPct)}`;
  }
  const nothing = filter !== 'all' && count === 0 && f.profitCents === 0;
  let empty: string | null = null;
  if (nothing) {
    empty = `Nenhum ativo de ${(label ?? '').toLowerCase()}.`;
    if (p.hasPlan && klass?.plannedPct) empty += ` Planejado: ${planText(klass.plannedPct)} da carteira (${money(Math.round((p.summary.valueCents * klass.plannedPct) / 100))}).`;
  }
  const taxed = p.hasTaxTable === true && (f.estimatedTaxCents ?? 0) > 0;
  const rows: HeaderRow[] = nothing
    ? []
    : [
        {
          id: 'profit',
          title: 'Lucro total',
          detail: `Ganho de capital ${signedMoney(f.capitalGainCents, money)} · Proventos ${money(f.incomeCents)}${taxed ? ` · líquido ${money(f.netProfitCents ?? f.profitCents)}` : ''}`,
          amount: signedMoney(f.profitCents, money),
          tone: toneOf(f.profitCents),
        },
        { id: 'income', title: 'Proventos em 12 meses', detail: `${money(f.incomeCents)} desde o início`, amount: money(f.income12mCents), tone: 'flat', opens: 'income' },
        returnRow(evo, filter === 'all' ? bench : null),
      ];
  const notes: string[] = [];
  if (filter === 'all') {
    notes.push(`Mais ${money(p.summary.cashCents)} em dinheiro na corretora, fora da carteira.`);
    const gross = taxed ? 'Renda fixa em valores brutos; o líquido desconta o IR estimado se resgatasse hoje.' : 'Renda fixa em valores brutos.';
    notes.push(p.summary.hasEstimates ? `${gross.slice(0, -1)}; inclui valores estimados.` : gross);
    if (p.summary.hasNoQuote) notes.push('Há ativo sem cotação: ele vale o que você pagou.');
  }
  return {
    title: label ? `Quanto tenho em ${label}` : 'Quanto tenho',
    value: money(f.valueCents),
    /** L15: the net of the estimated IR, under the gross; null when there is no tax to take off. */
    net: taxed ? `Líquido de IR estimado: ${money(f.netValueCents ?? f.valueCents)}` : null,
    invested: money(f.costCents),
    variation: { text: pctText(f.variationPct, { sign: true }), tone: toneOf(f.variationPct) },
    count,
    share,
    empty,
    rows,
    note: notes.length > 0 ? notes.join(' ') : null,
  };
}

/* ---------- onde está ---------- */

export function whereBlock(p: PortfolioData, filter: Filter, money: CentsFormatter) {
  const plan = p.hasPlan;
  if (filter === 'all') {
    const groups = p.groups.map((g) => ({
      id: g.group,
      label: GROUP_LABEL[g.group],
      share: plan && g.plannedPct !== null ? `${pctText(g.sharePct)} / ${planText(g.plannedPct)}` : pctText(g.sharePct),
      value: money(g.valueCents),
      classes: g.classes.map((c) => {
        const planned = plan ? c.plannedPct : null;
        const missing = planned !== null && c.status === 'BELOW' && c.missingCents > 0 ? ` · faltam ${money(c.missingCents)}` : '';
        return {
          assetClass: c.assetClass,
          label: CLASS_LABEL[c.assetClass],
          share: planned !== null ? `${pctText(c.sharePct)} / ${planText(planned)}` : pctText(c.sharePct),
          barPct: Math.min(100, Math.max(0, c.sharePct)),
          markPct: planned,
          status: planned !== null ? statusText(c.status) : null,
          below: planned !== null && c.status === 'BELOW',
          detail: `${money(c.valueCents)}${missing}`,
        };
      }),
    }));
    const parts = allClasses(p).map((c) => ({ key: c.assetClass, label: CLASS_LABEL[c.assetClass], cents: c.valueCents }));
    const held = allClasses(p).filter((c) => c.positionsCount > 0).length;
    return { mode: 'groups' as const, groups, positions: [], parts, center: `${held} ${held === 1 ? 'tipo' : 'tipos'}`, sub: 'na carteira' };
  }
  const klass = classOf(p, filter);
  const positions = (klass?.positions ?? []).map((x) => ({
    id: x.id,
    label: x.ticker ?? x.name,
    share: pctText(x.shareInClassPct),
    barPct: Math.min(100, Math.max(0, x.shareInClassPct)),
    detail: `${money(x.valueCents)} · ${pctText(x.sharePct)} da carteira`,
    to: investmentsPath(x.accountId, x.id),
  }));
  const parts = (klass?.positions ?? []).map((x) => ({ key: x.id, label: x.ticker ?? x.name, cents: x.valueCents }));
  const n = positions.length;
  return { mode: 'positions' as const, groups: [], positions, parts, center: `${n} ${n === 1 ? 'ativo' : 'ativos'}`, sub: CLASS_CHIP[filter] };
}

/** L17: "Onde está por setor". Null when the server does not send the sectors yet (the screen keeps "por tipo"). */
export function sectorWhere(p: PortfolioData, money: CentsFormatter) {
  if (!p.bySector) return null;
  const rows = p.bySector.map((s, i) => ({
    key: s.fixedIncome ? '#fixed' : s.sector === null ? '#none' : `s${i}`,
    label: s.sector ?? 'Sem setor',
    fixedIncome: s.fixedIncome,
    none: s.sector === null,
    share: pctText(s.sharePct),
    barPct: Math.min(100, Math.max(0, s.sharePct)),
    detail: `${money(s.valueCents)} · ${s.positionsCount} ${s.positionsCount === 1 ? 'ativo' : 'ativos'}`,
  }));
  const parts = rows.map((r, i) => ({ key: r.key, label: r.label, cents: p.bySector![i]!.valueCents }));
  const named = p.bySector.filter((s) => s.sector !== null).length;
  const notes = ['Renda fixa e Tesouro entram como um setor só. O setor de cada ativo é seu: escolha no detalhe do ativo.'];
  const none = p.bySector.find((s) => s.sector === null);
  if (none) notes.push(`${none.positionsCount} ${none.positionsCount === 1 ? 'ativo sem setor' : 'ativos sem setor'}: toque no ativo e escolha o setor.`);
  return { rows, parts, notes, center: `${named} ${named === 1 ? 'setor' : 'setores'}`, sub: 'na carteira' };
}

/* ---------- ativos ---------- */

/** A bolsa asset whose last close is old on the day of the figures (the server's asOf), as on the detail. */
const staleOf = (x: PortfolioPosition, asOf: string): boolean =>
  // The portfolio lists open positions only; its valueMark is a plain string, so "closed" is read from it here.
  x.valueMark !== 'CLOSED' && quoteIsStale({ kind: x.kind, closedAt: null, valueMark: 'MARKET', lastQuote: x.lastQuote }, asOf);

const quantityText = (q: number): string => q.toLocaleString(appLocale(), { maximumFractionDigits: 6 });

/** L15: "IR estimado R$ Y" on a taxed title, "isento de IR" on an exempt one (so the user can check it), null otherwise. */
function taxLine(x: PortfolioPosition, money: CentsFormatter): string | null {
  if (!x.tax) return null;
  if (x.tax.exempt) return 'isento de IR';
  return x.tax.estimatedCents > 0 ? `IR estimado ${money(x.tax.estimatedCents)}` : null;
}

/** L18: "115" or "108,4": a % of the CDI with at most one decimal. */
export const cdiPctText = (pct: number): string => pct.toLocaleString(appLocale(), { maximumFractionDigits: 1 });

/**
 * L18: the equivalence next to the rate on the line of a title: "= CDB 115% do CDI" on an exempt one (LCA, LCI), "≈ 108,4%
 * do CDI" on a prefixed, IPCA+ or Selic title (by today's CDI). Null on a CDI CDB (its rate already says it).
 */
export function rateEquivalence(x: PortfolioPosition): string | null {
  const r = x.rates;
  if (!r || r.equivalentCdiPct === null) return null;
  if (r.exempt) return `= CDB ${cdiPctText(r.equivalentCdiPct)}% do CDI`;
  if (r.estimated) return `≈ ${cdiPctText(r.equivalentCdiPct)}% do CDI`;
  return null;
}

function positionSub(x: PortfolioPosition, money: CentsFormatter): string {
  if (x.kind === 'STOCK_EXCHANGE') {
    const price = x.lastQuote?.price ?? x.avgPrice;
    const qty = x.quantity ?? 0;
    const unit = qty === 1 ? 'cota' : 'cotas';
    return price !== null && price !== undefined ? `${quantityText(qty)} ${unit} · ${money(Math.round(price * 100))}` : `${quantityText(qty)} ${unit}`;
  }
  const parts = [indexerText(x.indexer, x.rate)];
  if (x.maturityDate) parts.push(`vence em ${dayText(x.maturityDate)}`);
  return parts.join(' · ');
}

const figuresLine = (variation: number | null, ret: number | null, long: boolean): string =>
  `${long ? 'Variação' : 'Var.'} ${pctText(variation, { sign: true })} · Rentab. ${pctText(ret, { sign: true })}`;

export function assetsBlock(p: PortfolioData, filter: Filter, money: CentsFormatter) {
  const classes = filter === 'all' ? allClasses(p) : [classOf(p, filter)].filter((c): c is PortfolioClass => c !== null);
  return classes
    .filter((c) => c.positions.length > 0)
    .map((c) => ({
      assetClass: c.assetClass,
      title: CLASS_LABEL[c.assetClass],
      count: c.positionsCount,
      value: money(c.valueCents),
      figures: figuresLine(c.variationPct, c.returnPct, true),
      share: p.hasPlan && c.plannedPct !== null ? `${pctText(c.sharePct)} / ${planText(c.plannedPct)}` : pctText(c.sharePct),
      positions: c.positions.map((x) => ({
        id: x.id,
        title: x.ticker ?? x.name,
        sub: positionSub(x, money),
        figures: figuresLine(x.variationPct, x.returnPct, false),
        variationTone: toneOf(x.variationPct),
        returnTone: toneOf(x.returnPct),
        value: money(x.valueCents),
        tax: taxLine(x, money),
        equivalence: rateEquivalence(x),
        share: `${pctText(x.sharePct)} da carteira`,
        estimated: x.estimated,
        noQuote: x.noQuote,
        staleQuote: staleOf(x, p.asOf),
        to: investmentsPath(x.accountId, x.id),
      })),
    }));
}

/* ---------- L9: a tabela de ativos do computador ---------- */

const ASSET_COLUMNS = ['Ativo', 'Quant.', 'Preço médio', 'Preço atual', 'Variação', 'Rentab.', 'Saldo', '% carteira'] as const;
const PLAN_COLUMNS = ['% planejado', 'Situação'] as const;
const DASH = '–';

const toned = (n: number | null) => ({ text: pctText(n, { sign: true }), tone: toneOf(n) });
const priceText = (price: number | null | undefined, money: CentsFormatter): string =>
  price === null || price === undefined ? DASH : money(Math.round(price * 100));

function tableRow(x: PortfolioPosition, money: CentsFormatter, asOf: string) {
  const market = x.kind === 'STOCK_EXCHANGE';
  // Tesouro: up to two decimals on the screen (spec 5); the stock market keeps its fractions.
  const quantity = x.quantity === null || x.quantity === undefined
    ? DASH
    : x.assetClass === 'TREASURY'
      ? x.quantity.toLocaleString(appLocale(), { maximumFractionDigits: 2 })
      : quantityText(x.quantity);
  return {
    id: x.id,
    title: x.ticker ?? x.name,
    sub: market ? (x.ticker && x.name !== x.ticker ? x.name : '') : positionSub(x, money),
    quantity,
    avgPrice: market ? priceText(x.avgPrice, money) : DASH,
    price: priceText(x.lastQuote?.price, money),
    variation: toned(x.variationPct),
    ret: toned(x.returnPct),
    value: money(x.valueCents),
    tax: taxLine(x, money),
    equivalence: rateEquivalence(x),
    share: pctText(x.sharePct),
    estimated: x.estimated,
    noQuote: x.noQuote,
    staleQuote: staleOf(x, asOf),
    to: investmentsPath(x.accountId, x.id),
  };
}

/**
 * The Ativos block on the computer (spec section 6, "Computador"): a table with the columns of item 7, one header per
 * class (4.9) and, with a plan, the planned share and the situation. A planned class with nothing in it stays, so the
 * "abaixo do planejado" is seen (4.7). No "Nota" column.
 */
export function assetsTable(p: PortfolioData, filter: Filter, money: CentsFormatter) {
  const plan = p.hasPlan;
  const classes = filter === 'all' ? allClasses(p) : [classOf(p, filter)].filter((c): c is PortfolioClass => c !== null);
  return {
    hasPlan: plan,
    columns: plan ? [...ASSET_COLUMNS, ...PLAN_COLUMNS] : [...ASSET_COLUMNS],
    groups: classes
      .filter((c) => c.positions.length > 0 || (plan && (c.plannedPct ?? 0) > 0))
      .map((c) => {
        const planned = plan ? c.plannedPct : null;
        const below = planned !== null && c.status === 'BELOW';
        const status = planned !== null ? statusText(c.status) : null;
        return {
          assetClass: c.assetClass,
          title: CLASS_LABEL[c.assetClass],
          count: c.positionsCount,
          variation: toned(c.variationPct),
          ret: toned(c.returnPct),
          value: money(c.valueCents),
          share: pctText(c.sharePct),
          planned: planned !== null ? planText(planned) : null,
          status,
          // Its own line under the situation, so the column stays narrow.
          missing: below && c.missingCents > 0 ? `faltam ${money(c.missingCents)}` : null,
          below,
          rows: c.positions.map((x) => tableRow(x, money, p.asOf)),
        };
      }),
  };
}

/* ---------- L6: evolução ---------- */

export const DEFAULT_PERIOD = '12m';

export function periodOptions(): Array<{ value: string; label: string }> {
  return [
    { value: 'start', label: 'Início' },
    { value: '30d', label: '30 dias' },
    { value: '12m', label: '12 meses' },
    { value: '24m', label: '2 anos' },
    { value: '60m', label: '5 anos' },
    { value: '120m', label: '10 anos' },
  ];
}

const MONTHS_PT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

/** A bar label: 'dez/26' for a month, '07/12' for a day. */
export function pointLabel(date: string, granularity: 'month' | 'day'): string {
  if (granularity === 'day') return `${date.slice(8, 10)}/${date.slice(5, 7)}`;
  return `${MONTHS_PT[Number(date.slice(5, 7)) - 1]}/${date.slice(2, 4)}`;
}

function niceStep(raw: number): number {
  const p = 10 ** Math.floor(Math.log10(raw));
  const n = raw / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}

/** The vertical axis of the bars, in cents: round steps holding the highest bar and the lowest negative gain. */
export function evolutionScale(points: readonly EvolutionPoint[]) {
  const hi = Math.max(0, ...points.map((p) => p.appliedCents + Math.max(0, p.gainCents)));
  const lo = Math.min(0, ...points.map((p) => p.gainCents));
  const step = niceStep(Math.max(hi - lo, 100) / 4);
  const top = Math.max(step, Math.ceil(hi / step) * step);
  const bottom = Math.floor(lo / step) * step;
  const ticks: number[] = [];
  for (let v = bottom; v <= top + 1e-6; v += step) ticks.push(v);
  return { top, bottom, step, ticks };
}

/** The point chosen under the bars, in words. */
export function readout(p: EvolutionPoint, granularity: 'month' | 'day', money: CentsFormatter) {
  return {
    label: pointLabel(p.date, granularity),
    applied: money(p.appliedCents),
    gain: `${p.gainCents > 0 ? '+' : ''}${money(p.gainCents)}`,
    gainTone: toneOf(p.gainCents),
    total: money(p.valueCents),
    empty: p.empty,
  };
}

/** Since when the bars go; a period longer than the history says it shows what exists. */
export function evolutionNote(evo: EvolutionData): string | null {
  const since = evo.returns.since;
  if (evo.points.length === 0 || !since) return null;
  if (evo.short) return `A carteira começa em ${dayText(since)}: é o que há para mostrar.`;
  return `desde ${dayText(since)}`;
}

/* ---------- L6: proventos que faltam ---------- */

export interface IncomeWarning {
  positionId: string;
  ticker: string | null;
  name: string;
  lastIncomeDate: string | null;
  since: string;
  days: number;
}

/** The line over the screen when funds have paid nothing for too long (spec 4.10); null when all paid. */
export function incomeNotice(p: PortfolioData & { incomeWarnings?: IncomeWarning[] }): string | null {
  const list = p.incomeWarnings ?? [];
  if (list.length === 0) return null;
  if (list.length === 1) return `${list[0]!.ticker ?? list[0]!.name} sem provento lançado desde ${dayText(list[0]!.since)}. Confira na corretora.`;
  const oldest = list.map((w) => w.since).sort()[0]!;
  return `${list.length} fundos sem provento lançado desde ${dayText(oldest)}. Confira na corretora.`;
}

/* ---------- L6: alocação planejada ---------- */

export type PlanClass = 'TREASURY' | 'FIXED_INCOME' | 'REAL_ESTATE_FUND' | 'STOCK';
export type PlanForm = Record<PlanClass, string>;
const PLAN_CLASSES: readonly PlanClass[] = ['TREASURY', 'FIXED_INCOME', 'REAL_ESTATE_FUND', 'STOCK'];

export function planGroups(): Array<{ label: string; classes: PlanClass[] }> {
  return [
    { label: GROUP_LABEL.FIXED_INCOME, classes: ['TREASURY', 'FIXED_INCOME'] },
    { label: GROUP_LABEL.VARIABLE_INCOME, classes: ['REAL_ESTATE_FUND', 'STOCK'] },
  ];
}

const percentText = (n: number): string => (Number.isInteger(n) ? String(n) : String(n).replace('.', ','));

export function planForm(targets: ReadonlyArray<{ assetClass: string; percent: number }>): PlanForm {
  const form = { TREASURY: '', FIXED_INCOME: '', REAL_ESTATE_FUND: '', STOCK: '' } as PlanForm;
  for (const t of targets) if ((PLAN_CLASSES as readonly string[]).includes(t.assetClass)) form[t.assetClass as PlanClass] = percentText(t.percent);
  return form;
}

/** A typed share: '' is zero; null when it is not a number from 0 to 100 with at most two decimals. */
function parseShare(text: string): number | null {
  const t = text.trim().replace(',', '.');
  if (t === '') return 0;
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  const n = Number(t);
  return n >= 0 && n <= 100 ? n : null;
}

/** The running sum of what is typed, ignoring what is not a number. */
export function planTotal(form: PlanForm): string {
  const hundredths = PLAN_CLASSES.reduce((s, c) => s + Math.round((parseShare(form[c]) ?? 0) * 100), 0);
  return `${percentText(hundredths / 100)}%`;
}

/** The body of PUT /investments/allocation, or what is wrong. All empty clears the plan. */
export function planBody(form: PlanForm): { ok: true; body: { targets: Array<{ assetClass: PlanClass; percent: number }> } } | { ok: false; error: string } {
  if (PLAN_CLASSES.every((c) => form[c].trim() === '')) return { ok: true, body: { targets: [] } };
  const targets: Array<{ assetClass: PlanClass; percent: number }> = [];
  for (const c of PLAN_CLASSES) {
    const n = parseShare(form[c]);
    if (n === null) return { ok: false, error: `${CLASS_LABEL[c]}: use um número de 0 a 100.` };
    targets.push({ assetClass: c, percent: n });
  }
  const hundredths = targets.reduce((s, t) => s + Math.round(t.percent * 100), 0);
  if (hundredths !== 10000) return { ok: false, error: `A soma é ${percentText(hundredths / 100)}%; precisa dar 100%.` };
  return { ok: true, body: { targets } };
}

/* ---------- L13: proventos mês a mês e mapa ---------- */

export interface IncomeMonth {
  /** YYYY-MM */
  month: string;
  totalCents: number;
  payers: Array<{ positionId: string; label: string; amountCents: number }>;
}

/** GET /investments/portfolio/income: every number comes calculated, in cents. */
export interface IncomeData {
  period: string;
  short: boolean;
  since: string | null;
  assetClass: AssetClass | null;
  months: IncomeMonth[];
  last12m: { totalCents: number; averageCents: number; best: { month: string; totalCents: number } | null };
  map: { months: string[]; rows: Array<{ positionId: string; label: string; assetClass: AssetClass; totalCents: number; cells: Array<number | null> }> };
}

const monthShort = (month: string): string => MONTHS_PT[Number(month.slice(5, 7)) - 1]!;
const monthLong = (month: string): string => pointLabel(`${month}-01`, 'month');

/** The periods of the Evolution that have months: 30 days has none. */
export function incomePeriodOptions(): Array<{ value: string; label: string }> {
  return periodOptions().filter((o) => o.value !== '30d');
}

/** The bars, each against the largest month of the period; the month chosen, the last one by default. */
export function incomeBars(d: IncomeData, sel: number | null) {
  const top = Math.max(0, ...d.months.map((m) => m.totalCents));
  const chosen = sel !== null && sel >= 0 && sel < d.months.length ? sel : d.months.length - 1;
  return {
    chosen,
    bars: d.months.map((m, i) => ({
      month: m.month,
      label: monthShort(m.month),
      title: monthLong(m.month),
      heightPct: top > 0 ? Math.round((m.totalCents / top) * 100) : 0,
      selected: i === chosen,
    })),
  };
}

/** What a touched bar shows: the month, its total and who paid. */
export function incomeReadout(d: IncomeData, index: number, money: CentsFormatter) {
  const m = d.months[index];
  if (!m) return null;
  return {
    title: monthLong(m.month),
    total: money(m.totalCents),
    payers: m.payers.map((p) => ({ label: p.label, amount: money(p.amountCents) })),
    empty: m.payers.length === 0 ? `Nenhum provento em ${monthLong(m.month)}.` : null,
  };
}

export function incomeFooter(d: IncomeData, money: CentsFormatter): string {
  const best = d.last12m.best;
  if (d.last12m.totalCents === 0 || !best) return 'Nenhum provento nos últimos 12 meses.';
  return `Média dos últimos 12 meses: ${money(d.last12m.averageCents)} · maior mês: ${monthLong(best.month)}`;
}

/** A period longer than the history says from when the bars go. */
export function incomeNote(d: IncomeData): string | null {
  if (!d.short || d.months.length === 0) return null;
  return `Os proventos começam em ${monthLong(d.months[0]!.month)}: é o que há para mostrar.`;
}

const cellText = (cents: number): string => (cents / 100).toLocaleString(appLocale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** The map: one asset per row, the last 12 months in the columns, the value in R$ in each cell (empty: did not pay). */
export function incomeMap(d: IncomeData, money: CentsFormatter) {
  const top = Math.max(0, ...d.map.rows.flatMap((r) => r.cells.map((c) => c ?? 0)));
  return {
    columns: d.map.months.map(monthShort),
    rows: d.map.rows.map((r) => ({
      id: r.positionId,
      label: r.label,
      assetClass: r.assetClass,
      cells: r.cells.map((c, i) => ({
        text: c === null ? '' : cellText(c),
        pct: c === null || top === 0 ? 0 : Math.round((c / top) * 100),
        title: c === null ? `${r.label} não pagou em ${monthLong(d.map.months[i]!)}` : `${r.label} pagou ${money(c)} em ${monthLong(d.map.months[i]!)}`,
      })),
    })),
    empty: d.map.rows.length === 0 ? 'Nenhum ativo pagou provento nos últimos 12 meses.' : null,
  };
}

/* ---------- rentabilidade contra os índices (L14) ---------- */

export interface BenchmarkWindow {
  from: string;
  to: string;
  pct: number;
  benchmark: 'CDI' | 'IBOV';
  benchmarkPct: number | null;
  pctOfCdi: number | null;
  diffPoints: number | null;
}

/** GET /investments/portfolio/benchmarks. */
export interface BenchmarksData {
  asOf: string;
  since: string | null;
  days: number;
  total: { last12m: BenchmarkWindow | null; last12mAvailableFrom: string | null; sinceStart: BenchmarkWindow | null; annualizedPct: number | null };
  byClass: Array<{ assetClass: AssetClass; benchmark: 'CDI' | 'IBOV'; last12m: BenchmarkWindow | null; last12mAvailableFrom: string | null; sinceStart: BenchmarkWindow | null }>;
  ifixAvailable: boolean;
}

export interface CompareRow {
  id: string;
  title: string;
  amount: string;
  tone: Tone;
  /** 'CDI no período: +9,4%' */
  index: string;
  /** '104% do CDI', '-2,7 pontos' or '–'. */
  relation: string;
  /** Lengths in % of the track, on one scale for the whole sheet. */
  bars: { mine: number; index: number };
}

const pointsText = (n: number): string => `${n > 0 ? '+' : n < 0 ? '-' : ''}${Math.abs(n).toFixed(1).replace('.', ',')} pontos`;

/** The scale of the bars: 20% fills the track, more widens it; a zero still shows a sliver. */
function barScale(windows: readonly BenchmarkWindow[]) {
  const top = Math.max(20, ...windows.flatMap((w) => [Math.abs(w.pct), Math.abs(w.benchmarkPct ?? 0)]));
  return (n: number | null) => (n === null ? 0 : Math.max(4, Math.min(100, (Math.abs(n) / top) * 100)));
}

function compareRow(id: string, title: string, w: BenchmarkWindow, bar: (n: number | null) => number): CompareRow {
  const index = `${w.benchmark} no período: ${w.benchmarkPct === null ? 'sem histórico' : pctText(w.benchmarkPct, { sign: true })}`;
  let relation = '–';
  if (w.benchmark === 'CDI' && w.pctOfCdi !== null) relation = `${w.pctOfCdi}% do CDI`;
  else if (w.benchmark === 'IBOV' && w.diffPoints !== null) relation = pointsText(w.diffPoints);
  return { id, title, amount: pctText(w.pct, { sign: true }), tone: toneOf(w.pct), index, relation, bars: { mine: bar(w.pct), index: bar(w.benchmarkPct) } };
}

/** 'jul/2024' */
const monthYear = (day: string): string => `${MONTHS_PT[Number(day.slice(5, 7)) - 1]}/${day.slice(0, 4)}`;

/**
 * The "Rentabilidade" sheet (L14): the portfolio against the CDI for 12 months and since the start; by type for 12
 * months (since the start while a type is younger than a year), fixed income and FIIs against the CDI and stocks against
 * the IBOV; and the annualized return. Every number comes from the server.
 */
export function returnsSheet(b: BenchmarksData) {
  const byClassWindows = b.byClass.map((c) => ({ c, w: c.last12m ?? c.sinceStart, young: c.last12m === null }));
  const all = [b.total.last12m, b.total.sinceStart, ...byClassWindows.map((x) => x.w)].filter((w): w is BenchmarkWindow => w !== null);
  const bar = barScale(all);
  const total: CompareRow[] = [];
  if (b.total.last12m) total.push(compareRow('12m', 'Carteira · 12 meses', b.total.last12m, bar));
  if (b.total.sinceStart) total.push(compareRow('start', 'Carteira · desde o início', b.total.sinceStart, bar));
  const byClass = byClassWindows
    .filter((x) => x.w !== null)
    .map((x) => compareRow(x.c.assetClass, x.young ? `${CLASS_LABEL[x.c.assetClass]} · desde o início` : CLASS_LABEL[x.c.assetClass], x.w!, bar));
  const notes: string[] = ['Mesma conta da rentabilidade (ponderada pelo tempo). Barra azul: a carteira; cinza: o índice.'];
  if (!b.ifixAvailable && b.byClass.some((c) => c.assetClass === 'REAL_ESTATE_FUND')) {
    notes.push('FIIs comparados com o CDI: não há fonte gratuita e confiável do IFIX.');
  }
  const annual = {
    title: b.since ? `Desde o início (${monthYear(b.since)})` : 'Desde o início',
    amount: b.total.annualizedPct === null ? '–' : `${pctText(b.total.annualizedPct, { sign: true })} a.a.`,
    tone: toneOf(b.total.annualizedPct),
    detail: b.total.annualizedPct === null ? 'aparece só com mais de um ano de história' : `${b.days} dias de história`,
  };
  return { total, byClass, annual, notes };
}

/* ---------- L15: IR estimado e DARF ---------- */

const rateText = (pct: number): string => `${pct.toLocaleString(appLocale(), { maximumFractionDigits: 2 })}%`;

/**
 * The tax lines of a title in its detail (mock "L15/16/17 Detalhe"): gross yield, IR with its rate and days, net and,
 * with a single application, when the rate drops. Null on the stock exchange (taxed only on the sale).
 */
export function positionTaxRows(x: PortfolioPosition, money: CentsFormatter): Array<{ label: string; value: string; tone: Tone }> | null {
  const t = x.tax;
  if (!t) return null;
  if (t.exempt) return [{ label: 'IR', value: 'isento', tone: 'flat' }];
  const detail = t.ratePct !== null && t.days !== null ? ` (${rateText(t.ratePct)}, ${t.days} ${t.days === 1 ? 'dia' : 'dias'})` : '';
  const rows: Array<{ label: string; value: string; tone: Tone }> = [
    { label: 'Rendimento bruto', value: money(Math.max(0, x.valueCents - x.costCents)), tone: 'flat' },
    { label: `IR estimado${detail}`, value: money(-t.estimatedCents), tone: t.estimatedCents > 0 ? 'down' : 'flat' },
    { label: 'Líquido estimado', value: money(x.netValueCents ?? x.valueCents - t.estimatedCents), tone: 'flat' },
  ];
  if (t.nextRate) rows.push({ label: `Alíquota a partir de ${dayText(t.nextRate.date)}`, value: rateText(t.nextRate.ratePct), tone: 'flat' });
  return rows;
}

/**
 * L18: the rates of a title in its detail (mock "L18 Taxas"): what it equals as a CDB, the IR of the days left and, with
 * a maturity, what it should be worth then, gross and net, if the CDI and the IPCA stay as today. Null without rates.
 */
export function positionRateRows(x: PortfolioPosition, money: CentsFormatter): { rows: Array<{ label: string; value: string }>; note: string } | null {
  const r = x.rates;
  if (!r) return null;
  const rows: Array<{ label: string; value: string }> = [];
  if (r.equivalentCdiPct !== null && r.exempt) rows.push({ label: 'Equivale a CDB de', value: `${cdiPctText(r.equivalentCdiPct)}% do CDI` });
  else if (r.equivalentCdiPct !== null && r.estimated) rows.push({ label: 'Equivale a', value: `≈ ${cdiPctText(r.equivalentCdiPct)}% do CDI (estimativa)` });
  if (r.irRatePct !== null && r.remainingDays !== null) {
    const days = `${r.remainingDays} ${r.remainingDays === 1 ? 'dia' : 'dias'}`;
    rows.push({ label: r.exempt ? `IR de um CDB no prazo que falta (${days})` : `IR no prazo que falta (${days})`, value: rateText(r.irRatePct) });
  }
  const m = r.maturity;
  if (m) {
    rows.push({ label: `No vencimento (${dayText(m.date)}), bruto`, value: money(m.grossCents) });
    if (r.exempt) rows.push({ label: 'Líquido no vencimento (isenta)', value: money(m.netCents) });
    else {
      rows.push({ label: 'IR estimado no vencimento', value: money(-m.taxCents) });
      rows.push({ label: 'Líquido no vencimento', value: money(m.netCents) });
    }
  }
  if (rows.length === 0) return null;
  const note = r.exempt || r.estimated
    ? 'Se o CDI e o IPCA ficarem como hoje. "Equivale a" é a taxa que um CDB tributado precisaria ter para render o mesmo líquido no mesmo prazo.'
    : 'Se o CDI e o IPCA ficarem como hoje.';
  return { rows, note };
}

const darfMonth = (month: string): string => `${MONTHS_PT[Number(month.slice(5, 7)) - 1]}/${month.slice(2, 4)}`;
const listText = (items: readonly string[]): string => (items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} e ${items.at(-1)}`);

/** What "Gerar pagamento" opens: a planned (unpaid) expense in the new-lançamento form, which the user confirms. */
export interface DarfPayment {
  type: 'EXPENSE';
  amount: number;
  description: string;
  /** 'YYYY-MM-DD': the due date. */
  date: string;
  paid: false;
}

/**
 * The DARF notices of the portfolio (spec 6, decision 7): "DARF estimado de R$ Z até <dia>" and the planned expense
 * "Gerar pagamento" prepares. An estimate, never a payment slip; nothing is created without the tap.
 */
export function darfNotices(p: PortfolioData, money: CentsFormatter): Array<{ key: string; text: string; payment: DarfPayment }> {
  return (p.darf ?? [])
    .filter((d) => d.amountCents > 0)
    .map((d) => ({
      key: d.month,
      text: `DARF estimado de ${money(d.amountCents)} até ${dayText(d.dueDate)} · ${d.tickers.length > 1 ? 'vendas' : 'venda'} de ${listText(d.tickers)} com ganho`,
      payment: {
        type: 'EXPENSE',
        amount: d.amountCents / 100,
        description: `DARF estimado (vendas de ${darfMonth(d.month)}: ${d.tickers.join(', ')})`,
        date: d.dueDate,
        paid: false,
      },
    }));
}

const plain = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** The category of the DARF: the user's own expense category of taxes, when there is one; else "Outras despesas". */
export function darfCategory(categories: ReadonlyArray<{ id: string; name: string; type: string; isSystem?: boolean }> | undefined): string {
  const own = (categories ?? []).find((c) => !c.isSystem && c.type === 'EXPENSE' && /\b(impostos?|tributos?|darf)\b/.test(plain(c.name)));
  return own ? `CUSTOM:${own.id}` : 'OTHER_EXPENSES';
}

/* ---------- L16a: quanto comprar ---------- */

export interface ContributionAsset {
  positionId: string;
  ticker: string | null;
  name: string;
  rating: number | null;
  priceCents: number | null;
  quotas: number | null;
  buyCents: number;
  /** Questions of the type still to answer to close the rating (L16c); absent from an older server. */
  pendingAnswers?: number;
  /** L20: an asset of the user's study list, not held yet; absent from an older server. */
  study?: boolean;
}

export interface ContributionClass {
  assetClass: PlanClass;
  plannedPct: number;
  beforePct: number;
  afterPct: number;
  buyCents: number;
  toChoose: boolean;
  byRating: boolean;
  assets: ContributionAsset[];
  roundingLeftoverCents: number;
}

/** GET /investments/allocation/contribution (carteira L16): the split of the contribution, computed by the server. */
export interface ContributionData {
  hasPlan: boolean;
  budgetCents: number | null;
  amountCents: number;
  unplacedCents: number;
  classes: ContributionClass[];
}

const quotasText = (n: number): string => `${n} ${n === 1 ? 'cota' : 'cotas'}`;

const missingText = (n: number): string => (n === 1 ? 'falta 1 resposta' : `faltam ${n} respostas`);

function assetDetail(a: ContributionAsset): string {
  return a.study ? `em estudo · ${ratingDetail(a)}` : ratingDetail(a);
}

function ratingDetail(a: ContributionAsset): string {
  const pending = (a.pendingAnswers ?? 0) > 0 ? ` · ${missingText(a.pendingAnswers!)}` : '';
  if (a.rating === null) return `sem nota${pending}`;
  if (a.rating === 0) return `nota 0 · não comprar mais${pending}`;
  if (a.quotas === null) return `nota ${a.rating} · sem cotação, em reais${pending}`;
  return `nota ${a.rating} · ${quotasText(a.quotas)}${pending}`;
}

/**
 * The "Quanto comprar" block: one line per type with its share today and after the contribution, the plan and what to
 * buy; inside a type split by the user's ratings, its assets in whole quotas. It follows the user's plan and ratings and
 * never names an asset the user did not choose (held, or in the study list with a rating: L20).
 */
export function contributionView(d: ContributionData, money: CentsFormatter) {
  const rows = d.classes.map((c) => ({
    key: c.assetClass,
    label: CLASS_LABEL[c.assetClass],
    line: `${pctText(c.beforePct)} hoje → ${pctText(c.afterPct)} depois · planejado ${planText(c.plannedPct)}`,
    amount: c.buyCents > 0 ? money(c.buyCents) : '–',
    detail: c.toChoose ? 'ativo a escolher' : null,
    assets: c.assets.map((a) => ({ key: a.positionId, title: a.ticker ?? a.name, detail: assetDetail(a), amount: money(a.buyCents) })),
    leftover: c.roundingLeftoverCents > 0 ? `Sobra do arredondamento: ${money(c.roundingLeftoverCents)} → vai para ${CLASS_LABEL.FIXED_INCOME}.` : null,
  }));
  const incomplete = d.classes.flatMap((c) => c.assets.filter((a) => (a.pendingAnswers ?? 0) > 0).map((a) => a.ticker ?? a.name));
  return {
    rows,
    pending: incomplete.length > 0 ? `Nota ainda incompleta: ${incomplete.join(', ')}. Responda as perguntas que faltam no detalhe do ativo.` : null,
    empty: d.hasPlan ? null : 'Salve a alocação planejada para ver quanto comprar.',
    budget: d.budgetCents === null ? 'Sem orçamento de Investimentos neste mês.' : `Começa pelo orçamento de Investimentos do mês: ${money(d.budgetCents)}`,
    note: 'Segue o seu plano e as suas notas: completa os tipos abaixo do planejado, na proporção do que falta. Nunca vende.',
  };
}

/** What the user types as the contribution, in reais ('1.000,50'), to whole cents; '' is zero; null when it is not money. */
export function amountCents(text: string): number | null {
  const t = text.trim();
  if (t === '') return 0;
  if (!/^(\d{1,3}(\.\d{3})+|\d+)(,\d{1,2})?$/.test(t)) return null;
  const [whole, cents = ''] = t.replace(/\./g, '').split(',');
  // Up to R$ 999.999.999,99: the server takes at most 11 digits of cents.
  if (whole!.replace(/^0+/, '').length > 9) return null;
  return Number(whole) * 100 + Number(cents.padEnd(2, '0'));
}

/** A contribution in cents as the user would type it ('1000', '1000,50'); '' for none. */
export function amountInput(cents: number | null): string {
  if (cents === null) return '';
  const reais = Math.floor(cents / 100);
  const rest = cents % 100;
  return rest === 0 ? String(reais) : `${reais},${String(rest).padStart(2, '0')}`;
}

/* ---------- L16b: nota, perguntas e registrar compras ---------- */

/** GET /investments/positions/:positionId/rating */
export interface PositionRatingData {
  positionId: string;
  assetClass: AssetClass;
  typed: number | null;
  rating: number | null;
  yesCount: number;
  questionsCount: number;
  /** Questions still to answer to close the rating (L16c); absent from an older server. */
  pending?: number;
  /** rule, origin and auto come from L19 (absent from an older server): yes is the answer used. */
  questions: Array<{ id: string; text: string; yes: boolean | null; rule?: QuestionRule | null; origin?: 'AUTO' | 'MANUAL' | null; auto?: AutoAnswer | null }>;
}

/* ---------- L19: respostas automáticas pelos dados públicos (CVM e B3) ---------- */

export type RuleIndicator =
  | 'NET_WORTH'
  | 'AVG_DAILY_LIQUIDITY'
  | 'MONTHS_WITH_INCOME_12M'
  | 'PRICE_TO_BOOK'
  | 'FUND_AGE_YEARS'
  | 'HOLDERS'
  | 'EQUITY_RETURN_12M'
  | 'TOP_PROPERTY_REVENUE'
  | 'ADMIN_FEE_12M'
  | 'DY_MIN_OVER_AVG_12M'
  | 'CONCENTRATION_BY_TYPE'
  | 'DY_12M_ON_PRICE'
  // L21: stocks
  | 'PROFIT_YEARS_5Y'
  | 'ROE_12M'
  | 'NET_DEBT_TO_EBIT_12M'
  | 'DIVIDEND_YEARS_5Y'
  | 'REVENUE_GROWTH_5Y'
  | 'NET_MARGIN_12M'
  | 'NOVO_MERCADO'
  | 'STOCK_LIQUIDITY'
  | 'LISTED_YEARS'
  | 'PE_12M_WITH_PROFIT';
export type RuleOp = '>=' | '<=' | '>' | '<';
export interface QuestionRule {
  indicator: RuleIndicator;
  op: RuleOp;
  limit: number;
}
export interface AutoAnswer {
  yes: boolean | null;
  value: number | null;
  /** 'YYYY-MM' of the informe (or of the B3 file), or the end of the quarter 'YYYY-MM-DD'. */
  ref: string | null;
  missing: 'no_data' | 'not_filled' | 'missing_months' | 'no_quote' | 'split' | 'missing_years' | 'not_applicable' | null;
  /** CONCENTRATION_BY_TYPE (L19b): which measure answered; loss: PE_12M_WITH_PROFIT of a company with a loss (L21). */
  basis?: 'property_revenue' | 'asset_share' | 'loss';
}

/**
 * What a question of FIIs can be linked to: only what the public data answers exactly (specs fase 2, section 8d).
 * Rates, a stable income and the vacancy of a fund of properties are not here: they stay manual.
 */
export const RULE_INDICATORS: ReadonlyArray<{ value: RuleIndicator; label: string; short: string }> = [
  { value: 'NET_WORTH', label: 'Patrimônio líquido (R$), último informe', short: 'Patrimônio líquido (R$)' },
  { value: 'AVG_DAILY_LIQUIDITY', label: 'Liquidez média diária no último mês (R$), da B3', short: 'Liquidez média diária (R$)' },
  { value: 'MONTHS_WITH_INCOME_12M', label: 'Meses com rendimento nos últimos 12 informes', short: 'Meses com rendimento em 12' },
  { value: 'PRICE_TO_BOOK', label: 'P/VP (cotação ÷ valor patrimonial da cota)', short: 'P/VP' },
  { value: 'FUND_AGE_YEARS', label: 'Anos de funcionamento do fundo', short: 'Anos de funcionamento' },
  { value: 'HOLDERS', label: 'Número de cotistas, último informe', short: 'Cotistas' },
  { value: 'EQUITY_RETURN_12M', label: 'Rentabilidade patrimonial em 12 meses (%)', short: 'Rentabilidade patrimonial em 12 meses (%)' },
  { value: 'TOP_PROPERTY_REVENUE', label: 'Maior imóvel, em % da receita (informe trimestral)', short: 'Maior imóvel (% da receita)' },
  { value: 'ADMIN_FEE_12M', label: 'Despesa com taxa de administração em 12 meses (% do patrimônio, soma dos meses)', short: 'Despesa de administração em 12 meses (%)' },
  { value: 'DY_MIN_OVER_AVG_12M', label: 'Menor dividend yield dos 12 meses, em % da média deles', short: 'Menor yield em % da média' },
  {
    value: 'CONCENTRATION_BY_TYPE',
    label: 'Concentração conforme o tipo (%): com imóveis, maior imóvel na receita; sem imóveis, maior ativo nos ativos',
    short: 'Concentração conforme o tipo (%)',
  },
  // L20: o DY da CVM é sobre o valor patrimonial; este é sobre o preço (rendimento por cota dos informes ÷ cotação).
  { value: 'DY_12M_ON_PRICE', label: 'DY em 12 meses sobre a cotação (%): rendimento por cota dos informes ÷ cotação do app', short: 'DY 12 meses sobre a cotação (%)' },
];
/** L21: what a question of stocks can be linked to (DFP and FCA of the CVM, COTAHIST of the B3). */
export const STOCK_RULE_INDICATORS: ReadonlyArray<{ value: RuleIndicator; label: string; short: string }> = [
  { value: 'PROFIT_YEARS_5Y', label: 'Anos com lucro líquido entre os 5 últimos exercícios', short: 'Anos com lucro em 5' },
  { value: 'ROE_12M', label: 'ROE de 12 meses (lucro dos últimos 12 meses ÷ patrimônio líquido no fim do período, %)', short: 'ROE de 12 meses (%)' },
  {
    value: 'NET_DEBT_TO_EBIT_12M',
    label: 'Dívida líquida no fim do período ÷ EBIT dos últimos 12 meses (empréstimos menos caixa e aplicações)',
    short: 'Dívida líquida ÷ EBIT de 12 meses',
  },
  { value: 'DIVIDEND_YEARS_5Y', label: 'Anos com dividendos ou JCP entre os 5 últimos exercícios', short: 'Anos com dividendos em 5' },
  { value: 'REVENUE_GROWTH_5Y', label: 'Receita do último exercício sobre a de 5 anos antes (% de variação)', short: 'Variação da receita em 5 anos (%)' },
  { value: 'NET_MARGIN_12M', label: 'Margem líquida de 12 meses (lucro ÷ receita dos últimos 12 meses, %)', short: 'Margem líquida de 12 meses (%)' },
  { value: 'NOVO_MERCADO', label: 'No Novo Mercado (1 = sim, 0 = não)', short: 'Novo Mercado' },
  { value: 'STOCK_LIQUIDITY', label: 'Liquidez média diária no último mês (R$), da B3', short: 'Liquidez média diária (R$)' },
  { value: 'LISTED_YEARS', label: 'Anos de listagem na bolsa', short: 'Anos de listagem' },
  {
    value: 'PE_12M_WITH_PROFIT',
    label: 'P/L de 12 meses com lucro (cotação ÷ lucro por ação dos últimos 12 meses; com prejuízo responde não)',
    short: 'P/L de 12 meses com lucro',
  },
];

/** The indicators a question of this type can use; none for the other types. */
export function ruleIndicatorsFor(assetClass: string): ReadonlyArray<{ value: RuleIndicator; label: string; short: string }> {
  return assetClass === 'REAL_ESTATE_FUND' ? RULE_INDICATORS : assetClass === 'STOCK' ? STOCK_RULE_INDICATORS : [];
}

const STOCK_DFP: readonly RuleIndicator[] = ['PROFIT_YEARS_5Y', 'DIVIDEND_YEARS_5Y', 'REVENUE_GROWTH_5Y'];
/** L21b: twelve months up to the latest quarter (ITR) or fiscal year (DFP); the ref is the end of the period. */
const STOCK_12M: readonly RuleIndicator[] = ['ROE_12M', 'NET_DEBT_TO_EBIT_12M', 'NET_MARGIN_12M', 'PE_12M_WITH_PROFIT'];
const isStockIndicator = (i: RuleIndicator): boolean => STOCK_RULE_INDICATORS.some((x) => x.value === i);

export const RULE_OPS: ReadonlyArray<{ value: RuleOp; label: string }> = [
  { value: '>', label: '>' },
  { value: '>=', label: '≥' },
  { value: '<', label: '<' },
  { value: '<=', label: '≤' },
];

const MONTH_ABBR = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const monthLabel = (ref: string): string => `${MONTH_ABBR[Number(ref.slice(5, 7)) - 1] ?? '?'}/${ref.slice(0, 4)}`;
const br = (n: number, digits: number, min = 0): string =>
  new Intl.NumberFormat(appLocale(), { maximumFractionDigits: digits, minimumFractionDigits: min }).format(n);

/** R$ in billions, millions or thousands: "R$ 1,3 bi", "R$ 850 mi". */
function reaisShort(v: number): string {
  const abs = Math.abs(v);
  if (abs >= 1e9) return `R$ ${br(v / 1e9, 2)} bi`;
  if (abs >= 1e6) return `R$ ${br(v / 1e6, 2)} mi`;
  if (abs >= 1e3) return `R$ ${br(v / 1e3, 2)} mil`;
  return `R$ ${br(v, 2)}`;
}

export function ruleText(rule: QuestionRule): string {
  const short = [...RULE_INDICATORS, ...STOCK_RULE_INDICATORS].find((i) => i.value === rule.indicator)?.short ?? rule.indicator;
  const op = RULE_OPS.find((o) => o.value === rule.op)?.label ?? rule.op;
  return `${short} ${op} ${br(rule.limit, 6)}`;
}

function sourceOf(indicator: RuleIndicator, ref: string | null): string | null {
  if (!ref) return null;
  if (indicator === 'AVG_DAILY_LIQUIDITY' || indicator === 'STOCK_LIQUIDITY') return `B3, ${monthLabel(ref)}`;
  if (STOCK_DFP.includes(indicator)) return `DFP de ${ref.slice(0, 4)}`;
  if (STOCK_12M.includes(indicator)) return `12 meses até ${monthLabel(ref)}`;
  if (indicator === 'NOVO_MERCADO' || indicator === 'LISTED_YEARS') return `FCA de ${ref.slice(0, 4)}`;
  if (indicator === 'TOP_PROPERTY_REVENUE' || indicator === 'CONCENTRATION_BY_TYPE') return `informe trimestral de ${monthLabel(ref)}`;
  return `informe de ${monthLabel(ref)}`;
}

function valueOf(indicator: RuleIndicator, v: number, basis?: AutoAnswer['basis']): string {
  switch (indicator) {
    case 'NET_WORTH':
      return `PL ${reaisShort(v)}`;
    case 'AVG_DAILY_LIQUIDITY':
      return `${reaisShort(v)} por dia`;
    case 'MONTHS_WITH_INCOME_12M':
      return `rendimento em ${v} de 12 meses`;
    case 'PRICE_TO_BOOK':
      return `P/VP ${br(v, 2, 2)}`;
    case 'FUND_AGE_YEARS':
      return `${br(v, 1)} anos de funcionamento`;
    case 'HOLDERS':
      return `${br(v, 0)} cotistas`;
    case 'EQUITY_RETURN_12M':
      return `rentabilidade patrimonial de ${br(v, 2, 2)}% em 12 meses`;
    case 'TOP_PROPERTY_REVENUE':
      return `maior imóvel com ${br(v, 1, 1)}% da receita`;
    case 'ADMIN_FEE_12M':
      return `despesa de administração de ${br(v, 2, 2)}% do patrimônio em 12 meses`;
    case 'DY_MIN_OVER_AVG_12M':
      return `menor yield do período em ${br(v, 1, 1)}% da média`;
    case 'DY_12M_ON_PRICE':
      return `DY de ${br(v, 2, 2)}% em 12 meses sobre a cotação`;
    case 'CONCENTRATION_BY_TYPE':
      return basis === 'property_revenue' ? `fundo com imóveis, maior imóvel com ${br(v, 1, 1)}% da receita` : `fundo sem imóveis, maior ativo com ${br(v, 1, 1)}% dos ativos`;
    case 'PROFIT_YEARS_5Y':
      return `lucro em ${v} de 5 anos`;
    case 'ROE_12M':
      return `ROE de ${br(v, 1, 1)}%`;
    case 'NET_DEBT_TO_EBIT_12M':
      return `dívida líquida de ${br(v, 2, 2)} ${Math.abs(v) < 2 ? 'vez' : 'vezes'} o EBIT`;
    case 'DIVIDEND_YEARS_5Y':
      return `dividendos ou JCP em ${v} de 5 anos`;
    case 'REVENUE_GROWTH_5Y':
      return `receita ${br(Math.abs(v), 1, 1)}% ${v >= 0 ? 'maior' : 'menor'} que a de 5 anos antes`;
    case 'NET_MARGIN_12M':
      return `margem líquida de ${br(v, 1, 1)}%`;
    case 'NOVO_MERCADO':
      return v >= 1 ? 'no Novo Mercado' : 'fora do Novo Mercado';
    case 'STOCK_LIQUIDITY':
      return `${reaisShort(v)} por dia`;
    case 'LISTED_YEARS':
      return `listada há ${br(v, 1)} anos`;
    case 'PE_12M_WITH_PROFIT':
      return `P/L ${br(v, 1, 1)}`;
  }
}

function autoMissingText(indicator: RuleIndicator, a: AutoAnswer): string {
  const where = sourceOf(indicator, a.ref);
  const who = isStockIndicator(indicator) ? 'a empresa' : 'o fundo';
  switch (a.missing) {
    case 'not_filled':
      return where ? `${who} não preencheu esse dado (${where})` : `${who} não preencheu esse dado`;
    case 'missing_months':
      return 'faltam informes dos últimos 12 meses';
    case 'missing_years':
      return 'faltam demonstrações dos últimos anos';
    case 'not_applicable':
      return 'a demonstração desta empresa não tem essa conta (modelo diferente, como o de bancos)';
    case 'no_quote':
      return 'sem cotação do ativo';
    case 'split':
      return 'cotas desdobradas ou agrupadas no período: a conta não fecha exata';
    default:
      return isStockIndicator(indicator) ? 'sem dados públicos desta empresa' : 'sem dados públicos deste fundo';
  }
}

const yesNo = (yes: boolean): string => (yes ? 'sim' : 'não');

/**
 * Where the answer of a question came from (L19): "sim · informe de out/2026: PL R$ 1,3 bi"; why a rule is pending;
 * or that the user changed it until the next informe. Null for a question without a rule.
 */
export function answerNote(q: PositionRatingData['questions'][number]): string | null {
  const a = q.auto;
  if (!q.rule || !a) return null;
  const where = sourceOf(q.rule.indicator, a.ref);
  const detail =
    a.basis === 'loss' && where ? `${where}: prejuízo nos últimos 12 meses` : a.value !== null && where ? `${where}: ${valueOf(q.rule.indicator, a.value, a.basis)}` : (where ?? '');
  if (a.yes === null) return `${q.origin === 'MANUAL' ? 'você respondeu' : 'sem resposta'} · ${autoMissingText(q.rule.indicator, a)}`;
  if (q.origin === 'MANUAL' && q.yes !== null) return `você respondeu ${yesNo(q.yes)} · os dados dizem ${yesNo(a.yes)} (${detail}); vale até o próximo informe`;
  return `${yesNo(a.yes)} · ${detail}`;
}

/** A limit typed in Brazilian numbers ("1.000.000.000", "1,05", "-2"); null when it is not a number. */
export function parseLimit(text: string | number): number | null {
  if (typeof text === 'number') return Number.isFinite(text) ? text : null;
  let t = text.trim().replace(/\s/g, '');
  if (t === '') return null;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

const RATING_OPTIONS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

/** The rating block of an asset: the rating used and where it comes from; the questions with their answers. */
export function ratingView(r: PositionRatingData) {
  const byAnswers = r.questions.some((q) => q.yes !== null);
  let source: string;
  const autoCount = r.questions.filter((q) => q.origin === 'AUTO').length;
  if (byAnswers) source = `${r.yesCount} de ${r.questionsCount} "sim" nas suas perguntas${autoCount > 0 ? ` (${autoCount} pelos dados públicos)` : ''}`;
  else if (r.rating === null) source = 'sem nota: este ativo não entra na divisão';
  else if (r.rating === 0) source = 'nota 0: não comprar mais';
  else source = 'nota digitada';
  const pending = r.pending ?? 0;
  return {
    value: r.rating,
    source,
    byAnswers,
    missing:
      pending === 0
        ? null
        : pending === 1
          ? 'Falta 1 resposta para fechar a nota: enquanto isso, conta como "não".'
          : `Faltam ${pending} respostas para fechar a nota: enquanto isso, contam como "não".`,
    options: RATING_OPTIONS,
    questions: r.questions.map((q) => ({
      id: q.id,
      text: q.text,
      yes: q.yes,
      missing: q.yes === null,
      answer: q.yes === null ? 'sem resposta' : q.yes ? 'sim' : 'não',
      /** Answered by the public data (L19). */
      auto: q.origin === 'AUTO',
      note: answerNote(q),
    })),
  };
}

/** The body of PUT /investments/rating-questions: the lines the user wrote, trimmed; empty ones dropped. */
export function questionsBody(
  assetClass: PlanClass,
  lines: ReadonlyArray<{ id?: string; text: string; rule?: { indicator: RuleIndicator; op: RuleOp; limit: string | number } | null }>,
): { ok: true; body: { assetClass: PlanClass; questions: Array<{ id?: string; text: string; rule?: QuestionRule }> } } | { ok: false; error: string } {
  const questions: Array<{ id?: string; text: string; rule?: QuestionRule }> = [];
  const seen = new Set<string>();
  for (const l of lines) {
    const text = l.text.trim();
    if (text === '') continue;
    if (text.length > 200) return { ok: false, error: 'Cada pergunta tem até 200 letras.' };
    const key = text.toLocaleLowerCase('pt-BR');
    if (seen.has(key)) return { ok: false, error: `A pergunta "${text}" está repetida.` };
    seen.add(key);
    const q: { id?: string; text: string; rule?: QuestionRule } = l.id ? { id: l.id, text } : { text };
    // L19: the rule is sent only when there is one (an older server refuses the field; left out = manual).
    if (l.rule) {
      const limit = parseLimit(l.rule.limit);
      if (limit === null) return { ok: false, error: `Escreva o limite da pergunta ${questions.length + 1} em número.` };
      q.rule = { indicator: l.rule.indicator, op: l.rule.op, limit };
    }
    questions.push(q);
  }
  if (questions.length > 20) return { ok: false, error: 'São até 20 perguntas por tipo.' };
  return { ok: true, body: { assetClass, questions } };
}

export interface RegisterRow {
  key: string;
  title: string;
  /** Whole quotas as typed; '' for a purchase in reais (fixed income, treasury). */
  quantity: string;
  /** Reais as typed ('182,00'). */
  amount: string;
  /** The asset bought; null while the user has not chosen one. */
  positionId: string | null;
  /** The assets of the type to choose from, when the purchase is of a type and not of a rated asset. */
  options: Array<{ value: string; label: string }>;
  note: string | null;
  byQuotas: boolean;
}

export interface RegisterDraft {
  date: string;
  rows: RegisterRow[];
}

const reaisInput = (cents: number): string => `${Math.floor(cents / 100)},${String(cents % 100).padStart(2, '0')}`;

/**
 * The purchases "Registrar compras" suggests, editable before confirming: each rated asset with its quotas, and for a
 * type split in reais the amount, on the first asset of the type (the user may choose another, or none).
 */
export function registerDraft(
  d: ContributionData,
  positions: ReadonlyArray<{ id: string; assetClass: AssetClass; name: string; ticker: string | null }>,
  today: string,
): RegisterDraft {
  const rows: RegisterRow[] = [];
  for (const c of d.classes) {
    if (c.buyCents <= 0) continue;
    if (c.byRating) {
      for (const a of c.assets) {
        if (a.buyCents <= 0) continue;
        rows.push({
          key: a.positionId,
          title: a.ticker ?? a.name,
          quantity: a.quotas === null ? '' : String(a.quotas),
          amount: reaisInput(a.buyCents),
          positionId: a.positionId,
          options: [],
          note: null,
          byQuotas: a.quotas !== null,
        });
      }
      continue;
    }
    const mine = positions.filter((p) => p.assetClass === c.assetClass);
    const options = mine.map((p) => ({ value: p.id, label: p.ticker ?? p.name }));
    rows.push({
      key: c.assetClass,
      title: CLASS_LABEL[c.assetClass],
      quantity: '',
      amount: reaisInput(c.buyCents),
      positionId: options[0]?.value ?? null,
      options,
      note: c.toChoose ? 'ativo a escolher: escolha ao lançar na corretora' : null,
      byQuotas: c.assetClass === 'REAL_ESTATE_FUND' || c.assetClass === 'STOCK',
    });
  }
  return { date: today, rows };
}

/** The body of POST /investments/allocation/contributions, or what is wrong. Rows with no asset chosen are left out. */
export function registerBody(
  draft: RegisterDraft,
  d: ContributionData,
):
  | { ok: true; body: { date: string; amountCents: number; split: Array<{ assetClass: PlanClass; amountCents: number }>; purchases: Array<{ positionId: string; quantity: number | null; amountCents: number }> } }
  | { ok: false; error: string } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.date)) return { ok: false, error: 'Escolha a data das compras.' };
  const purchases: Array<{ positionId: string; quantity: number | null; amountCents: number }> = [];
  for (const r of draft.rows) {
    if (r.positionId === null) continue;
    const cents = amountCents(r.amount);
    if (cents === null || cents <= 0) return { ok: false, error: `${r.title}: use um valor em reais acima de zero.` };
    let quantity: number | null = null;
    if (r.byQuotas) {
      if (!/^\d+$/.test(r.quantity.trim()) || Number(r.quantity) <= 0) return { ok: false, error: `${r.title}: use um número inteiro de cotas.` };
      quantity = Number(r.quantity);
    }
    purchases.push({ positionId: r.positionId, quantity, amountCents: cents });
  }
  if (purchases.length === 0) return { ok: false, error: 'Nenhuma compra para registrar.' };
  return {
    ok: true,
    body: {
      date: draft.date,
      amountCents: d.amountCents,
      split: d.classes.filter((c) => c.buyCents > 0).map((c) => ({ assetClass: c.assetClass, amountCents: c.buyCents })),
      purchases,
    },
  };
}

/** GET /investments/allocation/contributions */
export interface ContributionRecord {
  id: string;
  date: string;
  amountCents: number;
  split: Array<{ assetClass: PlanClass; amountCents: number }>;
}

/** "Aportes calculados": one line per registered contribution. */
export function contributionHistory(list: readonly ContributionRecord[], money: CentsFormatter) {
  return list.map((c) => ({
    key: c.id,
    title: dayText(c.date),
    detail: c.split.filter((s) => s.amountCents > 0).map((s) => `${CLASS_CHIP[s.assetClass]} ${money(s.amountCents)}`).join(' · '),
    amount: money(c.amountCents),
  }));
}

/* ---------- L20: lista de estudo ---------- */

/** GET /investments/study: the FIIs and stocks the user typed to weigh before buying (they count in nothing). */
export interface StudyListData {
  ownerUserId: string;
  accounts: Array<{ id: string; name: string }>;
  assets: Array<{
    positionId: string;
    accountId: string;
    ticker: string | null;
    name: string;
    assetClass: 'REAL_ESTATE_FUND' | 'STOCK';
    rating: number | null;
    pending: number;
    priceCents: number | null;
    quoteDate: string | null;
    /** DY of 12 months on the quote, in %, from the informes of the CVM; null when not exact (absent from an older server). */
    dy12mOnPricePct?: number | null;
  }>;
}

export const MAX_STUDY_ASSETS = 20;
const STUDY_KIND: Record<'REAL_ESTATE_FUND' | 'STOCK', string> = { REAL_ESTATE_FUND: 'FII', STOCK: 'Ação' };

function studyRating(rating: number | null, pending: number): string {
  const missing = pending > 0 ? ` · ${missingText(pending)}` : '';
  if (rating === null) return `sem nota: não entra no Quanto comprar${missing}`;
  if (rating === 0) return `nota 0: não comprar${missing}`;
  return `nota ${rating}${missing}`;
}

/** The sheet of the study list: one row per asset (kind, name when typed, rating, missing answers) and its last quote. */
export function studyListView(d: StudyListData, money: CentsFormatter) {
  return {
    rows: d.assets.map((a) => {
      const title = a.ticker ?? a.name;
      const name = a.name && a.name !== title ? ` · ${a.name}` : '';
      return {
        key: a.positionId,
        positionId: a.positionId,
        title,
        detail: `${STUDY_KIND[a.assetClass]}${name} · ${studyRating(a.rating, a.pending)}`,
        price: a.priceCents === null ? 'sem cotação ainda' : money(a.priceCents),
        yieldText: a.dy12mOnPricePct == null ? null : `DY 12m sobre a cotação: ${br(a.dy12mOnPricePct, 2, 2)}%`,
      };
    }),
    empty: d.assets.length === 0 ? 'Nenhum ativo em estudo. Adicione os tickers que você quer avaliar.' : null,
    full: d.assets.length >= MAX_STUDY_ASSETS,
    chooseAccount: d.accounts.length > 1,
    note: 'Os ativos são os que você escolheu. O Prumo não sugere nem compara fundos. Com nota, entram no "Quanto comprar" marcados "em estudo"; a primeira compra tira da lista e mantém as respostas. Não contam no patrimônio.',
  };
}

/** The ticker the user typed: four letters and one or two digits of the B3 (TEST11, TEST4). */
export function studyTicker(text: string): { ok: true; ticker: string } | { ok: false; error: string } {
  const ticker = text.trim().toUpperCase();
  return /^[A-Z]{4}\d{1,2}$/.test(ticker) ? { ok: true, ticker } : { ok: false, error: 'Digite o código da B3, como TEST11.' };
}

export const studyLinkText = (n: number): string => (n > 0 ? `Lista de estudo (${n})` : 'Lista de estudo');

/** What the server refused when adding to the study list, in Portuguese (the server answers in English). */
export function studyAddError(message: string | undefined): string {
  const m = message ?? '';
  if (/already held/i.test(m)) return 'Você já tem esse ativo na carteira.';
  if (/already in the study list/i.test(m)) return 'Esse ticker já está na lista.';
  if (/At most \d+/i.test(m)) return `A lista tem no máximo ${MAX_STUDY_ASSETS} ativos.`;
  if (/Choose the investment account/i.test(m)) return 'Escolha a conta de investimento.';
  if (/needs an investment account/i.test(m)) return 'Cadastre uma conta de investimento antes.';
  return 'Não deu para adicionar. Tente de novo.';
}
