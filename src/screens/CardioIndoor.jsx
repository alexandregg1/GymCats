import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore, latestWeightKg } from '../lib/store.jsx';
import { prepareActivityById, calcIndoorCardio } from '../lib/cardio.js';
import { formatClock, formatPace } from '../lib/geo.js';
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
  IRun, IWalk, IBike, IStairs, IRope, IElliptical, IFlameStroke,
} from '../components/Icons.jsx';
import { Sheet, toast, fmtNum } from '../components/UI.jsx';

const ICONS = {
  run: IRun,
  walk: IWalk,
  bike: IBike,
  stairs: IStairs,
  rope: IRope,
  elliptical: IElliptical,
  hiit: IFlameStroke,
};

export default function CardioIndoor({
  activityId = 'run',
  goal = 'free',
  goalVal = 0,
  speed: initialSpeed,
  incline: initialIncline,
  weight,
}) {
  const { data, update } = useStore();
  const activity = useMemo(() => prepareActivityById(activityId), [activityId]);
  const weightKg = Math.max(30, parseFloat(weight) || latestWeightKg(data));
  const targetVal = Math.max(0, parseFloat(goalVal) || 0);

  const [speed, setSpeed] = useState(() => parseFloat(initialSpeed) || activity.speedDefault);
  const [incline, setIncline] = useState(() => parseInt(initialIncline, 10) || activity.inclineDefault);
  const [running, setRunning] = useState(true);
  const [elapsed, setElapsed] = useState(0);
  const [showSummary, setShowSummary] = useState(false);

  // Acumuladores incrementais para refletir mudanças de velocidade/inclinação ao vivo
  const [accKcal, setAccKcal] = useState(0);
  const [accDistKm, setAccDistKm] = useState(0);
  const [accSteps, setAccSteps] = useState(0);
  const [finalDistInput, setFinalDistInput] = useState('');

  // Configurações opcionais (nome personalizado, blocos de corrida, tela bloqueada e wake lock)
  const launchCfg = useMemo(() => loadCardioLaunchConfig(), []);
  const customTitle = launchCfg.customName || '';
  const runStages = launchCfg.runBlocks || [];
  const [stageIdx, setStageIdx] = useState(0);
  const [stageStart, setStageStart] = useState({ elapsed: 0, distKm: 0 });
  const currentStage = runStages[stageIdx] || null;
  const stageMeta = currentStage ? runBlockTypeMeta(currentStage.type) : null;

  const speedRef = useRef(speed);
  speedRef.current = speed;
  const inclineRef = useRef(incline);
  inclineRef.current = incline;
  const goalReachedRef = useRef(false);

  useEffect(() => {
    if (!running || showSummary) return;
    let lastTick = Date.now();
    const id = setInterval(() => {
      const now = Date.now();
      const delta = Math.floor((now - lastTick) / 1000);
      if (delta >= 1) {
        lastTick += delta * 1000;
        setElapsed((s) => s + delta);
        const inc = calcIndoorCardio({
          activityId: activity.id,
          seconds: delta,
          speed: speedRef.current,
          incline: inclineRef.current,
          weightKg,
        });
        // Calcula valores fracionários precisos por segundo
        const hours = delta / 3600;
        const speedRatio = activity.speedDefault > 0 ? Math.max(0.4, speedRef.current / activity.speedDefault) : 1;
        const incBonus = Math.max(0, inclineRef.current) * 0.045;
        const met = activity.baseMet * (0.65 + 0.35 * speedRatio) * (1 + incBonus);
        setAccKcal((k) => k + met * weightKg * hours);
        if (activity.speedUnit === 'km/h') {
          setAccDistKm((d) => d + speedRef.current * hours);
        }
        if (activity.id === 'stairs') {
          setAccSteps((st) => st + speedRef.current * (delta / 60));
        } else if (activity.countsSteps) {
          setAccSteps((st) => st + (inc.steps || activity.stepsPerMin * (delta / 60)));
        }
      }
    }, 250);
    return () => clearInterval(id);
  }, [running, showSummary, activity, weightKg]);

  const { steps: sensorSteps, sensorActive } = useCardioSensorSteps({
    active: !showSummary,
    paused: !running,
    enabled: activity.countsSteps,
  });
  const kcal = Math.round(accKcal);
  const distanceKm = Math.round(accDistKm * 100) / 100;
  const steps = sensorActive ? sensorSteps : Math.round(accSteps);

  // Manter tela ligada + controle na tela bloqueada (estilo player de música)
  useKeepScreenOn(!!launchCfg.keepScreenOn && !showSummary);
  const lockTitle = customTitle || `${activity.label} · ${activity.indoorLabel}`;
  const lockSubtitle = `${formatClock(elapsed)} · ${kcal} kcal${activity.speedUnit === 'km/h' ? ` · ${distanceKm.toFixed(2).replace('.', ',')} km` : ''}`;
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
    } else if (goal === 'steps') {
      current = steps;
      label = `${fmtNum(steps)} / ${fmtNum(targetVal)} degraus`;
    } else if (goal === 'calories') {
      current = kcal;
      label = `${kcal} / ${targetVal} kcal`;
    } else {
      return null;
    }
    const pct = Math.min(100, (current / targetVal) * 100);
    return { pct, label, done: pct >= 100 };
  }, [goal, targetVal, elapsed, distanceKm, steps, kcal]);

  useEffect(() => {
    if (goalProgress?.done && !goalReachedRef.current) {
      goalReachedRef.current = true;
      navigator.vibrate?.([200, 100, 200]);
      notify('Meta atingida!', `Você alcançou sua meta em ${activity.label}.`, 'cardio');
      toast('Meta atingida! Toque em Finalizar para salvar.');
    }
  }, [goalProgress?.done, activity.label]);

  const adjustSpeed = (delta) => {
    setSpeed((prev) => {
      const next = Math.round((prev + delta) * 10) / 10;
      return Math.max(activity.speedMin, Math.min(activity.speedMax, next));
    });
  };

  const adjustIncline = (delta) => {
    setIncline((prev) => Math.max(0, Math.min(activity.inclineMax, prev + delta)));
  };

  const openSummary = () => {
    setRunning(false);
    setFinalDistInput(distanceKm > 0 ? distanceKm.toFixed(2) : '');
    setShowSummary(true);
  };

  const handleSave = () => {
    if (elapsed < 5) return toast('Atividade muito curta (mínimo 5 segundos)');
    const today = todayKey();
    const parsedDist = parseFloat(String(finalDistInput).replace(',', '.'));
    const savedKm = Number.isFinite(parsedDist) && parsedDist >= 0
      ? Math.round(parsedDist * 100) / 100
      : distanceKm;

    const entry = {
      id: uid(),
      date: today,
      typeId: activity.indoorTypeId,
      name: customTitle || `${activity.label} (${activity.indoorLabel})`,
      icon: activity.icon,
      mode: 'indoor',
      indoorLabel: activity.indoorLabel,
      duration: Math.max(1, elapsed),
      distanceKm: savedKm,
      kcal,
      steps,
      weightKg,
      createdAt: Date.now(),
    };
    clearCardioLaunchConfig();
    update((d) => {
      d.cardioLogs = d.cardioLogs || [];
      d.cardioLogs.push(entry);
      if (steps > 0 && !sensorActive) d.steps[today] = (d.steps[today] || 0) + steps;
    });
    navigate('cardio-summary', { id: entry.id });
  };

  const paceStr = activity.speedUnit === 'km/h' ? formatPace(elapsed, distanceKm) : '--:--';
  const statusLabel = `${activity.label}, ${running ? 'em andamento' : 'pausada'}`;
  const subtitleLabel = customTitle || (goalProgress ? goalProgress.label : 'Treino livre');

  const waveLines = useMemo(
    () => Array.from({ length: 18 }, (_, i) => {
      const t = i / 17;
      const dy = (t - 0.5) * 92;
      const yStart = 210 + dy * 0.45;
      const c1y = 24 + dy * 1.15;
      const c2y = 290 - dy * 0.85;
      const yEnd = 215 + dy * 0.9;
      return {
        d: `M -30 ${yStart.toFixed(1)} C 110 ${c1y.toFixed(1)}, 230 ${c2y.toFixed(1)}, 450 ${yEnd.toFixed(1)}`,
        opacity: (0.14 + Math.sin(t * Math.PI) * 0.34).toFixed(2),
      };
    }),
    []
  );

  return (
    <div className="indoor-stage">
      {/* Barra superior minimalista */}
      <header className="indoor-top-bar">
        <button
          type="button"
          className="indoor-min-btn"
          onClick={() => {
            if (elapsed > 10) openSummary();
            else goBack('cardio-prepare');
          }}
          aria-label="Voltar"
        >
          <IChevL width="22" height="22" style={{ transform: 'rotate(-90deg)' }} />
        </button>

        <div className="indoor-status-pill">
          <span className={`indoor-status-dot ${running ? 'is-running' : 'is-paused'}`} />
          <span>{statusLabel}</span>
        </div>

        <span style={{ width: 40 }} />
      </header>

      {/* Bloco de corrida ao vivo (quando configurado) */}
      {currentStage && stageMeta && (
        <div className="rblock-live-card" style={{ '--block-color': stageMeta.color, marginBottom: 4 }}>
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

      {/* Área visual com ondas roxas + nova logo GymCats de fundo */}
      <div className={`indoor-wave-visual ${running ? 'is-running' : 'is-paused'}`} aria-hidden="true">
        <img
          src="./assets/logo-gymcat.png"
          alt=""
          className="indoor-bg-logo"
        />
        <svg viewBox="0 0 420 280" preserveAspectRatio="none" className="indoor-wave-svg">
          <defs>
            <linearGradient id="indoorWaveGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#6c3ef0" stopOpacity="0.12" />
              <stop offset="35%" stopColor="#a98eff" stopOpacity="0.9" />
              <stop offset="70%" stopColor="#7c4dff" stopOpacity="0.85" />
              <stop offset="100%" stopColor="#a98eff" stopOpacity="0.35" />
            </linearGradient>
          </defs>
          {waveLines.map((w, idx) => (
            <path
              key={idx}
              d={w.d}
              fill="none"
              stroke="url(#indoorWaveGrad)"
              strokeWidth="1.25"
              opacity={w.opacity}
            />
          ))}
        </svg>
      </div>

      {/* Relógio principal centralizado no padrão GymCats */}
      <section className="indoor-center-hero">
        <div className="indoor-clock-lg">{formatClock(elapsed)}</div>
        <div className="indoor-subtitle">{subtitleLabel}</div>

        {goalProgress && (
          <div className="indoor-goal-mini">
            <div className="progress thin" style={{ width: 160 }}>
              <div style={{ width: `${goalProgress.pct}%` }} />
            </div>
          </div>
        )}

        {/* Faixa de 3 métricas com divisórias sutis */}
        <div className="indoor-metrics-strip">
          <div className="indoor-metric-col">
            <div className="indoor-metric-val">
              <b>
                {activity.speedUnit === 'km/h'
                  ? distanceKm.toFixed(2).replace('.', ',')
                  : fmtNum(steps)}
              </b>
              <small>
                {activity.speedUnit === 'km/h' ? 'km' : activity.id === 'stairs' ? 'degraus' : 'passos'}
              </small>
            </div>
            <span className="indoor-metric-lbl">
              {activity.speedUnit === 'km/h' ? 'distância' : 'acumulado'}
            </span>
          </div>

          <div className="indoor-metric-sep" />

          <div className="indoor-metric-col">
            <div className="indoor-metric-val">
              <b>{activity.speedUnit === 'km/h' ? paceStr : String(speed).replace('.', ',')}</b>
              <small>{activity.speedUnit === 'km/h' ? '/km' : activity.speedUnit}</small>
            </div>
            <span className="indoor-metric-lbl">
              {activity.speedUnit === 'km/h' ? 'ritmo médio' : 'ritmo atual'}
            </span>
          </div>

          <div className="indoor-metric-sep" />

          <div className="indoor-metric-col">
            <div className="indoor-metric-val">
              <b>{fmtNum(kcal)}</b>
              <small>kcal</small>
            </div>
            <span className="indoor-metric-lbl">calorias</span>
          </div>
        </div>
      </section>

      {/* Cards de ajuste ao vivo (Velocidade atual + Inclinação) */}
      <section className={`indoor-adj-grid ${activity.hasIncline ? 'two-col' : 'one-col'}`}>
        <div className="indoor-adj-card">
          <div className="indoor-adj-head">
            <span>{activity.speedLabel}</span>
            <div className="indoor-adj-num">
              <b>{String(speed.toFixed(activity.speedStep < 1 ? 1 : 0)).replace('.', ',')}</b>
              <small>{activity.speedUnit}</small>
            </div>
          </div>
          <div className="indoor-adj-btns">
            <button type="button" className="indoor-adj-btn" onClick={() => adjustSpeed(-activity.speedStep)} aria-label="Diminuir">−</button>
            <button type="button" className="indoor-adj-btn" onClick={() => adjustSpeed(activity.speedStep)} aria-label="Aumentar">+</button>
          </div>
        </div>

        {activity.hasIncline && (
          <div className="indoor-adj-card">
            <div className="indoor-adj-head">
              <span>Inclinação</span>
              <div className="indoor-adj-num">
                <b>{incline}</b>
                <small>%</small>
              </div>
            </div>
            <div className="indoor-adj-btns">
              <button type="button" className="indoor-adj-btn" onClick={() => adjustIncline(-1)} aria-label="Diminuir inclinação">−</button>
              <button type="button" className="indoor-adj-btn" onClick={() => adjustIncline(1)} aria-label="Aumentar inclinação">+</button>
            </div>
          </div>
        )}
      </section>

      {/* Controles inferiores (Retomar / Pausar + Finalizar) */}
      <div className="indoor-bottom-bar">
        <button
          type="button"
          className={`indoor-main-cta ${running ? 'is-running' : 'is-paused'}`}
          onClick={() => setRunning((r) => !r)}
        >
          {running
            ? <><IPause width="20" height="20" /><span>Pausar</span></>
            : <><IPlay width="20" height="20" fill="currentColor" /><span>Retomar</span></>}
        </button>
        <button type="button" className="indoor-stop-btn" onClick={openSummary} aria-label="Finalizar atividade">
          <IStop width="18" height="18" />
          <span>Finalizar</span>
        </button>
      </div>

      {showSummary && (
        <Sheet title={`Finalizar · ${activity.label}`} onClose={() => setShowSummary(false)}>
          <div className="telemetry-strip" style={{ marginBottom: 14 }}>
            <div className="tel-col">
              <span className="tel-val">{formatClock(elapsed)}</span>
              <span className="tel-lbl">tempo</span>
            </div>
            <div className="tel-col">
              <span className="tel-val accent">{fmtNum(kcal)}</span>
              <span className="tel-lbl">kcal</span>
            </div>
            <div className="tel-col">
              <span className="tel-val">
                {activity.speedUnit === 'km/h' ? distanceKm.toFixed(2).replace('.', ',') : fmtNum(steps)}
              </span>
              <span className="tel-lbl">{activity.speedUnit === 'km/h' ? 'km est.' : 'degraus/passos'}</span>
            </div>
          </div>

          {activity.speedUnit === 'km/h' && (
            <label className="field">
              <span>Ajuste final da máquina · Distância (km)</span>
              <input
                className="input"
                type="number"
                inputMode="decimal"
                step="0.01"
                placeholder={distanceKm.toFixed(2)}
                value={finalDistInput}
                onChange={(e) => setFinalDistInput(e.target.value)}
              />
            </label>
          )}

          <div className="row" style={{ gap: 8 }}>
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
            onClick={() => navigate('cardio')}
          >
            Descartar
          </button>
        </Sheet>
      )}
    </div>
  );
}
