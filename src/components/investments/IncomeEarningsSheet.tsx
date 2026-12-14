import { useMemo, useState } from 'react';
import { useInvestTx } from '../../utils/investTexts';
import { useIncomeSummary } from '../../hooks/api/usePortfolio';
import { INCOME_SUMMARY_DEFAULT, INCOME_SUMMARY_PERIODS, incomeSummaryFrom, incomeSummaryView, type IncomeSummaryData } from '../../utils/incomeSummary';
import { DialogShell } from '../people/ui';

const BLOCK_TITLE = 'text-xs font-semibold uppercase tracking-wide text-rc-ink3';
const ASSET_COLOR = 'bg-[#00b894] dark:bg-[#00a888]';
const ACCOUNT_COLOR = 'bg-[#257de0] dark:bg-[#4a95e8]';

const todayKey = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/**
 * Proventos e rendimentos: the sheet the carteira opens to show how much came in over the last 3, 6 or 12 months. Three
 * blocks: the total with the month-by-month bars (assets and account apart), the ranking by asset, and the detail of
 * the month touched. Numbers come from GET /investments/income.
 */
export default function IncomeEarningsSheet({ householdId, money, onClose }: { householdId?: string; money: (cents: number) => string; onClose: () => void }) {
  const tx = useInvestTx();
  const [months, setMonths] = useState<number>(INCOME_SUMMARY_DEFAULT);
  const [sel, setSel] = useState<string | null>(null);
  const from = useMemo(() => incomeSummaryFrom(todayKey(), months), [months]);
  const query = useIncomeSummary({ householdId, from, months });

  return (
    <DialogShell open onClose={onClose} canClose titleId="pf-earn-title" title={tx('invEarnTitle')} widthClass="max-w-2xl">
      <div className="space-y-5" data-testid="earnings">
        <div role="group" aria-label={tx('invEarnPeriod')} className="flex gap-2">
          {INCOME_SUMMARY_PERIODS.map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={months === n}
              onClick={() => { setMonths(n); setSel(null); }}
              className={`min-h-[36px] flex-none rounded-full px-3 text-xs font-semibold ${months === n ? 'bg-rc-accentSoft text-rc-accentInk' : 'bg-rc-card2 text-rc-ink2'}`}
            >
              {tx('invEarnPeriodN', { n })}
            </button>
          ))}
        </div>
        {query.isLoading ? (
          <p role="status" className="text-sm text-rc-ink2">{tx('invEarnLoading')}</p>
        ) : query.isError || !query.data ? (
          <p className="text-sm text-rc-ink2">{tx('invEarnLoadFail')}</p>
        ) : (
          <Body data={query.data} sel={sel} onSelect={setSel} money={money} />
        )}
      </div>
    </DialogShell>
  );
}

function Body({ data, sel, onSelect, money }: { data: IncomeSummaryData; sel: string | null; onSelect: (m: string) => void; money: (cents: number) => string }) {
  const tx = useInvestTx();
  const v = incomeSummaryView(data, sel, money);
  const every = Math.ceil(v.bars.length / 12);
  return (
    <>
      <section className="space-y-3" aria-labelledby="pf-earn-months">
        <h3 id="pf-earn-months" className={BLOCK_TITLE}>{tx('invEarnTotalIn', { n: data.months })}</h3>
        <div>
          <p className="text-3xl font-bold tabular-nums text-rc-ink" data-testid="earnings-total">{v.total}</p>
          <p className="text-xs tabular-nums text-rc-ink2">{tx('invEarnAverage', { amount: v.average })}</p>
        </div>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-rc-ink2">
          <li className="flex items-center gap-1.5"><span aria-hidden="true" className={`h-2.5 w-2.5 rounded-sm ${ASSET_COLOR}`} />{tx('invEarnAssets')} <span className="font-semibold tabular-nums text-rc-ink">{v.assets}</span></li>
          <li className="flex items-center gap-1.5"><span aria-hidden="true" className={`h-2.5 w-2.5 rounded-sm ${ACCOUNT_COLOR}`} />{tx('invEarnAccounts')} <span className="font-semibold tabular-nums text-rc-ink">{v.account}</span></li>
        </ul>
        {v.empty ? (
          <p className="text-sm text-rc-ink2">{tx('invEarnNone')}</p>
        ) : (
          <div className="flex h-36 items-end gap-1" data-testid="earnings-bars">
            {v.bars.map((b, i) => (
              <button
                key={b.month}
                type="button"
                aria-pressed={b.selected}
                aria-label={`${b.title}: ${money(b.totalCents)}`}
                title={b.title}
                onClick={() => onSelect(b.month)}
                className={`flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1 rounded-md ${b.selected ? 'bg-rc-card2' : ''}`}
              >
                <span className="flex w-full flex-1 items-end justify-center">
                  <span className="flex w-3/5 max-w-[22px] flex-col justify-end overflow-hidden rounded-t" style={{ height: `${b.assetsPct + b.accountPct}%`, minHeight: b.assetsPct + b.accountPct > 0 ? 2 : 0 }}>
                    <span className={`block ${ACCOUNT_COLOR}`} style={{ flexGrow: b.accountPct }} />
                    <span className={`block ${ASSET_COLOR}`} style={{ flexGrow: b.assetsPct }} />
                  </span>
                </span>
                <span className={`text-[10px] ${b.selected ? 'font-semibold text-rc-ink' : 'text-rc-ink3'}`}>{(v.bars.length - 1 - i) % every === 0 ? b.label : ' '}</span>
              </button>
            ))}
          </div>
        )}
      </section>

      {!v.empty && (
        <section className="space-y-2 border-t border-rc-line pt-4" aria-labelledby="pf-earn-rank" data-testid="earnings-ranking">
          <h3 id="pf-earn-rank" className={BLOCK_TITLE}>{tx('invEarnRanking')}</h3>
          <ul className="divide-y divide-rc-line">
            {v.ranking.map((r) => (
              <li key={`${r.kind}-${r.label}`} className="space-y-1 py-2">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="min-w-0 text-sm text-rc-ink">
                    <span className="font-semibold">{r.label}</span>
                    {r.name && <span className="text-rc-ink2"> · {r.name}</span>}
                    {r.kind === 'account' && <span className="ml-1.5 rounded-full bg-rc-card2 px-1.5 py-0.5 text-[10px] font-semibold text-rc-ink2">{tx('invEarnAccountTag')}</span>}
                  </span>
                  <span className="flex-none text-sm font-semibold tabular-nums text-rc-ink">{r.amount}</span>
                </div>
                <span className="block h-1.5 overflow-hidden rounded-full bg-rc-card2" aria-hidden="true">
                  <span className={`block h-full rounded-full ${r.kind === 'account' ? ACCOUNT_COLOR : ASSET_COLOR}`} style={{ width: `${r.barPct}%` }} />
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {v.detail && !v.empty && (
        <section className="space-y-2 border-t border-rc-line pt-4" aria-live="polite" aria-labelledby="pf-earn-detail" data-testid="earnings-detail">
          <div className="flex items-baseline justify-between gap-2">
            <h3 id="pf-earn-detail" className={BLOCK_TITLE}>{v.detail.title}</h3>
            <span className="text-sm font-semibold tabular-nums text-rc-ink">{v.detail.total}</span>
          </div>
          {v.detail.empty ? (
            <p className="text-sm text-rc-ink2">{v.detail.empty}</p>
          ) : (
            <>
              <DetailGroup title={tx('invEarnAssets')} rows={v.detail.assets.map((a) => ({ key: a.label, label: a.label, sub: a.name, amount: a.amount }))} />
              <DetailGroup title={tx('invEarnAccounts')} rows={v.detail.accounts.map((a) => ({ key: a.label, label: a.label, sub: null, amount: a.amount }))} />
            </>
          )}
        </section>
      )}
    </>
  );
}

function DetailGroup({ title, rows }: { title: string; rows: Array<{ key: string; label: string; sub: string | null; amount: string }> }) {
  if (rows.length === 0) return null;
  return (
    <div>
      <p className="text-xs text-rc-ink3">{title}</p>
      <ul className="divide-y divide-rc-line">
        {rows.map((r) => (
          <li key={r.key} className="flex min-h-[36px] items-center justify-between gap-2 text-sm">
            <span className="text-rc-ink">{r.label}{r.sub && <span className="text-rc-ink2"> · {r.sub}</span>}</span>
            <span className="tabular-nums text-rc-ink2">{r.amount}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
