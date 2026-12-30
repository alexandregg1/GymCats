// Cálculos de passos + Renderizador PNG (1080×1920 Stories) para compartilhamento de Passos
// Modelos: 'arc' (Arco), 'focus' (Em foco), 'card' (Cartão), 'rhythm' (Ritmo), 'column' (Coluna)
// Fundos: 'photo' (foto da galeria), 'gymcats' (logo-gymcat.png), 'transparent' (PNG sem fundo)
import { SHARE_COLORS, SHARE_FONTS, SHARE_BACKGROUNDS, resolveShareColor } from './cardioShareCard.js';
import { loadImgCached as loadImg } from './shareExport.js';

export { SHARE_COLORS, SHARE_FONTS, SHARE_BACKGROUNDS, resolveShareColor };

export const STEPS_SHARE_MODELS = [
  { id: 'arc', label: 'Arco' },
  { id: 'focus', label: 'Em foco' },
  { id: 'card', label: 'Cartão' },
  { id: 'rhythm', label: 'Ritmo' },
  { id: 'column', label: 'Coluna' },
];

/** Estima distância (km), calorias (kcal) e tempo ativo (min) a partir do total de passos e peso */
export function calcStepsMetrics(steps, weightKg = 70) {
  const s = Math.max(0, Math.round(+steps || 0));
  const kg = Math.max(30, +weightKg || 70);
  const distKm = s * 0.00075;
  const kcal = Math.round(s * 0.0306 * (kg / 70));
  const activeMin = Math.round(s / 100);
  return { steps: s, distKm, kcal, activeMin };
}

export function formatActiveTime(min) {
  const m = Math.max(0, Math.round(+min || 0));
  if (m >= 60) {
    const h = Math.floor(m / 60);
    const rem = m % 60;
    return rem > 0 ? `${h}h ${rem}min` : `${h}h`;
  }
  return `${m} min`;
}

const fmtInt = (n) => Math.round(+n || 0).toLocaleString('pt-BR');
const fmtDec = (n) => (+n || 0).toFixed(1).replace('.', ',');

// loadImg importado com cache de shareExport.js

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

function drawSegmentedArc(ctx, cx, cy, radius, ratio, accent, tickCount = 44) {
  const startDeg = 138;
  const sweepDeg = 264;
  const filled = Math.round(Math.max(0, Math.min(1, ratio)) * tickCount);

  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 0; i < tickCount; i++) {
    const deg = startDeg + (i / (tickCount - 1)) * sweepDeg;
    const rad = (deg * Math.PI) / 180;
    const r1 = radius - 34;
    const r2 = radius;
    const x1 = cx + Math.cos(rad) * r1;
    const y1 = cy + Math.sin(rad) * r1;
    const x2 = cx + Math.cos(rad) * r2;
    const y2 = cy + Math.sin(rad) * r2;

    const isOn = i < filled;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.lineWidth = isOn ? 11 : 10;
    ctx.strokeStyle = isOn ? accent : 'rgba(255, 255, 255, 0.16)';
    if (isOn) {
      ctx.shadowColor = accent;
      ctx.shadowBlur = 14;
    } else {
      ctx.shadowBlur = 0;
    }
    ctx.stroke();
  }
  ctx.restore();
}

export async function renderStepsShareCanvas({
  steps = 0,
  stepGoal = 8000,
  weightKg = 70,
  model = 'arc',
  colorId = 'purple',
  fontId = 'modern',
  bgType = 'transparent', // 'photo' | 'gymcats' | 'transparent'
  photoUrl = null,
  fields = { goal: true, distance: true, kcal: true, time: true, brand: true },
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

  const { distKm, kcal, activeMin } = calcStepsMetrics(steps, weightKg);
  const ratio = Math.min(1, steps / Math.max(1, stepGoal));
  const remaining = Math.max(0, stepGoal - steps);

  const [logoImg, userPhoto] = await Promise.all([
    loadImg('./assets/logo-gymcat.png'),
    bgType === 'photo' && photoUrl ? loadImg(photoUrl) : Promise.resolve(null),
  ]);

  // 1) FUNDO
  if (bgType === 'photo' && userPhoto) {
    drawCoverImage(ctx, userPhoto, W, H);
    const vig = ctx.createLinearGradient(0, 0, 0, H);
    vig.addColorStop(0, 'rgba(10, 8, 16, 0.28)');
    vig.addColorStop(0.5, 'rgba(10, 8, 16, 0.16)');
    vig.addColorStop(1, 'rgba(10, 8, 16, 0.5)');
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

  const drawBrand = (bx, by, align = 'center', h = 50) => {
    if (!fields.brand) return;
    ctx.save();
    if (logoImg) {
      const w = (logoImg.width / logoImg.height) * h;
      const x = align === 'center' ? bx - w / 2 : align === 'right' ? bx - w : bx;
      ctx.drawImage(logoImg, x, by, w, h);
    } else {
      ctx.font = `700 32px ${fontObj.family}`;
      ctx.fillStyle = textCol;
      ctx.textAlign = align;
      ctx.fillText('GymCats', bx, by + 34);
    }
    ctx.restore();
  };

  const subMetrics = [];
  if (fields.distance) subMetrics.push({ val: `${fmtDec(distKm)} km`, lbl: 'distância' });
  if (fields.kcal) subMetrics.push({ val: `${fmtInt(kcal)}`, lbl: 'kcal' });
  if (fields.time) subMetrics.push({ val: formatActiveTime(activeMin), lbl: 'tempo ativo' });

  ctx.save();
  ctx.translate(W / 2 + dx, H / 2 + dy);
  ctx.scale(sc, sc);
  ctx.translate(-W / 2, -H / 2);

  if (model === 'arc') {
    const cx = W / 2;
    const cy = 770;
    drawSegmentedArc(ctx, cx, cy, 310, ratio, accent, 44);

    ctx.textAlign = 'center';
    ctx.font = `${fontObj.weight} 132px ${fontObj.family}`;
    ctx.fillStyle = textCol;
    ctx.fillText(fmtInt(steps), cx, cy + 28);

    if (fields.goal) {
      ctx.font = `500 34px ${fontObj.family}`;
      ctx.fillStyle = 'rgba(255,255,255,0.72)';
      ctx.fillText(`de ${fmtInt(stepGoal)} passos`, cx, cy + 92);

      const pillText = remaining > 0 ? `Faltam ${fmtInt(remaining)}` : 'Meta batida!';
      ctx.font = `700 30px ${fontObj.family}`;
      const pw = ctx.measureText(pillText).width + 64;
      roundRect(ctx, cx - pw / 2, cy + 126, pw, 62, 31);
      ctx.fillStyle = remaining > 0 ? 'rgba(255,255,255,0.12)' : accent;
      ctx.fill();
      ctx.fillStyle = remaining > 0 ? textCol : colorObj.pillInk;
      ctx.fillText(pillText, cx, cy + 168);
    }

    if (subMetrics.length > 0) {
      const gap = 24;
      const totalW = W - 160;
      const boxW = (totalW - gap * (subMetrics.length - 1)) / subMetrics.length;
      const boxY = 1110;
      subMetrics.forEach((m, i) => {
        const bx = 80 + i * (boxW + gap);
        roundRect(ctx, bx, boxY, boxW, 178, 32);
        ctx.fillStyle = 'rgba(18, 16, 26, 0.72)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.09)';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.textAlign = 'left';
        ctx.font = `${fontObj.weight} 44px ${fontObj.family}`;
        ctx.fillStyle = textCol;
        ctx.fillText(m.val, bx + 30, boxY + 90);
        ctx.font = `500 26px ${fontObj.family}`;
        ctx.fillStyle = 'rgba(255,255,255,0.68)';
        ctx.fillText(m.lbl, bx + 30, boxY + 136);
      });
    }

    drawBrand(cx, 1340, 'center');
  } else if (model === 'focus') {
    // Design "Em foco" simples e minimalista
    const cx = W / 2;
    ctx.textAlign = 'center';

    ctx.font = `600 34px ${fontObj.family}`;
    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    ctx.fillText('Passos de hoje', cx, 670);

    ctx.font = `${fontObj.weight} 182px ${fontObj.family}`;
    ctx.fillStyle = accent;
    ctx.fillText(fmtInt(steps), cx, 855);

    if (fields.goal) {
      // Linha de progresso minimalista
      const barW = 520;
      const barY = 910;
      roundRect(ctx, cx - barW / 2, barY, barW, 12, 6);
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.fill();
      if (ratio > 0) {
        roundRect(ctx, cx - barW / 2, barY, Math.max(12, barW * ratio), 12, 6);
        ctx.fillStyle = accent;
        ctx.fill();
      }
      ctx.font = `500 28px ${fontObj.family}`;
      ctx.fillStyle = 'rgba(255,255,255,0.66)';
      ctx.fillText(`meta ${fmtInt(stepGoal)} passos`, cx, barY + 54);
    }

    if (subMetrics.length > 0) {
      const spacing = 260;
      const startX = cx - ((subMetrics.length - 1) * spacing) / 2;
      const my = fields.goal ? 1082 : 996;
      subMetrics.forEach((m, i) => {
        const x = startX + i * spacing;
        ctx.font = `700 46px ${fontObj.family}`;
        ctx.fillStyle = textCol;
        ctx.fillText(m.val, x, my);
        ctx.font = `500 26px ${fontObj.family}`;
        ctx.fillStyle = 'rgba(255,255,255,0.68)';
        ctx.fillText(m.lbl, x, my + 40);
      });
    }

    drawBrand(cx, fields.goal ? 1196 : 1110, 'center');
  } else if (model === 'card') {
    const cardX = 88;
    const cardW = W - cardX * 2;
    const cardH = 680;
    const cardY = (H - cardH) / 2;

    roundRect(ctx, cardX, cardY, cardW, cardH, 48);
    ctx.fillStyle = 'rgba(14, 12, 20, 0.78)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.1)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.font = `700 32px ${fontObj.family}`;
    ctx.fillStyle = accent;
    ctx.fillText('PASSOS · HOJE', cardX + 60, cardY + 86);

    ctx.font = `${fontObj.weight} 126px ${fontObj.family}`;
    ctx.fillStyle = textCol;
    ctx.fillText(fmtInt(steps), cardX + 60, cardY + 230);

    if (fields.goal) {
      ctx.font = `500 32px ${fontObj.family}`;
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.fillText(`de ${fmtInt(stepGoal)} passos`, cardX + 60, cardY + 284);

      const barW = cardW - 120;
      roundRect(ctx, cardX + 60, cardY + 318, barW, 20, 10);
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.fill();
      if (ratio > 0) {
        roundRect(ctx, cardX + 60, cardY + 318, Math.max(20, barW * ratio), 20, 10);
        ctx.fillStyle = accent;
        ctx.fill();
      }
    }

    if (subMetrics.length > 0) {
      const colW = (cardW - 120) / subMetrics.length;
      subMetrics.forEach((m, i) => {
        const mx = cardX + 60 + i * colW;
        ctx.font = `${fontObj.weight} 44px ${fontObj.family}`;
        ctx.fillStyle = textCol;
        ctx.fillText(m.val, mx, cardY + 462);
        ctx.font = `500 26px ${fontObj.family}`;
        ctx.fillStyle = 'rgba(255,255,255,0.68)';
        ctx.fillText(m.lbl, mx, cardY + 502);
      });
    }

    drawBrand(cardX + 60, cardY + 570, 'left');
  } else if (model === 'rhythm') {
    // Design "Ritmo": cartão colorido (cor de fundo personalizável), inclinado para a esquerda,
    // sem barra de conclusão, métricas simples e minimalistas, apenas com a logo no cantinho
    const cardW = 860;
    const cardH = 440;
    const cx = W / 2;
    const cy = H / 2;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((-4.5 * Math.PI) / 180);

    const x = -cardW / 2;
    const y = -cardH / 2;

    ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
    ctx.shadowBlur = 48;
    ctx.shadowOffsetY = 20;
    roundRect(ctx, x, y, cardW, cardH, 44);
    ctx.fillStyle = accent;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    const ink = colorObj.pillInk || '#161124';
    ctx.textAlign = 'left';

    ctx.font = `700 30px ${fontObj.family}`;
    ctx.fillStyle = ink;
    ctx.globalAlpha = 0.72;
    ctx.fillText(fields.goal ? `Passos · Meta ${fmtInt(stepGoal)}` : 'Passos de hoje', x + 56, y + 84);
    ctx.globalAlpha = 1;

    ctx.font = `${fontObj.weight} 134px ${fontObj.family}`;
    ctx.fillStyle = ink;
    ctx.fillText(fmtInt(steps), x + 56, y + 236);

    if (subMetrics.length > 0) {
      const line = subMetrics
        .map((m) => (m.lbl === 'kcal' ? `${m.val} kcal` : m.val))
        .join('   ·   ');
      ctx.font = `700 32px ${fontObj.family}`;
      ctx.fillStyle = ink;
      ctx.globalAlpha = 0.85;
      ctx.fillText(line, x + 56, y + 324);
      ctx.globalAlpha = 1;
    }

    // Logo no cantinho inferior direito
    if (fields.brand) {
      ctx.save();
      ctx.globalAlpha = 0.95;
      drawBrand(x + cardW - 44, y + cardH - 98, 'right', 56);
      ctx.restore();
    }

    ctx.restore();
  } else if (model === 'column') {
    const colX = 110;
    let y = 580;
    ctx.textAlign = 'left';

    const items = [
      { val: fmtInt(steps), lbl: fields.goal ? `de ${fmtInt(stepGoal)} passos` : 'passos hoje' },
      ...subMetrics,
    ];
    const barH = Math.max(360, items.length * 145);
    roundRect(ctx, colX - 30, y - 56, 10, barH, 5);
    ctx.fillStyle = accent;
    ctx.fill();

    ctx.font = `700 38px ${fontObj.family}`;
    ctx.fillStyle = accent;
    ctx.fillText('Passos · Hoje', colX, y);
    y += 96;

    for (const m of items) {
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

export async function renderStepsShareBlob(opts) {
  const canvas = await renderStepsShareCanvas(opts);
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/png'));
}

export async function renderStepsShareBase64(opts) {
  const canvas = await renderStepsShareCanvas(opts);
  return canvas.toDataURL('image/png').split(',')[1];
}
