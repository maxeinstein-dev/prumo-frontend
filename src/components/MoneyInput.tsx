import type { ChangeEvent, InputHTMLAttributes } from 'react';
import { maskMoneyText, selectAllOnFocus } from '../utils/moneyField';

type MoneyInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'inputMode' | 'onChange' | 'value'> & {
  /** What the field shows. */
  value: string;
  /** The masked text ("1.214,80"), for screens that keep the amount as text. */
  onValueChange?: (text: string) => void;
  /** The raw change event, for a screen whose own hook already masks (useCurrencyMask). */
  onChange?: (event: ChangeEvent<HTMLInputElement>) => void;
};

/**
 * The one money field of the app: digits fill from the right in cents, and focusing selects everything so typing over
 * an amount that came filled in (an edit, a suggestion, a balance) replaces it instead of landing in the middle.
 */
export default function MoneyInput({ value, onValueChange, onChange, onFocus, autoComplete = 'off', ...rest }: MoneyInputProps) {
  return (
    <input
      {...rest}
      type="text"
      inputMode="numeric"
      autoComplete={autoComplete}
      value={value}
      onFocus={(event) => {
        selectAllOnFocus(event.currentTarget);
        onFocus?.(event);
      }}
      onChange={(event) => {
        if (onValueChange) onValueChange(maskMoneyText(event.target.value));
        onChange?.(event);
      }}
    />
  );
}
