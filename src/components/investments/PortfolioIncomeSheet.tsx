import { useInvestTx } from '../../utils/investTexts';
import { useState } from 'react';
import { usePortfolioIncome, type PortfolioScope } from '../../hooks/api/usePortfolio';
import {
  incomeBars,
  incomeFooter,
  incomeMap,
  incomeNote,
  incomePeriodOptions,
  incomeReadout,
  DEFAULT_PERIOD,
  type AssetClass,
} from '../../utils/portfolio';
import { DialogShell } from '../people/ui';

const BLOCK_TITLE = 'text-xs font-semibold uppercase tracking-wide text-rc-ink3';
/** The colour of each type, as in the donut; the map mixes it with the card by the size of the value. */
const CLASS_HEX: Record<AssetClass, string> = {
  TREASURY: '#257de0',
  FIXED_INCOME: '#f47230',
  REAL_ESTATE_FUND: '#00b894',
  STOCK: '#6a4ce2',
  OTHER: '#8a8f98',
  ETF: '#0e8fa8',
  BDR: '#c4388c',
  CRYPTO: '#b7791f',
};

/**
 * Proventos (P29 L13, specs/investimentos-carteira-fase2.md section 4): the sheet the line "Proventos em 12 meses" opens.
 * Bars month by month (one colour; touching a bar shows the month and who paid) and the map of the last 12 months, the
 * value in R$ in each cell. Same type filter as the screen; the periods of the Evolution that have months. Numbers come
 * from GET /investments/portfolio/income.
 */
export default function PortfolioIncomeSheet({
  scope,
  assetClass,
  money,
  onClose,
}: {
  scope: PortfolioScope;
  assetClass?: AssetClass;
  money: (cents: number) => string;
  onClose: () => void;
}) {
  const tx = useInvestTx();
  const [period, setPeriod] = useState(DEFAULT_PERIOD);
  const [sel, setSel] = useState<number | null>(null);
  const query = usePortfolioIncome({ ...scope, assetClass, period });
  const d = query.data;

  return (
    <DialogShell open onClose={onClose} canClose titleId="pf-income-title" title={tx('invIncomeWord')} widthClass="max-w-2xl">
      <div className="space-y-5" data-testid="portfolio-income">
        <section className="space-y-3" aria-labelledby="pf-income-months">
          <div className="flex items-baseline justify-between gap-2">
            <h3 id="pf-income-months" className={BLOCK_TITLE}>{tx('invIncMonthsTitle')}</h3>
          </div>
          <div role="group" aria-label={tx('invEvoPeriod')} className="-mx-1 flex gap-2 overflow-x-auto px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {incomePeriodOptions().map((o) => (
              <button
                key={o.value}
                type="button"
                aria-pressed={period === o.value}
                onClick={() => { setPeriod(o.value); setSel(null); }}
                className={`min-h-[32px] flex-none rounded-full px-3 text-xs font-semibold ${period === o.value ? 'bg-rc-accentSoft text-rc-accentInk' : 'bg-rc-card2 text-rc-ink2'}`}
              >
                {o.label}
              </button>
            ))}
          </div>
          {query.isLoading ? (
            <p role="status" className="text-sm text-rc-ink2">Carregando…</p>
          ) : query.isError || !d ? (
            <p className="text-sm text-rc-ink2">{tx('invIncLoadFail')}</p>
          ) : d.months.length === 0 ? (
            <p className="text-sm text-rc-ink2">{tx('invEvoNoPosition')}</p>
          ) : (
            <MonthBars data={d} sel={sel} onSelect={setSel} money={money} />
          )}
        </section>

        {d && (
          <section className="space-y-2 border-t border-rc-line pt-4" aria-labelledby="pf-income-map">
            <h3 id="pf-income-map" className={BLOCK_TITLE}>{tx('invIncomeMapTitle')}</h3>
            <IncomeMap data={d} money={money} />
          </section>
        )}
      </div>
    </DialogShell>
  );
}

function MonthBars({ data, sel, onSelect, money }: { data: NonNullable<ReturnType<typeof usePortfolioIncome>['data']>; sel: number | null; onSelect: (i: number) => void; money: (cents: number) => string }) {
  const tx = useInvestTx();
  const { bars, chosen } = incomeBars(data, sel);
  const r = incomeReadout(data, chosen, money);
  const note = incomeNote(data);
  const every = Math.ceil(bars.length / 12);
  return (
    <>
      <div className="flex h-36 items-end gap-1" data-testid="portfolio-income-bars">
        {bars.map((b, i) => (
          <button
            key={b.month}
            type="button"
            aria-pressed={b.selected}
            aria-label={`${b.title}: ${money(data.months[i]!.totalCents)}`}
            title={b.title}
            onClick={() => onSelect(i)}
            onMouseEnter={() => onSelect(i)}
            className={`flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1 rounded-md ${b.selected ? 'bg-rc-card2' : ''}`}
          >
            <span className="flex w-full flex-1 items-end justify-center">
              <span className="block w-3/5 max-w-[22px] rounded-t bg-[#00b894] dark:bg-[#00a888]" style={{ height: `${b.heightPct}%`, minHeight: b.heightPct > 0 ? 2 : 0 }} />
            </span>
            <span className={`text-[10px] ${b.selected ? 'font-semibold text-rc-ink' : 'text-rc-ink3'}`}>{(bars.length - 1 - i) % every === 0 ? b.label : ' '}</span>
          </button>
        ))}
      </div>
      {r && (
        <div className="border-t border-rc-line pt-2" aria-live="polite" data-testid="portfolio-income-readout">
          <div className="flex min-h-[36px] items-center justify-between gap-2">
            <span className="text-sm font-semibold text-rc-ink">{r.title} <span className="text-xs font-normal text-rc-ink3">{tx('invWhoPaid')}</span></span>
            <span className="text-sm font-semibold tabular-nums text-rc-ink">{r.total}</span>
          </div>
          {r.empty ? (
            <p className="text-sm text-rc-ink2">{r.empty}</p>
          ) : (
            <ul className="divide-y divide-rc-line">
              {r.payers.map((p) => (
                <li key={p.label} className="flex min-h-[36px] items-center justify-between gap-2 text-sm">
                  <span className="text-rc-ink">{p.label}</span>
                  <span className="tabular-nums text-rc-ink2">{p.amount}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <p className="text-xs tabular-nums text-rc-ink3">{incomeFooter(data, money)}</p>
      {note && <p className="text-xs text-rc-ink3">{note}</p>}
    </>
  );
}

function IncomeMap({ data, money }: { data: NonNullable<ReturnType<typeof usePortfolioIncome>['data']>; money: (cents: number) => string }) {
  const tx = useInvestTx();
  const m = incomeMap(data, money);
  if (m.empty) return <p className="text-sm text-rc-ink2">{m.empty}</p>;
  return (
    <>
      <div className="overflow-x-auto" data-testid="portfolio-income-map">
        <table className="border-separate border-spacing-[3px] text-[11px] tabular-nums">
          <thead>
            <tr>
              <th scope="col" className="sticky left-0 z-10 bg-rc-card py-1.5 pr-2 text-left font-semibold text-rc-ink3">{tx('invColAsset')}</th>
              {m.columns.map((c, i) => <th key={`${c}-${i}`} scope="col" className="px-1 py-1.5 text-center font-semibold text-rc-ink3">{c}</th>)}
            </tr>
          </thead>
          <tbody>
            {m.rows.map((r) => (
              <tr key={r.id}>
                <th scope="row" className="sticky left-0 z-10 whitespace-nowrap bg-rc-card py-1.5 pr-2 text-left font-bold text-rc-ink">{r.label}</th>
                {r.cells.map((c, i) => (
                  <td
                    key={i}
                    title={c.title}
                    className="min-w-[44px] whitespace-nowrap rounded-md px-1.5 py-1.5 text-center text-rc-ink"
                    style={c.text ? { backgroundColor: `color-mix(in oklab, ${CLASS_HEX[r.assetClass]} ${Math.round(18 + c.pct * 0.6)}%, transparent)` } : undefined}
                  >
                    {c.text}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-rc-ink3">{tx('invIncValuesNote')}</p>
    </>
  );
}
