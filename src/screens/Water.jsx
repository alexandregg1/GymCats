import { useMemo, useRef, useState } from 'react';
import { useStore, waterOn } from '../lib/store.jsx';
import { todayKey, addDays, toKey, fromKey, uid } from '../lib/date.js';
import { goBack } from '../lib/router.js';
import { IChevL, IDrop, ISettings, ICheck, ITrash } from '../components/Icons.jsx';
import { Sheet, toast, fmtNum } from '../components/UI.jsx';

const WEEK_INITIALS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
const MONTHS_SHORT = ['jan.', 'fev.', 'mar.', 'abr.', 'mai.', 'jun.', 'jul.', 'ago.', 'set.', 'out.', 'nov.', 'dez.'];

function fmtDayShort(key) {
  const d = fromKey(key);
  return `${d.getDate()} de ${MONTHS_SHORT[d.getMonth()]}`;
}

function fmtTime(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function fmtLiters(ml) {
  return `${(Math.max(0, ml) / 1000).toFixed(2).replace('.', ',')} L`;
}

/* ---------- Arco radial segmentado no padrão Passos e Nutrição ---------- */
function WaterRadialArc({ ml, goal }) {
  const ratio = Math.max(0, Math.min(1, ml / Math.max(1, goal)));
  const totalTicks = 40;
  const filledTicks = Math.round(ratio * totalTicks);
  const startDeg = 138;
  const sweepDeg = 264;
  const cx = 140;
  const cy = 140;
  const rInner = 96;
  const rOuter = 114;

  const ticks = [];
  for (let i = 0; i < totalTicks; i++) {
    const deg = startDeg + (i / (totalTicks - 1)) * sweepDeg;
    const rad = (deg * Math.PI) / 180;
    const x1 = cx + Math.cos(rad) * rInner;
    const y1 = cy + Math.sin(rad) * rInner;
    const x2 = cx + Math.cos(rad) * rOuter;
    const y2 = cy + Math.sin(rad) * rOuter;
    ticks.push({ x1, y1, x2, y2, on: i < filledTicks });
  }

  const remaining = Math.max(0, goal - ml);
  const reached = ml >= goal;

  return (
    <div className="water-gauge-wrap">
      <svg className="water-gauge-svg" viewBox="0 0 280 248" aria-hidden="true">
        {ticks.map((t, idx) => (
          <line
            key={idx}
            x1={t.x1}
            y1={t.y1}
            x2={t.x2}
            y2={t.y2}
            stroke={t.on ? 'var(--water)' : 'var(--steps-track)'}
            strokeWidth={t.on ? 4.8 : 4.2}
            strokeLinecap="round"
            style={t.on ? { filter: 'drop-shadow(0 0 5px rgba(56, 189, 248, 0.5))' } : undefined}
          />
        ))}
      </svg>

      <div className="water-gauge-center">
        <div className="water-drop-halo">
          <IDrop width="26" height="26" style={{ color: 'var(--water)' }} />
        </div>
        <div className="water-gauge-num">
          <b>{fmtNum(ml)}</b>
          <span>ml</span>
        </div>
        <div className="water-gauge-goal">Meta diária: {fmtLiters(goal)}</div>
        <div className={`water-gauge-pill ${reached ? 'done' : ''}`}>
          {reached ? 'Meta atingida!' : `Faltam ${fmtLiters(remaining)}`}
        </div>
      </div>
    </div>
  );
}

export default function Water() {
  const { data, update } = useStore();
  const today = todayKey();
  const [selectedDay, setSelectedDay] = useState(today);

  const [customOpen, setCustomOpen] = useState(false);
  const [customMl, setCustomMl] = useState('250');

  const [goalOpen, setGoalOpen] = useState(false);
  const [goalInput, setGoalInput] = useState(String(data.settings?.waterGoal || 2500));
  const [cupInput, setCupInput] = useState(String(data.settings?.cupSize || 250));

  const [editSupp, setEditSupp] = useState(null); // 'creatine' | 'shake' | null
  const [suppVal1, setSuppVal1] = useState('');
  const [suppVal2, setSuppVal2] = useState('');
  const holdTimerRef = useRef(null);
  const heldRef = useRef(false);

  const goal = data.settings?.waterGoal || 2500;
  const suppPrefs = data.settings?.supplementPrefs || { creatineG: 5, shakeProteinG: 25, shakeKcal: 130 };

  const ml = waterOn(data, selectedDay);
  const dayLogs = (data.waterLogs && data.waterLogs[selectedDay]) || [];
  const daySupps = (data.supplements && data.supplements[selectedDay]) || { creatine: 0, shake: 0 };

  // Últimos 7 dias terminando em hoje
  const weekDays = useMemo(() => {
    const base = fromKey(today);
    return Array.from({ length: 7 }, (_, i) => {
      const d = addDays(base, i - 6);
      const key = toKey(d);
      const total = waterOn(data, key);
      return {
        key,
        letter: WEEK_INITIALS[d.getDay()],
        total,
        pct: Math.min(100, (total / Math.max(1, goal)) * 100),
        hit: total >= goal,
      };
    });
  }, [data, today, goal]);

  const addWater = (amount) => {
    const val = Math.round(+amount || 0);
    if (val <= 0) return;
    update((d) => {
      d.water = d.water || {};
      d.waterLogs = d.waterLogs || {};
      d.waterLogs[selectedDay] = d.waterLogs[selectedDay] || [];
      d.waterLogs[selectedDay].push({ id: uid(), ml: val, ts: Date.now() });
      d.water[selectedDay] = (d.water[selectedDay] || 0) + val;
    });
    navigator.vibrate?.(20);
    toast(`+${val} ml registrados`);
  };

  const undoLast = () => {
    if (dayLogs.length === 0 && ml <= 0) return;
    update((d) => {
      d.water = d.water || {};
      d.waterLogs = d.waterLogs || {};
      const list = d.waterLogs[selectedDay] || [];
      if (list.length > 0) {
        const last = list.pop();
        d.water[selectedDay] = Math.max(0, (d.water[selectedDay] || 0) - (last.ml || 0));
      } else {
        d.water[selectedDay] = 0;
      }
    });
    toast('Último registro desfeito');
  };

  const removeLog = (entry) => {
    update((d) => {
      d.water = d.water || {};
      d.waterLogs = d.waterLogs || {};
      const list = d.waterLogs[selectedDay] || [];
      d.waterLogs[selectedDay] = list.filter((it) => it.id !== entry.id);
      d.water[selectedDay] = Math.max(0, (d.water[selectedDay] || 0) - (entry.ml || 0));
    });
  };

  const submitCustom = (e) => {
    e.preventDefault();
    const val = parseInt(customMl, 10);
    if (!Number.isFinite(val) || val <= 0 || val > 5000) {
      return toast('Informe um valor entre 1 e 5000 ml');
    }
    addWater(val);
    setCustomOpen(false);
  };

  const saveGoals = (e) => {
    e.preventDefault();
    const g = Math.max(500, Math.min(10000, parseInt(goalInput, 10) || 2500));
    const c = Math.max(50, Math.min(2000, parseInt(cupInput, 10) || 250));
    update((d) => {
      d.settings.waterGoal = g;
      d.settings.cupSize = c;
    });
    setGoalOpen(false);
    toast('Meta de água atualizada!');
  };

  // Suplementos rápidos: toque registra hoje; segurar edita
  const openEditSupp = (kind) => {
    if (kind === 'creatine') {
      setSuppVal1(String(suppPrefs.creatineG || 5));
      setSuppVal2('');
    } else {
      setSuppVal1(String(suppPrefs.shakeProteinG || 25));
      setSuppVal2(String(suppPrefs.shakeKcal || 130));
    }
    setEditSupp(kind);
  };

  const saveEditSupp = (e) => {
    e.preventDefault();
    update((d) => {
      d.settings.supplementPrefs = d.settings.supplementPrefs || { creatineG: 5, shakeProteinG: 25, shakeKcal: 130 };
      if (editSupp === 'creatine') {
        d.settings.supplementPrefs.creatineG = Math.max(1, Math.min(50, parseFloat(suppVal1) || 5));
      } else if (editSupp === 'shake') {
        d.settings.supplementPrefs.shakeProteinG = Math.max(1, Math.min(150, parseFloat(suppVal1) || 25));
        d.settings.supplementPrefs.shakeKcal = Math.max(0, Math.min(1500, parseInt(suppVal2, 10) || 130));
      }
    });
    setEditSupp(null);
    toast('Dose atualizada!');
  };

  const triggerCreatine = () => {
    const g = suppPrefs.creatineG || 5;
    update((d) => {
      d.supplements = d.supplements || {};
      const cur = d.supplements[selectedDay] || { creatine: 0, shake: 0 };
      cur.creatine = (cur.creatine || 0) + g;
      d.supplements[selectedDay] = cur;
    });
    navigator.vibrate?.(20);
    toast(`Creatina +${g} g registrada!`);
  };

  const triggerShake = () => {
    const prot = suppPrefs.shakeProteinG || 25;
    const kcal = suppPrefs.shakeKcal || 130;
    update((d) => {
      d.supplements = d.supplements || {};
      const cur = d.supplements[selectedDay] || { creatine: 0, shake: 0 };
      cur.shake = (cur.shake || 0) + prot;
      d.supplements[selectedDay] = cur;

      // Também registra o shake na Nutrição (Lanches) para somar na proteína diária
      d.meals = d.meals || {};
      const m = d.meals[selectedDay] || { breakfast: [], lunch: [], dinner: [], snacks: [] };
      m.snacks = m.snacks || [];
      m.snacks.push({
        id: uid(),
        name: 'Shake proteico',
        grams: 300,
        kcal,
        protein: prot,
        carbs: 4,
        fat: 2,
      });
      d.meals[selectedDay] = m;
    });
    navigator.vibrate?.(20);
    toast(`Shake proteico (+${prot} g proteína) registrado!`);
  };

  const makePressHandlers = (kind, onTap) => ({
    onPointerDown: () => {
      heldRef.current = false;
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = setTimeout(() => {
        heldRef.current = true;
        navigator.vibrate?.(35);
        openEditSupp(kind);
      }, 480);
    },
    onPointerUp: () => {
      clearTimeout(holdTimerRef.current);
      if (!heldRef.current) onTap();
    },
    onPointerLeave: () => clearTimeout(holdTimerRef.current),
    onPointerCancel: () => clearTimeout(holdTimerRef.current),
    onContextMenu: (e) => {
      e.preventDefault();
      clearTimeout(holdTimerRef.current);
      openEditSupp(kind);
    },
  });

  const canUndo = dayLogs.length > 0 || ml > 0;

  return (
    <div className="water-screen">
      {/* Cabeçalho — sem compartilhamento */}
      <header className="water-header">
        <button type="button" className="water-icon-btn" onClick={() => goBack('home')} aria-label="Voltar">
          <IChevL width="20" height="20" />
        </button>
        <h1 className="water-title">Água</h1>
        <button
          type="button"
          className="water-icon-btn"
          onClick={() => {
            setGoalInput(String(goal));
            setCupInput(String(data.settings?.cupSize || 250));
            setGoalOpen(true);
          }}
          aria-label="Configurar meta de água"
        >
          <ISettings width="19" height="19" />
        </button>
      </header>

      {/* Card principal de hidratação */}
      <section className="card water-main-card">
        <WaterRadialArc ml={ml} goal={goal} />

        {/* Botões rápidos (+200, +300, +500 ml) */}
        <div className="water-quick-grid">
          {[200, 300, 500].map((amt) => (
            <button
              key={amt}
              type="button"
              className="water-quick-btn"
              onClick={() => addWater(amt)}
            >
              +{amt} ml
            </button>
          ))}
        </div>

        {/* Outra quantidade / Desfazer último */}
        <div className="water-actions-row">
          <button
            type="button"
            className="water-action-btn"
            onClick={() => {
              setCustomMl(String(data.settings?.cupSize || 250));
              setCustomOpen(true);
            }}
          >
            Outra quantidade
          </button>
          <button
            type="button"
            className="water-action-btn"
            onClick={undoLast}
            disabled={!canUndo}
          >
            Desfazer último
          </button>
        </div>

        {/* Data selecionada + Gráfico semanal de 7 dias */}
        <div className="water-date-lbl">{fmtDayShort(selectedDay)}</div>

        <div className="water-week-bars" role="tablist" aria-label="Últimos 7 dias">
          {weekDays.map((d) => {
            const active = d.key === selectedDay;
            return (
              <button
                key={d.key}
                type="button"
                className={`water-bar-col ${active ? 'active' : ''}`}
                onClick={() => setSelectedDay(d.key)}
                aria-selected={active}
              >
                <div className="water-bar-track">
                  <div
                    className={`water-bar-fill ${d.hit ? 'hit' : ''}`}
                    style={{ height: `${Math.max(d.total > 0 ? 10 : 0, d.pct)}%` }}
                  />
                </div>
                <span className="water-bar-day">{d.letter}</span>
              </button>
            );
          })}
        </div>

        {/* Registros de água do dia */}
        <div className="water-logs-section">
          <h2 className="water-section-title">Registros de água</h2>
          {dayLogs.length === 0 ? (
            <p className="water-logs-empty">
              {ml > 0
                ? `${fmtNum(ml)} ml registrados neste dia.`
                : 'Nenhum registro neste dia.'}
            </p>
          ) : (
            <div className="water-logs-list">
              {[...dayLogs].reverse().map((entry) => (
                <div key={entry.id} className="water-log-row">
                  <div className="row" style={{ gap: 10 }}>
                    <span className="water-log-dot">
                      <IDrop width="14" height="14" />
                    </span>
                    <div>
                      <b>+{fmtNum(entry.ml)} ml</b>
                      {entry.ts && <span className="muted tiny" style={{ marginLeft: 8 }}>{fmtTime(entry.ts)}</span>}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => removeLog(entry)}
                    aria-label="Remover registro"
                  >
                    <ITrash width="15" height="15" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Atalhos: Creatina e Shake proteico */}
        <div className="water-supp-grid">
          <button
            type="button"
            className={`water-supp-card ${daySupps.creatine > 0 ? 'done' : ''}`}
            {...makePressHandlers('creatine', triggerCreatine)}
          >
            <div className="water-supp-top">
              <b>Creatina</b>
              {daySupps.creatine > 0 && <ICheck width="14" height="14" style={{ color: 'var(--water)' }} />}
            </div>
            <span>
              + {suppPrefs.creatineG || 5} g
              {daySupps.creatine > 0 ? ` (${daySupps.creatine} g hoje)` : ''}
            </span>
          </button>

          <button
            type="button"
            className={`water-supp-card ${daySupps.shake > 0 ? 'done' : ''}`}
            {...makePressHandlers('shake', triggerShake)}
          >
            <div className="water-supp-top">
              <b>Shake proteico</b>
              {daySupps.shake > 0 && <ICheck width="14" height="14" style={{ color: 'var(--water)' }} />}
            </div>
            <span>
              + {suppPrefs.shakeProteinG || 25} g de proteína
              {daySupps.shake > 0 ? ` (${daySupps.shake} g)` : ''}
            </span>
          </button>
        </div>

        <p className="water-supp-hint">Toque para registrar hoje. Segure para editar.</p>
      </section>

      {/* Sheet: Outra quantidade */}
      {customOpen && (
        <Sheet title="Adicionar água" onClose={() => setCustomOpen(false)}>
          <form onSubmit={submitCustom} className="stack">
            <label className="field">
              <span>Quantidade (ml)</span>
              <input
                className="input"
                type="number"
                inputMode="numeric"
                min="1"
                max="5000"
                autoFocus
                value={customMl}
                onChange={(e) => setCustomMl(e.target.value)}
              />
            </label>
            <div className="chips">
              {[150, 250, 400, 750, 1000].map((v) => (
                <button
                  key={v}
                  type="button"
                  className={`chip ${String(v) === customMl ? 'active' : ''}`}
                  onClick={() => setCustomMl(String(v))}
                >
                  {v} ml
                </button>
              ))}
            </div>
            <button type="submit" className="btn block">Registrar</button>
          </form>
        </Sheet>
      )}

      {/* Sheet: Meta diária */}
      {goalOpen && (
        <Sheet title="Meta de água" onClose={() => setGoalOpen(false)}>
          <form onSubmit={saveGoals} className="stack">
            <label className="field">
              <span>Meta diária (ml)</span>
              <input
                className="input"
                type="number"
                inputMode="numeric"
                min="500"
                max="10000"
                step="50"
                value={goalInput}
                onChange={(e) => setGoalInput(e.target.value)}
              />
            </label>
            <div className="chips">
              {[2000, 2500, 2750, 3000, 3500].map((v) => (
                <button
                  key={v}
                  type="button"
                  className={`chip ${String(v) === goalInput ? 'active' : ''}`}
                  onClick={() => setGoalInput(String(v))}
                >
                  {(v / 1000).toFixed(2).replace('.', ',')} L
                </button>
              ))}
            </div>
            <label className="field">
              <span>Copo rápido do Início (ml)</span>
              <input
                className="input"
                type="number"
                inputMode="numeric"
                min="50"
                max="2000"
                step="50"
                value={cupInput}
                onChange={(e) => setCupInput(e.target.value)}
              />
            </label>
            <button type="submit" className="btn block">Salvar meta</button>
          </form>
        </Sheet>
      )}

      {/* Sheet: Editar dose Creatina / Shake */}
      {editSupp && (
        <Sheet
          title={editSupp === 'creatine' ? 'Editar Creatina' : 'Editar Shake proteico'}
          onClose={() => setEditSupp(null)}
        >
          <form onSubmit={saveEditSupp} className="stack">
            {editSupp === 'creatine' ? (
              <label className="field">
                <span>Dose padrão (g)</span>
                <input
                  className="input"
                  type="number"
                  inputMode="decimal"
                  step="0.5"
                  min="1"
                  max="50"
                  value={suppVal1}
                  onChange={(e) => setSuppVal1(e.target.value)}
                />
              </label>
            ) : (
              <>
                <label className="field">
                  <span>Proteína por dose (g)</span>
                  <input
                    className="input"
                    type="number"
                    inputMode="decimal"
                    min="1"
                    max="150"
                    value={suppVal1}
                    onChange={(e) => setSuppVal1(e.target.value)}
                  />
                </label>
                <label className="field">
                  <span>Calorias estimadas (kcal)</span>
                  <input
                    className="input"
                    type="number"
                    inputMode="numeric"
                    min="0"
                    max="1500"
                    value={suppVal2}
                    onChange={(e) => setSuppVal2(e.target.value)}
                  />
                </label>
              </>
            )}
            <button type="submit" className="btn block">Salvar dose</button>
          </form>
        </Sheet>
      )}
    </div>
  );
}
