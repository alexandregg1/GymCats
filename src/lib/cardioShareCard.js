// Renderizador PNG (1080×1920 Stories) para compartilhamento de cardio
// Suporta 5 modelos (rota, destaque, dividido, polaroid, linha) e 3 fundos:
// 'photo' (foto da galeria), 'gymcats' (logo-gymcat.png), 'transparent' (PNG sem fundo)
import { formatClock, formatPace, latLngToWorldPx } from './geo.js';
import { loadImgCached as loadImg } from './shareExport.js';

export const SHARE_MODELS = [
  { id: 'route', label: 'Rota' },
  { id: 'highlight', label: 'Destaque' },
  { id: 'split', label: 'Dividido' },
  { id: 'polaroid', label: 'Polaroid' },
  { id: 'line', label: 'Linha' },
];

export const SHARE_COLORS = [
  { id: 'purple', label: 'Roxo', accent: '#a98eff', text: '#ffffff', pillInk: '#161124' },
  { id: 'orange', label: 'Laranja', accent: '#fb923c', text: '#ffffff', pillInk: '#241206' },
  { id: 'sky', label: 'Azul', accent: '#60a5fa', text: '#ffffff', pillInk: '#0a1829' },
];

export function resolveShareColor(colorId) {
  const preset = SHARE_COLORS.find((c) => c.id === colorId);
  if (preset) return preset;
  if (typeof colorId === 'string' && /^#[0-9a-f]{6}$/i.test(colorId)) {
    const r = parseInt(colorId.slice(1, 3), 16);
    const g = parseInt(colorId.slice(3, 5), 16);
    const b = parseInt(colorId.slice(5, 7), 16);
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return {
      id: colorId,
      label: 'Personalizada',
      accent: colorId,
      text: '#ffffff',
      pillInk: lum > 0.56 ? '#161124' : '#ffffff',
    };
  }
  return SHARE_COLORS[0];
}

export const SHARE_FONTS = [
  { id: 'modern', label: 'Moderna', family: "'Space Grotesk', system-ui, sans-serif", weight: '700' },
  { id: 'classic', label: 'Clássica', family: "'Plus Jakarta Sans', system-ui, sans-serif", weight: '800' },
  { id: 'bold', label: 'Impacto', family: "'Arial Black', 'Space Grotesk', sans-serif", weight: '900' },
  { id: 'mono', label: 'Mono', family: "ui-monospace, 'Cascadia Mono', monospace", weight: '700' },
];

export const SHARE_BACKGROUNDS = [
  { id: 'photo', label: 'Foto' },
  { id: 'gymcats', label: 'GymCats' },
  { id: 'transparent', label: 'Sem Fundo' },
];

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

/**
 * Normaliza os pontos reais do trajeto GPS para [0..1] usando exatamente
 * a mesma projeção Web Mercator (latLngToWorldPx) usada no mapa GPS,
 * garantindo 100% de fidelidade geométrica com o percurso exibido no mapa.
 */
export function normalizeRoutePoints(route) {
  if (!route || route.length < 2) return null;

  const projected = route.map((p) => latLngToWorldPx(p.lat, p.lng, 16));
  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  for (const pt of projected) {
    if (pt.x < minX) minX = pt.x;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.y > maxY) maxY = pt.y;
  }

  const spanX = maxX - minX;
  const spanY = maxY - minY;
  const scale = Math.max(spanX, spanY, 1e-6);
  const padX = (1 - spanX / scale) / 2;
  const padY = (1 - spanY / scale) / 2;

  return projected.map((pt) => ({
    x: padX + (pt.x - minX) / scale,
    y: padY + (pt.y - minY) / scale,
  }));
}

function drawRoutePath(ctx, normPts, x, y, w, h, color, strokeW = 14) {
  if (!normPts || normPts.length < 2) return;
  const pts = normPts.map((p) => ({ x: x + p.x * w, y: y + p.y * h }));

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Glow externo
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.strokeStyle = color;
  ctx.globalAlpha = 0.28;
  ctx.lineWidth = strokeW * 2.1;
  ctx.stroke();

  // Linha principal
  ctx.globalAlpha = 1;
  ctx.strokeStyle = color;
  ctx.lineWidth = strokeW;
  ctx.stroke();

  // Ponto inicial (anel oco)
  const first = pts[0];
  ctx.beginPath();
  ctx.arc(first.x, first.y, strokeW * 0.95, 0, Math.PI * 2);
  ctx.fillStyle = '#14111a';
  ctx.fill();
  ctx.lineWidth = strokeW * 0.45;
  ctx.strokeStyle = color;
  ctx.stroke();

  // Ponto final (preenchido)
  const last = pts[pts.length - 1];
  ctx.beginPath();
  ctx.arc(last.x, last.y, strokeW * 0.95, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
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

/**
 * Renderiza o card de compartilhamento de cardio em um Canvas 1080×1920.
 * Quando bgType === 'transparent', o fundo fica 100% transparente (PNG alpha).
 */
export async function renderCardioShareCanvas({
  log,
  model = 'route',
  colorId = 'purple',
  fontId = 'modern',
  bgType = 'transparent', // 'photo' | 'gymcats' | 'transparent'
  photoUrl = null,
  fields = { time: true, kcal: true, distance: true, pace: false, route: true, brand: true },
  offset = { x: 0, y: 0 }, // deslocamento em pixels de preview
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

  const [logoImg, userPhoto] = await Promise.all([
    loadImg('./assets/logo-gymcat.png'),
    bgType === 'photo' && photoUrl ? loadImg(photoUrl) : Promise.resolve(null),
  ]);

  // 1) FUNDO
  if (bgType === 'photo' && userPhoto) {
    drawCoverImage(ctx, userPhoto, W, H);
    // Vinheta sutil para legibilidade
    const vig = ctx.createLinearGradient(0, 0, 0, H);
    vig.addColorStop(0, 'rgba(10, 8, 16, 0.25)');
    vig.addColorStop(0.5, 'rgba(10, 8, 16, 0.12)');
    vig.addColorStop(1, 'rgba(10, 8, 16, 0.45)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, W, H);
  } else if (bgType === 'gymcats') {
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, '#3e1b99');
    grad.addColorStop(0.5, '#190d36');
    grad.addColorStop(1, '#0c0914');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Logo GymCats estilizada no fundo
    if (logoImg) {
      ctx.save();
      ctx.globalAlpha = 0.16;
      const lw = 760;
      const lh = (logoImg.height / logoImg.width) * lw;
      ctx.drawImage(logoImg, (W - lw) / 2, (H - lh) / 2, lw, lh);
      ctx.restore();
    }
  } else {
    // 'transparent' -> canvas completamente transparente (PNG sem fundo!)
    ctx.clearRect(0, 0, W, H);
  }

  // Dados formatados
  const durationStr = formatClock(log?.duration || 0);
  const kcalStr = String(Math.round(log?.kcal || 0));
  const distStr = `${(log?.distanceKm || 0).toFixed(2).replace('.', ',')} km`;
  const paceStr = log?.pace || formatPace(log?.duration, log?.distanceKm);
  const activityLabel = (log?.name || 'Corrida').replace(/\s*\(.*?\)\s*/g, '').trim() || 'Cardio';
  const normPts = normalizeRoutePoints(log?.route);

  const metrics = [];
  if (fields.time) metrics.push({ val: durationStr, lbl: 'tempo' });
  if (fields.kcal) metrics.push({ val: kcalStr, lbl: 'kcal' });
  if (fields.distance && (log?.distanceKm || 0) > 0) metrics.push({ val: distStr, lbl: 'distância' });
  if (fields.pace && paceStr !== '--:--') metrics.push({ val: paceStr, lbl: 'ritmo /km' });

  // Aplica deslocamento proporcional exato ao palco da edição + escala (tamanho)
  const dx = stageSize?.w ? ((offset?.x || 0) / stageSize.w) * W : (offset?.x || 0) * 2.8;
  const dy = stageSize?.h ? ((offset?.y || 0) / stageSize.h) * H : (offset?.y || 0) * 2.8;
  const sc = Math.max(0.55, Math.min(1.65, +scale || 1));

  ctx.save();
  ctx.translate(W / 2 + dx, H / 2 + dy);
  ctx.scale(sc, sc);
  ctx.translate(-W / 2, -H / 2);

  const drawPill = (px, py, label) => {
    ctx.save();
    ctx.font = `700 34px ${fontObj.family}`;
    const tw = ctx.measureText(label).width;
    const pw = tw + 82;
    const ph = 66;
    roundRect(ctx, px, py, pw, ph, 33);
    ctx.fillStyle = accent;
    ctx.fill();
    ctx.fillStyle = colorObj.pillInk;
    ctx.textBaseline = 'middle';
    ctx.fillText(`●  ${label}`, px + 30, py + ph / 2 + 1);
    ctx.restore();
  };

  const drawBrand = (bx, by, align = 'left') => {
    if (!fields.brand) return;
    ctx.save();
    if (logoImg) {
      const h = 54;
      const w = (logoImg.width / logoImg.height) * h;
      const drawX = align === 'center' ? bx - w / 2 : bx;
      ctx.drawImage(logoImg, drawX, by, w, h);
    } else {
      ctx.font = `700 34px ${fontObj.family}`;
      ctx.fillStyle = textCol;
      ctx.textAlign = align;
      ctx.fillText('GymCats', bx, by + 36);
    }
    ctx.restore();
  };

  // 2) MODELOS DE LAYOUT (todos centralizados em H/2 = 960 para coincidir 1:1 com a edição)
  const hasRoute = Boolean(fields.route && normPts && normPts.length >= 2);
  if (model === 'route') {
    const padX = 110;
    const totalH = (hasRoute ? 660 : 90) + 140 + (metrics.length > 0 ? 150 : 0) + (fields.brand ? 120 : 0);
    const topY = Math.round((H - totalH) / 2);
    drawPill(padX, topY, activityLabel);

    if (hasRoute) {
      drawRoutePath(ctx, normPts, padX + 40, topY + 110, W - padX * 2 - 80, 520, accent, 16);
    }

    const baseY = topY + (hasRoute ? 760 : 210);
    // Número principal
    ctx.font = `${fontObj.weight} 138px ${fontObj.family}`;
    ctx.fillStyle = textCol;
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(fields.time ? durationStr : `${kcalStr} kcal`, padX, baseY);

    // Métricas secundárias em linha
    let mx = padX;
    for (const m of metrics.slice(0, 3)) {
      ctx.font = `700 46px ${fontObj.family}`;
      ctx.fillStyle = textCol;
      ctx.fillText(m.val, mx, baseY + 100);
      ctx.font = `500 30px ${fontObj.family}`;
      ctx.fillStyle = 'rgba(255,255,255,0.72)';
      ctx.fillText(m.lbl, mx, baseY + 142);
      mx += 260;
    }

    drawBrand(padX, baseY + (metrics.length > 0 ? 205 : 80), 'left');
  } else if (model === 'highlight') {
    const cx = W / 2;
    const totalH = 340 + (hasRoute ? 340 : 0) + (metrics.length > 0 ? 130 : 0) + (fields.brand ? 110 : 0);
    const topY = Math.round((H - totalH) / 2);
    drawPill(cx - 140, topY, activityLabel);

    ctx.textAlign = 'center';
    ctx.font = `${fontObj.weight} 170px ${fontObj.family}`;
    ctx.fillStyle = accent;
    ctx.fillText(fields.time ? durationStr : `${kcalStr}`, cx, topY + 250);

    ctx.font = `600 34px ${fontObj.family}`;
    ctx.fillStyle = 'rgba(255,255,255,0.78)';
    ctx.fillText('de atividade', cx, topY + 310);

    let cursorY = topY + 365;
    if (hasRoute) {
      drawRoutePath(ctx, normPts, cx - 220, cursorY, 440, 300, accent, 12);
      cursorY += 340;
    }

    const rowY = cursorY + 40;
    const count = Math.min(3, metrics.length);
    const spacing = 260;
    const startX = cx - ((count - 1) * spacing) / 2;
    metrics.slice(0, 3).forEach((m, i) => {
      const x = startX + i * spacing;
      ctx.font = `700 48px ${fontObj.family}`;
      ctx.fillStyle = textCol;
      ctx.fillText(m.val, x, rowY);
      ctx.font = `500 28px ${fontObj.family}`;
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.fillText(m.lbl, x, rowY + 42);
    });

    drawBrand(cx, rowY + (count > 0 ? 105 : 20), 'center');
  } else if (model === 'split') {
    const padX = 96;
    const cardW = (W - padX * 2 - 28) / 2;
    const hasRealRoute = hasRoute;
    const totalH = 100 + 290 + (hasRealRoute ? 590 : 0) + (fields.brand ? 110 : 0);
    const topY = Math.round((H - totalH) / 2);
    drawPill(padX, topY, activityLabel);

    const cardY = topY + 100;
    // Card esquerdo roxo
    roundRect(ctx, padX, cardY, cardW, 290, 42);
    ctx.fillStyle = accent;
    ctx.fill();
    ctx.fillStyle = colorObj.pillInk;
    ctx.font = `700 30px ${fontObj.family}`;
    ctx.fillText('Calorias', padX + 38, cardY + 66);
    ctx.font = `${fontObj.weight} 96px ${fontObj.family}`;
    ctx.fillText(kcalStr, padX + 38, cardY + 190);
    ctx.font = `600 28px ${fontObj.family}`;
    ctx.fillText('kcal', padX + 38, cardY + 240);

    // Card direito escuro
    const rx = padX + cardW + 28;
    roundRect(ctx, rx, cardY, cardW, 290, 42);
    ctx.fillStyle = 'rgba(22, 18, 32, 0.88)';
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.72)';
    ctx.font = `700 30px ${fontObj.family}`;
    ctx.fillText('Tempo', rx + 38, cardY + 66);
    ctx.fillStyle = textCol;
    ctx.font = `${fontObj.weight} 88px ${fontObj.family}`;
    ctx.fillText(durationStr, rx + 38, cardY + 190);
    if ((log?.distanceKm || 0) > 0 && fields.distance) {
      ctx.fillStyle = accent;
      ctx.font = `600 28px ${fontObj.family}`;
      ctx.fillText(distStr, rx + 38, cardY + 240);
    }

    // Card inferior maior em destaque com o traçado da rota (somente quando houver rota real)
    if (hasRealRoute) {
      const boxY = cardY + 318;
      const boxH = 560;
      const boxW = W - padX * 2;
      roundRect(ctx, padX, boxY, boxW, boxH, 44);
      ctx.fillStyle = 'rgba(20, 16, 30, 0.92)';
      ctx.fill();
      ctx.strokeStyle = accent;
      ctx.globalAlpha = 0.42;
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.globalAlpha = 1;

      ctx.fillStyle = 'rgba(255,255,255,0.68)';
      ctx.font = `700 28px ${fontObj.family}`;
      ctx.textAlign = 'left';
      ctx.fillText('ROTA', padX + 42, boxY + 62);
      if ((log?.distanceKm || 0) > 0 && fields.distance) {
        ctx.fillStyle = accent;
        ctx.font = `800 32px ${fontObj.family}`;
        ctx.textAlign = 'right';
        ctx.fillText(distStr, padX + boxW - 42, boxY + 62);
        ctx.textAlign = 'left';
      }

      drawRoutePath(ctx, normPts, padX + 86, boxY + 104, boxW - 172, boxH - 156, accent, 16);
    }

    drawBrand(padX, hasRealRoute ? cardY + 930 : cardY + 340, 'left');
  } else if (model === 'polaroid') {
    const pw = 840;
    const ph = 1040;
    const px = (W - pw) / 2;
    const py = Math.round((H - ph) / 2);

    ctx.save();
    ctx.translate(W / 2, py + ph / 2);
    ctx.rotate(-0.03);
    ctx.translate(-W / 2, -(py + ph / 2));

    // Moldura branca polaroid
    roundRect(ctx, px, py, pw, ph, 28);
    ctx.fillStyle = '#f5f2eb';
    ctx.fill();

    // Área escura da "foto" (traçado da rota real quando existir)
    const frameX = px + 36;
    const frameY = py + 36;
    const frameW = pw - 72;
    const frameH = 748;
    roundRect(ctx, frameX, frameY, frameW, frameH, 18);
    ctx.fillStyle = '#14111c';
    ctx.fill();

    // Grade sutil dentro da polaroid
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 2;
    for (let gx = frameX + 60; gx < frameX + frameW; gx += 74) {
      ctx.beginPath(); ctx.moveTo(gx, frameY); ctx.lineTo(gx, frameY + frameH); ctx.stroke();
    }
    for (let gy = frameY + 60; gy < frameY + frameH; gy += 74) {
      ctx.beginPath(); ctx.moveTo(frameX, gy); ctx.lineTo(frameX + frameW, gy); ctx.stroke();
    }
    ctx.restore();

    if (fields.route && normPts && normPts.length >= 2) {
      drawRoutePath(ctx, normPts, frameX + 76, frameY + 76, frameW - 152, frameH - 152, accent, 16);
    }

    // Informações no canto esquerdo da parte branca da Polaroid
    ctx.textAlign = 'left';
    ctx.fillStyle = '#181420';
    ctx.font = `700 44px ${fontObj.family}`;
    ctx.fillText(activityLabel, px + 44, py + 862);
    ctx.fillStyle = '#5c556e';
    ctx.font = `600 30px ${fontObj.family}`;
    const summaryLine = [
      fields.time ? durationStr : null,
      fields.distance && (log?.distanceKm || 0) > 0 ? distStr : null,
      fields.kcal ? `${kcalStr} kcal` : null,
    ].filter(Boolean).join(' · ');
    ctx.fillText(summaryLine, px + 44, py + 914);

    // Logo GymCats no canto direito da parte branca
    if (fields.brand && logoImg) {
      const lh = 68;
      const lw = (logoImg.width / logoImg.height) * lh;
      ctx.drawImage(logoImg, px + pw - 44 - lw, py + 844, lw, lh);
    }
    ctx.restore();
  } else if (model === 'line') {
    const parts = [
      activityLabel,
      fields.time ? durationStr : null,
      fields.distance && (log?.distanceKm || 0) > 0 ? distStr : null,
      fields.kcal ? `${kcalStr} kcal` : null,
    ].filter(Boolean);
    const text = parts.join('   ·   ');
    ctx.font = `700 36px ${fontObj.family}`;
    const tw = ctx.measureText(text).width;
    const bw = Math.min(W - 80, tw + 96);
    const bh = 96;
    const bx = (W - bw) / 2;
    const by = 820;

    roundRect(ctx, bx, by, bw, bh, 48);
    ctx.fillStyle = accent;
    ctx.fill();

    ctx.fillStyle = colorObj.pillInk;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, W / 2, by + bh / 2 + 2);

    drawBrand(W / 2, by + bh + 32, 'center');
  }

  ctx.restore();
  return canvas;
}

export async function renderCardioShareBlob(opts) {
  const canvas = await renderCardioShareCanvas(opts);
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/png'));
}

export async function renderCardioShareBase64(opts) {
  const canvas = await renderCardioShareCanvas(opts);
  const dataUrl = canvas.toDataURL('image/png');
  return dataUrl.split(',')[1];
}
