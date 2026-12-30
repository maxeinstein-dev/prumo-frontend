import { useInvestTx } from '../../utils/investTexts';
import { Fragment, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ChevronDown, ChevronRight, Plus } from 'lucide-react';
import { useCurrency } from '../../context/CurrencyContext';
import { useI18n } from '../../context/I18nContext';
import { usePortfolio, usePortfolioBenchmarks, usePortfolioEvolution } from '../../hooks/api/usePortfolio';
import { useAccountPositions } from '../../hooks/api/useInvestments';
import { useCategories } from '../../hooks/api/useCategories';
import { CategoryType } from '../../lib/enums';
import TransactionModal, { type TransactionModalPrefill } from '../TransactionModal';
import { formatCurrency } from '../../utils/format';
import { isLoadFailure } from '../../utils/loadFailure';
import { invText } from '../../utils/investmentsTexts';
import { investmentsPath, splitPositions, type GoalRef } from '../../utils/investments';
import {
  assetsBlock,
  assetsTable,
  filterOptions,
  darfCategory,
  darfNotices,
  headerBlock,
  incomeNotice,
  ownerOptions,
  sectorWhere,
  whereBlock,
  type AssetClass,
  type Filter,
  type Tone,
} from '../../utils/portfolio';
import { fmtDate, BTN_PRIMARY } from '../people/ui';
import LoadFailureNotice from '../LoadFailureNotice';
import PortfolioCheckCard from './PortfolioCheckCard';
import PortfolioIncomeCheck from './PortfolioIncomeCheck';
import PortfolioDonut, { CLASS_FILL, SHADE_OPACITY, type DonutPart } from './PortfolioDonut';
import { NewPositionDialog } from './InvestmentDialogs';
import PortfolioEvolution from './PortfolioEvolution';
import AllocationPlanDialog from './AllocationPlanDialog';
import PortfolioIncomeSheet from './PortfolioIncomeSheet';
import IncomeEarningsSheet from './IncomeEarningsSheet';
import PortfolioReturnsDialog from './PortfolioReturnsDialog';

const CARD = 'rounded-2xl border border-rc-line bg-rc-card p-4';
const BLOCK_TITLE = 'text-xs font-semibold uppercase tracking-wide text-rc-ink3';
const MUTED = 'text-sm text-rc-ink2';
const TONE: Record<Tone, string> = { up: 'text-rc-green', down: 'text-rc-red', flat: 'text-rc-ink' };
const CHIP = 'inline-flex min-h-[36px] flex-none items-center gap-2 rounded-full border px-3 text-sm font-medium';

/**
 * The Carteira (P29 L5, specs/investimentos-carteira.md section 6): the investment accounts of one person together, in
 * four blocks (the screen ceiling is five). One filter at the top changes every block. The numbers come from the server.
 */
export default function PortfolioView({
  householdId,
  accountId,
  accounts,
  goals,
  onAccountChange,
}: {
  householdId?: string;
  /** The account the portfolio is narrowed to; undefined = every account. */
  accountId?: string;
  accounts: Array<{ id: string; name: string }>;
  goals: GoalRef[];
  onAccountChange: (accountId: string | undefined) => void;
}) {
  const tx = useInvestTx();
  const { t } = useI18n();
  const navigate = useNavigate();
  const { baseCurrency } = useCurrency();
  const money = (cents: number) => formatCurrency(cents / 100, baseCurrency);
  const [filter, setFilter] = useState<Filter>('all');
  // L17: "Onde está" by type (the default) or by sector.
  const [whereBy, setWhereBy] = useState<'type' | 'sector'>('type');
  const [owner, setOwner] = useState<string | undefined>(undefined);
  const [creating, setCreating] = useState(false);
  const [planning, setPlanning] = useState(false);
  const [incomeOpen, setIncomeOpen] = useState(false);
  const [earningsOpen, setEarningsOpen] = useState(false);
  const [returnsOpen, setReturnsOpen] = useState(false);
  // P47 #20: "Quanto tenho" shows one number (the rest opens with a tap); "Onde está" and "Evolução" are tabs
  const [headOpen, setHeadOpen] = useState(false);
  const [view, setView] = useState<'where' | 'evolution'>('where');
  // L15: "Gerar pagamento" opens the new-lançamento form with the DARF as a planned expense; the user confirms.
  const [darfPayment, setDarfPayment] = useState<TransactionModalPrefill | null>(null);
  const categories = useCategories({ householdId, type: CategoryType.EXPENSE });
  const scope = { householdId, owner, accountId };
  const query = usePortfolio(scope);
  const evo = usePortfolioEvolution({ ...scope, assetClass: filter === 'all' ? undefined : (filter as AssetClass), period: '12m' });
  const bench = usePortfolioBenchmarks(scope);
  // The only account in scope takes "Nova posição" and the closed list (the portfolio lists open positions only).
  const single = accountId ?? (accounts.length === 1 ? accounts[0]!.id : undefined);
  const closedQuery = useAccountPositions(single);
  const closed = useMemo(() => splitPositions(closedQuery.data?.positions ?? []).closed, [closedQuery.data]);

  if (query.isLoading) return <p role="status" className="py-8 text-center text-sm text-rc-ink2">{invText(t, 'invLoading')}</p>;
  if (isLoadFailure({ isError: query.isError, data: query.data }) || !query.data) {
    return <LoadFailureNotice message={invText(t, 'invLoadError')} onRetry={() => void query.refetch()} />;
  }
  const p = query.data;
  const owners = ownerOptions(p);
  const head = headerBlock(p, filter, evo.data ?? null, money, bench.data ?? null);
  const where = whereBlock(p, filter, money);
  const assets = assetsBlock(p, filter, money);
  const table = assetsTable(p, filter, money);
  const nothingAtAll = p.summary.positionsCount === 0 && p.summary.profitCents === 0;
  const notice = incomeNotice(p);
  const darfs = darfNotices(p, money);
  // The plan is of a person: with every owner together there is none to edit.
  const canPlan = owner !== 'all';
  const sectors = filter === 'all' ? sectorWhere(p, money) : null;
  const bySector = whereBy === 'sector' && sectors !== null;
  // Sectors: fixed income in its own color, the others in shades of one color, no sector in the color of "Outros".
  const sectorClass = (r: { fixedIncome: boolean; none: boolean }): AssetClass => (r.fixedIncome ? 'FIXED_INCOME' : r.none ? 'OTHER' : 'REAL_ESTATE_FUND');
  const sectorShade = (i: number): number => (sectors ? sectors.rows.slice(0, i).filter((r) => !r.fixedIncome && !r.none).length : 0);
  const donut: DonutPart[] = bySector
    ? sectors!.parts.map((x, i) => ({ ...x, assetClass: sectorClass(sectors!.rows[i]!), shade: sectorShade(i) }))
    : where.mode === 'groups'
    ? where.parts.map((x) => ({ ...x, assetClass: x.key as AssetClass, shade: 0 }))
    : where.parts.map((x, i) => ({ ...x, assetClass: filter as AssetClass, shade: i }));

  return (
    <div className="space-y-3" data-testid="portfolio">
      {(owners || accounts.length > 1) && (
        <div className="flex flex-wrap items-center gap-2">
          {owners && (
            <div role="group" aria-label={tx('invPfWhose')} className="inline-flex rounded-full border border-rc-line bg-rc-card2 p-0.5">
              {owners.map((o) => {
                const on = (owner ?? p.ownerUserId) === o.value || (o.value === 'all' && owner === 'all');
                return (
                  <button key={o.value} type="button" aria-pressed={on} onClick={() => setOwner(o.value)} className={`min-h-[36px] rounded-full px-3 text-sm ${on ? 'bg-rc-card font-semibold text-rc-ink shadow-sm' : 'text-rc-ink2'}`}>
                    {o.label}
                  </button>
                );
              })}
            </div>
          )}
          {accounts.length > 1 && (
            <select aria-label={invText(t, 'invAccount')} className="min-h-[36px] rounded-full border border-rc-line bg-rc-card px-3 text-sm text-rc-ink" value={accountId ?? ''} onChange={(e) => onAccountChange(e.target.value || undefined)}>
              <option value="">{tx('invAllAccounts')}</option>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          )}
        </div>
      )}

      {/* L11: joins the 45-day notice and the check against Open Finance. */}
      <PortfolioIncomeCheck householdId={householdId} accountIds={accountId ? [accountId] : accounts.map((a) => a.id)} notice={notice} />

      {/* L15: o lembrete do DARF das vendas com ganho; estimativa, nunca guia. */}
      {darfs.map((d) => (
        <div key={d.key} role="status" className="flex items-center justify-between gap-3 rounded-xl bg-rc-amberSoft px-3.5 py-2.5 text-sm font-semibold text-rc-amber" data-testid="portfolio-darf">
          <span className="min-w-0 tabular-nums">{d.text}</span>
          <button
            type="button"
            className="min-h-[36px] flex-none rounded-full bg-rc-card px-3 text-sm font-semibold text-rc-ink"
            onClick={() => {
              const [y, m, day] = d.payment.date.split('-').map(Number) as [number, number, number];
              setDarfPayment({ type: 'EXPENSE', amount: d.payment.amount, description: d.payment.description, date: new Date(y, m - 1, day, 12), paid: false, category: darfCategory(categories.data) });
            }}
          >
            Gerar pagamento
          </button>
        </div>
      ))}

      {nothingAtAll ? (
        <section className={`${CARD} space-y-1 text-center`}>
          <h2 className="text-base font-medium text-rc-ink">{invText(t, 'invEmptyTitle')}</h2>
          <p className={MUTED}>{invText(t, 'invEmpty')}</p>
        </section>
      ) : (
        <>
          <div role="group" aria-label={tx('invFieldAssetClass')} className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {filterOptions(p).map((o) => {
              const on = filter === o.value;
              return (
                <button key={o.value} type="button" aria-pressed={on} onClick={() => setFilter(o.value)} className={`${CHIP} ${on ? 'border-rc-ink bg-rc-ink text-rc-bg' : 'border-rc-line bg-rc-card text-rc-ink2'}`}>
                  {o.value !== 'all' && <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-sm ${CLASS_FILL[o.value as AssetClass]}`} />}
                  {o.label}
                </button>
              );
            })}
          </div>

          {/* P47 #20: one column at every width (the computer shows the screen of the phone) */}
          <div className="space-y-3">
          <div className="min-w-0 space-y-3">
          {/* 1. Quanto tenho */}
          <section className={`${CARD} space-y-3`} aria-labelledby="pf-head" data-testid="portfolio-head">
            <div className="flex items-baseline justify-between gap-2">
              <h2 id="pf-head" className={BLOCK_TITLE}>{head.title}</h2>
              {head.share && <span className="text-xs tabular-nums text-rc-ink2">{head.share}</span>}
            </div>
            <button
              type="button"
              data-testid="portfolio-head-toggle"
              aria-expanded={headOpen}
              aria-controls={headOpen ? 'portfolio-head-detail' : undefined}
              onClick={() => setHeadOpen((v) => !v)}
              className="flex min-h-[44px] w-full items-center justify-between gap-2 text-left"
            >
              <span className="text-3xl font-bold tabular-nums text-rc-ink" data-testid="portfolio-value">{head.value}</span>
              <ChevronDown className={`h-5 w-5 flex-none text-rc-ink3 transition-transform ${headOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
            </button>
            {headOpen && (
            <div id="portfolio-head-detail" className="space-y-3">
            <div>
              <p className={`${MUTED} tabular-nums`}>
                {tx('invInvestedWord')} {head.invested} · <span className={`font-semibold ${TONE[head.variation.tone]}`}>{head.variation.text}</span>
                {head.count > 0 && <> · {head.count} {head.count === 1 ? tx('invAssetOne') : tx('invAssetMany')}</>}
              </p>
              {head.net && <p className="mt-0.5 text-sm font-semibold tabular-nums text-rc-ink2" data-testid="portfolio-net">{head.net}</p>}
            </div>
            {head.empty ? (
              <p className={MUTED}>{head.empty}</p>
            ) : (
              <ul className="divide-y divide-rc-line">
                {head.rows.map((r) => {
                  const inner = (
                    <>
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold text-rc-ink">{r.title}</span>
                        {r.detail && <span className="block text-xs tabular-nums text-rc-ink2">{r.detail}</span>}
                      </span>
                      <span className="flex flex-none items-center gap-1">
                        <span className={`text-sm font-semibold tabular-nums ${TONE[r.tone]}`}>{r.amount}</span>
                        {r.opens && <ChevronRight className="h-4 w-4 text-rc-ink3" aria-hidden="true" />}
                      </span>
                    </>
                  );
                  return (
                    <li key={r.id} data-testid={`portfolio-row-${r.id}`}>
                      {r.opens ? (
                        <button type="button" onClick={() => (r.opens === 'income' ? setIncomeOpen(true) : setReturnsOpen(true))} className="flex min-h-[44px] w-full items-center justify-between gap-3 py-2 text-left">{inner}</button>
                      ) : (
                        <div className="flex min-h-[44px] items-center justify-between gap-3 py-2">{inner}</div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            <button type="button" onClick={() => setEarningsOpen(true)} data-testid="portfolio-earnings-open" className="flex min-h-[44px] w-full items-center justify-between gap-3 border-t border-rc-line pt-2 text-left">
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-rc-ink">{tx('invEarnTitle')}</span>
                <span className="block text-xs text-rc-ink2">{tx('invEarnOpenHint')}</span>
              </span>
              <ChevronRight className="h-4 w-4 flex-none text-rc-ink3" aria-hidden="true" />
            </button>
            {head.note && <p className="text-xs text-rc-ink3">{head.note}</p>}
            </div>
            )}
          </section>

          {/* 2 and 3: where the money is, or its evolution: one at a time */}
          <div role="group" aria-label={tx('invPfViewLabel')} data-testid="portfolio-view" className="flex rounded-xl bg-rc-card2 p-1 text-sm font-semibold">
            {(['where', 'evolution'] as const).map((v) => (
              <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} className={`min-h-[44px] flex-1 rounded-lg px-3 ${view === v ? 'bg-rc-card text-rc-ink shadow-sm' : 'text-rc-ink2'}`}>
                {v === 'where' ? tx('invPfWhere') : tx('invEvoTitle')}
              </button>
            ))}
          </div>
          {view === 'where' && (
          <section className={`${CARD} space-y-3`} aria-labelledby="pf-where" data-testid="portfolio-where">
            <div className="flex items-baseline justify-between gap-2">
              <h2 id="pf-where" className="sr-only">{tx('invPfWhere')}</h2>
              {where.mode === 'positions' && <span className="text-xs text-rc-ink2">{tx('invPfWithin', { sub: where.sub })}</span>}
              {where.mode === 'groups' && !bySector && canPlan && (
                <button type="button" onClick={() => setPlanning(true)} className="min-h-[32px] text-sm font-semibold text-rc-accentInk">
                  {p.hasPlan ? tx('invPfPlanned') : tx('invPfDefinePlan')}
                </button>
              )}
            </div>
            {where.mode === 'groups' && sectors && (
              <div role="group" aria-label={tx('invSplitBy')} className="inline-flex rounded-full bg-rc-card2 p-0.5 text-xs font-semibold">
                {(['type', 'sector'] as const).map((v) => (
                  <button key={v} type="button" aria-pressed={whereBy === v} onClick={() => setWhereBy(v)} className={`min-h-[32px] rounded-full px-3 ${whereBy === v ? 'bg-rc-card text-rc-ink shadow-sm' : 'text-rc-ink2'}`}>
                    {v === 'type' ? tx('invByType') : tx('invBySector')}
                  </button>
                ))}
              </div>
            )}
            <div className="flex items-center gap-4">
              <PortfolioDonut parts={donut} center={bySector ? sectors!.center : where.center} sub={bySector ? sectors!.sub : where.sub} />
              <p className={MUTED}>
                {bySector
                  ? tx('invSectorWeight')
                  : where.mode === 'groups'
                  ? p.hasPlan ? tx('invPfBarNote') : tx('invPfTapType')
                  : tx('invAssetWeight')}
              </p>
            </div>
            {bySector ? (
              <div data-testid="portfolio-where-sector">
                {sectors!.rows.map((r, i) => (
                  <div key={r.key} className="space-y-1.5 border-b border-rc-line py-2.5 last:border-0">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className={`inline-flex items-center gap-2 font-semibold ${r.none ? 'text-rc-ink2' : 'text-rc-ink'}`}><span aria-hidden="true" className={`h-2.5 w-2.5 rounded-sm ${CLASS_FILL[sectorClass(r)]}`} style={{ opacity: SHADE_OPACITY[Math.min(sectorShade(i), SHADE_OPACITY.length - 1)] }} />{r.label}</span>
                      <span className="text-sm font-semibold tabular-nums text-rc-ink">{r.share}</span>
                    </span>
                    <span className="block h-2 rounded-full bg-rc-card2">
                      <span className={`block h-full rounded-full ${CLASS_FILL[sectorClass(r)]}`} style={{ width: `${r.barPct}%`, opacity: SHADE_OPACITY[Math.min(sectorShade(i), SHADE_OPACITY.length - 1)] }} />
                    </span>
                    <span className="block text-xs tabular-nums text-rc-ink3">{r.detail}</span>
                  </div>
                ))}
                {sectors!.notes.map((n) => <p key={n} className="pt-2 text-xs text-rc-ink3">{n}</p>)}
              </div>
            ) : where.mode === 'groups' ? (
              where.groups.map((g) => (
                <div key={g.id} className="space-y-1">
                  <div className="flex justify-between gap-2 rounded-lg bg-rc-card2 px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-rc-ink2">
                    <span>{g.label}</span>
                    <span className="normal-case tracking-normal tabular-nums">{g.share}</span>
                  </div>
                  {g.classes.map((c) => (
                    <button key={c.assetClass} type="button" onClick={() => setFilter(c.assetClass)} className="block w-full space-y-1.5 border-b border-rc-line py-2.5 text-left last:border-0">
                      <span className="flex items-baseline justify-between gap-2">
                        <span className="inline-flex items-center gap-2 font-semibold text-rc-ink"><span aria-hidden="true" className={`h-2.5 w-2.5 rounded-sm ${CLASS_FILL[c.assetClass]}`} />{c.label}</span>
                        <span className="text-sm font-semibold tabular-nums text-rc-ink">{c.share}</span>
                      </span>
                      <span className="relative block h-2 rounded-full bg-rc-card2">
                        <span className={`block h-full rounded-full ${CLASS_FILL[c.assetClass]}`} style={{ width: `${c.barPct}%` }} />
                        {c.markPct !== null && <span aria-hidden="true" className="absolute -bottom-0.5 -top-0.5 w-0.5 rounded bg-rc-ink" style={{ left: `calc(${Math.min(100, c.markPct)}% - 1px)` }} />}
                      </span>
                      <span className="flex items-center justify-between gap-2">
                        <span className="text-xs tabular-nums text-rc-ink3">{c.planNote}</span>
                        {c.status && <span className={`flex-none rounded-full px-2 py-0.5 text-[11px] font-semibold ${c.below ? 'bg-rc-accentSoft text-rc-accentInk' : 'bg-rc-card2 text-rc-ink2'}`}>{c.status}</span>}
                      </span>
                    </button>
                  ))}
                </div>
              ))
            ) : where.positions.length === 0 ? (
              <p className={MUTED}>{tx('invNothingToSplit')}</p>
            ) : (
              where.positions.map((x, i) => (
                <Link key={x.id} to={x.to} className="block space-y-1.5 border-b border-rc-line py-2.5 last:border-0">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="font-semibold text-rc-ink">{x.label}</span>
                    <span className="text-sm font-semibold tabular-nums text-rc-ink">{x.share}</span>
                  </span>
                  <span className="block h-2 rounded-full bg-rc-card2">
                    <span className={`block h-full rounded-full ${CLASS_FILL[filter as AssetClass]}`} style={{ width: `${x.barPct}%`, opacity: SHADE_OPACITY[Math.min(i, SHADE_OPACITY.length - 1)] }} />
                  </span>
                </Link>
              ))
            )}
          </section>
          )}
          </div>

          {view === 'evolution' && (
          <div className="min-w-0">
            <PortfolioEvolution scope={scope} assetClass={filter === 'all' ? undefined : (filter as AssetClass)} money={money} />
          </div>
          )}
          </div>

          {/* 4. Ativos */}
          <section className={`${CARD} space-y-1`} aria-labelledby="pf-assets" data-testid="portfolio-assets">
            <div className="flex items-baseline justify-between gap-2">
              <h2 id="pf-assets" className={BLOCK_TITLE}>{tx('invAssetsTitle')}</h2>
              <span className="text-xs text-rc-ink3">{tx('invByTypeLower')}</span>
            </div>
            {assets.length === 0 && <p className={`${MUTED} lg:hidden`}>{tx('invNoAssetsInType')}</p>}
            {table.groups.length === 0 && <p className={`${MUTED} hidden lg:block`}>{tx('invNoAssetsInType')}</p>}
            {/* P47 #20: the computer keeps the table to compare the assets side by side (asked on 15/12/2026); the phone, one line per asset */}
            {table.groups.length > 0 && (
              <div className="hidden overflow-x-auto lg:block" data-testid="portfolio-assets-table">
                <table className="w-full border-collapse text-sm tabular-nums">
                  <thead>
                    <tr>
                      {table.columns.map((c, i) => (
                        <th key={c} scope="col" className={`whitespace-nowrap px-2 py-2 text-xs font-semibold text-rc-ink3 ${i === 0 ? 'pl-0 text-left' : 'text-right'} ${i === table.columns.length - 1 ? 'pr-0' : ''}`}>{c}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {table.groups.map((g) => (
                      <Fragment key={g.assetClass}>
                        <tr className="bg-rc-card2 font-bold text-rc-ink">
                          <th scope="rowgroup" className="whitespace-nowrap rounded-l-lg px-2 py-2 text-left">
                            <span className="inline-flex items-center gap-2"><span aria-hidden="true" className={`h-2.5 w-2.5 rounded-sm ${CLASS_FILL[g.assetClass]}`} />{g.title} <span className="text-xs font-normal text-rc-ink3">{g.count}</span></span>
                          </th>
                          <td /><td /><td />
                          <td className={`px-2 py-2 text-right ${TONE[g.variation.tone]}`}>{g.variation.text}</td>
                          <td className={`px-2 py-2 text-right ${TONE[g.ret.tone]}`}>{g.ret.text}</td>
                          <td className="whitespace-nowrap px-2 py-2 text-right">{g.value}</td>
                          <td className={`px-2 py-2 text-right ${table.hasPlan ? '' : 'rounded-r-lg'}`}>{g.share}</td>
                          {table.hasPlan && (
                            <>
                              <td className="px-2 py-2 text-right">{g.planned ?? '–'}</td>
                              <td className="rounded-r-lg px-2 py-2 text-right">
                                {g.status && <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ${g.below ? 'bg-rc-accentSoft text-rc-accentInk' : 'bg-rc-card text-rc-ink2'}`}>{g.status}</span>}
                                {g.missing && <span className="mt-0.5 block whitespace-nowrap text-[11px] font-normal text-rc-ink3">{g.missing}</span>}
                                {g.above && <span className="mt-0.5 block whitespace-nowrap text-[11px] font-normal text-rc-ink3">{g.above}</span>}
                              </td>
                            </>
                          )}
                        </tr>
                        {g.rows.map((x) => (
                          <tr key={x.id} className="cursor-pointer border-b border-rc-line text-rc-ink last:border-0 hover:bg-rc-card2" onClick={() => navigate(x.to)}>
                            <td className="min-w-[170px] py-2.5 pl-0 pr-2 text-left">
                              <Link to={x.to} className="font-semibold text-rc-ink hover:underline" onClick={(e) => e.stopPropagation()}>{x.title}</Link>
                              {x.estimated && <span className="ml-1.5 rounded-full bg-rc-amberSoft px-1.5 text-[11px] font-semibold text-rc-amber">{tx('invEstimatedTag')}</span>}
                              {x.noQuote && <span className="ml-1.5 rounded-full bg-rc-amberSoft px-1.5 text-[11px] font-semibold text-rc-amber">{tx('invPfNoQuote')}</span>}
                              {x.staleQuote && <span className="ml-1.5 rounded-full bg-rc-amberSoft px-1.5 text-[11px] font-semibold text-rc-amber">{tx('invPfStaleQuote')}</span>}
                              {x.industry && <span className="block text-xs text-rc-ink3">{x.industry}</span>}
                              {x.sub && <span className="block text-xs text-rc-ink3">{x.sub}</span>}
                              {x.tax && <span className="block text-xs text-rc-ink3">{x.tax}</span>}
                              {x.equivalence && <span className="block text-xs tabular-nums text-rc-ink2">{x.equivalence}</span>}
                            </td>
                            <td className="px-2 py-2.5 text-right">{x.quantity}</td>
                            <td className="whitespace-nowrap px-2 py-2.5 text-right">{x.avgPrice}</td>
                            <td className="whitespace-nowrap px-2 py-2.5 text-right">{x.price}</td>
                            <td className={`px-2 py-2.5 text-right ${TONE[x.variation.tone]}`}>{x.variation.text}</td>
                            <td className={`px-2 py-2.5 text-right ${TONE[x.ret.tone]}`}>{x.ret.text}</td>
                            <td className="whitespace-nowrap px-2 py-2.5 text-right font-semibold">{x.value}</td>
                            <td className={`px-2 py-2.5 text-right ${table.hasPlan ? '' : 'pr-0'}`}>{x.share}</td>
                            {table.hasPlan && <><td className="px-2 py-2.5 text-right text-rc-ink3">–</td><td className="pr-0" /></>}
                          </tr>
                        ))}
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {assets.map((g) => (
              <div key={g.assetClass} className="lg:hidden">
                {/* P47 #20: the type once: its total only when it has two assets or more (with one, the asset says it) */}
                <p className="flex items-baseline justify-between gap-2 border-b border-rc-line pb-2 pt-3">
                  <span className="inline-flex items-center gap-2 font-bold text-rc-ink"><span aria-hidden="true" className={`h-2.5 w-2.5 rounded-sm ${CLASS_FILL[g.assetClass]}`} />{g.title}</span>
                  {g.positions.length > 1 && <span className="font-bold tabular-nums text-rc-ink">{g.value}</span>}
                </p>
                <ul>
                  {g.positions.map((x) => (
                    <li key={x.id}>
                      <Link to={x.to} className="flex min-h-[44px] items-center gap-3 border-b border-rc-line py-2.5 last:border-0">
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-1.5">
                            <span className="break-words font-semibold text-rc-ink">{x.title}</span>
                            {x.estimated && <span className="rounded-full bg-rc-amberSoft px-1.5 text-[11px] font-semibold text-rc-amber">{tx('invEstimatedTag')}</span>}
                            {x.noQuote && <span className="rounded-full bg-rc-amberSoft px-1.5 text-[11px] font-semibold text-rc-amber">{tx('invPfNoQuote')}</span>}
                            {x.staleQuote && <span className="rounded-full bg-rc-amberSoft px-1.5 text-[11px] font-semibold text-rc-amber">{tx('invPfStaleQuote')}</span>}
                          </span>
                          {x.industry && <span className="block break-words text-xs text-rc-ink3">{x.industry}</span>}
                        </span>
                        {/* the line of an asset: its name, its industry and its value; variation, return, rate and share in its detail */}
                        <span className="flex-none text-sm font-semibold tabular-nums text-rc-ink">{x.value}</span>
                        <ChevronRight className="h-4 w-4 flex-none text-rc-ink3" aria-hidden="true" />
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </section>
        </>
      )}

      {single && <PortfolioCheckCard accountId={single} />}

      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 px-1">
        {single ? (
          <button type="button" className={`${BTN_PRIMARY} min-h-[44px]`} onClick={() => setCreating(true)}>
            <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
            {invText(t, 'invNewPosition')}
          </button>
        ) : (
          <p className="text-xs text-rc-ink3">{tx('invPfChooseAccount')}</p>
        )}
      </div>

      {single && closed.length > 0 && (
        <details className={CARD}>
          <summary className="min-h-[44px] cursor-pointer py-3 text-sm font-medium text-rc-ink">{invText(t, 'invClosedTitle', { count: closed.length })}</summary>
          <ul className="divide-y divide-rc-line">
            {closed.map((c) => (
              <li key={c.id}>
                <Link to={investmentsPath(single, c.id)} className="flex min-h-[44px] items-center justify-between gap-3 py-2 text-sm text-rc-ink">
                  <span className="min-w-0 break-words">{c.ticker ?? c.name}</span>
                  <span className="shrink-0 text-xs text-rc-ink3">{invText(t, 'invClosedOn', { date: fmtDate(c.closedAt as string) })}</span>
                </Link>
              </li>
            ))}
          </ul>
        </details>
      )}

      {earningsOpen && <IncomeEarningsSheet householdId={householdId} money={money} onClose={() => setEarningsOpen(false)} />}
      {incomeOpen && <PortfolioIncomeSheet scope={scope} assetClass={filter === 'all' ? undefined : (filter as AssetClass)} money={money} onClose={() => setIncomeOpen(false)} />}

      {planning && <AllocationPlanDialog householdId={householdId} owner={owner} money={money} onClose={() => setPlanning(false)} />}
      {returnsOpen && <PortfolioReturnsDialog scope={scope} onClose={() => setReturnsOpen(false)} />}
      {darfPayment && <TransactionModal transaction={null} onClose={() => setDarfPayment(null)} defaultAccountId={null} defaultPaid={false} prefill={darfPayment} />}

      {creating && single && <NewPositionDialog accountId={single} goals={goals} onClose={() => setCreating(false)} />}
    </div>
  );
}
