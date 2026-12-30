/**
 * What an asset is and what to look at first (Graham e Gordon 02 and 06): its industry, how many others of it the person
 * has, the indicator of its analysis type with the result and the reason, what to be careful with, and the range of
 * Gordon by the premises of the user. It only informs: no text recommends an asset nor judges its price. No React.
 */
import { investTx, type InvestTextKey } from './investTexts';
import { industryLabel, industryText, type Industry } from './industry';
import { parseTypedNumber } from './locale';
import { autoMissingText, br, monthLabel, sourceOf, valueOf, type AssetClass, type AutoAnswer, type RuleIndicator } from './portfolio';
import type { CentsFormatter } from './homeMobile';

export type AnalysisType = 'CYCLICAL' | 'UTILITY' | 'HOLDING' | 'INSURER' | 'BANK' | 'FII_PROPERTY' | 'FII_CREDIT';

export interface Premises {
  /** Points over the Tesouro IPCA+ the person asks for. */
  riskPoints: number;
  /** % a year. */
  growthPct: number;
}

/** GET /investments/positions/:positionId/analysis */
export interface AnalysisData {
  positionId: string;
  assetClass: AssetClass;
  industry: Industry | null;
  sameIndustry: { held: number; studied: number };
  type: { type: AnalysisType; source: 'USER' | 'SUGGESTED' } | null;
  types: AnalysisType[];
  focus: Array<{ indicator: RuleIndicator | 'GORDON' | 'HOLDING_DISCOUNT'; value: number | null; ref: string | null; missing: AutoAnswer['missing'] }>;
  profitFalling: { year: number; periodEnd: string; changePct: number } | null;
  gordon: (Premises & { requiredPct: number; realRatePct: number; ipcaPct: number | null; lowCents: number; highCents: number }) | null;
  premises: Premises | null;
  /** Of a FII of properties (ticket 07): null for the others, missing from an older server. */
  vacancy?: { pct: number | null; ref: string | null; missing: AutoAnswer['missing']; emptyCount: number; emptyPoints: number } | null;
  /** Whose asset it is: the premises are of this person. */
  ownerUserId: string | null;
}

const upperFirst = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
const ofType = (prefix: 'Type' | 'Focus' | 'Why' | 'Careful', type: AnalysisType): string => investTx(`invAn${prefix}${type}` as InvestTextKey);

/** "10,1% da área vaga · informe trimestral de set/2026", or why there is no number. */
function resultOf(indicator: RuleIndicator, r: { value: number | null; ref: string | null; missing: AutoAnswer['missing'] }): string {
  if (r.value === null) return investTx('invAnNoData', { why: autoMissingText(indicator, { yes: null, value: null, ref: r.ref, missing: r.missing }) });
  const where = sourceOf(indicator, r.ref);
  return `${valueOf(indicator, r.value)}${where ? ` · ${where}` : ''}`;
}

function focusResult(f: AnalysisData['focus'][number]): string {
  if (f.indicator === 'GORDON') return investTx('invAnNoData', { why: investTx('invAnNoSourceIncome') });
  if (f.indicator === 'HOLDING_DISCOUNT') return investTx('invAnNoData', { why: investTx('invAnNoSourceHolding') });
  return resultOf(f.indicator, f);
}

export function repeatText(d: Pick<AnalysisData, 'industry' | 'sameIndustry'>): string | null {
  const { held, studied } = d.sameIndustry;
  if (!d.industry || held + studied === 0) return null;
  const key = held > 0 && studied > 0 ? 'invAnRepeatBoth' : held > 0 ? 'invAnRepeatHeld' : 'invAnRepeatStudied';
  return investTx(key, { held, studied, industry: industryText(d.industry.name) });
}

export function analysisView(d: AnalysisData) {
  const type = d.type;
  const fall = d.profitFalling;
  const falling = fall ? investTx('invAnProfitFalling', { month: monthLabel(fall.periodEnd), pct: br(Math.abs(fall.changePct), 1, 1), year: fall.year }) : null;
  return {
    industry: industryLabel(d, d.assetClass),
    repeat: repeatText(d),
    type: type && { value: type.type, label: ofType('Type', type.type), suggested: type.source === 'SUGGESTED' },
    first: type && { title: upperFirst(ofType('Focus', type.type)), results: d.focus.map(focusResult).map(upperFirst), why: ofType('Why', type.type) },
    cautions: [falling, type && ofType('Careful', type.type)].filter((c): c is string => !!c),
    askType: type ? null : investTx('invAnAskType'),
    types: d.types.map((t) => ({ value: t, label: ofType('Type', t) })),
  };
}

/** The acronyms the screen of this class uses, one plain sentence each, shown with a tap. */
export function glossary(assetClass: string): Array<{ term: string; text: string }> {
  const fund = assetClass === 'REAL_ESTATE_FUND';
  const terms: Array<[string, InvestTextKey, 'stock' | 'fund' | 'both']> = [
    [investTx('invAnPL'), 'invAnTermPL', 'stock'],
    [investTx('invRiSPBS'), 'invAnTermPVP', 'both'],
    ['ROE', 'invAnTermROE', 'stock'],
    ['DY', 'invAnTermDY', 'both'],
    ['EBIT', 'invAnTermEBIT', 'stock'],
    ['Graham', 'invAnTermGraham', 'stock'],
    ['Tesouro IPCA+', 'invAnTermIPCA', 'fund'],
    ['Gordon', 'invAnTermGordon', 'both'],
  ];
  return terms.filter(([, , use]) => use === 'both' || use === (fund ? 'fund' : 'stock')).map(([term, key]) => ({ term, text: investTx(key) }));
}

/** The closed line of the vacancy: the number with its quarter, the almost empty properties and how it is measured. */
export function vacancyView(d: Pick<AnalysisData, 'vacancy'>): { result: string; empty: string | null; zero: string | null; criterion: string } | null {
  const v = d.vacancy;
  if (!v) return null;
  return {
    result: resultOf('VACANCY', { value: v.pct, ref: v.ref, missing: v.missing }),
    empty: v.emptyCount > 0 ? investTx(v.emptyCount === 1 ? 'invVacEmptyOne' : 'invVacEmptyMany', { count: v.emptyCount, points: br(v.emptyPoints, 1, 1) }) : null,
    zero: v.pct === 0 ? investTx('invVacZero') : null,
    criterion: investTx('invVacCriterion'),
  };
}

/** The closed line of the detail of a FII; null when the model does not serve the class or the type is not known. */
export function gordonView(d: AnalysisData, money: CentsFormatter): { state: 'ask' | 'none' | 'range'; range: string | null; premises: string | null } | null {
  if (d.assetClass !== 'REAL_ESTATE_FUND' || !d.type) return null;
  if (!d.premises) return { state: 'ask', range: null, premises: null };
  const g = d.gordon;
  if (!g) return { state: 'none', range: null, premises: null };
  const vars = { required: br(g.requiredPct, 2), real: br(g.realRatePct, 2), risk: br(g.riskPoints, 2), growth: br(g.growthPct, 2) };
  return {
    state: 'range',
    range: investTx('invGoRange', { low: money(g.lowCents), high: money(g.highCents) }),
    premises: g.ipcaPct === null ? investTx('invGoPremises', vars) : investTx('invGoPremisesCredit', { ...vars, ipca: br(g.ipcaPct, 2) }),
  };
}

/** The premises as typed; the limits are the ones of the server. */
export function premisesBody(risk: string, growth: string): { ok: true; body: Premises } | { ok: false; error: string } {
  const riskPoints = parseTypedNumber(risk);
  const growthPct = parseTypedNumber(growth, { negative: true });
  if (riskPoints === null || riskPoints > 30 || growthPct === null || Math.abs(growthPct) > 20) return { ok: false, error: investTx('invGoInvalid') };
  return { ok: true, body: { riskPoints, growthPct } };
}
