/**
 * Banco interno híbrido ExerciseDB (583 exercícios em src/data/exercises.json):
 * - 34 exercícios principais (incluindo todos os 25 do treino Upper/Lower) com GIF 100% offline.
 * - Demais ~550 exercícios com busca/filtro 100% local e GIF carregado sob demanda do CDN.
 * - Fallback online para oss.exercisedb.dev apenas se a busca local não retornar resultados.
 */
import EXERCISES_RAW from '../data/exercises.json';
import { guessMuscle } from './muscles.js';

const BASE = 'https://oss.exercisedb.dev/api/v1/exercises';
const MEDIA_BASE = 'https://static.exercisedb.dev/media';
const onlineCache = new Map();
const translationCache = new Map();

const norm = (s = '') =>
  String(s)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const STOP = new Set(['de', 'da', 'do', 'das', 'dos', 'com', 'sem', 'na', 'no', 'nas', 'nos', 'em', 'e', 'a', 'o', 'para', 'foco']);
const tokenize = (s) => norm(s).split(' ').filter((w) => w.length > 1 && !STOP.has(w));

// Normaliza o banco local na inicialização
export const LOCAL_EXERCISES = EXERCISES_RAW.map((raw) => {
  const aliases = raw.al || [];
  const gifUrl = raw.loc ? `./assets/exercises/${raw.id}.gif` : `${MEDIA_BASE}/${raw.id}.gif`;
  const searchText = norm([raw.n, raw.e, ...aliases].join(' '));
  return {
    id: `edb:${raw.id}`,
    exerciseId: raw.id,
    name: raw.n,
    nameEn: raw.e,
    muscle: raw.m || 'other',
    equipment: raw.eq || '',
    gifUrl,
    offlineGif: !!raw.loc,
    curated: !!raw.cur,
    aliases,
    instructions: raw.ins || [],
    source: raw.loc ? 'local' : 'exercisedb',
    _norm: norm(raw.n),
    _normAliases: aliases.map(norm),
    _search: searchText,
    _tokens: new Set(tokenize(searchText)),
  };
});

const LOCAL_BY_ID = new Map(LOCAL_EXERCISES.map((ex) => [ex.exerciseId, ex]));

export function getLocalExerciseById(exerciseId) {
  return exerciseId ? LOCAL_BY_ID.get(exerciseId) || null : null;
}

export function getKnownExerciseId(name = '') {
  const m = matchLocalExercise(name);
  return m?.exerciseId || null;
}

export function getKnownGifUrl(name = '') {
  const m = matchLocalExercise(name);
  return m?.gifUrl || '';
}

/** Retorna todos os exercícios locais de um grupo muscular (curados primeiro) */
export function getLocalExercisesByMuscle(muscleKey) {
  if (!muscleKey) return LOCAL_EXERCISES;
  return LOCAL_EXERCISES.filter((ex) => ex.muscle === muscleKey);
}

/** Busca instantânea e offline no banco local (AND por tokens + ranqueamento por relevância) */
export function searchLocalExercises(query, { muscleHint, limit = 30 } = {}) {
  const q = norm(query);
  if (!q) {
    const pool = muscleHint ? getLocalExercisesByMuscle(muscleHint) : LOCAL_EXERCISES;
    return pool.slice(0, limit);
  }

  const terms = tokenize(q);
  const rawTerms = q.split(' ').filter(Boolean);
  const activeTerms = terms.length ? terms : rawTerms;
  const scored = [];

  for (const ex of LOCAL_EXERCISES) {
    if (muscleHint && ex.muscle !== muscleHint) continue;
    const hay = ex._search;
    if (!activeTerms.every((t) => hay.includes(t))) continue;

    let score = ex.curated ? 50 : 0;
    if (ex.offlineGif) score += 20;
    if (ex._norm === q || ex._normAliases.includes(q)) score += 150;
    else if (ex._norm.startsWith(q) || ex._normAliases.some((a) => a.startsWith(q))) score += 80;

    // Bônus quando todos os tokens casam palavras inteiras
    if (activeTerms.every((t) => ex._tokens.has(t))) score += 30;

    // Penaliza variantes unilaterais se o usuário não pediu
    const wantsSingle = /unilateral|single|one|alternad|serrote|bulgaro/.test(q);
    if (!wantsSingle && /single|one arm|one leg|unilateral/.test(hay)) score -= 25;

    score -= Math.min(20, ex._norm.length * 0.25);
    scored.push({ ex, score });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((s) => s.ex);
}

/**
 * Encontra o melhor exercício do banco interno para qualquer nome (usado no Importer de PDF,
 * na inicialização de sessão e no "Como fazer").
 */
export function matchLocalExercise(name = '', muscleHint) {
  const q = norm(name);
  if (!q) return null;

  // 1. Match exato por nome ou alias (garante 100% de acerto para os 25 exercícios do PDF)
  for (const ex of LOCAL_EXERCISES) {
    if (ex._norm === q || ex._normAliases.includes(q)) return ex;
  }

  // 2. Busca estrita por tokens (com e sem filtro de músculo)
  const strict = searchLocalExercises(name, { muscleHint, limit: 1 });
  if (strict[0]) return strict[0];
  if (muscleHint) {
    const anyMuscle = searchLocalExercises(name, { limit: 1 });
    if (anyMuscle[0]) return anyMuscle[0];
  }

  // 3. Similaridade parcial por sobreposição de tokens (para nomes ligeiramente diferentes em fichas)
  const qToks = tokenize(q);
  if (!qToks.length) return null;
  let best = null;
  let bestScore = 0;
  for (const ex of LOCAL_EXERCISES) {
    let hits = 0;
    for (const t of qToks) {
      if (ex._tokens.has(t) || ex._search.includes(t)) hits++;
    }
    if (hits === 0) continue;
    const coverage = hits / qToks.length;
    if (coverage < 0.6) continue;
    let score = coverage * 100 + (ex.curated ? 25 : 0) + (muscleHint && ex.muscle === muscleHint ? 20 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = ex;
    }
  }
  return best;
}

/** Traduz passo a passo das instruções (EN -> PT-BR) sob demanda via MyMemory (gratuito, com cache) */
export async function translateInstructions(steps = [], { signal } = {}) {
  if (!Array.isArray(steps) || !steps.length) return [];
  const key = steps.join(' || ');
  if (translationCache.has(key)) return translationCache.get(key);

  const translated = [];
  for (const step of steps) {
    try {
      const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(step)}&langpair=en|pt-BR`;
      const res = await fetch(url, { signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      const neural = (json?.matches || []).find((m) => m?.model === 'neural' && m?.translation);
      const rawText = neural?.translation || json?.responseData?.translatedText || step;
      const clean = String(rawText).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
      translated.push(clean || step);
    } catch (err) {
      if (err?.name === 'AbortError') throw err;
      translated.push(step);
    }
  }
  translationCache.set(key, translated);
  return translated;
}

/** Busca o exercício mais fiel possível para a função "Como fazer" durante o treino (local primeiro!) */
export async function findBestExerciseMatch(exercise, { signal } = {}) {
  const id = typeof exercise === 'object' ? exercise?.exerciseId : null;
  const name = typeof exercise === 'string' ? exercise : (exercise?.name || '');
  const muscle = typeof exercise === 'object' ? exercise?.muscle : undefined;

  if (id) {
    const byId = getLocalExerciseById(id);
    if (byId) return byId;
  }

  const local = matchLocalExercise(name, muscle);
  if (local) return local;

  // Fallback online apenas se não existir no banco interno de 583 exercícios
  return searchExerciseDbOnline(name, { signal, limit: 1 }).then((r) => r[0] || null).catch(() => null);
}

/** Fallback online opcional (usado apenas se a busca local não encontrar nada) */
export async function searchExerciseDbOnline(query, { signal, limit = 15 } = {}) {
  const q = norm(query);
  if (q.length < 3) return [];
  if (onlineCache.has(q)) return onlineCache.get(q);

  const res = await fetch(`${BASE}?name=${encodeURIComponent(q)}&limit=${limit}`, { signal });
  if (!res.ok) return [];
  const ct = res.headers.get('content-type') || '';
  if (!ct.includes('json')) return [];
  const json = await res.json();
  const list = (json?.data || []).map((item) => ({
    id: `edb:${item.exerciseId}`,
    exerciseId: item.exerciseId,
    name: item.name,
    nameEn: item.name,
    muscle: guessMuscle(item.name || ''),
    equipment: (item.equipments || [])[0] || '',
    gifUrl: item.gifUrl || `${MEDIA_BASE}/${item.exerciseId}.gif`,
    instructions: (item.instructions || []).map((s) => s.replace(/^Step:\s*\d+\s*/i, '')),
    source: 'exercisedb',
  }));
  onlineCache.set(q, list);
  return list;
}

// Mantém exports utilitários para scripts/compatibilidade
export const translateEquipment = (eq = '') => eq;
export const translateExerciseName = (raw = '') => raw;
