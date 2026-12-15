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
  return ((text ?? '').match(/R\$\s?\d[\d.,]*/g) ?? []).length;
}
