import { useEffect, useRef, useState } from 'react';
import { useStore, computeStreak } from '../lib/store.jsx';
import { fmtDuration, todayKey, uid } from '../lib/date.js';
import { MUSCLES } from '../lib/muscles.js';
import { findBestExerciseMatch, translateInstructions } from '../lib/exercisedb.js';
import ExercisePicker from '../components/ExercisePicker.jsx';
import { sessionExerciseFrom } from '../lib/session.js';
import { navigate } from '../lib/router.js';
import { pushWorkout, isNativeHealth } from '../lib/googleHealth.js';
import { notify } from '../lib/notifications.js';
import { Sheet, toast } from '../components/UI.jsx';
import { ICheck, IPlus, ITrash, IChevL, IChevR, IPause, IPlay, IEdit, IRefresh } from '../components/Icons.jsx';

export default function Session() {
  const { data, update } = useStore();
  const s = data.activeSession;
  const [now, setNow] = useState(Date.now());
  const [pausedAt, setPausedAt] = useState(null);
  const [pausedTotal, setPausedTotal] = useState(0);
  const [curIdx, setCurIdx] = useState(0);
  const [rest, setRest] = useState(null); // { until, total, nextLabel }
  const [pickerMode, setPickerMode] = useState(null); // 'add' | 'replace' | null
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');
  const [howTo, setHowTo] = useState(null); // { loading, gifUrl, instructions, name }
  const beeped = useRef(false);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (rest && now >= rest.until && !beeped.current) {
      beeped.current = true;
      navigator.vibrate?.([200, 100, 200]);
      if (document.hidden) notify('Descanso finalizado', 'Bora para a próxima série! 💪', 'rest');
      setTimeout(() => setRest(null), 1500);
    }
  }, [now, rest]);

  if (!s) {
    return (
      <div className="card empty" style={{ marginTop: 40 }}>
        <img src="./assets/avatars/cat-yogamat.png" alt="" />
        <p style={{ marginBottom: 12 }}>Nenhum treino em andamento.</p>
        <button className="btn" onClick={() => navigate('home')}>Voltar ao início</button>
      </div>
    );
  }

  const safeIdx = s.exercises.length ? Math.min(curIdx, s.exercises.length - 1) : 0;
  const ex = s.exercises[safeIdx] || null;
  const mut = (fn) => update((d) => fn(d.activeSession));
  const doneSets = s.exercises.reduce((t, e) => t + e.sets.filter((x) => x.done).length, 0);
  const totalSets = s.exercises.reduce((t, e) => t + e.sets.length, 0);
  const elapsedSec = Math.max(0, ((pausedAt || now) - s.startedAt - pausedTotal) / 1000);

  const togglePause = () => {
    if (pausedAt) {
      setPausedTotal((t) => t + (Date.now() - pausedAt));
      setPausedAt(null);
    } else {
      setPausedAt(Date.now());
    }
  };

  const toggleSet = (si) => {
    if (!ex) return;
    const willBeDone = !ex.sets[si].done;
    mut((a) => { a.exercises[safeIdx].sets[si].done = willBeDone; });
    if (willBeDone && ex.rest > 0) {
      const nextSet = ex.sets.find((st, idx) => idx > si && !st.done);
      const nextLabel = nextSet
        ? `${nextSet.weight || 0} kg × ${nextSet.reps || 0}`
        : (s.exercises[safeIdx + 1]?.name || 'Próximo exercício');
      beeped.current = false;
      setRest({ until: Date.now() + ex.rest * 1000, total: ex.rest, nextLabel });
    }
  };

  const toggleWarmup = (si) => {
    mut((a) => {
      const st = a.exercises[safeIdx].sets[si];
      st.warmup = !st.warmup;
    });
  };

  const openHowTo = async () => {
    if (!ex) return;
    setHowTo({ loading: true, name: ex.name, gifUrl: ex.gifUrl || '', instructions: [] });
    try {
      const match = await findBestExerciseMatch(ex);
      if (!match) {
        setHowTo({ loading: false, name: ex.name, gifUrl: ex.gifUrl || '', instructions: [] });
        return;
      }
      const translated = match.instructions?.length
        ? await translateInstructions(match.instructions).catch(() => match.instructions)
        : [];
      setHowTo({
        loading: false,
        name: ex.name,
        gifUrl: match.gifUrl || ex.gifUrl || '',
        instructions: translated,
      });
    } catch {
      setHowTo({ loading: false, name: ex.name, gifUrl: ex.gifUrl || '', instructions: [] });
    }
  };

  const handlePickerSelect = (picked) => {
    if (pickerMode === 'replace' && ex) {
      mut((a) => {
        a.exercises[safeIdx] = {
          ...a.exercises[safeIdx],
          name: picked.name,
          muscle: picked.muscle,
          gifUrl: picked.gifUrl || '',
          exerciseId: picked.exerciseId || '',
        };
      });
      toast(`Substituído por ${picked.name}`);
    } else {
      mut((a) => {
        a.exercises.push(sessionExerciseFrom({ ...picked, sets: 3, reps: 10, rest: 60 }, data.logs));
      });
      setCurIdx(s.exercises.length);
    }
    setPickerMode(null);
  };

  const finish = async () => {
    const exercises = s.exercises
      .map((e) => ({ name: e.name, muscle: e.muscle, sets: e.sets.filter((x) => x.done).map(({ reps, weight }) => ({ reps: +reps || 0, weight: +weight || 0 })) }))
      .filter((e) => e.sets.length);
    if (!exercises.length) {
      if (confirm('Nenhuma série foi marcada como feita. Descartar o treino?')) {
        update((d) => { d.activeSession = null; });
        navigate('home');
      }
      return;
    }
    if (doneSets < totalSets && !confirm(`Você concluiu ${doneSets} de ${totalSets} séries. Finalizar mesmo assim?`)) return;
    const endedAt = Date.now();
    const log = {
      id: uid(),
      workoutId: s.workoutId,
      name: s.name,
      date: todayKey(),
      startedAt: s.startedAt,
      endedAt,
      duration: Math.max(1, Math.round(elapsedSec)),
      exercises,
    };
    update((d) => {
      const plan = d.workouts.find((w) => w.id === s.workoutId);
      if (plan) for (const e of exercises) {
        const pe = plan.exercises.find((x) => x.name === e.name);
        if (pe) pe.weight = e.sets[e.sets.length - 1].weight || pe.weight;
      }
      d.logs.push(log);
      d.activeSession = null;
    });
    toast(`Treino concluído! 🔥 Sequência: ${computeStreak({ ...data, logs: [...data.logs, log] })} dia(s)`);
    navigate('compartilhar', { id: log.id });
    const g = data.settings.google;
    if ((isNativeHealth() || g.clientId) && g.connected && g.pushWorkouts) {
      pushWorkout(g.clientId, log).then(() => toast(isNativeHealth() ? 'Treino enviado ao Health Connect' : 'Treino enviado ao Google Health')).catch((e) => console.warn('Health:', e));
    }
  };

  const cancel = () => {
    if (confirm('Descartar este treino? Nada será salvo.')) {
      update((d) => { d.activeSession = null; });
      navigate('home');
    }
  };

  const restLeft = rest ? Math.max(0, Math.ceil((rest.until - now) / 1000)) : 0;
  const restPct = rest && rest.total > 0 ? Math.min(100, (restLeft / rest.total) * 100) : 0;

  // Índice da próxima série pendente no exercício atual (destaque visual)
  const nextPendingIdx = ex ? ex.sets.findIndex((st) => !st.done) : -1;
  let validCounter = 0;

  return (
    <div className="session-focus">
      {/* Cabeçalho minimalista estilo foco */}
      <header className="session-topbar">
        <button className="icon-btn" style={{ borderRadius: '50%' }} onClick={() => navigate('home')} aria-label="Minimizar treino">
          <IChevL width="18" height="18" style={{ transform: 'rotate(-90deg)' }} />
        </button>
        <button type="button" className="session-pill-timer" onClick={togglePause} aria-label={pausedAt ? 'Retomar cronômetro' : 'Pausar cronômetro'}>
          {pausedAt ? <IPlay width="13" height="13" /> : <IPause width="13" height="13" />}
          <span>{fmtDuration(elapsedSec)}</span>
        </button>
        <button type="button" className="link" style={{ fontSize: 15, fontWeight: 700 }} onClick={finish}>
          Finalizar
        </button>
      </header>

      {/* Barra segmentada de progresso por exercício */}
      {s.exercises.length > 0 && (
        <div className="session-stepper">
          <button
            type="button"
            className="icon-btn plain"
            disabled={safeIdx <= 0}
            style={{ opacity: safeIdx <= 0 ? 0.3 : 1 }}
            onClick={() => setCurIdx((i) => Math.max(0, i - 1))}
            aria-label="Exercício anterior"
          >
            <IChevL width="18" height="18" />
          </button>
          <div className="stepper-bars">
            {s.exercises.map((item, idx) => {
              const done = item.sets.filter((x) => x.done).length;
              const pct = item.sets.length ? (done / item.sets.length) * 100 : 0;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`stepper-seg ${idx === safeIdx ? 'current' : ''}`}
                  onClick={() => setCurIdx(idx)}
                  aria-label={`Ir para ${item.name}`}
                >
                  <span style={{ width: `${pct}%` }} />
                </button>
              );
            })}
          </div>
          <button
            type="button"
            className="icon-btn plain"
            disabled={safeIdx >= s.exercises.length - 1}
            style={{ opacity: safeIdx >= s.exercises.length - 1 ? 0.3 : 1 }}
            onClick={() => setCurIdx((i) => Math.min(s.exercises.length - 1, i + 1))}
            aria-label="Próximo exercício"
          >
            <IChevR width="18" height="18" />
          </button>
        </div>
      )}

      {!ex ? (
        <div className="card empty" style={{ marginTop: 24 }}>
          <img src="./assets/avatars/cat-dumbbell.png" alt="" />
          <p style={{ marginBottom: 14 }}>Treino livre! Adicione seu primeiro exercício.</p>
          <button className="btn" onClick={() => setPickerMode('add')}><IPlus width="16" height="16" /> Adicionar exercício</button>
        </div>
      ) : (
        <>
          {/* Cabeçalho do exercício atual */}
          <div style={{ margin: '10px 0 14px' }}>
            <div className="muted tiny" style={{ fontWeight: 600 }}>
              Exercício {safeIdx + 1} de {s.exercises.length}
            </div>
            <h1 className="session-ex-title">{ex.name}</h1>
            <div className="muted small">
              {MUSCLES[ex.muscle]?.label || 'Outro'} · descanso {ex.rest}s
            </div>
            {ex.notes && (
              <div className="session-note-chip" onClick={() => { setNoteDraft(ex.notes || ''); setNoteOpen(true); }}>
                📝 {ex.notes}
              </div>
            )}
          </div>

          {/* 3 ações rápidas (Como fazer · Substituir · Anotar) */}
          <div className="session-actions">
            <button type="button" className="session-action-btn" onClick={openHowTo}>
              <span>ⓘ</span> Como fazer
            </button>
            <button type="button" className="session-action-btn" onClick={() => setPickerMode('replace')}>
              <IRefresh width="14" height="14" /> Substituir
            </button>
            <button type="button" className="session-action-btn" onClick={() => { setNoteDraft(ex.notes || ''); setNoteOpen(true); }}>
              <IEdit width="14" height="14" /> Anotar
            </button>
          </div>

          {/* Tabela de séries do exercício atual */}
          <div className="focus-set-head">
            <span>Série</span>
            <span>Tipo</span>
            <span className="center">kg</span>
            <span className="center">Reps</span>
            <span />
          </div>

          <div className="focus-set-list">
            {ex.sets.map((st, si) => {
              const isWarmup = !!st.warmup;
              if (!isWarmup) validCounter++;
              const badge = isWarmup ? 'A' : String(validCounter);
              const isActive = si === nextPendingIdx;
              return (
                <div className={`focus-set-row ${isActive ? 'is-next' : ''} ${st.done ? 'is-done' : ''}`} key={si}>
                  <button
                    type="button"
                    className={`set-badge ${isWarmup ? 'warmup' : ''}`}
                    onClick={() => toggleWarmup(si)}
                    title="Toque para alternar entre Aquecimento e Válida"
                  >
                    {badge}
                  </button>
                  <button type="button" className="set-type-btn" onClick={() => toggleWarmup(si)}>
                    {isWarmup ? 'Aquecimento' : 'Válida'}
                  </button>
                  <input
                    className="focus-num-input"
                    type="number"
                    inputMode="decimal"
                    step="0.5"
                    value={st.weight}
                    onChange={(ev) => mut((a) => { a.exercises[safeIdx].sets[si].weight = ev.target.value; })}
                    aria-label="Carga em kg"
                  />
                  <input
                    className="focus-num-input"
                    type="number"
                    inputMode="numeric"
                    value={st.reps}
                    onChange={(ev) => mut((a) => { a.exercises[safeIdx].sets[si].reps = ev.target.value; })}
                    aria-label="Repetições"
                  />
                  <button
                    type="button"
                    className={`focus-check ${st.done ? 'on' : ''}`}
                    onClick={() => toggleSet(si)}
                    aria-label="Marcar série como feita"
                  >
                    <ICheck width="17" height="17" />
                  </button>
                </div>
              );
            })}
          </div>

          {/* Ações de série e navegação rápida */}
          <div className="row between" style={{ marginTop: 14, gap: 8 }}>
            <button
              type="button"
              className="link small"
              onClick={() => mut((a) => {
                const last = a.exercises[safeIdx].sets[a.exercises[safeIdx].sets.length - 1] || { reps: 10, weight: 0 };
                a.exercises[safeIdx].sets.push({ reps: last.reps, weight: last.weight, done: false });
              })}
            >
              + Adicionar série
            </button>
            <div className="row" style={{ gap: 10 }}>
              {ex.sets.length > 1 && (
                <button type="button" className="link small muted" onClick={() => mut((a) => { a.exercises[safeIdx].sets.pop(); })}>
                  − Série
                </button>
              )}
              <button
                type="button"
                className="icon-btn plain muted"
                aria-label="Remover exercício"
                onClick={() => {
                  if (!confirm(`Remover "${ex.name}" deste treino?`)) return;
                  mut((a) => { a.exercises.splice(safeIdx, 1); });
                  setCurIdx((i) => Math.max(0, i - 1));
                }}
              >
                <ITrash width="16" height="16" />
              </button>
            </div>
          </div>

          <div className="row" style={{ gap: 8, marginTop: 18 }}>
            <button type="button" className="btn ghost sm" style={{ flex: 1 }} onClick={() => setPickerMode('add')}>
              <IPlus width="15" height="15" /> Adicionar exercício
            </button>
            {safeIdx < s.exercises.length - 1 && (
              <button type="button" className="btn sm" style={{ flex: 1 }} onClick={() => setCurIdx(safeIdx + 1)}>
                Próximo exercício <IChevR width="15" height="15" />
              </button>
            )}
          </div>

          <div className="center" style={{ marginTop: 18 }}>
            <button type="button" className="link tiny muted" onClick={cancel}>Descartar treino</button>
          </div>
        </>
      )}

      <div style={{ height: rest ? 190 : 40 }} />

      {/* Card de descanso inferior (estilo 3ª imagem em roxo GymCats) */}
      {rest && (
        <div className="rest-card">
          <div className="row between" style={{ alignItems: 'flex-end', marginBottom: 10 }}>
            <div>
              <div className="tiny" style={{ opacity: 0.85, fontWeight: 600 }}>Descanso</div>
              <div className="rest-card-time">{restLeft > 0 ? fmtDuration(restLeft) : '00:00'}</div>
            </div>
            <div className="tiny" style={{ opacity: 0.9, fontWeight: 600, textAlign: 'right', maxWidth: '52%' }}>
              A seguir: {rest.nextLabel}
            </div>
          </div>
          <div className="rest-card-bar">
            <div style={{ width: `${restPct}%` }} />
          </div>
          <div className="row" style={{ gap: 10, marginTop: 12 }}>
            <button
              type="button"
              className="rest-card-add"
              onClick={() => setRest((r) => ({ ...r, until: r.until + 15000, total: r.total + 15 }))}
            >
              + 15 s
            </button>
            <button type="button" className="rest-card-skip" onClick={() => setRest(null)}>
              Pular descanso
            </button>
          </div>
        </div>
      )}

      {pickerMode && (
        <ExercisePicker onClose={() => setPickerMode(null)} onSelect={handlePickerSelect} />
      )}

      {noteOpen && ex && (
        <Sheet title={`Anotações · ${ex.name}`} onClose={() => setNoteOpen(false)}>
          <textarea
            className="input"
            rows={4}
            placeholder="Ex.: ajustar banco no pino 3, foco na excêntrica lenta…"
            value={noteDraft}
            onChange={(e) => setNoteDraft(e.target.value)}
            autoFocus
          />
          <button
            className="btn block"
            style={{ marginTop: 12 }}
            onClick={() => {
              mut((a) => { a.exercises[safeIdx].notes = noteDraft.trim(); });
              setNoteOpen(false);
              toast('Anotação salva');
            }}
          >
            Salvar anotação
          </button>
        </Sheet>
      )}

      {howTo && (
        <Sheet title={howTo.name} onClose={() => setHowTo(null)}>
          {howTo.loading ? (
            <div className="empty small">Buscando demonstração no ExerciseDB…</div>
          ) : (
            <>
              {howTo.gifUrl && (
                <div className="ex-gif-box">
                  <img src={howTo.gifUrl} alt={howTo.name} />
                </div>
              )}
              {howTo.instructions?.length > 0 ? (
                <ol className="small muted" style={{ paddingLeft: 18, margin: '0 0 12px' }}>
                  {howTo.instructions.map((step, i) => <li key={i} style={{ marginBottom: 6 }}>{step}</li>)}
                </ol>
              ) : (
                <p className="muted small" style={{ marginBottom: 12 }}>
                  Mantenha a postura estável, controle a fase excêntrica e respire de forma constante durante toda a execução.
                </p>
              )}
              <button className="btn block" onClick={() => setHowTo(null)}>Entendi</button>
            </>
          )}
        </Sheet>
      )}
    </div>
  );
}
