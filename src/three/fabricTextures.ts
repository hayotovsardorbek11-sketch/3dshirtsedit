import * as THREE from 'three';
import type { FabricMaterialType, PatternType, TextureResolution } from '../types/studio';

export interface FabricMapBundle {
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  aoMap: THREE.CanvasTexture;
  bumpTintCanvas: HTMLCanvasElement;
}

const UNIT_SIZE = 256;
const unitCache = new Map<
  FabricMaterialType,
  {
    height: Float32Array;
    normalCanvas: HTMLCanvasElement;
    roughCanvas: HTMLCanvasElement;
    bumpCanvas: HTMLCanvasElement;
    aoCanvas: HTMLCanvasElement;
    tintCanvas: HTMLCanvasElement;
  }
>();

const fabricBundleCache = new Map<string, FabricMapBundle>();
const patternTextureCache = new Map<string, THREE.CanvasTexture>();
const stripeTextureCache = new Map<string, THREE.CanvasTexture>();
const swatchPreviewCache = new Map<string, string>();
const customImageTexCache = new Map<string, THREE.Texture>();

// Deterministic fast pseudo-random for seamless procedural weaves
function hash2(x: number, y: number, seed: number): number {
  const h = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return h - Math.floor(h);
}

function buildHeightField(type: FabricMaterialType, size: number): Float32Array {
  const h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      let val = 0.5;
      switch (type) {
        case 'cotton': {
          // Fine combed jersey interlock knit
          const w1 = Math.sin((x / size) * Math.PI * 64);
          const w2 = Math.sin(((y + (x % 4) * 0.5) / size) * Math.PI * 64);
          const grain = (hash2(x, y, 1) - 0.5) * 0.16;
          val = 0.5 + w1 * 0.13 + w2 * 0.13 + grain;
          break;
        }
        case 'heavyCotton': {
          // Dense 320GSM slub cotton weave with pronounced yarn cross-threads
          const warp = Math.sin((x / size) * Math.PI * 44);
          const weft = Math.sin(((y + (x % 2) * 1.0) / size) * Math.PI * 44);
          const slub = (hash2(x >> 1, y >> 2, 19) - 0.5) * 0.24;
          val = 0.5 + warp * 0.18 + weft * 0.16 + slub;
          break;
        }
        case 'frenchTerry': {
          // Exterior smooth knit face + subtle diagonal loop backing relief
          const w1 = Math.sin((x / size) * Math.PI * 48);
          const loop = Math.sin(((x * 0.5 + y) / size) * Math.PI * 32) * 0.14;
          const nub = (hash2(x >> 1, y >> 1, 23) - 0.5) * 0.22;
          val = 0.5 + w1 * 0.12 + loop + nub;
          break;
        }
        case 'fleece': {
          // Plush brushed pile clusters
          const clump =
            Math.sin((x / size) * Math.PI * 22 + hash2(x >> 2, y >> 2, 29) * 1.8) *
            Math.cos((y / size) * Math.PI * 22);
          const fuzz = (hash2(x, y, 31) - 0.5) * 0.42;
          val = 0.5 + clump * 0.22 + fuzz;
          break;
        }
        case 'denim': {
          // Crisp 3x1 diagonal twill ridge weave
          const diag = ((x + y * 2) % 8) / 8;
          const ridge = diag < 0.62 ? Math.sin((diag / 0.62) * Math.PI) : -0.38;
          const warp = Math.sin((x / size) * Math.PI * 96) * 0.13;
          const slub = (hash2(x >> 1, y, 2) - 0.5) * 0.2;
          val = 0.5 + ridge * 0.3 + warp + slub;
          break;
        }
        case 'washedDenim': {
          // Stone-washed softer twill with vintage diagonal abrasion
          const diag = ((x + y * 2) % 8) / 8;
          const ridge = diag < 0.6 ? Math.sin((diag / 0.6) * Math.PI) : -0.26;
          const stoneWash =
            Math.sin((x / size) * Math.PI * 6 + Math.cos((y / size) * Math.PI * 4)) * 0.14 +
            (hash2(x >> 1, y >> 1, 37) - 0.5) * 0.28;
          val = 0.5 + ridge * 0.22 + stoneWash;
          break;
        }
        case 'leather': {
          // Organic full-grain pebble cellular grain
          const scale = 14;
          const gx = (x / size) * scale;
          const gy = (y / size) * scale;
          const ix = Math.floor(gx);
          const iy = Math.floor(gy);
          let minD = 9;
          let secD = 9;
          for (let oy = -1; oy <= 1; oy++) {
            for (let ox = -1; ox <= 1; ox++) {
              const cx = (ix + ox + scale) % scale;
              const cy = (iy + oy + scale) % scale;
              const px = ix + ox + 0.18 + hash2(cx, cy, 3) * 0.64;
              const py = iy + oy + 0.18 + hash2(cx, cy, 9) * 0.64;
              const dx = gx - px;
              const dy = gy - py;
              const d = Math.sqrt(dx * dx + dy * dy);
              if (d < minD) {
                secD = minD;
                minD = d;
              } else if (d < secD) {
                secD = d;
              }
            }
          }
          const edge = Math.min(1, (secD - minD) * 2.6);
          const pore = (hash2(x, y, 4) - 0.5) * 0.08;
          val = 0.24 + Math.pow(edge, 0.55) * 0.64 + pore;
          break;
        }
        case 'suede': {
          // Fine velvety directional nap
          const nap = Math.sin((x / size) * Math.PI * 48 + hash2(x >> 2, y >> 2, 41) * 2.2) * 0.1;
          const micro = (hash2(x, y, 43) - 0.5) * 0.36;
          val = 0.5 + nap + micro;
          break;
        }
        case 'nylon': {
          // Technical ripstop micro-grid
          const gridX = x % 16 === 0 || x % 16 === 1 ? 0.24 : 0;
          const gridY = y % 16 === 0 || y % 16 === 1 ? 0.24 : 0;
          const fine = Math.sin((x / size) * Math.PI * 128) * 0.04;
          val = 0.42 + Math.max(gridX, gridY) + fine;
          break;
        }
        case 'polyester': {
          // Smooth double-knit interlock
          const hx = Math.sin((x / size) * Math.PI * 96) * 0.08;
          const hy = Math.sin((y / size) * Math.PI * 96) * 0.08;
          val = 0.5 + hx + hy + (hash2(x, y, 47) - 0.5) * 0.06;
          break;
        }
        case 'wool': {
          // Heavy melton woven & twisted yarn fibers
          const f1 = Math.sin((x / size) * Math.PI * 36 + Math.sin((y / size) * Math.PI * 18) * 1.4);
          const f2 = Math.cos((y / size) * Math.PI * 36 + Math.cos((x / size) * Math.PI * 18) * 1.4);
          const fuzz = (hash2(x, y, 5) - 0.5) * 0.36;
          val = 0.5 + f1 * 0.16 + f2 * 0.16 + fuzz;
          break;
        }
        case 'silk': {
          // Ultra-fine luminous satin micro-weave
          const s1 = Math.sin((x / size) * Math.PI * 128) * 0.05;
          const s2 = Math.sin(((y + x * 0.25) / size) * Math.PI * 32) * 0.04;
          val = 0.5 + s1 + s2;
          break;
        }
        case 'meshFabric': {
          // Perforated athletic honeycomb eyelet mesh
          const mx = (x % 10) / 10;
          const my = ((y + (Math.floor(x / 10) % 2) * 5) % 10) / 10;
          const d = Math.hypot(mx - 0.5, my - 0.5);
          val = d < 0.29 ? 0.16 : 0.76 + Math.sin(mx * Math.PI * 2) * 0.08;
          break;
        }
        case 'ribbedFabric': {
          // Distinct vertical knit rib channels (cuffs, collars, beanies)
          const rib = Math.sin((x / size) * Math.PI * 48);
          const stitch = Math.sin(((y + (x % 4) * 1.5) / size) * Math.PI * 64) * 0.12;
          val = 0.5 + rib * 0.32 + stitch;
          break;
        }
        case 'canvas': {
          // Rugged duck canvas plain basket weave
          const cellX = Math.floor(x / 4) % 2;
          const cellY = Math.floor(y / 4) % 2;
          const over = cellX === cellY ? 1 : -1;
          const thread = Math.sin(((cellX === 0 ? x : y) / 4) * Math.PI) * 0.22 * over;
          const grit = (hash2(x, y, 53) - 0.5) * 0.18;
          val = 0.5 + thread + grit;
          break;
        }
        case 'knittedFabric': {
          // Chunky V-stitch cable knit sweater loops
          const col = (x % 16) / 16;
          const row = (y % 16) / 16;
          const vShape = Math.sin((row + Math.abs(col - 0.5) * 1.6) * Math.PI * 2);
          const yarn = Math.sin(col * Math.PI * 2) * 0.16;
          const woolFuzz = (hash2(x, y, 59) - 0.5) * 0.14;
          val = 0.5 + vShape * 0.26 + yarn + woolFuzz;
          break;
        }
        case 'techSports': {
          // Technical stretch micro-diamond pique weave
          const dx = Math.abs(((x + y) % 12) / 12 - 0.5);
          const dy = Math.abs(((x - y + size) % 12) / 12 - 0.5);
          const hex = 1 - Math.min(1, (dx + dy) * 1.6);
          val = 0.34 + hex * 0.42 + (hash2(x, y, 61) - 0.5) * 0.06;
          break;
        }
        case 'metal': {
          // Anisotropic brushed metallic hairline streaks
          const streak = (hash2(0, y, 7) - 0.5) * 0.2 + (hash2(x >> 3, y, 11) - 0.5) * 0.1;
          val = 0.5 + streak;
          break;
        }
        case 'rubber': {
          // Vulcanized matte micro-stipple
          const stipple = (hash2(x >> 1, y >> 1, 13) - 0.5) * 0.28 + (hash2(x, y, 17) - 0.5) * 0.12;
          val = 0.5 + stipple;
          break;
        }
      }
      h[idx] = Math.max(0, Math.min(1, val));
    }
  }
  return h;
}

function heightToNormalCanvas(h: Float32Array, size: number, strength: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const d = img.data;

  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = (h[y * size + xp] - h[y * size + xm]) * strength;
      const dy = (h[yp * size + x] - h[ym * size + x]) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);
      const o = (y * size + x) * 4;
      d[o] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      d[o + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      d[o + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      d[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function heightToRoughnessCanvas(h: Float32Array, size: number, type: FabricMaterialType): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const isSheeny =
    type === 'leather' || type === 'silk' || type === 'metal' || type === 'nylon';
  const contrast =
    type === 'leather' || type === 'silk'
      ? 0.34
      : type === 'metal'
        ? 0.28
        : type === 'denim' || type === 'canvas' || type === 'knittedFabric'
          ? 0.22
          : 0.16;
  const baseLevel = isSheeny ? 0.88 : 0.94;
  const minVal = isSheeny ? 0.62 : 0.78;

  for (let i = 0; i < size * size; i++) {
    const v = Math.max(minVal, Math.min(1, baseLevel - (h[i] - 0.5) * contrast));
    const byte = Math.round(v * 255);
    const o = i * 4;
    d[o] = byte;
    d[o + 1] = byte;
    d[o + 2] = byte;
    d[o + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function heightToBumpCanvas(h: Float32Array, size: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const d = img.data;
  for (let i = 0; i < size * size; i++) {
    const byte = Math.max(0, Math.min(255, Math.round(h[i] * 255)));
    const o = i * 4;
    d[o] = byte;
    d[o + 1] = byte;
    d[o + 2] = byte;
    d[o + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function heightToAoCanvas(h: Float32Array, size: number, type: FabricMaterialType): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const depth =
    type === 'knittedFabric' || type === 'ribbedFabric' || type === 'meshFabric'
      ? 0.44
      : type === 'denim' || type === 'canvas' || type === 'leather'
        ? 0.34
        : 0.24;

  for (let i = 0; i < size * size; i++) {
    // Lower weave crevices darken ambient occlusion
    const ao = Math.max(0.42, Math.min(1, 0.89 + (h[i] - 0.5) * depth));
    const byte = Math.round(ao * 255);
    const o = i * 4;
    d[o] = byte;
    d[o + 1] = byte;
    d[o + 2] = byte;
    d[o + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function heightToTintCanvas(h: Float32Array, size: number, type: FabricMaterialType): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const amp =
    type === 'denim' || type === 'washedDenim'
      ? 32
      : type === 'knittedFabric' || type === 'ribbedFabric'
        ? 30
        : type === 'wool' || type === 'canvas' || type === 'fleece'
          ? 24
          : type === 'meshFabric'
            ? 28
            : 15;

  for (let i = 0; i < size * size; i++) {
    const shade = Math.max(185, Math.min(255, Math.round(240 + (h[i] - 0.5) * amp * 2)));
    const o = i * 4;
    d[o] = shade;
    d[o + 1] = shade;
    d[o + 2] = shade;
    d[o + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function getUnitMaterialCanvases(type: FabricMaterialType) {
  const existing = unitCache.get(type);
  if (existing) return existing;

  const strengthMap: Record<FabricMaterialType, number> = {
    cotton: 1.9,
    heavyCotton: 2.6,
    frenchTerry: 2.4,
    fleece: 2.9,
    denim: 3.5,
    washedDenim: 3.0,
    leather: 4.0,
    suede: 2.3,
    nylon: 1.7,
    polyester: 1.3,
    wool: 3.0,
    silk: 0.9,
    meshFabric: 3.7,
    ribbedFabric: 3.6,
    canvas: 3.3,
    knittedFabric: 4.2,
    techSports: 2.2,
    metal: 1.1,
    rubber: 2.0,
  };

  const height = buildHeightField(type, UNIT_SIZE);
  const entry = {
    height,
    normalCanvas: heightToNormalCanvas(height, UNIT_SIZE, strengthMap[type] ?? 2.0),
    roughCanvas: heightToRoughnessCanvas(height, UNIT_SIZE, type),
    bumpCanvas: heightToBumpCanvas(height, UNIT_SIZE),
    aoCanvas: heightToAoCanvas(height, UNIT_SIZE, type),
    tintCanvas: heightToTintCanvas(height, UNIT_SIZE, type),
  };
  unitCache.set(type, entry);
  return entry;
}

/**
 * Rapidly tiles a seamless 256px weave tile onto up to 4096x4096 canvases via GPU-accelerated
 * pattern fill and layers fast macro slub/nap variation at 2K/4K to avoid visible repetition.
 */
function tileToTargetCanvas(
  unitCanvas: HTMLCanvasElement,
  targetSize: TextureResolution,
  macroOverlay?: (ctx: CanvasRenderingContext2D, size: number) => void,
): HTMLCanvasElement {
  if (targetSize <= UNIT_SIZE && !macroOverlay) {
    return unitCanvas;
  }
  const canvas = document.createElement('canvas');
  canvas.width = targetSize;
  canvas.height = targetSize;
  const ctx = canvas.getContext('2d')!;
  const pat = ctx.createPattern(unitCanvas, 'repeat');
  if (pat) {
    ctx.fillStyle = pat;
    ctx.fillRect(0, 0, targetSize, targetSize);
  } else {
    ctx.drawImage(unitCanvas, 0, 0, targetSize, targetSize);
  }
  if (macroOverlay) {
    macroOverlay(ctx, targetSize);
  }
  return canvas;
}

function applyMacroWeaveVariance(
  ctx: CanvasRenderingContext2D,
  size: number,
  type: FabricMaterialType,
  mode: 'roughness' | 'ao',
) {
  if (size < 1024 || type === 'metal' || type === 'silk') return;
  ctx.save();
  const patches = type === 'washedDenim' || type === 'fleece' || type === 'wool' ? 14 : 8;
  for (let i = 0; i < patches; i++) {
    const cx = hash2(i, mode === 'ao' ? 11 : 3, 101) * size;
    const cy = hash2(i, mode === 'ao' ? 19 : 7, 107) * size;
    const r = size * (0.14 + hash2(i, 13, 113) * 0.22);
    const g = ctx.createRadialGradient(cx, cy, r * 0.08, cx, cy, r);
    const bright = i % 2 === 0;
    const alpha = mode === 'ao' ? 0.06 : 0.05;
    g.addColorStop(0, bright ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  ctx.restore();
}

function configureTexture(
  tex: THREE.CanvasTexture,
  isColor: boolean,
  anisotropy = 16,
): THREE.CanvasTexture {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

export function getFabricMaps(
  type: FabricMaterialType,
  resolution: TextureResolution = 1024,
): FabricMapBundle {
  const key = `${type}|${resolution}`;
  const cached = fabricBundleCache.get(key);
  if (cached) return cached;

  const unit = getUnitMaterialCanvases(type);
  const target = Math.min(4096, Math.max(512, resolution)) as TextureResolution;

  const normalCanvas = tileToTargetCanvas(unit.normalCanvas, target);
  const roughCanvas = tileToTargetCanvas(unit.roughCanvas, target, (ctx, sz) =>
    applyMacroWeaveVariance(ctx, sz, type, 'roughness'),
  );
  const bumpCanvas = tileToTargetCanvas(unit.bumpCanvas, target);
  const aoCanvas = tileToTargetCanvas(unit.aoCanvas, target, (ctx, sz) =>
    applyMacroWeaveVariance(ctx, sz, type, 'ao'),
  );

  const bundle: FabricMapBundle = {
    normalMap: configureTexture(new THREE.CanvasTexture(normalCanvas), false),
    roughnessMap: configureTexture(new THREE.CanvasTexture(roughCanvas), false),
    bumpMap: configureTexture(new THREE.CanvasTexture(bumpCanvas), false),
    aoMap: configureTexture(new THREE.CanvasTexture(aoCanvas), false),
    bumpTintCanvas: unit.tintCanvas,
  };

  if (fabricBundleCache.size > 36) {
    const first = fabricBundleCache.keys().next().value;
    if (first) {
      const old = fabricBundleCache.get(first);
      old?.normalMap.dispose();
      old?.roughnessMap.dispose();
      old?.bumpMap.dispose();
      old?.aoMap.dispose();
      fabricBundleCache.delete(first);
    }
  }

  fabricBundleCache.set(key, bundle);
  return bundle;
}

/** Generates a crisp visual fabric swatch data URL for the Material Library UI */
export function getFabricPreviewDataUrl(
  type: FabricMaterialType,
  baseColor: string,
): string {
  const key = `${type}|${baseColor}`;
  const cached = swatchPreviewCache.get(key);
  if (cached) return cached;

  const size = 96;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, size, size);

  const unit = getUnitMaterialCanvases(type);
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.drawImage(unit.tintCanvas, 0, 0, 128, 128, 0, 0, size, size);
  ctx.restore();

  // Subtle top-left studio rim sheen to convey fabric surface finish
  const sheen = ctx.createRadialGradient(22, 18, 4, 34, 30, size * 0.9);
  const sheenAlpha =
    type === 'silk' || type === 'metal'
      ? 0.34
      : type === 'leather' || type === 'nylon'
        ? 0.22
        : 0.08;
  sheen.addColorStop(0, `rgba(255,255,255,${sheenAlpha})`);
  sheen.addColorStop(0.6, 'rgba(255,255,255,0)');
  sheen.addColorStop(1, 'rgba(0,0,0,0.22)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, size, size);

  const url = canvas.toDataURL('image/png');
  if (swatchPreviewCache.size > 120) {
    swatchPreviewCache.clear();
  }
  swatchPreviewCache.set(key, url);
  return url;
}

/** Generates a combined weave + vintage wash + procedural pattern albedo CanvasTexture up to 4K */
export function getPatternAlbedoTexture(
  materialType: FabricMaterialType,
  baseColor: string,
  pattern: PatternType,
  patternColor: string,
  resolution: TextureResolution = 1024,
): THREE.CanvasTexture {
  const size = Math.min(4096, Math.max(512, resolution)) as TextureResolution;
  const key = `${materialType}|${baseColor}|${pattern}|${patternColor}|${size}`;
  const cached = patternTextureCache.get(key);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Base fill
  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, size, size);

  // Tiled micro-weave modulation
  const unit = getUnitMaterialCanvases(materialType);
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  const pat = ctx.createPattern(unit.tintCanvas, 'repeat');
  if (pat) {
    ctx.fillStyle = pat;
    ctx.fillRect(0, 0, size, size);
  }
  ctx.restore();

  // Macro realism for washed denim / stonewash / brushed fleece / cotton slub / leather grain depth
  if (materialType === 'washedDenim') {
    ctx.save();
    for (let i = 0; i < 12; i++) {
      const cx = hash2(i, 4, 83) * size;
      const cy = hash2(i, 7, 89) * size;
      const r = size * (0.16 + hash2(i, 9, 97) * 0.24);
      const grad = ctx.createRadialGradient(cx, cy, r * 0.1, cx, cy, r);
      grad.addColorStop(0, 'rgba(255,255,255,0.16)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
    }
    ctx.restore();
  } else if (materialType === 'leather' || materialType === 'suede') {
    ctx.save();
    const grad = ctx.createRadialGradient(
      size * 0.45,
      size * 0.4,
      size * 0.08,
      size * 0.5,
      size * 0.5,
      size * 0.72,
    );
    grad.addColorStop(0, 'rgba(255,255,255,0.06)');
    grad.addColorStop(1, 'rgba(0,0,0,0.08)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    ctx.restore();
  } else if (
    size >= 1024 &&
    (materialType === 'heavyCotton' ||
      materialType === 'frenchTerry' ||
      materialType === 'fleece' ||
      materialType === 'wool' ||
      materialType === 'denim')
  ) {
    ctx.save();
    for (let i = 0; i < 10; i++) {
      const cx = hash2(i, 5, 131) * size;
      const cy = hash2(i, 8, 137) * size;
      const r = size * (0.14 + hash2(i, 11, 139) * 0.2);
      const grad = ctx.createRadialGradient(cx, cy, r * 0.1, cx, cy, r);
      grad.addColorStop(0, i % 2 === 0 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.045)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
    }
    ctx.restore();
  }

  // Procedural pattern overlay (scaled cleanly to target resolution)
  if (pattern !== 'solid') {
    const s = size / 512;
    ctx.save();
    ctx.scale(s, s);
    const vSize = 512;

    switch (pattern) {
      case 'lightning': {
        const drawBolt = (sx: number, sy: number, ex: number, ey: number, width: number, seed: number) => {
          const steps = 14;
          const pts: [number, number][] = [];
          for (let i = 0; i <= steps; i++) {
            const t = i / steps;
            const jx = i === 0 || i === steps ? 0 : (hash2(i, seed, 21) - 0.5) * 68;
            const jy = i === 0 || i === steps ? 0 : (hash2(seed, i, 29) - 0.5) * 26;
            pts.push([sx + (ex - sx) * t + jx, sy + (ey - sy) * t + jy]);
          }
          ctx.strokeStyle = patternColor;
          ctx.globalAlpha = 0.28;
          ctx.lineWidth = width * 4.5;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.beginPath();
          pts.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
          ctx.stroke();

          ctx.globalAlpha = 0.72;
          ctx.lineWidth = width * 1.9;
          ctx.stroke();

          ctx.strokeStyle = '#F3E8FF';
          ctx.globalAlpha = 0.95;
          ctx.lineWidth = Math.max(1.2, width * 0.7);
          ctx.stroke();
        };
        drawBolt(80, 0, 210, 512, 3.6, 1);
        drawBolt(390, 0, 260, 512, 3.2, 2);
        drawBolt(210, 140, 490, 310, 2.2, 3);
        drawBolt(30, 310, 270, 210, 2.0, 4);
        drawBolt(160, 290, 90, 490, 1.8, 5);
        drawBolt(310, 60, 460, 180, 1.8, 6);
        break;
      }
      case 'camo': {
        const c1 = new THREE.Color(patternColor);
        const c2 = new THREE.Color(baseColor).lerp(c1, 0.5);
        const c3 = new THREE.Color(patternColor).multiplyScalar(0.55);
        const colors = [`#${c2.getHexString()}`, patternColor, `#${c3.getHexString()}`];
        for (let i = 0; i < 42; i++) {
          ctx.fillStyle = colors[i % 3];
          ctx.globalAlpha = 0.78;
          const cx = hash2(i, 1, 31) * vSize;
          const cy = hash2(i, 2, 37) * vSize;
          const rx = 28 + hash2(i, 3, 41) * 58;
          const ry = 18 + hash2(i, 4, 43) * 42;
          const rot = hash2(i, 5, 47) * Math.PI;
          ctx.beginPath();
          ctx.ellipse(cx, cy, rx, ry, rot, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
      case 'carbon': {
        const step = 16;
        for (let y = 0; y < vSize; y += step) {
          for (let x = 0; x < vSize; x += step) {
            const alt = ((x / step) + (y / step)) % 2 === 0;
            const g = ctx.createLinearGradient(x, y, x + step, y + step);
            g.addColorStop(0, alt ? patternColor : baseColor);
            g.addColorStop(1, '#080710');
            ctx.globalAlpha = 0.42;
            ctx.fillStyle = g;
            ctx.fillRect(x, y, step - 1, step - 1);
          }
        }
        break;
      }
      case 'checkered': {
        const cell = 32;
        ctx.fillStyle = patternColor;
        ctx.globalAlpha = 0.88;
        for (let y = 0; y < vSize; y += cell) {
          for (let x = 0; x < vSize; x += cell) {
            if (((x / cell) + (y / cell)) % 2 === 0) {
              ctx.fillRect(x, y, cell, cell);
            }
          }
        }
        break;
      }
      case 'tiedye': {
        for (let i = 0; i < 12; i++) {
          const cx = hash2(i, 1, 51) * vSize;
          const cy = hash2(i, 2, 53) * vSize;
          const r = 90 + hash2(i, 3, 59) * 140;
          const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, r);
          g.addColorStop(0, patternColor);
          g.addColorStop(0.55, 'rgba(120, 43, 255, 0.25)');
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.globalAlpha = 0.65;
          ctx.fillRect(0, 0, vSize, vSize);
        }
        break;
      }
      case 'pinstripe': {
        ctx.fillStyle = patternColor;
        ctx.globalAlpha = 0.72;
        for (let x = 0; x < vSize; x += 24) {
          ctx.fillRect(x, 0, 3, vSize);
        }
        break;
      }
      case 'topographic': {
        ctx.strokeStyle = patternColor;
        ctx.lineWidth = 2.2;
        ctx.globalAlpha = 0.65;
        for (let ring = 0; ring < 14; ring++) {
          const baseR = 18 + ring * 26;
          ctx.beginPath();
          for (let a = 0; a <= 64; a++) {
            const ang = (a / 64) * Math.PI * 2;
            const wobble =
              Math.sin(ang * 3 + ring * 0.45) * 16 + Math.cos(ang * 5 - ring * 0.3) * 9;
            const px = vSize * 0.48 + Math.cos(ang) * (baseR + wobble);
            const py = vSize * 0.52 + Math.sin(ang) * (baseR + wobble);
            if (a === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.stroke();
        }
        break;
      }
      case 'gradient': {
        const g = ctx.createLinearGradient(0, 0, 0, vSize);
        g.addColorStop(0, baseColor);
        g.addColorStop(0.42, baseColor);
        g.addColorStop(1, patternColor);
        ctx.fillStyle = g;
        ctx.globalAlpha = 0.92;
        ctx.fillRect(0, 0, vSize, vSize);
        break;
      }
      case 'splatter': {
        ctx.fillStyle = patternColor;
        for (let i = 0; i < 120; i++) {
          ctx.globalAlpha = 0.45 + hash2(i, 9, 71) * 0.5;
          const x = hash2(i, 1, 61) * vSize;
          const y = hash2(i, 2, 67) * vSize;
          const r = 2 + Math.pow(hash2(i, 3, 73), 2.3) * 26;
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
    }
    ctx.restore();
  }

  const tex = configureTexture(new THREE.CanvasTexture(canvas), true);

  if (patternTextureCache.size > 48) {
    const firstKey = patternTextureCache.keys().next().value;
    if (firstKey) {
      patternTextureCache.get(firstKey)?.dispose();
      patternTextureCache.delete(firstKey);
    }
  }
  patternTextureCache.set(key, tex);
  return tex;
}

/** Ribbed varsity cuff / waistband texture with double contrast stripes */
export function getRibbedStripeTexture(
  baseColor: string,
  stripeColor: string,
  showStripes: boolean,
): THREE.CanvasTexture {
  const key = `${baseColor}|${stripeColor}|${showStripes ? 1 : 0}`;
  const cached = stripeTextureCache.get(key);
  if (cached) return cached;

  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, w, h);

  if (showStripes) {
    ctx.fillStyle = stripeColor;
    ctx.fillRect(0, h * 0.28, w, h * 0.14);
    ctx.fillRect(0, h * 0.56, w, h * 0.14);
  }

  // Vertical knit ribbing grooves
  for (let x = 0; x < w; x += 6) {
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(x, 0, 2, h);
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(x + 3, 0, 1.5, h);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  tex.needsUpdate = true;

  if (stripeTextureCache.size > 40) {
    const firstKey = stripeTextureCache.keys().next().value;
    if (firstKey) {
      stripeTextureCache.get(firstKey)?.dispose();
      stripeTextureCache.delete(firstKey);
    }
  }
  stripeTextureCache.set(key, tex);
  return tex;
}

/** Loads a user-uploaded custom map URL (Albedo, Normal, or Roughness) with caching */
export async function loadCustomTextureMap(
  dataUrl: string,
  isColor: boolean,
): Promise<THREE.Texture | null> {
  const key = `${isColor ? 'c' : 'd'}|${dataUrl.slice(0, 64)}|${dataUrl.length}`;
  const existing = customImageTexCache.get(key);
  if (existing) return existing;

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const tex = new THREE.Texture(img);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.generateMipmaps = true;
      tex.anisotropy = 16;
      tex.needsUpdate = true;
      if (customImageTexCache.size > 32) {
        const first = customImageTexCache.keys().next().value;
        if (first) {
          customImageTexCache.get(first)?.dispose();
          customImageTexCache.delete(first);
        }
      }
      customImageTexCache.set(key, tex);
      resolve(tex);
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

/**
 * Client-side background removal for uploaded PNG/JPG/WEBP logos.
 * Preserves up to 2048px quality for razor-sharp garment printing.
 */
export async function removeImageBackground(
  dataUrl: string,
  tolerance = 42,
): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const maxDim = 2048;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return resolve(dataUrl);

      ctx.drawImage(img, 0, 0, w, h);
      const imageData = ctx.getImageData(0, 0, w, h);
      const data = imageData.data;

      const corners = [
        0,
        (w - 1) * 4,
        (h - 1) * w * 4,
        ((h - 1) * w + (w - 1)) * 4,
      ];
      let bgR = 0;
      let bgG = 0;
      let bgB = 0;
      let opaqueCorners = 0;
      for (const c of corners) {
        if (data[c + 3] > 20) {
          bgR += data[c];
          bgG += data[c + 1];
          bgB += data[c + 2];
          opaqueCorners++;
        }
      }
      if (opaqueCorners === 0) return resolve(dataUrl);
      bgR /= opaqueCorners;
      bgG /= opaqueCorners;
      bgB /= opaqueCorners;

      const visited = new Uint8Array(w * h);
      const queue = new Int32Array(w * h);
      let head = 0;
      let tail = 0;

      const colorDist = (idx4: number) => {
        const dr = data[idx4] - bgR;
        const dg = data[idx4 + 1] - bgG;
        const db = data[idx4 + 2] - bgB;
        return Math.sqrt(dr * dr + dg * dg + db * db);
      };

      const softEdge = tolerance * 1.45;
      const trySeed = (px: number, py: number) => {
        const p = py * w + px;
        if (visited[p]) return;
        const dist = colorDist(p * 4);
        if (dist <= softEdge) {
          visited[p] = 1;
          queue[tail++] = p;
        }
      };

      for (let x = 0; x < w; x++) {
        trySeed(x, 0);
        trySeed(x, h - 1);
      }
      for (let y = 0; y < h; y++) {
        trySeed(0, y);
        trySeed(w - 1, y);
      }

      while (head < tail) {
        const p = queue[head++];
        const i4 = p * 4;
        const dist = colorDist(i4);
        if (dist <= tolerance) {
          data[i4 + 3] = 0;
        } else {
          const factor = (dist - tolerance) / Math.max(1, softEdge - tolerance);
          data[i4 + 3] = Math.round(data[i4 + 3] * Math.min(1, factor));
        }

        const px = p % w;
        const py = (p - px) / w;
        if (dist <= tolerance * 1.15) {
          if (px > 0) trySeed(px - 1, py);
          if (px < w - 1) trySeed(px + 1, py);
          if (py > 0) trySeed(px, py - 1);
          if (py < h - 1) trySeed(px, py + 1);
        }
      }

      ctx.putImageData(imageData, 0, 0);
      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}
