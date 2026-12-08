import { useEffect, useId, useRef } from 'react';
import {
  LAYER_STATE_KEY,
  entriesToPop,
  entryForOpen,
  layerToClose,
  ownedAfterPop,
  pushLayer,
  removeLayer,
} from '../utils/backLayers';

/**
 * Makes an open layer (a sheet, a menu, a modal) close with the Android back button, below 768 px only.
 *
 * While the layer is open it owns one history entry (`history.state.prumoLayer`). The back button pops that entry, the
 * popstate closes the layer on top, and the layer's own entry is gone. A layer closed by code (X, backdrop, Esc, a
 * button) pops its entry with history.back(), so the history keeps no leftover. Above 768 px nothing is pushed, so the
 * desktop keeps the browser's behavior.
 *
 * The rules are in utils/backLayers.ts (pure, tested by tools/fe-tests/t40_back_layers.mts). This file only wires them to
 * the window: one module-level popstate listener and the stack of open layers.
 */

let openLayers: string[] = [];
// The history entries the layers pushed, oldest first (a closed layer's entry stays here until it is popped).
let ownedEntries: string[] = [];
let reconcileQueued = false;
const closers = new Map<string, () => void | false>();
let listening = false;

const isShellViewport = (): boolean =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 767px)').matches;

const layerOf = (state: unknown): string | null => {
  if (!state || typeof state !== 'object') return null;
  const value = (state as Record<string, unknown>)[LAYER_STATE_KEY];
  return typeof value === 'string' ? value : null;
};

function onPopState(event: PopStateEvent): void {
  ownedEntries = ownedAfterPop(ownedEntries, layerOf(event.state));
  const id = layerToClose(openLayers, layerOf(event.state));
  if (id === null) return;
  openLayers = removeLayer(openLayers, id);
  const result = closers.get(id)?.();
  // The layer answered "I stay" (a sheet that asks "discard?" first): the back button took its entry, so it gets a new one,
  // or the next back would leave the screen with the sheet still open.
  if (result === false) writeEntry(id, 'push');
}

/** Gives the layer `id` an entry (and puts it back on the stack of open layers). */
function writeEntry(id: string, how: 'push' | 'replace'): void {
  openLayers = pushLayer(openLayers, id);
  const state = { ...(window.history.state ?? {}), [LAYER_STATE_KEY]: id };
  if (how === 'push') {
    window.history.pushState(state, '', window.location.href);
    ownedEntries = [...ownedEntries, id];
  } else {
    // The current entry is a stale one of a layer that just closed: its place is taken.
    const stale = layerOf(window.history.state);
    window.history.replaceState(state, '', window.location.href);
    const top = ownedEntries[ownedEntries.length - 1];
    ownedEntries = stale && top === stale ? [...ownedEntries.slice(0, -1), id] : [...ownedEntries, id];
  }
}

/** After layers closed by code: pop, in one go, the entries of the closed layers on top (no stale entry stays behind). */
function reconcileEntries(): void {
  if (reconcileQueued) return;
  reconcileQueued = true;
  // Deferred: under React StrictMode the effect runs again at once and the layer is open again by then; and a sheet and its
  // question closed in the same tick are popped together.
  queueMicrotask(() => {
    reconcileQueued = false;
    const n = entriesToPop(ownedEntries, openLayers, layerOf(window.history.state));
    if (n === 0) {
      // The history moved on by itself: what we owned above the open layers is gone.
      ownedEntries = ownedEntries.filter((id) => openLayers.includes(id));
      return;
    }
    ownedEntries = ownedEntries.slice(0, ownedEntries.length - n);
    window.history.go(-n);
  });
}

function listen(): void {
  if (listening || typeof window === 'undefined') return;
  listening = true;
  window.addEventListener('popstate', onPopState);
}

/**
 * `onClose` runs when the back button closes the layer. A layer that does not close right away (it asks "discard?"
 * first) returns `false`: it stays open and keeps an entry for the next back.
 */
export function useBackLayer(isOpen: boolean, onClose: () => void | false): void {
  const id = useId();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen || !isShellViewport()) return undefined;
    listen();

    const how = entryForOpen(openLayers, layerOf(window.history.state), id);
    openLayers = pushLayer(openLayers, id);
    closers.set(id, () => onCloseRef.current());
    if (how !== 'keep') writeEntry(id, how);
    else if (!ownedEntries.includes(id)) ownedEntries = [...ownedEntries, id];

    return () => {
      openLayers = removeLayer(openLayers, id);
      closers.delete(id);
      reconcileEntries();
    };
  }, [isOpen, id]);
}

/** The layers open now, oldest first (read by the native back button, see native/nativeBack.ts). */
export function getOpenLayers(): readonly string[] {
  return openLayers;
}
