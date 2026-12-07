import { useEffect, useState } from 'react';
import { useContribution } from '../../hooks/api/usePortfolio';
import { amountCents, amountInput, contributionView } from '../../utils/portfolio';
import { ERROR_CLS, INPUT_CLS } from '../people/ui';

const BLOCK_TITLE = 'text-xs font-semibold uppercase tracking-wide text-rc-ink3';
/** Wait this long after the last key before asking the server for a new split. */
const TYPING_PAUSE_MS = 400;

/**
 * "Quanto comprar" in the "Alocação planejada" sheet (P29 L16a, spec section 7): the contribution of the month, filled in
 * from the Investimentos budget, and how to split it among the types to come closer to the plan. The server computes the
 * split; this only shows it. It follows the user's plan and ratings; it is not advice.
 */
export default function ContributionSection({ householdId, owner, money }: { householdId?: string; owner?: string; money: (cents: number) => string }) {
  const [text, setText] = useState<string | null>(null);
  const [asked, setAsked] = useState<number | undefined>(undefined);
  const typed = text === null ? undefined : amountCents(text);
  const query = useContribution({ householdId, owner }, asked);

  // The first answer brings the budget: it fills the field once.
  useEffect(() => {
    if (text === null && query.data) setText(amountInput(query.data.amountCents));
  }, [query.data, text]);

  useEffect(() => {
    if (typed === undefined || typed === null) return;
    const id = setTimeout(() => setAsked(typed), TYPING_PAUSE_MS);
    return () => clearTimeout(id);
  }, [typed]);

  const d = query.data;
  const v = d ? contributionView(d, money) : null;
  return (
    <section className="space-y-3" aria-labelledby="pf-contribution">
      <h3 id="pf-contribution" className={BLOCK_TITLE}>Quanto comprar</h3>
      {!v ? (
        <p role="status" className="text-sm text-rc-ink2">{query.isError ? 'Não deu para calcular agora.' : 'Calculando…'}</p>
      ) : v.empty ? (
        <p className="text-sm text-rc-ink2">{v.empty}</p>
      ) : (
        <>
          <label htmlFor="pf-contribution-amount" className="block text-sm font-medium text-rc-ink">Vou aportar este mês</label>
          <span className="flex items-center gap-2">
            <span className="text-sm text-rc-ink2">R$</span>
            <input
              id="pf-contribution-amount"
              inputMode="decimal"
              autoComplete="off"
              className={`${INPUT_CLS} min-w-0 text-right tabular-nums`}
              value={text ?? ''}
              aria-invalid={typed === null}
              aria-describedby="pf-contribution-budget"
              onChange={(e) => setText(e.target.value)}
            />
          </span>
          {typed === null ? (
            <p role="alert" className={ERROR_CLS}>Use um valor em reais, como 1.000,00.</p>
          ) : (
            <p id="pf-contribution-budget" className="text-xs text-rc-ink3">{v.budget}</p>
          )}
          <ul className={`divide-y divide-rc-line ${query.isFetching ? 'opacity-60' : ''}`} aria-busy={query.isFetching}>
            {v.rows.map((r) => (
              <li key={r.key} className="py-2">
                <div className="flex items-start justify-between gap-3">
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-rc-ink">{r.label}</span>
                    <span className="block text-xs tabular-nums text-rc-ink3">{r.line}</span>
                    {r.detail && <span className="block text-xs text-rc-ink2">{r.detail}</span>}
                  </span>
                  <span className="flex-none text-sm font-semibold tabular-nums text-rc-ink">{r.amount}</span>
                </div>
                {r.assets.length > 0 && (
                  <ul className="mt-1 space-y-1 border-l border-rc-line pl-3">
                    {r.assets.map((a) => (
                      <li key={a.key} className="flex items-start justify-between gap-3">
                        <span className="min-w-0">
                          <span className="block text-sm text-rc-ink">{a.title}</span>
                          <span className="block text-xs text-rc-ink3">{a.detail}</span>
                        </span>
                        <span className="flex-none text-sm tabular-nums text-rc-ink">{a.amount}</span>
                      </li>
                    ))}
                  </ul>
                )}
                {r.leftover && <p className="mt-1 text-xs text-rc-ink3">{r.leftover}</p>}
              </li>
            ))}
          </ul>
          <p className="text-xs text-rc-ink3">{v.note}</p>
        </>
      )}
    </section>
  );
}
