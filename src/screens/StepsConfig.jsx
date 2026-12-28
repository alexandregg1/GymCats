import { useEffect, useState } from 'react';
import { useStore, stepsOn } from '../lib/store.jsx';
import { todayKey } from '../lib/date.js';
import { calcStepsMetrics } from '../lib/stepsShareCard.js';
import { goBack, navigate } from '../lib/router.js';
import { syncSteps, isNativeHealth } from '../lib/googleHealth.js';
import {
  isNativeStepSensor,
  getStepSensorAvailability,
  hasStepSensorPermission,
  requestStepSensorPermission,
  startStepSensor,
  stopStepSensor,
} from '../lib/stepSensor.js';
import { IChevL, IRefresh } from '../components/Icons.jsx';
import { toast, fmtNum } from '../components/UI.jsx';

const GOAL_PRESETS = [6000, 8000, 10000];

function formatWalkDuration(min) {
  const m = Math.max(1, Math.round(min));
  const h = Math.floor(m / 60);
  const rem = m % 60;
  if (h > 0 && rem > 0) return `${h}h ${rem}min`;
  if (h > 0) return `${h}h`;
  return `${rem}min`;
}

export default function StepsConfig() {
  const { data, update } = useStore();
  const today = todayKey();
  const currentSteps = stepsOn(data, today);

  const [goal, setGoal] = useState(() => data.settings.stepGoal || 10000);
  const [monitoring, setMonitoring] = useState(() => data.settings.stepSensor?.enabled !== false);
  const [manualSteps, setManualSteps] = useState(() => (currentSteps ? String(currentSteps) : ''));
  const [busySync, setBusySync] = useState(false);
  const [sensorAvail, setSensorAvail] = useState(false);

  useEffect(() => {
    if (!isNativeStepSensor()) return;
    let active = true;
    getStepSensorAvailability()
      .then((res) => { if (active) setSensorAvail(!!res?.available); })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  const est = calcStepsMetrics(goal, data.settings.weightKg || 70);

  const adjustGoal = (delta) => {
    setGoal((prev) => Math.max(1000, Math.min(50000, prev + delta)));
  };

  const toggleMonitoring = async () => {
    if (monitoring) {
      setMonitoring(false);
      if (isNativeStepSensor()) stopStepSensor().catch(() => {});
      toast('Monitoramento será desativado ao salvar');
    } else {
      if (isNativeStepSensor() && sensorAvail) {
        try {
          const granted = (await hasStepSensorPermission()) || (await requestStepSensorPermission());
          if (!granted) return toast('Permissão de atividade física negada');
        } catch { /* segue ativando preferência */ }
      }
      setMonitoring(true);
    }
  };

  const handleSyncHealth = async () => {
    setBusySync(true);
    try {
      const n = await syncSteps(data.settings.google.clientId);
      update((d) => {
        d.steps[today] = n;
        d.settings.google.lastSync = Date.now();
        d.settings.google.connected = true;
      });
      setManualSteps(String(n));
      toast(`Passos sincronizados: ${fmtNum(n)}`);
    } catch (e) {
      toast(e?.message || 'Falha ao sincronizar');
    }
    setBusySync(false);
  };

  const handleSave = async () => {
    const parsedSteps = manualSteps.trim() === '' ? null : Math.max(0, Math.round(+manualSteps || 0));
    update((d) => {
      d.settings.stepGoal = goal;
      d.settings.stepSensor = { ...(d.settings.stepSensor || {}), enabled: monitoring };
      if (parsedSteps != null) d.steps[today] = parsedSteps;
    });

    if (monitoring && isNativeStepSensor() && sensorAvail) {
      startStepSensor().catch(() => {});
      window.dispatchEvent(new Event('gymcats:step-sensor-start'));
    } else if (!monitoring && isNativeStepSensor()) {
      stopStepSensor().catch(() => {});
    }

    toast('Configurações de passos salvas!');
    goBack('passos');
  };

  const g = data.settings.google;

  return (
    <div className="sconf-screen">
      {/* Cabeçalho */}
      <header className="prep-header">
        <button
          type="button"
          className="prep-back-btn"
          onClick={() => goBack('passos')}
          aria-label="Voltar"
        >
          <IChevL width="20" height="20" />
        </button>
        <h1 className="prep-title">Configurar passos</h1>
        <span style={{ width: 42 }} />
      </header>

      {/* Pergunta principal */}
      <div className="sconf-hero">
        <h2>Quantos passos por dia?</h2>
        <p>Escolha uma meta que caiba na sua rotina. Dá para mudar a qualquer momento.</p>
      </div>

      {/* Stepper grande central */}
      <div className="sconf-stepper">
        <button
          type="button"
          className="sconf-step-btn"
          onClick={() => adjustGoal(-500)}
          aria-label="Diminuir meta em 500 passos"
        >
          −
        </button>

        <div className="sconf-goal-readout">
          <b>{fmtNum(goal)}</b>
          <span>passos</span>
        </div>

        <button
          type="button"
          className="sconf-step-btn"
          onClick={() => adjustGoal(500)}
          aria-label="Aumentar meta em 500 passos"
        >
          +
        </button>
      </div>

      <p className="sconf-estimate">
        Cerca de {fmtNum(est.distKm, 1)} km e {formatWalkDuration(est.activeMin)} de caminhada.
      </p>

      {/* Presets rápidos 6.000 / 8.000 / 10.000 */}
      <div className="sconf-presets">
        {GOAL_PRESETS.map((val) => (
          <button
            key={val}
            type="button"
            className={`sconf-preset-pill ${goal === val ? 'active' : ''}`}
            onClick={() => setGoal(val)}
          >
            {fmtNum(val)}
          </button>
        ))}
      </div>

      {/* Ajuste rápido de passos de hoje / Health Connect */}
      <section className="sconf-manual-box">
        <div className="row between" style={{ marginBottom: 8 }}>
          <span className="sconf-label">Passos de hoje (opcional)</span>
          {isNativeHealth() || g?.clientId ? (
            <button type="button" className="link tiny" onClick={handleSyncHealth} disabled={busySync}>
              <IRefresh width="12" height="12" style={{ verticalAlign: '-2px', marginRight: 4 }} />
              {busySync ? 'Sincronizando…' : 'Sincronizar'}
            </button>
          ) : (
            <button type="button" className="link tiny" onClick={() => navigate('config')}>
              Conectar Health Connect
            </button>
          )}
        </div>
        <input
          className="sconf-input"
          type="number"
          inputMode="numeric"
          placeholder={`Atual: ${fmtNum(currentSteps)} passos`}
          value={manualSteps}
          onChange={(e) => setManualSteps(e.target.value)}
        />
      </section>

      {/* Card Desativar / Ativar monitoramento (igual à referência) */}
      <button
        type="button"
        className={`sconf-monitor-card ${monitoring ? 'is-active' : 'is-off'}`}
        onClick={toggleMonitoring}
      >
        <span className="sconf-monitor-square" aria-hidden="true" />
        <div className="sconf-monitor-copy">
          <b>{monitoring ? 'Desativar monitoramento' : 'Ativar monitoramento'}</b>
          <span>
            {monitoring
              ? 'Seu histórico continua salvo.'
              : 'Volte a contar seus passos automaticamente pelo celular.'}
          </span>
        </div>
      </button>

      {/* Botão fixo inferior */}
      <div className="prep-footer">
        <button type="button" className="prep-start-btn" onClick={handleSave}>
          <span>Salvar configurações</span>
        </button>
      </div>
    </div>
  );
}
