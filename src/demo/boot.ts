/**
 * Imported first by main.tsx: decides whether this tab runs the demo (/demo) and, if so, installs it before any other
 * module reads the browser storage or calls the API. See demoMode.ts.
 */
import { isNativeApp } from '../native/captureReader';
import { DEMO_FLAG, decideDemo, installDemo } from './demoMode';

let active = false;

/** True when this tab runs the demo with invented data. */
export function isDemoActive(): boolean {
  return active;
}

if (typeof window !== 'undefined') {
  let flag: string | null = null;
  try {
    flag = window.sessionStorage.getItem(DEMO_FLAG);
  } catch {
    flag = null;
  }
  const decision = decideDemo({ pathname: window.location.pathname, flag, native: isNativeApp() });
  if (decision.active) {
    installDemo(window as unknown as Parameters<typeof installDemo>[0], {
      apiBaseUrl: import.meta.env?.VITE_API_BASE_URL || 'http://localhost:3000',
    });
    active = true;
  }
}
