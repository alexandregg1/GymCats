/**
 * Integração com ExerciseDB v1 API (uso pessoal / não comercial — atribuição AscendAPI).
 * Endpoint gratuito: https://oss.exercisedb.dev/api/v1/exercises
 * Inclui tradução instantânea PT-BR, filtro AND por relevância, IDs canônicos verificados
 * e tradução sob demanda das instruções.
 */
import { guessMuscle } from './muscles.js';

const BASE = 'https://oss.exercisedb.dev/api/v1/exercises';
const MEDIA_BASE = 'https://static.exercisedb.dev/media';
const cache = new Map();
const idCache = new Map();
const translationCache = new Map();

// Mapeamento das 12 chaves de MUSCLES do GymCats -> filtro na ExerciseDB v1
const MUSCLE_TO_QUERY = {
  chest: { bodyParts: 'chest' },
  shoulders: { bodyParts: 'shoulders' },
  biceps: { targetMuscles: 'biceps' },
  triceps: { targetMuscles: 'triceps' },
  forearm: { bodyParts: 'lower arms' },
  lats: { bodyParts: 'back' },
  abs: { bodyParts: 'waist' },
  quads: { targetMuscles: 'quadriceps' },
  hams: { targetMuscles: 'hamstrings' },
  glutes: { targetMuscles: 'glutes' },
  calves: { bodyParts: 'lower legs' },
  other: { bodyParts: 'cardio' },
};

// IDs canônicos verificados na ExerciseDB v1 para evitar conflitos em "Como fazer" e miniaturas
const KNOWN_EXERCISES = {
  'stiff': 'o6LqKKP', // barbell romanian deadlift
  'levantamento terra romeno': 'o6LqKKP',
  'panturrilha sentado': 'bOOdeyc', // Machine Seated Calf Raise
  'mesa flexora': '17lJ1kr', // Machine Lying Leg Curl
  'cadeira flexora': 'Zg3XY7P', // Machine Seated Leg Curl
  'cadeira extensora': 'my33uHU', // Machine Leg Extension
  'supino reto': 'EIeI8Vf', // barbell bench press
  'supino inclinado': '3TZduzM', // barbell incline bench press
  'remada baixa': 'A3P4O0R', // cable seated row
  'rosca direta': '25GPyDY', // barbell curl
  'crossover': '0CXGHya', // Cable Crossover
  'triceps frances': '1cTf2Ux', // EZ-Bar Standing French Press
};

const TARGET_TO_MUSCLE = {
  pectorals: 'chest',
  chest: 'chest',
  deltoids: 'shoulders',
  delts: 'shoulders',
  shoulders: 'shoulders',
  biceps: 'biceps',
  triceps: 'triceps',
  forearms: 'forearm',
  'lower arms': 'forearm',
  lats: 'lats',
  'upper back': 'lats',
  traps: 'lats',
  'erector spinae': 'lats',
  spine: 'lats',
  back: 'lats',
  abdominals: 'abs',
  abs: 'abs',
  waist: 'abs',
  obliques: 'abs',
  quadriceps: 'quads',
  quads: 'quads',
  adductors: 'quads',
  hamstrings: 'hams',
  glutes: 'glutes',
  abductors: 'glutes',
  calves: 'calves',
  'lower legs': 'calves',
  'cardiovascular system': 'other',
  cardio: 'other',
};

const EQUIP_PT = {
  barbell: 'Barra',
  dumbbell: 'Halter',
  cable: 'Cabo',
  bodyweight: 'Peso corporal',
  'body weight': 'Peso corporal',
  machine: 'Máquina',
  'leverage machine': 'Máquina',
  'smith machine': 'Smith',
  'ez bar': 'Barra W',
  'ez barbell': 'Barra W',
  kettlebell: 'Kettlebell',
  band: 'Elástico',
  'resistance band': 'Elástico',
  assisted: 'Assistido',
  'medicine ball': 'Medicine ball',
  'stability ball': 'Bola suíça',
  rope: 'Corda',
  weighted: 'Com carga',
};

// Regras de busca PT -> consulta focada na ExerciseDB (evita poluição OR da API)
const SEARCH_RULES = [
  { pt: 'mesa flexora', apiName: 'curl', required: ['lying', 'curl'], filter: { targetMuscles: 'hamstrings' } },
  { pt: 'cadeira flexora', apiName: 'curl', required: ['seated', 'curl'], filter: { targetMuscles: 'hamstrings' } },
  { pt: 'flexora', apiName: 'curl', required: ['curl'], filter: { targetMuscles: 'hamstrings' } },
  { pt: 'cadeira extensora', apiName: 'extension', required: ['leg', 'extension'], filter: { targetMuscles: 'quadriceps' } },
  { pt: 'extensora', apiName: 'extension', required: ['leg', 'extension'], filter: { targetMuscles: 'quadriceps' } },
  { pt: 'stiff', apiName: 'romanian', required: ['deadlift'] },
  { pt: 'panturrilha sentado', apiName: 'calf', required: ['seated', 'calf', 'raise'], filter: { bodyParts: 'lower legs' } },
  { pt: 'panturrilha em pe', apiName: 'calf', required: ['standing', 'calf', 'raise'], filter: { bodyParts: 'lower legs' } },
  { pt: 'panturrilha', apiName: 'calf', required: ['calf', 'raise'], filter: { bodyParts: 'lower legs' } },
  { pt: 'supino inclinado', apiName: 'incline', required: ['incline', 'press'], filter: { bodyParts: 'chest' } },
  { pt: 'supino declinado', apiName: 'decline', required: ['decline', 'press'], filter: { bodyParts: 'chest' } },
  { pt: 'supino reto', apiName: 'bench', required: ['bench', 'press'], filter: { bodyParts: 'chest' } },
  { pt: 'supino', apiName: 'bench', required: ['press'], filter: { bodyParts: 'chest' } },
  { pt: 'crucifixo', apiName: 'fly', required: ['fly'], filter: { bodyParts: 'chest' } },
  { pt: 'voador', apiName: 'fly', required: ['fly'], filter: { bodyParts: 'chest' } },
  { pt: 'peck deck', apiName: 'fly', required: ['fly'], filter: { bodyParts: 'chest' } },
  { pt: 'crossover', apiName: 'crossover', required: ['crossover'], filter: { bodyParts: 'chest' } },
  { pt: 'flexao de braco', apiName: 'push', required: ['push'], filter: { bodyParts: 'chest' } },
  { pt: 'flexao', apiName: 'push', required: ['push'], filter: { bodyParts: 'chest' } },
  { pt: 'elevacao lateral', apiName: 'lateral', required: ['lateral', 'raise'], filter: { bodyParts: 'shoulders' } },
  { pt: 'elevacao frontal', apiName: 'front', required: ['front', 'raise'], filter: { bodyParts: 'shoulders' } },
  { pt: 'desenvolvimento', apiName: 'press', required: ['press'], filter: { bodyParts: 'shoulders' } },
  { pt: 'encolhimento', apiName: 'shrug', required: ['shrug'] },
  { pt: 'rosca martelo', apiName: 'hammer', required: ['hammer', 'curl'], filter: { targetMuscles: 'biceps' } },
  { pt: 'rosca scott', apiName: 'preacher', required: ['preacher', 'curl'], filter: { targetMuscles: 'biceps' } },
  { pt: 'rosca punho', apiName: 'wrist', required: ['wrist', 'curl'], filter: { bodyParts: 'lower arms' } },
  { pt: 'rosca', apiName: 'curl', required: ['curl'], filter: { targetMuscles: 'biceps' } },
  { pt: 'triceps corda', apiName: 'pushdown', required: ['pushdown'], filter: { targetMuscles: 'triceps' } },
  { pt: 'triceps pulley', apiName: 'pushdown', required: ['pushdown'], filter: { targetMuscles: 'triceps' } },
  { pt: 'triceps testa', apiName: 'skull', required: ['skull'], filter: { targetMuscles: 'triceps' } },
  { pt: 'triceps frances', apiName: 'french', required: ['french'], filter: { targetMuscles: 'triceps' } },
  { pt: 'triceps', apiName: 'tricep', required: [], filter: { targetMuscles: 'triceps' } },
  { pt: 'mergulho', apiName: 'dip', required: ['dip'] },
  { pt: 'puxada', apiName: 'pulldown', required: ['pulldown'], filter: { bodyParts: 'back' } },
  { pt: 'remada baixa', apiName: 'seated', required: ['seated', 'row'], filter: { bodyParts: 'back' } },
  { pt: 'remada curvada', apiName: 'bent', required: ['row'], filter: { bodyParts: 'back' } },
  { pt: 'remada unilateral', apiName: 'row', required: ['row'], filter: { bodyParts: 'back' } },
  { pt: 'remada', apiName: 'row', required: ['row'], filter: { bodyParts: 'back' } },
  { pt: 'barra fixa', apiName: 'pull', required: ['pull'], filter: { bodyParts: 'back' } },
  { pt: 'levantamento terra', apiName: 'deadlift', required: ['deadlift'] },
  { pt: 'terra', apiName: 'deadlift', required: ['deadlift'] },
  { pt: 'agachamento bulgaro', apiName: 'split', required: ['split', 'squat'], filter: { bodyParts: 'upper legs' } },
  { pt: 'hack squat', apiName: 'hack', required: ['hack', 'squat'], filter: { bodyParts: 'upper legs' } },
  { pt: 'agachamento', apiName: 'squat', required: ['squat'], filter: { bodyParts: 'upper legs' } },
  { pt: 'leg press', apiName: 'press', required: ['leg', 'press'], filter: { bodyParts: 'upper legs' } },
  { pt: 'afundo', apiName: 'lunge', required: ['lunge'], filter: { bodyParts: 'upper legs' } },
  { pt: 'passada', apiName: 'lunge', required: ['lunge'], filter: { bodyParts: 'upper legs' } },
  { pt: 'elevacao pelvica', apiName: 'thrust', required: ['thrust'], filter: { targetMuscles: 'glutes' } },
  { pt: 'abdutora', apiName: 'abduction', required: ['abduction'] },
  { pt: 'adutora', apiName: 'adduction', required: ['adduction'] },
  { pt: 'gluteo', apiName: 'glute', required: [], filter: { targetMuscles: 'glutes' } },
  { pt: 'abdominal', apiName: 'crunch', required: ['crunch'], filter: { bodyParts: 'waist' } },
  { pt: 'prancha', apiName: 'plank', required: ['plank'], filter: { bodyParts: 'waist' } },
];

// Equipamentos extraídos do nome em inglês para posicionar no final em português natural
const EQUIP_SUFFIX = [
  [/\bez[-\s]?barbell\b/gi, 'com barra W'],
  [/\bez[-\s]?bar\b/gi, 'com barra W'],
  [/\bsmith\s+machine\b/gi, 'no Smith'],
  [/\bsmith\b/gi, 'no Smith'],
  [/\bleverage\s+machine\b/gi, 'na máquina'],
  [/\blever\b/gi, 'na máquina'],
  [/\bmachine\b/gi, 'na máquina'],
  [/\bsled\b/gi, 'na máquina'],
  [/\bbarbell\b/gi, 'com barra'],
  [/\bdumbbell\b/gi, 'com halter'],
  [/\bcable\b/gi, 'no cabo'],
  [/\bkettlebell\b/gi, 'com kettlebell'],
  [/\bresistance\s+band\b/gi, 'com elástico'],
  [/\bband\b/gi, 'com elástico'],
  [/\bmedicine\s+ball\b/gi, 'com medicine ball'],
  [/\bstability\s+ball\b/gi, 'na bola suíça'],
  [/\bsuspension\b/gi, 'no TRX'],
  [/\bbody\s*weight\b/gi, '(peso corporal)'],
  [/\bassisted\b/gi, 'assistido'],
  [/\bweighted\b/gi, 'com carga'],
];

// Movimentos compostos (mais específicos primeiro)
const MOVEMENT_PHRASES = [
  [/\bchest\s+supported\s+row\b/gi, 'Remada apoiada no banco'],
  [/\bbent[-\s]over\s+row\b/gi, 'Remada curvada'],
  [/\bupright\s+row\b/gi, 'Remada alta'],
  [/\bseated\s+row\b/gi, 'Remada sentada'],
  [/\binverted\s+row\b/gi, 'Remada invertida'],
  [/\bt[-\s]bar\s+row\b/gi, 'Remada cavalinho'],
  [/\brenegade\s+row\b/gi, 'Remada renegada'],
  [/\bhigh\s+row\b/gi, 'Remada alta'],
  [/\blow\s+row\b/gi, 'Remada baixa'],
  [/\bincline\s+bench\s+press\b/gi, 'Supino inclinado'],
  [/\bdecline\s+bench\s+press\b/gi, 'Supino declinado'],
  [/\bclose[-\s]grip\s+bench\s+press\b/gi, 'Supino pegada fechada'],
  [/\bwide[-\s]grip\s+bench\s+press\b/gi, 'Supino pegada aberta'],
  [/\bbench\s+press\b/gi, 'Supino reto'],
  [/\bchest\s+press\b/gi, 'Supino'],
  [/\bfloor\s+press\b/gi, 'Supino no solo'],
  [/\breverse\s+fly(?:e)?s?\b/gi, 'Crucifixo invertido'],
  [/\brear\s+delt\s+fly(?:e)?s?\b/gi, 'Crucifixo invertido'],
  [/\bincline\s+fly(?:e)?s?\b/gi, 'Crucifixo inclinado'],
  [/\bdecline\s+fly(?:e)?s?\b/gi, 'Crucifixo declinado'],
  [/\bchest\s+fly(?:e)?s?\b/gi, 'Crucifixo'],
  [/\bpec\s+deck\b/gi, 'Peck deck'],
  [/\blat\s+pulldown\b/gi, 'Puxada alta'],
  [/\bpulldown\b/gi, 'Puxada'],
  [/\bpull[-\s]ups?\b/gi, 'Barra fixa'],
  [/\bchin[-\s]ups?\b/gi, 'Barra fixa supinada'],
  [/\bromanian\s+deadlift\b/gi, 'Stiff (terra romeno)'],
  [/\bstiff[-\s]leg(?:ged)?\s+deadlift\b/gi, 'Stiff'],
  [/\bsumo\s+deadlift\b/gi, 'Terra sumô'],
  [/\bdeadlifts?\b/gi, 'Levantamento terra'],
  [/\bbulgarian\s+split\s+squat\b/gi, 'Agachamento búlgaro'],
  [/\bfront\s+squat\b/gi, 'Agachamento frontal'],
  [/\bhack\s+squat\b/gi, 'Agachamento hack'],
  [/\bgoblet\s+squat\b/gi, 'Agachamento goblet'],
  [/\bsumo\s+squat\b/gi, 'Agachamento sumô'],
  [/\bsplit\s+squat\b/gi, 'Agachamento afundo'],
  [/\bsquats?\b/gi, 'Agachamento'],
  [/\bleg\s+press\b/gi, 'Leg press'],
  [/\bleg\s+extensions?\b/gi, 'Cadeira extensora'],
  [/\blying\s+leg\s+curls?\b/gi, 'Mesa flexora'],
  [/\bseated\s+leg\s+curls?\b/gi, 'Cadeira flexora'],
  [/\bstanding\s+leg\s+curls?\b/gi, 'Flexora em pé'],
  [/\bleg\s+curls?\b/gi, 'Flexora'],
  [/\bhip\s+thrusts?\b/gi, 'Elevação pélvica'],
  [/\bglute\s+bridges?\b/gi, 'Ponte de glúteos'],
  [/\bcalf\s+raises?\b/gi, 'Elevação de panturrilha'],
  [/\blateral\s+raises?\b/gi, 'Elevação lateral'],
  [/\bfront\s+raises?\b/gi, 'Elevação frontal'],
  [/\barnold\s+press\b/gi, 'Desenvolvimento Arnold'],
  [/\bshoulder\s+press\b/gi, 'Desenvolvimento'],
  [/\boverhead\s+press\b/gi, 'Desenvolvimento'],
  [/\bmilitary\s+press\b/gi, 'Desenvolvimento militar'],
  [/\bface\s+pulls?\b/gi, 'Face pull'],
  [/\bshrugs?\b/gi, 'Encolhimento'],
  [/\bpreacher\s+curls?\b/gi, 'Rosca Scott'],
  [/\bhammer\s+curls?\b/gi, 'Rosca martelo'],
  [/\bconcentration\s+curls?\b/gi, 'Rosca concentrada'],
  [/\breverse\s+curls?\b/gi, 'Rosca inversa'],
  [/\bwrist\s+curls?\b/gi, 'Rosca punho'],
  [/\bspider\s+curls?\b/gi, 'Rosca spider'],
  [/\bbiceps?\s+curls?\b/gi, 'Rosca direta'],
  [/\bcurls?\b/gi, 'Rosca'],
  [/\bskull\s+crushers?\b/gi, 'Tríceps testa'],
  [/\bfrench\s+press\b/gi, 'Tríceps francês'],
  [/\btriceps?\s+pushdowns?\b/gi, 'Tríceps pulley'],
  [/\bpushdowns?\b/gi, 'Tríceps pulley'],
  [/\btriceps?\s+extensions?\b/gi, 'Tríceps extensão'],
  [/\bkickbacks?\b/gi, 'Coice'],
  [/\bchest\s+dips?\b/gi, 'Mergulho para peito'],
  [/\btriceps?\s+dips?\b/gi, 'Mergulho para tríceps'],
  [/\bbench\s+dips?\b/gi, 'Mergulho no banco'],
  [/\bdips?\b/gi, 'Mergulho'],
  [/\bpush[-\s]ups?\b/gi, 'Flexão de braço'],
  [/\bbicycle\s+crunch(?:es)?\b/gi, 'Abdominal bicicleta'],
  [/\breverse\s+crunch(?:es)?\b/gi, 'Abdominal infra'],
  [/\bcrunch(?:es)?\b/gi, 'Abdominal'],
  [/\bsit[-\s]ups?\b/gi, 'Abdominal completo'],
  [/\bhanging\s+leg\s+raises?\b/gi, 'Elevação de pernas na barra'],
  [/\bhanging\s+knee\s+raises?\b/gi, 'Elevação de joelhos na barra'],
  [/\bleg\s+raises?\b/gi, 'Elevação de pernas'],
  [/\bknee\s+raises?\b/gi, 'Elevação de joelhos'],
  [/\bside\s+plank\b/gi, 'Prancha lateral'],
  [/\bplanks?\b/gi, 'Prancha'],
  [/\brussian\s+twists?\b/gi, 'Rotação russa'],
  [/\bwalking\s+lunges?\b/gi, 'Passada'],
  [/\breverse\s+lunges?\b/gi, 'Afundo reverso'],
  [/\bside\s+lunges?\b/gi, 'Afundo lateral'],
  [/\blunges?\b/gi, 'Afundo'],
  [/\bstep[-\s]ups?\b/gi, 'Subida no banco'],
  [/\bhip\s+abductions?\b/gi, 'Cadeira abdutora'],
  [/\bhip\s+adductions?\b/gi, 'Cadeira adutora'],
  [/\bback\s+extensions?\b/gi, 'Extensão lombar'],
  [/\bhyperextensions?\b/gi, 'Hiperextensão lombar'],
  [/\bgood\s+mornings?\b/gi, 'Bom dia'],
  [/\bpullovers?\b/gi, 'Pullover'],
  [/\bcrossovers?\b/gi, 'Crossover'],
  [/\bfly(?:e)?s?\b/gi, 'Crucifixo'],
  [/\brows?\b/gi, 'Remada'],
  [/\bpress(?:es)?\b/gi, 'Press'],
  [/\bextensions?\b/gi, 'Extensão'],
  [/\braises?\b/gi, 'Elevação'],
  [/\bstretch(?:es)?\b/gi, 'Alongamento'],
];

// Modificadores de execução / pegada / posição
const MODIFIERS_PT = [
  [/\bone[-\s]arm\b/gi, 'unilateral'],
  [/\bsingle[-\s]arm\b/gi, 'unilateral'],
  [/\bone[-\s]leg\b/gi, 'unilateral'],
  [/\bsingle[-\s]leg\b/gi, 'unilateral'],
  [/\bwide[-\s]grip\b/gi, 'pegada aberta'],
  [/\bclose[-\s]grip\b/gi, 'pegada fechada'],
  [/\bnarrow[-\s]grip\b/gi, 'pegada fechada'],
  [/\breverse[-\s]grip\b/gi, 'pegada supinada'],
  [/\bunderhand\b/gi, 'pegada supinada'],
  [/\boverhand\b/gi, 'pegada pronada'],
  [/\bneutral[-\s]grip\b/gi, 'pegada neutra'],
  [/\bbehind[-\s]neck\b/gi, 'por trás da nuca'],
  [/\bstraight[-\s]arm\b/gi, 'braços estendidos'],
  [/\bbent[-\s]over\b/gi, 'curvado'],
  [/\bbent[-\s]knee\b/gi, 'joelhos flexionados'],
  [/\balternat(?:ing|e)\b/gi, 'alternado'],
  [/\bseated\b/gi, 'sentado'],
  [/\bstanding\b/gi, 'em pé'],
  [/\blying\b/gi, 'deitado'],
  [/\bkneeling\b/gi, 'ajoelhado'],
  [/\bincline\b/gi, 'inclinado'],
  [/\bdecline\b/gi, 'declinado'],
  [/\boverhead\b/gi, 'acima da cabeça'],
  [/\brope\b/gi, 'com corda'],
  [/\bv[-\s]bar\b/gi, 'com triângulo'],
  [/\bon\s+bench\b/gi, 'no banco'],
  [/\bon\s+floor\b/gi, 'no solo'],
  [/\bisometric\b/gi, 'isométrico'],
  [/\bhigh\b/gi, 'alto'],
  [/\blow\b/gi, 'baixo'],
  [/\bside\b/gi, 'lateral'],
  [/\brear\b/gi, 'posterior'],
  [/\bfront\b/gi, 'frontal'],
  [/\bupper\b/gi, 'superior'],
  [/\blower\b/gi, 'inferior'],
  [/\bchest\b/gi, 'peito'],
  [/\bback\b/gi, 'costas'],
  [/\bshoulders?\b/gi, 'ombro'],
  [/\btriceps?\b/gi, 'tríceps'],
  [/\bbiceps?\b/gi, 'bíceps'],
  [/\bforearms?\b/gi, 'antebraço'],
  [/\bglutes?\b/gi, 'glúteo'],
  [/\bcalves|calf\b/gi, 'panturrilha'],
  [/\babs|abdominals?\b/gi, 'abdominal'],
  [/\bhips?\b/gi, 'quadril'],
  [/\blegs?\b/gi, 'perna'],
  [/\barms?\b/gi, 'braço'],
  [/\bwrists?\b/gi, 'punho'],
  [/\bneck\b/gi, 'pescoço'],
  [/\btwist\b/gi, 'rotação'],
  [/\bhold\b/gi, 'isometria'],
  [/\bwith\b/gi, 'com'],
  [/\bto\b/gi, 'para'],
];

const norm = (s = '') => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
const capitalize = (s = '') => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '');

export function getKnownExerciseId(name = '') {
  const n = norm(name);
  if (KNOWN_EXERCISES[n]) return KNOWN_EXERCISES[n];
  for (const [k, id] of Object.entries(KNOWN_EXERCISES)) {
    if (n === k || (k.length >= 5 && n.includes(k))) return id;
  }
  return null;
}

export function getKnownGifUrl(name = '') {
  const id = getKnownExerciseId(name);
  return id ? `${MEDIA_BASE}/${id}.gif` : '';
}

export function translateEquipment(eq) {
  if (!eq) return '';
  const k = norm(eq);
  return EQUIP_PT[k] || capitalize(eq);
}

/** Traduz nomes de exercícios da ExerciseDB (EN) para português natural de academia */
export function translateExerciseName(raw = '') {
  let work = String(raw || '').trim();
  if (!work) return '';

  const equips = [];
  for (const [re, pt] of EQUIP_SUFFIX) {
    if (re.test(work)) {
      if (!equips.includes(pt)) equips.push(pt);
      work = work.replace(re, ' ');
    }
  }

  let movement = '';
  for (const [re, pt] of MOVEMENT_PHRASES) {
    if (re.test(work)) {
      movement = pt;
      work = work.replace(re, ' ');
      break;
    }
  }

  for (const [re, pt] of MODIFIERS_PT) {
    work = work.replace(re, pt);
  }

  const rest = work.replace(/[()[\],/]+/g, ' ').replace(/\s+/g, ' ').trim();
  const parts = [];
  if (movement) parts.push(movement);
  if (rest) parts.push(rest);
  if (equips.length) parts.push(equips[0]);

  const joined = parts.join(' ').replace(/\s+/g, ' ').trim();
  return capitalize(joined || raw);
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

function mapMuscle(item, fallbackMuscle) {
  for (const t of item.targetMuscles || []) {
    const m = TARGET_TO_MUSCLE[norm(t)];
    if (m) return m;
  }
  for (const b of item.bodyParts || []) {
    const m = TARGET_TO_MUSCLE[norm(b)];
    if (m) return m;
  }
  return fallbackMuscle || guessMuscle(item.name || '');
}

function normalizeItem(item, fallbackMuscle) {
  const eq = (item.equipments || [])[0] || '';
  const nameEn = String(item.name || '').trim();
  return {
    id: `edb:${item.exerciseId}`,
    exerciseId: item.exerciseId,
    name: translateExerciseName(nameEn),
    nameEn,
    muscle: mapMuscle(item, fallbackMuscle),
    gifUrl: item.gifUrl || '',
    equipment: translateEquipment(eq),
    secondaryMuscles: item.secondaryMuscles || [],
    instructions: (item.instructions || []).map((s) => s.replace(/^Step:\s*\d+\s*/i, '')),
    source: 'exercisedb',
  };
}

function buildSearchSpec(query, muscleHint) {
  const n = norm(query);
  for (const rule of SEARCH_RULES) {
    if (n.includes(rule.pt)) {
      return {
        apiName: rule.apiName,
        required: rule.required || [],
        filter: rule.filter || (muscleHint && MUSCLE_TO_QUERY[muscleHint]) || {},
        rawNorm: n,
      };
    }
  }
  const tokens = n.split(/\s+/).filter((w) => w.length >= 2);
  // Usa o termo mais específico (mais longo) na API e filtra todos no cliente
  const apiName = [...tokens].sort((a, b) => b.length - a.length)[0] || n;
  return {
    apiName,
    required: tokens,
    filter: (muscleHint && MUSCLE_TO_QUERY[muscleHint]) || {},
    rawNorm: n,
  };
}

function scoreExerciseMatch(item, spec) {
  const hay = norm(`${item.nameEn} ${item.name}`);
  const q = spec.rawNorm;
  let score = 0;

  for (const req of spec.required || []) {
    if (hay.includes(req)) score += 30;
    else score -= 40;
  }

  const wantsSingle = /unilateral|single|one\s*(arm|leg)|serrote|alternad/.test(q);
  const isSingle = /single[-\s]?(leg|arm)|one[-\s]?(leg|arm)|unilateral/.test(hay);
  if (isSingle && !wantsSingle) score -= 35;
  if (isSingle && wantsSingle) score += 25;

  const wantsStretch = /alongamento|stretch/.test(q);
  if (/stretch|alongamento/.test(hay) && !wantsStretch) score -= 50;

  const wantsSeated = /sentad|cadeira|seated/.test(q);
  const wantsStanding = /em pe|standing/.test(q);
  const wantsLying = /deitad|mesa|lying/.test(q);
  if (wantsSeated) {
    if (/seated|sentad/.test(hay)) score += 35;
    if (/standing|lying/.test(hay)) score -= 30;
  }
  if (wantsStanding) {
    if (/standing|em pe/.test(hay)) score += 35;
    if (/seated|lying/.test(hay)) score -= 30;
  }
  if (wantsLying) {
    if (/lying|deitad/.test(hay)) score += 35;
    if (/seated|standing/.test(hay)) score -= 30;
  }

  if (/on knees|assisted|rocking/.test(hay) && !/ajoelhad|assistid/.test(q)) score -= 20;
  // Prefere nomes canônicos mais curtos
  score -= Math.min(20, (item.nameEn || '').length * 0.35);
  return score;
}

async function fetchJsonSafe(url, { signal } = {}) {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`ExerciseDB HTTP ${res.status}`);
  const ct = res.headers.get('content-type') || '';
  if (!ct.includes('json')) throw new Error('Resposta inválida da ExerciseDB');
  return res.json();
}

async function fetchExercises(paramsObj, { signal, fallbackMuscle } = {}) {
  const params = new URLSearchParams(paramsObj);
  const key = params.toString();
  if (cache.has(key)) return cache.get(key);

  const json = await fetchJsonSafe(`${BASE}?${key}`, { signal });
  const list = (json?.data || []).map((it) => normalizeItem(it, fallbackMuscle));
  cache.set(key, list);
  return list;
}

export async function fetchExerciseById(exerciseId, { signal } = {}) {
  if (!exerciseId) return null;
  if (idCache.has(exerciseId)) return idCache.get(exerciseId);
  const json = await fetchJsonSafe(`${BASE}/${encodeURIComponent(exerciseId)}`, { signal });
  if (!json?.data) return null;
  const item = normalizeItem(json.data);
  idCache.set(exerciseId, item);
  return item;
}

export async function fetchExercisesByMuscle(muscleKey, { signal, limit = 25 } = {}) {
  const filter = MUSCLE_TO_QUERY[muscleKey];
  if (!filter) return [];
  return fetchExercises({ ...filter, limit: String(limit) }, { signal, fallbackMuscle: muscleKey });
}

export async function searchExerciseDb(query, { signal, limit = 25, muscleHint } = {}) {
  const spec = buildSearchSpec(query, muscleHint);
  if (!spec.apiName || spec.apiName.length < 2) return [];

  const rawList = await fetchExercises(
    { name: spec.apiName, ...spec.filter, limit: String(limit) },
    { signal, fallbackMuscle: muscleHint }
  );

  // Filtra AND (quando possível) e ordena por relevância
  const scored = rawList.map((it) => ({ it, score: scoreExerciseMatch(it, spec) }));
  const strict = scored.filter(({ it }) => {
    if (!spec.required.length) return true;
    const hay = norm(`${it.nameEn} ${it.name}`);
    return spec.required.every((r) => hay.includes(r));
  });
  const pool = strict.length > 0 ? strict : scored.filter((x) => x.score > -35);
  pool.sort((a, b) => b.score - a.score);
  return pool.slice(0, limit).map((x) => x.it);
}

/** Busca o exercício mais fiel possível para a função "Como fazer" durante o treino */
export async function findBestExerciseMatch(exercise, { signal } = {}) {
  const name = typeof exercise === 'string' ? exercise : (exercise?.name || '');
  const muscle = typeof exercise === 'object' ? exercise?.muscle : undefined;
  const directId = (typeof exercise === 'object' && exercise?.exerciseId) || getKnownExerciseId(name);

  if (directId) {
    try {
      const exact = await fetchExerciseById(directId, { signal });
      if (exact) return exact;
    } catch (err) {
      if (err?.name === 'AbortError') throw err;
    }
  }

  const hits = await searchExerciseDb(name, { signal, limit: 25, muscleHint: muscle });
  return hits[0] || null;
}
