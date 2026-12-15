import { SystemBars, SystemBarsStyle } from '@capacitor/core';
import { isNativeApp } from './captureReader';
import { systemBarsStyleFor, type ThemeName } from '../utils/themeChoice';

/** Inside the Android app, paints the icons of the status and navigation bars for the theme of the app. Never throws. */
export function applySystemBarsTheme(theme: ThemeName): void {
  if (!isNativeApp()) return;
  const style = systemBarsStyleFor(theme) === 'DARK' ? SystemBarsStyle.Dark : SystemBarsStyle.Light;
  void SystemBars.setStyle({ style }).catch(() => undefined);
}
