import { useStore } from '../lib/store.jsx';
import AnatomySilhouette from './AnatomySilhouette.jsx';

/**
 * Mapa muscular da aba Evolução:
 * Renderiza os novos modelos vetoriais (Masculino: MapaMuscular / Feminino: ModeloMuscular-v3)
 * sempre no tom roxo padrão do GymCats, com intensidade proporcional às séries treinadas.
 */
export default function MuscleMap({ counts = {}, exercises = null, gender = 'male' }) {
  const store = useStore();
  const theme = store?.theme || 'system';
  const isDark =
    theme === 'dark' ||
    (theme === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-color-scheme: dark)').matches);

  // Roxo padrão do GymCats (vivo sobre a base anatômica escura tanto no tema claro quanto no escuro)
  const purpleAccent = isDark ? '#9b7bff' : '#8b5cf6';

  return (
    <div>
      <div className="body-maps body-maps-svg">
        <div className="body-map-wrap body-map-svg-card">
          <div className="body-map-svg-inner">
            <AnatomySilhouette
              counts={counts}
              exercises={exercises}
              gender={gender}
              sides={['front']}
              accent={purpleAccent}
              fitWidth
            />
          </div>
          <span className="body-map-caption">Frente</span>
        </div>
        <div className="body-map-wrap body-map-svg-card">
          <div className="body-map-svg-inner">
            <AnatomySilhouette
              counts={counts}
              exercises={exercises}
              gender={gender}
              sides={['back']}
              accent={purpleAccent}
              fitWidth
            />
          </div>
          <span className="body-map-caption">Costas</span>
        </div>
      </div>
      <div className="legend">
        <span>Menos</span>
        <span className="scale" />
        <span>Mais</span>
      </div>
    </div>
  );
}
