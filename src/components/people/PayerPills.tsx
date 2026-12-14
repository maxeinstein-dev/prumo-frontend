import type { ReactNode } from 'react';
import { usePeopleTx } from '../../utils/peopleTexts';
import { payerChoices, type PayerPerson } from '../../utils/payerExpense';

interface PayerPillsProps {
  people: readonly PayerPerson[];
  /** The person who paid, or null for "Eu" (the account pays). */
  value: string | null;
  onChange: (personId: string | null) => void;
  /** Style of a pill (each surface has its own look). */
  pillClass: (selected: boolean) => string;
  labelClass: string;
  /** The row of pills: the sheet scrolls it sideways, the form wraps it. */
  groupClass: string;
  disabled?: boolean;
  /** The label of the row: "Quem pagou" (a lançamento) or "Quem paga" (a recurrence); default "Quem pagou". */
  label?: string;
  /** The stored payer, kept on screen even when no longer active (a row already paid by them). */
  current?: { id: string; name: string } | null;
  /** A line under the pills (the hint, the preview of a conversion). */
  children?: ReactNode;
}

/** P44 "Quem pagou": "Eu" (the account pays, the default) or an active person. Shown only for an expense (utils/payerExpense). */
export const PayerPills = ({ people, value, onChange, pillClass, labelClass, groupClass, disabled = false, label, current = null, children }: PayerPillsProps) => {
  const tx = usePeopleTx();
  const active = payerChoices(people);
  const choices = current && !active.some((p) => p.id === current.id) ? [...active, { ...current, isActive: false }] : active;
  if (choices.length === 0) return null;
  return (
    <div data-testid="payer-pills">
      <div className={labelClass} id="payer-pills-label">{label ?? tx('pplPayWhoPaid')}</div>
      <div role="group" aria-label={label ?? tx('pplPayWhoPaid')} className={groupClass}>
        <button type="button" aria-pressed={value === null} disabled={disabled} onClick={() => onChange(null)} className={pillClass(value === null)}>
          {tx('pplPayMe')}
        </button>
        {choices.map((p) => (
          <button key={p.id} type="button" aria-pressed={value === p.id} disabled={disabled} onClick={() => onChange(p.id)} className={pillClass(value === p.id)}>
            {p.name}
          </button>
        ))}
      </div>
      {children}
    </div>
  );
};
