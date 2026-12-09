/**
 * What "/" shows. Signed in: the app. Signed out on the site: the presentation page (pages/Apresentacao.tsx), which
 * leads to the demo and to the login. Signed out in the Android app: the login (the app is not a place for a pitch).
 * Covered by tests/t71_public_safe_area.mts, tests/t90_enxugamento_l3.mts and tests/t108_apresentacao.mts.
 */
export function publicHomeTarget({ signedIn, native = false }: { signedIn: boolean; native?: boolean }): '/app' | '/login' | 'presentation' {
  if (signedIn) return '/app';
  return native ? '/login' : 'presentation';
}

/** The presentation screenshot in the language in effect: the English one sits in /apresentacao/en/ with the same name. */
export function presentationShot(path: string, locale: string): string {
  return locale === 'en-US' ? path.replace('/apresentacao/', '/apresentacao/en/') : path;
}
