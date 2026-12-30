import { useEffect, useMemo, useState } from 'react';
import {
  useStore, computeStreak, workoutsForWeekday, waterOn, stepsOn,
  mealsOn, nutritionTotals, avatarUrl, isCustomAvatar,
} from '../lib/store.jsx';
import { weekOf, toKey, todayKey, WEEKDAYS_LETTER, fmtLong, fmtDuration } from '../lib/date.js';
import { Flame, IDrop, IFoot, IPlay, IRefresh, IEdit, ICheck, IPlus, IChevR, IChart } from '../components/Icons.jsx';
import { Progress, Sheet, toast, fmtNum } from '../components/UI.jsx';
import { startSession } from '../lib/session.js';
import { navigate } from '../lib/router.js';
import { syncSteps, isNativeHealth } from '../lib/googleHealth.js';
import {
  isNativeStepSensor,
  getStepSensorAvailability,
  hasStepSensorPermission,
  requestStepSensorPermission,
  startStepSensor,
} from '../lib/stepSensor.js';
import StreakShareModal from '../components/StreakShareModal.jsx';

const greeting = () => {
  const h = new Date().getHours();
  if (h < 12) return 'Bom dia';
  if (h < 18) return 'Boa tarde';
  return 'Boa noite';
};

export default function Home({ onPlus }) {
  const { data, update, user } = useStore();
  const today = todayKey();
  const [sel, setSel] = useState(today);
  const [pick, setPick] = useState(0);
  const [showStreak, setShowStreak] = useState(false);
  const [waterSheet, setWaterSheet] = useState(false);
  const [stepsSheet, setStepsSheet] = useState(false);
  const [stepsSyncing, setStepsSyncing] = useState(() => !!window.__gymcatsHealthSyncing);

  useEffect(() => {
    const onSyncState = (ev) => setStepsSyncing(!!ev.detail?.syncing);
    window.addEventListener('gymcats:health-sync-state', onSyncState);
    return () => window.removeEventListener('gymcats:health-sync-state', onSyncState);
  }, []);

  const week = weekOf(new Date());
  const weekKeys = useMemo(() => new Set(week.map((d) => toKey(d))), [week]);
  const streak = computeStreak(data);
  const trained = new Set(data.logs.map((l) => l.date));
  const selDate = week.find((d) => toKey(d) === sel) || new Date();
  const planned = workoutsForWeekday(data.workouts, selDate.getDay());
  const doneLogs = data.logs.filter((l) => l.date === sel);
  const w = planned[Math.min(pick, planned.length - 1)];
  const isToday = sel === today;
  const isFuture = sel > today;

  // Alimentação de hoje
  const todayMeals = mealsOn(data, today);
  const totals = nutritionTotals(todayMeals);
  const calGoal = data.settings.calorieGoal;
  const calLeft = Math.max(0, calGoal - totals.kcal);
  const macroGoal = {
    protein: Math.round((calGoal * 0.3) / 4),
    carbs: Math.round((calGoal * 0.45) / 4),
    fat: Math.round((calGoal * 0.25) / 9),
  };

  // Água e Passos de hoje
  const waterMl = waterOn(data, today);
  const waterGoal = data.settings.waterGoal;
  const cup = data.settings.cupSize;
  const steps = stepsOn(data, today);
  const stepGoal = data.settings.stepGoal;

  // Volume da semana
  const weekVolume = useMemo(() => {
    let vol = 0;
    let sessions = 0;
    for (const l of data.logs || []) {
      if (!weekKeys.has(l.date)) continue;
      sessions++;
      for (const e of l.exercises || []) {
        for (const s of e.sets || []) vol += (+s.weight || 0) * (+s.reps || 0);
      }
    }
    return { vol, sessions };
  }, [data.logs, weekKeys]);

  const estMin = w ? Math.max(15, w.exercises.reduce((t, e) => t + (Math.max(1, +e.sets || 3) * 2.5), 0)) : 0;

  const quickAddWater = (e, amount) => {
    e.stopPropagation();
    update((d) => {
      d.water = d.water || {};
      d.waterLogs = d.waterLogs || {};
      d.waterLogs[today] = d.waterLogs[today] || [];
      d.waterLogs[today].push({ id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, ml: amount, ts: Date.now() });
      d.water[today] = Math.max(0, (d.water[today] || 0) + amount);
    });
    toast(`+${amount} ml de água 💧`);
  };

  return (
    <>
      {/* Cabeçalho compacto no estilo moderno GymCats */}
      <header className="home-head">
        <div style={{ minWidth: 0 }}>
          <div className="muted tiny" style={{ fontWeight: 600 }}>{fmtLong(today)}</div>
          <h1 className="home-greet ellipsis">{greeting()}, {user.name.split(' ')[0]}</h1>
        </div>
        <div className="row" style={{ gap: 8, flex: 'none' }}>
          <button type="button" className="streak" onClick={() => setShowStreak(true)} title={`${streak} dia(s) seguidos no GymCats — toque para ver marcos`}>
            <Flame active={streak > 0} />
            {streak}
          </button>
          <button className="avatar-btn" onClick={() => navigate('config')} aria-label="Perfil e configurações">
            <img className={`avatar ${isCustomAvatar(user.avatar) ? '' : 'pixel'}`} src={avatarUrl(user.avatar)} alt="" />
          </button>
        </div>
      </header>

      {/* Calendário da semana */}
      <div className="week home-week">
        {week.map((d) => {
          const k = toKey(d);
          const cls = ['day'];
          if (k === today) cls.push('today');
          if (k === sel) cls.push('selected');
          if (trained.has(k)) cls.push('done');
          else if (workoutsForWeekday(data.workouts, d.getDay()).length) cls.push('planned');
          return (
            <button key={k} className={cls.join(' ')} onClick={() => { setSel(k); setPick(0); }}>
              <span className="wd">{WEEKDAYS_LETTER[d.getDay()]}</span>
              <span className="dn">{d.getDate()}</span>
              <span className="dot" />
            </button>
          );
        })}
      </div>

      {/* Banner de sessão ativa */}
      {data.activeSession && (
        <button className="btn ghost block" style={{ marginBottom: 12 }} onClick={() => navigate('sessao')}>
          ⏱ Continuar “{data.activeSession.name}”
        </button>
      )}

      {/* Hero: Treino do dia */}
      {doneLogs.length > 0 ? (
        <div className="card hero home-hero">
          <div className="row between" style={{ marginBottom: 8 }}>
            <span className="hero-eyebrow"><ICheck width="14" height="14" /> Treino concluído</span>
            <span className="hero-eyebrow">{doneLogs.length}x hoje</span>
          </div>
          <div className="home-hero-body">
            <div className="home-hero-info">
              {doneLogs.map((l) => (
                <div key={l.id} style={{ marginBottom: 8 }}>
                  <h2 className="hero-title">{l.name}</h2>
                  <p className="muted small">
                    {l.exercises.length} exercícios · {l.exercises.reduce((s, e) => s + e.sets.length, 0)} séries · {fmtDuration(l.duration)}
                  </p>
                </div>
              ))}
            </div>
            <img className="hero-cat" src="./assets/avatars/cat-hero.png?v=2" alt="" />
          </div>
          <div className="row" style={{ gap: 8, marginTop: 14, position: 'relative', zIndex: 2 }}>
            <button className="hero-cta" style={{ flex: 1 }} onClick={() => navigate('compartilhar', { id: doneLogs[doneLogs.length - 1].id })}>
              Ver resumo do treino
            </button>
          </div>
        </div>
      ) : w ? (
        <div className="card hero home-hero">
          <div className="row between" style={{ marginBottom: 6 }}>
            <span className="hero-eyebrow">{isToday ? 'Treino de hoje' : isFuture ? 'Treino planejado' : 'Não realizado'}</span>
            <span className="hero-eyebrow">{w.exercises.length} exercícios</span>
          </div>
          <div className="home-hero-body">
            <div className="home-hero-info">
              <h2 className="hero-title">{w.name}</h2>
              <p className="muted small" style={{ marginTop: 2 }}>
                {w.exercises.length} exercícios, cerca de {Math.round(estMin)} min
              </p>
              {planned.length > 1 && (
                <div className="chips" style={{ marginTop: 10 }}>
                  {planned.map((p, i) => (
                    <button
                      key={p.id}
                      className="chip"
                      style={i === pick
                        ? { background: '#fff', color: 'var(--primary-strong)', borderColor: '#fff', padding: '4px 10px', fontSize: 12 }
                        : { background: 'rgba(255,255,255,.12)', color: '#fff', borderColor: 'rgba(255,255,255,.35)', padding: '4px 10px', fontSize: 12 }}
                      onClick={() => setPick(i)}
                    >
                      {p.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <img className="hero-cat" src="./assets/avatars/cat-hero.png?v=2" alt="" />
          </div>
          <div className="row" style={{ gap: 8, marginTop: 16, position: 'relative', zIndex: 2 }}>
            {isToday ? (
              <button className="hero-cta" style={{ flex: 1 }} onClick={() => startSession(update, data, w)}>
                <IPlay width="16" height="16" /> Começar treino
              </button>
            ) : (
              <button className="hero-cta" style={{ flex: 1 }} onClick={() => navigate('editor', { id: w.id })}>
                Ver ficha
              </button>
            )}
            <button className="hero-circle" onClick={() => navigate('treinos')} aria-label="Ver todos os treinos">
              <IChevR width="18" height="18" />
            </button>
          </div>
        </div>
      ) : (
        <div className="card">
          <div className="row" style={{ gap: 14 }}>
            <img src="./assets/avatars/cat-yogamat.png?v=2" alt="" style={{ width: 92, flex: 'none', objectFit: 'contain' }} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <b>{data.workouts.length ? 'Dia de descanso' : 'Nenhum treino criado'}</b>
              <p className="muted small" style={{ margin: '2px 0 10px' }}>
                {data.workouts.length ? 'Nada planejado para este dia. Que tal um treino livre?' : 'Crie seu primeiro treino ou importe sua ficha.'}
              </p>
              <button className="btn sm" onClick={onPlus}>+ Treinos</button>
            </div>
          </div>
        </div>
      )}

      {/* Card de Alimentação */}
      <div className="card home-panel" onClick={() => navigate('nutricao')} role="button" tabIndex={0}>
        <div className="row between" style={{ marginBottom: 6 }}>
          <span className="muted small" style={{ fontWeight: 600 }}>Alimentação</span>
          <span className="muted tiny">
            {totals.kcal <= calGoal ? `Faltam ${fmtNum(calLeft)} kcal` : `${fmtNum(totals.kcal - calGoal)} kcal acima`}
          </span>
        </div>
        <div style={{ marginBottom: 10 }}>
          <span className="kpi-big">{fmtNum(totals.kcal)}</span>
          <span className="muted small"> de {fmtNum(calGoal)} kcal</span>
        </div>
        <div className="progress thin" style={{ marginBottom: 14 }}>
          <div style={{ width: `${Math.min(100, (totals.kcal / Math.max(1, calGoal)) * 100)}%` }} />
        </div>
        <div className="macro-row">
          <MacroMini label="Proteína" val={totals.protein} goal={macroGoal.protein} />
          <MacroMini label="Carbo" val={totals.carbs} goal={macroGoal.carbs} />
          <MacroMini label="Gordura" val={totals.fat} goal={macroGoal.fat} />
        </div>
      </div>

      {/* KPIs lado a lado: Passos + Água */}
      <div className="grid2" style={{ marginBottom: 12 }}>
        <div className="card home-kpi" onClick={() => navigate('passos')} role="button" tabIndex={0}>
          <div className="row between" style={{ marginBottom: 10 }}>
            <div className="row" style={{ gap: 6 }}>
              <IFoot width="16" height="16" style={{ color: 'var(--primary)' }} />
              <span className="muted small" style={{ fontWeight: 600 }}>Passos</span>
            </div>
            {stepsSyncing
              ? <IRefresh width="14" height="14" style={{ color: 'var(--primary)', animation: 'spin 1s linear infinite' }} />
              : <IChevR width="15" height="15" className="muted" />}
          </div>
          <div className="kpi-num">{fmtNum(steps)}</div>
          <div className="muted tiny" style={{ marginBottom: 10 }}>
            {stepsSyncing ? 'Sincronizando…' : `de ${fmtNum(stepGoal)}`}
          </div>
          <div className="progress thin">
            <div style={{ width: `${Math.min(100, (steps / Math.max(1, stepGoal)) * 100)}%` }} />
          </div>
        </div>

        <div className="card home-kpi" onClick={() => navigate('agua')} role="button" tabIndex={0}>
          <div className="row between" style={{ marginBottom: 10 }}>
            <div className="row" style={{ gap: 6 }}>
              <IDrop width="16" height="16" style={{ color: 'var(--water)' }} />
              <span className="muted small" style={{ fontWeight: 600 }}>Água</span>
            </div>
            <button
              type="button"
              className="kpi-plus"
              onClick={(e) => quickAddWater(e, cup)}
              aria-label={`Adicionar ${cup} ml de água`}
              title={`+${cup} ml`}
            >
              <IPlus width="14" height="14" />
            </button>
          </div>
          <div className="kpi-num">{fmtNum(waterMl / 1000, 1)} L</div>
          <div className="muted tiny" style={{ marginBottom: 10 }}>de {fmtNum(waterGoal / 1000, 1)} L</div>
          <div className="progress thin water">
            <div style={{ width: `${Math.min(100, (waterMl / Math.max(1, waterGoal)) * 100)}%` }} />
          </div>
        </div>
      </div>

      {/* Volume da semana */}
      <div className="card home-panel" style={{ padding: '14px 16px' }} onClick={() => navigate('evolucao')} role="button" tabIndex={0}>
        <div className="row between">
          <div className="row" style={{ gap: 8 }}>
            <IChart width="17" height="17" style={{ color: 'var(--primary)' }} />
            <div>
              <div className="small" style={{ fontWeight: 700 }}>Volume da semana</div>
              <div className="muted tiny">
                {weekVolume.vol >= 1000 ? `${fmtNum(weekVolume.vol / 1000, 1)} t` : `${fmtNum(weekVolume.vol)} kg`} levantados
              </div>
            </div>
          </div>
          <span className="tag">{weekVolume.sessions} {weekVolume.sessions === 1 ? 'treino' : 'treinos'}</span>
        </div>
      </div>

      {showStreak && <StreakShareModal streak={streak} onClose={() => setShowStreak(false)} />}
      {waterSheet && (
        <Sheet title="Hidratação de hoje" onClose={() => setWaterSheet(false)}>
          <WaterCard dateKey={today} embedded />
        </Sheet>
      )}
      {stepsSheet && <StepsModal onClose={() => setStepsSheet(false)} />}
    </>
  );
}

const MacroMini = ({ label, val, goal }) => (
  <div>
    <div className="tiny" style={{ marginBottom: 4 }}>
      <b>{fmtNum(val)}</b> <span className="muted">/ {fmtNum(goal)} g</span>
    </div>
    <div className="progress thin" style={{ marginBottom: 4 }}>
      <div style={{ width: `${Math.min(100, (val / Math.max(1, goal)) * 100)}%` }} />
    </div>
    <div className="muted tiny">{label}</div>
  </div>
);

export function WaterCard({ dateKey, embedded = false }) {
  const { data, update } = useStore();
  const k = dateKey || todayKey();
  const ml = waterOn(data, k);
  const goal = data.settings.waterGoal;
  const cup = data.settings.cupSize;
  const add = (n) => update((d) => { d.water[k] = Math.max(0, (d.water[k] || 0) + n); });
  const content = (
    <>
      <div className="card-head">
        <div className="row" style={{ gap: 8 }}>
          <span className="icon-btn" style={{ background: 'var(--water-soft)', color: 'var(--water)' }}><IDrop /></span>
          <div>
            <div className="card-title">Água</div>
            <div className="muted tiny">Meta {fmtNum(goal)} ml</div>
          </div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <span className="big-num" style={{ color: 'var(--water)' }}>{fmtNum(ml)}</span>
          <span className="muted small"> ml</span>
        </div>
      </div>
      <Progress value={ml} max={goal} water />
      <div className="row" style={{ marginTop: 12, gap: 8 }}>
        <button className="btn water sm" onClick={() => add(-cup)} disabled={!ml}>−</button>
        <button className="btn water sm" style={{ flex: 1 }} onClick={() => add(cup)}>+{cup} ml</button>
        <button className="btn water sm" style={{ flex: 1 }} onClick={() => add(500)}>+500 ml</button>
      </div>
      {ml >= goal && <p className="small center" style={{ marginTop: 10, color: 'var(--water)' }}>Meta de água batida! 💧</p>}
    </>
  );
  return embedded ? <div>{content}</div> : <div className="card">{content}</div>;
}

function StepsModal({ onClose }) {
  const { data, update } = useStore();
  const k = todayKey();
  const steps = stepsOn(data, k);
  const goal = data.settings.stepGoal;
  const g = data.settings.google;
  const [val, setVal] = useState(steps ? String(steps) : '');
  const [busy, setBusy] = useState(false);
  const [sensor, setSensor] = useState({ available: false, granted: false });
  const sensorOn = !!data.settings.stepSensor?.enabled;

  useEffect(() => {
    if (!isNativeStepSensor()) return;
    let active = true;
    (async () => {
      const avail = await getStepSensorAvailability();
      const granted = avail.available ? await hasStepSensorPermission() : false;
      if (active) setSensor({ available: !!avail.available, granted });
    })();
    return () => { active = false; };
  }, [sensorOn]);

  const enableSensor = async () => {
    try {
      const granted = await requestStepSensorPermission();
      if (!granted) return toast('Permissão de atividade física negada');
      update((d) => { d.settings.stepSensor.enabled = true; });
      const res = await startStepSensor().catch(() => null);
      if (res?.steps) {
        update((d) => { d.steps[k] = Math.max(d.steps[k] || 0, res.steps); });
        setVal(String(Math.max(steps, res.steps)));
      }
      setSensor((s) => ({ ...s, granted: true }));
      window.dispatchEvent(new Event('gymcats:step-sensor-start'));
      toast('Sensor de passos ativado!');
    } catch (e) {
      toast(e?.message || 'Não foi possível ativar o sensor');
    }
  };

  const sync = async () => {
    setBusy(true);
    try {
      const n = await syncSteps(data.settings.google.clientId);
      update((d) => { d.steps[k] = n; d.settings.google.lastSync = Date.now(); d.settings.google.connected = true; });
      setVal(String(n));
      toast(`Passos sincronizados: ${fmtNum(n)}`);
    } catch (e) {
      toast(e.message || 'Falha ao sincronizar');
    }
    setBusy(false);
  };

  return (
    <Sheet title="Passos de hoje" onClose={onClose}>
      <p className="muted small" style={{ marginBottom: 12 }}>
        Atual: <b>{fmtNum(steps)}</b> / {fmtNum(goal)} passos
        {sensor.available && sensorOn && sensor.granted ? ' · Sensor ativo' : ''}
      </p>
      <div className="row" style={{ gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
        {sensor.available && (!sensor.granted || !sensorOn) && (
          <button className="btn sm" onClick={enableSensor}>Ativar sensor do celular</button>
        )}
        {isNativeHealth() || g.clientId ? (
          <button className="btn ghost sm" onClick={sync} disabled={busy}>
            <IRefresh width="14" height="14" /> {busy ? 'Sincronizando…' : isNativeHealth() ? 'Health Connect' : 'Google Health'}
          </button>
        ) : (
          <button className="btn ghost sm" onClick={() => { onClose(); navigate('config'); }}>Conectar Google</button>
        )}
      </div>
      <label className="field">
        <span>Editar passos manualmente</span>
        <input className="input" type="number" inputMode="numeric" value={val} onChange={(e) => setVal(e.target.value)} />
      </label>
      <button className="btn block" onClick={() => { update((d) => { d.steps[k] = Math.max(0, +val || 0); }); onClose(); }}>
        Salvar passos
      </button>
    </Sheet>
  );
}
