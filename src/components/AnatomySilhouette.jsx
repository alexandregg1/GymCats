// Modelos anatômicos minimalistas padronizados (Masculino e Feminino, Frente e Costas)
// Tudo integrado diretamente no modelo SVG — sem arquivos PNG extras de músculos.
// Os 11 grupos musculares (src/lib/muscles.js) mudam dinamicamente para a cor escolhida.

const BODY_BASE = '#384152';
const BODY_STROKE = '#1f2532';
const MUSCLE_IDLE = '#2f3747';
const DETAIL_STROKE = '#222836';

// Geometria padronizada em viewBox 0 0 140 280 (simétrica em X = 70)
const MODELS = {
  male: {
    front: {
      outline:
        'M70 12 C78 12 83 18 83 27 C83 34 79 39 76 41 L77 48 L98 55 C107 58 112 66 114 78 L121 114 L127 144 C128 149 124 152 121 151 L116 146 L110 116 L102 86 L99 120 L97 143 L99 182 L95 228 L97 262 C97 268 92 272 87 272 L83 272 C79 272 78 267 78 262 L76 216 L72 157 L70 151 L68 157 L64 216 L62 262 C62 267 61 272 57 272 L53 272 C48 272 43 268 43 262 L45 228 L41 182 L43 143 L41 120 L38 86 L30 116 L24 146 L19 151 C16 152 12 149 13 144 L19 114 L26 78 C28 66 33 58 42 55 L63 48 L64 41 C61 39 57 34 57 27 C57 18 62 12 70 12 Z',
      muscles: {
        shoulders: [
          'M51 52 L63 48 L67 54 L53 57 Z',
          'M89 52 L77 48 L73 54 L87 57 Z',
          'M42 56 C35 58 29 65 28 75 C32 77 39 74 44 68 L48 58 Z',
          'M98 56 C105 58 111 65 112 75 C108 77 101 74 96 68 L92 58 Z',
        ],
        chest: [
          'M47 61 C54 57 63 58 69 62 L69 83 C60 86 50 83 45 77 C44 71 45 65 47 61 Z',
          'M93 61 C86 57 77 58 71 62 L71 83 C80 86 90 83 95 77 C96 71 95 65 93 61 Z',
        ],
        biceps: [
          'M29 77 C25 87 25 98 28 108 C33 108 37 100 39 89 C39 82 35 77 29 77 Z',
          'M111 77 C115 87 115 98 112 108 C107 108 103 100 101 89 C101 82 105 77 111 77 Z',
        ],
        forearm: [
          'M24 110 L31 110 L26 140 L19 138 Z',
          'M116 110 L109 110 L114 140 L121 138 Z',
        ],
        abs: [
          'M58 87 L69 87 L69 97 L58 97 Z',
          'M71 87 L82 87 L82 97 L71 97 Z',
          'M58 99 L69 99 L69 110 L58 110 Z',
          'M71 99 L82 99 L82 110 L71 110 Z',
          'M59 112 L69 112 L69 124 L60 124 Z',
          'M71 112 L81 112 L80 124 L71 124 Z',
          'M61 126 L79 126 L74 142 L66 142 Z',
          'M46 86 L55 89 L56 118 L48 128 L44 114 Z',
          'M94 86 L85 89 L84 118 L92 128 L96 114 Z',
        ],
        quads: [
          'M45 147 C52 144 62 148 67 159 L64 208 C55 210 47 205 44 192 Z',
          'M95 147 C88 144 78 148 73 159 L76 208 C85 210 93 205 96 192 Z',
        ],
      },
      extraLines: [
        'M54 156 L53 204',
        'M86 156 L87 204',
        'M48 218 C53 215 58 218 59 232 L56 254 L49 254 Z',
        'M92 218 C87 215 82 218 81 232 L84 254 L91 254 Z',
      ],
    },
    back: {
      outline:
        'M70 12 C78 12 83 18 83 27 C83 34 79 39 76 41 L77 48 L98 55 C107 58 112 66 114 78 L121 114 L127 144 C128 149 124 152 121 151 L116 146 L110 116 L102 86 L99 120 L97 143 L99 182 L95 228 L97 262 C97 268 92 272 87 272 L83 272 C79 272 78 267 78 262 L76 216 L72 157 L70 151 L68 157 L64 216 L62 262 C62 267 61 272 57 272 L53 272 C48 272 43 268 43 262 L45 228 L41 182 L43 143 L41 120 L38 86 L30 116 L24 146 L19 151 C16 152 12 149 13 144 L19 114 L26 78 C28 66 33 58 42 55 L63 48 L64 41 C61 39 57 34 57 27 C57 18 62 12 70 12 Z',
      muscles: {
        shoulders: [
          'M42 56 C35 58 29 65 28 75 C32 77 39 74 44 68 L48 58 Z',
          'M98 56 C105 58 111 65 112 75 C108 77 101 74 96 68 L92 58 Z',
        ],
        lats: [
          'M52 51 L70 46 L88 51 L81 74 L70 92 L59 74 Z',
          'M44 68 L59 74 L68 95 L65 124 L48 106 Z',
          'M96 68 L81 74 L72 95 L75 124 L92 106 Z',
          'M55 118 L85 118 L80 134 L60 134 Z',
        ],
        triceps: [
          'M29 76 C24 87 24 99 29 108 L38 99 L39 81 Z',
          'M111 76 C116 87 116 99 111 108 L102 99 L101 81 Z',
        ],
        glutes: [
          'M46 135 C54 131 64 134 69 143 L68 163 C57 166 47 161 45 150 Z',
          'M94 135 C86 131 76 134 71 143 L72 163 C83 166 93 161 95 150 Z',
        ],
        hams: [
          'M46 165 L67 166 L64 208 L47 206 Z',
          'M94 165 L73 166 L76 208 L93 206 Z',
        ],
        calves: [
          'M46 215 C53 211 62 215 63 230 L59 256 L50 256 C45 244 44 228 46 215 Z',
          'M94 215 C87 211 78 215 77 230 L81 256 L90 256 C95 244 96 228 94 215 Z',
        ],
      },
      extraLines: [
        'M56 168 L56 204',
        'M84 168 L84 204',
        'M54 217 L54 246',
        'M86 217 L86 246',
      ],
    },
  },
  female: {
    front: {
      outline:
        'M70 13 C77 13 82 19 82 27 C82 34 78 39 75 41 L76 48 L93 55 C100 58 105 65 107 76 L113 112 L118 142 C119 147 115 150 112 149 L108 144 L102 114 L96 86 L91 114 C90 123 96 134 100 148 C102 162 100 182 95 206 L93 232 L94 262 C94 268 89 272 85 272 L81 272 C77 272 76 267 76 262 L75 216 L71 159 L70 154 L69 159 L65 216 L64 262 C64 267 63 272 59 272 L55 272 C51 272 46 268 46 262 L47 232 L45 206 C40 182 38 162 40 148 C44 134 50 123 49 114 L44 86 L38 114 L32 144 L28 149 C25 150 21 147 22 142 L27 112 L33 76 C35 65 40 58 47 55 L64 48 L65 41 C62 39 58 34 58 27 C58 19 63 13 70 13 Z',
      muscles: {
        shoulders: [
          'M54 52 L64 48 L67 54 L56 57 Z',
          'M86 52 L76 48 L73 54 L84 57 Z',
          'M47 56 C41 58 36 64 35 73 C39 75 44 73 48 67 L52 58 Z',
          'M93 56 C99 58 104 64 105 73 C101 75 96 73 92 67 L88 58 Z',
        ],
        chest: [
          'M50 61 C56 58 64 59 69 63 L69 83 C61 86 52 84 49 77 C48 72 48 65 50 61 Z',
          'M90 61 C84 58 76 59 71 63 L71 83 C79 86 88 84 91 77 C92 72 92 65 90 61 Z',
        ],
        biceps: [
          'M35 75 C32 85 32 95 35 104 C39 104 42 97 44 87 C44 80 40 75 35 75 Z',
          'M105 75 C108 85 108 95 105 104 C101 104 98 97 96 87 C96 80 100 75 105 75 Z',
        ],
        forearm: [
          'M31 107 L37 107 L33 138 L26 136 Z',
          'M109 107 L103 107 L107 138 L114 136 Z',
        ],
        abs: [
          'M60 87 L69 87 L69 97 L60 97 Z',
          'M71 87 L80 87 L80 97 L71 97 Z',
          'M60 99 L69 99 L69 111 L60 111 Z',
          'M71 99 L80 99 L80 111 L71 111 Z',
          'M61 113 L69 113 L69 125 L62 125 Z',
          'M71 113 L79 113 L78 125 L71 125 Z',
          'M63 127 L77 127 L73 143 L67 143 Z',
          'M50 87 L58 90 L58 118 L52 129 L49 114 Z',
          'M90 87 L82 90 L82 118 L88 129 L91 114 Z',
        ],
        quads: [
          'M43 148 C51 144 62 148 68 159 L65 208 C55 210 47 204 44 190 C41 174 40 159 43 148 Z',
          'M97 148 C89 144 78 148 72 159 L75 208 C85 210 93 204 96 190 C99 174 100 159 97 148 Z',
        ],
      },
      extraLines: [
        'M54 156 L54 204',
        'M86 156 L86 204',
        'M50 218 C55 215 60 218 60 232 L57 254 L51 254 Z',
        'M90 218 C85 215 80 218 80 232 L83 254 L89 254 Z',
      ],
    },
    back: {
      outline:
        'M70 13 C77 13 82 19 82 27 C82 34 78 39 75 41 L76 48 L93 55 C100 58 105 65 107 76 L113 112 L118 142 C119 147 115 150 112 149 L108 144 L102 114 L96 86 L91 114 C90 123 96 134 100 148 C102 162 100 182 95 206 L93 232 L94 262 C94 268 89 272 85 272 L81 272 C77 272 76 267 76 262 L75 216 L71 159 L70 154 L69 159 L65 216 L64 262 C64 267 63 272 59 272 L55 272 C51 272 46 268 46 262 L47 232 L45 206 C40 182 38 162 40 148 C44 134 50 123 49 114 L44 86 L38 114 L32 144 L28 149 C25 150 21 147 22 142 L27 112 L33 76 C35 65 40 58 47 55 L64 48 L65 41 C62 39 58 34 58 27 C58 19 63 13 70 13 Z',
      muscles: {
        shoulders: [
          'M47 56 C41 58 36 64 35 73 C39 75 44 73 48 67 L52 58 Z',
          'M93 56 C99 58 104 64 105 73 C101 75 96 73 92 67 L88 58 Z',
        ],
        lats: [
          'M55 51 L70 46 L85 51 L79 72 L70 89 L61 72 Z',
          'M48 68 L61 72 L68 92 L65 119 L52 106 Z',
          'M92 68 L79 72 L72 92 L75 119 L88 106 Z',
          'M57 114 L83 114 L79 131 L61 131 Z',
        ],
        triceps: [
          'M35 75 C31 85 31 96 35 104 L43 96 L44 80 Z',
          'M105 75 C109 85 109 96 105 104 L97 96 L96 80 Z',
        ],
        glutes: [
          'M43 134 C51 129 64 132 69 142 L68 167 C55 170 44 164 41 151 Z',
          'M97 134 C89 129 76 132 71 142 L72 167 C85 170 96 164 99 151 Z',
        ],
        hams: [
          'M44 169 L67 169 L64 208 L47 206 Z',
          'M96 169 L73 169 L76 208 L93 206 Z',
        ],
        calves: [
          'M48 215 C54 211 62 215 63 230 L60 256 L51 256 C47 244 46 228 48 215 Z',
          'M92 215 C86 211 78 215 77 230 L80 256 L89 256 C93 244 94 228 92 215 Z',
        ],
      },
      extraLines: [
        'M56 171 L56 204',
        'M84 171 L84 204',
        'M55 217 L55 246',
        'M85 217 L85 246',
      ],
    },
  },
};

function muscleOpacity(counts, key, max) {
  const v = counts?.[key] || 0;
  if (!v || max <= 0) return 0;
  return 0.55 + 0.45 * (v / max);
}

/** Gera string SVG completa (para renderizar com nitidez vetorial infinita no Canvas PNG 1080×1920) */
export function buildAnatomySvgString({
  counts = {},
  gender = 'male',
  side = 'front',
  accent = '#a98eff',
}) {
  const model = MODELS[gender] || MODELS.male;
  const spec = model[side] || model.front;
  const max = Math.max(
    0,
    ...Object.entries(counts)
      .filter(([k]) => k !== 'other')
      .map(([, v]) => v)
  );

  const muscleMarkup = Object.entries(spec.muscles)
    .map(([key, paths]) => {
      const op = muscleOpacity(counts, key, max);
      const fill = op > 0 ? accent : MUSCLE_IDLE;
      const fillOpacity = op > 0 ? op.toFixed(2) : '0.9';
      return paths
        .map(
          (d) =>
            `<path d="${d}" fill="${fill}" fill-opacity="${fillOpacity}" stroke="${BODY_STROKE}" stroke-width="1.15" stroke-linejoin="round"/>`
        )
        .join('');
    })
    .join('');

  const extraMarkup = (spec.extraLines || [])
    .map(
      (d) =>
        `<path d="${d}" fill="none" stroke="${DETAIL_STROKE}" stroke-width="1.05" stroke-linecap="round" stroke-linejoin="round" opacity="0.8"/>`
    )
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 140 280" width="280" height="560"><path d="${spec.outline}" fill="${BODY_BASE}" stroke="${BODY_STROKE}" stroke-width="1.6" stroke-linejoin="round"/>${muscleMarkup}${extraMarkup}</svg>`;
}

/** Componente React do mapa anatômico minimalista padronizado (Masculino ou Feminino) */
export default function AnatomySilhouette({
  counts = {},
  gender = 'male',
  sides = ['front', 'back'],
  accent = '#a98eff',
  height = 165,
}) {
  const model = MODELS[gender] || MODELS.male;
  const max = Math.max(
    0,
    ...Object.entries(counts)
      .filter(([k]) => k !== 'other')
      .map(([, v]) => v)
  );

  return (
    <div className="anatomy-svg-pair">
      {sides.map((side) => {
        const spec = model[side] || model.front;
        return (
          <svg
            key={`${gender}-${side}`}
            viewBox="0 0 140 280"
            style={{ height, width: 'auto' }}
            aria-label={side === 'back' ? 'Costas' : 'Frente'}
          >
            <path
              d={spec.outline}
              fill={BODY_BASE}
              stroke={BODY_STROKE}
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
            {Object.entries(spec.muscles).map(([key, paths]) => {
              const op = muscleOpacity(counts, key, max);
              const fill = op > 0 ? accent : MUSCLE_IDLE;
              const fillOpacity = op > 0 ? op : 0.9;
              return paths.map((d, idx) => (
                <path
                  key={`${key}-${idx}`}
                  d={d}
                  fill={fill}
                  fillOpacity={fillOpacity}
                  stroke={BODY_STROKE}
                  strokeWidth="1.15"
                  strokeLinejoin="round"
                />
              ));
            })}
            {(spec.extraLines || []).map((d, idx) => (
              <path
                key={`x-${idx}`}
                d={d}
                fill="none"
                stroke={DETAIL_STROKE}
                strokeWidth="1.05"
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity="0.8"
              />
            ))}
          </svg>
        );
      })}
    </div>
  );
}
