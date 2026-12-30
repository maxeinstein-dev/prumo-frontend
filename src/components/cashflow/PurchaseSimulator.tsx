import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { useDialogFocus } from '../../hooks/useDialogFocus';
import { ChevronDown, X } from 'lucide-react';
import CategoryCombobox from '../CategoryCombobox';
import MoneyInput from '../MoneyInput';
import { moneyPlaceholder } from '../../utils/moneyField';
import { useAccounts } from '../../hooks/api/useAccounts';
import { usePurchaseSimulation } from '../../hooks/api/usePurchaseSimulation';
import { useBackLayer } from '../../hooks/useBackLayer';
import { useDefaultHousehold } from '../../hooks/useDefaultHousehold';
import { AccountType } from '../../constants/accountTypes';
import { getCategoryDisplayName, TransactionType, type CustomCategoryInfo } from '../../lib/enums';
import { useCategories } from '../../hooks/api/useCategories';
import { useI18n } from '../../context/I18nContext';
import { purchaseSimulatorText, type PurchaseSimulatorTextKey } from '../../utils/purchaseSimulatorTexts';
import { formatCurrency } from '../../utils/format';
import { getErrorMessage } from '../../utils/apiError';
import {
  INSTALLMENT_SHORTCUTS,
  MAX_INSTALLMENTS,
  SIMULATOR_ERRORS,
  ceilingRows,
  comparisonView,
  installmentsTotal,
  simulationRequest,
  simulationRows,
  simulationSummary,
  type CeilingCell,
  type PurchaseSimulation,
  type SimulatorError,
} from '../../utils/purchaseSimulation';

interface PurchaseSimulatorProps {
  open: boolean;
  onClose: () => void;
  currency: string;
}

const FIELD = 'min-h-[44px] w-full rounded-xl border border-rc-line bg-rc-card2 px-3 text-base text-rc-ink placeholder:text-rc-ink2';
const LABEL = 'mb-1 block text-sm font-medium text-rc-ink';

/** The errors about a field behind "Mais opções": it opens so the field can be seen. */
const MORE_ERRORS: readonly SimulatorError[] = ['ownShare', 'downPayment', 'cashback', 'yieldCdi'];

/** A row that opens what is under it. The content stays mounted, so a typed field is never lost. */
function Disclosure({ label, open, onToggle, testId, children }: { label: string; open: boolean; onToggle: () => void; testId: string; children: ReactNode }) {
  const id = useId();
  return (
    <div>
      <button type="button" onClick={onToggle} aria-expanded={open} aria-controls={id} className="flex min-h-[44px] w-full items-center justify-between gap-2 text-sm font-semibold text-rc-ink" data-testid={testId}>
        {label}
        <ChevronDown className={`h-4 w-4 flex-none transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      <div id={id} hidden={!open}>{children}</div>
    </div>
  );
}

function CeilingValue({ cell }: { cell: CeilingCell | null }) {
  if (!cell) return <>—</>;
  return (
    <>
      <span className={`block font-semibold ${cell.over ? 'text-rc-red' : 'text-rc-ink'}`}>{cell.text}</span>
      <span className="block text-xs text-rc-ink2">{cell.month}</span>
    </>
  );
}

/**
 * "Simular compra" (P20): is it better to pay at once or in installments, does it fit, and how the coming months look.
 * Nothing is saved; every number comes from POST /dashboard/purchase-simulation. Full screen on the phone, a centered
 * window from 768 px up.
 */
export default function PurchaseSimulator({ open, onClose, currency }: PurchaseSimulatorProps) {
  const { householdId } = useDefaultHousehold();
  const accountsQuery = useAccounts({ householdId: householdId ?? '' });
  const simulation = usePurchaseSimulation();
  const titleId = useId();
  const [cashPrice, setCashPrice] = useState('');
  const [installmentAmount, setInstallmentAmount] = useState('');
  const [downPayment, setDownPayment] = useState('');
  const [cashback, setCashback] = useState('');
  const [yieldCdi, setYieldCdi] = useState('');
  const [moreOpen, setMoreOpen] = useState(false);
  const [mathOpen, setMathOpen] = useState(false);
  const [monthsOpen, setMonthsOpen] = useState(false);
  const [installments, setInstallments] = useState('12');
  const [accountId, setAccountId] = useState('');
  const [categoryName, setCategoryName] = useState('');
  const [firstMonth, setFirstMonth] = useState('');
  const [ownShare, setOwnShare] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  useBackLayer(open, onClose);
  const panelRef = useRef<HTMLDivElement>(null);
  useDialogFocus(open, panelRef, onClose);

  const accounts = useMemo(
    () => (accountsQuery.data?.accounts ?? []).filter((a) => a.id && a.type !== AccountType.INVESTMENT && (a as { isActive?: boolean }).isActive !== false),
    [accountsQuery.data],
  );
  const money = (value: number): string => formatCurrency(value, currency);
  // In the table the column headings carry the unit, so the cells drop the currency symbol to fit a phone
  const plain = (value: number): string => money(value).replace(/[^\d.,\-−]/g, '');
  const result: PurchaseSimulation | undefined = simulation.data;
  const rows = useMemo(() => (result ? simulationRows(result) : []), [result]);
  const { t } = useI18n();
  const tx = (key: PurchaseSimulatorTextKey, vars?: Record<string, string | number>) => purchaseSimulatorText(t, key, vars);
  const categoriesQuery = useCategories({ householdId: householdId ?? '' });
  const customCategories = useMemo(() => (categoriesQuery.data ?? []).filter((c) => !c.isSystem), [categoriesQuery.data]);
  // The overrun lines name the category as the screens do (a custom one by its name, never the internal id)
  const categoryLabel = (name: string): string => getCategoryDisplayName(name, t as unknown as Record<string, string>, customCategories as CustomCategoryInfo[] | undefined);
  const summary = useMemo(() => (result ? simulationSummary(result, money, categoryLabel) : null), [result, currency, customCategories]); // eslint-disable-line react-hooks/exhaustive-deps

  const comparison = useMemo(() => (result ? comparisonView(result, money) : null), [result, currency, t]); // eslint-disable-line react-hooks/exhaustive-deps
  const ceilings = useMemo(() => (result ? ceilingRows(result, money, categoryLabel) : []), [result, currency, customCategories, t]); // eslint-disable-line react-hooks/exhaustive-deps
  const total = installmentsTotal({ installments, installmentAmount, downPayment });

  // The answer is below the form: bring it into view when it arrives
  const resultRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (result) resultRef.current?.scrollIntoView({ block: 'start' });
  }, [result]);

  if (!open) return null;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!householdId) return;
    const request = simulationRequest({ cashPrice, installments, installmentAmount, downPayment, cashback, yieldCdi, accountId, categoryName, firstMonth, ownShare }, householdId);
    if (!request.ok) {
      setFormError(SIMULATOR_ERRORS[request.error]);
      if (MORE_ERRORS.includes(request.error)) setMoreOpen(true);
      return;
    }
    setFormError(null);
    simulation.mutate(request.body);
  };

  const months = result && summary && (
    <>
      {summary.tightest && <p className="text-base font-semibold" data-testid="sim-tightest">{summary.tightest}</p>}
      {summary.share && <p className="text-sm text-rc-ink2" data-testid="sim-share">{summary.share}</p>}
      {summary.average && <p className="text-sm text-rc-ink2">{summary.average}</p>}
      {summary.overruns.length > 0 && (
        <ul className="space-y-1 rounded-xl bg-rc-red-soft p-3 text-sm text-rc-red" data-testid="sim-overruns">
          {summary.overruns.map((line) => <li key={line}>{line}</li>)}
        </ul>
      )}

      <div className="overflow-hidden rounded-xl border border-rc-line bg-rc-card">
        <table className="w-full table-fixed text-xs tabular-nums sm:text-sm">
          <thead>
            <tr className="text-left text-xs text-rc-ink2">
              <th scope="col" className="w-[17%] px-2 py-2 font-medium">{tx('statementSimColMonth')}</th>
              <th scope="col" className="px-1 py-2 text-right font-medium">{tx('statementSimColCommitted')}</th>
              <th scope="col" className="px-1 py-2 text-right font-medium">{tx('statementSimColInstallment')}</th>
              <th scope="col" className="px-1 py-2 text-right font-medium">{tx('statementSimColTotal')}</th>
              <th scope="col" className="px-2 py-2 text-right font-medium">{tx('statementSimColLeftover')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.month} data-testid={`sim-row-${row.month}`} data-over-budget={row.overBudget} className={`border-t border-rc-line ${row.overBudget ? 'bg-rc-red-soft text-rc-red' : ''}`}>
                <th scope="row" className="px-2 py-2 text-left font-medium">{row.label}</th>
                <td className="px-1 py-2 text-right">{plain(row.committed)}</td>
                <td className="px-1 py-2 text-right">{row.hasInstallment ? plain(row.newInstallment) : '—'}</td>
                <td className="px-1 py-2 text-right font-semibold">{plain(row.total)}</td>
                <td className={`px-2 py-2 text-right font-semibold ${row.leftoverNegative ? 'text-rc-red' : ''}`}>{plain(row.leftover)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-rc-ink2">{tx('statementSimAmountsInReais')} {summary.incomeNote}{result.comparison && ` ${tx('statementSimLeftoverNote')}`}</p>
    </>
  );

  return (
    // Full screen on the phone; from 768 px up a centered window (P47 #21), like the other windows of the app
    <div className="fixed inset-0 z-50 flex md:items-center md:justify-center md:p-6" data-testid="purchase-simulator">
      <button type="button" aria-label={tx('statementSimCloseSimulator')} tabIndex={-1} onClick={onClose} className="absolute inset-0 hidden cursor-default bg-black/40 md:block" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="relative flex h-full w-full flex-col overflow-y-auto bg-rc-bg text-rc-ink outline-none md:h-auto md:max-h-[90vh] md:max-w-lg md:rounded-2xl md:border md:border-rc-line md:shadow-xl"
      >
        <div className="flex items-center justify-between gap-2 border-b border-rc-line px-4 py-3">
          <h2 id={titleId} className="text-lg font-semibold">{tx('statementSimTitle')}</h2>
          <button type="button" onClick={onClose} aria-label={tx('statementSimClose')} className="flex h-11 w-11 items-center justify-center rounded-full text-rc-ink2 hover:bg-rc-card2">
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={submit} className="space-y-4 px-4 py-4" noValidate>
          <p className="text-sm text-rc-ink2">{tx('statementSimIntro')}</p>

          <div>
            <label htmlFor="sim-cash" className={LABEL}>{tx('statementSimCashLabel')}</label>
            <MoneyInput id="sim-cash" placeholder={moneyPlaceholder()} value={cashPrice} onValueChange={setCashPrice} className={`${FIELD} tabular-nums`} />
          </div>

          <div>
            <div className="grid grid-cols-[2fr_3fr] gap-3">
              <div>
                <label htmlFor="sim-installments" className={LABEL}>{tx('statementSimInstallments')}</label>
                <input id="sim-installments" type="number" inputMode="numeric" min={1} max={MAX_INSTALLMENTS} value={installments} onChange={(e) => setInstallments(e.target.value)} className={FIELD} />
              </div>
              <div>
                <label htmlFor="sim-installment-amount" className={LABEL}>{tx('statementSimInstallmentAmountLabel')}</label>
                <MoneyInput id="sim-installment-amount" placeholder={moneyPlaceholder()} value={installmentAmount} onValueChange={setInstallmentAmount} aria-describedby="sim-installments-total" className={`${FIELD} tabular-nums`} />
              </div>
            </div>
            <p id="sim-installments-total" className="mt-1 text-xs text-rc-ink2" data-testid="sim-installments-total">
              {total === null ? tx('statementSimInstallmentAmountHint') : tx('statementSimInstallmentsTotal', { amount: money(total) })}
            </p>
            <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label={tx('statementSimInstallmentShortcuts')}>
              {INSTALLMENT_SHORTCUTS.map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={installments === String(n)}
                  onClick={() => setInstallments(String(n))}
                  className={`min-h-[44px] min-w-[44px] rounded-xl border px-3 text-sm font-semibold ${installments === String(n) ? 'border-rc-ink bg-rc-ink text-rc-bg' : 'border-rc-line bg-rc-card text-rc-ink'}`}
                >
                  {n}x
                </button>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="sim-account" className={LABEL}>{tx('statementSimAccountLabel')}</label>
            <select id="sim-account" value={accountId} onChange={(e) => setAccountId(e.target.value)} className={FIELD}>
              <option value="">{tx('statementSimAccountNone')}</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>{a.type === AccountType.CREDIT ? tx('statementSimCardSuffix', { name: a.name }) : a.name}</option>
              ))}
            </select>
            <p className="mt-1 text-xs text-rc-ink2">{tx('statementSimAccountHint')}</p>
          </div>

          <div>
            <span className={LABEL}>{tx('statementSimCategoryLabel')}</span>
            <CategoryCombobox value={categoryName} onValueChange={setCategoryName} type={TransactionType.EXPENSE} showAllOption allOptionLabel={tx('statementSimNoCategory')} householdId={householdId} />
          </div>

          <Disclosure label={tx('statementSimMore')} open={moreOpen} onToggle={() => setMoreOpen((v) => !v)} testId="sim-more">
            <div className="space-y-4 pt-2">
              <div>
                <label htmlFor="sim-own-share" className={LABEL}>{tx('statementSimOwnShareLabel')}</label>
                <div className="mb-2 flex flex-wrap gap-2" role="group" aria-label={tx('statementSimOwnShareShortcuts')}>
                  {['50', '100'].map((p) => (
                    <button
                      key={p}
                      type="button"
                      aria-pressed={(ownShare || '100') === p}
                      onClick={() => setOwnShare(p === '100' ? '' : p)}
                      className={`min-h-[44px] min-w-[44px] rounded-xl border px-3 text-sm font-semibold ${(ownShare || '100') === p ? 'border-rc-ink bg-rc-ink text-rc-bg' : 'border-rc-line bg-rc-card text-rc-ink'}`}
                    >
                      {p === '100' ? tx('statementSimJustMe') : tx('statementSimHalfHalf')}
                    </button>
                  ))}
                </div>
                <input id="sim-own-share" inputMode="decimal" autoComplete="off" placeholder="100" value={ownShare} onChange={(e) => setOwnShare(e.target.value)} aria-describedby="sim-own-share-hint" className={`${FIELD} tabular-nums`} />
                <p id="sim-own-share-hint" className="mt-1 text-xs text-rc-ink2">{tx('statementSimOwnShareHint')}</p>
              </div>

              <div>
                <label htmlFor="sim-first-month" className={LABEL}>{tx('statementSimFirstMonthLabel')}</label>
                <input id="sim-first-month" type="month" value={firstMonth} onChange={(e) => setFirstMonth(e.target.value)} className={FIELD} />
              </div>

              <div>
                <label htmlFor="sim-down-payment" className={LABEL}>{tx('statementSimDownPaymentLabel')}</label>
                <MoneyInput id="sim-down-payment" placeholder={moneyPlaceholder()} value={downPayment} onValueChange={setDownPayment} className={`${FIELD} tabular-nums`} />
              </div>

              <div>
                <label htmlFor="sim-cashback" className={LABEL}>{tx('statementSimCashbackLabel')}</label>
                <input id="sim-cashback" inputMode="decimal" autoComplete="off" placeholder="0" value={cashback} onChange={(e) => setCashback(e.target.value)} className={`${FIELD} tabular-nums`} />
              </div>

              <div>
                <label htmlFor="sim-yield" className={LABEL}>{tx('statementSimYieldLabel')}</label>
                <input id="sim-yield" inputMode="decimal" autoComplete="off" placeholder="100" value={yieldCdi} onChange={(e) => setYieldCdi(e.target.value)} aria-describedby="sim-yield-hint" className={`${FIELD} tabular-nums`} />
                <p id="sim-yield-hint" className="mt-1 text-xs text-rc-ink2">{tx('statementSimYieldHint')}</p>
              </div>
            </div>
          </Disclosure>

          {formError && <p role="alert" className="text-sm text-rc-red" data-testid="sim-form-error">{formError}</p>}
          {simulation.isError && <p role="alert" className="text-sm text-rc-red" data-testid="sim-server-error">{getErrorMessage(simulation.error, tx('statementSimServerError'))}</p>}

          <button type="submit" disabled={simulation.isPending || !householdId} className="min-h-[48px] w-full rounded-xl bg-rc-ink px-4 text-base font-semibold text-rc-bg disabled:opacity-60">
            {simulation.isPending ? tx('statementSimSimulating') : tx('statementSimSubmit')}
          </button>
        </form>

        {result && summary && (
          <section ref={resultRef} className="space-y-3 border-t border-rc-line px-4 py-4" aria-label={tx('statementSimResultLabel')} data-testid="sim-result">
            {comparison && (
              <div className="rounded-2xl border border-rc-line bg-rc-card p-4" data-testid="sim-comparison">
                <p className="text-lg font-bold" data-testid="sim-headline">{comparison.headline}</p>
                <p className="mt-1 text-sm text-rc-ink2" data-testid="sim-reason">{comparison.reason}</p>
                <p className="mt-3 rounded-xl bg-rc-card2 p-3 text-sm text-rc-ink" data-testid="sim-everyday">{comparison.everyday}</p>
                <Disclosure label={tx('statementSimShowMath')} open={mathOpen} onToggle={() => setMathOpen((v) => !v)} testId="sim-math">
                  <dl className="divide-y divide-rc-line text-sm tabular-nums">
                    {comparison.lines.map(([label, value]) => (
                      <div key={label} className="flex items-baseline justify-between gap-3 py-2">
                        <dt className="min-w-0 text-rc-ink2">{label}</dt>
                        <dd className="flex-none font-semibold">{value}</dd>
                      </div>
                    ))}
                  </dl>
                  {comparison.notes.map((note) => <p key={note} className="mt-1 text-xs text-rc-ink2">{note}</p>)}
                </Disclosure>
              </div>
            )}

            {comparison && ceilings.length > 0 && (
              <div className="rounded-2xl border border-rc-line bg-rc-card p-4" data-testid="sim-ceilings">
                <table className="w-full table-fixed text-sm tabular-nums">
                  <caption className="pb-2 text-left text-sm font-semibold text-rc-ink">{tx('statementSimCeilingsTitle')}</caption>
                  <thead>
                    <tr className="text-left text-xs text-rc-ink2">
                      <th scope="col" className="w-[28%] py-1 font-medium"><span className="sr-only">{tx('statementSimColCeiling')}</span></th>
                      <th scope="col" className="py-1 text-right font-medium">{tx('statementSimColCash')}</th>
                      <th scope="col" className="py-1 text-right font-medium">{tx('statementSimColInstallments')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ceilings.map((row) => (
                      <tr key={row.key} className="border-t border-rc-line align-top">
                        <th scope="row" className="break-words py-2 pr-2 text-left font-medium">{row.label}</th>
                        <td className="py-2 text-right"><CeilingValue cell={row.cash} /></td>
                        <td className="py-2 pl-2 text-right"><CeilingValue cell={row.installments} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {comparison ? (
              <Disclosure label={tx('statementSimShowMonths')} open={monthsOpen} onToggle={() => setMonthsOpen((v) => !v)} testId="sim-months">
                <div className="space-y-3">{months}</div>
              </Disclosure>
            ) : months}
          </section>
        )}
      </div>
    </div>
  );
}
