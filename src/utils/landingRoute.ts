/**
 * Where "/" sends the visitor (P32 L3: the landing page left the app). Signed in: the app. Signed out: the login.
 * Covered by tests/t71_public_safe_area.mts and tests/t90_enxugamento_l3.mts.
 */
export function publicHomeTarget({ signedIn }: { signedIn: boolean }): '/app' | '/login' {
  return signedIn ? '/app' : '/login';
}
