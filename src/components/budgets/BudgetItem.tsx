import { usePeopleTx } from '../../utils/peopleTexts';
import { Budget } from '../../types';
import { noCeilingText, percentText } from '../../utils/spendingScreen';
import { formatCurrency } from '../../utils/format';
import { BudgetActionsMenu } from '../BudgetActionsMenu';
import { isGeneralBudget } from '../../utils/categories';
import { budgetBarWidth } from '../../utils/refund';
import { ownSharePercentage } from '../../utils/budgetOwnShare';
import { TransactionType } from '../../lib/enums';
import type { BudgetStatusName } from '../../utils/budgetStatus';
import { BudgetReferenceNote } from '../review/BudgetReferenceNote';
import { percentLabel } from '../../utils/locale';

interface BudgetItemProps {
  budget: Budget & {
    spent: number;
    remaining: number;
    percentage: number;
    status: BudgetStatusName;
    /** Own share of the spending, only when other people owe part of it. */
    ownSpent?: number;
    /** The API has not answered the realized amount of this budget. */
    pending?: boolean;
    /** A percentage of an income base that is not defined: there is no ceiling to show (never R$ 0,00). */
    noLimit?: boolean;
    /** In force since an earlier month ('MM/YYYY'). */
    since?: string;
    /** P26 L4: the average a reduced budget started from (reais). */
    referenceAmount?: number | null;
  };
  baseCurrency: string;
  onEdit: (budget: Budget) => void;
  onDelete: (id: string) => void;
  t: Record<string, string>;
}

export const BudgetItem = ({
  budget,
  baseCurrency,
  onEdit,
  onDelete,
  t,
}: BudgetItemProps) => {
  usePeopleTx(); // the texts of the budget helpers read the language in effect: re-render when it changes
  return (
    <li key={budget.id} className="px-5 sm:px-6 py-5 hover:bg-gray-50/50 dark:hover:bg-gray-900/50 transition-colors">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div className="flex-1 min-w-0">
          <h3 className="text-lg font-light tracking-tight text-gray-900 dark:text-white mb-4">
            {isGeneralBudget(budget) ? t.general : budget.category}
          </h3>
          {budget.since && (
            <p className="-mt-3 mb-4 text-xs font-light text-gray-500 dark:text-gray-400">{t.budgetSince.replace('{month}', budget.since)}</p>
          )}
          {budget.type === TransactionType.EXPENSE && budget.amount !== null && <BudgetReferenceNote limit={budget.amount} referenceAmount={budget.referenceAmount} className="-mt-3 mb-4" />}
          {budget.type === TransactionType.EXPENSE && (
            <p className="-mt-3 mb-4 text-xs font-light text-gray-500 dark:text-gray-400">
              {budget.measure === 'OWN_SHARE' ? t.budgetMeasuredOwn : t.budgetMeasuredWhole}
            </p>
          )}
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <div className="text-xs font-medium text-gray-500 dark:text-gray-300 mb-1">
                  {t.budgetAmount}
                </div>
                <div className="text-base font-light text-gray-900 dark:text-white">
                  {budget.amount === null ? noCeilingText() : formatCurrency(budget.amount, baseCurrency)}
                </div>
                {budget.limitForm === 'share' && typeof budget.incomeSharePercent === 'number' && (
                  <div className="mt-0.5 text-xs font-light text-gray-500 dark:text-gray-400">{percentText(budget.incomeSharePercent)}% da renda-base</div>
                )}
              </div>
              <div>
                <div className="text-xs font-medium text-gray-500 dark:text-gray-300 mb-1">
                  {t.spent}
                </div>
                <div className="text-base font-light text-gray-900 dark:text-white">
                  {budget.pending ? '—' : formatCurrency(budget.spent, baseCurrency)}
                </div>
              </div>
            </div>
            {budget.ownSpent !== undefined && (
              <p className="text-xs font-light text-gray-500 dark:text-gray-400">
                {t.budgetOwnShare}: <span className="text-gray-900 dark:text-white">{formatCurrency(budget.ownSpent, baseCurrency)}</span>
                {budget.amount !== null && budget.amount > 0 && <> ({percentLabel(ownSharePercentage(budget.ownSpent, budget.amount))} {t.budgetOwnShareOfLimit})</>}
              </p>
            )}
            {!budget.pending && !budget.noLimit && (
            <div className="pt-4 border-t border-gray-100 dark:border-gray-800">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-medium text-gray-500 dark:text-gray-300">
                  {budget.status === 'reached' ? t.reached : budget.remaining >= 0 ? t.remaining : t.exceeded}
                </span>
                <span className={`text-sm font-light ${
                  budget.remaining >= 0 ? 'text-green-500' : 'text-red-500'
                }`}>
                  {formatCurrency(Math.abs(budget.remaining), baseCurrency)}
                </span>
              </div>
              <div className="w-full bg-gray-100 dark:bg-gray-800 rounded-full h-1 mb-2">
                <div
                  className={`h-1 rounded-full transition-all ${
                    budget.status === 'exceeded' ? 'bg-red-500' :
                    budget.status === 'reached' ? 'bg-orange-500' :
                    budget.status === 'warning' ? 'bg-yellow-500' : 'bg-green-500'
                  }`}
                  style={{ width: `${budgetBarWidth(budget.percentage)}%` }}
                />
              </div>
              <div className="text-xs font-light text-gray-400 dark:text-gray-500">
                {percentLabel(budget.percentage)} {t.used}
              </div>
            </div>
            )}
          </div>
        </div>
        <BudgetActionsMenu
          budget={budget}
          onEdit={onEdit}
          onDelete={onDelete}
        />
      </div>
    </li>
  );
};
