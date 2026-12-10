/**
 * Login page rules that do not depend on the browser build: the minimum password length (the API's), the page asked
 * for before the sign-in (internal paths only) and the "session expired" reason. The reason and the page travel in the
 * login URL (?next=, ?reason=expired), never in the browser storage. This module must not read import.meta.env.
 */

/** Same minimum as the API (POST /auth/register and /auth/login ask for 8 characters or more). */
export const PASSWORD_MIN_LENGTH = 8;

export const NEXT_PARAM = 'next';
export const REASON_PARAM = 'reason';
export const REASON_EXPIRED = 'expired';

/**
 * The page to open after signing in, or null when `raw` is not a safe one: only an internal path that is /app or
 * starts with /app/, /app? or /app#. Never an external URL, a protocol-relative one or a path with `..`.
 */
export function safeNextPath(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null;
  if (!/^\/app(?:[/?#]|$)/.test(raw)) return null;
  // eslint-disable-next-line no-control-regex
  if (/[\\\u0000-\u001f\u007f]/.test(raw)) return null;
  const path = raw.split(/[?#]/)[0];
  if (path.split('/').includes('..')) return null;
  return raw;
}

/** Where to go after signing in: the page asked for in `?next=` or /app. */
export function postLoginTarget(search: string): string {
  return safeNextPath(new URLSearchParams(search).get(NEXT_PARAM)) ?? '/app';
}

/** Whether the login page was opened because the session expired. */
export function wasSessionExpired(search: string): boolean {
  return new URLSearchParams(search).get(REASON_PARAM) === REASON_EXPIRED;
}

/** The login URL: carries the page the person was on (unless /app itself or not internal) and why they were sent. */
export function loginUrl({ from, expired = false }: { from?: string | null; expired?: boolean } = {}): string {
  const params = new URLSearchParams();
  const next = safeNextPath(from);
  if (next && next !== '/app') params.set(NEXT_PARAM, next);
  if (expired) params.set(REASON_PARAM, REASON_EXPIRED);
  const query = params.toString();
  return query ? `/login?${query}` : '/login';
}
