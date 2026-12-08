/**
 * The first validation message of a form, in the order it is drawn. Messages carry `data-field-error`; other red text
 * (the "saldo insuficiente" notice under the amount) is not a validation error and is not looked for.
 */
export function firstErrorElement(form: ParentNode | null): HTMLElement | null {
  if (!form) return null;
  return form.querySelector<HTMLElement>('[data-field-error]');
}

/**
 * After a failed submit the messages are drawn on the next render, which may take more than one tick: look for the first
 * one a few times, then bring it into view (the form is taller than a phone screen, and "Categoria é obrigatória" used
 * to stay below the fold).
 */
export function scrollToFirstError(form: ParentNode | null, attempt = 0): void {
  setTimeout(() => {
    const first = firstErrorElement(form);
    if (first) first.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    else if (attempt < 8) scrollToFirstError(form, attempt + 1);
  }, attempt === 0 ? 0 : 30);
}
