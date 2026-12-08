import type { ChangeEvent, InputHTMLAttributes } from 'react';
import { forgetMoneyField, markMoneyTyped, maskMoneyText, maskPastedMoney, reselectIfUntouched, selectAllOnFocus } from '../utils/moneyField';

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
export default function MoneyInput({ value, onValueChange, onChange, onFocus, onBlur, onPointerUp, onClick, onPaste, autoComplete = 'off', ...rest }: MoneyInputProps) {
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
      onBlur={(event) => {
        forgetMoneyField(event.currentTarget);
        onBlur?.(event);
      }}
      onPointerUp={(event) => {
        reselectIfUntouched(event.currentTarget);
        onPointerUp?.(event);
      }}
      onClick={(event) => {
        reselectIfUntouched(event.currentTarget);
        onClick?.(event);
      }}
      onPaste={(event) => {
        const text = event.clipboardData?.getData('text') ?? '';
        if (!text) return;
        // A paste is an amount, not keystrokes: write the masked amount and let the normal change flow carry it.
        event.preventDefault();
        const el = event.currentTarget;
        markMoneyTyped(el);
        const view = el.ownerDocument.defaultView;
        if (!view) return;
        Object.getOwnPropertyDescriptor(view.HTMLInputElement.prototype, 'value')?.set?.call(el, maskPastedMoney(text));
        el.dispatchEvent(new view.Event('input', { bubbles: true }));
        onPaste?.(event);
      }}
      onChange={(event) => {
        const el = event.target;
        markMoneyTyped(el);
        // Several characters inserted at once (autofill, a paste that skipped onPaste): read them as an amount too.
        if (el.value.length - value.length > 1) el.value = maskPastedMoney(el.value);
        if (onValueChange) onValueChange(maskMoneyText(el.value));
        onChange?.(event);
      }}
    />
  );
}
