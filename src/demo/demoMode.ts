/**
 * Demo mode switch (/demo). Opening /demo marks the tab (sessionStorage) and, from then on, the tab runs the app with
 * invented data: its localStorage is replaced by one in memory that holds only a fictitious session, and every call to
 * the API is answered by demoApi.ts. The real session saved in the browser is never read, written or cleared by the
 * demo tab, and nothing of the demo is kept after the tab closes. Never on the Android app.
 * Pure enough to test with a fake window (tests/t107_demo_mode.mts); src/demo/boot.ts applies it to the real one.
 */
import { DEMO_EMAIL, DEMO_HOUSEHOLD_ID, DEMO_USER_ID } from './demoData';
import { DEMO_READ_ONLY_MESSAGE, handleDemoRequest } from './demoApi';
import { LOCALE_STORAGE_KEY } from '../utils/locale';

export const DEMO_FLAG = 'prumo_demo';
export const DEMO_PATH = '/demo';

export function decideDemo(input: { pathname: string; flag: string | null; native: boolean }): { active: boolean; entering: boolean } {
  if (input.native) return { active: false, entering: false };
  const entering = input.pathname === DEMO_PATH || input.pathname === `${DEMO_PATH}/`;
  return { active: entering || input.flag === '1', entering };
}

/** A Storage kept in memory only. */
export function createMemoryStorage(seed: Record<string, string> = {}): Storage {
  const map = new Map<string, string>(Object.entries(seed));
  return {
    get length() { return map.size; },
    key: (i: number) => [...map.keys()][i] ?? null,
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => { map.set(String(k), String(v)); },
    removeItem: (k: string) => { map.delete(String(k)); },
    clear: () => map.clear(),
  } as Storage;
}

/** The fictitious session the app finds when it opens in demo. */
export function demoSessionSeed(now: Date): Record<string, string> {
  return {
    prumo_auth_mode: 'local',
    prumo_token: 'demo-sessao-ficticia',
    prumo_user: JSON.stringify({ id: DEMO_USER_ID, email: DEMO_EMAIL }),
    household_id: JSON.stringify({ id: DEMO_HOUSEHOLD_ID, name: 'Casa de exemplo', role: 'OWNER', timestamp: now.getTime() }),
    household_id_timestamp: String(now.getTime()),
    'theme-chosen': 'false',
  };
}

/** The screen a link to the demo asks for (/demo?tela=/app/transactions); only paths of the app, else the Início. */
export function demoStartPath(search: string): string {
  const asked = new URLSearchParams(search).get('tela') ?? '';
  return /^\/app(\/[a-z0-9-]+)*$/i.test(asked) ? asked : '/app';
}

interface DemoWindow {
  localStorage: Storage;
  sessionStorage: Storage;
  fetch: typeof fetch;
  location: { pathname: string; search?: string };
  history: { replaceState: (state: unknown, title: string, url: string) => void };
}

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/**
 * Turns the tab into the demo. `apiBaseUrl` is the API the build points at: requests to it never leave the tab.
 * `now` is fixed in tests; in the browser the data follows the clock.
 */
export function installDemo(win: DemoWindow, options: { apiBaseUrl: string; now?: Date }): void {
  const clock = () => options.now ?? new Date();
  try {
    win.sessionStorage.setItem(DEMO_FLAG, '1');
  } catch {
    // Storage blocked: the demo lasts while the page is open.
  }
  // The language picked on the presentation page (real storage) carries into the demo; nothing else is read.
  let chosenLocale: string | null = null;
  try {
    chosenLocale = win.localStorage.getItem(LOCALE_STORAGE_KEY);
  } catch {
    chosenLocale = null;
  }
  const seed = demoSessionSeed(clock());
  if (chosenLocale) seed[LOCALE_STORAGE_KEY] = chosenLocale;
  const memory = createMemoryStorage(seed);
  Object.defineProperty(win, 'localStorage', { value: memory, configurable: true, writable: true });

  const base = options.apiBaseUrl.replace(/\/+$/, '');
  const original = win.fetch.bind(win);
  const demoFetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (!base || !url.startsWith(base)) return original(input, init);
    const path = url.slice(base.length) || '/';
    const method = (init?.method ?? (typeof input === 'object' && 'method' in input ? input.method : 'GET')).toLowerCase();
    const route = path.split('?')[0];
    if (route === '/auth/config') return json(200, { success: true, data: { authMode: 'local', registrationEnabled: false } });
    if (route === '/auth/login' || route === '/auth/register') {
      return json(403, { success: false, error: { code: 'DEMO_READ_ONLY', message: DEMO_READ_ONLY_MESSAGE } });
    }
    const { status, body } = handleDemoRequest({ method, url: path, data: init?.body }, clock());
    return json(status, body);
  };
  Object.defineProperty(win, 'fetch', { value: demoFetch, configurable: true, writable: true });

  const { entering } = decideDemo({ pathname: win.location.pathname, flag: '1', native: false });
  if (entering) win.history.replaceState(null, '', demoStartPath(win.location.search ?? ''));
}

/** Leaves the demo: forgets the mark of the tab and opens the site again, with the real storage. */
export function leaveDemo(win: { sessionStorage: Storage; location: { assign: (url: string) => void } }): void {
  try {
    win.sessionStorage.removeItem(DEMO_FLAG);
  } catch {
    // nothing to forget
  }
  win.location.assign('/');
}
