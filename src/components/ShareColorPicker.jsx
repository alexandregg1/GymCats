import { useRef, useState } from 'react';
import { SHARE_COLORS, resolveShareColor } from '../lib/cardioShareCard.js';
import { ICheck } from './Icons.jsx';

function hslToHex(h, s, l) {
  const sn = s / 100;
  const ln = l / 100;
  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = ln - c / 2;
  let r = 0, g = 0, b = 0;
  if (h < 60) { r = c; g = x; }
  else if (h < 120) { r = x; g = c; }
  else if (h < 180) { g = c; b = x; }
  else if (h < 240) { g = x; b = c; }
  else if (h < 300) { r = x; b = c; }
  else { r = c; b = x; }
  const toHex = (v) => Math.round((v + m) * 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/**
 * Seletor de cores para a Central de Compartilhamento:
 * - Cores pré-definidas: Roxo, Laranja e Azul
 * - Roda cromática interativa (arraste o dedo/mouse para escolher qualquer cor)
 */
export default function ShareColorPicker({ colorId, onChange }) {
  const wheelRef = useRef(null);
  const draggingRef = useRef(false);
  const [wheelOpen, setWheelOpen] = useState(false);
  const [thumb, setThumb] = useState({ x: 50, y: 18 });

  const resolved = resolveShareColor(colorId);
  const isCustom = !SHARE_COLORS.some((c) => c.id === colorId);

  const pickFromPoint = (clientX, clientY) => {
    const el = wheelRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const radius = rect.width / 2;

    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    const clampedDist = Math.min(dist, radius);
    if (dist > radius && dist > 0) {
      dx = (dx / dist) * radius;
      dy = (dy / dist) * radius;
    }

    // Ângulo: 0° no topo (vermelho) rodando no sentido horário, igual conic-gradient
    let angle = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
    if (angle < 0) angle += 360;

    const sat = Math.round((clampedDist / radius) * 100);
    // Centro = branco (#ffffff), borda = cor saturada vibrante (lightness 56%)
    const light = Math.round(100 - (clampedDist / radius) * 44);
    const hex = hslToHex(angle, Math.min(100, sat), Math.max(46, light));

    setThumb({
      x: 50 + (dx / radius) * 50,
      y: 50 + (dy / radius) * 50,
    });
    onChange(hex);
  };

  const onPointerDown = (e) => {
    draggingRef.current = true;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    pickFromPoint(e.clientX, e.clientY);
  };

  const onPointerMove = (e) => {
    if (!draggingRef.current) return;
    pickFromPoint(e.clientX, e.clientY);
  };

  const onPointerUp = () => {
    draggingRef.current = false;
  };

  return (
    <div className="cshare-color-wrap">
      <div className="cshare-colors-row">
        {SHARE_COLORS.map((c) => (
          <button
            key={c.id}
            type="button"
            className={`cshare-color-item ${colorId === c.id ? 'active' : ''}`}
            onClick={() => {
              onChange(c.id);
              setWheelOpen(false);
            }}
          >
            <span className="cshare-swatch" style={{ background: c.accent }}>
              {colorId === c.id && <ICheck width="14" height="14" color={c.pillInk} />}
            </span>
            <span>{c.label}</span>
          </button>
        ))}

        {/* Botão da Roda Cromática */}
        <button
          type="button"
          className={`cshare-color-item ${isCustom || wheelOpen ? 'active' : ''}`}
          onClick={() => setWheelOpen((v) => !v)}
          aria-label="Roda cromática"
          title="Roda cromática"
        >
          <span
            className="cshare-swatch cshare-wheel-dot"
            style={isCustom ? { boxShadow: `0 0 0 2px #14121d, 0 0 0 4px ${resolved.accent}` } : undefined}
          >
            {isCustom && <ICheck width="14" height="14" color="#ffffff" />}
          </span>
        </button>
      </div>

      {wheelOpen && (
        <div className="cshare-wheel-panel">
          <div
            ref={wheelRef}
            className="cshare-wheel-disk"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            role="slider"
            aria-label="Roda cromática"
            tabIndex={0}
          >
            <span
              className="cshare-wheel-thumb"
              style={{
                left: `${thumb.x}%`,
                top: `${thumb.y}%`,
                background: resolved.accent,
              }}
            />
          </div>
          <div className="cshare-wheel-info">
            <span className="cshare-wheel-preview" style={{ background: resolved.accent }} />
            <div className="cshare-wheel-meta">
              <b>Cor personalizada</b>
              <span>{resolved.accent.toUpperCase()}</span>
            </div>
            <label className="cshare-wheel-native">
              <span>Hex</span>
              <input
                type="color"
                value={resolved.accent}
                onChange={(e) => onChange(e.target.value)}
                aria-label="Escolher cor exata"
              />
            </label>
          </div>
        </div>
      )}
    </div>
  );
}
