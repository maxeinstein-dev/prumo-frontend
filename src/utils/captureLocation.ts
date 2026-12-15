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
