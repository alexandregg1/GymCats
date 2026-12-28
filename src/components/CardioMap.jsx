import { useEffect, useMemo, useRef, useState } from 'react';
import { latLngToWorldPx, fitBounds } from '../lib/geo.js';

const DEFAULT_CENTER = { lat: -23.5874, lng: -46.6576 }; // Fallback visual caso sem GPS ainda

function isDarkTheme() {
  const attr = document.documentElement.dataset.theme;
  if (attr === 'dark') return true;
  if (attr === 'light') return false;
  return window.matchMedia?.('(prefers-color-scheme: dark)')?.matches ?? true;
}

/**
 * Mapa leve baseado em tiles CartoDB (Dark Matter / Positron) + overlay SVG do trajeto GPS.
 * Funciona na web e no Android WebView sem dependências externas.
 */
export default function CardioMap({
  position = null,
  route = [],
  zoom: controlledZoom = 16,
  height = 175,
  interactive = false,
  fitRoute = false,
  statusText = null,
  statusTone = 'neutral', // 'neutral' | 'ok' | 'warn' | 'err'
  onRecenter = null,
  className = '',
}) {
  const wrapRef = useRef(null);
  const [size, setSize] = useState({ w: 360, h: height });
  const [zoom, setZoom] = useState(controlledZoom);
  const [dark, setDark] = useState(isDarkTheme);
  const [tileErrors, setTileErrors] = useState(0);

  useEffect(() => {
    setZoom(controlledZoom);
  }, [controlledZoom]);

  // Observa tamanho do container e mudanças de tema
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setSize({ w: rect.width, h: rect.height });
      }
    };
    updateSize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateSize) : null;
    ro?.observe(el);
    window.addEventListener('resize', updateSize);

    const mo = new MutationObserver(() => setDark(isDarkTheme()));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', updateSize);
      mo.disconnect();
    };
  }, []);

  // Calcula centro e zoom efetivos
  const view = useMemo(() => {
    if (fitRoute && route.length >= 2) {
      const fitted = fitBounds(route, size.w, size.h, 34);
      if (fitted) return fitted;
    }
    const center = position || route[route.length - 1] || DEFAULT_CENTER;
    return { center, zoom };
  }, [fitRoute, route, position, size.w, size.h, zoom]);

  const centerWorld = useMemo(
    () => latLngToWorldPx(view.center.lat, view.center.lng, view.zoom),
    [view.center.lat, view.center.lng, view.zoom]
  );

  // Calcula tiles visíveis na viewport
  const tiles = useMemo(() => {
    const z = Math.round(view.zoom);
    const maxTile = Math.pow(2, z);
    const left = centerWorld.x - size.w / 2;
    const top = centerWorld.y - size.h / 2;
    const minTx = Math.floor(left / 256);
    const maxTx = Math.floor((left + size.w) / 256);
    const minTy = Math.floor(top / 256);
    const maxTy = Math.floor((top + size.h) / 256);

    const list = [];
    for (let tx = minTx; tx <= maxTx; tx++) {
      for (let ty = minTy; ty <= maxTy; ty++) {
        if (ty < 0 || ty >= maxTile) continue;
        const wrappedX = ((tx % maxTile) + maxTile) % maxTile;
        list.push({
          key: `${z}-${tx}-${ty}`,
          url: `https://tile.openstreetmap.org/${z}/${wrappedX}/${ty}.png`,
          left: tx * 256 - left,
          top: ty * 256 - top,
        });
      }
    }
    return list;
  }, [centerWorld.x, centerWorld.y, size.w, size.h, view.zoom, dark]);

  const toScreen = (pt) => {
    const wp = latLngToWorldPx(pt.lat, pt.lng, view.zoom);
    return {
      x: wp.x - centerWorld.x + size.w / 2,
      y: wp.y - centerWorld.y + size.h / 2,
    };
  };

  // Polyline SVG do trajeto
  const pathPoints = useMemo(() => {
    if (!route || route.length === 0) return [];
    return route.map(toScreen);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route, centerWorld.x, centerWorld.y, size.w, size.h, view.zoom]);

  const polylineStr = useMemo(
    () => pathPoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '),
    [pathPoints]
  );

  const currentPt = position ? toScreen(position) : pathPoints[pathPoints.length - 1] || null;
  const startPt = pathPoints.length >= 2 ? pathPoints[0] : null;
  const hasRealFix = Boolean(position || route.length > 0);

  return (
    <div
      ref={wrapRef}
      className={`cardio-map ${dark ? 'is-dark' : 'is-light'} ${className}`}
      style={{ height }}
    >
      {/* Grade de fallback caso offline ou tiles carregando */}
      <div className="cardio-map-grid" />

      {/* Camada de tiles */}
      {tileErrors < 12 && (
        <div className="cardio-map-tiles" aria-hidden="true">
          {tiles.map((t) => (
            <img
              key={t.key}
              src={t.url}
              alt=""
              className="cardio-map-tile"
              style={{ transform: `translate3d(${t.left}px, ${t.top}px, 0)` }}
              draggable={false}
              onError={() => setTileErrors((e) => e + 1)}
            />
          ))}
        </div>
      )}

      {/* Camada SVG: trajeto e marcadores */}
      <svg className="cardio-map-svg" width={size.w} height={size.h} viewBox={`0 0 ${size.w} ${size.h}`}>
        {pathPoints.length >= 2 && (
          <>
            <polyline
              points={polylineStr}
              fill="none"
              stroke="rgba(124, 77, 255, 0.38)"
              strokeWidth="10"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <polyline
              points={polylineStr}
              fill="none"
              stroke="#a98eff"
              strokeWidth="4.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </>
        )}

        {startPt && (
          <g transform={`translate(${startPt.x}, ${startPt.y})`}>
            <circle r="6" fill="#22b07d" stroke="#ffffff" strokeWidth="2.5" />
          </g>
        )}

        {hasRealFix && currentPt && (
          <g transform={`translate(${currentPt.x}, ${currentPt.y})`}>
            <circle className="map-pulse" r="14" fill="rgba(155, 123, 255, 0.35)" />
            <circle r="7" fill="#7c4dff" stroke="#ffffff" strokeWidth="2.8" />
          </g>
        )}
      </svg>

      {/* Badge de status GPS no topo esquerdo */}
      {statusText && (
        <div className={`cardio-map-status tone-${statusTone}`}>
          <span className="status-dot" />
          <span>{statusText}</span>
        </div>
      )}

      {/* Controles interativos (zoom / centralizar) */}
      {interactive && (
        <div className="cardio-map-controls">
          <button
            type="button"
            className="map-ctrl-btn"
            onClick={() => setZoom((z) => Math.min(18, z + 1))}
            aria-label="Aumentar zoom"
          >+</button>
          <button
            type="button"
            className="map-ctrl-btn"
            onClick={() => setZoom((z) => Math.max(12, z - 1))}
            aria-label="Diminuir zoom"
          >−</button>
          {onRecenter && (
            <button
              type="button"
              className="map-ctrl-btn"
              onClick={onRecenter}
              aria-label="Centralizar na minha localização"
              title="Centralizar"
            >◎</button>
          )}
        </div>
      )}

      {/* Marca discreta no canto inferior esquerdo */}
      <div className="cardio-map-brand">GPS · OSM</div>
    </div>
  );
}
