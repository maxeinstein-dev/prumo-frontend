import { useState } from 'react';
import SelectCombobox from '../SelectCombobox';

export interface PayerChoiceProps {
  /** The cards with an unpaid invoice and no paying account (see payerChoiceCards). */
  cards: { id: string; name: string }[];
  /** The accounts that can pay. */
  accounts: { id: string; name: string }[];
  /** The card being saved right now, if any. */
  busyCardId: string | null;
  /** Saves the account as the paying account of the card. */
  onChoose: (cardId: string, accountId: string) => void;
}

function Row({ card, accounts, busy, onChoose }: { card: { id: string; name: string }; accounts: PayerChoiceProps['accounts']; busy: boolean; onChoose: PayerChoiceProps['onChoose'] }) {
  const [accountId, setAccountId] = useState('');
  return (
    <li className="flex flex-col gap-2 sm:flex-row sm:items-center">
      <span className="text-sm text-gray-900 dark:text-white sm:w-48">Cartão {card.name}: qual conta paga a fatura?</span>
      <div className="flex-1 min-w-0">
        <SelectCombobox
          value={accountId}
          onValueChange={setAccountId}
          options={[{ value: '', label: 'Escolha a conta' }, ...accounts.map((a) => ({ value: a.id, label: a.name }))]}
          placeholder="Escolha a conta"
          searchable={false}
        />
      </div>
      <button
        type="button"
        disabled={!accountId || busy}
        onClick={() => onChoose(card.id, accountId)}
        className="px-3 py-2 text-sm rounded-md border border-primary-600 text-primary-700 dark:text-primary-300 disabled:opacity-50"
      >
        {busy ? 'Salvando...' : 'Usar esta conta'}
      </button>
    </li>
  );
}

/**
 * The Fluxo asks, once per card, which account pays its invoice (decision 3 of P30): the choice is saved on the card, so
 * the invoice enters the balance and the question does not come back.
 */
export default function PayerChoice({ cards, accounts, busyCardId, onChoose }: PayerChoiceProps) {
  if (cards.length === 0) return null;
  return (
    <ul className="space-y-3" aria-label="Escolher a conta que paga a fatura">
      {cards.map((card) => (
        <Row key={card.id} card={card} accounts={accounts} busy={busyCardId === card.id} onChoose={onChoose} />
      ))}
    </ul>
  );
}
