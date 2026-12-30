// Filtro GPS anti-deriva (indoor/estacionário) e anti-salto para atividades de Cardio
import { haversineMeters } from './geo.js';

export const MAX_ACCURACY_M = 18; // Acima de 18m o sinal é impreciso (ex.: dentro de casa / torre celular)

const MAX_SPEED_MS = {
  walk: 5.5,  // ~20 km/h
  run: 12.0,  // ~43 km/h
  bike: 25.0, // ~90 km/h
};

const MIN_MOVE_SPEED_MS = 0.5; // ~1.8 km/h — abaixo disso (Doppler) o usuário está parado

/**
 * Cria uma instância de filtro GPS com estado para uma sessão de cardio.
 * Evita deriva parado dentro de casa, primeiro ponto de torre celular e saltos irreais.
 */
export function createGpsFilter(activityId = 'run', sessionStartTs = Date.now()) {
  const maxSpeedMs = MAX_SPEED_MS[activityId] || MAX_SPEED_MS.run;
  let lastAccepted = null;
  let prevAccepted = null;
  let pendingAnchor = null;

  return {
    reset(newStartTs = Date.now()) {
      lastAccepted = null;
      prevAccepted = null;
      pendingAnchor = null;
      sessionStartTs = newStartTs;
    },

    /**
     * Avalia um ponto GPS { lat, lng, accuracy, speed, ts }.
     * Retorna { accepted, distanceM, speedKmh, reason, point }
     */
    ingest(rawPt) {
      if (!rawPt || !Number.isFinite(rawPt.lat) || !Number.isFinite(rawPt.lng)) {
        return { accepted: false, distanceM: 0, speedKmh: 0, reason: 'invalid' };
      }

      const acc = typeof rawPt.accuracy === 'number' && Number.isFinite(rawPt.accuracy)
        ? rawPt.accuracy
        : 999;
      const ts = rawPt.ts || Date.now();
      const speed = typeof rawPt.speed === 'number' && Number.isFinite(rawPt.speed) && rawPt.speed >= 0
        ? rawPt.speed
        : null;

      // 1) Descarta leituras antigas em cache (anteriores ao início da sessão)
      if (ts < sessionStartTs - 3000) {
        return { accepted: false, distanceM: 0, speedKmh: 0, reason: 'stale_cache' };
      }

      // 2) Descarta qualquer leitura com precisão ruim (> 18m), inclusive o primeiro ponto!
      if (acc > MAX_ACCURACY_M) {
        return { accepted: false, distanceM: 0, speedKmh: 0, reason: 'low_accuracy' };
      }

      // 3) Âncora inicial: exige 2 leituras precisas consistentes (<= 18m) para evitar fix inicial falso
      if (!lastAccepted) {
        if (!pendingAnchor) {
          pendingAnchor = { lat: rawPt.lat, lng: rawPt.lng, accuracy: acc, speed, ts };
          return { accepted: false, distanceM: 0, speedKmh: 0, reason: 'warming_up' };
        }
        const jumpFromPending = haversineMeters(pendingAnchor, rawPt);
        const dtPending = Math.max(0.5, (ts - pendingAnchor.ts) / 1000);
        if (jumpFromPending / dtPending > maxSpeedMs) {
          pendingAnchor = { lat: rawPt.lat, lng: rawPt.lng, accuracy: acc, speed, ts };
          return { accepted: false, distanceM: 0, speedKmh: 0, reason: 'anchor_spike' };
        }
        lastAccepted = acc <= pendingAnchor.accuracy
          ? { lat: rawPt.lat, lng: rawPt.lng, accuracy: acc, speed, ts }
          : pendingAnchor;
        pendingAnchor = null;
        return { accepted: true, distanceM: 0, speedKmh: 0, reason: 'anchor_locked', point: lastAccepted };
      }

      // 4) Descarta timestamps fora de ordem ou duplicados
      const dtMs = ts - lastAccepted.ts;
      if (dtMs <= 200) {
        return { accepted: false, distanceM: 0, speedKmh: 0, reason: 'duplicate_ts' };
      }
      const dtSec = dtMs / 1000;

      const d = haversineMeters(lastAccepted, rawPt);
      const instSpeedMs = d / dtSec;

      // 5) Descarta saltos irreais acima da velocidade máxima da modalidade
      if (instSpeedMs > maxSpeedMs) {
        return { accepted: false, distanceM: 0, speedKmh: 0, reason: 'speed_spike' };
      }

      // 6) Filtro estacionário rígido via Doppler do chip GPS: se speed < 0.5 m/s, está parado
      if (speed !== null && speed < MIN_MOVE_SPEED_MS) {
        return { accepted: false, distanceM: 0, speedKmh: 0, reason: 'stationary_doppler' };
      }

      // 7) Limiar dinâmico proporcional à imprecisão do sinal (evita zigue-zague parado)
      const combinedAcc = Math.max(acc, lastAccepted.accuracy || 0);
      const minStepM = speed !== null && speed >= 1.0
        ? Math.max(2.5, acc * 0.4)
        : Math.max(4.5, combinedAcc * 0.85);

      if (d < minStepM) {
        return { accepted: false, distanceM: 0, speedKmh: 0, reason: 'within_noise_radius' };
      }

      // 8) Sem Doppler (speed === null): bloqueia deriva lenta e zigue-zague reverso dentro do raio de erro
      if (speed === null) {
        if (instSpeedMs < MIN_MOVE_SPEED_MS) {
          return { accepted: false, distanceM: 0, speedKmh: 0, reason: 'slow_drift' };
        }
        if (prevAccepted && d < combinedAcc * 2.5) {
          const v1x = lastAccepted.lng - prevAccepted.lng;
          const v1y = lastAccepted.lat - prevAccepted.lat;
          const v2x = rawPt.lng - lastAccepted.lng;
          const v2y = rawPt.lat - lastAccepted.lat;
          const n1 = Math.hypot(v1x, v1y);
          const n2 = Math.hypot(v2x, v2y);
          if (n1 > 0 && n2 > 0) {
            const cosAngle = (v1x * v2x + v1y * v2y) / (n1 * n2);
            if (cosAngle < -0.42) { // reversão > ~115° típica de deriva parada
              return { accepted: false, distanceM: 0, speedKmh: 0, reason: 'bounce_reversal' };
            }
          }
        }
      }

      const acceptedPt = { lat: rawPt.lat, lng: rawPt.lng, accuracy: acc, speed, ts };
      prevAccepted = lastAccepted;
      lastAccepted = acceptedPt;
      const kmh = speed !== null ? speed * 3.6 : instSpeedMs * 3.6;

      return {
        accepted: true,
        distanceM: d,
        speedKmh: Math.round(kmh * 10) / 10,
        reason: 'ok',
        point: acceptedPt,
      };
    },
  };
}
