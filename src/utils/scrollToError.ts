/** The first validation message of a form, in the order it is drawn (messages are red paragraphs under their field). */
export function firstErrorElement(form: ParentNode | null): HTMLElement | null {
  if (!form) return null;
  return form.querySelector<HTMLElement>('p[class*="text-red-"], [data-field-error]');
}

/**
 * After a failed submit the messages are drawn on the next render: wait one tick, then bring the first one into view
 * (the form is taller than a phone screen, and "Categoria é obrigatória" used to stay below the fold).
 */
export function scrollToFirstError(form: ParentNode | null): void {
  setTimeout(() => {
    firstErrorElement(form)?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
  }, 0);
}
