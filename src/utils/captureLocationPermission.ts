/**
 * P46 #05: the permission of the location of the captures (where the phone was when the bank notice arrived). Pure: the
 * plugin and the storage are passed in, so this also runs under `tsx` (tests/t177_permissao_do_local.mts).
 *
 * An APK older than the feature has no `getLocationState`: the call rejects (Capacitor answers UNIMPLEMENTED), the state
 * is null and neither the notice nor the Ajustes section appear.
 */

export type CaptureLocationStateName = 'on' | 'off' | 'no-permission';

export interface CaptureLocationState {
  state: CaptureLocationStateName;
  /** The switch of Ajustes (on by default), kept on this phone. */
  enabled: boolean;
  precise: boolean;
  background: boolean;
}

/** The location methods of the native `CaptureReader` plugin; absent in an older APK. */
export interface CaptureLocationPlugin {
  getLocationState?(): Promise<unknown>;
  setLocationEnabled?(options: { enabled: boolean }): Promise<unknown>;
  requestLocationPermission?(): Promise<unknown>;
}

const STATES: readonly CaptureLocationStateName[] = ['on', 'off', 'no-permission'];

/** The state as the plugin answers it, or null when the answer is not one. */
export function parseLocationState(raw: unknown): CaptureLocationState | null {
  if (!raw || typeof raw !== 'object') return null;
  const value = raw as Record<string, unknown>;
  if (!STATES.includes(value.state as CaptureLocationStateName) || typeof value.enabled !== 'boolean') return null;
  return { state: value.state as CaptureLocationStateName, enabled: value.enabled, precise: value.precise === true, background: value.background === true };
}

async function call(method: (() => Promise<unknown>) | undefined): Promise<CaptureLocationState | null> {
  if (typeof method !== 'function') return null;
  try {
    return parseLocationState(await method());
  } catch {
    return null;
  }
}

export const readLocationState = (plugin: CaptureLocationPlugin) => call(plugin.getLocationState?.bind(plugin));

export const setLocationEnabled = (plugin: CaptureLocationPlugin, enabled: boolean) =>
  call(plugin.setLocationEnabled ? () => plugin.setLocationEnabled!({ enabled }) : undefined);

export const requestLocationPermission = (plugin: CaptureLocationPlugin) => call(plugin.requestLocationPermission?.bind(plugin));

/** Kept on this phone: the notice was answered (allowed or "Agora não") and is not shown again. */
export const LOCATION_OFFER_KEY = 'prumo.captureLocation.offerAnswered';

type OfferStorage = Pick<Storage, 'getItem' | 'setItem'> | null;

/** Without a storage the notice counts as answered: better silent than asking at every start. */
export function offerAnswered(storage: OfferStorage): boolean {
  if (!storage) return true;
  try {
    return storage.getItem(LOCATION_OFFER_KEY) === '1';
  } catch {
    return true;
  }
}

export function markOfferAnswered(storage: OfferStorage): void {
  try {
    storage?.setItem(LOCATION_OFFER_KEY, '1');
  } catch {
    // nothing to keep it in: offerAnswered says true anyway
  }
}

/**
 * The notice of the first use: once, on a phone without the permission, with the notification reader on (only then
 * there is a capture to keep the place of), and only while the switch is on (off means the user said no in Ajustes).
 */
export function shouldOfferLocation(input: { state: CaptureLocationState | null; accessEnabled: boolean | null; answered: boolean }): boolean {
  return input.state?.state === 'no-permission' && input.accessEnabled === true && !input.answered;
}

/** A phone that already has the location on never needs the notice, not even after the permission is taken away later. */
export const offerSettledBy = (state: CaptureLocationState | null): boolean => state?.state === 'on';

/**
 * After "Permitir localização" in Ajustes answers without the permission: the Android may no longer show its question
 * (refused before), so Ajustes shows a hint and a button to the app info. The app never opens it by itself.
 */
export const showSettingsHintAfterAsking = (state: CaptureLocationState | null): boolean => state?.state === 'no-permission';

/** The text of each state in Ajustes. */
export const LOCATION_STATE_TEXT = {
  on: 'captureLocationOn',
  off: 'captureLocationOff',
  'no-permission': 'captureLocationNoPermission',
} as const satisfies Record<CaptureLocationStateName, string>;
