// P47 #04: the REAL Fluxo screen at a phone width, served by the answers of the public demo (tests/dialog-sim/demo-guard.mjs).
// The six help texts leave the front for the "i"; the situation is one line; "Por dia" and "Por mês" are tabs; a day item
// is one line and shows the balance at the end of the day with a tap. Every value is invented (the demo's).
import assert from 'node:assert/strict';
import { countMoney, serveDemo } from './demo-guard.mjs';
import { lendDom } from './dom-lend.mjs';

const HELP = [
  /usando só o que já se sabe/i, // the description of the screen
  /Conta só o que já se sabe/i, // the note of "Pode gastar"
  /Menor saldo livre até lá/i, // the detail of "Pode gastar"
  /são estimados/i, // the notice of the estimated values
  /Não inclui o gasto do dia a dia/i, // what is not included
  /A fatura conta no mês em que vence/i, // the hint of "Por mês"
];

export function registerCashFlowScenarios({ B, w, fake, scenario, flush, all, click }) {
  let current = null;
  let restore = null;
  let originalMatchMedia;

  async function mount(wide = false) {
    document.body.innerHTML = '<div id="root"></div>';
    restore = lendDom(w);
    originalMatchMedia = w.matchMedia;
    w.matchMedia = (query) => ({ matches: !wide && /max-width/.test(query), media: query, onchange: null,
      addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false });
    globalThis.__currentUser = { uid: 'demo-user' };
    globalThis.__defaultHousehold = 'demo-casa';
    globalThis.__translations = undefined;
    serveDemo(fake, B);
    const client = new B.QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
    const root = B.createRoot(document.getElementById('root'));
    await B.act(async () => {
      root.render(B.createElement(B.QueryClientProvider, { client },
        B.createElement(B.MemoryRouter, { initialEntries: ['/app/cash-flow'] }, B.createElement(B.SelectedMonthProvider, null, B.createElement(B.CashFlowPage)))));
    });
    current = { root };
    await flush(80);
  }
  async function unmount() {
    if (current) { const { root } = current; current = null; await B.act(async () => { root.unmount(); }); }
    document.body.innerHTML = '';
    if (originalMatchMedia !== undefined) w.matchMedia = originalMatchMedia;
    restore?.();
    restore = null;
  }
  const as = (name, fn) => scenario(name, async () => { try { await fn(); } finally { await unmount(); } });
  const text = () => document.body.textContent ?? '';
  const byId = (id) => document.querySelector(`[data-testid="${id}"]`);

  // P47 #21: the same screen on the computer (768 px and up): every scenario runs at both widths
  for (const wide of [false, true]) {
    const suffix = wide ? ' (computer)' : '';
    as(`P47-4a none of the six help texts is on the front; they open with the "i"${suffix}`, async () => {
      await mount(wide);
      assert.ok(byId('spendable-card'), 'the Fluxo of the demo did not draw "Pode gastar"');
      for (const help of HELP) assert.doesNotMatch(text(), help, `on the front: ${help}`);
      await click(byId('cash-flow-info'));
      const panel = byId('cash-flow-help').textContent;
      for (const help of HELP) assert.match(panel, help, `not in the "i": ${help}`);
    });

    as(`P47-4b one situation line instead of "Menor saldo" and "Primeiro dia negativo"${suffix}`, async () => {
      await mount(wide);
      assert.doesNotMatch(text(), /Menor saldo\b|Primeiro dia negativo/);
      assert.match(byId('cash-flow-situation').textContent, /Nenhum dia negativo|Fica negativo em/);
    });

    as(`P47-4c "Por dia" and "Por mês" are tabs: only one list is mounted at a time${suffix}`, async () => {
      await mount(wide);
      const tabs = all('[role="tab"]');
      assert.deepEqual(tabs.map((t) => t.textContent.trim()), ['Por dia', 'Por mês']);
      assert.equal(byId('cash-flow-months'), null, 'the list of months is mounted before choosing the tab');
      await click(tabs[1]);
      await flush(30);
      assert.ok(byId('cash-flow-months'), 'no list of months after choosing the tab');
      // Inside the tab the list has no title nor fixed help of its own (the tab names it; the help is in the "i")
      assert.doesNotMatch(byId('cash-flow-months').textContent, /Mês a mês|A fatura conta no mês em que vence/);
      assert.equal(byId('cash-flow-days'), null, 'the list of days stays mounted');
    });

    as(`P47-4d a day item is one line; the balance at the end of the day shows with a tap${suffix}`, async () => {
      await mount(wide);
      assert.doesNotMatch(text(), /Saldo no fim do dia/);
      const item = all('[data-testid="cash-flow-day-item"]')[0];
      assert.ok(item, 'no day item');
      await click(item.querySelector('button'));
      assert.match(text(), /Saldo no fim do dia/);
    });

    as(`P47-4e "Simular compra" is still on the screen${suffix}`, async () => {
      await mount(wide);
      assert.ok(byId('spendable-card-simulate'));
    });

    as(`P47-21b "Simular compra" takes the focus when it opens and gives it back to its button with Esc${suffix}`, async () => {
      await mount(wide);
      const trigger = byId('spendable-card-simulate');
      trigger.focus();
      await click(trigger);
      await flush(10);
      const dialog = document.querySelector('[data-testid="purchase-simulator"] [role="dialog"]');
      assert.ok(dialog, 'the simulator did not open');
      assert.ok(dialog.contains(document.activeElement), `the focus stayed outside the dialog (${document.activeElement?.tagName})`);
      // Tab stays inside the window (it says aria-modal): from the last control it goes back to the first, and back
      const controls = [...dialog.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])')];
      controls.at(-1).focus();
      await B.act(async () => { controls.at(-1).dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })); });
      assert.ok(document.activeElement === controls[0], 'Tab left the window from its last control');
      await B.act(async () => { controls[0].dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true })); });
      assert.ok(document.activeElement === controls.at(-1), 'Shift+Tab left the window from its first control');
      await B.act(async () => { w.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
      await flush(10);
      assert.equal(document.querySelector('[data-testid="purchase-simulator"]'), null, 'Esc did not close the simulator');
      assert.ok(document.activeElement === trigger, 'the focus did not come back to "Simular compra"');
    });

    as(`P47-21c the confirmation ("Marcar como feito") takes the focus and gives it back to its button with Esc${suffix}`, async () => {
      document.body.innerHTML = '<div id="root"></div>';
      restore = lendDom(w);
      globalThis.__translations = undefined;
      const root = B.createRoot(document.getElementById('root'));
      // The opener and the confirmation, rendered again on each change (the bundle exports no useState)
      const render = (open) => root.render(B.createElement('div', null,
        B.createElement('button', { type: 'button', 'data-testid': 'opener', onClick: () => render(true) }, 'Marcar como feito'),
        B.createElement(B.ConfirmModal, { isOpen: open, onClose: () => render(false), onConfirm: () => {}, title: 'Marcar como feito?', message: 'Exemplo', variant: 'info' })));
      await B.act(async () => { render(false); });
      current = { root };
      const opener = byId('opener');
      opener.focus();
      await click(opener);
      await flush(5);
      const dialog = document.querySelector('[role="dialog"]');
      assert.ok(dialog, 'the confirmation is not announced as a dialog');
      assert.ok(dialog.contains(document.activeElement), `the focus stayed outside (${document.activeElement?.tagName})`);
      await B.act(async () => { w.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
      await flush(5);
      assert.equal(document.querySelector('[role="dialog"]'), null, 'Esc did not close it');
      assert.ok(document.activeElement === opener, 'the focus did not come back');
    });

    as(`P47-22g the question "Descartar o que você digitou?" starts on "Continuar editando" and gives the focus back to the field with Esc${suffix}`, async () => {
      document.body.innerHTML = '<div id="root"></div>';
      restore = lendDom(w);
      globalThis.__translations = undefined;
      const root = B.createRoot(document.getElementById('root'));
      const render = (asking) => root.render(B.createElement('div', null,
        B.createElement('input', { 'data-testid': 'field', 'aria-label': 'Descrição' }),
        asking ? B.createElement(B.DiscardConfirm, { onKeep: () => render(false), onDiscard: () => {} }) : null));
      await B.act(async () => { render(false); });
      current = { root };
      const field = byId('field');
      field.focus();
      await B.act(async () => { render(true); });
      await flush(5);
      const question = document.querySelector('[role="alertdialog"]');
      assert.ok(question, 'the question did not open');
      assert.match(document.activeElement?.textContent ?? '', /Continuar editando/, 'the question does not start on "Continuar editando"');
      await B.act(async () => { w.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
      await flush(5);
      assert.equal(document.querySelector('[role="alertdialog"]'), null, 'Esc did not answer "Continuar editando"');
      assert.ok(document.activeElement === field, `the focus did not come back to the field (${document.activeElement?.tagName})`);
    });

    as(`P47-22h a confirmation opened by an item of a row menu gives the focus back to the menu's button${suffix}`, async () => {
      document.body.innerHTML = '<div id="root"></div>';
      restore = lendDom(w);
      globalThis.__translations = undefined;
      const root = B.createRoot(document.getElementById('root'));
      // The row menu: its button, then its items; choosing "Excluir" closes the menu and opens the confirmation at once
      const render = (state) => root.render(B.createElement('div', null,
        B.createElement('button', { type: 'button', 'data-testid': 'menu-button', onClick: () => render('menu') }, 'Mais opções'),
        // Like the Radix popover: the menu gives the focus back to its button a moment after it closed
        state === 'menu' ? B.createElement('button', { type: 'button', 'data-testid': 'menu-delete', onClick: () => { render('confirm'); setTimeout(() => byId('menu-button')?.focus(), 0); } }, 'Excluir') : null,
        B.createElement(B.ConfirmModal, { isOpen: state === 'confirm', onClose: () => render('none'), onConfirm: () => {}, title: 'Excluir?', message: 'Exemplo' })));
      await B.act(async () => { render('none'); });
      current = { root };
      const button = byId('menu-button');
      button.focus();
      await click(button);
      byId('menu-delete').focus();
      await click(byId('menu-delete'));
      await B.act(async () => { await new Promise((r) => setTimeout(r, 120)); });
      await flush(5);
      assert.ok(document.querySelector('[role="dialog"]')?.contains(document.activeElement), `the focus is not in the confirmation (${document.activeElement?.textContent})`);
      await B.act(async () => { w.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
      await flush(5);
      assert.ok(document.activeElement === button, `the focus did not come back to the menu's button (${document.activeElement?.tagName})`);
    });

    as(`P47-22j a field a window opens right away in a popover (outside the window) keeps the focus${suffix}`, async () => {
      document.body.innerHTML = '<div id="root"></div>';
      restore = lendDom(w);
      globalThis.__translations = undefined;
      const root = B.createRoot(document.getElementById('root'));
      // Like the category picker of the form: its search field lives in a portal and takes the focus as soon as it opens
      const render = (open) => root.render(B.createElement('div', null,
        B.createElement('button', { type: 'button', 'data-testid': 'opener', onClick: () => { render(true); setTimeout(() => byId('popover-search')?.focus(), 10); } }, 'Abrir'),
        open ? B.createElement('input', { 'data-testid': 'popover-search', 'aria-label': 'Buscar categoria' }) : null,
        B.createElement(B.ConfirmModal, { isOpen: open, onClose: () => render(false), onConfirm: () => {}, title: 'Exemplo?', message: 'Exemplo' })));
      await B.act(async () => { render(false); });
      current = { root };
      byId('opener').focus();
      await click(byId('opener'));
      await B.act(async () => { await new Promise((r) => setTimeout(r, 150)); });
      assert.ok(document.activeElement === byId('popover-search'), `the window pulled the focus back from the field (${document.activeElement?.tagName})`);
    });

    as(`P47-22i "Excluir parcelas" is a window: focus in, Esc closes, focus back${suffix}`, async () => {
      document.body.innerHTML = '<div id="root"></div>';
      restore = lendDom(w);
      globalThis.__translations = undefined;
      const root = B.createRoot(document.getElementById('root'));
      const render = (open) => root.render(B.createElement('div', null,
        B.createElement('button', { type: 'button', 'data-testid': 'opener', onClick: () => render(true) }, 'Excluir'),
        B.createElement(B.InstallmentDeleteModal, { isOpen: open, onClose: () => render(false), onDelete: () => {}, description: 'Compra de exemplo', installmentNumber: 2, totalInstallments: 5, amount: 100 })));
      await B.act(async () => { render(false); });
      current = { root };
      const opener = byId('opener');
      opener.focus();
      await click(opener);
      await flush(5);
      const dialog = document.querySelector('[role="dialog"]');
      assert.ok(dialog, '"Excluir parcelas" is not announced as a window');
      assert.ok(dialog.contains(document.activeElement), `the focus stayed outside (${document.activeElement?.tagName})`);
      // An Esc a select or popover inside the window already answered (defaultPrevented, as Radix does) closes only that
      const handled = new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
      handled.preventDefault();
      await B.act(async () => { w.dispatchEvent(handled); });
      await flush(5);
      assert.ok(document.querySelector('[role="dialog"]'), 'an Esc already answered by a popover closed the window too');
      await B.act(async () => { w.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
      await flush(5);
      assert.equal(document.querySelector('[role="dialog"]'), null, 'Esc did not close it');
      assert.ok(document.activeElement === opener, 'the focus did not come back');
    });

    as(`P47-4f guard: Fluxo on the answers of the demo shows at most 15 values of money${suffix}`, async () => {
      await mount(wide);
      const count = countMoney(text());
      assert.ok(count <= 15, `Fluxo shows ${count} values of money (goal: at most 15)`);
    });

    as(`P47-21a today's balance and the balance at the end of the period open with the "i"${suffix}`, async () => {
      await mount(wide);
      await click(byId('cash-flow-info'));
      assert.match(byId('cash-flow-help').textContent, /Saldo de hoje/);
      assert.match(byId('cash-flow-help').textContent, /Saldo em \d{2}\/\d{2}/);
    });
  }
}
