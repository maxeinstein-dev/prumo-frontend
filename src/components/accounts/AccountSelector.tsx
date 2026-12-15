import { Account } from '../../types';
import { useAppTx } from '../../utils/appTexts';
import { formatCurrency } from '../../utils/format';
import { getAccountBalance } from '../../utils/accountBalance';
import { ChevronRight, CreditCard, Wallet, PiggyBank, Banknote, Plus, Share2, TrendingUp } from 'lucide-react';
import { getAccountTypeLabel } from '../../constants/accountTypes';

interface AccountSelectorProps {
  accounts: Account[];
  selectedAccountId: string | null;
  onSelectAccount: (accountId: string | null) => void;
  onAddAccount: () => void;
  baseCurrency: string;
  selectedMonth: Date;
  householdMembers?: Array<{ userId: string; user?: { displayName?: string | null; email?: string } }>;
  currentUserId?: string;
  t: Record<string, string>;
}

const getAccountIcon = (type: string) => {
  switch (type) {
    case "CHECKING":
      return CreditCard;
    case "SAVINGS":
      return PiggyBank;
    case "CASH":
      return Banknote;
    case "INVESTMENT":
      return TrendingUp;
    default:
      return Wallet;
  }
};

export const AccountSelector = ({
  accounts,
  selectedAccountId: _selectedAccountId,
  onSelectAccount,
  onAddAccount,
  baseCurrency,
  selectedMonth: _selectedMonth,
  householdMembers: _householdMembers,
  currentUserId: _currentUserId,
  t,
}: AccountSelectorProps) => {
  const tx = useAppTx();
  // P47 #17: one line per account (its name and its balance); a tap opens its statement
  return (
    <ul className="divide-y divide-gray-100 dark:divide-gray-800 rounded-lg border border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-900">
      {accounts.map((account) => {
        const balances = getAccountBalance(account);
        const isSharedAccount = (account as any).isPersonal && (account as any).accountOwnerId;
        const IconComponent = getAccountIcon(account.type);
        return (
          <li key={account.id}>
            <button
              type="button"
              data-testid="account-row"
              data-account={account.id}
              onClick={() => onSelectAccount(account.id || null)}
              aria-label={[account.name, getAccountTypeLabel(account.type as any, t), isSharedAccount ? tx('appSharedAccount') : null, formatCurrency(balances.totalBalance, baseCurrency)].filter(Boolean).join(', ')}
              className="flex min-h-[56px] w-full items-center gap-3 px-4 py-3 text-left hover:bg-gray-50 dark:hover:bg-gray-800/50"
            >
              <span className="rounded-lg p-2" style={{ backgroundColor: `${account.color || "#3b82f6"}20`, color: account.color || "#3b82f6" }}>
                <IconComponent className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1 break-words text-sm font-medium text-gray-900 dark:text-white">
                {account.name}
                {isSharedAccount && <Share2 className="ml-1 inline h-3 w-3 text-blue-500 dark:text-blue-400" aria-hidden="true" />}
              </span>
              <span className={`whitespace-nowrap text-sm font-medium tabular-nums ${balances.totalBalance < 0 ? 'text-red-600 dark:text-red-400' : 'text-gray-900 dark:text-white'}`}>
                {formatCurrency(balances.totalBalance, baseCurrency)}
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-gray-400" aria-hidden="true" />
            </button>
          </li>
        );
      })}
      <li>
        <button
          type="button"
          onClick={onAddAccount}
          className="flex min-h-[48px] w-full items-center gap-2 px-4 text-left text-sm font-medium text-primary-600 dark:text-primary-400"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          {t.newAccount}
        </button>
      </li>
    </ul>
  );
};
