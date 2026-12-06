import * as THREE from 'three';
import { EMBLEM_MAP } from '../data/emblems';
import type { DecalLayer, DecalZone, TextureResolution } from '../types/studio';

const imageCache = new Map<string, HTMLImageElement>();

function loadCachedImage(src: string): Promise<HTMLImageElement | null> {
  const existing = imageCache.get(src);
  if (existing && existing.complete && existing.naturalWidth > 0) {
    return Promise.resolve(existing);
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      imageCache.set(src, img);
      resolve(img);
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export interface RenderedDecalTexture {
  texture: THREE.CanvasTexture;
  aspectRatio: number;
}

/**
 * Renders an individual decal layer (emblem, PNG/JPG/WEBP image, or custom text)
 * at up to 4K resolution with ClampToEdgeWrapping and SRGBColorSpace for
 * crisp 3D surface projection via DecalGeometry.
 */
export async function renderSingleDecalTexture(
  layer: DecalLayer,
  fallbackResolution: TextureResolution = 1024,
): Promise<RenderedDecalTexture | null> {
  if (!layer.visible) return null;

  const size = Math.min(4096, Math.max(512, layer.textureResolution ?? fallbackResolution));
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.clearRect(0, 0, size, size);

  let aspectRatio = 1;
  const pad = size * 0.08;
  const maxDraw = size - pad * 2;

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, layer.opacity));

  if (layer.kind === 'emblem' && layer.emblemId) {
    const def = EMBLEM_MAP[layer.emblemId];
    if (def) {
      const tmp = document.createElement('canvas');
      const emblemRes = Math.min(2048, size);
      tmp.width = emblemRes;
      tmp.height = emblemRes;
      const tctx = tmp.getContext('2d');
      if (tctx) {
        def.draw(tctx, emblemRes, layer.color, layer.accentColor ?? def.defaultAccent);
        ctx.drawImage(tmp, pad, pad, maxDraw, maxDraw);
      }
    }
  } else if (layer.kind === 'image') {
    const src =
      layer.removeBg && layer.processedImageDataUrl
        ? layer.processedImageDataUrl
        : layer.imageDataUrl;
    if (src) {
      const img = await loadCachedImage(src);
      if (img && img.naturalWidth > 0) {
        aspectRatio = img.naturalWidth / img.naturalHeight;
        // Fill full decal UV square so DecalGeometry box dimensions control final aspect cleanly
        ctx.drawImage(img, pad * 0.5, pad * 0.5, size - pad, size - pad);
      }
    }
  } else if (layer.kind === 'text' && layer.text) {
    const font = layer.fontFamily ?? 'Outfit';
    const text = layer.text;
    const baseFontSize = Math.round(size * 0.34);
    ctx.font = `700 ${baseFontSize}px "${font}", sans-serif`;
    const spacing = (layer.letterSpacing ?? 0) * (size / 256);
    const measuredW =
      ctx.measureText(text).width + Math.max(0, text.length - 1) * Math.abs(spacing);
    const fitScale = measuredW > 0 ? Math.min(1, (size * 0.84) / measuredW) : 1;
    const fontSize = Math.max(24, Math.round(baseFontSize * fitScale));

    ctx.font = `700 ${fontSize}px "${font}", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.translate(size / 2, size / 2);

    const adjSpacing = spacing * fitScale;
    if (adjSpacing !== 0 && text.length > 1) {
      const chars = Array.from(text);
      const widths = chars.map((ch) => ctx.measureText(ch).width);
      const totalW = widths.reduce((a, b) => a + b, 0) + adjSpacing * (chars.length - 1);
      let cursor = -totalW / 2;
      for (let i = 0; i < chars.length; i++) {
        const mx = cursor + widths[i] / 2;
        if (layer.outlineWidth && layer.outlineWidth > 0) {
          ctx.lineWidth = layer.outlineWidth * (size / 220);
          ctx.strokeStyle = layer.outlineColor ?? '#0B0915';
          ctx.lineJoin = 'round';
          ctx.strokeText(chars[i], mx, 0);
        }
        ctx.fillStyle = layer.color;
        ctx.fillText(chars[i], mx, 0);
        cursor += widths[i] + adjSpacing;
      }
    } else {
      if (layer.outlineWidth && layer.outlineWidth > 0) {
        ctx.lineWidth = layer.outlineWidth * (size / 220);
        ctx.strokeStyle = layer.outlineColor ?? '#0B0915';
        ctx.lineJoin = 'round';
        ctx.strokeText(text, 0, 0);
      }
      ctx.fillStyle = layer.color;
      ctx.fillText(text, 0, 0);
    }

    aspectRatio = Math.max(1.0, Math.min(2.8, (measuredW * fitScale) / (fontSize * 1.15)));
  }

  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 16;
  tex.needsUpdate = true;

  return { texture: tex, aspectRatio };
}

/**
 * Legacy zone composite texture helper preserved for backward compatibility.
 */
export async function renderZoneDecalTexture(
  zone: DecalZone,
  decals: DecalLayer[],
  size = 1024,
): Promise<THREE.CanvasTexture | null> {
  const active = decals.filter((d) => d.visible && d.zone === zone);
  if (active.length === 0) return null;

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.clearRect(0, 0, size, size);

  for (const layer of active) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, layer.opacity));
    const cx = size * 0.5 + layer.x * size * 0.36;
    const cy = size * 0.5 - layer.y * size * 0.36;
    ctx.translate(cx, cy);
    ctx.rotate((layer.rotation * Math.PI) / 180);

    const drawSize = size * 0.48 * layer.scale;

    if (layer.kind === 'emblem' && layer.emblemId) {
      const def = EMBLEM_MAP[layer.emblemId];
      if (def) {
        const tmp = document.createElement('canvas');
        tmp.width = 512;
        tmp.height = 512;
        const tctx = tmp.getContext('2d');
        if (tctx) {
          def.draw(tctx, 512, layer.color, layer.accentColor ?? def.defaultAccent);
          ctx.drawImage(tmp, -drawSize / 2, -drawSize / 2, drawSize, drawSize);
        }
      }
    } else if (layer.kind === 'image') {
      const src =
        layer.removeBg && layer.processedImageDataUrl
          ? layer.processedImageDataUrl
          : layer.imageDataUrl;
      if (src) {
        const img = await loadCachedImage(src);
        if (img && img.naturalWidth > 0) {
          const aspect = img.naturalWidth / img.naturalHeight;
          const dw = aspect >= 1 ? drawSize : drawSize * aspect;
          const dh = aspect >= 1 ? drawSize / aspect : drawSize;
          ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
        }
      }
    } else if (layer.kind === 'text' && layer.text) {
      const font = layer.fontFamily ?? 'Outfit';
      const fontSize = Math.max(16, Math.round(size * 0.24 * layer.scale));
      ctx.font = `700 ${fontSize}px "${font}", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const text = layer.text;
      if (layer.outlineWidth && layer.outlineWidth > 0) {
        ctx.lineWidth = layer.outlineWidth * (size / 180);
        ctx.strokeStyle = layer.outlineColor ?? '#0B0915';
        ctx.lineJoin = 'round';
        ctx.strokeText(text, 0, 0);
      }
      ctx.fillStyle = layer.color;
      ctx.fillText(text, 0, 0);
    }
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  tex.needsUpdate = true;
  return tex;
}
