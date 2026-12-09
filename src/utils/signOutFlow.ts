/**
 * "Sair": the user always ends on the login page, even when a step of the sign-out fails (Firebase, network).
 * A failed step must not leave the screen on "Carregando…".
 */
export async function signOutAndLeave(logout: () => Promise<void>, leave: () => void): Promise<void> {
  try {
    await logout();
  } catch {
    // The session is ended locally anyway (see utils/sessionEnd.ts); the page change below must still happen.
  } finally {
    leave();
  }
}
