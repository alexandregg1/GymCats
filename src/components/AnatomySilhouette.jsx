// Modelos anatômicos vetoriais para o compartilhamento de treino:
// - Masculino: baseado em MapaMuscular (CorpoMuscular / DADOS)
// - Feminino: baseado em ModeloMuscular-v3 (ModeloMuscular / CONTORNO, CORPO_NEUTRO, MUSCULOS, LUZ)
import { MALE_ANATOMY, FEMALE_ANATOMY } from '../data/anatomyModels.js';
import { resolveExerciseMuscle } from '../lib/muscles.js';

// ViewBoxes centralizadas e com a mesma proporção (~0.547) entre frente/costas e masculino/feminino
const MALE_VIEWBOX = {
  front: '233 64 558 1020',
  back: '329 64 558 1020',
};

const FEMALE_VIEWBOX = {
  front: '159 42 380 695',
  back: '804 42 380 695',
};

const norm = (s = '') =>
  String(s)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

function parseHex(hex) {
  const clean = String(hex || '').replace('#', '').trim();
  if (clean.length === 3) {
    return [
      parseInt(clean[0] + clean[0], 16),
      parseInt(clean[1] + clean[1], 16),
      parseInt(clean[2] + clean[2], 16),
    ];
  }
  if (clean.length === 6) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }
  return null;
}

function mixHex(baseHex, targetHex, t) {
  const a = parseHex(baseHex);
  const b = parseHex(targetHex);
  if (!a || !b) return targetHex;
  const k = Math.max(0, Math.min(1, t));
  const r = Math.round(a[0] + (b[0] - a[0]) * k);
  const g = Math.round(a[1] + (b[1] - a[1]) * k);
  const bl = Math.round(a[2] + (b[2] - a[2]) * k);
  return `#${[r, g, bl].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

function mapMuscleKeyToGroups(key, gender) {
  const isFemale = gender === 'female';
  switch (key) {
    case 'chest':
    case 'peitoral':
      return ['peitoral'];
    case 'shoulders':
    case 'ombros':
      return ['ombros'];
    case 'biceps':
      return ['biceps'];
    case 'triceps':
      return ['triceps'];
    case 'forearm':
    case 'antebraco':
    case 'antebracos':
      return [isFemale ? 'antebraco' : 'antebracos'];
    case 'abs':
    case 'abdomen':
      return ['abdomen'];
    case 'obliquos':
      return ['obliquos'];
    case 'quads':
    case 'quadriceps':
      return ['quadriceps'];
    case 'lats':
    case 'dorsais':
      return isFemale ? ['dorsais', 'escapulares'] : ['dorsais'];
    case 'traps':
    case 'trapezio':
      return ['trapezio'];
    case 'escapulares':
      return isFemale ? ['escapulares'] : ['dorsais'];
    case 'lombar':
      return ['lombar'];
    case 'glutes':
    case 'gluteos':
      return ['gluteos'];
    case 'hams':
    case 'posteriores':
      return ['posteriores'];
    case 'calves':
    case 'panturrilhas':
      return ['panturrilhas'];
    case 'adutores':
      return ['adutores'];
    case 'abdutores':
      return [isFemale ? 'gluteos' : 'abdutores'];
    case 'tibiais':
      return ['tibiais'];
    case 'pescoco':
      return ['pescoco'];
    default:
      return [];
  }
}

/**
 * Calcula o volume relativo (0..1) por grupo anatômico do modelo escolhido,
 * combinando `exercises` (quando disponível, para subgrupos específicos como trapézio,
 * lombar, oblíquos, adutores, abdutores e tibiais) ou `counts` (mapa padrão do GymCats).
 */
export function resolveAnatomyIntensities({ counts = {}, exercises = null, gender = 'male' }) {
  const isFemale = gender === 'female';
  const volumes = {};
  const add = (group, amount) => {
    if (!group || amount <= 0) return;
    volumes[group] = (volumes[group] || 0) + amount;
  };

  if (Array.isArray(exercises) && exercises.length > 0) {
    for (const ex of exercises) {
      const setsCount = Array.isArray(ex?.sets) ? ex.sets.length : (+ex?.sets || 0);
      if (setsCount <= 0) continue;
      const n = norm(ex?.name || '');

      if (/\b(pescoco|neck)\b/.test(n)) {
        add('pescoco', setsCount);
      } else if (
        resolveExerciseMuscle(ex) === 'traps' ||
        /\b(encolhimento|trapezio|shrug|remada alta|upright row|cavalinho|t[\s-]?bar|peito apoiado|chest supported|seal row)\b/.test(n)
      ) {
        add('trapezio', setsCount);
      } else if (/\b(obliquo|twist|prancha lateral|side plank|woodchop|lenhador)\b/.test(n)) {
        add('obliquos', setsCount);
      } else if (/\b(lombar|hiperextensao|hyperextension|back extension|superman|good morning|bom dia)\b/.test(n)) {
        add('lombar', setsCount);
      } else if (/\b(adutor|adutora|adduction)\b/.test(n)) {
        add('adutores', setsCount);
      } else if (/\b(abdutor|abdutora|abduction)\b/.test(n)) {
        add(isFemale ? 'gluteos' : 'abdutores', setsCount);
      } else if (/\b(tibial|shin)\b/.test(n)) {
        add('tibiais', setsCount);
      } else {
        const groups = mapMuscleKeyToGroups(ex?.muscle || 'other', gender);
        for (const g of groups) add(g, setsCount);
        if (/\b(levantamento terra|deadlift)\b/.test(n)) {
          add('lombar', Math.max(1, Math.round(setsCount * 0.7)));
        }
      }
    }
  } else {
    for (const [key, val] of Object.entries(counts || {})) {
      if (!val || key === 'other') continue;
      const groups = mapMuscleKeyToGroups(key, gender);
      for (const g of groups) add(g, val);
    }
  }

  const max = Math.max(0, ...Object.values(volumes));
  if (max <= 0) return {};

  const intensities = {};
  for (const [group, vol] of Object.entries(volumes)) {
    if (vol > 0) {
      intensities[group] = 0.58 + 0.42 * (vol / max);
    }
  }
  return intensities;
}

/**
 * Gera string SVG completa (para renderização vetorial nítida na exportação PNG 1080×1920).
 */
export function buildAnatomySvgString({
  counts = {},
  exercises = null,
  gender = 'male',
  side = 'front',
  accent = '#a98eff',
}) {
  const cleanSide = side === 'back' ? 'back' : 'front';
  const intensities = resolveAnatomyIntensities({ counts, exercises, gender });

  if (gender === 'female') {
    const v = cleanSide === 'back' ? 1 : 0;
    const vb = FEMALE_VIEWBOX[cleanSide];
    const { CONTORNO, CORPO_NEUTRO, LUZ, MUSCULOS, BASE } = FEMALE_ANATOMY;

    const musclesMarkup = Object.entries(MUSCULOS)
      .map(([id, pair]) => {
        const d = pair[v];
        if (!d) return '';
        const t = intensities[id] || 0;
        const fill = t > 0 ? mixHex(BASE, accent, t) : BASE;
        return `<path d="${d}" fill="${fill}" fill-rule="evenodd" stroke="#121212" stroke-width="1.5" stroke-linejoin="round" paint-order="stroke fill" style="paint-order:stroke fill"/>`;
      })
      .join('');

    return (
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" width="380" height="695">` +
      `<path d="${CONTORNO[v]}" fill="#121212" fill-rule="evenodd"/>` +
      `<path d="${CORPO_NEUTRO[v]}" fill="#262626" stroke="#121212" stroke-width="1.2" stroke-linejoin="round" fill-rule="evenodd"/>` +
      musclesMarkup +
      `<path d="${LUZ[v]}" fill="#ffffff" fill-opacity="0.11" fill-rule="evenodd" style="mix-blend-mode:screen"/>` +
      `</svg>`
    );
  }

  // Modelo masculino (MapaMuscular)
  const vb = MALE_VIEWBOX[cleanSide];
  const { base, muscles } = MALE_ANATOMY[cleanSide];

  const baseMarkup = base
    .map(([cor, d]) => `<path d="${d}" fill="${cor}" fill-rule="evenodd"/>`)
    .join('');

  const musclesMarkup = Object.entries(muscles)
    .map(([id, d]) => {
      const t = intensities[id] || 0;
      if (!d || t <= 0) return '';
      return `<path d="${d}" fill="${accent}" fill-opacity="${t.toFixed(3)}" fill-rule="evenodd"/>`;
    })
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" width="558" height="1020">${baseMarkup}${musclesMarkup}</svg>`;
}

/**
 * Componente React dos mapas musculares do compartilhamento:
 * - gender === 'male'   → MapaMuscular (CorpoMuscular)
 * - gender === 'female' → ModeloMuscular-v3 (ModeloMuscular)
 */
export default function AnatomySilhouette({
  counts = {},
  exercises = null,
  gender = 'male',
  sides = ['front', 'back'],
  accent = '#a98eff',
  height = 165,
  fitWidth = false,
}) {
  const intensities = resolveAnatomyIntensities({ counts, exercises, gender });
  const pairGap = height < 60 ? 6 : 16;
  const svgStyle = fitWidth
    ? { width: '100%', height: 'auto', display: 'block' }
    : { height, width: 'auto', maxWidth: '100%', display: 'block' };

  if (gender === 'female') {
    const { CONTORNO, CORPO_NEUTRO, LUZ, MUSCULOS, BASE } = FEMALE_ANATOMY;
    return (
      <div className="anatomy-svg-pair" style={{ gap: pairGap }}>
        {sides.map((side) => {
          const cleanSide = side === 'back' ? 'back' : 'front';
          const v = cleanSide === 'back' ? 1 : 0;
          return (
            <svg
              key={`female-${cleanSide}`}
              viewBox={FEMALE_VIEWBOX[cleanSide]}
              style={svgStyle}
              role="img"
              aria-label={cleanSide === 'back' ? 'Corpo feminino de costas' : 'Corpo feminino de frente'}
            >
              <path d={CONTORNO[v]} fill="#121212" fillRule="evenodd" />
              <path
                d={CORPO_NEUTRO[v]}
                fill="#262626"
                stroke="#121212"
                strokeWidth="1.2"
                strokeLinejoin="round"
                fillRule="evenodd"
                pointerEvents="none"
              />
              {Object.entries(MUSCULOS).map(([id, pair]) => {
                const d = pair[v];
                if (!d) return null;
                const t = intensities[id] || 0;
                const fill = t > 0 ? mixHex(BASE, accent, t) : BASE;
                return (
                  <path
                    key={`${id}-${v}`}
                    d={d}
                    fill={fill}
                    fillRule="evenodd"
                    stroke="#121212"
                    strokeWidth="1.5"
                    strokeLinejoin="round"
                    style={{ paintOrder: 'stroke fill' }}
                  />
                );
              })}
              <path
                d={LUZ[v]}
                fill="#ffffff"
                opacity="0.11"
                fillRule="evenodd"
                pointerEvents="none"
                style={{ mixBlendMode: 'screen' }}
              />
            </svg>
          );
        })}
      </div>
    );
  }

  return (
    <div className="anatomy-svg-pair" style={{ gap: pairGap }}>
      {sides.map((side) => {
        const cleanSide = side === 'back' ? 'back' : 'front';
        const { base, muscles } = MALE_ANATOMY[cleanSide];
        return (
          <svg
            key={`male-${cleanSide}`}
            viewBox={MALE_VIEWBOX[cleanSide]}
            style={svgStyle}
            role="img"
            aria-label={cleanSide === 'back' ? 'Corpo masculino de costas' : 'Corpo masculino de frente'}
          >
            {base.map(([cor, d], i) => (
              <path key={i} d={d} fill={cor} fillRule="evenodd" />
            ))}
            {Object.entries(muscles).map(([id, d]) => {
              const t = intensities[id] || 0;
              if (!d || t <= 0) return null;
              return (
                <path
                  key={id}
                  d={d}
                  fillRule="evenodd"
                  fill={accent}
                  fillOpacity={t}
                />
              );
            })}
          </svg>
        );
      })}
    </div>
  );
}
