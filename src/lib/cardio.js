// Modalidades de cardio com MET (ACSM) e estimativa de passos/min para atividades com passo
export const CARDIO_TYPES = [
  { id: 'treadmill_walk', label: 'Esteira (caminhada)', shortLabel: 'Esteira', icon: 'walk', met: 4.3, countsSteps: true, stepsPerMin: 108 },
  { id: 'treadmill_run', label: 'Esteira (corrida)', shortLabel: 'Corrida', icon: 'run', met: 9.8, countsSteps: true, stepsPerMin: 162 },
  { id: 'outdoor_run', label: 'Correr na rua', shortLabel: 'Rua', icon: 'run', met: 10.0, countsSteps: true, stepsPerMin: 166 },
  { id: 'outdoor_walk', label: 'Caminhada', shortLabel: 'Caminhada', icon: 'walk', met: 3.8, countsSteps: true, stepsPerMin: 102 },
  { id: 'stairs', label: 'Escada', shortLabel: 'Escada', icon: 'stairs', met: 8.8, countsSteps: true, stepsPerMin: 92 },
  { id: 'jump_rope', label: 'Pular corda', shortLabel: 'Corda', icon: 'rope', met: 11.5, countsSteps: true, stepsPerMin: 120 },
  { id: 'bike', label: 'Bicicleta', shortLabel: 'Bike', icon: 'bike', met: 7.0, countsSteps: false, stepsPerMin: 0 },
  { id: 'elliptical', label: 'Elíptico', shortLabel: 'Elíptico', icon: 'elliptical', met: 5.5, countsSteps: false, stepsPerMin: 0 },
  { id: 'hiit', label: 'HIIT', shortLabel: 'HIIT', icon: 'hiit', met: 8.5, countsSteps: false, stepsPerMin: 0 },
];

export const INTENSITIES = [
  { id: 'light', label: 'Leve', mult: 0.85 },
  { id: 'moderate', label: 'Moderado', mult: 1.0 },
  { id: 'intense', label: 'Intenso', mult: 1.2 },
];

/**
 * Configuração das modalidades na tela "Preparar cardio".
 * Cada modalidade define ambientes suportados (Ar livre com GPS / Esteira / Academia),
 * metas disponíveis e ajustes do aparelho quando indoor.
 */
export const PREPARE_ACTIVITIES = [
  {
    id: 'run',
    label: 'Corrida',
    icon: 'run',
    outdoorTypeId: 'outdoor_run',
    indoorTypeId: 'treadmill_run',
    supportsOutdoor: true,
    indoorLabel: 'Esteira',
    indoorDesc: 'Estimativa ao vivo com ajuste final da máquina',
    defaultEnv: 'indoor',
    goals: ['free', 'time', 'distance', 'calories'],
    speedLabel: 'Velocidade inicial',
    speedUnit: 'km/h',
    speedDefault: 8,
    speedMin: 4,
    speedMax: 24,
    speedStep: 0.5,
    hasIncline: true,
    inclineDefault: 0,
    inclineMax: 15,
    countsSteps: true,
    stepsPerMin: 162,
    baseMet: 9.8,
  },
  {
    id: 'walk',
    label: 'Caminhada',
    icon: 'walk',
    outdoorTypeId: 'outdoor_walk',
    indoorTypeId: 'treadmill_walk',
    supportsOutdoor: true,
    indoorLabel: 'Esteira',
    indoorDesc: 'Estimativa ao vivo com ajuste final da máquina',
    defaultEnv: 'outdoor',
    goals: ['free', 'time', 'distance', 'calories'],
    speedLabel: 'Velocidade inicial',
    speedUnit: 'km/h',
    speedDefault: 5.5,
    speedMin: 2,
    speedMax: 10,
    speedStep: 0.5,
    hasIncline: true,
    inclineDefault: 0,
    inclineMax: 15,
    countsSteps: true,
    stepsPerMin: 106,
    baseMet: 4.0,
  },
  {
    id: 'bike',
    label: 'Bicicleta',
    icon: 'bike',
    outdoorTypeId: 'bike',
    indoorTypeId: 'bike',
    supportsOutdoor: true,
    indoorLabel: 'Academia',
    indoorDesc: 'Leitura indoor com ajustes manuais e correção final',
    defaultEnv: 'outdoor',
    goals: ['free', 'time', 'distance', 'calories'],
    speedLabel: 'Velocidade inicial',
    speedUnit: 'km/h',
    speedDefault: 18,
    speedMin: 8,
    speedMax: 45,
    speedStep: 1,
    hasIncline: true,
    inclineDefault: 0,
    inclineMax: 15,
    countsSteps: false,
    stepsPerMin: 0,
    baseMet: 7.0,
  },
  {
    id: 'stairs',
    label: 'Escada',
    icon: 'stairs',
    outdoorTypeId: 'stairs',
    indoorTypeId: 'stairs',
    supportsOutdoor: false,
    indoorLabel: 'Academia',
    indoorDesc: 'Leitura indoor com ajustes manuais e correção final',
    defaultEnv: 'indoor',
    goals: ['free', 'time', 'steps', 'calories'],
    speedLabel: 'Velocidade',
    speedUnit: 'degraus/min',
    speedDefault: 60,
    speedMin: 20,
    speedMax: 160,
    speedStep: 5,
    hasIncline: true,
    inclineDefault: 0,
    inclineMax: 15,
    countsSteps: true,
    stepsPerMin: 60,
    baseMet: 8.8,
  },
  {
    id: 'elliptical',
    label: 'Elíptico',
    icon: 'elliptical',
    outdoorTypeId: 'elliptical',
    indoorTypeId: 'elliptical',
    supportsOutdoor: false,
    indoorLabel: 'Academia',
    indoorDesc: 'Leitura indoor com ajustes manuais e correção final',
    defaultEnv: 'indoor',
    goals: ['free', 'time', 'distance', 'calories'],
    speedLabel: 'Velocidade',
    speedUnit: 'km/h',
    speedDefault: 7,
    speedMin: 3,
    speedMax: 16,
    speedStep: 0.5,
    hasIncline: true,
    inclineDefault: 0,
    inclineMax: 15,
    countsSteps: false,
    stepsPerMin: 0,
    baseMet: 5.5,
  },
  {
    id: 'jump_rope',
    label: 'Pular corda',
    icon: 'rope',
    outdoorTypeId: 'jump_rope',
    indoorTypeId: 'jump_rope',
    supportsOutdoor: false,
    indoorLabel: 'Academia',
    indoorDesc: 'Leitura indoor com ajustes manuais e correção final',
    defaultEnv: 'indoor',
    goals: ['free', 'time', 'calories'],
    speedLabel: 'Ritmo',
    speedUnit: 'pulos/min',
    speedDefault: 110,
    speedMin: 60,
    speedMax: 180,
    speedStep: 10,
    hasIncline: false,
    inclineDefault: 0,
    inclineMax: 0,
    countsSteps: true,
    stepsPerMin: 110,
    baseMet: 11.5,
  },
  {
    id: 'hiit',
    label: 'HIIT',
    icon: 'hiit',
    outdoorTypeId: 'hiit',
    indoorTypeId: 'hiit',
    supportsOutdoor: false,
    indoorLabel: 'Academia',
    indoorDesc: 'Leitura indoor com ajustes manuais e correção final',
    defaultEnv: 'indoor',
    goals: ['free', 'time', 'calories'],
    speedLabel: 'Intensidade',
    speedUnit: 'nível',
    speedDefault: 6,
    speedMin: 1,
    speedMax: 10,
    speedStep: 1,
    hasIncline: false,
    inclineDefault: 0,
    inclineMax: 0,
    countsSteps: false,
    stepsPerMin: 0,
    baseMet: 8.5,
  },
];

export const prepareActivityById = (id) =>
  PREPARE_ACTIVITIES.find((a) => a.id === id) || PREPARE_ACTIVITIES[0];

/** Mapeia um typeId legado (ex: outdoor_run, treadmill_walk, bike, stairs) para { activityId, env } */
export function resolvePreparePreset(typeId) {
  switch (typeId) {
    case 'outdoor_run':
    case 'run':
      return { activityId: 'run', env: 'outdoor' };
    case 'treadmill_run':
      return { activityId: 'run', env: 'indoor' };
    case 'outdoor_walk':
    case 'walk':
      return { activityId: 'walk', env: 'outdoor' };
    case 'treadmill_walk':
      return { activityId: 'walk', env: 'indoor' };
    case 'bike':
      return { activityId: 'bike', env: 'outdoor' };
    case 'stairs':
      return { activityId: 'stairs', env: 'indoor' };
    case 'elliptical':
      return { activityId: 'elliptical', env: 'indoor' };
    case 'jump_rope':
      return { activityId: 'jump_rope', env: 'indoor' };
    case 'hiit':
      return { activityId: 'hiit', env: 'indoor' };
    default:
      return { activityId: 'run', env: 'outdoor' };
  }
}

export const cardioById = (id) => CARDIO_TYPES.find((c) => c.id === id) || CARDIO_TYPES[0];

/**
 * Calcula calorias gastas (MET × peso × horas) e passos estimados (quando aplicável).
 */
export function calcCardio({ type, seconds, weightKg, intensityMult = 1 }) {
  const sec = Math.max(0, +seconds || 0);
  const kg = Math.max(30, +weightKg || 70);
  const kcal = Math.round(type.met * intensityMult * kg * (sec / 3600));
  const stepFactor = 0.85 + 0.15 * intensityMult;
  const steps = type.countsSteps ? Math.round(type.stepsPerMin * stepFactor * (sec / 60)) : 0;
  return { kcal, steps };
}

/**
 * Calcula kcal perdidas para cardio com GPS combinando distância real e tempo.
 * - Corrida: ~1.036 kcal × peso(kg) × km (ou fallback por MET se parado/baixa distância)
 * - Caminhada: ~0.65 kcal × peso(kg) × km
 * - Bicicleta: MET ajustado pela velocidade média (km/h) × peso × horas
 */
export function calcGpsCardio({ activityId, seconds, distanceKm, weightKg }) {
  const sec = Math.max(0, +seconds || 0);
  const km = Math.max(0, +distanceKm || 0);
  const kg = Math.max(30, +weightKg || 70);
  const hours = sec / 3600;
  const avgSpeedKmh = hours > 0 ? km / hours : 0;

  let kcal = 0;
  let steps = 0;

  if (activityId === 'run') {
    if (km >= 0.05) {
      kcal = Math.round(kg * km * 1.036);
      steps = Math.round(km * 1250);
    } else {
      kcal = Math.round(8.5 * kg * hours);
      steps = Math.round(155 * (sec / 60));
    }
  } else if (activityId === 'walk') {
    if (km >= 0.03) {
      kcal = Math.round(kg * km * 0.65);
      steps = Math.round(km * 1350);
    } else {
      kcal = Math.round(3.8 * kg * hours);
      steps = Math.round(102 * (sec / 60));
    }
  } else if (activityId === 'bike') {
    let met = 6.8;
    if (avgSpeedKmh >= 25) met = 10.0;
    else if (avgSpeedKmh >= 20) met = 8.5;
    else if (avgSpeedKmh >= 15) met = 6.8;
    else if (avgSpeedKmh > 0) met = 5.0;
    kcal = Math.round(met * kg * hours);
    steps = 0;
  } else {
    const act = prepareActivityById(activityId);
    kcal = Math.round(act.baseMet * kg * hours);
    steps = act.countsSteps ? Math.round(act.stepsPerMin * (sec / 60)) : 0;
  }

  return { kcal, steps };
}

/**
 * Calcula MET ajustado por velocidade e inclinação para cardio indoor (Esteira / Academia)
 */
export function calcIndoorCardio({ activityId, seconds, speed, incline = 0, weightKg }) {
  const act = prepareActivityById(activityId);
  const sec = Math.max(0, +seconds || 0);
  const kg = Math.max(30, +weightKg || 70);
  const hours = sec / 3600;
  const incBonus = Math.max(0, +incline || 0) * 0.045; // +4.5% de esforço por 1% de inclinação
  const speedRatio = act.speedDefault > 0 ? Math.max(0.4, (+speed || act.speedDefault) / act.speedDefault) : 1;

  const met = act.baseMet * (0.65 + 0.35 * speedRatio) * (1 + incBonus);
  const kcal = Math.round(met * kg * hours);

  let distanceKm = 0;
  let steps = 0;
  let stairSteps = 0;

  if (act.speedUnit === 'km/h') {
    distanceKm = Math.round(((+speed || act.speedDefault) * hours) * 100) / 100;
    if (act.countsSteps) {
      steps = Math.round(act.stepsPerMin * (0.7 + 0.3 * speedRatio) * (sec / 60));
    }
  } else if (act.id === 'stairs') {
    stairSteps = Math.round((+speed || act.speedDefault) * (sec / 60));
    steps = stairSteps;
  } else if (act.countsSteps) {
    steps = Math.round((+speed || act.stepsPerMin) * (sec / 60));
  }

  return { kcal, distanceKm, steps, stairSteps };
}
