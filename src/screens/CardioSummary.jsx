import { useMemo, useState } from 'react';
import { useStore } from '../lib/store.jsx';
import { formatClock, formatPace } from '../lib/geo.js';
import { navigate } from '../lib/router.js';
import {
  IInstagram, IRun, IWalk, IBike, IStairs, IRope, IElliptical, IFlameStroke,
} from '../components/Icons.jsx';
import { fmtNum, toast } from '../components/UI.jsx';

const ICONS = {
  run: IRun,
  walk: IWalk,
  bike: IBike,
  stairs: IStairs,
  rope: IRope,
  elliptical: IElliptical,
  hiit: IFlameStroke,
};

const EFFORT_LEVELS = [
  { level: 1, label: 'Leve' },
  { level: 2, label: 'Moderado' },
  { level: 3, label: 'Intenso' },
  { level: 4, label: 'Máximo' },
];

export default function CardioSummary({ id }) {
  const { data, update } = useStore();

  const log = useMemo(() => {
    const list = data.cardioLogs || [];
    if (id) {
      const found = list.find((l) => l.id === id);
      if (found) return found;
    }
    return list[list.length - 1] || null;
  }, [data.cardioLogs, id]);

  const [effort, setEffort] = useState(() => log?.effort || 0);
  const [note, setNote] = useState(() => log?.note || '');

  if (!log) {
    return (
      <div className="card empty" style={{ marginTop: 40 }}>
        <p style={{ marginBottom: 12 }}>Nenhuma atividade de cardio encontrada.</p>
        <button type="button" className="btn" onClick={() => navigate('cardio')}>Voltar para Cardio</button>
      </div>
    );
  }

  const effortObj = EFFORT_LEVELS.find((e) => e.level === effort) || null;
  const IconComp = ICONS[log.icon] || IRun;
  const cleanTitle = (log.name || 'Cardio').replace(/\s*\(.*?\)\s*/g, '').trim() || 'Cardio';
  const envSubtitle = log.mode === 'gps' ? 'Ar livre' : (log.indoorLabel || 'Indoor');
  const measurementLabel = log.mode === 'gps' ? 'GPS' : (log.indoorLabel || 'Aparelho');
  const paceStr = log.pace || formatPace(log.duration, log.distanceKm);

  const persistFeedback = () => {
    update((d) => {
      const target = (d.cardioLogs || []).find((x) => x.id === log.id);
      if (target) {
        target.effort = effort;
        target.effortLabel = effortObj?.label || '';
        target.note = note.trim();
      }
    });
  };

  const handleOpenInstagram = () => {
    persistFeedback();
    navigate('cardio-share', { id: log.id });
  };

  const handleConclude = () => {
    persistFeedback();
    toast('Atividade concluída!');
    navigate('cardio');
  };

  return (
    <div className="csum-screen">
      {/* Hero superior com ondas abstratas roxas */}
      <section className="csum-hero">
        <svg className="csum-waves" viewBox="0 0 420 220" preserveAspectRatio="none" aria-hidden="true">
          {Array.from({ length: 18 }).map((_, i) => {
            const offset = i * 5.2;
            return (
              <path
                key={i}
                d={`M -20 ${10 + offset * 0.7} C 95 ${-15 + offset * 1.1}, 165 ${175 - offset * 0.6}, 255 ${110 + offset * 0.25} S 375 ${30 + offset * 0.55}, 445 ${12 + offset * 0.45}`}
                fill="none"
                stroke="rgba(220, 200, 255, 0.22)"
                strokeWidth="1.15"
              />
            );
          })}
        </svg>

        <div className="csum-hero-content">
          <div className="csum-icon-badge">
            <IconComp width="26" height="26" />
          </div>
          <div className="csum-eyebrow">Cardio concluído · {envSubtitle}</div>
          <h1 className="csum-title">{cleanTitle}</h1>
        </div>
      </section>

      {/* Linha dos 3 KPIs */}
      <section className="csum-kpis">
        <div className="csum-kpi">
          <b>{formatClock(log.duration)}</b>
          <span>duração</span>
        </div>
        <div className="csum-kpi-div" />
        <div className="csum-kpi">
          <b>{fmtNum(log.kcal || 0)}</b>
          <span>kcal</span>
        </div>
        <div className="csum-kpi-div" />
        <div className="csum-kpi">
          <b>{effortObj ? effortObj.label : '--'}</b>
          <span>esforço</span>
        </div>
      </section>

      {/* Seção Detalhes */}
      <section className="csum-section">
        <h2 className="csum-section-title">Detalhes</h2>
        <div className="csum-card">
          <div className="csum-detail-row">
            <span className="muted">Calorias</span>
            <b>{fmtNum(log.kcal || 0)} kcal</b>
          </div>
          {log.distanceKm > 0 && (
            <div className="csum-detail-row">
              <span className="muted">Distância</span>
              <b>{log.distanceKm.toFixed(2).replace('.', ',')} km</b>
            </div>
          )}
          {log.mode === 'gps' && paceStr !== '--:--' && (
            <div className="csum-detail-row">
              <span className="muted">Ritmo médio</span>
              <b>{paceStr} /km</b>
            </div>
          )}
          <div className="csum-detail-row">
            <span className="muted">Medição</span>
            <b>{measurementLabel}</b>
          </div>
        </div>
      </section>

      {/* Seção Como foi? */}
      <section className="csum-section">
        <h2 className="csum-section-title">Como foi?</h2>
        <div className="csum-card csum-effort-card">
          <div className="csum-effort-bars" role="radiogroup" aria-label="Nível de esforço">
            {EFFORT_LEVELS.map((item) => {
              const filled = effort >= item.level;
              return (
                <button
                  key={item.level}
                  type="button"
                  role="radio"
                  aria-checked={effort === item.level}
                  aria-label={item.label}
                  className={`csum-effort-bar lv-${item.level} ${filled ? 'on' : ''}`}
                  onClick={() => setEffort((prev) => (prev === item.level ? 0 : item.level))}
                />
              );
            })}
          </div>
          <div className="csum-effort-hint">
            {effortObj ? `Esforço: ${effortObj.label}` : 'Toque para marcar o esforço'}
          </div>

          <textarea
            className="csum-note-input"
            rows="3"
            placeholder="Alguma observação?"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>
      </section>

      {/* Rodapé fixo: Instagram + Concluir */}
      <div className="csum-footer">
        <button
          type="button"
          className="csum-ig-btn"
          onClick={handleOpenInstagram}
          aria-label="Compartilhar no Instagram"
          title="Compartilhar no Instagram"
        >
          <IInstagram width="22" height="22" />
        </button>
        <button type="button" className="csum-done-btn" onClick={handleConclude}>
          Concluir
        </button>
      </div>
    </div>
  );
}
