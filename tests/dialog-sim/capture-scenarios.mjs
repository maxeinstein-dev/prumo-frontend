// P31 L2: the confirmation of a captured purchase opens "Parcelada em" with the installments the notification read, and
// keeps that count when the user picks the card afterwards. Drives the REAL CaptureConfirmModal (bundled by build.mjs);
// the confirm goes through stubs/api.ts (fake.confirm) so the scenario reads the body that was sent. Invented data only.
import assert from 'node:assert/strict';

export function registerCaptureScenarios({ B, w, fake, scenario, flush, all, btn, click }) {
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

  // Opens the real dialog; returns what the scenario needs and a cleanup that always runs.
  async function open(item) {
    document.body.innerHTML = '<div id="root"></div>';
    w.localStorage.clear();
    globalThis.__accountsPayload = { accounts: ACCOUNTS, totals: [] };
    globalThis.__toasts = [];
    fake.calls = [];
    fake.people = async () => ({ status: 200, body: { success: true, data: [] } });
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
}
