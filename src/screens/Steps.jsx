import { useEffect, useMemo, useState } from 'react';
import {
  useStore,
  stepsOn,
  latestWeightKg,
  avatarUrl,
  isCustomAvatar,
} from '../lib/store.jsx';
import {
  todayKey,
  weekOf,
  toKey,
  WEEKDAYS_SHORT,
  MONTHS_SHORT,
  fmtShort,
} from '../lib/date.js';
import { calcStepsMetrics } from '../lib/stepsShareCard.js';
import { goBack, navigate } from '../lib/router.js';
import { syncSteps, syncStepsWeekSilent, isNativeHealth } from '../lib/googleHealth.js';
import {
  isNativeStepSensor,
  getStepSensorAvailability,
  hasStepSensorPermission,
  requestStepSensorPermission,
  startStepSensor,
} from '../lib/stepSensor.js';
import {
  IChevL,
  IBell,
  IInstagram,
  ISettings,
  IMapPin,
  IFlameStroke,
  ITimer,
  IRefresh,
  ICheck,
} from '../components/Icons.jsx';
import { Sheet, toast, fmtNum } from '../components/UI.jsx';

/**
 * Arco radial segmentado (44 traços) idêntico à referência visual.
 * Reutilizado tanto na tela de Passos quanto no preview do Instagram.
 */
export function StepsRadialGauge({
  steps = 0,
  stepGoal = 8000,
  accent = 'var(--primary)',
  trackColor = 'var(--steps-track)',
  size = 276,
  compact = false,
  showGoal = true,
}) {
  const tickCount = 44;
  const startDeg = 138;
  const sweepDeg = 264;
  const ratio = Math.max(0, Math.min(1, steps / Math.max(1, stepGoal)));
  const filledCount = Math.round(ratio * tickCount);
  const remaining = Math.max(0, stepGoal - steps);

  const cx = 140;
  const cy = 140;
  const rOuter = 124;
  const rInner = 104;

  const ticks = useMemo(
    () =>
      Array.from({ length: tickCount }, (_, i) => {
        const deg = startDeg + (i / (tickCount - 1)) * sweepDeg;
        const rad = (deg * Math.PI) / 180;
        return {
          x1: cx + Math.cos(rad) * rInner,
          y1: cy + Math.sin(rad) * rInner,
          x2: cx + Math.cos(rad) * rOuter,
          y2: cy + Math.sin(rad) * rOuter,
        };
      }),
    []
  );

  return (
    <div className={`steps-gauge ${compact ? 'is-compact' : ''}`} style={{ width: size, height: size * 0.86 }}>
      <svg viewBox="0 0 280 242" className="steps-gauge-svg" aria-hidden="true">
        {ticks.map((t, i) => {
          const on = i < filledCount;
          return (
            <line
              key={i}
              x1={t.x1}
              y1={t.y1}
              x2={t.x2}
              y2={t.y2}
              stroke={on ? accent : trackColor}
              strokeWidth={on ? 5.2 : 4.6}
              strokeLinecap="round"
              style={on ? { filter: `drop-shadow(0 0 5px ${accent})` } : undefined}
            />
          );
        })}
      </svg>

      <div className="steps-gauge-center">
        <div className="steps-gauge-num">{fmtNum(steps)}</div>
        {showGoal && (
          <>
            <div className="steps-gauge-sub">de {fmtNum(stepGoal)} passos</div>
            <span className={`steps-gauge-pill ${remaining === 0 ? 'hit' : ''}`}>
              {remaining > 0 ? `Faltam ${fmtNum(remaining)}` : 'Meta batida! 🎉'}
            </span>
          </>
        )}
      </div>
    </div>
  );
}

export default function Steps() {
  const { data, update, user } = useStore();
  const today = todayKey();
  const steps = stepsOn(data, today);
  const stepGoal = data.settings.stepGoal || 8000;
  const weightKg = latestWeightKg(data);
  const { distKm, kcal, activeMin } = calcStepsMetrics(steps, weightKg);

  const [periodTab, setPeriodTab] = useState('week'); // 'week' | 'months'
  const [selectedDayKey, setSelectedDayKey] = useState(today);
  const [selectedMonthIdx, setSelectedMonthIdx] = useState(5); // último mês (atual)
  const [configOpen, setConfigOpen] = useState(false);
  const [syncing, setSyncing] = useState(() => !!window.__gymcatsHealthSyncing);

  // Estado do sensor nativo
  const [sensor, setSensor] = useState({ available: false, granted: false });
  const sensorOn = !!data.settings.stepSensor?.enabled;
  const healthConnected = !!data.settings.google?.connected;

  // Escuta estado global de sincronização e dispara atualização imediata ao abrir a tela
  useEffect(() => {
    const onSyncState = (ev) => setSyncing(!!ev.detail?.syncing);
    window.addEventListener('gymcats:health-sync-state', onSyncState);
    if (isNativeHealth()) {
      window.dispatchEvent(new Event('gymcats:health-sync'));
    }
    return () => window.removeEventListener('gymcats:health-sync-state', onSyncState);
  }, []);

  const handleManualSync = async () => {
    if (syncing) return;
    setSyncing(true);
    try {
      const total = await syncSteps(data.settings.google?.clientId);
      const byDay = isNativeHealth() ? await syncStepsWeekSilent(7) : null;
      update((d) => {
        d.steps = d.steps || {};
        if (byDay) {
          for (const [k, val] of Object.entries(byDay)) {
            if (typeof val === 'number' && val >= 0) {
              d.steps[k] = k === today ? (val > 0 ? val : (d.steps[k] || 0)) : Math.max(d.steps[k] || 0, val);
            }
          }
        }
        if (typeof total === 'number') {
          d.steps[today] = total;
        }
        d.settings.google.connected = true;
        d.settings.google.lastSync = Date.now();
      });
      toast(`Sincronizado: ${fmtNum(total)} passos hoje`);
    } catch (e) {
      toast(e?.message || 'Não foi possível sincronizar com o Health Connect');
    }
    setSyncing(false);
  };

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

  const countingAuto = (sensor.available && sensorOn && sensor.granted) || healthConnected;

  // Dados da semana atual (Segunda → Domingo)
  const weekData = useMemo(() => {
    const days = weekOf(new Date());
    return days.map((d) => {
      const key = toKey(d);
      const val = data.steps?.[key] || 0;
      return {
        key,
        date: d,
        label: WEEKDAYS_SHORT[d.getDay()],
        steps: val,
        hit: val >= stepGoal,
        isToday: key === today,
      };
    });
  }, [data.steps, stepGoal, today]);

  const weekGoalsHit = weekData.filter((d) => d.hit).length;
  const weekTotal = weekData.reduce((s, d) => s + d.steps, 0);
  const weekActiveDays = Math.max(1, weekData.filter((d) => d.key <= today).length);
  const weekAvg = Math.round(weekTotal / weekActiveDays);
  const weekMax = Math.max(stepGoal * 1.15, ...weekData.map((d) => d.steps), 1000);
  const goalLinePct = Math.min(92, (stepGoal / weekMax) * 100);
  const activeWeekDay = weekData.find((d) => d.key === selectedDayKey) || weekData.find((d) => d.isToday) || weekData[0];

  // Dados dos últimos 6 meses (metas batidas por mês)
  const monthsData = useMemo(() => {
    const now = new Date();
    const list = [];
    for (let offset = 5; offset >= 0; offset--) {
      const ref = new Date(now.getFullYear(), now.getMonth() - offset, 1);
      const y = ref.getFullYear();
      const m = ref.getMonth();
      const prefix = `${y}-${String(m + 1).padStart(2, '0')}-`;
      let goalsHit = 0;
      let totalSteps = 0;
      let daysLogged = 0;
      for (const [k, v] of Object.entries(data.steps || {})) {
        if (!k.startsWith(prefix)) continue;
        const n = +v || 0;
        if (n > 0) {
          totalSteps += n;
          daysLogged++;
          if (n >= stepGoal) goalsHit++;
        }
      }
      const daysInMonth = new Date(y, m + 1, 0).getDate();
      list.push({
        id: `${y}-${m + 1}`,
        label: MONTHS_SHORT[m].charAt(0).toUpperCase() + MONTHS_SHORT[m].slice(1),
        year: y,
        goalsHit,
        totalSteps,
        daysLogged,
        daysInMonth,
        avg: daysLogged ? Math.round(totalSteps / daysLogged) : 0,
        isCurrent: offset === 0,
      });
    }
    return list;
  }, [data.steps, stepGoal]);

  const monthsMaxHit = Math.max(5, ...monthsData.map((m) => m.goalsHit));
  const monthsTotalHit = monthsData.reduce((s, m) => s + m.goalsHit, 0);
  const bestMonth = monthsData.reduce((best, cur) => (cur.goalsHit > (best?.goalsHit ?? -1) ? cur : best), monthsData[0]);
  const activeMonth = monthsData[selectedMonthIdx] || monthsData[monthsData.length - 1];

  return (
    <div className="steps-screen">
      {/* Topo estilo referência */}
      <header className="steps-topbar">
        <div className="row" style={{ gap: 10 }}>
          <button
            type="button"
            className="steps-circle-btn"
            onClick={() => goBack('home')}
            aria-label="Voltar"
          >
            <IChevL width="20" height="20" />
          </button>
          <h1 className="steps-title">Passos</h1>
        </div>

        <div className="row" style={{ gap: 10 }}>
          <button
            type="button"
            className="steps-circle-btn"
            onClick={() => navigate('config')}
            aria-label="Notificações e configurações"
            title="Lembretes"
          >
            <IBell width="18" height="18" />
          </button>
          <button
            type="button"
            className="avatar-btn"
            onClick={() => navigate('config')}
            aria-label="Perfil"
          >
            <img
              className={`avatar ${isCustomAvatar(user.avatar) ? '' : 'pixel'}`}
              src={avatarUrl(user.avatar)}
              alt=""
            />
          </button>
        </div>
      </header>

      {/* Subheader Hoje + Instagram + Engrenagem */}
      <div className="steps-subhead">
        <div>
          <div className="steps-today-lbl">Hoje</div>
          <div className="steps-status-row">
            <span className={`steps-status-dot ${countingAuto ? 'on' : ''}`} />
            <span>
              {syncing
                ? 'Sincronizando passos…'
                : healthConnected
                  ? 'Sincronizado via Health Connect'
                  : countingAuto
                    ? 'Contando pelo celular'
                    : 'Toque na engrenagem para ajustar'}
            </span>
          </div>
        </div>

        <div className="row" style={{ gap: 8 }}>
          {isNativeHealth() && (
            <button
              type="button"
              className="steps-circle-btn"
              onClick={handleManualSync}
              disabled={syncing}
              aria-label="Sincronizar passos com Health Connect"
              title="Sincronizar agora"
            >
              <IRefresh width="18" height="18" style={syncing ? { animation: 'spin 1s linear infinite' } : undefined} />
            </button>
          )}
          <button
            type="button"
            className="steps-circle-btn"
            onClick={() => navigate('passos-share')}
            aria-label="Compartilhar passos no Instagram"
            title="Compartilhar no Instagram"
          >
            <IInstagram width="19" height="19" />
          </button>
          <button
            type="button"
            className="steps-circle-btn"
            onClick={() => navigate('passos-config')}
            aria-label="Configurar passos e meta"
            title="Configurar passos"
          >
            <ISettings width="19" height="19" />
          </button>
        </div>
      </div>

      {/* Arco radial segmentado */}
      <div className="steps-gauge-wrap">
        <StepsRadialGauge steps={steps} stepGoal={stepGoal} />
      </div>

      {/* 3 cards de métricas: Distância, Calorias, Tempo ativo */}
      <div className="steps-kpi-grid">
        <div className="steps-kpi-card">
          <IMapPin width="18" height="18" className="steps-kpi-ico" />
          <div className="steps-kpi-val">
            {fmtNum(distKm, 1)} <small>km</small>
          </div>
          <div className="steps-kpi-lbl">Distância</div>
        </div>

        <div className="steps-kpi-card">
          <IFlameStroke width="18" height="18" className="steps-kpi-ico" />
          <div className="steps-kpi-val">
            {fmtNum(kcal)} <small>kcal</small>
          </div>
          <div className="steps-kpi-lbl">Calorias</div>
        </div>

        <div className="steps-kpi-card">
          <ITimer width="18" height="18" className="steps-kpi-ico" />
          <div className="steps-kpi-val">
            {activeMin} <small>min</small>
          </div>
          <div className="steps-kpi-lbl">Tempo ativo</div>
        </div>
      </div>

      {/* Seção "Sua semana" (com alternador Semana / Meses e metas batidas) */}
      <section className="steps-history">
        <div className="steps-history-head">
          <h2>{periodTab === 'week' ? 'Sua semana' : 'Seus meses'}</h2>
          <span className="steps-history-badge">
            {periodTab === 'week'
              ? `${weekGoalsHit}/7 metas batidas`
              : `${monthsTotalHit} ${monthsTotalHit === 1 ? 'meta' : 'metas'} em 6m`}
          </span>
        </div>

        <div className="steps-pill-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={periodTab === 'week'}
            className={periodTab === 'week' ? 'active' : ''}
            onClick={() => setPeriodTab('week')}
          >
            Semana
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={periodTab === 'months'}
            className={periodTab === 'months' ? 'active' : ''}
            onClick={() => setPeriodTab('months')}
          >
            Meses
          </button>
        </div>

        {periodTab === 'week' ? (
          <div className="card steps-chart-card">
            {/* Resumo do dia tocado */}
            <div className="steps-chart-selected">
              <div>
                <b>
                  {activeWeekDay.label}, {fmtShort(activeWeekDay.key)}
                </b>
                <span className="muted tiny">
                  {' '}· {Math.round((activeWeekDay.steps / Math.max(1, stepGoal)) * 100)}% da meta
                </span>
              </div>
              <div className="row" style={{ gap: 6 }}>
                <b style={{ color: activeWeekDay.hit ? 'var(--primary)' : 'var(--text)' }}>
                  {fmtNum(activeWeekDay.steps)} passos
                </b>
                {activeWeekDay.hit && (
                  <span className="steps-hit-dot" title="Meta batida">
                    <ICheck width="10" height="10" />
                  </span>
                )}
              </div>
            </div>

            {/* Gráfico de barras Seg → Dom com linha de meta */}
            <div className="steps-bars-plot">
              <div className="steps-goal-line" style={{ bottom: `${goalLinePct}%` }}>
                <span>Meta {fmtNum(stepGoal)}</span>
              </div>

              <div className="steps-bars-grid cols-7">
                {weekData.map((d) => {
                  const pct = d.steps > 0 ? Math.max(6, Math.min(100, (d.steps / weekMax) * 100)) : 3;
                  const isSel = d.key === activeWeekDay.key;
                  return (
                    <button
                      key={d.key}
                      type="button"
                      className={`steps-bar-col ${isSel ? 'selected' : ''} ${d.hit ? 'hit' : ''} ${d.isToday ? 'today' : ''}`}
                      onClick={() => setSelectedDayKey(d.key)}
                    >
                      <div className="steps-bar-track">
                        <div className="steps-bar-fill" style={{ height: `${pct}%` }}>
                          {d.hit && (
                            <span className="steps-bar-check" aria-hidden="true">
                              <ICheck width="9" height="9" />
                            </span>
                          )}
                        </div>
                      </div>
                      <span className="steps-bar-lbl">{d.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Rodapé de métricas da semana */}
            <div className="steps-chart-foot">
              <div>
                <span className="muted tiny">Metas batidas</span>
                <b>{weekGoalsHit} de 7 dias</b>
              </div>
              <div>
                <span className="muted tiny">Total semana</span>
                <b>{fmtNum(weekTotal)}</b>
              </div>
              <div>
                <span className="muted tiny">Média/dia</span>
                <b>{fmtNum(weekAvg)}</b>
              </div>
            </div>
          </div>
        ) : (
          <div className="card steps-chart-card">
            {/* Resumo do mês tocado */}
            <div className="steps-chart-selected">
              <div>
                <b>
                  {activeMonth.label}/{activeMonth.year}
                </b>
                <span className="muted tiny">
                  {' '}· {fmtNum(activeMonth.totalSteps)} passos no mês
                </span>
              </div>
              <b style={{ color: activeMonth.goalsHit > 0 ? 'var(--primary)' : 'var(--text)' }}>
                {activeMonth.goalsHit} {activeMonth.goalsHit === 1 ? 'meta batida' : 'metas batidas'}
              </b>
            </div>

            {/* Gráfico de barras dos últimos 6 meses (metas batidas por mês) */}
            <div className="steps-bars-plot">
              <div className="steps-bars-grid cols-6">
                {monthsData.map((m, idx) => {
                  const pct = m.goalsHit > 0 ? Math.max(10, (m.goalsHit / monthsMaxHit) * 100) : 3;
                  const isSel = idx === selectedMonthIdx;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      className={`steps-bar-col ${isSel ? 'selected' : ''} ${m.goalsHit > 0 ? 'hit' : ''} ${m.isCurrent ? 'today' : ''}`}
                      onClick={() => setSelectedMonthIdx(idx)}
                    >
                      <span className="steps-bar-topval">{m.goalsHit > 0 ? m.goalsHit : ''}</span>
                      <div className="steps-bar-track">
                        <div className="steps-bar-fill" style={{ height: `${pct}%` }} />
                      </div>
                      <span className="steps-bar-lbl">{m.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Rodapé de métricas dos 6 meses */}
            <div className="steps-chart-foot">
              <div>
                <span className="muted tiny">Metas (6 meses)</span>
                <b>{monthsTotalHit} dias</b>
              </div>
              <div>
                <span className="muted tiny">Melhor mês</span>
                <b>
                  {bestMonth?.goalsHit > 0 ? `${bestMonth.label} (${bestMonth.goalsHit})` : '—'}
                </b>
              </div>
              <div>
                <span className="muted tiny">Média/dia ({activeMonth.label})</span>
                <b>{fmtNum(activeMonth.avg)}</b>
              </div>
            </div>
          </div>
        )}
      </section>

      {configOpen && (
        <StepsConfigSheet
          sensor={sensor}
          setSensor={setSensor}
          onClose={() => setConfigOpen(false)}
        />
      )}
    </div>
  );
}

function StepsConfigSheet({ sensor, setSensor, onClose }) {
  const { data, update } = useStore();
  const k = todayKey();
  const steps = stepsOn(data, k);
  const goal = data.settings.stepGoal || 8000;
  const g = data.settings.google;
  const sensorOn = !!data.settings.stepSensor?.enabled;

  const [stepsInput, setStepsInput] = useState(steps ? String(steps) : '');
  const [goalInput, setGoalInput] = useState(String(goal));
  const [busy, setBusy] = useState(false);

  const enableSensor = async () => {
    try {
      const granted = await requestStepSensorPermission();
      if (!granted) return toast('Permissão de atividade física negada');
      update((d) => { d.settings.stepSensor.enabled = true; });
      const res = await startStepSensor().catch(() => null);
      if (res?.steps) {
        update((d) => { d.steps[k] = Math.max(d.steps[k] || 0, res.steps); });
        setStepsInput(String(Math.max(steps, res.steps)));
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
      update((d) => {
        d.steps[k] = n;
        d.settings.google.lastSync = Date.now();
        d.settings.google.connected = true;
      });
      setStepsInput(String(n));
      toast(`Passos sincronizados: ${fmtNum(n)}`);
    } catch (e) {
      toast(e.message || 'Falha ao sincronizar');
    }
    setBusy(false);
  };

  const save = () => {
    const nextSteps = Math.max(0, Math.round(+stepsInput || 0));
    const nextGoal = Math.max(1000, Math.min(100000, Math.round(+goalInput || goal)));
    update((d) => {
      d.steps[k] = nextSteps;
      d.settings.stepGoal = nextGoal;
    });
    toast('Passos atualizados!');
    onClose();
  };

  return (
    <Sheet title="Configurar passos" onClose={onClose}>
      <div className="row" style={{ gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
        {sensor.available && (!sensor.granted || !sensorOn) && (
          <button type="button" className="btn sm" onClick={enableSensor}>
            Ativar sensor do celular
          </button>
        )}
        {isNativeHealth() || g.clientId ? (
          <button type="button" className="btn ghost sm" onClick={sync} disabled={busy}>
            <IRefresh width="14" height="14" /> {busy ? 'Sincronizando…' : isNativeHealth() ? 'Health Connect' : 'Google Health'}
          </button>
        ) : (
          <button type="button" className="btn ghost sm" onClick={() => { onClose(); navigate('config'); }}>
            Conectar Health Connect
          </button>
        )}
      </div>

      <label className="field">
        <span>Passos de hoje</span>
        <input
          className="input"
          type="number"
          inputMode="numeric"
          value={stepsInput}
          placeholder="Ex.: 4157"
          onChange={(e) => setStepsInput(e.target.value)}
        />
      </label>

      <label className="field">
        <span>Meta diária de passos</span>
        <input
          className="input"
          type="number"
          inputMode="numeric"
          step="500"
          value={goalInput}
          placeholder="Ex.: 10000"
          onChange={(e) => setGoalInput(e.target.value)}
        />
      </label>

      <button type="button" className="btn block" onClick={save}>
        Salvar alterações
      </button>
    </Sheet>
  );
}
