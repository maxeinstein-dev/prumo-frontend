import { useEffect, useRef, type RefObject } from 'react';
import { isMonthSwipeBlocked, monthSwipeDirection, runMonthSwipe, type MonthActions, type MonthSwipeDirection } from '../utils/monthSwipe';

interface Touch0 {
  x: number;
  y: number;
  at: number;
  blocked: boolean;
}

/** Transição curta do conteúdo (entra pelo lado de onde o mês novo "vem"); nada com prefers-reduced-motion. */
function slideContent(el: HTMLElement, direction: MonthSwipeDirection): void {
  if (typeof el.animate !== 'function') return;
  if (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const from = direction === 'next' ? 24 : -24;
  el.animate(
    [
      { opacity: 0.4, transform: `translateX(${from}px)` },
      { opacity: 1, transform: 'translateX(0)' },
    ],
    { duration: 180, easing: 'ease-out' },
  );
}

/**
 * Deslizar na horizontal troca o mês (esquerda = próximo, direita = anterior) no elemento de rolagem da tela. Só ativo
 * quando a tela usa o seletor de mês. As regras estão em utils/monthSwipe.ts. Toque apenas: o mouse nunca troca.
 */
export function useMonthSwipe(ref: RefObject<HTMLElement | null>, enabled: boolean, actions: MonthActions): void {
  const act = useRef(actions);
  act.current = actions;

  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return undefined;
    let start: Touch0 | null = null;

    const reader = {
      attr: (n: Element, name: string) => n.getAttribute(name),
      overflowX: (n: Element) => window.getComputedStyle(n).overflowX,
    };
    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) {
        start = null;
        return;
      }
      const t = e.touches[0]!;
      const target = e.target instanceof Element ? e.target : null;
      // O próprio <main> rola na vertical (overflow-y); só rolagem horizontal real bloqueia, e ele não tem.
      const modalOpen = document.querySelector('[aria-modal="true"]') !== null;
      start = { x: t.clientX, y: t.clientY, at: Date.now(), blocked: modalOpen || isMonthSwipeBlocked(target, reader, el) };
    };
    const onEnd = (e: TouchEvent) => {
      const s = start;
      start = null;
      const t = e.changedTouches[0];
      if (!s || !t) return;
      const direction = monthSwipeDirection({
        startX: s.x,
        startY: s.y,
        endX: t.clientX,
        endY: t.clientY,
        durationMs: Date.now() - s.at,
        viewportWidth: window.innerWidth,
        blocked: s.blocked,
      });
      if (!direction) return;
      runMonthSwipe(direction, act.current);
      const content = el.lastElementChild;
      if (content instanceof HTMLElement) slideContent(content, direction);
    };
    const onCancel = () => {
      start = null;
    };

    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchend', onEnd, { passive: true });
    el.addEventListener('touchcancel', onCancel, { passive: true });
    return () => {
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onCancel);
    };
  }, [ref, enabled]);
}
