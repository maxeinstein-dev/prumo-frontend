import { Account } from '../../types';
import { formatCurrency } from '../../utils/format';
import { getAccountBalance } from '../../utils/accountBalance';
import { AccountActionsMenu } from '../AccountActionsMenu';
import { useDefaultHousehold } from '../../hooks/useDefaultHousehold';
import { useSavingsGoalsSummary } from '../../hooks/api/useSavingsGoals';
import { splitsByAccount } from '../../utils/savingsGoalsPlan';
import { AccountSplitPanel } from '../goals/KeepNow';

interface AccountSidebarProps {
  account: Account;
  accountBalance: ReturnType<typeof getAccountBalance>;
  baseCurrency: string;
  accountOwnerInfo?: { name: string; email: string } | null;
  isAccountOwner: boolean;
  onEdit: (account: Account) => void;
  onDelete: (account: Account) => void;
  onAdjustBalance?: (account: Account) => void;
  t: Record<string, string>;
}

export const AccountSidebar = ({
  account,
  accountBalance,
  baseCurrency,
  accountOwnerInfo,
  isAccountOwner,
  onEdit,
  onDelete,
  onAdjustBalance,
  t,
}: AccountSidebarProps) => {
  // Savings goals keep money inside the account: the balance stays, part of it is marked as kept
  const { householdId } = useDefaultHousehold();
  const goalsSummary = useSavingsGoalsSummary(householdId ?? undefined);
  const goalsSplit = account.id ? splitsByAccount(goalsSummary.data).get(account.id) : undefined;
  return (
    <div className="bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-lg p-4 sm:p-6">
      <div className="flex items-center justify-between mb-2">
        <div className="flex-1 min-w-0">
          {/* P47 #17: the statement of one account: its name is the title */}
          <h1 data-testid="account-title" tabIndex={-1} className="text-lg font-light tracking-tight text-gray-900 dark:text-white break-words focus:outline-none">
            {account.name}
          </h1>
          {(account as any).isPersonal && accountOwnerInfo && (
            <p className="text-xs font-light text-gray-500 dark:text-gray-400 mt-1">
              Compartilhada por {accountOwnerInfo.name}
            </p>
          )}
        </div>
        <AccountActionsMenu
          account={account}
          onEdit={onEdit}
          onDelete={onDelete}
          onAdjustBalance={account.type === 'CREDIT' ? undefined : onAdjustBalance}
          isAccountOwner={isAccountOwner}
        />
      </div>

      <div className="space-y-4">
        <div>
          <div className="text-xs font-medium text-gray-500 dark:text-gray-300 mb-1">
            {t.currentBalance}
          </div>
          <div
            className={`text-2xl font-light tracking-tight ${
              accountBalance.totalBalance >= 0
                ? "text-green-500"
                : "text-red-500"
            }`}
          >
            {formatCurrency(accountBalance.totalBalance, baseCurrency)}
          </div>
        </div>

        {goalsSplit && goalsSplit.allocatedCents > 0 && (
          <div className="pt-4 border-t border-gray-100 dark:border-gray-800">
            <AccountSplitPanel split={goalsSplit} accountName={account.name} currency={baseCurrency} variant="compact" collapsible hideBalance />
          </div>
        )}

        {accountBalance.allocatedBalance > 0 && (
          <div className="grid grid-cols-2 gap-4 pt-6 border-t border-gray-100 dark:border-gray-800">
            <div className="p-4 border border-gray-100 dark:border-gray-800 rounded-lg">
              <div className="text-xs font-medium text-gray-500 dark:text-gray-300 mb-2">
                {t.availableBalance}
              </div>
              <div className="text-sm font-light text-green-500">
                {formatCurrency(accountBalance.availableBalance, baseCurrency)}
              </div>
            </div>
            <div className="p-4 border border-gray-100 dark:border-gray-800 rounded-lg">
              <div className="text-xs font-medium text-gray-500 dark:text-gray-300 mb-2">
                {t.allocatedBalance}
              </div>
              <div className="text-sm font-light text-blue-500">
                {formatCurrency(accountBalance.allocatedBalance, baseCurrency)}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
