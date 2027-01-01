// Utilitários de execução ao vivo de Cardio:
// - Blocos de corrida (aquecimento, tiro, recuperação, desaquecimento)
// - Wake Lock (manter tela ligada durante toda a atividade)
// - Sessão de tela bloqueada (MediaSession estilo player de música + notificação fixa no Android)
import { useEffect, useRef } from 'react';
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';

const LAUNCH_KEY = 'gymcats:cardio-launch';
const LOCKSCREEN_NOTIF_ID = 7742;
const LOCKSCREEN_CHANNEL = 'gymcats-cardio-live';

export const RUN_BLOCK_TYPES = [
  { id: 'warmup', label: 'Aquecimento', color: '#60a5fa' },
  { id: 'sprint', label: 'Tiro', color: '#f472b6' },
  { id: 'recovery', label: 'Recuperação', color: '#34d399' },
  { id: 'cooldown', label: 'Desaquecimento', color: '#a98eff' },
];

export const RUN_BLOCK_MEASURES = [
  { id: 'time', label: 'Tempo', unit: 'min' },
  { id: 'distance', label: 'Distância', unit: 'km' },
  { id: 'free', label: 'Livre', unit: '' },
];

export const DEFAULT_RUN_BLOCKS = () => [
  { id: 'b1', type: 'warmup', measure: 'time', value: 5, targetPace: '6:00', reps: 1 },
  { id: 'b2', type: 'sprint', measure: 'time', value: 2, targetPace: '4:30', reps: 4 },
  { id: 'b3', type: 'recovery', measure: 'time', value: 1, targetPace: '6:30', reps: 4 },
  { id: 'b4', type: 'cooldown', measure: 'time', value: 5, targetPace: '6:30', reps: 1 },
];

export function runBlockTypeMeta(typeId) {
  return RUN_BLOCK_TYPES.find((t) => t.id === typeId) || RUN_BLOCK_TYPES[0];
}

/**
 * Expande os blocos configurados (considerando repetições).
 * Se houver um bloco de Tiro seguido de Recuperação com a mesma quantidade de repetições > 1,
 * alterna automaticamente (Tiro 1 -> Rec 1 -> Tiro 2 -> Rec 2...) como um treino intervalado real.
 */
export function expandRunBlocks(blocks = []) {
  const stages = [];
  let i = 0;
  while (i < blocks.length) {
    const cur = blocks[i];
    const next = blocks[i + 1];
    const reps = Math.max(1, Math.min(30, parseInt(cur.reps, 10) || 1));

    if (
      cur.type === 'sprint' &&
      next?.type === 'recovery' &&
      reps > 1 &&
      (parseInt(next.reps, 10) || 1) === reps
    ) {
      for (let r = 1; r <= reps; r++) {
        stages.push({ ...cur, repIndex: r, repTotal: reps });
        stages.push({ ...next, repIndex: r, repTotal: reps });
      }
      i += 2;
      continue;
    }

    for (let r = 1; r <= reps; r++) {
      stages.push({ ...cur, repIndex: r, repTotal: reps });
    }
    i += 1;
  }
  return stages;
}

/** Salva/lê configuração temporária da sessão de cardio iniciada a partir de CardioPrepare */
export function saveCardioLaunchConfig(cfg) {
  try {
    sessionStorage.setItem(LAUNCH_KEY, JSON.stringify(cfg || {}));
  } catch { /* ignore */ }
}

export function loadCardioLaunchConfig() {
  try {
    const raw = sessionStorage.getItem(LAUNCH_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function clearCardioLaunchConfig() {
  try {
    sessionStorage.removeItem(LAUNCH_KEY);
  } catch { /* ignore */ }
}

/** Gera um pequeno WAV silencioso (1s) para ativar o controle estilo player de música na tela bloqueada */
function buildSilentWavUrl() {
  const sampleRate = 8000;
  const numSamples = sampleRate;
  const buffer = new ArrayBuffer(44 + numSamples);
  const view = new DataView(buffer);
  const writeStr = (off, str) => {
    for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate, true);
  view.setUint16(32, 1, true);
  view.setUint16(34, 8, true);
  writeStr(36, 'data');
  view.setUint32(40, numSamples, true);
  for (let i = 44; i < 44 + numSamples; i++) view.setUint8(i, 128);
  const blob = new Blob([buffer], { type: 'audio/wav' });
  return URL.createObjectURL(blob);
}

/** Mantém a tela ligada durante toda a atividade via Screen Wake Lock API */
export function useKeepScreenOn(enabled) {
  useEffect(() => {
    if (!enabled || !('wakeLock' in navigator)) return;
    let sentinel = null;
    let cancelled = false;

    const acquire = async () => {
      try {
        if (cancelled || document.hidden) return;
        sentinel = await navigator.wakeLock.request('screen');
      } catch { /* sem suporte ou bateria crítica */ }
    };

    acquire();
    const onVisible = () => {
      if (!document.hidden) acquire();
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
      sentinel?.release?.().catch(() => {});
    };
  }, [enabled]);
}

/**
 * Mantém a rotina ativa com a tela apagada exibindo um controle na tela bloqueada
 * no estilo player de música (MediaSession + áudio silencioso + notificação fixa no Android).
 */
export function useLockscreenCardioSession({
  enabled,
  active,
  paused,
  title,
  subtitle,
  onTogglePause,
}) {
  const audioRef = useRef(null);
  const urlRef = useRef(null);
  const onToggleRef = useRef(onTogglePause);
  onToggleRef.current = onTogglePause;
  const lastNotifRef = useRef(0);

  // Inicializa áudio silencioso + handlers de MediaSession (Play/Pause na tela bloqueada)
  useEffect(() => {
    if (!enabled || !active) return;

    const url = buildSilentWavUrl();
    urlRef.current = url;
    const audio = new Audio(url);
    audio.loop = true;
    audio.volume = 0.001;
    audioRef.current = audio;
    audio.play().catch(() => {});

    if ('mediaSession' in navigator) {
      try {
        navigator.mediaSession.playbackState = paused ? 'paused' : 'playing';
        navigator.mediaSession.setActionHandler('play', () => {
          onToggleRef.current?.(true);
        });
        navigator.mediaSession.setActionHandler('pause', () => {
          onToggleRef.current?.(false);
        });
      } catch { /* ignore */ }
    }

    return () => {
      try {
        audio.pause();
        audio.src = '';
      } catch { /* ignore */ }
      audioRef.current = null;
      if (urlRef.current) {
        URL.revokeObjectURL(urlRef.current);
        urlRef.current = null;
      }
      if ('mediaSession' in navigator) {
        try {
          navigator.mediaSession.playbackState = 'none';
          navigator.mediaSession.setActionHandler('play', null);
          navigator.mediaSession.setActionHandler('pause', null);
        } catch { /* ignore */ }
      }
      if (Capacitor.isNativePlatform()) {
        LocalNotifications.cancel({ notifications: [{ id: LOCKSCREEN_NOTIF_ID }] }).catch(() => {});
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, active]);

  // Atualiza estado play/pause no áudio e no MediaSession
  useEffect(() => {
    if (!enabled || !active) return;
    const audio = audioRef.current;
    if (audio) {
      if (paused) audio.pause();
      else audio.play().catch(() => {});
    }
    if ('mediaSession' in navigator) {
      try {
        navigator.mediaSession.playbackState = paused ? 'paused' : 'playing';
      } catch { /* ignore */ }
    }
  }, [enabled, active, paused]);

  // Atualiza metadados ao vivo na tela bloqueada (título, tempo/distância/kcal)
  useEffect(() => {
    if (!enabled || !active) return;

    if ('mediaSession' in navigator && typeof MediaMetadata !== 'undefined') {
      try {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: title || 'Cardio GymCats',
          artist: subtitle || 'Gravando atividade',
          album: paused ? 'Pausado · GymCats' : 'Ao vivo · GymCats',
          artwork: [
            { src: './assets/app-icon.png', sizes: '512x512', type: 'image/png' },
          ],
        });
      } catch { /* ignore */ }
    }

    // No Android nativo, atualiza notificação fixa (ongoing) a cada 5s
    if (Capacitor.isNativePlatform()) {
      const now = Date.now();
      if (now - lastNotifRef.current < 5000) return;
      lastNotifRef.current = now;
      (async () => {
        try {
          await LocalNotifications.createChannel({
            id: LOCKSCREEN_CHANNEL,
            name: 'Cardio em andamento',
            description: 'Acompanhamento de cardio na tela bloqueada',
            importance: 2,
            visibility: 1,
            vibration: false,
          }).catch(() => {});
          await LocalNotifications.schedule({
            notifications: [{
              id: LOCKSCREEN_NOTIF_ID,
              title: paused ? `${title} (Pausado)` : title,
              body: subtitle,
              smallIcon: 'ic_stat_gymcats',
              iconColor: '#7c4dff',
              channelId: LOCKSCREEN_CHANNEL,
              ongoing: true,
              autoCancel: false,
              silent: true,
              schedule: { at: new Date(Date.now() + 100) },
            }],
          });
        } catch { /* ignore */ }
      })();
    }
  }, [enabled, active, paused, title, subtitle]);
}
