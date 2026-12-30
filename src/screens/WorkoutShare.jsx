import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../lib/store.jsx';
import { workoutStats } from '../lib/shareCard.js';
import { formatClock } from '../lib/geo.js';
import {
  WORKOUT_SHARE_MODELS,
  SHARE_FONTS,
  SHARE_BACKGROUNDS,
  resolveShareColor,
  getBestRecord,
  formatVolume,
  renderWorkoutShareCanvas,
} from '../lib/workoutShareCard.js';
import ShareColorPicker from '../components/ShareColorPicker.jsx';
import {
  preloadShareAssets,
  shareCanvasSystem,
  shareCanvasToInstagram,
} from '../lib/shareExport.js';
import { useShareTransform } from '../lib/shareTransform.js';
import { goBack, navigate } from '../lib/router.js';
import AnatomySilhouette from '../components/AnatomySilhouette.jsx';
import {
  IChevL, IEye, IEyeOff, IGrid, IPalette, IImage, ISliders, IHand,
  IShare, IInstagram, ICheck,
} from '../components/Icons.jsx';
import { toast } from '../components/UI.jsx';

export default function WorkoutShare({ id }) {
  const { data, update } = useStore();

  const log = useMemo(() => {
    const list = data.logs || [];
    if (id) {
      const found = list.find((l) => l.id === id);
      if (found) return found;
    }
    return list[list.length - 1] || null;
  }, [data.logs, id]);

  const [tab, setTab] = useState('model'); // 'model' | 'color' | 'font' | 'bg' | 'data'
  const [model, setModel] = useState('front_back');
  const [colorId, setColorId] = useState('purple');
  const [fontId, setFontId] = useState('modern');
  const [bgType, setBgType] = useState('transparent'); // 'photo' | 'gymcats' | 'transparent'
  const [photoUrl, setPhotoUrl] = useState(null);
  const [gender, setGenderState] = useState(() => data?.settings?.anatomyGender || 'male'); // 'male' | 'female'
  const setGender = (g) => {
    setGenderState(g);
    update?.((d) => {
      d.settings.anatomyGender = g;
    });
  };
  const [fields, setFields] = useState({
    name: true,
    duration: true,
    sets: true,
    volume: true,
    exercises: true,
    brand: true,
  });
  const [hideControls, setHideControls] = useState(false);
  const [busy, setBusy] = useState(false);

  const fileInputRef = useRef(null);
  const stageRef = useRef(null);
  const {
    offset,
    scale,
    dragging,
    zoomIn,
    zoomOut,
    resetZoom,
    transformCss,
    bind: bindTransform,
  } = useShareTransform();

  if (!log) {
    return (
      <div className="card empty" style={{ marginTop: 40 }}>
        <img src="./assets/avatars/cat-dumbbell.png" alt="" />
        <p style={{ marginBottom: 12 }}>Nenhum treino encontrado para compartilhar.</p>
        <button type="button" className="btn" onClick={() => navigate('home')}>Voltar ao início</button>
      </div>
    );
  }

  const colorObj = resolveShareColor(colorId);
  const fontObj = SHARE_FONTS.find((f) => f.id === fontId) || SHARE_FONTS[0];
  const { muscleCounts, sets, volume } = useMemo(() => workoutStats(log), [log]);
  const durationStr = formatClock(log.duration || 0);
  const volumeStr = formatVolume(volume);
  const best = useMemo(() => getBestRecord(log), [log]);
  const exList = (log.exercises || []).slice(0, 5);

  const metricsList = [];
  if (fields.duration) metricsList.push({ val: durationStr, lbl: 'de treino' });
  if (fields.volume) metricsList.push({ val: volumeStr, lbl: 'de volume' });
  if (fields.sets) metricsList.push({ val: String(sets), lbl: 'séries válidas' });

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

  useEffect(() => {
    preloadShareAssets();
  }, []);

  const renderOpts = () => ({
    log,
    model,
    colorId,
    fontId,
    bgType,
    photoUrl,
    gender,
    fields,
    offset,
    scale,
    stageSize: stageRef.current
      ? { w: stageRef.current.clientWidth, h: stageRef.current.clientHeight }
      : null,
  });

  const handleShareSystem = async () => {
    setBusy(true);
    try {
      const fileName = `gymcats-treino-${bgType === 'transparent' ? 'sem-fundo-' : ''}${log.date}.png`;
      const canvas = await renderWorkoutShareCanvas(renderOpts());
      const res = await shareCanvasSystem({
        canvas,
        fileName,
        title: `GymCats · ${log.name}`,
      });
      if (res?.mode === 'download') {
        toast(bgType === 'transparent' ? 'PNG sem fundo baixado!' : 'Imagem PNG baixada!');
      }
    } catch (e) {
      if (e?.name !== 'AbortError') toast('Não foi possível compartilhar a imagem');
    }
    setBusy(false);
  };

  const handlePostInstagram = async () => {
    setBusy(true);
    try {
      const fileName = `gymcats-treino-${log.date}.png`;
      const canvas = await renderWorkoutShareCanvas(renderOpts());
      const res = await shareCanvasToInstagram({
        canvas,
        fileName,
        title: `GymCats · ${log.name}`,
        isSticker: bgType === 'transparent',
      });
      if (res?.mode === 'download') {
        toast(
          bgType === 'transparent'
            ? 'PNG sem fundo baixado! Cole nos Stories do Instagram.'
            : 'PNG baixado! Pronto para postar no Instagram.'
        );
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
          onClick={() => goBack('home')}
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
      <div className="cshare-stage" ref={stageRef}>
        {!hideControls && !dragging && (
          <div className="cshare-stage-tools">
            <div className="cshare-drag-hint">
              <IHand width="15" height="15" />
              <span>Arraste ou use pinça</span>
            </div>
            <div className="cshare-zoom-pill">
              <button type="button" onClick={zoomOut} aria-label="Diminuir tamanho">−</button>
              <button type="button" className="cshare-zoom-val" onClick={resetZoom} title="Redefinir tamanho">
                {Math.round(scale * 100)}%
              </button>
              <button type="button" onClick={zoomIn} aria-label="Aumentar tamanho">+</button>
            </div>
          </div>
        )}

        <div
          className={`cshare-sticker wshare-sticker model-${model}`}
          style={{
            transform: transformCss,
            fontFamily: fontObj.family,
            '--sticker-accent': colorObj.accent,
            '--sticker-ink': colorObj.pillInk,
          }}
          {...bindTransform}
        >
          {/* MODELO 1: FRENTE E COSTAS (padrão) */}
          {model === 'front_back' && (
            <div className="ws-glass-card">
              {fields.name && <div className="ws-card-title">{log.name}</div>}
              <div className="ws-anatomy-wrap">
                <AnatomySilhouette
                  counts={muscleCounts}
                  exercises={log.exercises}
                  gender={gender}
                  sides={['front', 'back']}
                  accent={colorObj.accent}
                  height={165}
                />
              </div>

              {metricsList.length > 0 && (
                <div className="ws-kpis-row">
                  {metricsList.map((m, i) => (
                    <div key={i} className="ws-kpi">
                      <b>{m.val}</b>
                      <span>{m.lbl}</span>
                    </div>
                  ))}
                </div>
              )}

              {fields.exercises && exList.length > 0 && (
                <div className="ws-ex-list">
                  {exList.map((ex, i) => (
                    <div key={i} className="ws-ex-row">
                      <span className="ellipsis">{ex.name}</span>
                      <b>{ex.sets.length} ×</b>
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

          {/* MODELO 2: CORPO */}
          {model === 'body' && (
            <div className="ws-glass-card">
              <div className="ws-body-split">
                <AnatomySilhouette
                  counts={muscleCounts}
                  exercises={log.exercises}
                  gender={gender}
                  sides={['front']}
                  accent={colorObj.accent}
                  height={175}
                />
                <div className="ws-body-right">
                  {fields.name && <div className="ws-card-title left">{log.name}</div>}
                  {metricsList.map((m, i) => (
                    <div key={i} className="ws-kpi">
                      <b>{m.val}</b>
                      <span>{m.lbl}</span>
                    </div>
                  ))}
                </div>
              </div>

              {fields.exercises && exList.length > 0 && (
                <div className="ws-ex-list">
                  {exList.map((ex, i) => (
                    <div key={i} className="ws-ex-row">
                      <span className="ellipsis">{ex.name}</span>
                      <b>{ex.sets.length} ×</b>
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

          {/* MODELO 3: RECORDE */}
          {model === 'record' && (
            <div className="ws-record-card">
              <div className="ws-record-eyebrow">★ {fields.name ? log.name : 'Treino concluído'}</div>
              <div className="ws-record-ex ellipsis">{best.name}</div>
              <div className="ws-record-val" style={{ fontWeight: fontObj.weight }}>
                {best.weight > 0 ? `${best.weight} kg` : volumeStr}
              </div>
              <div className="ws-record-foot">
                <span>
                  {[fields.duration ? `Treino durou ${durationStr}` : null, fields.sets ? `${sets} séries` : null]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
                {fields.brand && <img src="./assets/logo-gymcat.png" alt="GymCats" className="ws-record-logo" />}
              </div>
            </div>
          )}

          {/* MODELO 4: DESTAQUE */}
          {model === 'highlight' && (
            <div className="st-center-col">
              {fields.name && <div className="ws-highlight-name">{log.name}</div>}
              <div className="st-hero-num accent" style={{ fontWeight: fontObj.weight }}>
                {fields.duration ? durationStr : volumeStr}
              </div>
              <div className="st-metrics-row center">
                {metricsList
                  .filter((m) => m.val !== (fields.duration ? durationStr : volumeStr))
                  .map((m, i) => (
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

          {/* MODELO 5: COLUNA */}
          {model === 'column' && (
            <div className="ws-column-card">
              <div className="ws-column-bar" />
              <div className="ws-column-body">
                {fields.name && <div className="ws-card-title left">{log.name}</div>}
                {metricsList.map((m, i) => (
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
        <section className={`cshare-dock ${dragging ? 'is-dragging' : ''}`}>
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

          <div className="cshare-tab-body">
            {tab === 'model' && (
              <div className="cshare-models-row">
                {WORKOUT_SHARE_MODELS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className={`cshare-model-item ${model === m.id ? 'active' : ''}`}
                    onClick={() => setModel(m.id)}
                  >
                    <div className={`cshare-thumb wthumb-${m.id}`}>
                      {m.id === 'body' && (
                        <div className="wth-body-row">
                          <AnatomySilhouette counts={muscleCounts} exercises={log.exercises} gender={gender} sides={['front']} accent="#a98eff" height={44} />
                          <div className="wth-lines">
                            <span /><span /><span />
                          </div>
                        </div>
                      )}
                      {m.id === 'front_back' && (
                        <div className="wth-center">
                          <AnatomySilhouette counts={muscleCounts} exercises={log.exercises} gender={gender} sides={['front', 'back']} accent="#a98eff" height={44} />
                          <div className="wth-bottom-bars"><span /><span /><span /></div>
                        </div>
                      )}
                      {m.id === 'record' && (
                        <div className="wth-record">
                          <span className="wth-rec-num">{best.weight > 0 ? `${best.weight}kg` : '0 kg'}</span>
                        </div>
                      )}
                      {m.id === 'highlight' && (
                        <div className="wth-center">
                          <span className="th-big">{durationStr}</span>
                          <span className="th-bars" />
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
              <ShareColorPicker colorId={colorId} onChange={setColorId} />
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
                    ['name', 'Nome'],
                    ['duration', 'Duração'],
                    ['sets', 'Séries'],
                    ['volume', 'Volume'],
                    ['exercises', 'Exercícios'],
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

                {/* Seletor de silhueta Masculino / Feminino */}
                <div className="ws-gender-row" role="radiogroup" aria-label="Silhueta corporal">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={gender === 'male'}
                    className={`ws-gender-pill ${gender === 'male' ? 'on' : ''}`}
                    onClick={() => setGender('male')}
                  >
                    Masculino
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={gender === 'female'}
                    className={`ws-gender-pill ${gender === 'female' ? 'on' : ''}`}
                    onClick={() => setGender('female')}
                  >
                    Feminino
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="cshare-actions">
            <button
              type="button"
              className="cshare-dl-btn"
              onClick={handleShareSystem}
              disabled={busy}
              aria-label="Compartilhar imagem"
              title="Compartilhar imagem"
            >
              <IShare width="21" height="21" />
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
