/**
 * Presentation of the Carteira screen (P29 L5, specs/investimentos-carteira.md section 6). Pure: no React, so
 * tests/t88_portfolio_screen.mts runs it under tsx (PORTFOLIO_SCREEN_MODULE points it at a mutated copy).
 *
 * Every number comes calculated from GET /investments/portfolio and /investments/portfolio/evolution, in whole cents and
 * one-decimal percentages; this file only turns them into text. The planned share is the user's plan, never advice.
 */
import type { CentsFormatter } from './homeMobile';
import { indexerText, investmentsPath, type Indexer, type PositionKind } from './investments';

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
}

function returnRow(evo: EvolutionData | null): HeaderRow {
  if (!evo) return { id: 'return', title: 'Rentabilidade em 12 meses', detail: '', amount: '…', tone: 'flat' };
  const r = evo.returns;
  const parts: string[] = [];
  if (r.last12mPct === null && r.last12mAvailableFrom) parts.push(`disponível a partir de ${dayText(r.last12mAvailableFrom)}`);
  parts.push(r.totalPct === null ? 'desde o início: depois do primeiro mês' : `${pctText(r.totalPct, { sign: true })} desde o início`);
  return { id: 'return', title: 'Rentabilidade em 12 meses', detail: parts.join(' · '), amount: pctText(r.last12mPct, { sign: true }), tone: toneOf(r.last12mPct) };
}

export function headerBlock(p: PortfolioData, filter: Filter, evo: EvolutionData | null, money: CentsFormatter) {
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
  const rows: HeaderRow[] = nothing
    ? []
    : [
        {
          id: 'profit',
          title: 'Lucro total',
          detail: `Ganho de capital ${signedMoney(f.capitalGainCents, money)} · Proventos ${money(f.incomeCents)}`,
          amount: signedMoney(f.profitCents, money),
          tone: toneOf(f.profitCents),
        },
        { id: 'income', title: 'Proventos em 12 meses', detail: `${money(f.incomeCents)} desde o início`, amount: money(f.income12mCents), tone: 'flat' },
        returnRow(evo),
      ];
  const notes: string[] = [];
  if (filter === 'all') {
    notes.push(`Mais ${money(p.summary.cashCents)} em dinheiro na corretora, fora da carteira.`);
    notes.push(p.summary.hasEstimates ? 'Renda fixa em valores brutos; inclui valores estimados.' : 'Renda fixa em valores brutos.');
    if (p.summary.hasNoQuote) notes.push('Há ativo sem cotação: ele vale o que você pagou.');
  }
  return {
    title: label ? `Quanto tenho em ${label}` : 'Quanto tenho',
    value: money(f.valueCents),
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

/* ---------- ativos ---------- */

const quantityText = (q: number): string => q.toLocaleString('pt-BR', { maximumFractionDigits: 6 });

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
        share: `${pctText(x.sharePct)} da carteira`,
        estimated: x.estimated,
        noQuote: x.noQuote,
        to: investmentsPath(x.accountId, x.id),
      })),
    }));
}
