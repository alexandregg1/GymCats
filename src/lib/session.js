import { uid } from './date.js';
import { navigate } from './router.js';
import { matchLocalExercise } from './exercisedb.js';

/** Último registro de carga/repetições para um exercício (pelo nome) */
export function lastPerformance(logs, name) {
  const key = name.trim().toLowerCase();
  for (let i = logs.length - 1; i >= 0; i--) {
    const ex = logs[i].exercises.find((e) => e.name.trim().toLowerCase() === key);
    if (ex && ex.sets.length) return ex.sets;
  }
  return null;
}

export function sessionExerciseFrom(ex, logs) {
  const last = lastPerformance(logs, ex.name);
  const n = Math.max(1, +ex.sets || 3);
  const matched = !ex.exerciseId ? matchLocalExercise(ex.name, ex.muscle) : null;
  const exerciseId = ex.exerciseId || matched?.exerciseId || '';
  const gifUrl = ex.gifUrl || matched?.gifUrl || '';
  return {
    id: uid(),
    name: ex.name,
    muscle: ex.muscle || matched?.muscle || 'other',
    rest: +ex.rest || 60,
    notes: ex.notes || '',
    ...(exerciseId ? { exerciseId } : {}),
    ...(gifUrl ? { gifUrl } : {}),
    sets: Array.from({ length: n }, (_, i) => ({
      reps: last?.[i]?.reps ?? last?.[last.length - 1]?.reps ?? (parseInt(ex.reps) || 10),
      weight: last?.[i]?.weight ?? last?.[last.length - 1]?.weight ?? (+ex.weight || 0),
      done: false,
    })),
  };
}

/** Inicia uma sessão (treino planejado ou livre) e abre a tela de sessão */
export function startSession(update, data, workout = null) {
  if (data.activeSession) {
    if (!confirm('Já existe um treino em andamento. Descartar e iniciar outro?')) {
      navigate('sessao');
      return;
    }
  }
  update((d) => {
    d.activeSession = {
      id: uid(),
      workoutId: workout?.id || null,
      name: workout?.name || 'Treino livre',
      startedAt: Date.now(),
      exercises: (workout?.exercises || []).map((ex) => sessionExerciseFrom(ex, d.logs)),
    };
  });
  navigate('sessao');
}
