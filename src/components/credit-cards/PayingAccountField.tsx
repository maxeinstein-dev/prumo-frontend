import SelectCombobox from '../SelectCombobox';
import { useAppTx } from '../../utils/appTexts';

export interface PayingAccountFieldProps {
  /** Id of the account that pays the invoice; '' for none. */
  value: string;
  onChange: (accountId: string) => void;
  /** The accounts that can pay (see payingAccountOptions): never a card. */
  accounts: { id: string; name: string }[];
}

/** "Conta que paga a fatura": optional, in the card form (Cartões and Contas, creating and editing). */
export default function PayingAccountField({ value, onChange, accounts }: PayingAccountFieldProps) {
  const ax = useAppTx();
  return (
    <div>
      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{ax('appPayingLabel')}</label>
      <SelectCombobox
        value={value}
        onValueChange={onChange}
        options={[{ value: '', label: ax('appPayingNone') }, ...accounts.map((a) => ({ value: a.id, label: a.name }))]}
        placeholder={ax('appPayingNone')}
        searchable={false}
      />
      <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{ax('appPayingHint')}</p>
    </div>
  );
}
