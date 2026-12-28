import { useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { useStore, stepsOn, latestWeightKg } from '../lib/store.jsx';
import { todayKey } from '../lib/date.js';
import {
  STEPS_SHARE_MODELS,
  SHARE_COLORS,
  SHARE_FONTS,
  SHARE_BACKGROUNDS,
  calcStepsMetrics,
  formatActiveTime,
  renderStepsShareBlob,
  renderStepsShareBase64,
} from '../lib/stepsShareCard.js';
import { StepsRadialGauge } from './Steps.jsx';
import { goBack } from '../lib/router.js';
import {
  IChevL,
  IEye,
  IEyeOff,
  IGrid,
  IPalette,
  IImage,
  ISliders,
  IHand,
  IDownload,
  IInstagram,
  ICheck,
} from '../components/Icons.jsx';
import { toast, fmtNum } from '../components/UI.jsx';

export default function StepsShare() {
  const { data } = useStore();
  const today = todayKey();
  const steps = stepsOn(data, today);
  const stepGoal = data.settings.stepGoal || 8000;
  const weightKg = latestWeightKg(data);
  const { distKm, kcal, activeMin } = calcStepsMetrics(steps, weightKg);
  const ratio = Math.min(1, steps / Math.max(1, stepGoal));

  const [tab, setTab] = useState('model'); // 'model' | 'color' | 'font' | 'bg' | 'data'
  const [model, setModel] = useState('arc');
  const [colorId, setColorId] = useState('purple');
  const [fontId, setFontId] = useState('modern');
  const [bgType, setBgType] = useState('transparent'); // 'photo' | 'gymcats' | 'transparent'
  const [photoUrl, setPhotoUrl] = useState(null);
  const [fields, setFields] = useState({
    goal: true,
    distance: true,
    kcal: true,
    time: true,
    brand: true,
  });
  const [hideControls, setHideControls] = useState(false);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [busy, setBusy] = useState(false);

  const fileInputRef = useRef(null);
  const dragRef = useRef(null);

  const colorObj = SHARE_COLORS.find((c) => c.id === colorId) || SHARE_COLORS[0];
  const fontObj = SHARE_FONTS.find((f) => f.id === fontId) || SHARE_FONTS[0];

  const subMetrics = [];
  if (fields.distance) subMetrics.push({ val: `${fmtNum(distKm, 1)} km`, lbl: 'distância' });
  if (fields.kcal) subMetrics.push({ val: `${fmtNum(kcal)}`, lbl: 'kcal' });
  if (fields.time) subMetrics.push({ val: formatActiveTime(activeMin), lbl: 'tempo ativo' });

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
  const onPointerUp = () => { dragRef.current = null; };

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

  const selectBackground = (bgId) => {
    if (bgId === 'photo') {
      if (photoUrl) setBgType('photo');
      else fileInputRef.current?.click();
    } else {
      setBgType(bgId);
    }
  };

  const renderOpts = () => ({
    steps,
    stepGoal,
    weightKg,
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
    a.download = `gymcats-passos-${bgType === 'transparent' ? 'sem-fundo-' : ''}${today}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1200);
  };

  const handleDownload = async () => {
    setBusy(true);
    try {
      const blob = await renderStepsShareBlob(renderOpts());
      downloadBlob(blob);
      toast(bgType === 'transparent' ? 'PNG sem fundo baixado!' : 'Imagem PNG baixada!');
    } catch {
      toast('Erro ao gerar imagem');
    }
    setBusy(false);
  };

  const handlePostInstagram = async () => {
    setBusy(true);
    try {
      const fileName = `gymcats-passos-${today}.png`;
      if (Capacitor.isNativePlatform()) {
        const base64 = await renderStepsShareBase64(renderOpts());
        const saved = await Filesystem.writeFile({
          path: fileName,
          data: base64,
          directory: Directory.Cache,
        });
        await Share.share({
          title: `GymCats · ${fmtNum(steps)} passos`,
          files: [saved.uri],
          dialogTitle: 'Postar no Instagram',
        });
      } else {
        const blob = await renderStepsShareBlob(renderOpts());
        const file = new File([blob], fileName, { type: 'image/png' });
        if (navigator.share && navigator.canShare?.({ files: [file] })) {
          await navigator.share({ title: `GymCats · ${fmtNum(steps)} passos`, files: [file] });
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
      if (e?.name !== 'AbortError') toast('Não foi possível compartilhar a imagem');
    }
    setBusy(false);
  };

  const toggleField = (key) => setFields((f) => ({ ...f, [key]: !f[key] }));

  return (
    <div className={`cshare-screen bg-${bgType}`}>
      {/* Camadas de fundo */}
      {bgType === 'photo' && photoUrl && (
        <div className="cshare-bg-photo" style={{ backgroundImage: `url(${photoUrl})` }} />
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
          onClick={() => goBack('passos')}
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

      {/* Palco arrastável */}
      <div className="cshare-stage">
        {!hideControls && (
          <div className="cshare-drag-hint">
            <IHand width="15" height="15" />
            <span>Arraste para posicionar</span>
          </div>
        )}

        <div
          className={`cshare-sticker wshare-sticker sshare-sticker model-${model}`}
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
          {/* MODELO 1: ARCO */}
          {model === 'arc' && (
            <div className="sshare-arc-wrap">
              <StepsRadialGauge
                steps={steps}
                stepGoal={stepGoal}
                accent={colorObj.accent}
                trackColor="rgba(255,255,255,0.16)"
                size={238}
                compact
                showGoal={fields.goal}
              />

              {subMetrics.length > 0 && (
                <div className="sshare-mini-cards">
                  {subMetrics.map((m, i) => (
                    <div key={i} className="sshare-mini-card">
                      <b>{m.val}</b>
                      <span>{m.lbl}</span>
                    </div>
                  ))}
                </div>
              )}

              {fields.brand && (
                <div className="st-brand center" style={{ marginTop: 12 }}>
                  <img src="./assets/logo-gymcat.png" alt="GymCats" />
                </div>
              )}
            </div>
          )}

          {/* MODELO 2: EM FOCO (design simples e limpo) */}
          {model === 'focus' && (
            <div className="st-center-col sshare-focus-col">
              <div className="sshare-focus-title">Passos de hoje</div>
              <div className="sshare-focus-num" style={{ fontWeight: fontObj.weight }}>
                {fmtNum(steps)}
              </div>
              {fields.goal && (
                <div className="sshare-focus-prog-wrap">
                  <div className="sshare-focus-prog">
                    <span style={{ width: `${Math.round(ratio * 100)}%` }} />
                  </div>
                  <small>meta {fmtNum(stepGoal)} passos</small>
                </div>
              )}
              {subMetrics.length > 0 && (
                <div className="st-metrics-row center" style={{ marginTop: 14 }}>
                  {subMetrics.map((m, i) => (
                    <div key={i} className="st-metric">
                      <b>{m.val}</b>
                      <span>{m.lbl}</span>
                    </div>
                  ))}
                </div>
              )}
              {fields.brand && (
                <div className="st-brand center" style={{ marginTop: 12 }}>
                  <img src="./assets/logo-gymcat.png" alt="GymCats" />
                </div>
              )}
            </div>
          )}

          {/* MODELO 3: CARTÃO */}
          {model === 'card' && (
            <div className="ws-glass-card">
              <div className="ws-card-title left">PASSOS · HOJE</div>
              <div className="sshare-card-num" style={{ fontWeight: fontObj.weight }}>
                {fmtNum(steps)}
              </div>
              {fields.goal && (
                <>
                  <div className="sshare-card-sub">de {fmtNum(stepGoal)} passos</div>
                  <div className="sshare-card-bar">
                    <span style={{ width: `${Math.round(ratio * 100)}%` }} />
                  </div>
                </>
              )}
              {subMetrics.length > 0 && (
                <div className="ws-kpis-row" style={{ marginTop: 14, marginBottom: 4 }}>
                  {subMetrics.map((m, i) => (
                    <div key={i} className="ws-kpi">
                      <b>{m.val}</b>
                      <span>{m.lbl}</span>
                    </div>
                  ))}
                </div>
              )}
              {fields.brand && (
                <div className="st-brand" style={{ marginTop: 12 }}>
                  <img src="./assets/logo-gymcat.png" alt="GymCats" />
                </div>
              )}
            </div>
          )}

          {/* MODELO 4: RITMO (cartão colorido inclinado para a esquerda, sem barra, minimalista, logo no cantinho) */}
          {model === 'rhythm' && (
            <div className="sshare-rhythm-card">
              <div className="sshare-rhythm-eyebrow">
                {fields.goal ? `Passos · Meta ${fmtNum(stepGoal)}` : 'Passos de hoje'}
              </div>
              <div className="sshare-rhythm-num" style={{ fontWeight: fontObj.weight }}>
                {fmtNum(steps)}
              </div>
              <div className="sshare-rhythm-foot">
                <div className="sshare-rhythm-metrics">
                  {subMetrics
                    .map((m) => (m.lbl === 'kcal' ? `${m.val} kcal` : m.val))
                    .join(' · ')}
                </div>
                {fields.brand && (
                  <img
                    src="./assets/logo-gymcat.png"
                    alt="GymCats"
                    className="sshare-rhythm-logo"
                  />
                )}
              </div>
            </div>
          )}

          {/* MODELO 5: COLUNA */}
          {model === 'column' && (
            <div className="ws-column-card">
              <div className="ws-column-bar" />
              <div className="ws-column-body">
                <div className="ws-card-title left">Passos · Hoje</div>
                <div className="ws-col-metric">
                  <b>{fmtNum(steps)}</b>
                  <span>{fields.goal ? `de ${fmtNum(stepGoal)} passos` : 'passos hoje'}</span>
                </div>
                {subMetrics.map((m, i) => (
                  <div key={i} className="ws-col-metric">
                    <b>{m.val}</b>
                    <span>{m.lbl}</span>
                  </div>
                ))}
                {fields.brand && (
                  <div className="st-brand" style={{ marginTop: 10 }}>
                    <img src="./assets/logo-gymcat.png" alt="GymCats" />
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Input de galeria para "Foto" */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={handlePickPhoto}
      />

      {/* Dock inferior de opções */}
      {!hideControls && (
        <section className="cshare-dock">
          <div className="cshare-tabs" role="tablist">
            {[
              { id: 'model', label: 'Modelo', icon: IGrid },
              { id: 'color', label: model === 'rhythm' ? 'Cor fundo' : 'Cor', icon: IPalette },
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

          <div className="cshare-tab-body">
            {tab === 'model' && (
              <div className="cshare-models-row">
                {STEPS_SHARE_MODELS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className={`cshare-model-item ${model === m.id ? 'active' : ''}`}
                    onClick={() => setModel(m.id)}
                  >
                    <div className={`cshare-thumb sthumb-${m.id}`}>
                      {m.id === 'arc' && (
                        <div className="sth-arc">
                          <svg viewBox="0 0 60 52" width="46" height="40">
                            <path
                              d="M11 43 A23 23 0 1 1 49 43"
                              fill="none"
                              stroke="rgba(255,255,255,0.2)"
                              strokeWidth="4.5"
                              strokeDasharray="3 3"
                              strokeLinecap="round"
                            />
                            <path
                              d="M11 43 A23 23 0 0 1 32 8"
                              fill="none"
                              stroke="#a98eff"
                              strokeWidth="4.8"
                              strokeDasharray="3 3"
                              strokeLinecap="round"
                            />
                          </svg>
                        </div>
                      )}
                      {m.id === 'focus' && (
                        <div className="wth-center">
                          <span className="th-big" style={{ color: '#a98eff' }}>{fmtNum(steps)}</span>
                          <span className="sth-focus-line" />
                          <div className="wth-bottom-bars"><span /><span /><span /></div>
                        </div>
                      )}
                      {m.id === 'card' && (
                        <div className="wth-center">
                          <div className="sth-card-box">
                            <span className="sth-card-prog" />
                            <div className="wth-bottom-bars"><span /><span /><span /></div>
                          </div>
                        </div>
                      )}
                      {m.id === 'rhythm' && (
                        <div className="sth-rhythm-wrap">
                          <div className="sth-rhythm-card">
                            <b>{fmtNum(steps)}</b>
                            <span />
                          </div>
                        </div>
                      )}
                      {m.id === 'column' && (
                        <div className="wth-col">
                          <span className="wth-col-bar" />
                          <div className="wth-lines">
                            <span /><span /><span />
                          </div>
                        </div>
                      )}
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
              <div className="ws-data-wrap">
                <div className="ws-data-pills">
                  {[
                    ['goal', 'Meta'],
                    ['distance', 'Distância'],
                    ['kcal', 'Calorias'],
                    ['time', 'Tempo ativo'],
                    ['brand', 'Logo'],
                  ].map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      className={`ws-data-pill ${fields[key] ? 'on' : ''}`}
                      onClick={() => toggleField(key)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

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
