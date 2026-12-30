import { useRef, useState } from 'react';

export const MIN_SHARE_SCALE = 0.55;
export const MAX_SHARE_SCALE = 1.65;

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const round2 = (v) => Math.round(v * 100) / 100;

/**
 * Hook compartilhado para arrastar (posicionar) e redimensionar (pinça 2 dedos, scroll ou botões +/-)
 * o sticker nos editores de compartilhamento (Treino, Cardio e Passos).
 * Também informa `dragging` para recolher a barra de configurações enquanto o usuário posiciona.
 */
export function useShareTransform() {
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [scale, setScale] = useState(1);
  const [dragging, setDragging] = useState(false);

  const pointersRef = useRef(new Map());
  const dragBaseRef = useRef(null);
  const pinchBaseRef = useRef(null);
  const offsetRef = useRef(offset);
  offsetRef.current = offset;
  const scaleRef = useRef(scale);
  scaleRef.current = scale;

  const getPinchMetrics = (map) => {
    const pts = Array.from(map.values());
    const dx = pts[1].x - pts[0].x;
    const dy = pts[1].y - pts[0].y;
    return {
      dist: Math.max(10, Math.hypot(dx, dy)),
      cx: (pts[0].x + pts[1].x) / 2,
      cy: (pts[0].y + pts[1].y) / 2,
    };
  };

  const onPointerDown = (e) => {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    setDragging(true);

    if (pointersRef.current.size === 1) {
      pinchBaseRef.current = null;
      dragBaseRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        baseX: offsetRef.current.x,
        baseY: offsetRef.current.y,
      };
    } else if (pointersRef.current.size >= 2) {
      dragBaseRef.current = null;
      const m = getPinchMetrics(pointersRef.current);
      pinchBaseRef.current = {
        startDist: m.dist,
        startCx: m.cx,
        startCy: m.cy,
        baseScale: scaleRef.current,
        baseX: offsetRef.current.x,
        baseY: offsetRef.current.y,
      };
    }
  };

  const onPointerMove = (e) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size >= 2 && pinchBaseRef.current) {
      const m = getPinchMetrics(pointersRef.current);
      const ratio = m.dist / pinchBaseRef.current.startDist;
      const nextScale = round2(clamp(pinchBaseRef.current.baseScale * ratio, MIN_SHARE_SCALE, MAX_SHARE_SCALE));
      setScale(nextScale);
      setOffset({
        x: clamp(pinchBaseRef.current.baseX + (m.cx - pinchBaseRef.current.startCx), -140, 140),
        y: clamp(pinchBaseRef.current.baseY + (m.cy - pinchBaseRef.current.startCy), -220, 220),
      });
    } else if (pointersRef.current.size === 1 && dragBaseRef.current) {
      const dx = e.clientX - dragBaseRef.current.startX;
      const dy = e.clientY - dragBaseRef.current.startY;
      setOffset({
        x: clamp(dragBaseRef.current.baseX + dx, -140, 140),
        y: clamp(dragBaseRef.current.baseY + dy, -220, 220),
      });
    }
  };

  const onPointerUp = (e) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size === 1) {
      const [rem] = Array.from(pointersRef.current.values());
      pinchBaseRef.current = null;
      dragBaseRef.current = {
        startX: rem.x,
        startY: rem.y,
        baseX: offsetRef.current.x,
        baseY: offsetRef.current.y,
      };
    } else if (pointersRef.current.size === 0) {
      dragBaseRef.current = null;
      pinchBaseRef.current = null;
      setDragging(false);
    }
  };

  const onWheel = (e) => {
    if (!e.deltaY) return;
    const step = e.deltaY < 0 ? 0.08 : -0.08;
    setScale((s) => round2(clamp(s + step, MIN_SHARE_SCALE, MAX_SHARE_SCALE)));
  };

  const zoomIn = () => setScale((s) => round2(clamp(s + 0.1, MIN_SHARE_SCALE, MAX_SHARE_SCALE)));
  const zoomOut = () => setScale((s) => round2(clamp(s - 0.1, MIN_SHARE_SCALE, MAX_SHARE_SCALE)));
  const resetZoom = () => setScale(1);

  return {
    offset,
    scale,
    dragging,
    zoomIn,
    zoomOut,
    resetZoom,
    transformCss: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})`,
    bind: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel: onPointerUp,
      onWheel,
    },
  };
}
