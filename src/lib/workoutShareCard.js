// Renderizador PNG (1080×1920 Stories) para compartilhamento de Treino de Musculação
// Suporta 5 modelos (Corpo, Frente e costas, Recorde, Destaque, Coluna),
// silhuetas Masculina e Feminina, e 3 fundos (Foto, GymCats, Sem Fundo PNG transparente)
import { workoutStats } from './shareCard.js';
import { formatClock } from './geo.js';
import { SHARE_COLORS, SHARE_FONTS, SHARE_BACKGROUNDS, resolveShareColor } from './cardioShareCard.js';
import { buildAnatomySvgString } from '../components/AnatomySilhouette.jsx';
import { loadImgCached as loadImg } from './shareExport.js';

export { SHARE_COLORS, SHARE_FONTS, SHARE_BACKGROUNDS, resolveShareColor };

export const WORKOUT_SHARE_MODELS = [
  { id: 'body', label: 'Corpo' },
  { id: 'front_back', label: 'Frente e costas' },
  { id: 'record', label: 'Recorde' },
  { id: 'highlight', label: 'Destaque' },
  { id: 'column', label: 'Coluna' },
];

const svgToImg = (svgStr) =>
  loadImg(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgStr)}`);

function roundRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawCoverImage(ctx, img, W, H) {
  const ir = img.width / img.height;
  const cr = W / H;
  let dw = W, dh = H, dx = 0, dy = 0;
  if (ir > cr) {
    dh = H;
    dw = H * ir;
    dx = (W - dw) / 2;
  } else {
    dw = W;
    dh = W / ir;
    dy = (H - dh) / 2;
  }
  ctx.drawImage(img, dx, dy, dw, dh);
}

function truncateText(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > maxWidth) {
    s = s.slice(0, -1);
  }
  return `${s}…`;
}

export function getBestRecord(log) {
  let best = { name: log?.exercises?.[0]?.name || 'Treino concluído', weight: 0, reps: 0 };
  for (const ex of log?.exercises || []) {
    for (const s of ex.sets || []) {
      const w = +s.weight || 0;
      const r = +s.reps || 0;
      if (w > best.weight || (w === best.weight && r > best.reps)) {
        best = { name: ex.name, weight: w, reps: r };
      }
    }
  }
  return best;
}

export function formatVolume(volume) {
  const v = Math.round(volume || 0);
  if (v >= 10000) return `${(v / 1000).toFixed(1).replace('.', ',')} t`;
  return `${v.toLocaleString('pt-BR')} kg`;
}

export async function renderWorkoutShareCanvas({
  log,
  model = 'front_back',
  colorId = 'purple',
  fontId = 'modern',
  bgType = 'transparent', // 'photo' | 'gymcats' | 'transparent'
  photoUrl = null,
  gender = 'male', // 'male' | 'female'
  fields = { name: true, duration: true, sets: true, volume: true, exercises: true, brand: true },
  offset = { x: 0, y: 0 },
  scale = 1,
  stageSize = null,
}) {
  const W = 1080;
  const H = 1920;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { alpha: true });

  const colorObj = resolveShareColor(colorId);
  const fontObj = SHARE_FONTS.find((f) => f.id === fontId) || SHARE_FONTS[0];
  const accent = colorObj.accent;
  const textCol = colorObj.text;

  const { muscleCounts, sets, volume } = workoutStats(log);
  const durationStr = formatClock(log?.duration || 0);
  const volumeStr = formatVolume(volume);
  const best = getBestRecord(log);

  const needFront = model === 'body' || model === 'front_back';
  const needBack = model === 'front_back';
  const [logoImg, userPhoto, frontBodyImg, backBodyImg] = await Promise.all([
    loadImg('./assets/logo-gymcat.png'),
    bgType === 'photo' && photoUrl ? loadImg(photoUrl) : Promise.resolve(null),
    needFront
      ? svgToImg(buildAnatomySvgString({ counts: muscleCounts, exercises: log?.exercises, gender, side: 'front', accent }))
      : Promise.resolve(null),
    needBack
      ? svgToImg(buildAnatomySvgString({ counts: muscleCounts, exercises: log?.exercises, gender, side: 'back', accent }))
      : Promise.resolve(null),
  ]);

  const drawBodySide = (side, x, y, w, h) => {
    const img = side === 'back' ? backBodyImg : frontBodyImg;
    if (img) ctx.drawImage(img, x, y, w, h);
  };

  // 1) FUNDO
  if (bgType === 'photo' && userPhoto) {
    drawCoverImage(ctx, userPhoto, W, H);
    const vig = ctx.createLinearGradient(0, 0, 0, H);
    vig.addColorStop(0, 'rgba(10, 8, 16, 0.25)');
    vig.addColorStop(0.5, 'rgba(10, 8, 16, 0.16)');
    vig.addColorStop(1, 'rgba(10, 8, 16, 0.48)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, W, H);
  } else if (bgType === 'gymcats') {
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, '#3e1b99');
    grad.addColorStop(0.5, '#190d36');
    grad.addColorStop(1, '#0c0914');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
    if (logoImg) {
      ctx.save();
      ctx.globalAlpha = 0.16;
      const lw = 760;
      const lh = (logoImg.height / logoImg.width) * lw;
      ctx.drawImage(logoImg, (W - lw) / 2, (H - lh) / 2, lw, lh);
      ctx.restore();
    }
  } else {
    ctx.clearRect(0, 0, W, H);
  }

  const dx = stageSize?.w ? ((offset?.x || 0) / stageSize.w) * W : (offset?.x || 0) * 2.8;
  const dy = stageSize?.h ? ((offset?.y || 0) / stageSize.h) * H : (offset?.y || 0) * 2.8;
  const sc = Math.max(0.55, Math.min(1.65, +scale || 1));

  const drawBrand = (bx, by, align = 'left') => {
    if (!fields.brand) return;
    ctx.save();
    if (logoImg) {
      const h = 50;
      const w = (logoImg.width / logoImg.height) * h;
      const x = align === 'center' ? bx - w / 2 : bx;
      ctx.drawImage(logoImg, x, by, w, h);
    } else {
      ctx.font = `700 32px ${fontObj.family}`;
      ctx.fillStyle = textCol;
      ctx.textAlign = align;
      ctx.fillText('GymCats', bx, by + 34);
    }
    ctx.restore();
  };

  ctx.save();
  ctx.translate(W / 2 + dx, H / 2 + dy);
  ctx.scale(sc, sc);
  ctx.translate(-W / 2, -H / 2);

  const metricsList = [];
  if (fields.duration) metricsList.push({ val: durationStr, lbl: 'de treino' });
  if (fields.volume) metricsList.push({ val: volumeStr, lbl: 'de volume' });
  if (fields.sets) metricsList.push({ val: String(sets), lbl: 'séries válidas' });

  const exList = (log?.exercises || []).slice(0, 5);

  // 2) MODELOS
  if (model === 'front_back') {
    const cardX = 88;
    const cardW = W - cardX * 2;
    const exHeight = fields.exercises ? exList.length * 56 + 44 : 0;
    const cardH = 920 + exHeight;
    const cardY = Math.max(180, (H - cardH) / 2);

    // Card translúcido escuro sutil (igual à referência)
    roundRect(ctx, cardX, cardY, cardW, cardH, 48);
    ctx.fillStyle = 'rgba(14, 12, 20, 0.72)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 2;
    ctx.stroke();

    let y = cardY + 96;
    if (fields.name) {
      ctx.font = `${fontObj.weight} 54px ${fontObj.family}`;
      ctx.fillStyle = accent;
      ctx.textAlign = 'center';
      ctx.fillText(truncateText(ctx, log?.name || 'Treino', cardW - 100), W / 2, y);
      y += 40;
    }

    // Corpos Frente e Costas lado a lado (proporção ~0.547 dos modelos vetoriais)
    const bodyH = 480;
    const bodyW = 262;
    const gap = 56;
    const startX = W / 2 - bodyW - gap / 2;
    drawBodySide('front', startX, y, bodyW, bodyH);
    drawBodySide('back', startX + bodyW + gap, y, bodyW, bodyH);
    y += bodyH + 74;

    // Linha de métricas (3 colunas)
    ctx.textAlign = 'left';
    if (metricsList.length > 0) {
      const colW = (cardW - 120) / metricsList.length;
      metricsList.forEach((m, i) => {
        const mx = cardX + 60 + i * colW;
        ctx.font = `${fontObj.weight} 50px ${fontObj.family}`;
        ctx.fillStyle = textCol;
        ctx.fillText(m.val, mx, y);
        ctx.font = `500 28px ${fontObj.family}`;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.68)';
        ctx.fillText(m.lbl, mx, y + 40);
      });
      y += 96;
    }

    // Divisor + Lista de exercícios
    if (fields.exercises && exList.length > 0) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cardX + 60, y);
      ctx.lineTo(cardX + cardW - 60, y);
      ctx.stroke();
      y += 52;

      for (const ex of exList) {
        ctx.textAlign = 'left';
        ctx.font = `600 31px ${fontObj.family}`;
        ctx.fillStyle = textCol;
        ctx.fillText(truncateText(ctx, ex.name, cardW - 220), cardX + 60, y);
        ctx.textAlign = 'right';
        ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
        ctx.fillText(`${ex.sets.length} ×`, cardX + cardW - 60, y);
        y += 56;
      }
      y += 14;
    }

    drawBrand(cardX + 60, y + 6, 'left');
  } else if (model === 'body') {
    const cardX = 88;
    const cardW = W - cardX * 2;
    const exHeight = fields.exercises ? exList.length * 54 + 44 : 0;
    const cardH = 740 + exHeight;
    const cardY = Math.max(200, (H - cardH) / 2);

    roundRect(ctx, cardX, cardY, cardW, cardH, 48);
    ctx.fillStyle = 'rgba(14, 12, 20, 0.72)';
    ctx.fill();

    // Corpo à esquerda + métricas à direita (proporção ~0.547)
    drawBodySide('front', cardX + 60, cardY + 70, 284, 520);

    let ry = cardY + 130;
    const rx = cardX + 410;
    ctx.textAlign = 'left';
    if (fields.name) {
      ctx.font = `${fontObj.weight} 44px ${fontObj.family}`;
      ctx.fillStyle = accent;
      ctx.fillText(truncateText(ctx, log?.name || 'Treino', cardW - 460), rx, ry);
      ry += 84;
    }
    for (const m of metricsList) {
      ctx.font = `${fontObj.weight} 54px ${fontObj.family}`;
      ctx.fillStyle = textCol;
      ctx.fillText(m.val, rx, ry);
      ctx.font = `500 26px ${fontObj.family}`;
      ctx.fillStyle = 'rgba(255,255,255,0.68)';
      ctx.fillText(m.lbl, rx, ry + 36);
      ry += 116;
    }

    let y = cardY + 630;
    if (fields.exercises && exList.length > 0) {
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cardX + 60, y);
      ctx.lineTo(cardX + cardW - 60, y);
      ctx.stroke();
      y += 50;
      for (const ex of exList) {
        ctx.textAlign = 'left';
        ctx.font = `600 30px ${fontObj.family}`;
        ctx.fillStyle = textCol;
        ctx.fillText(truncateText(ctx, ex.name, cardW - 220), cardX + 60, y);
        ctx.textAlign = 'right';
        ctx.fillStyle = 'rgba(255,255,255,0.72)';
        ctx.fillText(`${ex.sets.length} ×`, cardX + cardW - 60, y);
        y += 54;
      }
    }
    drawBrand(cardX + 60, y + 14, 'left');
  } else if (model === 'record') {
    const cardX = 96;
    const cardW = W - cardX * 2;
    const cardH = 540;
    const cardY = (H - cardH) / 2;

    roundRect(ctx, cardX, cardY, cardW, cardH, 48);
    ctx.fillStyle = accent;
    ctx.fill();

    ctx.textAlign = 'left';
    ctx.fillStyle = colorObj.pillInk;
    ctx.font = `700 30px ${fontObj.family}`;
    ctx.fillText(`★  ${fields.name ? (log?.name || 'Treino concluído') : 'Treino concluído'}`, cardX + 56, cardY + 86);

    ctx.font = `600 34px ${fontObj.family}`;
    ctx.fillText(truncateText(ctx, best.name, cardW - 112), cardX + 56, cardY + 160);

    ctx.font = `${fontObj.weight} 118px ${fontObj.family}`;
    ctx.fillText(best.weight > 0 ? `${best.weight} kg` : volumeStr, cardX + 56, cardY + 300);

    ctx.font = `600 30px ${fontObj.family}`;
    ctx.globalAlpha = 0.85;
    const sub = [
      fields.duration ? `Treino durou ${durationStr}` : null,
      fields.sets ? `${sets} séries` : null,
    ].filter(Boolean).join(' · ');
    ctx.fillText(sub, cardX + 56, cardY + 444);
    ctx.globalAlpha = 1;

    if (fields.brand && logoImg) {
      const lh = 46;
      const lw = (logoImg.width / logoImg.height) * lh;
      ctx.drawImage(logoImg, cardX + cardW - lw - 56, cardY + 410, lw, lh);
    }
  } else if (model === 'highlight') {
    const cx = W / 2;
    ctx.textAlign = 'center';
    if (fields.name) {
      ctx.font = `700 44px ${fontObj.family}`;
      ctx.fillStyle = textCol;
      ctx.fillText(log?.name || 'Treino', cx, 690);
    }
    ctx.font = `${fontObj.weight} 168px ${fontObj.family}`;
    ctx.fillStyle = accent;
    ctx.fillText(fields.duration ? durationStr : volumeStr, cx, 880);

    const subMetrics = metricsList.filter((m) => m.val !== (fields.duration ? durationStr : volumeStr));
    const spacing = 260;
    const startX = cx - ((subMetrics.length - 1) * spacing) / 2;
    subMetrics.forEach((m, i) => {
      const x = startX + i * spacing;
      ctx.font = `700 48px ${fontObj.family}`;
      ctx.fillStyle = textCol;
      ctx.fillText(m.val, x, 1010);
      ctx.font = `500 28px ${fontObj.family}`;
      ctx.fillStyle = 'rgba(255,255,255,0.72)';
      ctx.fillText(m.lbl, x, 1052);
    });
    drawBrand(cx, 1130, 'center');
  } else if (model === 'column') {
    const colX = 110;
    let y = 620;
    ctx.textAlign = 'left';

    // Barra vertical decorativa na cor de destaque
    roundRect(ctx, colX - 30, y - 48, 10, 560, 5);
    ctx.fillStyle = accent;
    ctx.fill();

    if (fields.name) {
      ctx.font = `700 42px ${fontObj.family}`;
      ctx.fillStyle = accent;
      ctx.fillText(log?.name || 'Treino', colX, y);
      y += 100;
    }
    for (const m of metricsList) {
      ctx.font = `${fontObj.weight} 72px ${fontObj.family}`;
      ctx.fillStyle = textCol;
      ctx.fillText(m.val, colX, y);
      ctx.font = `500 28px ${fontObj.family}`;
      ctx.fillStyle = 'rgba(255,255,255,0.72)';
      ctx.fillText(m.lbl, colX, y + 38);
      y += 136;
    }
    drawBrand(colX, y + 20, 'left');
  }

  ctx.restore();
  return canvas;
}

export async function renderWorkoutShareBlob(opts) {
  const canvas = await renderWorkoutShareCanvas(opts);
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/png'));
}

export async function renderWorkoutShareBase64(opts) {
  const canvas = await renderWorkoutShareCanvas(opts);
  return canvas.toDataURL('image/png').split(',')[1];
}
