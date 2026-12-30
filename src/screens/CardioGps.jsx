import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore, latestWeightKg } from '../lib/store.jsx';
import { prepareActivityById, calcGpsCardio } from '../lib/cardio.js';
import {
  formatPace,
  formatClock,
  simplifyRoute,
  nextSimulatedPoint,
} from '../lib/geo.js';
import { createGpsFilter, MAX_ACCURACY_M } from '../lib/gpsFilter.js';
import { useCardioSensorSteps } from '../lib/stepSensor.js';
import { todayKey, uid } from '../lib/date.js';
import { notify } from '../lib/notifications.js';
import {
  loadCardioLaunchConfig,
  clearCardioLaunchConfig,
  runBlockTypeMeta,
  useKeepScreenOn,
  useLockscreenCardioSession,
} from '../lib/cardioRuntime.js';
import { goBack, navigate } from '../lib/router.js';
import {
  IChevL, IPlay, IPause, IStop, ICheck,
  IRun, IWalk, IBike,
} from '../components/Icons.jsx';
import { Sheet, toast, fmtNum } from '../components/UI.jsx';
import CardioMap from '../components/CardioMap.jsx';

const ICONS = { run: IRun, walk: IWalk, bike: IBike };

export default function CardioGps({ activityId = 'run', goal = 'free', goalVal = 0, weight }) {
  const { data, update } = useStore();
  const activity = useMemo(() => prepareActivityById(activityId), [activityId]);
  const weightKg = Math.max(30, parseFloat(weight) || latestWeightKg(data));
  const targetVal = Math.max(0, parseFloat(goalVal) || 0);

  const [running, setRunning] = useState(true);
  const [elapsed, setElapsed] = useState(0); // segundos ativos
  const [route, setRoute] = useState([]); // [{ lat, lng, ts, accuracy }]
  const [currentPos, setCurrentPos] = useState(null);
  const [distanceM, setDistanceM] = useState(0);
  const [speedKmh, setSpeedKmh] = useState(0);

  // Status do GPS
  const [gpsState, setGpsState] = useState('searching'); // 'searching' | 'active' | 'denied' | 'error' | 'simulated'
  const [accuracy, setAccuracy] = useState(null);
  const [simulating, setSimulating] = useState(false);
  const [mapZoom, setMapZoom] = useState(16);
  const [showSummary, setShowSummary] = useState(false);

  // Configurações opcionais (nome personalizado, blocos de corrida, tela bloqueada e wake lock)
  const launchCfg = useMemo(() => loadCardioLaunchConfig(), []);
  const customTitle = launchCfg.customName || '';
  const runStages = launchCfg.runBlocks || [];
  const [stageIdx, setStageIdx] = useState(0);
  const [stageStart, setStageStart] = useState({ elapsed: 0, distKm: 0 });
  const currentStage = runStages[stageIdx] || null;
  const stageMeta = currentStage ? runBlockTypeMeta(currentStage.type) : null;

  const runningRef = useRef(running);
  runningRef.current = running;
  const gpsFilterRef = useRef(null);
  if (!gpsFilterRef.current) {
    gpsFilterRef.current = createGpsFilter(activityId, Date.now());
  }
  const simStepRef = useRef(0);
  const simOriginRef = useRef(null);
  const goalReachedRef = useRef(false);

  // Cronômetro (conta apenas quando running === true)
  useEffect(() => {
    if (!running || showSummary) return;
    let lastTick = Date.now();
    const id = setInterval(() => {
      const now = Date.now();
      const delta = Math.floor((now - lastTick) / 1000);
      if (delta >= 1) {
        lastTick += delta * 1000;
        setElapsed((s) => s + delta);
      }
    }, 250);
    return () => clearInterval(id);
  }, [running, showSummary]);

  // Processa um novo ponto GPS (real ou simulado) usando filtro anti-deriva e anti-salto
  const ingestPoint = (pt, { isSimulated = false } = {}) => {
    const acc = typeof pt.accuracy === 'number' && Number.isFinite(pt.accuracy) ? pt.accuracy : 999;
    setAccuracy(Math.round(acc));

    // Atualiza o marcador visual no mapa quando a precisão é razoável, sem gravar rota ainda
    if (acc <= 80) {
      setCurrentPos(pt);
    }

    if (!runningRef.current) return;

    const res = gpsFilterRef.current.ingest(pt);
    if (!res.accepted) {
      // Se parado (Doppler), zera velocidade instantânea exibida
      if (res.reason === 'stationary_doppler') setSpeedKmh(0);
      return;
    }

    setCurrentPos(res.point);
    if (res.distanceM > 0) {
      setDistanceM((m) => m + res.distanceM);
    }
    setRoute((r) => [...r, res.point]);
    setSpeedKmh(res.speedKmh);
    if (!isSimulated && acc <= MAX_ACCURACY_M) {
      setGpsState('active');
    }
  };

  // WatchPosition real do navegador / celular
  useEffect(() => {
    if (simulating || showSummary) return;
    if (!('geolocation' in navigator)) {
      setGpsState('error');
      return;
    }

    setGpsState('searching');
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const acc = typeof pos.coords.accuracy === 'number' ? pos.coords.accuracy : 999;
        const pt = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: acc,
          speed: pos.coords.speed,
          ts: pos.timestamp || Date.now(),
        };
        if (!simOriginRef.current && acc <= 80) {
          simOriginRef.current = { lat: pt.lat, lng: pt.lng };
        }
        if (acc > MAX_ACCURACY_M) {
          setGpsState('weak');
        } else {
          setGpsState('active');
        }
        ingestPoint(pt);
      },
      (err) => {
        setGpsState(err.code === 1 ? 'denied' : 'error');
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 }
    );

    return () => navigator.geolocation.clearWatch(watchId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [simulating, showSummary]);

  // Modo de simulação GPS (útil para testar no computador desktop sem se deslocar)
  useEffect(() => {
    if (!simulating || showSummary) return;
    gpsFilterRef.current.reset(Date.now());
    setGpsState('simulated');
    const baseSpeed = activity.id === 'bike' ? 20 : activity.id === 'walk' ? 5.5 : 9.5;
    const id = setInterval(() => {
      if (!runningRef.current) return;
      simStepRef.current += 1;
      const pt = nextSimulatedPoint(simOriginRef.current || currentPos, simStepRef.current, baseSpeed);
      ingestPoint(pt, { isSimulated: true });
    }, 1000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [simulating, showSummary, activity.id]);

  const distanceKm = distanceM / 1000;
  const { steps: sensorSteps, sensorActive } = useCardioSensorSteps({
    active: !showSummary,
    paused: !running,
    enabled: activity.countsSteps && !simulating,
  });
  const { kcal, steps: estSteps } = useMemo(
    () => calcGpsCardio({ activityId: activity.id, seconds: elapsed, distanceKm, weightKg }),
    [activity.id, elapsed, distanceKm, weightKg]
  );
  const steps = sensorActive ? sensorSteps : estSteps;

  const avgSpeedKmh = elapsed > 0 ? (distanceKm / (elapsed / 3600)) : 0;
  const paceStr = formatPace(elapsed, distanceKm);

  // Manter tela ligada + sessão na tela bloqueada (estilo player de música)
  useKeepScreenOn(!!launchCfg.keepScreenOn && !showSummary);
  const lockTitle = customTitle || `${activity.label} · GPS`;
  const lockSubtitle = `${formatClock(elapsed)} · ${distanceKm.toFixed(2).replace('.', ',')} km · ${kcal} kcal${paceStr !== '--:--' ? ` · ${paceStr}/km` : ''}`;
  useLockscreenCardioSession({
    enabled: !!launchCfg.lockscreenMode,
    active: !showSummary,
    paused: !running,
    title: lockTitle,
    subtitle: lockSubtitle,
    onTogglePause: (shouldPlay) => setRunning(shouldPlay),
  });

  // Progresso e avanço automático dos blocos de corrida
  const stageElapsed = Math.max(0, elapsed - stageStart.elapsed);
  const stageDistKm = Math.max(0, distanceKm - stageStart.distKm);
  const stageProgressPct = useMemo(() => {
    if (!currentStage || currentStage.measure === 'free') return 0;
    const target = Math.max(0.01, +currentStage.value || 0);
    if (currentStage.measure === 'time') return Math.min(100, (stageElapsed / (target * 60)) * 100);
    if (currentStage.measure === 'distance') return Math.min(100, (stageDistKm / target) * 100);
    return 0;
  }, [currentStage, stageElapsed, stageDistKm]);

  const advanceStage = () => {
    if (stageIdx + 1 < runStages.length) {
      const next = runStages[stageIdx + 1];
      const nextMeta = runBlockTypeMeta(next.type);
      setStageIdx(stageIdx + 1);
      setStageStart({ elapsed, distKm: distanceKm });
      navigator.vibrate?.([150, 80, 150]);
      notify('Próximo bloco!', `${nextMeta.label}${next.targetPace ? ` · Ritmo alvo ${next.targetPace}/km` : ''}`, 'cardio-block');
      toast(`Bloco ${stageIdx + 2}/${runStages.length}: ${nextMeta.label}`);
    } else {
      setStageIdx(runStages.length);
      navigator.vibrate?.([200, 100, 200]);
      toast('Todos os blocos de corrida foram concluídos!');
    }
  };

  useEffect(() => {
    if (!running || !currentStage || currentStage.measure === 'free') return;
    if (stageProgressPct >= 100) advanceStage();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, stageProgressPct, stageIdx]);

  // Progresso da meta
  const goalProgress = useMemo(() => {
    if (goal === 'free' || targetVal <= 0) return null;
    let current = 0;
    let label = '';
    if (goal === 'time') {
      current = elapsed / 60;
      label = `${Math.min(targetVal, Math.floor(current))} / ${targetVal} min`;
    } else if (goal === 'distance') {
      current = distanceKm;
      label = `${distanceKm.toFixed(2).replace('.', ',')} / ${String(targetVal).replace('.', ',')} km`;
    } else if (goal === 'calories') {
      current = kcal;
      label = `${kcal} / ${targetVal} kcal`;
    } else {
      return null;
    }
    const pct = Math.min(100, (current / targetVal) * 100);
    return { pct, label, done: pct >= 100 };
  }, [goal, targetVal, elapsed, distanceKm, kcal]);

  useEffect(() => {
    if (goalProgress?.done && !goalReachedRef.current) {
      goalReachedRef.current = true;
      navigator.vibrate?.([200, 100, 200]);
      notify('Meta atingida!', `Você alcançou sua meta em ${activity.label}.`, 'cardio');
      toast('Meta atingida! Continue ou toque em Finalizar para salvar.');
    }
  }, [goalProgress?.done, activity.label]);

  const handleFinishTap = () => {
    setRunning(false);
    const today = todayKey();
    const roundedKm = Math.round(distanceKm * 100) / 100;
    const entry = {
      id: uid(),
      date: today,
      typeId: activity.outdoorTypeId,
      name: customTitle || `${activity.label} (GPS)`,
      icon: activity.icon,
      mode: 'gps',
      duration: Math.max(1, elapsed),
      distanceKm: roundedKm,
      kcal,
      steps,
      weightKg,
      pace: paceStr,
      avgSpeedKmh: Math.round(avgSpeedKmh * 10) / 10,
      route: distanceM >= 15 && route.length >= 2 ? simplifyRoute(route) : [],
      createdAt: Date.now(),
    };
    clearCardioLaunchConfig();
    update((d) => {
      d.cardioLogs = d.cardioLogs || [];
      d.cardioLogs.push(entry);
      // No Android nativo, o sensor já atualiza os passos diários automaticamente (evita duplicar)
      if (steps > 0 && !sensorActive) d.steps[today] = (d.steps[today] || 0) + steps;
    });
    navigate('cardio-summary', { id: entry.id });
  };

  const handleSave = () => {
    if (elapsed < 5) {
      toast('Atividade muito curta (mínimo 5 segundos)');
      return;
    }
    const today = todayKey();
    const roundedKm = Math.round(distanceKm * 100) / 100;
    const entry = {
      id: uid(),
      date: today,
      typeId: activity.outdoorTypeId,
      name: `${activity.label} (GPS)`,
      icon: activity.icon,
      mode: 'gps',
      duration: elapsed,
      distanceKm: roundedKm,
      kcal,
      steps,
      weightKg,
      pace: paceStr,
      avgSpeedKmh: Math.round(avgSpeedKmh * 10) / 10,
      route: distanceM >= 15 && route.length >= 2 ? simplifyRoute(route) : [],
      createdAt: Date.now(),
    };
    update((d) => {
      d.cardioLogs = d.cardioLogs || [];
      d.cardioLogs.push(entry);
      // No Android nativo, o sensor já atualiza os passos diários automaticamente (evita duplicar)
      if (steps > 0 && !sensorActive) d.steps[today] = (d.steps[today] || 0) + steps;
    });
    toast(
      steps > 0
        ? `Salvo · ${roundedKm.toFixed(2).replace('.', ',')} km · ${fmtNum(kcal)} kcal · +${fmtNum(steps)} passos`
        : `Salvo · ${roundedKm.toFixed(2).replace('.', ',')} km · ${fmtNum(kcal)} kcal`
    );
    navigate('cardio');
  };

  const handleDiscard = () => {
    if (elapsed > 15 && !confirm('Descartar esta atividade sem salvar?')) return;
    navigate('cardio');
  };

  const statusText =
    gpsState === 'simulated'
      ? 'GPS simulado (teste)'
      : gpsState === 'active'
        ? `GPS ativo${accuracy != null ? ` · ±${accuracy}m` : ''}`
        : gpsState === 'weak'
          ? `Sinal GPS fraco (${accuracy != null ? `±${accuracy}m` : ''}) · vá p/ área aberta`
          : gpsState === 'denied'
            ? 'Permissão de localização negada'
            : gpsState === 'error'
              ? 'GPS indisponível neste dispositivo'
              : 'Buscando sinal GPS...';

  const statusTone =
    gpsState === 'active' || gpsState === 'simulated'
      ? 'ok'
      : gpsState === 'weak' || gpsState === 'denied' || gpsState === 'error'
        ? 'warn'
        : 'neutral';

  const IconComp = ICONS[activity.icon] || IRun;

  return (
    <div className="gps-screen">
      {/* Barra superior */}
      <header className="gps-header">
        <button
          type="button"
          className="prep-back-btn"
          onClick={() => {
            if (elapsed > 10) handleFinishTap();
            else goBack('cardio-prepare');
          }}
          aria-label="Voltar"
        >
          <IChevL width="20" height="20" />
        </button>

        <div className="gps-header-title">
          <span className="gps-activity-pill">
            <IconComp width="15" height="15" />
            {customTitle || `${activity.label} · GPS`}
          </span>
        </div>

        <button
          type="button"
          className={`gps-sim-btn ${simulating ? 'on' : ''}`}
          onClick={() => setSimulating((s) => !s)}
          title="Simular trajeto GPS para testes no navegador"
        >
          {simulating ? 'Parar sim.' : 'Simular'}
        </button>
      </header>

      {/* Bloco de corrida ao vivo (quando configurado) */}
      {currentStage && stageMeta && (
        <div className="rblock-live-card" style={{ '--block-color': stageMeta.color }}>
          <div className="rblock-live-top">
            <div className="row" style={{ gap: 8 }}>
              <span className="rblock-dot" />
              <b>{stageMeta.label}</b>
              {currentStage.repTotal > 1 && (
                <span className="rblock-live-rep">{currentStage.repIndex}/{currentStage.repTotal}</span>
              )}
              <span className="muted tiny">· Etapa {stageIdx + 1}/{runStages.length}</span>
            </div>
            <button type="button" className="rblock-next-btn" onClick={advanceStage}>
              Próximo →
            </button>
          </div>
          <div className="rblock-live-meta">
            <span>
              {currentStage.measure === 'time'
                ? `${formatClock(stageElapsed)} / ${currentStage.value} min`
                : currentStage.measure === 'distance'
                  ? `${stageDistKm.toFixed(2).replace('.', ',')} / ${String(currentStage.value).replace('.', ',')} km`
                  : `Livre · ${formatClock(stageElapsed)}`}
            </span>
            {currentStage.targetPace && <b>Ritmo alvo: {currentStage.targetPace} /km</b>}
          </div>
          {currentStage.measure !== 'free' && (
            <div className="rblock-live-bar">
              <span style={{ width: `${stageProgressPct}%` }} />
            </div>
          )}
        </div>
      )}

      {/* Mapa ao vivo em destaque */}
      <div className="gps-map-stage">
        <CardioMap
          position={currentPos}
          route={route}
          zoom={mapZoom}
          height={290}
          interactive
          statusText={statusText}
          statusTone={statusTone}
          onRecenter={() => setMapZoom(16)}
        />
      </div>

      {/* Aviso se GPS negado/indisponível */}
      {(gpsState === 'denied' || gpsState === 'error') && !simulating && (
        <div className="gps-alert">
          <span>
            {gpsState === 'denied'
              ? 'Ative a permissão de localização no navegador/celular para rastrear o trajeto.'
              : 'Sem sinal GPS no momento. Você pode usar "Simular" para testar o percurso.'}
          </span>
          <button type="button" className="gps-alert-btn" onClick={() => setSimulating(true)}>
            Simular
          </button>
        </div>
      )}

      {/* Progresso da meta (se definida) */}
      {goalProgress && (
        <div className="gps-goal-bar">
          <div className="gps-goal-head">
            <span>{goalProgress.done ? 'Meta concluída!' : 'Meta de hoje'}</span>
            <b>{goalProgress.label}</b>
          </div>
          <div className="progress" style={{ height: 6 }}>
            <div style={{ width: `${goalProgress.pct}%` }} />
          </div>
        </div>
      )}

      {/* Painel de telemetria em tempo real */}
      <section className="gps-panel">
        <div className="gps-primary-metrics">
          <div className="gps-big-metric">
            <span className="gps-big-val">{formatClock(elapsed)}</span>
            <span className="gps-metric-lbl">TEMPO</span>
          </div>
          <div className="gps-big-divider" />
          <div className="gps-big-metric">
            <span className="gps-big-val accent">
              {distanceKm.toFixed(2).replace('.', ',')}
            </span>
            <span className="gps-metric-lbl">KM PERCORRIDOS</span>
          </div>
        </div>

        <div className="gps-sub-grid">
          <div className="gps-sub-card">
            <b className="accent">{fmtNum(kcal)}</b>
            <span>kcal perdidas</span>
          </div>
          <div className="gps-sub-card">
            <b>{activity.id === 'bike' ? `${(speedKmh || avgSpeedKmh).toFixed(1).replace('.', ',')}` : paceStr}</b>
            <span>{activity.id === 'bike' ? 'km/h' : 'ritmo /km'}</span>
          </div>
          <div className="gps-sub-card">
            <b>{activity.countsSteps ? fmtNum(steps) : `${avgSpeedKmh.toFixed(1).replace('.', ',')}`}</b>
            <span>{activity.countsSteps ? 'passos est.' : 'vel. média'}</span>
          </div>
        </div>

        {/* Controles principais */}
        <div className="gps-controls">
          <button
            type="button"
            className={`gps-ctrl-main ${running ? 'is-running' : 'is-paused'}`}
            onClick={() => setRunning((r) => !r)}
          >
            {running ? (
              <>
                <IPause width="20" height="20" />
                <span>Pausar</span>
              </>
            ) : (
              <>
                <IPlay width="20" height="20" fill="currentColor" />
                <span>Retomar</span>
              </>
            )}
          </button>

          <button
            type="button"
            className="gps-ctrl-stop"
            onClick={handleFinishTap}
            aria-label="Finalizar atividade"
          >
            <IStop width="18" height="18" />
            <span>Finalizar</span>
          </button>
        </div>
      </section>

      {/* Resumo final antes de salvar */}
      {showSummary && (
        <Sheet title={`Resumo · ${activity.label}`} onClose={() => setShowSummary(false)}>
          {route.length >= 2 && (
            <div style={{ marginBottom: 14 }}>
              <CardioMap
                route={route}
                fitRoute
                height={170}
                statusText={`${route.length} pontos GPS registrados`}
                statusTone="ok"
              />
            </div>
          )}

          <div className="telemetry-strip" style={{ marginBottom: 14 }}>
            <div className="tel-col">
              <span className="tel-val">{formatClock(elapsed)}</span>
              <span className="tel-lbl">tempo</span>
            </div>
            <div className="tel-col">
              <span className="tel-val">{distanceKm.toFixed(2).replace('.', ',')}</span>
              <span className="tel-lbl">km</span>
            </div>
            <div className="tel-col">
              <span className="tel-val accent">{fmtNum(kcal)}</span>
              <span className="tel-lbl">kcal</span>
            </div>
          </div>

          <div className="gps-summary-meta">
            <div>
              <span className="muted tiny">Ritmo médio</span>
              <b>{paceStr} /km</b>
            </div>
            <div>
              <span className="muted tiny">Velocidade média</span>
              <b>{avgSpeedKmh.toFixed(1).replace('.', ',')} km/h</b>
            </div>
            <div>
              <span className="muted tiny">Peso considerado</span>
              <b>{String(weightKg).replace('.', ',')} kg</b>
            </div>
          </div>

          <div className="row" style={{ gap: 8, marginTop: 14 }}>
            <button type="button" className="btn ghost" style={{ flex: 1 }} onClick={() => setShowSummary(false)}>
              Continuar
            </button>
            <button type="button" className="btn" style={{ flex: 2 }} onClick={handleSave}>
              <ICheck width="16" height="16" /> Salvar atividade
            </button>
          </div>
          <button
            type="button"
            className="btn outline block"
            style={{ marginTop: 8, color: 'var(--danger)', borderColor: 'var(--border)' }}
            onClick={handleDiscard}
          >
            Descartar atividade
          </button>
        </Sheet>
      )}
    </div>
  );
}
