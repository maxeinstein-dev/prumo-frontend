// P31 L2: the confirmation of a captured purchase opens "Parcelada em" with the installments the notification read, and
// keeps that count when the user picks the card afterwards. Drives the REAL CaptureConfirmModal (bundled by build.mjs);
// the confirm goes through stubs/api.ts (fake.confirm) so the scenario reads the body that was sent. Invented data only.
import assert from 'node:assert/strict';

export function registerCaptureScenarios({ B, w, fake, scenario, flush, all, btn, bodyText, click }) {
  const ACCOUNTS = [
    { id: 'acc-main', householdId: 'h1', name: 'Conta Principal', type: 'CHECKING', isActive: true },
    { id: 'acc-card', householdId: 'h1', name: 'Cartão Inventado', type: 'CREDIT', isActive: true },
  ];

  // A NuPay capture "R$ 300,00 em 3x". `read` is what the reader found (parsed.installments), `accountId` the suggested card.
  const capture = ({ read = 3, accountId = 'acc-card' } = {}) => ({
    id: 'cap-p31', package: 'com.nu.production', title: 'Compra aprovada', text: 'texto inventado',
    postedAt: '2026-12-07T12:00:00.000Z', status: 'PENDING', transactionId: null,
    parsed: { kind: 'CARD_PURCHASE', type: 'EXPENSE', amountCents: 30000, merchant: 'LOJA INVENTADA', method: 'NUPAY', ...(read === null ? {} : { installments: read }) },
    suggestion: {
      type: 'EXPENSE', accountId, categoryName: 'SHOPPING', amount: 300, description: 'Loja inventada',
      date: '2026-12-07T12:00:00.000Z', cardLast4: '1234', warning: null,
    },
  });

  let nextPeople = []; // the people the next open() knows (for the split)
  let nextMatches = null; // what the next open() makes GET /captures/possible-matches answer

  // Opens the real dialog; returns what the scenario needs and a cleanup that always runs.
  async function open(item) {
    document.body.innerHTML = '<div id="root"></div>';
    w.localStorage.clear();
    globalThis.__accountsPayload = { accounts: ACCOUNTS, totals: [] };
    globalThis.__toasts = [];
    fake.calls = [];
    fake.possibleMatches = nextMatches;
    nextMatches = null;
    fake.linkFails = 0;
    fake.linkError = null;
    fake.rememberFails = false;
    const people = nextPeople;
    nextPeople = [];
    fake.people = async () => ({ status: 200, body: { success: true, data: people } });
    fake.confirm = async () => ({ data: { capture: { id: item.id, status: 'CONFIRMED', transactionId: 't-1' }, transaction: { id: 't-1' } } });
    const qc = new B.QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
    const root = B.createRoot(document.getElementById('root'));
    const done = { count: 0 };
    const tree = B.createElement(B.QueryClientProvider, { client: qc },
      B.createElement(B.CaptureConfirmModal, { item, householdId: 'h1', onDone: () => { done.count += 1; }, onClose: () => {} }));
    await B.act(async () => { root.render(tree); });
    await flush(30);
    return {
      done,
      cleanup: async () => { await B.act(async () => { root.unmount(); }); document.body.innerHTML = ''; },
    };
  }

  const installmentsSelect = () => document.getElementById('capture-installments');
  const confirmBtn = () => btn(/^Confirmar lançamento$/);
  const confirmedBodies = () => fake.calls.filter((c) => c.kind === 'confirm').map((c) => c.payload);

  // Changes a native select (the SelectCombobox stub) the way a user does: the value, then the change event.
  async function choose(select, value) {
    assert.ok(select, 'select missing');
    await B.act(async () => {
      select.value = value;
      select.dispatchEvent(new w.Event('change', { bubbles: true }));
    });
    await flush(0);
  }
  const accountSelect = () => all('select[data-testid="select-combobox"]').find((s) => [...s.options].some((o) => o.value === 'acc-card'));

  scenario('P31-C1 "em 3x" with the card suggested: Parcelada em opens at 3, the hint shows the parts, confirming untouched sends 3', async () => {
    const view = await open(capture({ read: 3 }));
    try {
      assert.ok(installmentsSelect(), 'the field shows when the card is known');
      assert.equal(installmentsSelect().value, '3');
      assert.match(document.body.textContent ?? '', /3x de R\$ 100,00/);
      await click(confirmBtn());
      await flush(20);
      const sent = confirmedBodies();
      assert.equal(sent.length, 1, 'one confirm request');
      assert.equal(sent[0].installments, 3);
      assert.equal(sent[0].amount, 300, 'the amount stays the total of the purchase');
      assert.equal(view.done.count, 1);
    } finally { await view.cleanup(); }
  });

  scenario('P31-C2 "em 3x" with no card suggested: the count stays 3 after the user picks the card, and confirming sends 3', async () => {
    const view = await open(capture({ read: 3, accountId: null }));
    try {
      assert.equal(installmentsSelect(), null, 'no card yet: the field is not drawn');
      assert.ok(accountSelect(), 'the account picker is there');
      await choose(accountSelect(), 'acc-card');
      assert.ok(installmentsSelect(), 'the field shows once the card is picked');
      assert.equal(installmentsSelect().value, '3', 'the count read from the text is kept, not reset to a single purchase');
      await click(confirmBtn());
      await flush(20);
      const sent = confirmedBodies();
      assert.equal(sent.length, 1);
      assert.equal(sent[0].accountId, 'acc-card');
      assert.equal(sent[0].installments, 3);
    } finally { await view.cleanup(); }
  });

  // P50 02: a card purchase only the bank saw (Open Finance): the form names the bank as the origin, opens with the card
  // already chosen, and confirming sends the body of every capture (no installments, nothing new).
  scenario('P50-02a a card purchase from the bank: origin "Banco (Open Finance)", the card chosen, the usual body on confirm', async () => {
    const view = await open({
      id: 'cap-of', package: 'open-finance', title: 'Open Finance', text: 'Mercado Inventado',
      postedAt: '2026-12-07T15:00:00.000Z', status: 'PENDING', transactionId: null,
      parsed: { kind: 'CARD_PURCHASE', type: 'EXPENSE', method: 'CREDIT', amountCents: 5630, amount: 56.3, merchant: 'Mercado Inventado', description: 'Mercado Inventado', accountId: 'acc-card', source: 'open-finance', pluggyTransactionId: 'linha-inventada' },
      suggestion: { type: 'EXPENSE', accountId: 'acc-card', categoryName: 'FOOD', amount: 56.3, description: 'Mercado Inventado', date: '2026-12-07T15:00:00.000Z', cardLast4: null, warning: null },
    });
    try {
      assert.match(bodyText(), /Banco \(Open Finance\)/);
      assert.equal(accountSelect()?.value, 'acc-card', 'the card is already chosen');
      await click(confirmBtn());
      await flush(20);
      const sent = confirmedBodies();
      assert.equal(sent.length, 1, 'one confirm request');
      assert.deepEqual(sent[0], { type: 'EXPENSE', accountId: 'acc-card', categoryName: 'FOOD', amount: 56.3, date: '2026-12-07', paid: true, description: 'Mercado Inventado' });
      assert.equal(view.done.count, 1);
    } finally { await view.cleanup(); }
  });

  // P50 03: a purchase in installments the bank listed (installment 1 of 3): the form opens in 3x with the total, says
  // the invoice of the first installment and, since the bank puts it in another one, warns; confirming sends 3 and the total.
  scenario('P50-03a a purchase in 3x from the bank: Parcelada em opens at 3, the preview and the bank warning, confirm sends 3 and the total', async () => {
    const view = await open({
      id: 'cap-of-3x', package: 'open-finance', title: 'Open Finance', text: 'Loja Inventada',
      postedAt: '2026-12-07T15:00:00.000Z', status: 'PENDING', transactionId: null,
      parsed: { kind: 'CARD_PURCHASE', type: 'EXPENSE', method: 'CREDIT', amountCents: 30000, amount: 300, installments: 3, installmentAmountCents: 10000, billMonth: '2027-01', merchant: 'Loja Inventada', description: 'Loja Inventada', accountId: 'acc-card', source: 'open-finance', pluggyTransactionId: 'linha-inventada-3x' },
      suggestion: { type: 'EXPENSE', accountId: 'acc-card', categoryName: 'SHOPPING', amount: 300, description: 'Loja Inventada', date: '2026-12-07T15:00:00.000Z', cardLast4: null, warning: null, installments: 3, installmentAmount: 100, bankInvoiceMonth: '2027-01' },
    });
    try {
      assert.equal(installmentsSelect()?.value, '3', 'the form opens in 3x');
      const text = bodyText();
      assert.match(text, /3x de R\$ 100,00/);
      // The card of the simulation has no closing day: the invoice is the calendar month of the purchase.
      assert.match(text, /1ª parcela na fatura de dezembro de 2026\./);
      assert.match(text, /O banco põe a 1ª parcela na fatura de janeiro de 2027\./);
      await click(confirmBtn());
      await flush(20);
      const sent = confirmedBodies();
      assert.equal(sent.length, 1, 'one confirm request');
      assert.equal(sent[0].installments, 3);
      assert.equal(sent[0].amount, 300, 'the amount is the total of the purchase');
      assert.ok(!('installmentAmount' in sent[0]), 'the server splits it (P31): no part value is sent');
      assert.equal(view.done.count, 1);
    } finally { await view.cleanup(); }
  });

  scenario('P50-03b a purchase in 3x from the bank whose bill Prumo agrees with: no warning', async () => {
    const view = await open({
      id: 'cap-of-3y', package: 'open-finance', title: 'Open Finance', text: 'Loja Inventada',
      postedAt: '2026-12-07T15:00:00.000Z', status: 'PENDING', transactionId: null,
      parsed: { kind: 'CARD_PURCHASE', type: 'EXPENSE', method: 'CREDIT', amountCents: 30000, amount: 300, installments: 3, installmentAmountCents: 10000, accountId: 'acc-card', source: 'open-finance' },
      suggestion: { type: 'EXPENSE', accountId: 'acc-card', categoryName: 'SHOPPING', amount: 300, description: 'Loja Inventada', date: '2026-12-07T15:00:00.000Z', cardLast4: null, warning: null, installments: 3, installmentAmount: 100, bankInvoiceMonth: null },
    });
    try {
      assert.match(bodyText(), /1ª parcela na fatura de dezembro de 2026\./);
      assert.doesNotMatch(bodyText(), /O banco põe/);
    } finally { await view.cleanup(); }
  });

  // P50 04: a notification that took the bank data with another value: the form opens with the bank's value, says both,
  // and confirming sends the bank's value.
  scenario('P50-04a notification + bank with another value: the form has the bank value, the note says both, confirm sends it', async () => {
    const view = await open({
      id: 'cap-nb', package: 'com.nu.production', title: 'Compra no crédito aprovada', text: 'texto inventado',
      postedAt: '2026-12-07T18:05:00.000Z', status: 'PENDING', transactionId: null,
      parsed: { kind: 'CARD_PURCHASE', type: 'EXPENSE', amountCents: 5990, merchant: 'FARMACIA INVENTADA', cardLast4: '1234', warning: 'BANK_VALUE_DIFFERS', bank: { pluggyTransactionId: 'linha-inventada', amountCents: 6140, date: '2026-12-07' } },
      suggestion: { type: 'EXPENSE', accountId: 'acc-card', categoryName: 'PHARMACY', amount: 61.4, description: 'Farmácia inventada', date: '2026-12-07T18:05:00.000Z', cardLast4: '1234', warning: 'BANK_VALUE_DIFFERS' },
    });
    try {
      const text = bodyText();
      assert.match(text, /Notificação \+ banco/);
      assert.match(text, /O banco registrou outro valor: R\$\s?59[.,]90 na notificação, R\$\s?61[.,]40 no banco\./);
      await click(confirmBtn());
      await flush(20);
      const sent = confirmedBodies();
      assert.equal(sent.length, 1, 'one confirm request');
      assert.equal(sent[0].amount, 61.4, 'the value of the bank');
      assert.ok(!('installments' in sent[0]));
    } finally { await view.cleanup(); }
  });

  // P50 07: a refund the bank listed on the card, already pointing to its purchase: the form shows "Estorno de" with it and
  // confirming sends refundOfTransactionId; picking "Sem compra de origem" sends the body without the field; picking
  // another candidate sends that one.
  const bankRefund = (over = {}, category = null) => {
    const origin = { transactionId: 'compra-inventada-1', description: 'Streaming Inventado', date: '2026-11-28', amountCents: 3990, categoryName: 'SUBSCRIPTIONS' };
    const other = { ...origin, transactionId: 'compra-inventada-2', date: '2026-10-28' };
    return {
      id: 'cap-of-estorno', package: 'open-finance', title: 'Open Finance', text: 'Estorno de Streaming Inventado',
      postedAt: '2026-12-08T15:00:00.000Z', status: 'PENDING', transactionId: null,
      parsed: { kind: 'REFUND', type: 'INCOME', method: 'CREDIT', amountCents: 3990, amount: 39.9, description: 'Estorno de Streaming Inventado', merchant: 'Estorno de Streaming Inventado', accountId: 'acc-card', source: 'open-finance', refundOf: origin, refundCandidates: [origin, other], ...over },
      suggestion: { type: 'INCOME', accountId: 'acc-card', categoryName: category, amount: 39.9, description: 'Estorno de Streaming Inventado', date: '2026-12-08T15:00:00.000Z', cardLast4: null, warning: null },
    };
  };
  const refundSelect = () => document.getElementById('capture-refund-of');

  scenario('P50-07a a refund from the bank: "Estorno de" with the purchase, its category, and confirm sends refundOfTransactionId', async () => {
    const view = await open(bankRefund());
    try {
      assert.ok(refundSelect(), 'the field "Estorno de" shows');
      assert.equal(refundSelect().value, 'compra-inventada-1');
      assert.match(bodyText(), /Estorno de/);
      assert.match(bodyText(), /Streaming Inventado, 28\/11\/2026 · R\$\s?39,90/);
      await click(confirmBtn());
      await flush(20);
      const sent = confirmedBodies();
      assert.equal(sent.length, 1, 'one confirm request');
      assert.equal(sent[0].refundOfTransactionId, 'compra-inventada-1');
      assert.equal(sent[0].type, 'INCOME');
      assert.equal(sent[0].categoryName, 'SUBSCRIPTIONS', 'the category of the purchase');
    } finally { await view.cleanup(); }
  });

  scenario('P50-07b a refund from the bank: taking the origin out sends no link; picking another candidate sends it', async () => {
    let view = await open(bankRefund());
    try {
      await choose(refundSelect(), '');
      await click(confirmBtn());
      await flush(20);
      const sent = confirmedBodies();
      assert.equal(sent.length, 1);
      assert.ok(!('refundOfTransactionId' in sent[0]), 'no link when taken out');
    } finally { await view.cleanup(); }
    // Without an origin the server suggests no category of a purchase: the user picks one (here the suggestion has it).
    view = await open(bankRefund({ refundOf: null }, 'SUBSCRIPTIONS'));
    try {
      assert.equal(refundSelect().value, '', 'no origin found: the field starts empty, with the candidates to pick');
      await choose(refundSelect(), 'compra-inventada-2');
      await click(confirmBtn());
      await flush(20);
      assert.equal(confirmedBodies()[0].refundOfTransactionId, 'compra-inventada-2');
    } finally { await view.cleanup(); }
  });

  scenario('P46-1 a capture with a location shows "Ver no mapa", opening the map at the point in a new tab', async () => {
    const view = await open({ ...capture(), location: { latitude: -10.123456, longitude: -30.654321, accuracyMeters: 12, locatedAt: '2026-12-07T12:00:04.000Z' } });
    try {
      const link = all('a').find((a) => a.textContent.trim() === 'Ver no mapa');
      assert.ok(link, 'the map link is shown');
      assert.equal(link.getAttribute('href'), 'https://www.google.com/maps/search/?api=1&query=-10.123456%2C-30.654321');
      assert.equal(link.getAttribute('target'), '_blank');
      assert.match(link.getAttribute('rel') || '', /noopener/);
    } finally { await view.cleanup(); }
  });

  scenario('P46-2 a capture without a location shows nothing about it (an older phone, an income, no permission)', async () => {
    for (const location of [undefined, null]) {
      const view = await open({ ...capture(), location });
      try {
        assert.equal(all('a').filter((a) => a.textContent.trim() === 'Ver no mapa').length, 0);
      } finally { await view.cleanup(); }
    }
  });

  scenario('P46-3 with an address the line reads "Perto de: rua, bairro", still opening the map at the point', async () => {
    const view = await open({ ...capture(), location: { latitude: -10.123456, longitude: -30.654321, accuracyMeters: 12, locatedAt: null, address: 'Rua Ficticia, Bairro Inventado' } });
    try {
      const link = all('a').find((a) => a.textContent.trim() === 'Perto de: Rua Ficticia, Bairro Inventado');
      assert.ok(link, 'the address is the link');
      assert.equal(link.getAttribute('href'), 'https://www.google.com/maps/search/?api=1&query=-10.123456%2C-30.654321');
      assert.equal(all('a').filter((a) => a.textContent.trim() === 'Ver no mapa').length, 0, 'no second link');
      assert.doesNotMatch(document.body.textContent ?? '', /±/, 'a good accuracy is not shown');
    } finally { await view.cleanup(); }
  });

  scenario('P46-4 an accuracy worse than 100 m is shown next to the line ("±250 m")', async () => {
    const view = await open({ ...capture(), location: { latitude: -10.123456, longitude: -30.654321, accuracyMeters: 250, locatedAt: null } });
    try {
      assert.ok(all('a').find((a) => a.textContent.trim() === 'Ver no mapa'), 'without an address the link reads "Ver no mapa"');
      assert.match(document.body.textContent ?? '', /±250 m/);
    } finally { await view.cleanup(); }
  });

  scenario('P31-C3 no installments read: Parcelada em opens at "À vista" and the confirm sends one purchase', async () => {
    const view = await open(capture({ read: null }));
    try {
      assert.equal(installmentsSelect().value, '1');
      assert.equal(installmentsSelect().options[0].textContent, 'À vista');
      await click(confirmBtn());
      await flush(20);
      const sent = confirmedBodies();
      assert.equal(sent.length, 1);
      assert.ok(!('installments' in sent[0]), 'a single purchase carries no installments');
    } finally { await view.cleanup(); }
  });

  scenario('P31-C4 the user can still change the read count before confirming', async () => {
    const view = await open(capture({ read: 3 }));
    try {
      await choose(installmentsSelect(), '2');
      await click(confirmBtn());
      await flush(20);
      assert.equal(confirmedBodies()[0].installments, 2);
    } finally { await view.cleanup(); }
  });

  // ---- P38 L1: "parece com ..." and "lembrar o final do cartão". Invented data only. ----
  const PIZZA = { id: 'tx-pizza', description: 'Pizzaria Teste', date: '2026-12-06', amount: 300, type: 'EXPENSE', accountId: 'acc-card', categoryName: 'FOOD' };
  const asksFor = () => fake.calls.filter((c) => c.kind === 'possible-matches');
  const links = () => fake.calls.filter((c) => c.kind === 'link');
  const remembered = () => fake.calls.filter((c) => c.kind === 'remember-card');
  const hint = () => document.querySelector('[data-testid="capture-possible-match"]');
  const remember = () => document.querySelector('[data-testid="capture-remember-card"]');
  // The accounts load, then the search of P38 L1 runs and answers: wait for the hint (up to 4 s), never a fixed time
  const settled = async () => { for (let i = 0; i < 200 && !hint(); i += 1) await flush(20); };
  const withMatch = (matches = [PIZZA]) => { nextMatches = async () => ({ success: true, data: matches }); };

  scenario('P38-M1 a capture that looks like a transaction in the books: "Parece com Pizzaria Teste de 06/12", and the search asked for what the form will write', async () => {
    withMatch();
    const view = await open(capture({ read: null }));
    await settled();
    try {
      assert.ok(hint(), 'the hint shows');
      assert.match(hint().textContent ?? '', /Parece com Pizzaria Teste de 06\/12/);
      assert.ok(btn(/^É o mesmo \(ligar\)$/) && btn(/^É outro$/), 'both choices are there');
      assert.deepEqual(asksFor()[0].payload, { householdId: 'h1', accountId: 'acc-card', amount: 300, date: '2026-12-07', type: 'EXPENSE' });
    } finally { await view.cleanup(); }
  });

  scenario('P38-M2 "É o mesmo (ligar)" links the capture to the existing transaction and creates no second one', async () => {
    withMatch();
    const view = await open(capture({ read: null }));
    await settled();
    try {
      await click(btn(/^É o mesmo \(ligar\)$/));
      await flush(20);
      assert.equal(links().length, 1);
      assert.equal(links()[0].url, '/captures/cap-p31/link');
      assert.deepEqual(links()[0].payload, { transactionId: 'tx-pizza' });
      assert.equal(confirmedBodies().length, 0, 'no new transaction');
      assert.equal(view.done.count, 1);
      assert.ok(globalThis.__toasts.some(([kind, text]) => kind === 'success' && /Ligado ao lançamento que já existia/.test(text)));
    } finally { await view.cleanup(); }
  });

  scenario('P38-M3 "É outro" hides the hint and the confirm goes on as always (the hint never blocks)', async () => {
    withMatch();
    const view = await open(capture({ read: null }));
    await settled();
    try {
      await click(btn(/^É outro$/));
      assert.equal(hint(), null, 'the hint is gone');
      await click(confirmBtn());
      await flush(20);
      assert.equal(links().length, 0);
      assert.equal(confirmedBodies().length, 1);
      assert.equal(confirmedBodies()[0].amount, 300);
      assert.equal(view.done.count, 1);
    } finally { await view.cleanup(); }
  });

  scenario('P38-M4 the hint is never in the way: confirming without answering it still creates the transaction', async () => {
    withMatch();
    const view = await open(capture({ read: null }));
    await settled();
    try {
      assert.ok(hint());
      await click(confirmBtn());
      await flush(20);
      assert.equal(confirmedBodies().length, 1);
      assert.equal(links().length, 0);
    } finally { await view.cleanup(); }
  });

  scenario('P38-M5 no account yet: nothing is searched until the user chooses one, then the hint shows', async () => {
    withMatch();
    const view = await open(capture({ read: null, accountId: null }));
    try {
      assert.equal(asksFor().length, 0, 'no search without an account');
      assert.equal(hint(), null);
      await choose(accountSelect(), 'acc-card');
      await flush(400);
      assert.equal(asksFor().length, 1);
      assert.equal(asksFor()[0].payload.accountId, 'acc-card');
      assert.ok(hint(), 'the hint shows after the account is chosen');
    } finally { await view.cleanup(); }
  });

  scenario('P38-M6 nothing found: no hint; a search that fails: no hint either and the confirm still works', async () => {
    withMatch([]);
    let view = await open(capture({ read: null }));
    await flush(400);
    try {
      assert.equal(hint(), null);
      assert.equal(asksFor().length, 1);
    } finally { await view.cleanup(); }
    view = await open(capture({ read: null }));
    try {
      fake.possibleMatches = async () => { throw new Error('offline'); };
      await choose(accountSelect(), 'acc-main');
      await flush(400);
      assert.equal(hint(), null);
      await click(confirmBtn());
      await flush(20);
      assert.equal(confirmedBodies().length, 1);
    } finally { await view.cleanup(); }
  });

  scenario('P38-M7 a purchase in installments is not compared (its amount is the total, the books hold the parts)', async () => {
    withMatch();
    const view = await open(capture({ read: 3 }));
    try {
      assert.equal(asksFor().length, 0);
      assert.equal(hint(), null);
    } finally { await view.cleanup(); }
  });

  scenario('P38-M8 the capture was changed elsewhere while linking (409): the user is told and the list refreshes', async () => {
    withMatch();
    const view = await open(capture({ read: null }));
    await settled();
    try {
      fake.linkFails = 409;
      await click(btn(/^É o mesmo \(ligar\)$/));
      await flush(20);
      assert.equal(links().length, 1);
      assert.equal(view.done.count, 1);
      assert.ok(globalThis.__toasts.some(([kind]) => kind === 'error'));
    } finally { await view.cleanup(); }
  });

  scenario('P38-M9 card chosen by hand: "Lembrar o final 1234 neste cartão" is offered, off by default; ticked, the rule is saved after the confirm', async () => {
    const view = await open(capture({ read: null, accountId: null }));
    try {
      assert.equal(remember(), null, 'no account chosen yet: nothing to remember');
      await choose(accountSelect(), 'acc-card');
      assert.ok(remember(), 'offered after the card is chosen');
      assert.equal(remember().checked, false, 'off by default');
      assert.match(document.body.textContent ?? '', /Lembrar o final 1234 neste cartão/);
      await click(remember());
      await click(confirmBtn());
      await flush(20);
      assert.equal(confirmedBodies().length, 1);
      assert.equal(remembered().length, 1);
      assert.deepEqual(remembered()[0].payload, { package: 'com.nu.production', cardLast4: '1234', accountId: 'acc-card' });
      assert.equal(view.done.count, 1);
    } finally { await view.cleanup(); }
  });

  scenario('P38-M10 not ticked: no rule is saved; the account the server already suggested: nothing is offered', async () => {
    let view = await open(capture({ read: null, accountId: null }));
    try {
      await choose(accountSelect(), 'acc-card');
      await click(confirmBtn());
      await flush(20);
      assert.equal(confirmedBodies().length, 1);
      assert.equal(remembered().length, 0);
    } finally { await view.cleanup(); }
    view = await open(capture({ read: null }));
    try {
      assert.equal(remember(), null, 'the suggestion already has the card');
    } finally { await view.cleanup(); }
  });

  scenario('P38-M11 the rule could not be saved: the transaction is still created and the user is told', async () => {
    const view = await open(capture({ read: null, accountId: null }));
    try {
      await choose(accountSelect(), 'acc-card');
      await click(remember());
      fake.rememberFails = true;
      await click(confirmBtn());
      await flush(20);
      assert.equal(confirmedBodies().length, 1);
      assert.equal(view.done.count, 1);
      assert.ok(globalThis.__toasts.some(([kind, text]) => kind === 'error' && /não foi possível lembrar o final do cartão/.test(text)));
    } finally { await view.cleanup(); }
  });

  scenario('P38-M12 ticked and then "É o mesmo (ligar)": the rule is saved too', async () => {
    withMatch();
    const view = await open(capture({ read: null, accountId: null }));
    try {
      await choose(accountSelect(), 'acc-card');
      await flush(400);
      await click(remember());
      await click(btn(/^É o mesmo \(ligar\)$/));
      await flush(20);
      assert.equal(links().length, 1);
      assert.equal(confirmedBodies().length, 0);
      assert.equal(remembered().length, 1);
    } finally { await view.cleanup(); }
  });

  const loseNote = () => document.querySelector('[data-testid="capture-link-loses"]');

  scenario('P38-M13 same category and month and no split: linking says nothing extra', async () => {
    withMatch([{ ...PIZZA, categoryName: 'SHOPPING', date: '2026-12-06' }]);
    const view = await open(capture({ read: null }));
    await settled();
    try {
      assert.ok(hint());
      assert.equal(loseNote(), null);
    } finally { await view.cleanup(); }
  });

  scenario('P38-M14 another category: the hint says linking does not change the existing transaction and names the category; the button stays', async () => {
    withMatch([{ ...PIZZA, categoryName: 'FOOD', date: '2026-12-06' }]);
    const view = await open(capture({ read: null }));
    await settled();
    try {
      assert.ok(loseNote(), 'the note shows');
      assert.match(loseNote().textContent ?? '', /Ligar não muda o lançamento existente/);
      assert.match(loseNote().textContent ?? '', /a categoria/);
      assert.ok(btn(/^É o mesmo \(ligar\)$/), 'the link button is still there');
    } finally { await view.cleanup(); }
  });

  scenario('P38-M15 a split with a person chosen: the note names the split', async () => {
    withMatch([{ ...PIZZA, categoryName: 'SHOPPING', date: '2026-12-06' }]);
    nextPeople = [{ id: 'p1', name: 'Pessoa Teste', isActive: true }];
    const view = await open(capture({ read: null }));
    await settled();
    try {
      assert.equal(loseNote(), null, 'same category, no split: no note');
      const half = btn(/^Metade/);
      assert.ok(half, 'the split pills are there');
      await click(half);
      assert.match(loseNote()?.textContent ?? '', /a divisão/);
    } finally { await view.cleanup(); }
  });

  // ---- P47 #19 (part 2): the confirm of a capture opens with the essentials; installments, settlement and split behind
  // "Mais opções" (kept mounted, so the body sent does not change) ---------------------------------------------------------
  const moreButton = () => document.querySelector('[data-testid="capture-more-toggle"]');
  const moreBody = () => document.querySelector('[data-testid="capture-more"]');

  scenario('P47-19e confirm of a capture: installments, settlement and split are behind "Mais opções", closed on a capture without installments', async () => {
    const view = await open(capture({ read: null }));
    try {
      assert.ok(moreButton(), 'no "Mais opções"');
      assert.equal(moreButton().getAttribute('aria-expanded'), 'false');
      assert.ok(moreBody().contains(installmentsSelect()), 'the installments are not behind "Mais opções"');
      assert.ok(moreBody().hidden, '"Mais opções" opens on its own');
      await click(moreButton());
      assert.ok(!moreBody().hidden, '"Mais opções" does not open with a tap');
    } finally { await view.cleanup(); }
  });

  scenario('P47-19f a capture read "em 3x" opens "Mais opções" on its own (the installments are in use)', async () => {
    const view = await open(capture({ read: 3 }));
    try {
      assert.ok(moreBody() && !moreBody().hidden, 'the read installments are hidden');
    } finally { await view.cleanup(); }
  });

  scenario('P47-19h an amount too small for the installments opens "Mais opções" and takes the focus to the installments', async () => {
    const view = await open(capture({ read: 3 }));
    try {
      const amount = document.getElementById('capture-amount');
      await B.act(async () => {
        const setter = Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, 'value').set;
        setter.call(amount, '0,02');
        amount.dispatchEvent(new w.Event('input', { bubbles: true }));
      });
      await flush(5);
      await click(moreButton()); // the user closes it
      assert.ok(moreBody().hidden, 'precondition: closed');
      await click(confirmBtn());
      await flush(20);
      assert.equal(confirmedBodies().length, 0, 'R$ 0,02 in 3 installments was confirmed');
      assert.ok(!moreBody().hidden, 'the error points at a hidden field');
      assert.equal(document.activeElement?.id, 'capture-installments', 'the focus is not on the installments');
    } finally { await view.cleanup(); }
  });

  scenario('P47-19g the body of the confirm is the same with "Mais opções" closed or opened', async () => {
    let closedBody;
    let view = await open(capture({ read: null }));
    try {
      await click(confirmBtn());
      await flush(20);
      closedBody = JSON.stringify(confirmedBodies());
    } finally { await view.cleanup(); }
    view = await open(capture({ read: null }));
    try {
      await click(moreButton());
      await click(confirmBtn());
      await flush(20);
      assert.ok(closedBody.length > 2, 'nothing was confirmed');
      assert.equal(JSON.stringify(confirmedBodies()), closedBody);
    } finally { await view.cleanup(); }
  });

  // ---- A settlement has no category of its own: it pays back purchases that already have theirs, and it stays out of the
  // spending, the income and the caps. The form neither shows nor asks for it; the body takes the generic one ----------
  const PERSON = { id: 'p1', name: 'Pessoa Teste', isActive: true };
  const settleBox = () => document.querySelector('[data-testid="capture-settlement"]');
  const categoryLabel = () => all('form span').find((el) => (el.textContent ?? '').trim() === 'Categoria');
  // A Pix without a category suggested (`type` as the reader found it).
  const pix = (type, categoryName = null) => {
    const base = capture({ read: null, accountId: 'acc-main' });
    return {
      ...base,
      parsed: { kind: type === 'INCOME' ? 'PIX_IN' : 'PIX_OUT', type, amountCents: 30000 },
      suggestion: { ...base.suggestion, type, categoryName, cardLast4: null },
    };
  };

  for (const [type, generic] of [['EXPENSE', 'OTHER_EXPENSES'], ['INCOME', 'OTHER_INCOME']]) {
    scenario(`ACERTO-1 ${type}: "É um acerto" hides the category and confirms without one chosen, as ${generic}`, async () => {
      nextPeople = [PERSON];
      const view = await open(pix(type));
      try {
        assert.ok(categoryLabel(), 'precondition: a plain capture shows the category');
        await click(settleBox());
        assert.ok(!categoryLabel(), 'the settlement still shows the category');
        await click(confirmBtn());
        await flush(20);
        assert.equal(confirmedBodies().length, 1, 'the settlement was not confirmed');
        const [body] = confirmedBodies();
        assert.equal(body.categoryName, generic);
        assert.deepEqual(body.settlement, { personId: 'p1' });
      } finally { await view.cleanup(); }
    });
  }

  scenario('ACERTO-2 a suggested category is not sent with a settlement; unticking brings the category back as it was', async () => {
    nextPeople = [PERSON];
    const view = await open(pix('EXPENSE', 'SHOPPING'));
    try {
      await click(settleBox());
      await click(settleBox());
      assert.ok(categoryLabel(), 'the category did not come back');
      await click(confirmBtn());
      await flush(20);
      assert.equal(confirmedBodies()[0]?.categoryName, 'SHOPPING');
    } finally { await view.cleanup(); }
    nextPeople = [PERSON];
    const second = await open(pix('EXPENSE', 'SHOPPING'));
    try {
      await click(settleBox());
      await click(confirmBtn());
      await flush(20);
      assert.equal(confirmedBodies()[0]?.categoryName, 'OTHER_EXPENSES');
    } finally { await second.cleanup(); }
  });

  scenario('ACERTO-3 without the settlement the category is still asked for', async () => {
    nextPeople = [PERSON];
    const view = await open(pix('EXPENSE'));
    try {
      await click(confirmBtn());
      await flush(20);
      assert.equal(confirmedBodies().length, 0, 'confirmed without a category');
      assert.match(bodyText(), /Categoria\./);
    } finally { await view.cleanup(); }
  });

  scenario('ACERTO-4 a possible match: a settlement does not say the category would be lost', async () => {
    withMatch([{ ...PIZZA, categoryName: 'FOOD', date: '2026-12-06' }]);
    nextPeople = [PERSON];
    const view = await open(capture({ read: null }));
    await settled();
    try {
      await click(settleBox());
      assert.match(loseNote()?.textContent ?? '', /o acerto/);
      assert.doesNotMatch(loseNote().textContent ?? '', /a categoria/);
    } finally { await view.cleanup(); }
  });

  // ---- P49 ticket 05: the refusals come with their own code; the dialog shows the app's text (never the server's) ----
  const refusal = (status, code, params) =>
    B.ApiErrorLogic.toApiError(status, { success: false, error: { code, message: 'SERVER_SENTENCE_NEVER_SHOWN', ...(params ? { params } : {}) } });
  const errorToasts = () => globalThis.__toasts.filter(([kind]) => kind === 'error').map(([, m]) => m);

  scenario('P49-05a confirmed on another device (409 CAPTURE_NOT_PENDING): the toast says it is confirmed, the dialog closes and the list refreshes', async () => {
    const view = await open(capture({ read: null }));
    try {
      fake.confirm = async () => { throw refusal(409, 'CAPTURE_NOT_PENDING', { status: 'confirmed' }); };
      await click(confirmBtn());
      await flush(20);
      assert.equal(confirmedBodies().length, 1);
      assert.equal(view.done.count, 1, 'the 409 no longer closes the dialog');
      const [toast] = errorToasts();
      assert.match(toast ?? '', /confirmada/, `toast: ${toast}`);
      assert.doesNotMatch(toast ?? '', /SERVER_SENTENCE|confirmed|mudou em outro lugar/);
    } finally { await view.cleanup(); }
  });

  scenario('P49-05b "É o mesmo (ligar)" with a transaction that does not look like the capture (409 CAPTURE_LINK_MISMATCH): its text, and the list refreshes', async () => {
    withMatch();
    const view = await open(capture({ read: null }));
    await settled();
    try {
      fake.linkError = refusal(409, 'CAPTURE_LINK_MISMATCH');
      await click(btn(/^É o mesmo \(ligar\)$/));
      await flush(20);
      assert.equal(links().length, 1);
      assert.equal(view.done.count, 1);
      assert.match(errorToasts()[0] ?? '', /não parece a captura/);
    } finally { await view.cleanup(); }
  });

  scenario('P49-05c installments refused (400 INSTALLMENT_ONLY_CARD): the dialog stays open with the text of the code', async () => {
    const view = await open(capture({ read: null }));
    try {
      fake.confirm = async () => { throw refusal(400, 'INSTALLMENT_ONLY_CARD'); };
      await click(confirmBtn());
      await flush(20);
      assert.equal(view.done.count, 0, 'a 400 closed the dialog');
      assert.match(bodyText(), /só vale no cartão de crédito/);
      assert.doesNotMatch(bodyText(), /SERVER_SENTENCE|Não foi possível concluir/);
    } finally { await view.cleanup(); }
  });

  scenario('P49-05d a refusal still generic (409 CONFLICT, bill payment of ticket 06): the screen keeps its own sentence', async () => {
    const view = await open(capture({ read: null }));
    try {
      fake.confirm = async () => { throw refusal(409, 'CONFLICT'); };
      await click(confirmBtn());
      await flush(20);
      assert.equal(view.done.count, 1);
      assert.match(errorToasts()[0] ?? '', /Esta captura mudou em outro lugar/);
    } finally { await view.cleanup(); }
  });

  // ---- P49 ticket 06: the capture as the payment of bills; the refusals come with their own code ----
  // A capture of R$ 300,00 that the server says may pay two bills of the month (both suggested). Invented data only.
  const billCapture = () => ({ ...capture({ read: null, accountId: 'acc-main' }), id: 'cap-p49-06', mayPayBills: true });
  const billOptions = () => ({
    eligible: true, day: '2026-12-02', amount: 300,
    candidates: [
      { key: 'recurrence:condo', kind: 'recurrence', description: 'Condomínio Inventado', date: '2026-12-10', amount: 213.17, recurringId: 'condo', accountId: 'acc-main' },
      { key: 'recurrence:extra', kind: 'recurrence', description: 'Taxa Inventada', date: '2026-12-10', amount: 86.83, recurringId: 'extra', accountId: 'acc-main' },
    ],
    suggestion: ['recurrence:condo', 'recurrence:extra'],
  });
  async function openAsBills() {
    globalThis.__paymentOptions = billOptions();
    const view = await open(billCapture());
    const toggle = [...document.querySelectorAll('input[type="checkbox"]')].find((i) => /É pagamento de contas/.test(i.closest('label')?.textContent ?? ''));
    assert.ok(toggle, 'no "É pagamento de contas" switch');
    await click(toggle);
    await flush(10);
    return view;
  }
  const paymentCalls = () => fake.calls.filter((c) => c.kind === 'confirm' && /\/confirm-payment$/.test(c.url));

  scenario('P49-06a bills refused because the sum differs (400 CAPTURE_BILLS_SUM_MISMATCH): the dialog stays open with the difference as money', async () => {
    const view = await openAsBills();
    try {
      fake.confirm = async () => { throw refusal(400, 'CAPTURE_BILLS_SUM_MISMATCH', { difference: 41.39, direction: 'more' }); };
      await click(btn(/^Confirmar lançamento$/));
      await flush(20);
      assert.equal(paymentCalls().length, 1, 'the payment of bills was not sent');
      assert.equal(view.done.count, 0, 'a 400 closed the dialog');
      assert.match(bodyText(), /R\$\s41,39 a mais/);
      assert.doesNotMatch(bodyText(), /SERVER_SENTENCE|Não foi possível concluir|\{difference/);
    } finally { delete globalThis.__paymentOptions; await view.cleanup(); }
  });

  scenario('P49-06b a bill paid by another capture meanwhile (409 CAPTURE_BILL_ALREADY_PAID): its text, the dialog closes and the list refreshes', async () => {
    const view = await openAsBills();
    try {
      fake.confirm = async () => { throw refusal(409, 'CAPTURE_BILL_ALREADY_PAID'); };
      await click(btn(/^Confirmar lançamento$/));
      await flush(20);
      assert.equal(paymentCalls().length, 1);
      assert.equal(view.done.count, 1, 'the 409 no longer closes the dialog');
      const [toast] = errorToasts();
      assert.match(toast ?? '', /já foi paga por outra captura/, `toast: ${toast}`);
      assert.doesNotMatch(toast ?? '', /mudou em outro lugar|SERVER_SENTENCE/);
    } finally { delete globalThis.__paymentOptions; await view.cleanup(); }
  });

  // ---- P50 ticket 01: the line of the Caixa over the limit ----------------------------------------------------------
  // The REAL CaptureBacklogStrip (the Início and the Extrato draw it) under a router; the stub hook answers
  // `__captureBacklog`, as the server's `backlog`.
  if (B.CaptureBacklogStrip && B.MemoryRouter && B.useMoneyLocation) {
    const openStrip = async (backlog) => {
      document.body.innerHTML = '<div id="root"></div>';
      globalThis.__defaultHousehold = 'h1';
      globalThis.__captureBacklog = backlog;
      const qc = new B.QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
      const Where = () => B.createElement('output', { 'data-testid': 'where' }, B.useMoneyLocation().pathname);
      const root = B.createRoot(document.getElementById('root'));
      await B.act(async () => {
        root.render(B.createElement(B.QueryClientProvider, { client: qc },
          B.createElement(B.MemoryRouter, { initialEntries: ['/app/transactions'] }, B.createElement(B.CaptureBacklogStrip), B.createElement(Where))));
      });
      await flush(30);
      return {
        qc,
        cleanup: async () => {
          await B.act(async () => { root.unmount(); });
          document.body.innerHTML = '';
          globalThis.__captureBacklog = undefined;
        },
      };
    };
    const byId = (id) => document.querySelector(`[data-testid="${id}"]`);

    scenario('P50-01a Caixa over the limit: one line with one number; the "i" shows the age; a tap opens the Caixa', async () => {
      const view = await openStrip({ pending: 4, oldestWaitingDays: 3, overLimit: true });
      try {
        const open = byId('capture-backlog-open');
        assert.ok(open, `no line of the Caixa: ${bodyText().slice(0, 200)}`);
        assert.equal(open.textContent.trim(), 'Caixa com 4 capturas esperando');
        assert.equal(byId('capture-backlog-about'), null, 'the age shows before the tap on the "i"');
        await click(byId('capture-backlog-info'));
        assert.equal(byId('capture-backlog-about')?.textContent, 'A mais antiga espera há 3 dias');
        await click(open);
        assert.equal(byId('where').textContent, '/app/captures');
      } finally {
        await view.cleanup();
      }
    });

    scenario('P50-01b under the limit, or an older server without backlog: no line; going under the limit removes it without reloading', async () => {
      let view = await openStrip({ pending: 9, oldestWaitingDays: 1, overLimit: false });
      try {
        assert.equal(byId('capture-backlog'), null, 'a line under the limit');
      } finally {
        await view.cleanup();
      }
      view = await openStrip(undefined);
      try {
        assert.equal(byId('capture-backlog'), null, 'a line without backlog');
      } finally {
        await view.cleanup();
      }
      view = await openStrip({ pending: 10, oldestWaitingDays: 0, overLimit: true });
      try {
        assert.ok(byId('capture-backlog'), 'no line at 10 pending');
        // A confirm refreshes the captures queries; now 9 wait, all recent.
        globalThis.__captureBacklog = { pending: 9, oldestWaitingDays: 0, overLimit: false };
        await B.act(async () => { await view.qc.invalidateQueries({ queryKey: ['captures'] }); });
        await flush(20);
        assert.equal(byId('capture-backlog'), null, 'the line stayed after going under the limit');
      } finally {
        await view.cleanup();
      }
    });
  }
}
