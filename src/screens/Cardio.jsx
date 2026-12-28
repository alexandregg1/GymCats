import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore, latestWeightKg, avatarUrl, isCustomAvatar } from '../lib/store.jsx';
import { CARDIO_TYPES, INTENSITIES, cardioById, calcCardio } from '../lib/cardio.js';
import { fmtDuration, fmtShort, todayKey, weekOf, toKey, uid } from '../lib/date.js';
import { notify } from '../lib/notifications.js';
import { navigate } from '../lib/router.js';
import {
  IPlay, IPause, IStop, ITrash, ICheck, IChevR, IEdit,
  IRun, IWalk, IBike, IStairs, IRope, IElliptical, IFlameStroke,
} from '../components/Icons.jsx';
import { Sheet, toast, fmtNum } from '../components/UI.jsx';

const PRESETS = [10, 15, 20, 30, 45];

const CARDIO_ICONS = {
  run: IRun,
  walk: IWalk,
  bike: IBike,
  stairs: IStairs,
  rope: IRope,
  elliptical: IElliptical,
  hiit: IFlameStroke,
};

// 4 cards principais do grid 2×2 (como na referência)
const MAIN_CARDS = [
  { id: 'outdoor_run', title: 'Corrida', sub: 'Com GPS ou indoor', icon: 'run' },
  { id: 'outdoor_walk', title: 'Caminhada', sub: 'Com GPS ou indoor', icon: 'walk' },
  { id: 'bike', title: 'Bicicleta', sub: 'Com GPS ou indoor', icon: 'bike' },
  { id: 'stairs', title: 'Escada', sub: 'Indoor', icon: 'stairs' },
];

// Velocidade média aproximada (km/h) para estimar km quando o usuário não informar manualmente
const SPEED_KMH = {
  outdoor_run: 9.0,
  treadmill_run: 8.5,
  outdoor_walk: 5.0,
  treadmill_walk: 5.0,
  bike: 18.0,
};

function CardioIcon({ name, size = 20 }) {
  const Comp = CARDIO_ICONS[name] || IRun;
  return <Comp width={size} height={size} />;
}

export default function Cardio() {
  const { data, update, user } = useStore();
  const [activeTypeId, setActiveTypeId] = useState(null); // abre o Sheet de atividade
  const [showOtherPicker, setShowOtherPicker] = useState(false);

  const weekKeys = useMemo(() => new Set(weekOf(new Date()).map((d) => toKey(d))), []);
  const logs = useMemo(() => [...(data.cardioLogs || [])].reverse(), [data.cardioLogs]);

  const weekStats = useMemo(() => {
    let km = 0;
    let sec = 0;
    let kcal = 0;
    let count = 0;
    for (const l of data.cardioLogs || []) {
      if (!weekKeys.has(l.date)) continue;
      count++;
      sec += l.duration || 0;
      kcal += l.kcal || 0;
      if (typeof l.distanceKm === 'number') {
        km += l.distanceKm;
      } else if (SPEED_KMH[l.typeId]) {
        km += SPEED_KMH[l.typeId] * ((l.duration || 0) / 3600);
      }
    }
    return { km, min: Math.round(sec / 60), kcal, count };
  }, [data.cardioLogs, weekKeys]);

  const removeLog = (log) => {
    if (!confirm(`Excluir "${log.name}"?`)) return;
    update((d) => {
      d.cardioLogs = (d.cardioLogs || []).filter((x) => x.id !== log.id);
      if (log.steps > 0 && d.steps[log.date]) {
        d.steps[log.date] = Math.max(0, d.steps[log.date] - log.steps);
      }
    });
  };

  const otherTypes = CARDIO_TYPES.filter((c) => !MAIN_CARDS.some((m) => m.id === c.id));

  return (
    <>
      <div className="page-title">
        <h1>Cardio</h1>
        <button className="avatar-btn" onClick={() => navigate('config')} aria-label="Perfil e configurações">
          <img className={`avatar ${isCustomAvatar(user.avatar) ? '' : 'pixel'}`} src={avatarUrl(user.avatar)} alt="" />
        </button>
      </div>

      {/* Card hero roxo: resumo da semana */}
      <section className="cardio-hero">
        <div className="cardio-hero-eyebrow">Esta semana</div>
        <div className="cardio-hero-km">
          <span>{weekStats.km.toFixed(1).replace('.', ',')}</span>
          <small>km</small>
        </div>
        <div className="cardio-hero-divider" />
        <div className="cardio-hero-stats">
          <div>
            <b>{fmtNum(weekStats.min)}min</b>
            <span>tempo</span>
          </div>
          <div>
            <b>{fmtNum(weekStats.kcal)}</b>
            <span>kcal</span>
          </div>
          <div>
            <b>{fmtNum(weekStats.count)}</b>
            <span>atividades</span>
          </div>
        </div>
      </section>

      {/* O que vai ser hoje? (grid 2x2) */}
      <h2 className="section-label">O que vai ser hoje?</h2>
      <div className="cardio-grid">
        {MAIN_CARDS.map((c) => (
          <button
            key={c.id}
            type="button"
            className="cardio-tile"
            onClick={() => navigate('cardio-prepare', { type: c.id })}
          >
            <span className="cardio-tile-ico"><CardioIcon name={c.icon} size={22} /></span>
            <b>{c.title}</b>
            <span className="muted tiny">{c.sub}</span>
          </button>
        ))}
      </div>

      {/* Registrar outra atividade */}
      <button type="button" className="cardio-other-row" onClick={() => setShowOtherPicker(true)}>
        <span className="cardio-tile-ico" style={{ marginBottom: 0 }}><IEdit width="18" height="18" /></span>
        <div className="grow">
          <div className="small" style={{ fontWeight: 700 }}>Registrar outra atividade</div>
          <div className="muted tiny">HIIT, elíptico, corda, esteira, o que você fez</div>
        </div>
        <IChevR width="18" height="18" className="muted" />
      </button>

      {/* Atividades recentes */}
      <h2 className="section-label" style={{ marginTop: 20 }}>Atividades recentes</h2>
      {logs.length === 0 ? (
        <div className="cardio-empty-box">
          <span className="cardio-tile-ico" style={{ marginBottom: 0 }}><IFlameStroke width="20" height="20" /></span>
          <p className="muted small">Sua primeira atividade aparece aqui, com distância, tempo e calorias.</p>
        </div>
      ) : (
        <div className="card" style={{ padding: '4px 14px' }}>
          {logs.slice(0, 15).map((l) => {
            const iconKey = l.icon || cardioById(l.typeId)?.icon || 'run';
            return (
              <div
                className="list-item"
                key={l.id}
                style={{ cursor: 'pointer' }}
                onClick={() => navigate('cardio-summary', { id: l.id })}
              >
                <span className="cardio-badge"><CardioIcon name={iconKey} size={16} /></span>
                <div className="grow">
                  <div className="small ellipsis" style={{ fontWeight: 600 }}>{l.name}</div>
                  <div className="muted tiny">
                    {fmtShort(l.date)} · {fmtDuration(l.duration)}
                    {l.distanceKm > 0 ? ` · ${fmtNum(l.distanceKm, 1)} km` : ''}
                    {` · ${fmtNum(l.kcal)} kcal`}
                    {l.steps > 0 && ` · +${fmtNum(l.steps)} passos`}
                  </div>
                </div>
                <button
                  className="icon-btn plain"
                  onClick={(e) => { e.stopPropagation(); removeLog(l); }}
                  aria-label="Excluir"
                >
                  <ITrash />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal: escolher outra atividade */}
      {showOtherPicker && (
        <Sheet title="Outras atividades" onClose={() => setShowOtherPicker(false)}>
          {otherTypes.map((c) => (
            <div
              key={c.id}
              className="list-item"
              style={{ cursor: 'pointer' }}
              onClick={() => { setShowOtherPicker(false); navigate('cardio-prepare', { type: c.id }); }}
            >
              <span className="cardio-badge"><CardioIcon name={c.icon} size={17} /></span>
              <div className="grow">
                <div className="small" style={{ fontWeight: 700 }}>{c.label}</div>
                <div className="muted tiny">{c.countsSteps ? 'Soma na meta de passos' : 'Treino cardiovascular'}</div>
              </div>
              <IChevR width="18" height="18" className="muted" />
            </div>
          ))}
        </Sheet>
      )}

      {/* Modal: cronômetro / timer / registro manual da atividade escolhida */}
      {activeTypeId && (
        <CardioActivitySheet typeId={activeTypeId} onClose={() => setActiveTypeId(null)} />
      )}
    </>
  );
}

function CardioActivitySheet({ typeId, onClose }) {
  const { data, update } = useStore();
  const today = todayKey();
  const type = cardioById(typeId);
  const [intensityId, setIntensityId] = useState('moderate');
  const [mode, setMode] = useState('stopwatch');
  const [weight, setWeight] = useState(() => String(latestWeightKg(data)));
  const [distInput, setDistInput] = useState('');
  const [running, setRunning] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [targetMin, setTargetMin] = useState(20);
  const [manualMin, setManualMin] = useState('25');
  const tickRef = useRef(null);
  const finishedRef = useRef(false);

  const intensity = INTENSITIES.find((i) => i.id === intensityId) || INTENSITIES[1];
  const weightKg = Math.max(30, parseFloat(String(weight).replace(',', '.')) || 70);
  const targetSec = Math.max(60, (+targetMin || 1) * 60);

  useEffect(() => {
    if (!running) return;
    const started = Date.now();
    const base = elapsed;
    tickRef.current = setInterval(() => {
      const next = base + Math.floor((Date.now() - started) / 1000);
      if (mode === 'timer' && next >= targetSec) {
        setElapsed(targetSec);
        setRunning(false);
        if (!finishedRef.current) {
          finishedRef.current = true;
          navigator.vibrate?.([250, 100, 250]);
          notify('Cardio concluído', `${targetMin} min de ${type.label}. Salve sua sessão no GymCats.`, 'cardio');
          toast('Tempo concluído. Toque em Salvar para registrar.');
        }
      } else {
        setElapsed(next);
      }
    }, 250);
    return () => clearInterval(tickRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, mode, targetSec]);

  const activeSeconds = mode === 'manual' ? Math.max(0, (+manualMin || 0) * 60) : elapsed;
  const { kcal, steps } = calcCardio({ type, seconds: activeSeconds, weightKg, intensityMult: intensity.mult });
  const estKm = SPEED_KMH[type.id] ? Math.round(SPEED_KMH[type.id] * intensity.mult * (activeSeconds / 3600) * 10) / 10 : 0;
  const displayTime = mode === 'timer' ? fmtDuration(Math.max(0, targetSec - elapsed)) : fmtDuration(elapsed);
  const timerPct = mode === 'timer' ? Math.min(100, (elapsed / targetSec) * 100) : 0;

  const reset = () => {
    setRunning(false);
    setElapsed(0);
    finishedRef.current = false;
  };

  const saveSession = () => {
    const secs = Math.round(activeSeconds);
    if (secs < 10) return toast('Registre ao menos 10 segundos de cardio');
    const calc = calcCardio({ type, seconds: secs, weightKg, intensityMult: intensity.mult });
    const parsedDist = parseFloat(String(distInput).replace(',', '.'));
    const distanceKm = Number.isFinite(parsedDist) && parsedDist > 0 ? Math.round(parsedDist * 10) / 10 : estKm;
    const entry = {
      id: uid(),
      date: today,
      typeId: type.id,
      name: type.label,
      icon: type.icon,
      duration: secs,
      distanceKm,
      kcal: calc.kcal,
      steps: calc.steps,
      weightKg,
      intensity: intensity.label,
      createdAt: Date.now(),
    };
    update((d) => {
      d.cardioLogs = d.cardioLogs || [];
      d.cardioLogs.push(entry);
      d.settings.weightKg = weightKg;
      if (calc.steps > 0) d.steps[today] = (d.steps[today] || 0) + calc.steps;
    });
    toast(
      calc.steps > 0
        ? `Salvo · ${fmtNum(calc.kcal)} kcal e +${fmtNum(calc.steps)} passos`
        : `Salvo · ${fmtNum(calc.kcal)} kcal gastas`
    );
    onClose();
  };

  return (
    <Sheet title={type.label} onClose={onClose}>
      <div className="segmented cardio-mode-tabs">
        {[['stopwatch', 'Cronômetro'], ['timer', 'Timer'], ['manual', 'Manual']].map(([v, l]) => (
          <button key={v} type="button" className={mode === v ? 'active' : ''} onClick={() => { reset(); setMode(v); }}>{l}</button>
        ))}
      </div>

      {mode === 'timer' && !running && elapsed === 0 && (
        <div className="cardio-presets">
          {PRESETS.map((m) => (
            <button key={m} type="button" className={`chip ${+targetMin === m ? 'active' : ''}`} onClick={() => setTargetMin(m)}>{m}m</button>
          ))}
          <input
            className="input sm" type="number" inputMode="numeric" min="1" max="240"
            style={{ width: 60, textAlign: 'center' }} value={targetMin}
            onChange={(e) => setTargetMin(Math.max(1, +e.target.value || 1))}
            aria-label="Minutos do temporizador"
          />
        </div>
      )}

      {mode === 'manual' ? (
        <div className="grid2" style={{ gap: 8, marginBottom: 12 }}>
          <label className="field" style={{ marginBottom: 0 }}>
            <span>Duração (min)</span>
            <input className="input" type="number" inputMode="numeric" min="1" value={manualMin} onChange={(e) => setManualMin(e.target.value)} />
          </label>
          <label className="field" style={{ marginBottom: 0 }}>
            <span>Distância (km · opcional)</span>
            <input className="input" type="number" inputMode="decimal" step="0.1" placeholder={estKm ? String(estKm) : '0,0'} value={distInput} onChange={(e) => setDistInput(e.target.value)} />
          </label>
        </div>
      ) : (
        <div className="cardio-readout">
          <div className="cardio-timer">{displayTime}</div>
          {mode === 'timer' && (
            <div className="progress" style={{ height: 4, marginTop: 10 }}>
              <div style={{ width: `${timerPct}%` }} />
            </div>
          )}
        </div>
      )}

      <div className="telemetry-strip">
        <div className="tel-col">
          <span className="tel-val accent">{fmtNum(kcal)}</span>
          <span className="tel-lbl">kcal</span>
        </div>
        <div className="tel-col">
          <span className="tel-val">{estKm > 0 ? `${fmtNum(estKm, 1)}` : (type.countsSteps ? `+${fmtNum(steps)}` : '—')}</span>
          <span className="tel-lbl">{estKm > 0 ? 'km est.' : 'passos'}</span>
        </div>
        <div className="tel-col">
          <span className="tel-val">{fmtNum(weightKg, 1)}</span>
          <span className="tel-lbl">kg base</span>
        </div>
      </div>

      <div className="cardio-params" style={{ marginBottom: 14 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <span className="param-lbl">Intensidade</span>
          <div className="segmented" style={{ marginBottom: 0, padding: 3 }}>
            {INTENSITIES.map((i) => (
              <button key={i.id} type="button" className={intensityId === i.id ? 'active' : ''} style={{ padding: '7px 6px', fontSize: 12.5 }} onClick={() => setIntensityId(i.id)}>{i.label}</button>
            ))}
          </div>
        </div>
        <label style={{ width: 84, flex: 'none' }}>
          <span className="param-lbl">Peso (kg)</span>
          <input className="input sm" type="number" inputMode="decimal" step="0.5" value={weight}
            onChange={(e) => setWeight(e.target.value)} style={{ textAlign: 'center', fontWeight: 700 }} />
        </label>
      </div>

      {mode === 'manual' ? (
        <button className="btn block" onClick={saveSession}><ICheck width="16" height="16" /> Registrar cardio</button>
      ) : (
        <div className="row" style={{ gap: 8 }}>
          <button className="btn" style={{ flex: 1 }} onClick={() => { finishedRef.current = false; setRunning((r) => !r); }}>
            {running ? <><IPause width="16" height="16" /> Pausar</> : <><IPlay width="16" height="16" /> {elapsed ? 'Retomar' : 'Iniciar'}</>}
          </button>
          {elapsed > 0 && (
            <>
              <button className="btn ghost" onClick={saveSession}><ICheck width="16" height="16" /> Salvar</button>
              <button className="icon-btn" onClick={reset} aria-label="Zerar"><IStop /></button>
            </>
          )}
        </div>
      )}
    </Sheet>
  );
}
