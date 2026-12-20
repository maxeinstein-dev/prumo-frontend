/**
 * P50 ticket 09: the card invoice OFX only checks. Three closed blocks, one number each (P47): "Bate", "Falta no Prumo" and
 * "Sobra no Prumo", with the file total beside the Prumo total. Opening "Falta" shows each item with its own buttons; each
 * one is applied alone by the dialog (one group per confirm). "Sobra" is information only: Prumo deletes nothing.
 */
import { useState } from 'react';
import type { ReactNode } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useI18n } from '../context/I18nContext';
import { importTextFor } from '../utils/importTexts';
import { formatCurrency, formatDate, parseDateFromAPI } from '../utils/format';
import type { CurrencyCode } from '../context/CurrencyContext';
import type { CardOfxLine, CardOfxSheetOnly } from '../hooks/api/useImportCardOfx';
import { checkActionLabel, splitBankTotals, type CheckActionId, type CheckItemView, type CheckView } from '../utils/cardOfxCheck';

const MUTED_CLS = 'text-gray-600 dark:text-gray-400';
const H4_CLS = 'text-sm font-medium text-gray-900 dark:text-white';
const BTN_BASE = 'inline-flex items-center font-light tracking-tight rounded-md transition-opacity disabled:opacity-50 disabled:cursor-not-allowed';
const BTN_SM = `${BTN_BASE} px-3 py-1.5 text-xs text-gray-900 dark:text-white bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 hover:opacity-70`;
const BTN_SM_PRIMARY = `${BTN_BASE} px-3 py-1.5 text-xs text-white bg-primary-600 dark:bg-primary-500 border border-primary-600 dark:border-primary-500 hover:opacity-80`;
const BLOCK_CLS = 'rounded-md border border-gray-200 dark:border-gray-800 p-3 space-y-2 min-w-0';

const fmtDate = (value: string): string => {
  try {
    return formatDate(parseDateFromAPI(value));
  } catch {
    return value;
  }
};
const signed = (amount: number, type: string, currency: CurrencyCode) => `${type === 'INCOME' ? '+' : ''}${formatCurrency(amount, currency)}`;

function Block({ id, title, count, hint, children }: { id: string; title: string; count: number; hint: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const Icon = open ? ChevronDown : ChevronRight;
  return (
    <section aria-labelledby={`${id}-title`} className={BLOCK_CLS} data-check-block={id}>
      <button id={`${id}-title`} type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open}
        className={`w-full flex items-center justify-between gap-2 text-left ${H4_CLS} hover:opacity-70`}>
        <span className="inline-flex items-center gap-1"><Icon className="h-4 w-4" aria-hidden="true" />{title}</span>
        <span data-check-count className="text-base font-light tabular-nums">{count}</span>
      </button>
      {open && (
        <div className="space-y-2 min-w-0">
          <p className={`text-xs ${MUTED_CLS}`}>{hint}</p>
          {children}
        </div>
      )}
    </section>
  );
}

const LineRow = ({ line, currency }: { line: CardOfxLine; currency: CurrencyCode }) => (
  <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm min-w-0">
    <span className="text-gray-900 dark:text-white break-words min-w-0">{line.memo}</span>
    <span className={`whitespace-nowrap ${MUTED_CLS}`}>{fmtDate(line.date)} · {signed(line.amount, line.type, currency)}</span>
  </div>
);

const RowOfPrumo = ({ row, currency }: { row: CardOfxSheetOnly; currency: CurrencyCode }) => (
  <li className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm min-w-0">
    <span className="text-gray-900 dark:text-white break-words min-w-0">{row.description}</span>
    <span className={`whitespace-nowrap ${MUTED_CLS}`}>{fmtDate(row.date)} · {signed(row.amount, row.type, currency)}</span>
  </li>
);

export interface CardOfxCheckPanelProps {
  view: CheckView;
  currency: CurrencyCode;
  /** A request is running: every button waits. */
  busy: boolean;
  /** The item whose correction is running (its buttons say so). */
  runningKey: string | null;
  onAction: (item: CheckItemView, action: CheckActionId) => void;
  /** The previous invoice's payment, as today (its own block and button). */
  payment?: ReactNode;
}

const CardOfxCheckPanel = ({ view, currency, busy, runningKey, onAction, payment }: CardOfxCheckPanelProps) => {
  const { t } = useI18n();
  const tx = importTextFor(t);
  const money = (cents: number) => formatCurrency(cents / 100, currency);
  const extraById = new Map(view.extra.map((row) => [row.transactionId, row]));

  const hintOf = (item: CheckItemView): string | null => {
    if (item.fix?.kind === 'installments') {
      const row = extraById.get(item.fix.transactionId) ?? (item.proposal?.target?.transactionId === item.fix.transactionId ? item.proposal.target : undefined);
      if (row) {
        // P50 14: split as the bank charges it: the hint says the installment and the total it becomes
        const bank = splitBankTotals(row.amount, item.fix);
        if (bank) {
          return tx('impCheckSplitBankHint', {
            description: row.description,
            amount: formatCurrency(row.amount, currency),
            count: item.fix.installments,
            installment: formatCurrency(bank.installment, currency),
            total: formatCurrency(bank.total, currency),
            difference: formatCurrency(bank.difference, currency),
          });
        }
        return tx('impCheckSplitHint', { description: row.description, amount: formatCurrency(row.amount, currency), count: item.fix.installments });
      }
    }
    if (item.actions.includes('refund')) return tx('impCheckRefundHint');
    const target = item.proposal?.target;
    if (target) return tx('impCheckTargetHint', { description: target.description, amount: formatCurrency(target.amount, currency) });
    if (item.actions.length === 0) return tx('impCheckNoAction');
    return null;
  };

  return (
    <div className="space-y-3 min-w-0" data-card-ofx-check>
      <div>
        <h4 className={H4_CLS}>{tx('impCheckTitle')}</h4>
        <p className={`text-xs ${MUTED_CLS}`}>{tx('impCheckIntro')}</p>
      </div>
      <dl className="grid grid-cols-2 gap-3">
        <div className={BLOCK_CLS}>
          <dt className={`text-xs ${MUTED_CLS}`}>{tx('impCheckStatementTotal')}</dt>
          <dd data-check-total="statement" className="text-base font-light text-gray-900 dark:text-white tabular-nums">{money(view.statementCents)}</dd>
        </div>
        <div className={BLOCK_CLS} title={view.differenceCents === 0 ? tx('impCheckNoDifference') : tx('impCheckDifference', { amount: money(Math.abs(view.differenceCents)) })}>
          <dt className={`text-xs ${MUTED_CLS}`}>{tx('impCheckPrumoTotal')}</dt>
          <dd data-check-total="prumo" className="text-base font-light text-gray-900 dark:text-white tabular-nums">{money(view.prumoCents)}</dd>
        </div>
      </dl>

      <Block id="card-ofx-check-missing" title={tx('impCheckMissing')} count={view.missing.length} hint={tx('impCheckMissingHint')}>
        {view.missing.length === 0 && <p className={`text-sm ${MUTED_CLS}`}>{tx('impCheckNothingMissing')}</p>}
        <ul className="divide-y divide-gray-200 dark:divide-gray-800">
          {view.missing.map((item) => {
            const hint = hintOf(item);
            const running = runningKey === item.key;
            return (
              <li key={item.key} data-check-item={item.key} className="py-2 space-y-1 min-w-0">
                {item.lines.map((line) => <LineRow key={line.ref} line={line} currency={currency} />)}
                {hint && <p className={`text-xs ${MUTED_CLS}`}>{hint}</p>}
                {item.actions.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {item.actions.map((action, index) => (
                      <button key={action} type="button" disabled={busy} aria-busy={running}
                        className={index === 0 ? BTN_SM_PRIMARY : BTN_SM}
                        onClick={() => onAction(item, action)}>
                        {checkActionLabel(action, { installments: item.fix?.installments })}
                      </button>
                    ))}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </Block>

      <Block id="card-ofx-check-extra" title={tx('impCheckExtra')} count={view.extra.length} hint={tx('impCheckExtraHint')}>
        <ul className="space-y-1">{view.extra.map((row) => <RowOfPrumo key={row.transactionId} row={row} currency={currency} />)}</ul>
      </Block>

      <Block id="card-ofx-check-matched" title={tx('impCheckMatched')} count={view.matched.count} hint={tx('impCheckMatchedHint')}>
        <div className="space-y-1">{view.matched.lines.map((line) => <LineRow key={line.ref} line={line} currency={currency} />)}</div>
      </Block>

      {payment}
    </div>
  );
};

export default CardOfxCheckPanel;
