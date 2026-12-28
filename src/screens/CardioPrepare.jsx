import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore, latestWeightKg } from '../lib/store.jsx';
import {
  PREPARE_ACTIVITIES,
  prepareActivityById,
  resolvePreparePreset,
} from '../lib/cardio.js';
import { goBack, navigate } from '../lib/router.js';
import { uid } from '../lib/date.js';
import {
  RUN_BLOCK_TYPES,
  RUN_BLOCK_MEASURES,
  DEFAULT_RUN_BLOCKS,
  runBlockTypeMeta,
  expandRunBlocks,
  saveCardioLaunchConfig,
} from '../lib/cardioRuntime.js';
import {
  IChevL, ICheck, IPlay, IPlus, ITrash,
  IRun, IWalk, IBike, IStairs, IRope, IElliptical, IFlameStroke,
} from '../components/Icons.jsx';
import { Sheet, toast } from '../components/UI.jsx';
import CardioMap from '../components/CardioMap.jsx';

const ACTIVITY_ICONS = {
  run: IRun,
  walk: IWalk,
  bike: IBike,
  stairs: IStairs,
  rope: IRope,
  elliptical: IElliptical,
  hiit: IFlameStroke,
};

const GOAL_META = {
  free: { label: 'Livre', unit: '', defaultVal: 0, step: 1, min: 0, max: 0, presets: [] },
  time: { label: 'Tempo', unit: 'min', defaultVal: 30, step: 5, min: 5, max: 240, presets: [15, 20, 30, 45, 60] },
  distance: { label: 'Distância', unit: 'km', defaultVal: 5, step: 0.5, min: 0.5, max: 50, presets: [2, 3, 5, 10] },
  steps: { label: 'Degraus', unit: 'degraus', defaultVal: 500, step: 50, min: 50, max: 10000, presets: [300, 500, 800, 1200] },
  calories: { label: 'Calorias', unit: 'kcal', defaultVal: 300, step: 50, min: 50, max: 2500, presets: [150, 250, 350, 500] },
};

function ActivityIcon({ name, size = 18 }) {
  const Comp = ACTIVITY_ICONS[name] || IRun;
  return <Comp width={size} height={size} />;
}

export default function CardioPrepare({ initialType }) {
  const { data, update } = useStore();
  const preset = useMemo(() => resolvePreparePreset(initialType), [initialType]);

  const [activityId, setActivityId] = useState(preset.activityId);
  const activity = useMemo(() => prepareActivityById(activityId), [activityId]);

  const [env, setEnv] = useState(() =>
    activity.supportsOutdoor ? preset.env : 'indoor'
  );
  const [goalType, setGoalType] = useState('free');
  const [goalValue, setGoalValue] = useState(30);
  const [speed, setSpeed] = useState(activity.speedDefault);
  const [incline, setIncline] = useState(activity.inclineDefault);

  // Blocos de corrida opcionais (somente Corrida)
  const [blocksEnabled, setBlocksEnabled] = useState(false);
  const [runBlocks, setRunBlocks] = useState(() => DEFAULT_RUN_BLOCKS());

  // Configurações globais opcionais de cardio
  const [customName, setCustomName] = useState('');
  const lockscreenMode = !!data.settings?.cardioPrefs?.lockscreenMode;
  const keepScreenOn = !!data.settings?.cardioPrefs?.keepScreenOn;

  const setCardioPref = (key, val) => {
    update((d) => {
      d.settings.cardioPrefs = { ...(d.settings.cardioPrefs || {}), [key]: val };
    });
  };

  const updateRunBlock = (id, patch) => {
    setRunBlocks((prev) => prev.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  };
  const removeRunBlock = (id) => {
    setRunBlocks((prev) => (prev.length > 1 ? prev.filter((b) => b.id !== id) : prev));
  };
  const addRunBlock = (type = 'sprint') => {
    setRunBlocks((prev) => [
      ...prev,
      {
        id: uid(),
        type,
        measure: 'time',
        value: type === 'sprint' ? 2 : type === 'recovery' ? 1 : 5,
        targetPace: type === 'sprint' ? '4:30' : '6:00',
        reps: 1,
      },
    ]);
  };

  const expandedStages = useMemo(
    () => (blocksEnabled && activity.id === 'run' ? expandRunBlocks(runBlocks) : []),
    [blocksEnabled, activity.id, runBlocks]
  );
  const estBlockMin = useMemo(
    () => expandedStages.reduce((sum, s) => sum + (s.measure === 'time' ? (+s.value || 0) : 0), 0),
    [expandedStages]
  );

  // Peso do usuário + modal de atualização rápida
  const currentWeight = latestWeightKg(data);
  const [weightSheet, setWeightSheet] = useState(false);
  const [weightInput, setWeightInput] = useState(String(currentWeight));

  // Preview de localização GPS quando "Ar livre" está selecionado
  const [gpsPos, setGpsPos] = useState(null);
  const [gpsStatus, setGpsStatus] = useState('idle'); // 'idle' | 'searching' | 'ready' | 'denied' | 'unavailable'
  const pillsRef = useRef(null);

  // Quando troca a modalidade, ajusta defaults coerentes
  const selectActivity = (nextId) => {
    const next = prepareActivityById(nextId);
    setActivityId(next.id);
    if (!next.supportsOutdoor) {
      setEnv('indoor');
    } else if (env !== 'outdoor' && env !== 'indoor') {
      setEnv(next.defaultEnv);
    }
    if (!next.goals.includes(goalType)) {
      setGoalType('free');
    }
    setSpeed(next.speedDefault);
    setIncline(next.inclineDefault);
  };

  const selectGoal = (g) => {
    setGoalType(g);
    if (g !== 'free') {
      setGoalValue(GOAL_META[g].defaultVal);
    }
  };

  // Busca a localização para preview do mapa quando Ar livre estiver ativo
  useEffect(() => {
    if (env !== 'outdoor' || !activity.supportsOutdoor) return;
    if (!('geolocation' in navigator)) {
      setGpsStatus('unavailable');
      return;
    }
    let cancelled = false;
    setGpsStatus('searching');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (cancelled) return;
        setGpsPos({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy || 0),
        });
        setGpsStatus('ready');
      },
      (err) => {
        if (cancelled) return;
        setGpsStatus(err.code === 1 ? 'denied' : 'unavailable');
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
    );
    return () => { cancelled = true; };
  }, [env, activity.supportsOutdoor]);

  const adjustSpeed = (delta) => {
    setSpeed((prev) => {
      const next = Math.round((prev + delta) * 10) / 10;
      return Math.max(activity.speedMin, Math.min(activity.speedMax, next));
    });
  };

  const adjustIncline = (delta) => {
    setIncline((prev) => Math.max(0, Math.min(activity.inclineMax, prev + delta)));
  };

  const adjustGoal = (delta) => {
    const cfg = GOAL_META[goalType];
    if (!cfg || goalType === 'free') return;
    setGoalValue((prev) => {
      const next = Math.round((prev + delta) * 10) / 10;
      return Math.max(cfg.min, Math.min(cfg.max, next));
    });
  };

  const saveWeight = () => {
    const parsed = parseFloat(String(weightInput).replace(',', '.'));
    if (!Number.isFinite(parsed) || parsed < 25 || parsed > 300) {
      return toast('Informe um peso válido entre 25 e 300 kg');
    }
    const rounded = Math.round(parsed * 10) / 10;
    update((d) => {
      d.settings.weightKg = rounded;
    });
    setWeightSheet(false);
    toast(`Peso atualizado para ${rounded} kg`);
  };

  const handleStart = () => {
    const isOutdoor = activity.supportsOutdoor && env === 'outdoor';
    saveCardioLaunchConfig({
      customName: customName.trim(),
      runBlocks: expandedStages,
      lockscreenMode,
      keepScreenOn,
    });
    const params = {
      activity: activity.id,
      goal: goalType,
      goalVal: goalType === 'free' ? '0' : String(goalValue),
      weight: String(currentWeight),
    };
    if (isOutdoor) {
      navigate('cardio-gps', params);
    } else {
      navigate('cardio-indoor', {
        ...params,
        speed: String(speed),
        incline: String(incline),
      });
    }
  };

  const isOutdoor = activity.supportsOutdoor && env === 'outdoor';
  const goalCfg = GOAL_META[goalType] || GOAL_META.free;

  const mapStatus =
    gpsStatus === 'ready'
      ? `GPS pronto${gpsPos?.accuracy ? ` · ±${gpsPos.accuracy}m` : ''}`
      : gpsStatus === 'searching'
        ? 'Buscando localização...'
        : gpsStatus === 'denied'
          ? 'Permita localização para usar o GPS'
          : 'GPS disponível ao iniciar';

  const mapTone =
    gpsStatus === 'ready' ? 'ok' : gpsStatus === 'denied' ? 'warn' : 'neutral';

  return (
    <div className="prep-screen">
      {/* Cabeçalho */}
      <header className="prep-header">
        <button
          type="button"
          className="prep-back-btn"
          onClick={() => goBack('cardio')}
          aria-label="Voltar"
        >
          <IChevL width="20" height="20" />
        </button>
        <h1 className="prep-title">Preparar cardio</h1>
        <span style={{ width: 42 }} />
      </header>

      {/* Carrossel horizontal de modalidades */}
      <div className="prep-pills" ref={pillsRef} role="tablist" aria-label="Modalidade de cardio">
        {PREPARE_ACTIVITIES.map((item) => {
          const active = item.id === activity.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={`prep-pill ${active ? 'active' : ''}`}
              onClick={() => selectActivity(item.id)}
            >
              <ActivityIcon name={item.icon} size={17} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Seção: Onde? */}
      <section className="prep-section">
        <h2 className="prep-section-title">Onde?</h2>
        <div className="prep-env-list">
          {activity.supportsOutdoor && (
            <button
              type="button"
              className={`prep-env-card ${isOutdoor ? 'active' : ''}`}
              onClick={() => setEnv('outdoor')}
            >
              <div className="prep-env-copy">
                <b>Ar livre</b>
                <span>GPS, ritmo e distância em tempo real</span>
              </div>
              <span className={`prep-radio ${isOutdoor ? 'on' : ''}`}>
                {isOutdoor && <ICheck width="14" height="14" />}
              </span>
            </button>
          )}

          <button
            type="button"
            className={`prep-env-card ${!isOutdoor ? 'active' : ''}`}
            onClick={() => setEnv('indoor')}
          >
            <div className="prep-env-copy">
              <b>{activity.indoorLabel}</b>
              <span>{activity.indoorDesc}</span>
            </div>
            <span className={`prep-radio ${!isOutdoor ? 'on' : ''}`}>
              {!isOutdoor && <ICheck width="14" height="14" />}
            </span>
          </button>
        </div>

        {/* Preview do mapa quando Ar livre (GPS) está escolhido */}
        {isOutdoor && (
          <div className="prep-map-wrap">
            <CardioMap
              position={gpsPos}
              zoom={16}
              height={176}
              statusText={mapStatus}
              statusTone={mapTone}
            />
          </div>
        )}
      </section>

      {/* Seção: Meta para hoje */}
      <section className="prep-section">
        <h2 className="prep-section-title">Meta para hoje</h2>
        <div className="prep-goal-tabs">
          {activity.goals.map((g) => (
            <button
              key={g}
              type="button"
              className={goalType === g ? 'active' : ''}
              onClick={() => selectGoal(g)}
            >
              {GOAL_META[g].label}
            </button>
          ))}
        </div>

        {goalType === 'free' ? (
          <p className="prep-goal-hint">
            Sem meta: você para quando quiser e o app registra tudo.
          </p>
        ) : (
          <div className="prep-goal-config">
            <div className="prep-adjust-card" style={{ marginBottom: 10 }}>
              <div className="prep-adjust-copy">
                <b>Meta de {goalCfg.label.toLowerCase()}</b>
                <span>Avisaremos quando você alcançar seu objetivo</span>
              </div>
              <div className="prep-stepper">
                <button type="button" className="prep-step-btn" onClick={() => adjustGoal(-goalCfg.step)} aria-label="Diminuir meta">−</button>
                <div className="prep-step-val">
                  <b>{String(goalValue).replace('.', ',')}</b>
                  <span>{goalCfg.unit}</span>
                </div>
                <button type="button" className="prep-step-btn" onClick={() => adjustGoal(goalCfg.step)} aria-label="Aumentar meta">+</button>
              </div>
            </div>
            <div className="prep-presets-row">
              {goalCfg.presets.map((p) => (
                <button
                  key={p}
                  type="button"
                  className={`prep-preset-chip ${goalValue === p ? 'active' : ''}`}
                  onClick={() => setGoalValue(p)}
                >
                  {p} {goalCfg.unit}
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Seção: Ajustes do aparelho (somente para Esteira / Academia) */}
      {!isOutdoor && (
        <section className="prep-section">
          <h2 className="prep-section-title">Ajustes do aparelho</h2>

          <div className="prep-adjust-card">
            <div className="prep-adjust-copy">
              <b>{activity.speedLabel}</b>
              <span>Estima distância e calorias ao vivo. Dá para mudar durante o treino</span>
            </div>
            <div className="prep-stepper">
              <button
                type="button"
                className="prep-step-btn"
                onClick={() => adjustSpeed(-activity.speedStep)}
                aria-label="Diminuir velocidade"
              >−</button>
              <div className="prep-step-val">
                <b>{String(speed).replace('.', ',')}</b>
                <span>{activity.speedUnit}</span>
              </div>
              <button
                type="button"
                className="prep-step-btn"
                onClick={() => adjustSpeed(activity.speedStep)}
                aria-label="Aumentar velocidade"
              >+</button>
            </div>
          </div>

          {activity.hasIncline && (
            <div className="prep-adjust-card">
              <div className="prep-adjust-copy">
                <b>Inclinação</b>
                <span>Opcional</span>
              </div>
              <div className="prep-stepper">
                <button
                  type="button"
                  className="prep-step-btn"
                  onClick={() => adjustIncline(-1)}
                  aria-label="Diminuir inclinação"
                >−</button>
                <div className="prep-step-val">
                  <b>{incline}</b>
                  <span>%</span>
                </div>
                <button
                  type="button"
                  className="prep-step-btn"
                  onClick={() => adjustIncline(1)}
                  aria-label="Aumentar inclinação"
                >+</button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Seção: Blocos de corrida (opcional, exclusivo para Corrida) */}
      {activity.id === 'run' && (
        <section className="prep-section">
          <div className="prep-opt-head">
            <div>
              <h2 className="prep-section-title" style={{ marginBottom: 2 }}>Blocos de corrida</h2>
              <p className="muted tiny">Opcional · Aquecimento, tiro, recuperação e desaquecimento</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={blocksEnabled}
              className={`prep-switch ${blocksEnabled ? 'on' : ''}`}
              onClick={() => setBlocksEnabled((v) => !v)}
            >
              <span />
            </button>
          </div>

          {blocksEnabled && (
            <div className="rblocks-wrap">
              <div className="rblocks-summary">
                <span>{expandedStages.length} {expandedStages.length === 1 ? 'etapa' : 'etapas'} no treino</span>
                {estBlockMin > 0 && <b>~{estBlockMin} min</b>}
              </div>

              {runBlocks.map((b) => {
                const tMeta = runBlockTypeMeta(b.type);
                const mMeta = RUN_BLOCK_MEASURES.find((m) => m.id === b.measure) || RUN_BLOCK_MEASURES[0];
                return (
                  <div key={b.id} className="rblock-card" style={{ '--block-color': tMeta.color }}>
                    <div className="rblock-top">
                      <span className="rblock-dot" />
                      <select
                        className="rblock-select"
                        value={b.type}
                        onChange={(e) => updateRunBlock(b.id, { type: e.target.value })}
                        aria-label="Tipo do bloco"
                      >
                        {RUN_BLOCK_TYPES.map((t) => (
                          <option key={t.id} value={t.id}>{t.label}</option>
                        ))}
                      </select>

                      <div className="rblock-measure-pills">
                        {RUN_BLOCK_MEASURES.map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            className={b.measure === m.id ? 'active' : ''}
                            onClick={() =>
                              updateRunBlock(b.id, {
                                measure: m.id,
                                value: m.id === 'distance' ? 0.5 : m.id === 'time' ? 2 : 0,
                              })
                            }
                          >
                            {m.label}
                          </button>
                        ))}
                      </div>

                      {runBlocks.length > 1 && (
                        <button
                          type="button"
                          className="rblock-del"
                          onClick={() => removeRunBlock(b.id)}
                          aria-label="Remover bloco"
                        >
                          <ITrash width="14" height="14" />
                        </button>
                      )}
                    </div>

                    <div className="rblock-fields">
                      {b.measure !== 'free' && (
                        <label className="rblock-field">
                          <span>Meta ({mMeta.unit})</span>
                          <input
                            type="number"
                            inputMode="decimal"
                            step={b.measure === 'distance' ? '0.1' : '1'}
                            min={b.measure === 'distance' ? '0.1' : '1'}
                            value={b.value}
                            onChange={(e) => updateRunBlock(b.id, { value: parseFloat(e.target.value) || 0 })}
                          />
                        </label>
                      )}

                      <label className="rblock-field">
                        <span>Ritmo alvo (/km)</span>
                        <input
                          type="text"
                          placeholder="Ex.: 4:30"
                          value={b.targetPace}
                          onChange={(e) => updateRunBlock(b.id, { targetPace: e.target.value })}
                        />
                      </label>

                      <div className="rblock-field">
                        <span>Repetições</span>
                        <div className="rblock-reps">
                          <button
                            type="button"
                            onClick={() => updateRunBlock(b.id, { reps: Math.max(1, (b.reps || 1) - 1) })}
                            aria-label="Diminuir repetições"
                          >−</button>
                          <b>{b.reps || 1}×</b>
                          <button
                            type="button"
                            onClick={() => updateRunBlock(b.id, { reps: Math.min(30, (b.reps || 1) + 1) })}
                            aria-label="Aumentar repetições"
                          >+</button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}

              <button type="button" className="rblock-add-btn" onClick={() => addRunBlock('sprint')}>
                <IPlus width="15" height="15" /> Adicionar bloco
              </button>
            </div>
          )}
        </section>
      )}

      {/* Seção: Configurações globais opcionais de cardio */}
      <section className="prep-section">
        <h2 className="prep-section-title">Opções da atividade</h2>

        <div className="prep-global-card">
          <label className="prep-name-field">
            <span>Nome da atividade (opcional)</span>
            <input
              type="text"
              placeholder={
                activity.id === 'walk'
                  ? 'Ex.: Caminhada diurna, Volta no parque'
                  : activity.id === 'bike'
                    ? 'Ex.: Pedal da manhã, Trilha'
                    : 'Ex.: Corrida da noite, Treino de tiro'
              }
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
            />
          </label>

          <div className="prep-toggle-row">
            <div className="prep-toggle-copy">
              <b>Gravar com tela apagada</b>
              <span>Mantém a rotina ativa com o celular bloqueado e exibe controle ao vivo na tela bloqueada</span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={lockscreenMode}
              className={`prep-switch ${lockscreenMode ? 'on' : ''}`}
              onClick={() => setCardioPref('lockscreenMode', !lockscreenMode)}
            >
              <span />
            </button>
          </div>

          <div className="prep-toggle-row">
            <div className="prep-toggle-copy">
              <b>Manter tela ligada</b>
              <span>Evita que a tela apague durante toda a atividade</span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={keepScreenOn}
              className={`prep-switch ${keepScreenOn ? 'on' : ''}`}
              onClick={() => setCardioPref('keepScreenOn', !keepScreenOn)}
            >
              <span />
            </button>
          </div>
        </div>
      </section>

      {/* Card: Peso considerado */}
      <section className="prep-weight-card">
        <div className="prep-weight-eyebrow">Peso considerado</div>
        <p className="prep-weight-text">
          Mantenha seu peso atualizado para calorias mais precisas (agora {String(currentWeight).replace('.', ',')} kg).{' '}
          <button
            type="button"
            className="prep-weight-link"
            onClick={() => { setWeightInput(String(currentWeight)); setWeightSheet(true); }}
          >
            Atualizar peso
          </button>
        </p>
      </section>

      {/* Botão fixo inferior */}
      <div className="prep-footer">
        <button type="button" className="prep-start-btn" onClick={handleStart}>
          <IPlay width="18" height="18" fill="currentColor" />
          <span>Começar atividade</span>
        </button>
      </div>

      {/* Sheet rápido para atualizar peso */}
      {weightSheet && (
        <Sheet title="Atualizar peso" onClose={() => setWeightSheet(false)}>
          <p className="muted small" style={{ marginBottom: 12 }}>
            Seu peso corporal é usado no cálculo de calorias gastas em cada atividade de cardio.
          </p>
          <label className="field">
            <span>Peso atual (kg)</span>
            <input
              className="input"
              type="number"
              inputMode="decimal"
              step="0.1"
              min="25"
              max="300"
              value={weightInput}
              onChange={(e) => setWeightInput(e.target.value)}
              autoFocus
            />
          </label>
          <button type="button" className="btn block" onClick={saveWeight}>
            <ICheck width="16" height="16" /> Salvar peso
          </button>
        </Sheet>
      )}
    </div>
  );
}
