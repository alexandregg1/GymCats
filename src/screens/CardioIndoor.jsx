import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore, latestWeightKg } from '../lib/store.jsx';
import { prepareActivityById, calcIndoorCardio } from '../lib/cardio.js';
import { formatClock } from '../lib/geo.js';
import { todayKey, uid } from '../lib/date.js';
import { notify } from '../lib/notifications.js';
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

  const kcal = Math.round(accKcal);
  const distanceKm = Math.round(accDistKm * 100) / 100;
  const steps = Math.round(accSteps);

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
      name: `${activity.label} (${activity.indoorLabel})`,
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
    update((d) => {
      d.cardioLogs = d.cardioLogs || [];
      d.cardioLogs.push(entry);
      if (steps > 0) d.steps[today] = (d.steps[today] || 0) + steps;
    });
    navigate('cardio-summary', { id: entry.id });
  };

  const IconComp = ICONS[activity.icon] || IRun;

  return (
    <div className="gps-screen">
      <header className="gps-header">
        <button
          type="button"
          className="prep-back-btn"
          onClick={() => {
            if (elapsed > 10) openSummary();
            else goBack('cardio-prepare');
          }}
          aria-label="Voltar"
        >
          <IChevL width="20" height="20" />
        </button>

        <div className="gps-header-title">
          <span className="gps-activity-pill">
            <IconComp width="15" height="15" />
            {activity.label} · {activity.indoorLabel}
          </span>
        </div>
        <span style={{ width: 42 }} />
      </header>

      {goalProgress && (
        <div className="gps-goal-bar" style={{ marginTop: 6 }}>
          <div className="gps-goal-head">
            <span>{goalProgress.done ? 'Meta concluída!' : 'Meta de hoje'}</span>
            <b>{goalProgress.label}</b>
          </div>
          <div className="progress" style={{ height: 6 }}>
            <div style={{ width: `${goalProgress.pct}%` }} />
          </div>
        </div>
      )}

      {/* Relógio principal */}
      <section className="indoor-hero-card">
        <span className="gps-metric-lbl">TEMPO DECORRIDO</span>
        <div className="indoor-clock">{formatClock(elapsed)}</div>

        <div className="gps-sub-grid" style={{ marginTop: 18 }}>
          <div className="gps-sub-card">
            <b className="accent">{fmtNum(kcal)}</b>
            <span>kcal est.</span>
          </div>
          <div className="gps-sub-card">
            <b>
              {activity.speedUnit === 'km/h'
                ? distanceKm.toFixed(2).replace('.', ',')
                : fmtNum(steps)}
            </b>
            <span>{activity.speedUnit === 'km/h' ? 'km est.' : activity.id === 'stairs' ? 'degraus' : 'passos'}</span>
          </div>
          <div className="gps-sub-card">
            <b>{String(weightKg).replace('.', ',')}</b>
            <span>kg base</span>
          </div>
        </div>
      </section>

      {/* Ajustes ao vivo do aparelho */}
      <section className="prep-section" style={{ marginTop: 16 }}>
        <h2 className="prep-section-title">Ajustar durante o treino</h2>

        <div className="prep-adjust-card">
          <div className="prep-adjust-copy">
            <b>{activity.speedLabel}</b>
            <span>Altere conforme o painel do aparelho</span>
          </div>
          <div className="prep-stepper">
            <button type="button" className="prep-step-btn" onClick={() => adjustSpeed(-activity.speedStep)} aria-label="Diminuir">−</button>
            <div className="prep-step-val">
              <b>{String(speed).replace('.', ',')}</b>
              <span>{activity.speedUnit}</span>
            </div>
            <button type="button" className="prep-step-btn" onClick={() => adjustSpeed(activity.speedStep)} aria-label="Aumentar">+</button>
          </div>
        </div>

        {activity.hasIncline && (
          <div className="prep-adjust-card">
            <div className="prep-adjust-copy">
              <b>Inclinação</b>
              <span>Ajuste ao vivo</span>
            </div>
            <div className="prep-stepper">
              <button type="button" className="prep-step-btn" onClick={() => adjustIncline(-1)} aria-label="Diminuir">−</button>
              <div className="prep-step-val">
                <b>{incline}</b>
                <span>%</span>
              </div>
              <button type="button" className="prep-step-btn" onClick={() => adjustIncline(1)} aria-label="Aumentar">+</button>
            </div>
          </div>
        )}
      </section>

      <div className="gps-controls" style={{ marginTop: 'auto', paddingTop: 12 }}>
        <button
          type="button"
          className={`gps-ctrl-main ${running ? 'is-running' : 'is-paused'}`}
          onClick={() => setRunning((r) => !r)}
        >
          {running ? <><IPause width="20" height="20" /><span>Pausar</span></> : <><IPlay width="20" height="20" fill="currentColor" /><span>Retomar</span></>}
        </button>
        <button type="button" className="gps-ctrl-stop" onClick={openSummary}>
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
