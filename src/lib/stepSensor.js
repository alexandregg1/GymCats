/**
 * Captura automática de passos usando o sensor nativo do celular (Android TYPE_STEP_COUNTER / TYPE_STEP_DETECTOR).
 * Mantém a contagem diária persistida no dispositivo com consumo mínimo de bateria.
 */
import { Capacitor, registerPlugin } from '@capacitor/core';

const StepCounter = registerPlugin('StepCounter');

export const isNativeStepSensor = () => Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';

export async function getStepSensorAvailability() {
  if (!isNativeStepSensor()) return { available: false, sensor: 'none' };
  try {
    return await StepCounter.isAvailable();
  } catch {
    return { available: false, sensor: 'none' };
  }
}

export async function hasStepSensorPermission() {
  if (!isNativeStepSensor()) return false;
  try {
    const res = await StepCounter.checkSensorPermission();
    return !!res?.granted;
  } catch {
    return false;
  }
}

export async function requestStepSensorPermission() {
  if (!isNativeStepSensor()) return false;
  const res = await StepCounter.requestSensorPermission();
  return !!res?.granted;
}

export async function startStepSensor() {
  if (!isNativeStepSensor()) return null;
  return StepCounter.start();
}

export async function stopStepSensor() {
  if (!isNativeStepSensor()) return;
  try {
    await StepCounter.stop();
  } catch {
    /* ignore */
  }
}

export async function getTodaySensorSteps() {
  if (!isNativeStepSensor()) return null;
  try {
    const res = await StepCounter.getTodaySteps();
    return typeof res?.steps === 'number' ? res : null;
  } catch {
    return null;
  }
}

export async function addStepSensorListener(callback) {
  if (!isNativeStepSensor()) return { remove: () => {} };
  return StepCounter.addListener('stepCount', callback);
}


import { useEffect, useRef, useState } from 'react';

/**
 * Hook que conta passos reais de uma sessão de Cardio usando o sensor de passos do celular (Android).
 * Evita contagem falsa por tempo quando o usuário está parado e pausa corretamente quando `paused === true`.
 */
export function useCardioSensorSteps({ active = true, paused = false, enabled = true } = {}) {
  const [steps, setSteps] = useState(0);
  const [sensorActive, setSensorActive] = useState(false);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const lastTotalRef = useRef(null);

  useEffect(() => {
    if (!active || !enabled || !isNativeStepSensor()) {
      setSensorActive(false);
      return;
    }

    let cancelled = false;
    let listenerHandle = null;

    const handleReading = (total) => {
      if (cancelled || typeof total !== 'number' || !Number.isFinite(total)) return;
      if (lastTotalRef.current === null) {
        lastTotalRef.current = total;
        return;
      }
      const delta = total - lastTotalRef.current;
      lastTotalRef.current = total;
      if (!pausedRef.current && delta > 0 && delta < 500) {
        setSteps((s) => s + delta);
      }
    };

    (async () => {
      try {
        const avail = await getStepSensorAvailability();
        if (cancelled || !avail?.available) return;
        const ok = await hasStepSensorPermission();
        if (cancelled || !ok) return;
        await startStepSensor();
        const initial = await getTodaySensorSteps();
        if (cancelled) return;
        if (typeof initial?.steps === 'number') {
          lastTotalRef.current = initial.steps;
        }
        setSensorActive(true);
        listenerHandle = await addStepSensorListener((ev) => {
          handleReading(ev?.steps);
        });
      } catch {
        if (!cancelled) setSensorActive(false);
      }
    })();

    return () => {
      cancelled = true;
      listenerHandle?.remove?.();
    };
  }, [active, enabled]);

  return { steps, sensorActive };
}
