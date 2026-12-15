// P47 #08: the common header of the inner screens. The description is no fixed paragraph under the title any more: it
// opens with the "i" by the title (both widths). A screen without a description gets no "i".
import assert from 'node:assert/strict';
import { atWidth } from './demo-guard.mjs';
import { lendDom } from './dom-lend.mjs';

export function registerPageHeaderScenarios({ B, w, scenario, flush, click }) {
  let current = null;
  let restore = null;
  async function mount(props) {
    document.body.innerHTML = '<div id="root"></div>';
    restore = lendDom(w);
    globalThis.__translations = undefined;
    const root = B.createRoot(document.getElementById('root'));
    await B.act(async () => { root.render(B.createElement(B.PageHeader, props, B.createElement('button', { type: 'button' }, 'Nova meta'))); });
    current = { root };
    await flush(5);
  }
  async function unmount() {
    if (current) { const { root } = current; current = null; await B.act(async () => { root.unmount(); }); }
    document.body.innerHTML = '';
    restore?.();
    restore = null;
  }
  const as = (name, fn) => scenario(name, async () => { try { await fn(); } finally { await unmount(); } });
  const text = () => document.body.textContent ?? '';
  const info = () => document.querySelector('[data-testid="page-header-info"]');
  const PHRASE = 'Acompanhe o que falta para cada meta, mês a mês.';

  for (const wide of [false, true]) {
    const suffix = wide ? ' (computer)' : '';
    as(`P47-8a the description is not on the screen when it opens; the "i" opens and closes it${suffix}`, async () => {
      await atWidth(w, wide, async () => {
        await mount({ title: 'Metas', description: PHRASE });
        assert.ok(!text().includes(PHRASE), 'the description is a fixed paragraph under the title');
        const button = info();
        assert.ok(button, 'no "i" by the title');
        assert.equal(button.getAttribute('aria-label'), 'Sobre Metas');
        assert.equal(button.getAttribute('aria-expanded'), 'false');
        await click(button);
        assert.ok(text().includes(PHRASE), 'the "i" does not open the description');
        assert.equal(button.getAttribute('aria-expanded'), 'true');
        await click(button);
        assert.ok(!text().includes(PHRASE), 'the "i" does not close it');
        assert.ok(text().includes('Nova meta'), 'the buttons of the header are gone');
      });
    });

    as(`P47-8b a screen without a description gets no "i"${suffix}`, async () => {
      await atWidth(w, wide, async () => {
        await mount({ title: 'Metas' });
        assert.equal(info(), null);
      });
    });
  }
}
