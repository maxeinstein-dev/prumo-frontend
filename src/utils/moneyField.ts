// Pure logic of the shared money field (components/MoneyInput.tsx), P33 L3. The field is a bank-terminal mask: digits
// fill from the right in cents, and a tap selects the whole text so the first digit typed replaces the old value.

import { appLocale, parseMoneyInput } from './locale';

/** 11 digits of cents (999.999.999,99): the integer part stays inside the 9 digits every screen's parser accepts. */
export const MONEY_FIELD_MAX_DIGITS = 11;

/**
 * What the field shows for what it holds after a keystroke: only the digits count, read as cents ("50000" is
 * "500,00", "1.214,8" after a backspace is "121,48"). No digit, or only zeros, is "" so the placeholder shows.
 * The text uses a comma and dots for thousands, which parseMoneyToCents and the other screen parsers read back.
 */
export function maskMoneyText(text: string): string {
  const digits = String(text ?? '').replace(/\D/g, '').replace(/^0+/, '').slice(0, MONEY_FIELD_MAX_DIGITS);
  if (!digits) return '';
  const padded = digits.padStart(3, '0');
  const [group, decimal] = appLocale() === 'en-US' ? [',', '.'] : ['.', ','];
  const whole = padded.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, group);
  return `${whole}${decimal}${padded.slice(-2)}`;
}

/** The example shown in an empty money field: "0,00" in Portuguese, "0.00" in English. */
export function moneyPlaceholder(): string {
  return appLocale() === 'en-US' ? '0.00' : '0,00';
}

/** The mask text of a stored amount in cents, to open an edit form ("1.234,56" / "1,234.56"); 0 is "" so the placeholder shows. */
export function moneyFieldText(cents: number): string {
  if (!Number.isFinite(cents) || cents <= 0) return '';
  return maskMoneyText(String(Math.round(cents)));
}

/**
 * What the field shows for a pasted text. A paste is an amount, not a run of keystrokes: it is read with the parser the
 * screens already used (parseMoneyToCents: "1.214" is 1.214,00, "1214,8" is 1.214,80, "R$ 50" is 50,00, "1214.8" is
 * 1.214,80), and the cents are masked. A text that parser does not read falls back to the digits-as-cents mask.
 */
export function maskPastedMoney(text: string): string {
  const value = parseMoneyInput(String(text ?? ''), { currency: true });
  if (value === null || value < 0) return maskMoneyText(text);
  return maskMoneyText(String(Math.round(value * 100)));
}

// Fields focused and not yet typed in: a tap there may still be the WebView placing its caret over the selection.
const untouched = new WeakSet<HTMLInputElement>();

/** Selects the whole text of the field. Run again after the browser's own caret placement (touch sets it after focus). */
export function selectAllOnFocus(el: HTMLInputElement): void {
  const select = () => {
    try {
      el.setSelectionRange(0, el.value.length);
    } catch {
      el.select();
    }
  };
  untouched.add(el);
  select();
  setTimeout(() => {
    if (typeof document !== 'undefined' && document.activeElement === el && untouched.has(el)) select();
  }, 0);
}

/** The user typed or pasted: from now on a tap only places the caret. */
export function markMoneyTyped(el: HTMLInputElement): void {
  untouched.delete(el);
}

/** On pointerup/click: some WebViews set the caret after the focus handlers ran; until the user types, select all again. */
export function reselectIfUntouched(el: HTMLInputElement): void {
  if (!untouched.has(el)) return;
  try {
    el.setSelectionRange(0, el.value.length);
  } catch {
    el.select();
  }
}

/** The field lost focus: the next focus starts a fresh selection. */
export function forgetMoneyField(el: HTMLInputElement): void {
  untouched.delete(el);
}
