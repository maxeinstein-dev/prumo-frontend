// P47 #15: the panel "Regras de conta das capturas" of Ajustes › Conexões. Each bank starts closed with a summary
// ("Nubank · 2 de 5 com conta"); its five selectors open with a tap. The intro is in the "i" of the title. "Salvar contas"
// stays in reach. Drives the REAL CaptureRulesCard at a phone width and at a computer width. Invented data only.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { atWidth } from './demo-guard.mjs';
import { lendDom } from './dom-lend.mjs';

export function registerCaptureRulesScenarios({ B, w, scenario, flush, click }) {
  if (!B.CaptureRulesCard) return;
  const ptBR = JSON.parse(fs.readFileSync(new URL('../../src/i18n/pt-BR.json', import.meta.url), 'utf8'));
  let current = null;
  let restore = null;
  async function mount() {
    document.body.innerHTML = '<div id="root"></div>';
    restore = lendDom(w);
    globalThis.__translations = ptBR;
    globalThis.__accountsPayload = { accounts: [
      { id: 'acc-a', householdId: 'h1', name: 'Conta inventada', type: 'CHECKING', isActive: true },
      { id: 'acc-b', householdId: 'h1', name: 'Cartão inventado', type: 'CREDIT', isActive: true },
    ], totals: [] };
    globalThis.__captureRules = [
      { package: 'com.nu.production', kind: 'CARD_PURCHASE', accountId: 'acc-b' },
      { package: 'com.nu.production', kind: 'PIX_OUT', accountId: 'acc-a' },
    ];
    delete globalThis.__captureRulesSaved;
    const qc = new B.QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
    const root = B.createRoot(document.getElementById('root'));
    await B.act(async () => { root.render(B.createElement(B.QueryClientProvider, { client: qc }, B.createElement(B.CaptureRulesCard, { householdId: 'h1', canEdit: true }))); });
    current = root;
    await flush(40);
  }
  async function unmount() {
    if (current) { const r = current; current = null; await B.act(async () => { r.unmount(); }); }
    document.body.innerHTML = '';
    delete globalThis.__translations;
    delete globalThis.__captureRules;
    restore?.();
    restore = null;
  }
  const as = (name, fn) => scenario(name, async () => { try { await fn(); } finally { await unmount(); } });
  const text = () => document.body.textContent ?? '';
  const selects = () => [...document.querySelectorAll('select[data-testid="select-combobox"]')];
  const bankToggle = (label) => [...document.querySelectorAll('[data-testid="capture-rules-bank"]')].find((b) => b.textContent.includes(label));

  for (const wide of [false, true]) {
    const suffix = wide ? ' (computer)' : '';
    as(`P47-15a the banks start closed with a summary; the five selectors of one open with a tap; the intro is in the "i"${suffix}`, async () => {
      await atWidth(w, wide, async () => {
        await mount();
        assert.equal(selects().length, 0, `${selects().length} selectors on the screen before any tap`);
        assert.match(text(), /Nubank · 2 de 5 com conta/);
        assert.match(text(), /Mercado Pago · 0 de 5 com conta/);
        assert.ok(!text().includes('Escolha em qual cont'), 'the intro is a fixed paragraph');
        const nu = bankToggle('Nubank');
        assert.equal(nu.getAttribute('aria-expanded'), 'false');
        await click(nu);
        assert.equal(nu.getAttribute('aria-expanded'), 'true');
        assert.equal(selects().length, 5, 'the five selectors of the bank do not open');
        // "Salvar contas" in reach: change one and save
        const sel = selects()[2];
        await B.act(async () => { sel.value = 'acc-a'; sel.dispatchEvent(new w.Event('change', { bubbles: true })); });
        await flush(5);
        const save = [...document.querySelectorAll('button')].find((b) => /^Salvar/.test(b.textContent.trim()));
        assert.ok(save && !save.disabled, 'Salvar contas out of reach');
        await click(save);
        await flush(10);
        assert.ok(globalThis.__captureRulesSaved, 'nothing saved');
        assert.match(text(), /Nubank · 3 de 5 com conta/);
        await click(document.querySelector('[data-testid="panel-info"]'));
        assert.ok(document.querySelector('[data-testid="panel-info-text"]')?.textContent.length > 20, 'the "i" opens no text');
      });
    });
  }
}
