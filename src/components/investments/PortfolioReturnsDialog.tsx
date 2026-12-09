import { useInvestTx } from '../../utils/investTexts';
import { usePortfolioBenchmarks, type PortfolioScope } from '../../hooks/api/usePortfolio';
import { returnsSheet, type CompareRow, type Tone } from '../../utils/portfolio';
import { DialogShell } from '../people/ui';

const BLOCK_TITLE = 'text-xs font-semibold uppercase tracking-wide text-rc-ink3';
const TONE: Record<Tone, string> = { up: 'text-rc-green', down: 'text-rc-red', flat: 'text-rc-ink' };

function Compare({ row }: { row: CompareRow }) {
  return (
    <li className="space-y-1.5 py-2.5" data-testid={`returns-row-${row.id}`}>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-sm font-semibold text-rc-ink">{row.title}</span>
        <span className={`text-sm font-bold tabular-nums ${TONE[row.tone]}`}>{row.amount}</span>
      </div>
      <div className="space-y-1" aria-hidden="true">
        <div className="h-1.5 rounded-full bg-rc-card2"><div className="h-1.5 rounded-full bg-[#257de0] dark:bg-[#338ced]" style={{ width: `${row.bars.mine}%` }} /></div>
        <div className="h-1.5 rounded-full bg-rc-card2"><div className="h-1.5 rounded-full bg-rc-ink3" style={{ width: `${row.bars.index}%` }} /></div>
      </div>
      <div className="flex items-baseline justify-between gap-3 text-xs text-rc-ink2">
        <span>{row.index}</span>
        <span className="tabular-nums">{row.relation}</span>
      </div>
    </li>
  );
}

/**
 * The "Rentabilidade" sheet of the Carteira (P29 L14): the portfolio against the CDI for 12 months and since the start, by
 * type (stocks against the IBOV), and the annualized return. Every number comes from GET /investments/portfolio/benchmarks.
 */
export default function PortfolioReturnsDialog({ scope, onClose }: { scope: PortfolioScope; onClose: () => void }) {
  const tx = useInvestTx();
  const query = usePortfolioBenchmarks(scope);
  const sheet = query.data ? returnsSheet(query.data) : null;
  return (
    <DialogShell open onClose={onClose} canClose titleId="returns-title" title="Rentabilidade" widthClass="max-w-md">
      {!sheet ? (
        <p role="status" className="text-sm text-rc-ink2">{query.isError ? tx('invReturnsLoadFail') : tx('invLoadingDots')}</p>
      ) : (
        <div className="space-y-5" data-testid="portfolio-returns">
          <section aria-labelledby="ret-cdi">
            <h3 id="ret-cdi" className={BLOCK_TITLE}>Carteira contra o CDI</h3>
            {sheet.total.length === 0 ? (
              <p className="pt-2 text-sm text-rc-ink2">{tx('invReturnsNoMonth')}</p>
            ) : (
              <ul className="divide-y divide-rc-line">{sheet.total.map((r) => <Compare key={r.id} row={r} />)}</ul>
            )}
          </section>
          {sheet.byClass.length > 0 && (
            <section aria-labelledby="ret-class">
              <h3 id="ret-class" className={BLOCK_TITLE}>Por tipo · 12 meses</h3>
              <ul className="divide-y divide-rc-line">{sheet.byClass.map((r) => <Compare key={r.id} row={r} />)}</ul>
            </section>
          )}
          <section aria-labelledby="ret-year">
            <h3 id="ret-year" className={BLOCK_TITLE}>Anualizada</h3>
            <div className="flex min-h-[44px] items-center justify-between gap-3 py-2">
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-rc-ink">{sheet.annual.title}</span>
                <span className="block text-xs text-rc-ink2">{sheet.annual.detail}</span>
              </span>
              <span className={`flex-none text-sm font-semibold tabular-nums ${TONE[sheet.annual.tone]}`}>{sheet.annual.amount}</span>
            </div>
          </section>
          {sheet.notes.map((n) => <p key={n} className="text-xs text-rc-ink3">{n}</p>)}
        </div>
      )}
    </DialogShell>
  );
}
