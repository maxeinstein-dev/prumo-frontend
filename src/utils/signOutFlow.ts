/**
 * "Sair": the user always ends on the login page, even when a step of the sign-out fails (Firebase, network).
 * A failed step must not leave the screen on "Carregando…". The sign-out is awaited before `leave` (a page reload
 * included), so the session is already ended when the page changes. `warn` runs when the remote session could not
 * be closed (see utils/sessionEnd.ts).
 */
export async function signOutAndLeave(
  logout: () => Promise<void | { remoteSignOutFailed?: boolean }>,
  leave: () => void,
  warn?: () => void,
): Promise<void> {
  try {
    const result = await logout();
    if (result && result.remoteSignOutFailed) warn?.();
  } catch {
    // The session is ended locally anyway (see utils/sessionEnd.ts); the page change below must still happen.
  } finally {
    leave();
  }
}
