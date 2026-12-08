// Pure logic of the shared money field (components/MoneyInput.tsx), P33 L3. The field is a bank-terminal mask: digits
// fill from the right in cents, and a tap selects the whole text so the first digit typed replaces the old value.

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
  const whole = padded.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${whole},${padded.slice(-2)}`;
}

/** Selects the whole text of the field. Run again after the browser's own caret placement (touch sets it after focus). */
export function selectAllOnFocus(el: HTMLInputElement): void {
  const select = () => {
    try {
      el.setSelectionRange(0, el.value.length);
    } catch {
      el.select();
    }
  };
  select();
  setTimeout(() => {
    if (typeof document !== 'undefined' && document.activeElement === el) select();
  }, 0);
}
