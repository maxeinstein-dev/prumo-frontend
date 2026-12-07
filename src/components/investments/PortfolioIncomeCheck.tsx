import { useRef, useState } from 'react';
import { useCurrency } from '../../context/CurrencyContext';
import { useToastContext } from '../../context/ToastContext';
import { useLaunchPortfolioIncome, usePortfolioIncomeCheck } from '../../hooks/api/usePortfolio';
import { formatCurrency } from '../../utils/format';
import {
  incomeCheckScope,
  incomeSheetRows,
  incomeStrip,
  launchAllConfirmation,
  launchOutcome,
  type SheetRow,
} from '../../utils/portfolioIncomeCheck';
import { BTN_PRIMARY, BTN_SECONDARY, DialogShell } from '../people/ui';

const SECTION = 'space-y-2';
const SECTION_HEAD = 'flex items-baseline justify-between gap-2';
const SECTION_TITLE = 'text-xs font-semibold uppercase tracking-wide text-rc-ink3';

/**
 * P29 L11 (spec section 2): the strip over the Carteira, now joining the 45-day notice of L6 and the check against Open
 * Finance. "Conferir" opens the sheet: paid and not launched (each with "Lançar", and "Lançar todos" with a confirmation
 * list), launched and not seen at the bank, and bank texts that match no asset. Nothing is launched without a tap.
 */
export default function PortfolioIncomeCheck({ householdId, accountIds, notice }: { householdId?: string; accountIds: string[]; notice: string | null }) {
  const { baseCurrency } = useCurrency();
  const money = (cents: number) => formatCurrency(cents / 100, baseCurrency);
  const query = usePortfolioIncomeCheck(householdId);
  const scope = incomeCheckScope(query.data, accountIds);
  const strip = incomeStrip(scope, notice);
  const [open, setOpen] = useState(false);
  // The sheet stays open after the last launch, even when the strip has nothing left to say.
  if (!strip && !open) return null;

  return (
    <>
      {strip && (
      <div role="status" className="flex items-center justify-between gap-3 rounded-xl bg-rc-amberSoft px-3.5 py-2.5 text-sm font-semibold text-rc-amber" data-testid="portfolio-income-notice">
        <span>{strip.text}</span>
        {strip.canCheck && (
          <button type="button" onClick={() => setOpen(true)} className="min-h-[36px] flex-none rounded-full bg-rc-card px-3 text-sm font-semibold text-rc-ink">
            Conferir
          </button>
        )}
      </div>
      )}
      {open && scope && <IncomeCheckSheet householdId={householdId} scope={scope} money={money} onClose={() => setOpen(false)} />}
    </>
  );
}

function Rows({ rows, action }: { rows: SheetRow[]; action?: (row: SheetRow) => React.ReactNode }) {
  return (
    <ul className="divide-y divide-rc-line">
      {rows.map((r) => (
        <li key={r.id} className="flex min-h-[44px] items-center gap-3 py-2">
          <span className="min-w-0 flex-1">
            <span className="block break-words text-sm font-semibold text-rc-ink">{r.title}</span>
            <span className="block text-xs text-rc-ink2">{r.detail}</span>
          </span>
          <span className="flex-none text-sm font-semibold tabular-nums text-rc-ink">{r.amount}</span>
          {action?.(r)}
        </li>
      ))}
    </ul>
  );
}

function IncomeCheckSheet({
  householdId,
  scope,
  money,
  onClose,
}: {
  householdId?: string;
  scope: NonNullable<ReturnType<typeof incomeCheckScope>>;
  money: (cents: number) => string;
  onClose: () => void;
}) {
  const { success } = useToastContext();
  const launch = useLaunchPortfolioIncome(householdId);
  const sending = useRef(false);
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState<{ tone: 'success' | 'warning' | 'error'; text: string } | null>(null);
  const rows = incomeSheetRows(scope, money);
  const all = launchAllConfirmation(scope, money);

  const run = async (ids: string[]) => {
    if (sending.current || ids.length === 0) return;
    sending.current = true;
    try {
      const answer = await launch.mutateAsync(ids);
      const outcome = launchOutcome(answer, scope);
      if (outcome.tone === 'success') success(outcome.text);
      setMessage(outcome.tone === 'success' ? null : outcome);
      setConfirming(false);
    } catch {
      setMessage({ tone: 'error', text: 'Não deu para lançar. Tente de novo.' });
    } finally {
      sending.current = false;
    }
  };

  const nothing = rows.missing.length === 0 && rows.unseen.length === 0 && rows.unrecognized.length === 0;

  return (
    <DialogShell open onClose={onClose} canClose={!launch.isPending} titleId="income-check-title" title={confirming ? all.title : 'Conferir proventos'} widthClass="max-w-md">
      <div className="space-y-4" data-testid="income-check-sheet">
        {message && (
          <p role={message.tone === 'error' ? 'alert' : 'status'} className={`rounded-xl px-3 py-2 text-sm ${message.tone === 'error' ? 'bg-rc-redSoft text-rc-red' : 'bg-rc-amberSoft text-rc-amber'}`}>
            {message.text}
          </p>
        )}

        {confirming ? (
          <section className={SECTION} aria-label="O que vai ser lançado">
            <ul className="divide-y divide-rc-line" data-testid="income-launch-all-list">
              {all.lines.map((l) => (
                <li key={l.id} className="flex min-h-[44px] items-center justify-between gap-3 py-2 text-sm">
                  <span className="min-w-0">
                    <span className="block break-words font-semibold text-rc-ink">{l.title}</span>
                    <span className="block text-xs text-rc-ink2">pago em {l.date}</span>
                  </span>
                  <span className="flex-none font-semibold tabular-nums text-rc-ink">{l.amount}</span>
                </li>
              ))}
              <li className="flex min-h-[44px] items-center justify-between gap-3 py-2 text-sm font-bold text-rc-ink">
                <span>Total</span>
                <span className="tabular-nums">{all.total}</span>
              </li>
            </ul>
            <p className="text-xs text-rc-ink3">Cada um vira um provento da posição, com a data e o valor do banco. O que já tiver sido lançado por outro caminho sai da lista.</p>
            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <button type="button" className={BTN_SECONDARY} disabled={launch.isPending} onClick={() => setConfirming(false)}>Voltar</button>
              <button type="button" className={BTN_PRIMARY} disabled={launch.isPending} onClick={() => void run(all.ids)}>
                {launch.isPending ? 'Lançando…' : 'Confirmar'}
              </button>
            </div>
          </section>
        ) : (
          <>
            {scope.blocked.map((b) => (
              <p key={b} role="alert" className="text-sm text-rc-red">{b}</p>
            ))}
            {nothing && <p className="text-sm text-rc-ink2">Tudo conferido: nada pago e não lançado nos últimos 90 dias.</p>}

            {rows.missing.length > 0 && (
              <section className={SECTION} aria-labelledby="ic-missing">
                <div className={SECTION_HEAD}>
                  <h3 id="ic-missing" className={SECTION_TITLE}>Pagos e não lançados</h3>
                  <span className="text-xs text-rc-ink3">últimos 90 dias</span>
                </div>
                <Rows
                  rows={rows.missing}
                  action={(r) => (
                    <button type="button" className={`${BTN_PRIMARY} flex-none`} disabled={launch.isPending} onClick={() => void run([r.id])} aria-label={`Lançar ${r.title} de ${r.amount}`}>
                      Lançar
                    </button>
                  )}
                />
                {rows.missing.length > 1 && (
                  <button type="button" className={`${BTN_SECONDARY} w-full`} disabled={launch.isPending} onClick={() => { setMessage(null); setConfirming(true); }}>
                    Lançar todos
                  </button>
                )}
              </section>
            )}

            {rows.unseen.length > 0 && (
              <section className={SECTION} aria-labelledby="ic-unseen">
                <h3 id="ic-unseen" className={SECTION_TITLE}>Lançados e não vistos no banco</h3>
                <Rows rows={rows.unseen} />
              </section>
            )}

            {rows.unrecognized.length > 0 && (
              <section className={SECTION} aria-labelledby="ic-unknown">
                <h3 id="ic-unknown" className={SECTION_TITLE}>Não reconhecidos</h3>
                <Rows rows={rows.unrecognized} />
                <p className="text-xs text-rc-ink3">O texto do banco não casa com nenhum ativo da conta. Lance à mão na posição, se for o caso.</p>
              </section>
            )}

            <p className="text-xs text-rc-ink3">Vem do Open Finance. Nada é lançado sem o seu toque.</p>
          </>
        )}
      </div>
    </DialogShell>
  );
}
