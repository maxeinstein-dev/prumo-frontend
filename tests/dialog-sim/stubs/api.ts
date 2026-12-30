// Controllable fake of utils/api: no network. The scenarios program `globalThis.__fake`.
type Handler = (...args: any[]) => Promise<any>;
const g = globalThis as any;
g.__fake ??= {
  preview: null as Handler | null, workbook: null as Handler | null, confirm: null as Handler | null,
  cardPreview: null as Handler | null, cardConfirm: null as Handler | null, statementPreview: null as Handler | null,
  // Phase 4 (people): `people(method, url, payload)` resolves { status, body } (body = the response envelope).
  people: null as Handler | null,
  // Phase 5 (recurring detection): `recurring(method, url, payload)` resolves the response envelope ({ success, data }).
  recurring: null as Handler | null,
  // Gap C (review queue of a card): `review(method, url, payloadOrParams)` resolves the response envelope ({ success, data }).
  review: null as Handler | null,
  calls: [] as any[],
};
// Phase 4 routes: /people..., /transactions/:id/shares..., /settlements/...
const isPeopleUrl = (url: string) => url.startsWith('/people') || /^\/transactions\/[^/]+\/shares/.test(url) || url.startsWith('/settlements') || /^\/transactions\/[^/]+\/(payer|settle-payer)$/.test(url);
const people = async (method: string, url: string, payload?: unknown) => {
  g.__fake.calls.push({ kind: 'people', method, url, payload });
  return g.__fake.people(method, url, payload);
};
export const axiosInstance = {
  post: (url: string, body: unknown, cfg: unknown) => {
    // The workbook (.xlsx) preview has its own handler and call kind; the monthly (.csv) preview keeps 'preview'.
    if (url.includes('/maxfin/workbook/')) {
      g.__fake.calls.push({ kind: 'workbook', url, body, cfg });
      return g.__fake.workbook(url, body, cfg);
    }
    // Phase 3: the card invoice (.ofx) preview, and the generic statement preview it must replace for cards.
    if (url.includes('/card-ofx/')) {
      g.__fake.calls.push({ kind: 'card-preview', url, body, cfg });
      return g.__fake.cardPreview(url, body, cfg);
    }
    if (url === '/transactions/import/preview') {
      g.__fake.calls.push({ kind: 'statement-preview', url, body, cfg });
      return g.__fake.statementPreview(url, body, cfg);
    }
    g.__fake.calls.push({ kind: 'preview', url, body, cfg });
    return g.__fake.preview(url, body, cfg);
  },
  // The raw delete keeps the status (DELETE /people/:id answers 204 or 200).
  delete: async (url: string) => {
    const { status, body } = await people('DELETE', url);
    return { status, data: body };
  },
};
// P49 ticket 20: Ajustes > Conexões. `openFinance(method, url, payload)` answers the envelope or throws (an ApiError).
const openFinance = async (method: string, url: string, payload?: unknown) => {
  g.__fake.calls.push({ kind: 'open-finance', method, url, payload });
  return g.__fake.openFinance(method, url, payload);
};
// Only while a scenario programs it: the other screens that read /open-finance/... keep the `people` handler.
const isOpenFinanceUrl = (url: string) => url.startsWith('/open-finance/') && typeof g.__fake.openFinance === 'function';
export const apiClient = {
  get: async (url: string, params?: unknown) => {
    if (isOpenFinanceUrl(url)) return openFinance('GET', url, params);
    // P38 L1: GET /captures/possible-matches; the scenario programs `fake.possibleMatches(params)` ({ data: [...] })
    if (url === '/captures/possible-matches') {
      g.__fake.calls.push({ kind: 'possible-matches', url, payload: params });
      return g.__fake.possibleMatches ? g.__fake.possibleMatches(params) : { success: true, data: [] };
    }
    if (url.startsWith('/transactions/import/card-ofx/review-queue')) {
      g.__fake.calls.push({ kind: 'review', method: 'GET', url, payload: params });
      return g.__fake.review('GET', url, params);
    }
    return (await people('GET', url, params)).body;
  },
  put: async (url: string, payload?: unknown) => (isOpenFinanceUrl(url) ? openFinance('PUT', url, payload) : (await people('PUT', url, payload)).body),
  patch: async (url: string, payload?: unknown) => (await people('PATCH', url, payload)).body,
  delete: async (url: string) => {
    if (isOpenFinanceUrl(url)) return openFinance('DELETE', url);
    const { status, body } = await people('DELETE', url);
    return status === 204 ? { success: true } : body;
  },
  post: async (url: string, payload: unknown, cfg?: unknown) => {
    if (isOpenFinanceUrl(url)) return openFinance('POST', url, payload);
    // "Ajustar saldo": POST /accounts/:id/adjust-balance answers the envelope { success, data: { account, adjustment } }.
    if (/^\/accounts\/[^/]+\/adjust-balance$/.test(url)) {
      g.__fake.calls.push({ kind: 'adjust', url, payload });
      return g.__fake.adjust(url, payload);
    }
    // P38 L1: "É o mesmo (ligar)" and "lembrar o final do cartão"
    if (/^\/captures\/[^/]+\/link$/.test(url)) {
      g.__fake.calls.push({ kind: 'link', url, payload });
      if (g.__fake.linkError) throw g.__fake.linkError;
      if (g.__fake.linkFails) throw Object.assign(new Error('conflict'), { status: g.__fake.linkFails });
      return { data: { created: false, capture: { id: url.split('/')[2], status: 'CONFIRMED', transactionId: (payload as { transactionId: string }).transactionId }, transaction: { id: (payload as { transactionId: string }).transactionId } } };
    }
    // Money moved to or from a savings of a goal: confirmed, or dismissed with the account balance already right
    if (/^\/captures\/[^/?]+\/(confirm-savings|dismiss)/.test(url)) {
      g.__fake.calls.push({ kind: 'savings-move', url, payload });
      return { data: {} };
    }
    // P50 06: "O banco mostra diferente" (apply or keep)
    if (/^\/captures\/[^/?]+\/apply-adjust/.test(url)) {
      g.__fake.calls.push({ kind: 'apply-adjust', url, payload });
      return g.__fake.applyAdjust(url, payload);
    }
    if (url === '/captures/card-rules') {
      g.__fake.calls.push({ kind: 'remember-card', url, payload });
      if (g.__fake.rememberFails) throw new Error('offline');
      return { data: [payload] };
    }
    // P33: POST /transactions (the add-transaction hook); the scenario reads the body the context sent.
    if (url === '/transactions') {
      g.__fake.calls.push({ kind: 'create-transaction', url, payload });
      // P48 07: a scenario may make the server refuse the entry (an ApiError built by utils/apiError.ts)
      if (g.__fake.createError) { const err = g.__fake.createError; g.__fake.createError = undefined; throw err; }
      // P34 L3: a scenario may make the server answer that the entry was linked to a recurrence
      return { data: g.__fake.createAnswer ?? { id: 't-new' } };
    }
    // P49 10: POST /transactions/transfers (a transfer from the lançamento form); a scenario may make the server refuse it
    if (url === '/transactions/transfers') {
      g.__fake.calls.push({ kind: 'create-transfer', url, payload });
      if (g.__fake.createError) { const err = g.__fake.createError; g.__fake.createError = undefined; throw err; }
      return { data: { id: 'tf-new' } };
    }
    // P37 L3: POST /transactions/installments answers the ids of the installments, in order
    if (url === '/transactions/installments') {
      g.__fake.calls.push({ kind: 'create-installments', url, payload });
      return { data: g.__fake.installmentsAnswer ?? { installmentId: 'inst-1', transactionIds: ['ti-1', 'ti-2', 'ti-3'] } };
    }
    if (isPeopleUrl(url)) return (await people('POST', url, payload)).body;
    if (url.startsWith('/recurring-transactions/detect')) {
      g.__fake.calls.push({ kind: 'recurring', method: 'POST', url, payload });
      return g.__fake.recurring('POST', url, payload);
    }
    if (url.startsWith('/transactions/import/card-ofx/review-queue')) {
      g.__fake.calls.push({ kind: 'review', method: 'POST', url, payload });
      return g.__fake.review('POST', url, payload);
    }
    if (url.includes('/card-ofx/')) {
      g.__fake.calls.push({ kind: 'card-confirm', url, payload });
      return g.__fake.cardConfirm(url, payload);
    }
    g.__fake.calls.push({ kind: 'confirm', url, payload, cfg });
    return g.__fake.confirm(url, payload);
  },
};
export interface ApiResponse<T> { data?: T }
