/** Prumo's product page, on the portfolio since 15/12/2026 (it used to be this site's root). */
export const PRODUCT_PAGE_URL = 'https://maxsueleinstein.dev/prumo/';

/**
 * What "/" shows. Signed in: the app. Signed out on the site: the product page on the portfolio (PRODUCT_PAGE_URL),
 * which leads to the demo and to the login. Signed out in the Android app: the login (the app is not a place for a
 * pitch). The redirect happens in the browser, not at Cloudflare, because only the browser knows who is signed in.
 * Covered by tests/t71_public_safe_area.mts, tests/t90_enxugamento_l3.mts and tests/t108_apresentacao.mts.
 */
export function publicHomeTarget({ signedIn, native = false }: { signedIn: boolean; native?: boolean }): '/app' | '/login' | 'product-page' {
  if (signedIn) return '/app';
  return native ? '/login' : 'product-page';
}
