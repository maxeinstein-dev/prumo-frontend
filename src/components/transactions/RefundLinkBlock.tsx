import { Undo2, Unlink } from 'lucide-react';
import { useI18n } from '../../context/I18nContext';
import { useCurrency } from '../../context/CurrencyContext';
import { formatCurrency, formatDate, parseDateFromAPI } from '../../utils/format';
import { statementText } from '../../utils/statementTexts';
import { canRefund, isWholePurchase, refundTotalOf } from '../../utils/refundLink';
import type { Transaction } from '../../types';
import type { Transaction as StoredTransaction } from '../../hooks/api/useTransactions';

interface RefundLinkBlockProps {
  /** The row as the list has it. */
  transaction: Transaction;
  /** GET /transactions/:id of the row (refundedAmount, refundableAmount, refunds, refundOf); undefined while it loads. */
  stored: StoredTransaction | undefined;
  /** "Estornar": the page opens the form of the refund (absent: no button). */
  onRefund?: (purchase: Transaction) => void;
  /** Opens the detail of the other side of the link (absent: the lines are plain text). */
  onOpenLinked?: (id: string) => void;
  /** P48 ticket 02, on a linked refund: "Desligar da compra" (absent: no button). */
  onUnlinkRefund?: (refundId: string) => void;
}

const LINK = 'flex min-h-[44px] w-full items-center text-left text-sm text-primary-600 dark:text-primary-400 underline underline-offset-2';

/**
 * P48 ticket 01, in the detail of an entry: on a purchase "Estornado R$ X de R$ Y" with its refunds (each opens the refund)
 * and "Estornar" while something is left; on a refund "Estorno de: <compra>" (opens the purchase). The numbers are the
 * server's. Nothing is drawn when there is nothing to say (P47: an empty block does not appear).
 */
export default function RefundLinkBlock({ transaction, stored, onRefund, onOpenLinked, onUnlinkRefund }: RefundLinkBlockProps) {
  const { t } = useI18n();
  const { baseCurrency } = useCurrency();
  const money = (value: number) => formatCurrency(value, baseCurrency);
  const refunds = stored?.refunds ?? [];
  const refundOf = stored?.refundOf ?? null;
  // The detail's own numbers when they arrived; the list's until then
  const purchase: Transaction = {
    ...transaction,
    ...(typeof stored?.refundedAmount === 'number' && { refundedAmount: stored.refundedAmount }),
    ...(typeof stored?.refundableAmount === 'number' && { refundableAmount: stored.refundableAmount }),
    ...(typeof stored?.purchaseTotal === 'number' && { purchaseTotal: stored.purchaseTotal }),
  };
  const refundable = !!onRefund && canRefund(purchase);
  const refunded = purchase.refundedAmount ?? 0;
  if (!refundOf && refunds.length === 0 && !refundable) return null;

  const line = (id: string, label: string) =>
    onOpenLinked ? (
      <button key={id} type="button" onClick={() => onOpenLinked(id)} className={LINK}>
        {label}
      </button>
    ) : (
      <p key={id} className="text-sm">{label}</p>
    );

  return (
    <div data-testid="refund-link" className="space-y-1 rounded-lg border border-gray-100 dark:border-gray-800 px-3 py-2">
      {refundOf &&
        line(
          refundOf.id,
          refundOf.description?.trim()
            ? statementText(t, 'statementRefundOf', { description: refundOf.description.trim() })
            : statementText(t, 'statementRefundOfNoName'),
        )}
      {refundOf && onUnlinkRefund && transaction.id && (
        <button
          type="button"
          onClick={() => onUnlinkRefund(transaction.id as string)}
          className="flex min-h-[44px] w-full items-center gap-2 rounded-xl px-1 text-left text-sm font-medium text-gray-600 dark:text-gray-300"
        >
          <Unlink className="h-4 w-4 flex-none" aria-hidden="true" />
          {statementText(t, 'statementRefundUnlink')}
        </button>
      )}
      {refunds.length > 0 && (
        <>
          <p className="text-sm font-medium">
            {/* P48 ticket 03: on an installment the numbers are of the whole purchase (the sum of the series) */}
            {statementText(t, isWholePurchase(transaction) ? 'statementRefundedOfWhole' : 'statementRefundedOf', { refunded: money(refunded), total: money(refundTotalOf(purchase)) })}
          </p>
          {refunds.map((r) => line(r.id, statementText(t, 'statementRefundItem', { amount: money(r.amount), date: formatDate(parseDateFromAPI(r.date)) })))}
        </>
      )}
      {refundable && (
        <button
          type="button"
          onClick={() => onRefund?.(purchase)}
          className="flex min-h-[44px] w-full items-center gap-2 rounded-xl px-1 text-left text-sm font-medium text-primary-600 dark:text-primary-400"
        >
          <Undo2 className="h-4 w-4 flex-none" aria-hidden="true" />
          {statementText(t, 'statementActionRefund')}
        </button>
      )}
    </div>
  );
}
