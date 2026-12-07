import SelectCombobox from '../SelectCombobox';
import { PAYING_ACCOUNT_HINT, PAYING_ACCOUNT_LABEL, PAYING_ACCOUNT_NONE } from '../../utils/cardPayer';

export interface PayingAccountFieldProps {
  /** Id of the account that pays the invoice; '' for none. */
  value: string;
  onChange: (accountId: string) => void;
  /** The accounts that can pay (see payingAccountOptions): never a card. */
  accounts: { id: string; name: string }[];
}

/** "Conta que paga a fatura": optional, in the card form (Cartões and Contas, creating and editing). */
export default function PayingAccountField({ value, onChange, accounts }: PayingAccountFieldProps) {
  return (
    <div>
      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{PAYING_ACCOUNT_LABEL}</label>
      <SelectCombobox
        value={value}
        onValueChange={onChange}
        options={[{ value: '', label: PAYING_ACCOUNT_NONE }, ...accounts.map((a) => ({ value: a.id, label: a.name }))]}
        placeholder={PAYING_ACCOUNT_NONE}
        searchable={false}
      />
      <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{PAYING_ACCOUNT_HINT}</p>
    </div>
  );
}
