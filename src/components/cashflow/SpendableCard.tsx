import { useState, type ReactNode } from 'react';
import { Info, Wallet } from 'lucide-react';
import PurchaseSimulator from './PurchaseSimulator';
import { formatCurrency } from '../../utils/format';
import type { CashFlowResponse } from '../../utils/cashFlow';
import type { CashFlowTextKey } from '../../utils/cashFlowTexts';
import { spendableLines, spendableView } from '../../utils/spendable';
import { useI18n } from '../../context/I18nContext';
import { purchaseSimulatorText } from '../../utils/purchaseSimulatorTexts';

interface SpendableCardProps {
  data: Pick<CashFlowResponse, 'period' | 'summary'> | null | undefined;
  currency: string;
  tx: (key: CashFlowTextKey, vars?: Record<string, string | number>) => string;
  /** 'shell': the mobile shell (rc tokens); 'web': the desktop page (gray / dark classes). */
  variant: 'shell' | 'web';
  testId?: string;
  /** Shows the "Simular compra" button and its panel (P20). */
  simulator?: boolean;
  /**
   * P47 #04: the help of the screen goes behind an "i" next to the title, with the detail and the note of the card;
   * given, nothing of it stays on the front. Absent: the card shows its detail and note as before (desktop).
   */
  infoHelp?: string[];
  /** P47 #04: drawn inside the card, under the value (the situation line and the chart of the Fluxo). */
  children?: ReactNode;
}

const STYLE = {
  shell: {
    card: 'rounded-2xl border border-rc-line bg-rc-card p-4',
    icon: 'text-rc-ink2',
    title: 'text-sm font-semibold text-rc-ink',
    value: 'text-2xl font-bold',
    positive: 'text-rc-ink',
    zero: 'text-rc-red',
    detail: 'text-sm text-rc-ink2',
    note: 'text-xs text-rc-ink2',
    button: 'mt-3 min-h-[44px] w-full rounded-xl border border-rc-line bg-rc-card2 px-3 text-sm font-semibold text-rc-ink',
  },
  web: {
    card: 'rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4',
    icon: 'text-gray-500 dark:text-gray-400',
    title: 'text-sm font-medium text-gray-900 dark:text-white',
    value: 'text-2xl font-semibold',
    positive: 'text-gray-900 dark:text-white',
    zero: 'text-red-600 dark:text-red-400',
    detail: 'text-sm font-light text-gray-600 dark:text-gray-300',
    note: 'text-xs font-light text-gray-500 dark:text-gray-400',
    button: 'mt-3 min-h-[44px] w-full rounded-lg border border-gray-300 dark:border-gray-700 px-3 text-sm font-medium text-gray-900 dark:text-white hover:bg-gray-50 dark:hover:bg-gray-800',
  },
} as const;

/**
 * "Pode gastar até DD/MM: R$ X" (P07): the lowest free balance until the next known income, as the server computed it.
 * Without an income in the period it says so instead of a number; with an older backend it is not shown at all.
 */
export default function SpendableCard({ data, currency, tx, variant, testId = 'spendable-card', simulator = false, infoHelp, children }: SpendableCardProps) {
  const [simulating, setSimulating] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const { t } = useI18n();
  const view = spendableView(data);
  if (!view) return null;
  const lines = spendableLines(view, tx, (cents) => formatCurrency(cents / 100, currency));
  const s = STYLE[variant];
  const titleId = `${testId}-title`;
  return (
    <section className={s.card} aria-labelledby={titleId} data-testid={testId}>
      <div className="flex items-center gap-2">
        <Wallet className={`h-4 w-4 flex-none ${s.icon}`} aria-hidden="true" />
        <h2 id={titleId} className={s.title}>{lines.title}</h2>
        {infoHelp && (
          <button type="button" onClick={() => setHelpOpen((open) => !open)} aria-expanded={helpOpen} aria-controls={`${testId}-help`}
            aria-label={tx('cashFlowInfoLabel')} className={`ml-auto flex h-11 w-11 flex-none items-center justify-center rounded-full ${s.icon}`} data-testid="cash-flow-info">
            <Info className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>
      {lines.value !== null && (
        <p className={`mt-1 tabular-nums ${s.value} ${view.kind === 'amount' && view.zero ? s.zero : s.positive}`} data-testid={`${testId}-value`}>
          {lines.value}
        </p>
      )}
      {infoHelp ? (
        helpOpen && (
          <div id={`${testId}-help`} className={`mt-2 space-y-1 rounded-xl bg-rc-card2 p-3 ${s.note}`} data-testid="cash-flow-help">
            {[lines.detail, lines.note, ...infoHelp].map((line) => <p key={line} className="break-words">{line}</p>)}
          </div>
        )
      ) : (
        <>
          <p className={`mt-1 break-words ${s.detail}`}>{lines.detail}</p>
          <p className={`mt-1 ${s.note}`}>{lines.note}</p>
        </>
      )}
      {children}
      {simulator && (
        <>
          <button type="button" onClick={() => setSimulating(true)} className={s.button} data-testid={`${testId}-simulate`}>
            {purchaseSimulatorText(t, 'statementSimTitle')}
          </button>
          <PurchaseSimulator open={simulating} onClose={() => setSimulating(false)} currency={currency} />
        </>
      )}
    </section>
  );
}
