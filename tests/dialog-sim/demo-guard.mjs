// P47: the guard of values per screen. A screen is drawn for real under jsdom, served by the answers of the public demo
// (src/demo/demoApi.ts handleDemoRequest), and the values of money on it are counted. Each screen of the P47 keeps a
// ceiling (spec "Metas"); a block that shows the same value again pushes the count over it. Every value is invented.

/** Serves every GET of the screen with the answer of the demo; a route the demo refuses fails like the server would. */
export function serveDemo(fake, B, now = new Date()) {
  fake.people = async (method, url, params) => {
    const query = params && typeof params === 'object' ? (params.params ?? params) : undefined;
    const { status, body } = B.handleDemoRequest({ method: method.toLowerCase(), url, params: query }, now);
    if (status >= 400) throw Object.assign(new Error(`demo ${status}: ${url}`), { status });
    return { status, body };
  };
}

/** The values of money on a text. The simulator formats with the stub ("R$ 1300.00"): any "R$" and a number counts once. */
export function countMoney(text) {
  // A negative value too: the stub writes "R$ -1500.00" (P47 #07: the debt of Economias was not counted)
  return ((text ?? '').match(/R\$\s?[-−]?\d[\d.,]*/g) ?? []).length;
}

/**
 * P47 #25: runs a measure at a phone width or at a computer width (768 px and up): the window's matchMedia answers the
 * max-width queries as the width would, and is given back afterwards. Every guard of values measures both widths.
 */
export async function atWidth(w, wide, fn) {
  const original = w.matchMedia;
  // A phone is 375 px wide, a computer 1280 px: each (max-width: N) and (min-width: N) query is answered for that width
  const width = wide ? 1280 : 375;
  const answers = (query) => {
    const max = /max-width:\s*(\d+)/.exec(query);
    const min = /min-width:\s*(\d+)/.exec(query);
    return (!max || width <= Number(max[1])) && (!min || width >= Number(min[1])) && !!(max || min);
  };
  w.matchMedia = (query) => ({ matches: answers(query), media: query, onchange: null,
    addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false });
  try { return await fn(); } finally { w.matchMedia = original; }
}
