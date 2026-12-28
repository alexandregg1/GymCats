// Utilitários de geolocalização, cálculo de distância (Haversine) e projeção Web Mercator

const EARTH_RADIUS_M = 6371000;
const DEG2RAD = Math.PI / 180;

/** Distância em metros entre duas coordenadas (lat, lng) usando Haversine */
export function haversineMeters(a, b) {
  if (!a || !b) return 0;
  const dLat = (b.lat - a.lat) * DEG2RAD;
  const dLng = (b.lng - a.lng) * DEG2RAD;
  const lat1 = a.lat * DEG2RAD;
  const lat2 = b.lat * DEG2RAD;
  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * EARTH_RADIUS_M * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

/** Distância total em km de uma lista de pontos [{lat, lng}] */
export function totalDistanceKm(points) {
  if (!points || points.length < 2) return 0;
  let meters = 0;
  for (let i = 1; i < points.length; i++) {
    meters += haversineMeters(points[i - 1], points[i]);
  }
  return meters / 1000;
}

/** Formata ritmo (min/km) a partir de segundos e distância em km */
export function formatPace(seconds, distanceKm) {
  if (!distanceKm || distanceKm < 0.02 || !seconds) return '--:--';
  const secPerKm = seconds / distanceKm;
  if (!Number.isFinite(secPerKm) || secPerKm > 3600) return '--:--';
  const min = Math.floor(secPerKm / 60);
  const sec = Math.floor(secPerKm % 60);
  return `${min}:${String(sec).padStart(2, '0')}`;
}

/** Formata duração em mm:ss ou h:mm:ss */
export function formatClock(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

/**
 * Converte lat/lng para coordenadas globais em pixels no nível de zoom (tileSize = 256)
 */
export function latLngToWorldPx(lat, lng, zoom) {
  const clampedLat = Math.max(-85.05112878, Math.min(85.05112878, lat));
  const scale = 256 * Math.pow(2, zoom);
  const x = ((lng + 180) / 360) * scale;
  const sinLat = Math.sin(clampedLat * DEG2RAD);
  const y = (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * scale;
  return { x, y };
}

/**
 * Calcula centro e zoom ideais para enquadrar uma lista de pontos dentro de width × height
 */
export function fitBounds(points, width, height, padding = 36) {
  if (!points || points.length === 0) return null;
  if (points.length === 1) return { center: points[0], zoom: 16 };

  let minLat = Infinity, maxLat = -Infinity;
  let minLng = Infinity, maxLng = -Infinity;
  for (const p of points) {
    if (p.lat < minLat) minLat = p.lat;
    if (p.lat > maxLat) maxLat = p.lat;
    if (p.lng < minLng) minLng = p.lng;
    if (p.lng > maxLng) maxLng = p.lng;
  }

  const center = { lat: (minLat + maxLat) / 2, lng: (minLng + maxLng) / 2 };
  const availW = Math.max(60, width - padding * 2);
  const availH = Math.max(60, height - padding * 2);

  for (let z = 18; z >= 11; z--) {
    const p1 = latLngToWorldPx(maxLat, minLng, z);
    const p2 = latLngToWorldPx(minLat, maxLng, z);
    if (Math.abs(p2.x - p1.x) <= availW && Math.abs(p2.y - p1.y) <= availH) {
      return { center, zoom: z };
    }
  }
  return { center, zoom: 11 };
}

/**
 * Simplifica a lista de pontos para armazenar no localStorage sem pesar
 */
export function simplifyRoute(points, maxPoints = 120) {
  if (!points || points.length <= maxPoints) {
    return (points || []).map((p) => ({
      lat: Math.round(p.lat * 1e6) / 1e6,
      lng: Math.round(p.lng * 1e6) / 1e6,
    }));
  }
  const step = (points.length - 1) / (maxPoints - 1);
  const out = [];
  for (let i = 0; i < maxPoints; i++) {
    const p = points[Math.round(i * step)];
    out.push({
      lat: Math.round(p.lat * 1e6) / 1e6,
      lng: Math.round(p.lng * 1e6) / 1e6,
    });
  }
  return out;
}

/**
 * Gera próximo ponto simulado (para testes na web desktop sem movimento GPS real)
 * Avança em um circuito suave ao redor do ponto inicial.
 */
export function nextSimulatedPoint(origin, stepIndex, speedKmh = 9) {
  const base = origin || { lat: -23.5874, lng: -46.6576 }; // Parque Ibirapuera como fallback
  // Distância por tick de 1 segundo em metros
  const metersPerSec = Math.max(1.2, (speedKmh * 1000) / 3600);
  const radiusM = 180;
  const angle = (stepIndex * metersPerSec) / radiusM;
  const wobble = Math.sin(angle * 3) * 14;
  const r = radiusM + wobble;
  const dNorth = r * Math.sin(angle);
  const dEast = r * (1 - Math.cos(angle));
  const dLat = dNorth / 111320;
  const dLng = dEast / (111320 * Math.cos(base.lat * DEG2RAD));
  return {
    lat: base.lat + dLat,
    lng: base.lng + dLng,
    accuracy: 6,
    speed: metersPerSec,
    ts: Date.now(),
  };
}
