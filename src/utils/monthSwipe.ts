/**
 * Deslizar na horizontal troca o mês do topo (mesmas ações dos botões do MonthSelector). Regras puras aqui; o hook
 * hooks/useMonthSwipe.ts só lê os toques e chama estas funções.
 */
export const SWIPE_MIN_DX = 60;
export const SWIPE_DIRECTION_RATIO = 1.5;
export const SWIPE_MAX_MS = 600;
/** Toques que começam tão perto da borda são do sistema (gesto de voltar do Android). */
export const SWIPE_EDGE_PX = 24;

export type MonthSwipeDirection = 'next' | 'previous';

export interface MonthSwipeGesture {
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  durationMs: number;
  viewportWidth: number;
  /** O alvo do toque não aceita o gesto (ver isMonthSwipeBlocked). */
  blocked?: boolean;
  /** Falsos quando o botão correspondente estaria desabilitado. */
  canNext?: boolean;
  canPrevious?: boolean;
}

/** Esquerda = próximo mês, direita = mês anterior; null quando não é um deslize claro ou a ação não está disponível. */
export function monthSwipeDirection(g: MonthSwipeGesture): MonthSwipeDirection | null {
  if (g.blocked) return null;
  if (g.startX < SWIPE_EDGE_PX || g.startX > g.viewportWidth - SWIPE_EDGE_PX) return null;
  if (g.durationMs > SWIPE_MAX_MS) return null;
  const dx = g.endX - g.startX;
  const dy = g.endY - g.startY;
  if (Math.abs(dx) < SWIPE_MIN_DX) return null;
  if (!(Math.abs(dx) > SWIPE_DIRECTION_RATIO * Math.abs(dy))) return null;
  if (dx < 0) return g.canNext === false ? null : 'next';
  return g.canPrevious === false ? null : 'previous';
}

/** O pedaço do DOM que a regra de alvo lê. */
export interface SwipeNode {
  tagName: string;
  parentElement: SwipeNode | null;
  scrollWidth: number;
  clientWidth: number;
  isContentEditable?: boolean;
}

export interface SwipeNodeReader<N> {
  attr: (node: N, name: string) => string | null;
  overflowX: (node: N) => string;
}

export const NO_MONTH_SWIPE_ATTR = 'data-no-month-swipe';

/**
 * O gesto não vale quando começa em: elemento marcado com data-no-month-swipe (ou dentro de um), rolagem horizontal
 * que de fato rola (carrossel; o `host`, elemento de rolagem da tela, não conta), campo de texto/seleção/edição, controle de arraste (slider) ou diálogo/folha aberta.
 */
export function isMonthSwipeBlocked<N extends SwipeNode>(start: N | null, reader: SwipeNodeReader<N>, host?: N | null): boolean {
  for (let node: N | null = start; node; node = node.parentElement as N | null) {
    const tag = node.tagName.toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || node.isContentEditable) return true;
    if (reader.attr(node, NO_MONTH_SWIPE_ATTR) !== null) return true;
    const role = reader.attr(node, 'role');
    if (role === 'dialog' || role === 'alertdialog' || role === 'slider') return true;
    if (reader.attr(node, 'aria-modal') === 'true') return true;
    // O elemento de rolagem da própria tela (host) rola na vertical e tem overflow-x computado como auto: não é carrossel.
    if (node === host) continue;
    const overflow = reader.overflowX(node);
    if ((overflow === 'auto' || overflow === 'scroll') && node.scrollWidth > node.clientWidth) return true;
  }
  return false;
}

export interface MonthActions {
  previousMonth: () => void;
  nextMonth: () => void;
}

/** A mesma ação dos botões do seletor de mês. */
export function runMonthSwipe(direction: MonthSwipeDirection | null, actions: MonthActions): void {
  if (direction === 'next') actions.nextMonth();
  else if (direction === 'previous') actions.previousMonth();
}
