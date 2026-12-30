// Utilitário unificado e rápido para exportação PNG, salvamento na Galeria
// e compartilhamento direto para o Instagram Stories (Android nativo + fallback Web)
import { Capacitor, registerPlugin } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

const InstagramShare = registerPlugin('InstagramShare');

// Cache em memória de imagens já carregadas (ex.: logo-gymcat.png) para evitar recarregar a cada clique
const imgCache = new Map();

export function loadImgCached(src) {
  if (!src) return Promise.resolve(null);
  if (imgCache.has(src)) return imgCache.get(src);
  const p = new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => {
      imgCache.delete(src);
      resolve(null);
    };
    img.src = src;
  });
  // Só mantém em cache URLs curtas (assets locais), evita reter dataURLs enormes de fotos da galeria
  if (src.length < 512) imgCache.set(src, p);
  return p;
}

export function preloadShareAssets() {
  loadImgCached('./assets/logo-gymcat.png');
}

export function canvasToBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Falha ao gerar PNG'))),
      'image/png'
    );
  });
}

export function canvasToBase64(canvas) {
  return canvas.toDataURL('image/png').split(',')[1];
}

function triggerWebDownload(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Baixa/salva rapidamente a imagem PNG:
 * - No Android nativo: salva direto na Galeria (Pictures/GymCats) em background via MediaStore.
 * - No navegador: dispara download direto via Blob sem conversão extra para base64.
 */
export async function saveShareCanvas({ canvas, fileName }) {
  if (Capacitor.isNativePlatform()) {
    const base64 = canvasToBase64(canvas);
    try {
      const res = await InstagramShare.saveToGallery({ base64, fileName });
      if (res?.saved) return { savedToGallery: true };
    } catch {
      // Fallback para Documents via Filesystem caso o plugin nativo não esteja disponível
    }
    await Filesystem.writeFile({
      path: `GymCats/${fileName}`,
      data: base64,
      directory: Directory.Documents,
      recursive: true,
    });
    return { savedToGallery: false };
  }

  const blob = await canvasToBlob(canvas);
  triggerWebDownload(blob, fileName);
  return { savedToGallery: false };
}

/**
 * Abre o menu de compartilhamento nativo do sistema (WhatsApp, Telegram, Salvar, etc.).
 * - No Android nativo: grava no Cache e abre `Share.share(...)`.
 * - No navegador: usa Web Share API com arquivo PNG ou faz download se não suportado.
 */
export async function shareCanvasSystem({
  canvas,
  fileName,
  title = 'GymCats',
  text,
}) {
  if (Capacitor.isNativePlatform()) {
    const base64 = canvasToBase64(canvas);
    const saved = await Filesystem.writeFile({
      path: fileName,
      data: base64,
      directory: Directory.Cache,
    });
    await Share.share({
      title,
      ...(text ? { text } : {}),
      files: [saved.uri],
      dialogTitle: 'Compartilhar imagem',
    });
    return { mode: 'native_sheet' };
  }

  const blob = await canvasToBlob(canvas);
  const file = new File([blob], fileName, { type: 'image/png' });
  if (navigator.share && navigator.canShare?.({ files: [file] })) {
    await navigator.share({
      title,
      ...(text ? { text } : {}),
      files: [file],
    });
    return { mode: 'web_share' };
  }

  triggerWebDownload(blob, fileName);
  return { mode: 'download' };
}

/**
 * Compartilha diretamente para os Stories do Instagram:
 * - No Android nativo: dispara o Intent oficial `com.instagram.share.ADD_TO_STORY`
 *   (usando `interactive_asset_uri` quando o fundo for transparente/sticker).
 *   Se o Instagram não estiver instalado, cai automaticamente no compartilhamento padrão do sistema.
 * - No navegador: usa Web Share API com arquivo PNG ou baixa automaticamente.
 */
export async function shareCanvasToInstagram({
  canvas,
  fileName,
  title = 'GymCats',
  text,
  isSticker = false,
}) {
  if (Capacitor.isNativePlatform()) {
    const base64 = canvasToBase64(canvas);
    try {
      const res = await InstagramShare.shareToInstagramStory({
        base64,
        fileName,
        isSticker,
        topColor: '#1A0B33',
        bottomColor: '#0D061A',
      });
      if (res?.opened) {
        return { mode: 'instagram' };
      }
    } catch {
      // Fallback para Share.share
    }

    const saved = await Filesystem.writeFile({
      path: fileName,
      data: base64,
      directory: Directory.Cache,
    });
    await Share.share({
      title,
      ...(text ? { text } : {}),
      files: [saved.uri],
      dialogTitle: 'Postar no Instagram',
    });
    return { mode: 'native_sheet' };
  }

  const blob = await canvasToBlob(canvas);
  const file = new File([blob], fileName, { type: 'image/png' });
  if (navigator.share && navigator.canShare?.({ files: [file] })) {
    await navigator.share({
      title,
      ...(text ? { text } : {}),
      files: [file],
    });
    return { mode: 'web_share' };
  }

  triggerWebDownload(blob, fileName);
  return { mode: 'download' };
}
