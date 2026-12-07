import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';
import { check, frontSrc } from './harness.mts';

// Botão voltar do Android com um diálogo aberto (defeito visto no A55 em 07/12/2026): com "Registrar movimento",
// "Informar cotação" ou "Alocação planejada" aberto, o voltar saía da tela em vez de fechar o diálogo. Todos esses
// diálogos são feitos com DialogShell (components/people/ui.tsx), que não abria uma camada de voltar (useBackLayer).
//
// O voltar nativo (native/nativeBack.ts) fecha a camada de cima quando getOpenLayers() não está vazio; sem camada, ele
// volta uma tela. Aqui o DialogShell real é montado sob jsdom numa largura de celular, e o voltar é o history.back()
// que o nativeBack faz.

console.log('\n[dialog back] DialogShell + useBackLayer');

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost/app/investimentos/posicao' });
const g = globalThis as Record<string, unknown>;
const win = dom.window as unknown as Window & typeof globalThis;
// Largura de celular: o useBackLayer só abre camada abaixo de 768 px.
win.matchMedia = ((query: string) => ({
  matches: query.includes('max-width: 767px'), media: query, onchange: null,
  addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false,
})) as unknown as typeof window.matchMedia;
for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'Node', 'KeyboardEvent', 'PopStateEvent', 'getComputedStyle']) {
  Object.defineProperty(g, key, { value: key === 'getComputedStyle' ? win.getComputedStyle.bind(win) : (win as unknown as Record<string, unknown>)[key], configurable: true, writable: true });
}
g.IS_REACT_ACT_ENVIRONMENT = true;

const React = await import('react');
const { act } = React as unknown as { act: (fn: () => unknown) => Promise<void> };
const { createRoot } = await import('react-dom/client');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const ui: any = await import(pathToFileURL(frontSrc('components/people/ui.tsx')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const layers: any = await import(pathToFileURL(frontSrc('hooks/useBackLayer.ts')).href);

const tick = () => new Promise((resolve) => setTimeout(resolve, 30));
const dialogOpen = () => document.querySelector('[role="dialog"]') !== null;

/** Monta a tela com um diálogo aberto; devolve como fechar a montagem. */
async function mountScreen(canClose: boolean): Promise<{ closes: () => number; unmount: () => Promise<void> }> {
  let closeCount = 0;
  const Screen = () => {
    const [open, setOpen] = React.useState(true);
    return React.createElement(ui.DialogShell, {
      open, canClose, titleId: 't92-title', title: 'Registrar movimento',
      onClose: () => { closeCount += 1; setOpen(false); },
      children: React.createElement('input', { 'aria-label': 'Valor' }),
    });
  };
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => { root.render(React.createElement(Screen)); });
  await tick();
  return {
    closes: () => closeCount,
    unmount: async () => { await act(async () => { root.unmount(); }); host.remove(); await tick(); },
  };
}

{
  const screen = await mountScreen(true);
  const pathBefore = window.location.pathname;
  const layersWhileOpen = [...layers.getOpenLayers()];
  await act(async () => { window.history.back(); await tick(); });
  const stillOpen = dialogOpen();
  const closes = screen.closes();
  const layersAfter = [...layers.getOpenLayers()];
  await screen.unmount();

  check('DialogShell aberto no celular abre uma camada de voltar (o voltar nativo fecha a camada, não a tela)', () => {
    assert.equal(layersWhileOpen.length, 1, `camadas abertas com o diálogo: ${JSON.stringify(layersWhileOpen)}`);
  });
  check('voltar com um DialogShell aberto fecha o diálogo e mantém a tela', () => {
    assert.equal(stillOpen, false, 'o diálogo continuou aberto depois do voltar');
    assert.equal(closes, 1, 'onClose chamado uma vez');
    assert.equal(window.location.pathname, pathBefore);
    assert.deepEqual(layersAfter, []);
  });
}

{
  const screen = await mountScreen(false);
  await act(async () => { window.history.back(); await tick(); });
  const stillOpen = dialogOpen();
  const closes = screen.closes();
  await screen.unmount();
  check('voltar com um pedido em andamento (canClose falso) não fecha o diálogo, como o ESC e o X', () => {
    assert.equal(closes, 0);
    assert.equal(stillOpen, true);
  });
}

check('todo diálogo de investimentos passa pelo DialogShell ou pelo useBackLayer', () => {
  const dir = frontSrc('components/investments');
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.tsx'))) {
    const src = readFileSync(`${dir}/${file}`, 'utf8');
    const ownsOverlay = /role="dialog"|aria-modal|fixed inset-0/.test(src);
    if (ownsOverlay) assert.ok(/useBackLayer\(/.test(src), `${file} desenha a própria camada sem useBackLayer`);
  }
});

for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'Node', 'KeyboardEvent', 'PopStateEvent', 'getComputedStyle', 'IS_REACT_ACT_ENVIRONMENT']) delete g[key];
dom.window.close();
