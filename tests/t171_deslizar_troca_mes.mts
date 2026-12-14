import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// Deslizar na horizontal troca o mês do topo (Início, Extrato, Cartões, Gastos). A regra é pura, em utils/monthSwipe.ts;
// a ligação é o hook useMonthSwipe no <main> do MobileShell, que chama as mesmas ações dos botões do MonthSelector.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const S: any = await import(pathToFileURL(frontSrc('utils/monthSwipe.ts')).href);
const read = (rel: string): string => readFileSync(frontSrc(rel), 'utf8');

console.log('\n[Deslizar troca o mês]');

const W = 375;
const g = (dx: number, dy = 0, ms = 200, startX = 200, extra: Record<string, unknown> = {}) => ({
  startX,
  startY: 300,
  endX: startX + dx,
  endY: 300 + dy,
  durationMs: ms,
  viewportWidth: W,
  ...extra,
});

check('deslizar para a esquerda vai para o próximo mês', () => assert.equal(S.monthSwipeDirection(g(-100)), 'next'));
check('deslizar para a direita vai para o mês anterior', () => assert.equal(S.monthSwipeDirection(g(100)), 'previous'));
check('exatamente 60 px conta; 59 px não', () => {
  assert.equal(S.monthSwipeDirection(g(-60)), 'next');
  assert.equal(S.monthSwipeDirection(g(-59)), null);
});
check('movimento diagonal ou vertical não troca (|dx| > 1,5·|dy|)', () => {
  assert.equal(S.monthSwipeDirection(g(-100, 80)), null);
  assert.equal(S.monthSwipeDirection(g(-90, 60)), null); // 90 = 1,5 · 60: no limite ainda é diagonal
  assert.equal(S.monthSwipeDirection(g(-100, 60)), 'next');
  assert.equal(S.monthSwipeDirection(g(0, 200)), null);
});
check('rolagem vertical longa nunca troca o mês', () => assert.equal(S.monthSwipeDirection(g(30, 400)), null));
check('lento demais (> 600 ms) não é deslize; 600 ms ainda é', () => {
  assert.equal(S.monthSwipeDirection(g(-100, 0, 601)), null);
  assert.equal(S.monthSwipeDirection(g(-100, 0, 600)), 'next');
});
check('toque que começa a menos de 24 px das bordas é do sistema (voltar do Android)', () => {
  assert.equal(S.monthSwipeDirection(g(100, 0, 200, 10)), null);
  assert.equal(S.monthSwipeDirection(g(-100, 0, 200, W - 10)), null);
  assert.equal(S.monthSwipeDirection(g(100, 0, 200, 24)), 'previous');
  assert.equal(S.monthSwipeDirection(g(-100, 0, 200, W - 24)), 'next');
});
check('alvo bloqueado (rolagem horizontal, campo, diálogo, marcado) não troca', () => {
  assert.equal(S.monthSwipeDirection(g(-100, 0, 200, 200, { blocked: true })), null);
});
check('nos limites, sem ação disponível, o deslize não faz nada', () => {
  assert.equal(S.monthSwipeDirection(g(-100, 0, 200, 200, { canNext: false })), null);
  assert.equal(S.monthSwipeDirection(g(100, 0, 200, 200, { canPrevious: false })), null);
  assert.equal(S.monthSwipeDirection(g(100, 0, 200, 200, { canNext: false })), 'previous');
});

// Alvo bloqueado: elementos de mentira com a mesma forma do DOM que a função lê.
interface Fake {
  tagName: string;
  parentElement: Fake | null;
  attrs: Record<string, string>;
  overflowX: string;
  scrollWidth: number;
  clientWidth: number;
  isContentEditable?: boolean;
}
const el = (parent: Fake | null, o: Partial<Fake> = {}): Fake => ({
  tagName: 'DIV',
  parentElement: parent,
  attrs: {},
  overflowX: 'visible',
  scrollWidth: 100,
  clientWidth: 100,
  ...o,
});
const adapter = {
  attr: (n: Fake, name: string) => n.attrs[name] ?? null,
  overflowX: (n: Fake) => n.overflowX,
};
const blocked = (n: Fake): boolean => S.isMonthSwipeBlocked(n, adapter);
const root = el(null);

check('texto e cartões comuns não bloqueiam', () => assert.equal(blocked(el(el(root))), false));
check('data-no-month-swipe no próprio alvo ou em um ancestral bloqueia', () => {
  assert.equal(blocked(el(root, { attrs: { 'data-no-month-swipe': '' } })), true);
  const marked = el(root, { attrs: { 'data-no-month-swipe': 'true' } });
  assert.equal(blocked(el(el(marked))), true);
});
check('ancestral com overflow-x auto/scroll e conteúdo mais largo bloqueia', () => {
  const carousel = el(root, { overflowX: 'auto', scrollWidth: 900, clientWidth: 300 });
  assert.equal(blocked(el(el(carousel))), true);
  assert.equal(blocked(el(root, { overflowX: 'scroll', scrollWidth: 900, clientWidth: 300 })), true);
});
check('overflow-x auto sem conteúdo mais largo não bloqueia (a rolagem vertical do <main> não conta)', () => {
  const main = el(root, { overflowX: 'auto', scrollWidth: 300, clientWidth: 300 });
  assert.equal(blocked(el(main)), false);
});
check('o elemento de rolagem da própria tela (<main>) não bloqueia, mesmo com overflow-x computado e conteúdo 1 px mais largo', () => {
  const main = el(root, { overflowX: 'auto', scrollWidth: 399, clientWidth: 375 });
  const inner = el(main);
  assert.equal(S.isMonthSwipeBlocked(inner, adapter, main), false);
  const carousel = el(main, { overflowX: 'auto', scrollWidth: 900, clientWidth: 300 });
  assert.equal(S.isMonthSwipeBlocked(el(carousel), adapter, main), true);
  assert.equal(S.isMonthSwipeBlocked(el(main, { attrs: { 'data-no-month-swipe': '' } }), adapter, main), true);
});
check('campos de texto, select e contenteditable bloqueiam', () => {
  for (const tagName of ['INPUT', 'TEXTAREA', 'SELECT']) assert.equal(blocked(el(root, { tagName })), true, tagName);
  assert.equal(blocked(el(el(root, { isContentEditable: true }))), true);
});
check('diálogo ou folha aberta (role=dialog, aria-modal) bloqueia', () => {
  assert.equal(blocked(el(el(root, { attrs: { role: 'dialog' } }))), true);
  assert.equal(blocked(el(root, { attrs: { 'aria-modal': 'true' } })), true);
});
check('gráfico com arraste (role=slider, input range) bloqueia', () => {
  assert.equal(blocked(el(root, { attrs: { role: 'slider' } })), true);
});

// Ligação: a ação do deslize é a mesma dos botões.
check('swipeMonthAction chama previousMonth / nextMonth conforme a direção', () => {
  const calls: string[] = [];
  const actions = { previousMonth: () => calls.push('prev'), nextMonth: () => calls.push('next') };
  S.runMonthSwipe('next', actions);
  S.runMonthSwipe('previous', actions);
  S.runMonthSwipe(null, actions);
  assert.deepEqual(calls, ['next', 'prev']);
});

const shell = read('components/mobile/MobileShell.tsx');
const hook = read('hooks/useMonthSwipe.ts');
check('o MobileShell liga o gesto ao <main>, só nas telas com seletor, com as ações do contexto do mês', () => {
  assert.match(shell, /useMonthSwipe\(/);
  assert.match(shell, /useSelectedMonth\(\)/);
  assert.match(shell, /useMonthSwipe\(mainRef,\s*showMonth/);
  assert.match(shell, /previousMonth/);
  assert.match(shell, /nextMonth/);
});
check('o hook usa a regra pura e respeita prefers-reduced-motion', () => {
  assert.match(hook, /monthSwipeDirection/);
  assert.match(hook, /isMonthSwipeBlocked/);
  assert.match(hook, /prefers-reduced-motion/);
});
check('a troca de mês continua nos botões (acessibilidade)', () => {
  const sel = read('components/mobile/MonthSelector.tsx');
  assert.match(sel, /onClick=\{previousMonth\}/);
  assert.match(sel, /onClick=\{nextMonth\}/);
});
