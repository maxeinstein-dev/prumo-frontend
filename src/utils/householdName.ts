/**
 * The name of a house as the menu shows it. The server names a new house after the e-mail ("lar5's Finances") when the
 * user did not choose a name; that is not a name anyone gave, so it shows as the default ("Minha casa", "My home").
 * Only the display changes: the saved name of the houses that already exist is not touched.
 */
const AUTO_NAME = /^.+'s Finances$/;

export function householdDisplayName(name: string | null | undefined, fallback: string): string {
  const trimmed = (name ?? '').trim();
  if (!trimmed || AUTO_NAME.test(trimmed)) return fallback;
  return trimmed;
}
