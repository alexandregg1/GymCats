import { useMemo, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { useStore } from '../lib/store.jsx';
import { formatClock, formatPace } from '../lib/geo.js';
import {
  SHARE_MODELS,
  SHARE_COLORS,
  SHARE_FONTS,
  SHARE_BACKGROUNDS,
  normalizeRoutePoints,
  renderCardioShareBlob,
  renderCardioShareBase64,
} from '../lib/cardioShareCard.js';
import { goBack, navigate } from '../lib/router.js';
import {
  IChevL, IEye, IEyeOff, IGrid, IPalette, IImage, ISliders, IHand,
  IDownload, IInstagram, ICheck,
  IRun, IWalk, IBike, IStairs, IRope, IElliptical, IFlameStroke,
} from '../components/Icons.jsx';
import { toast } from '../components/UI.jsx';

const ACTIVITY_ICONS = {
  run: IRun,
  walk: IWalk,
  bike: IBike,
  stairs: IStairs,
  rope: IRope,
  elliptical: IElliptical,
  hiit: IFlameStroke,
};

function RouteSvg({ normPts, color, width = 180, height = 140, strokeWidth = 4 }) {
  if (!normPts || normPts.length < 2) return null;
  const pad = 12;
  const w = width - pad * 2;
  const h = height - pad * 2;
  const pts = normPts.map((p) => ({ x: pad + p.x * w, y: pad + p.y * h }));
  const poly = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const first = pts[0];
  const last = pts[pts.length - 1];

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ overflow: 'visible' }}>
      <polyline
        points={poly}
        fill="none"
        stroke={color}
        strokeOpacity="0.28"
        strokeWidth={strokeWidth * 2.1}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <polyline
        points={poly}
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx={first.x} cy={first.y} r={strokeWidth * 0.95} fill="#14111a" stroke={color} strokeWidth={strokeWidth * 0.5} />
      <circle cx={last.x} cy={last.y} r={strokeWidth * 0.95} fill={color} />
    </svg>
  );
}

export default function CardioShare({ id }) {
  const { data } = useStore();
  const log = useMemo(() => {
    const list = data.cardioLogs || [];
    if (id) {
      const found = list.find((l) => l.id === id);
      if (found) return found;
    }
    return list[list.length - 1] || null;
  }, [data.cardioLogs, id]);

  const [tab, setTab] = useState('model'); // 'model' | 'color' | 'font' | 'bg' | 'data'
  const [model, setModel] = useState('route');
  const [colorId, setColorId] = useState('purple');
  const [fontId, setFontId] = useState('modern');
  const [bgType, setBgType] = useState('transparent'); // 'photo' | 'gymcats' | 'transparent'
  const [photoUrl, setPhotoUrl] = useState(null);
  const [fields, setFields] = useState({
    time: true,
    kcal: true,
    distance: true,
    pace: false,
    route: true,
    brand: true,
  });
  const [hideControls, setHideControls] = useState(false);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [busy, setBusy] = useState(false);

  const fileInputRef = useRef(null);
  const dragRef = useRef(null);

  if (!log) {
    return (
      <div className="card empty" style={{ marginTop: 40 }}>
        <p style={{ marginBottom: 12 }}>Nenhuma atividade encontrada para compartilhar.</p>
        <button type="button" className="btn" onClick={() => navigate('cardio')}>Voltar para Cardio</button>
      </div>
    );
  }

  const colorObj = SHARE_COLORS.find((c) => c.id === colorId) || SHARE_COLORS[0];
  const fontObj = SHARE_FONTS.find((f) => f.id === fontId) || SHARE_FONTS[0];
  const normPts = useMemo(() => normalizeRoutePoints(log.route), [log.route]);

  const hasRoute = Boolean(normPts && normPts.length >= 2);
  const thumbPts = normPts || [
    { x: 0.14, y: 0.78 }, { x: 0.36, y: 0.56 }, { x: 0.48, y: 0.22 },
    { x: 0.74, y: 0.14 }, { x: 0.88, y: 0.28 }, { x: 0.66, y: 0.72 }, { x: 0.42, y: 0.84 },
  ];
  const cleanTitle = (log.name || 'Corrida').replace(/\s*\(.*?\)\s*/g, '').trim() || 'Cardio';
  const durationStr = formatClock(log.duration || 0);
  const kcalStr = String(Math.round(log.kcal || 0));
  const distStr = `${(log.distanceKm || 0).toFixed(2).replace('.', ',')} km`;
  const paceStr = log.pace || formatPace(log.duration, log.distanceKm);
  const IconComp = ACTIVITY_ICONS[log.icon] || IRun;

  const metrics = [];
  if (fields.time) metrics.push({ val: durationStr, lbl: 'tempo' });
  if (fields.kcal) metrics.push({ val: kcalStr, lbl: 'kcal' });
  if (fields.distance && (log.distanceKm || 0) > 0) metrics.push({ val: distStr, lbl: 'distância' });
  if (fields.pace && paceStr !== '--:--') metrics.push({ val: paceStr, lbl: 'ritmo /km' });

  // Arrastar para posicionar o sticker no preview
  const onPointerDown = (e) => {
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      baseX: offset.x,
      baseY: offset.y,
    };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e) => {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    setOffset({
      x: Math.max(-110, Math.min(110, dragRef.current.baseX + dx)),
      y: Math.max(-140, Math.min(140, dragRef.current.baseY + dy)),
    });
  };
  const onPointerUp = () => {
    dragRef.current = null;
  };

  const handlePickPhoto = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setPhotoUrl(reader.result);
      setBgType('photo');
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const selectBackground = (id) => {
    if (id === 'photo') {
      if (photoUrl) {
        setBgType('photo');
      } else {
        fileInputRef.current?.click();
      }
    } else {
      setBgType(id);
    }
  };

  const renderOpts = () => ({
    log,
    model,
    colorId,
    fontId,
    bgType,
    photoUrl,
    fields,
    offset,
  });

  const downloadBlob = (blob) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gymcats-cardio-${bgType === 'transparent' ? 'sem-fundo-' : ''}${log.date}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1200);
  };

  const handleDownload = async () => {
    setBusy(true);
    try {
      const blob = await renderCardioShareBlob(renderOpts());
      downloadBlob(blob);
      toast(bgType === 'transparent' ? 'PNG sem fundo baixado!' : 'Imagem PNG baixada!');
    } catch {
      toast('Não foi possível gerar a imagem');
    }
    setBusy(false);
  };

  const handlePostInstagram = async () => {
    setBusy(true);
    try {
      const fileName = `gymcats-cardio-${log.date}.png`;
      if (Capacitor.isNativePlatform()) {
        const base64 = await renderCardioShareBase64(renderOpts());
        const saved = await Filesystem.writeFile({
          path: fileName,
          data: base64,
          directory: Directory.Cache,
        });
        await Share.share({
          title: `GymCats · ${cleanTitle}`,
          files: [saved.uri],
          dialogTitle: 'Postar no Instagram',
        });
      } else {
        const blob = await renderCardioShareBlob(renderOpts());
        const file = new File([blob], fileName, { type: 'image/png' });
        if (navigator.share && navigator.canShare?.({ files: [file] })) {
          await navigator.share({
            title: `GymCats · ${cleanTitle}`,
            files: [file],
          });
        } else {
          downloadBlob(blob);
          toast(
            bgType === 'transparent'
              ? 'PNG sem fundo baixado! Cole nos Stories do Instagram.'
              : 'PNG baixado! Pronto para postar no Instagram.'
          );
        }
      }
    } catch (e) {
      if (e?.name !== 'AbortError') toast('Erro ao compartilhar imagem');
    }
    setBusy(false);
  };

  const toggleField = (key) => setFields((f) => ({ ...f, [key]: !f[key] }));

  return (
    <div className={`cshare-screen bg-${bgType}`}>
      {/* Camada de fundo do preview */}
      {bgType === 'photo' && photoUrl && (
        <div
          className="cshare-bg-photo"
          style={{ backgroundImage: `url(${photoUrl})` }}
        />
      )}
      {bgType === 'gymcats' && (
        <div className="cshare-bg-gymcats">
          <img src="./assets/logo-gymcat.png" alt="" className="cshare-bg-watermark" />
        </div>
      )}

      {/* Barra superior */}
      <header className="cshare-topbar">
        <button
          type="button"
          className="cshare-circle-btn"
          onClick={() => goBack('cardio-summary')}
          aria-label="Voltar"
        >
          <IChevL width="20" height="20" />
        </button>

        <button
          type="button"
          className="cshare-hide-text"
          onClick={() => setHideControls((h) => !h)}
        >
          {hideControls ? 'Clique para mostrar opções' : 'Clique para esconder opções'}
        </button>

        <button
          type="button"
          className="cshare-circle-btn"
          onClick={() => setHideControls((h) => !h)}
          aria-label={hideControls ? 'Mostrar opções' : 'Esconder opções'}
        >
          {hideControls ? <IEyeOff width="19" height="19" /> : <IEye width="19" height="19" />}
        </button>
      </header>

      {/* Palco de preview arrastável */}
      <div className="cshare-stage">
        {!hideControls && (
          <div className="cshare-drag-hint">
            <IHand width="15" height="15" />
            <span>Arraste para posicionar</span>
          </div>
        )}

        <div
          className={`cshare-sticker model-${model}`}
          style={{
            transform: `translate3d(${offset.x}px, ${offset.y}px, 0)`,
            fontFamily: fontObj.family,
            '--sticker-accent': colorObj.accent,
            '--sticker-ink': colorObj.pillInk,
          }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          {/* MODELO 1: ROTA */}
          {model === 'route' && (
            <>
              <div className="st-pill">
                <IconComp width="14" height="14" />
                <span>{cleanTitle}</span>
              </div>

              {fields.route && hasRoute && (
                <div className="st-route-box">
                  <RouteSvg normPts={normPts} color={colorObj.accent} width={220} height={165} strokeWidth={4.5} />
                </div>
              )}

              <div className="st-hero-num" style={{ fontWeight: fontObj.weight }}>
                {fields.time ? durationStr : `${kcalStr} kcal`}
              </div>

              {metrics.length > 0 && (
                <div className="st-metrics-row">
                  {metrics.slice(0, 3).map((m, i) => (
                    <div key={i} className="st-metric">
                      <b>{m.val}</b>
                      <span>{m.lbl}</span>
                    </div>
                  ))}
                </div>
              )}

              {fields.brand && (
                <div className="st-brand">
                  <img src="./assets/logo-gymcat.png" alt="GymCats" />
                </div>
              )}
            </>
          )}

          {/* MODELO 2: DESTAQUE */}
          {model === 'highlight' && (
            <div className="st-center-col">
              <div className="st-pill">
                <IconComp width="14" height="14" />
                <span>{cleanTitle}</span>
              </div>
              <div className="st-hero-num accent" style={{ fontWeight: fontObj.weight, marginTop: 10 }}>
                {fields.time ? durationStr : kcalStr}
              </div>
              <div className="st-sub-label">de atividade</div>
              {fields.route && hasRoute && (
                <div className="st-route-box" style={{ margin: '10px 0' }}>
                  <RouteSvg normPts={normPts} color={colorObj.accent} width={150} height={100} strokeWidth={3.5} />
                </div>
              )}
              <div className="st-metrics-row center">
                {metrics.slice(0, 3).map((m, i) => (
                  <div key={i} className="st-metric">
                    <b>{m.val}</b>
                    <span>{m.lbl}</span>
                  </div>
                ))}
              </div>
              {fields.brand && (
                <div className="st-brand center">
                  <img src="./assets/logo-gymcat.png" alt="GymCats" />
                </div>
              )}
            </div>
          )}

          {/* MODELO 3: DIVIDIDO */}
          {model === 'split' && (
            <div className="st-split-wrap">
              <div className="st-pill" style={{ marginBottom: 10 }}>
                <IconComp width="14" height="14" />
                <span>{cleanTitle}</span>
              </div>
              <div className="st-split-grid">
                <div className="st-split-card accent-card">
                  <span>Calorias</span>
                  <b>{kcalStr}</b>
                  <small>kcal</small>
                </div>
                <div className="st-split-card dark-card">
                  <span>Tempo</span>
                  <b>{durationStr}</b>
                  {fields.distance && (log.distanceKm || 0) > 0 && <small>{distStr}</small>}
                </div>
              </div>
              {fields.route && hasRoute && (
                <div className="st-split-route">
                  <RouteSvg normPts={normPts} color={colorObj.accent} width={190} height={115} strokeWidth={3.8} />
                </div>
              )}
              {fields.brand && (
                <div className="st-brand" style={{ marginTop: 10 }}>
                  <img src="./assets/logo-gymcat.png" alt="GymCats" />
                </div>
              )}
            </div>
          )}

          {/* MODELO 4: POLAROID */}
          {model === 'polaroid' && (
            <div className="st-polaroid">
              <div className="st-polaroid-frame">
                {fields.route && hasRoute && (
                  <RouteSvg normPts={normPts} color={colorObj.accent} width={190} height={155} strokeWidth={4} />
                )}
              </div>
              <div className="st-polaroid-caption">
                <b>{cleanTitle}</b>
                <span>
                  {[fields.time ? durationStr : null, fields.kcal ? `${kcalStr} kcal` : null, fields.distance && (log.distanceKm || 0) > 0 ? distStr : null]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
                {fields.brand && (
                  <img src="./assets/logo-gymcat.png" alt="GymCats" className="st-polaroid-logo" />
                )}
              </div>
            </div>
          )}

          {/* MODELO 5: LINHA */}
          {model === 'line' && (
            <div className="st-center-col">
              <div className="st-line-pill">
                <IconComp width="15" height="15" />
                <span>
                  {[
                    cleanTitle,
                    fields.time ? durationStr : null,
                    fields.distance && (log.distanceKm || 0) > 0 ? distStr : null,
                    fields.kcal ? `${kcalStr} kcal` : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </div>
              {fields.brand && (
                <div className="st-brand center" style={{ marginTop: 10 }}>
                  <img src="./assets/logo-gymcat.png" alt="GymCats" />
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Input oculto de galeria para "Foto" */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={handlePickPhoto}
      />

      {/* Painel inferior de configurações */}
      {!hideControls && (
        <section className="cshare-dock">
          {/* 5 abas superiores */}
          <div className="cshare-tabs" role="tablist">
            {[
              { id: 'model', label: 'Modelo', icon: IGrid },
              { id: 'color', label: 'Cor', icon: IPalette },
              { id: 'font', label: 'Fonte', textIcon: 'Aa' },
              { id: 'bg', label: 'Fundo', icon: IImage },
              { id: 'data', label: 'Dados', icon: ISliders },
            ].map((t) => {
              const active = tab === t.id;
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={`cshare-tab ${active ? 'active' : ''}`}
                  onClick={() => setTab(t.id)}
                >
                  {Icon ? <Icon width="19" height="19" /> : <span className="cshare-aa">{t.textIcon}</span>}
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          {/* Conteúdo da aba selecionada */}
          <div className="cshare-tab-body">
            {tab === 'model' && (
              <div className="cshare-models-row">
                {SHARE_MODELS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className={`cshare-model-item ${model === m.id ? 'active' : ''}`}
                    onClick={() => setModel(m.id)}
                  >
                    <div className={`cshare-thumb thumb-${m.id}`}>
                      {m.id === 'route' && (
                        <>
                          <span className="th-pill" />
                          <RouteSvg normPts={thumbPts} color="#a98eff" width={54} height={42} strokeWidth={2.4} />
                          <span className="th-num">00:10</span>
                        </>
                      )}
                      {m.id === 'highlight' && (
                        <>
                          <span className="th-pill sm" />
                          <span className="th-big">00:10</span>
                          <span className="th-bars" />
                        </>
                      )}
                      {m.id === 'split' && (
                        <>
                          <div className="th-split-top">
                            <span className="th-box accent" />
                            <span className="th-box" />
                          </div>
                          <span className="th-box wide" />
                        </>
                      )}
                      {m.id === 'polaroid' && (
                        <div className="th-pol">
                          <div className="th-pol-in" />
                        </div>
                      )}
                      {m.id === 'line' && <span className="th-line-badge" />}
                    </div>
                    <span>{m.label}</span>
                  </button>
                ))}
              </div>
            )}

            {tab === 'color' && (
              <div className="cshare-colors-row">
                {SHARE_COLORS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className={`cshare-color-item ${colorId === c.id ? 'active' : ''}`}
                    onClick={() => setColorId(c.id)}
                  >
                    <span className="cshare-swatch" style={{ background: c.accent }}>
                      {colorId === c.id && <ICheck width="14" height="14" color={c.pillInk} />}
                    </span>
                    <span>{c.label}</span>
                  </button>
                ))}
              </div>
            )}

            {tab === 'font' && (
              <div className="cshare-fonts-row">
                {SHARE_FONTS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    className={`cshare-font-chip ${fontId === f.id ? 'active' : ''}`}
                    style={{ fontFamily: f.family }}
                    onClick={() => setFontId(f.id)}
                  >
                    <b>Aa</b>
                    <span>{f.label}</span>
                  </button>
                ))}
              </div>
            )}

            {tab === 'bg' && (
              <div className="cshare-bg-grid">
                {SHARE_BACKGROUNDS.map((b) => {
                  const active = bgType === b.id;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      className={`cshare-bg-card ${active ? 'active' : ''}`}
                      onClick={() => selectBackground(b.id)}
                    >
                      <div className={`cshare-bg-thumb bg-thumb-${b.id}`}>
                        {b.id === 'photo' && (
                          photoUrl ? (
                            <img src={photoUrl} alt="Foto escolhida" className="thumb-cover" />
                          ) : (
                            <IImage width="24" height="24" />
                          )
                        )}
                        {b.id === 'gymcats' && (
                          <img src="./assets/logo-gymcat.png" alt="GymCats" className="thumb-logo" />
                        )}
                        {b.id === 'transparent' && (
                          <span className="thumb-png-tag">PNG</span>
                        )}
                      </div>
                      <span className="cshare-bg-label">{b.label}</span>
                      {b.id === 'photo' && photoUrl && (
                        <span
                          className="cshare-bg-change"
                          onClick={(e) => {
                            e.stopPropagation();
                            fileInputRef.current?.click();
                          }}
                        >
                          Trocar foto
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {tab === 'data' && (
              <div className="cshare-data-grid">
                {[
                  ['time', 'Tempo'],
                  ['kcal', 'Calorias'],
                  ['distance', 'Distância'],
                  ['pace', 'Ritmo /km'],
                  ['route', 'Trajeto'],
                  ['brand', 'Logo GymCats'],
                ].map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    className={`cshare-data-toggle ${fields[key] ? 'on' : ''}`}
                    onClick={() => toggleField(key)}
                  >
                    <span>{label}</span>
                    <span className="cshare-check-dot">
                      {fields[key] && <ICheck width="12" height="12" />}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Rodapé: Download + Postar no Instagram */}
          <div className="cshare-actions">
            <button
              type="button"
              className="cshare-dl-btn"
              onClick={handleDownload}
              disabled={busy}
              aria-label="Baixar PNG"
              title="Baixar PNG"
            >
              <IDownload width="21" height="21" />
            </button>
            <button
              type="button"
              className="cshare-ig-cta"
              onClick={handlePostInstagram}
              disabled={busy}
            >
              <IInstagram width="20" height="20" />
              <span>{busy ? 'Gerando PNG…' : 'Postar no Instagram'}</span>
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
