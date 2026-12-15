/**
 * P46: o local da captura, onde o celular estava quando o aviso do banco chegou (não é o endereço da loja). O servidor
 * guarda só o das saídas; aqui só se mostra.
 */
export interface CaptureLocation {
  latitude: number;
  longitude: number;
  /** Raio de confiança em metros; null quando o celular não soube. */
  accuracyMeters: number | null;
  /** Quando o celular leu a posição (ISO), ou null. */
  locatedAt: string | null;
  /** Rua e bairro resolvidos no celular (ticket 02), ou null. */
  address?: string | null;
}

const isCoordinate = (value: unknown, limit: number): value is number =>
  typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= limit;

/** Link que abre o mapa no ponto (no celular, o app de mapas), ou null quando não há um ponto válido. */
export function captureMapUrl(location: unknown): string | null {
  if (!location || typeof location !== 'object') return null;
  const { latitude, longitude } = location as { latitude?: unknown; longitude?: unknown };
  if (!isCoordinate(latitude, 90) || !isCoordinate(longitude, 180)) return null;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${latitude},${longitude}`)}`;
}

/** A precisão só aparece quando é pior que isto: até 100 m o ponto já diz onde o celular estava. */
export const ACCURACY_SHOWN_ABOVE_M = 100;

/** O que a linha do local mostra: o link, o endereço (ou null, e a tela diz "Ver no mapa") e a precisão quando ruim. */
export interface CaptureLocationLine {
  url: string;
  address: string | null;
  accuracyMeters: number | null;
}

export function captureLocationLine(location: unknown): CaptureLocationLine | null {
  const url = captureMapUrl(location);
  if (!url) return null;
  const { address, accuracyMeters } = location as { address?: unknown; accuracyMeters?: unknown };
  const text = typeof address === 'string' ? address.trim() : '';
  const accuracy = typeof accuracyMeters === 'number' && Number.isFinite(accuracyMeters) ? Math.round(accuracyMeters) : null;
  return { url, address: text || null, accuracyMeters: accuracy !== null && accuracy > ACCURACY_SHOWN_ABOVE_M ? accuracy : null };
}
