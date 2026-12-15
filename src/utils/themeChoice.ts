/**
 * Pure rule of the theme by device: until this device has a choice of its own, the theme follows the system; a choice
 * made here wins. The backend's saved theme is not read here (it is a default 'light' for every account, so it says
 * nothing about what the person picked). No React and no imports, so tools/fe-tests/t34_theme_choice.mts runs it
 * under tsx (THEME_CHOICE_MODULE points it at a mutated copy).
 */

export type ThemeName = 'light' | 'dark';

/** localStorage key holding the theme this device was set to ('light' or 'dark'). */
export const THEME_STORAGE_KEY = 'theme';
/** localStorage key set to '1' once the person picks a theme on this device. */
export const THEME_CHOSEN_KEY = 'theme-chosen';

export function followsSystem(chosen: boolean): boolean {
  return !chosen;
}

export function resolveTheme(input: { chosen: boolean; saved: string | null; systemDark: boolean }): ThemeName {
  if (input.chosen && (input.saved === 'light' || input.saved === 'dark')) return input.saved;
  return input.systemDark ? 'dark' : 'light';
}

/**
 * The style of the Android status and navigation bars for the theme of the app: "LIGHT" is dark icons on a light bar,
 * "DARK" light icons on a dark bar (Capacitor SystemBarsStyle). Without it the bars follow the theme of the phone, and a
 * phone in dark mode left white icons on the white bar of the light theme (A55, 15/12/2026).
 */
export function systemBarsStyleFor(theme: ThemeName): 'LIGHT' | 'DARK' {
  return theme === 'dark' ? 'DARK' : 'LIGHT';
}
