import { Transaction } from '../../types';
import { formatCurrency } from '../../utils/format';
import { TransactionActionsMenu } from '../TransactionActionsMenu';
import { TransactionType, getCategoryDisplayName, getCategoryNameFromDisplay } from '../../lib/enums';
import { CreditCard } from 'lucide-react';
import { referenceChip } from '../../utils/referenceMonth';
import { confirmCopy, isConfirmable } from '../../utils/confirmReceipt';
import type React from 'react';
import { statementText } from '../../utils/statementTexts';
import { statementAmount } from '../../utils/statementAmount';
import { rowAccountOrPayer } from '../../utils/payerExpense';

interface TransactionItemProps {
  transaction: Transaction;
  accounts: Array<{ id?: string; name: string; type?: string }>;
  baseCurrency: string;
  customCategories?: Array<{ id: string; name: string; icon?: string | null }>;
  onEdit: (transaction: Transaction) => void;
  onDelete: (id: string) => void;
  onMarkAsPaid: (id: string, paid: boolean) => Promise<void>;
  onView: (transaction: Transaction) => void;
  /** Opens the "Dividir" dialog; the action only shows for expenses. */
  onSplitShares?: (transaction: Transaction) => void;
  /** Opens "Confirmar recebimento / pagamento"; shown for pending income/expense rows. */
  onConfirm?: (transaction: Transaction) => void;
  formatTransactionDescription: (transaction: Transaction) => string;
  getCategoryIcon: (categoryName: string | undefined, customCategories?: Array<{ id: string; name: string; icon?: string | null }>) => React.ComponentType<any>;
  readOnly?: boolean;
  t: Record<string, string>;
}

export const TransactionItem = ({
  transaction,
  accounts: _accounts,
  baseCurrency,
  customCategories,
  onEdit,
  onDelete,
  onMarkAsPaid,
  onView,
  onSplitShares,
  onConfirm,
  formatTransactionDescription,
  getCategoryIcon,
  readOnly = false,
  t,
}: TransactionItemProps) => {
  const categoryName = transaction.categoryName || getCategoryNameFromDisplay(transaction.category || '', t as unknown as Record<string, string>, customCategories);
  const IconComponent = getCategoryIcon(categoryName, customCategories);
  const isInvoicePayment = transaction.attachmentUrl?.startsWith('invoice_pay:');
  const categoryDisplay = categoryName 
    ? getCategoryDisplayName(categoryName, t as unknown as Record<string, string>, customCategories)
    : t.category;

  // Verificar se a transação está atrasada (data <= hoje e pendente)
  const isOverdue = (() => {
    if (transaction.paid !== false) return false; // Só verifica se estiver pendente
    const transactionDate = transaction.date instanceof Date ? transaction.date : new Date(transaction.date);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const transDate = new Date(transactionDate);
    transDate.setHours(0, 0, 0, 0);
    return transDate.getTime() <= today.getTime();
  })();

  return (
    <li 
      key={transaction.id} 
      className="px-4 sm:px-6 py-3 hover:bg-gray-50/50 dark:hover:bg-gray-900/50 transition-colors"
    >
      {/* P47 #17: one line like the Extrato: the name and the amount side by side, at every width */}
      <div className="flex items-center justify-between gap-3">
          <div className="flex items-start gap-3 flex-1 min-w-0">
            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-base font-light text-gray-900 dark:text-white break-words min-w-0">
                  {formatTransactionDescription(transaction)}
                </p>
                {transaction.paid === false && (
                  <span className="inline-flex items-center px-2.5 py-0.5 text-xs font-light text-yellow-600 dark:text-yellow-400 border border-yellow-300 dark:border-yellow-700 rounded-full">
                    {t.pending}
                  </span>
                )}
                {referenceChip(transaction) && (
                  <span
                    data-testid="reference-chip"
                    title={t.referenceMonthChipTitle}
                    className="inline-flex items-center px-2.5 py-0.5 text-xs font-light text-blue-600 dark:text-blue-400 border border-blue-300 dark:border-blue-700 rounded-full"
                  >
                    {referenceChip(transaction)}
                  </span>
                )}
                {isOverdue && (
                  <span className="inline-flex items-center px-2.5 py-0.5 text-xs font-light text-red-600 dark:text-red-400 border border-red-300 dark:border-red-700 rounded-full">
                    {t.overdue}
                  </span>
                )}
                {onConfirm && !readOnly && isOverdue && isConfirmable({ id: transaction.id, type: transaction.type, paid: transaction.paid }) && (
                  <button
                    type="button"
                    data-testid="row-confirm"
                    onClick={() => onConfirm(transaction)}
                    aria-label={confirmCopy(transaction.type).action}
                    className="inline-flex items-center min-h-[44px] sm:min-h-0 px-3 sm:px-2.5 py-0.5 text-xs font-light text-primary-600 dark:text-primary-400 border border-primary-300 dark:border-primary-700 rounded-full hover:opacity-70 transition-opacity"
                  >
                    {t.confirmShort}
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-3 text-sm">
                {/* P47 #17: the line of the Extrato. The category only when it says something the name does not */}
                {String(categoryDisplay ?? '').trim().toLocaleLowerCase('pt-BR') !== String(formatTransactionDescription(transaction) ?? '').trim().toLocaleLowerCase('pt-BR') && (
                  <div className="flex items-center">
                    <IconComponent className="h-3.5 w-3.5 text-gray-400 dark:text-gray-500 mr-1.5" />
                    <span className="text-sm font-light text-gray-500 dark:text-gray-400">
                      {categoryDisplay}
                    </span>
                  </div>
                )}
                {(() => {
                  // On the statement of one account its name says nothing: only who paid, when another person did
                  const where = rowAccountOrPayer(transaction, undefined);
                  if (where) {
                    return (
                      <span className="text-xs font-light text-gray-400 dark:text-gray-500">
                        {where}
                      </span>
                    );
                  }
                  return null;
                })()}
                {isInvoicePayment && (
                  <div className="flex items-center gap-1.5" title={statementText(t, 'statementInvoicePaymentTitle')}>
                    <CreditCard className="h-3.5 w-3.5 text-primary-600 dark:text-primary-400" />
                    <span className="text-xs font-light text-primary-600 dark:text-primary-400">{statementText(t, 'statementInvoiceBadge')}</span>
                  </div>
                )}
              </div>
            </div>
          </div>
          <div className="flex shrink-0 items-center justify-end gap-1">
            {(() => {
              // On the statement of an account the row carries its signed effect on that account (accountAmount).
              const shown = statementAmount({ type: transaction.type, amount: transaction.amount, accountAmount: transaction.accountAmount });
              return (
                <span data-testid="row-amount" className={`whitespace-nowrap text-base font-light tabular-nums ${shown.tone === 'in' ? 'text-green-500' : shown.tone === 'transfer' ? 'text-blue-500' : 'text-red-500'}`}>
                  {shown.sign}
                  {formatCurrency(shown.value, baseCurrency)}
                </span>
              );
            })()}
            <TransactionActionsMenu
              transaction={transaction}
              onEdit={onEdit}
              onDelete={onDelete}
              onMarkAsPaid={onMarkAsPaid}
              onView={onView}
              onConfirm={!readOnly && onConfirm && isConfirmable({ id: transaction.id, type: transaction.type, paid: transaction.paid }) ? onConfirm : undefined}
              onSplitShares={onSplitShares && transaction.type === TransactionType.EXPENSE && !transaction.paidByPersonId && !isInvoicePayment ? onSplitShares : undefined}
              readOnly={readOnly}
            />
          </div>
        </div>
    </li>
  );
};
