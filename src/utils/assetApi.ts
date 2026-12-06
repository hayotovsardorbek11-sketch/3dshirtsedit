import * as THREE from 'three';
import {
  createBeveledBoxGeometry,
  createCapBrimGeometry,
  createCurvedTorsoPocketGeometry,
  createFittedCollarGeometry,
  createFoldedLapelCollarGeometry,
  createKangarooPocketGeometry,
  createLoftedTorsoGeometry,
  createPantsCargoPocketGeometry,
  createPlacketGeometry,
  createRibbedHemGeometry,
  createSculptedGloveGeometries,
  createSculptedHoodGeometry,
  createSculptedPelvisGeometry,
  createSculptedSleeve,
  createSculptedSneakerGeometries,
  createTrouserLegGeometry,
  createWeltPocketGeometry,
  createZipperAssemblyGeometry,
} from '../three/garmentGeometries';
import { getPatternAlbedoTexture } from '../three/fabricTextures';
import { exportGarmentToGLTF } from '../three/gltfIO';
import type {
  AuthStatus,
  GarmentCategory,
  GarmentDesignState,
  StoredClothingAsset,
} from '../types/studio';

function authHeaders(token: string | null): Record<string, string> {
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export async function fetchAuthStatus(token: string | null): Promise<AuthStatus> {
  const res = await fetch('/api/auth/status', { headers: authHeaders(token) });
  return parseJsonOrThrow<AuthStatus>(res);
}

export async function setupAdminPassword(
  password: string,
): Promise<{ token: string; isAdmin: boolean }> {
  const res = await fetch('/api/auth/setup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  });
  return parseJsonOrThrow(res);
}

export async function loginAdmin(
  password: string,
): Promise<{ token: string; isAdmin: boolean }> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  });
  return parseJsonOrThrow(res);
}

export async function logoutAdmin(token: string | null): Promise<void> {
  await fetch('/api/auth/logout', { method: 'POST', headers: authHeaders(token) }).catch(() => {});
}

export async function fetchPublicAssets(): Promise<StoredClothingAsset[]> {
  const res = await fetch('/api/assets');
  const data = await parseJsonOrThrow<{ assets: StoredClothingAsset[] }>(res);
  return data.assets;
}

export async function fetchAdminUploads(token: string): Promise<StoredClothingAsset[]> {
  const res = await fetch('/api/admin/uploads', { headers: authHeaders(token) });
  const data = await parseJsonOrThrow<{ uploads: StoredClothingAsset[] }>(res);
  return data.uploads;
}

export function uploadAdminGlbFile(
  token: string,
  file: File,
  meta: {
    name: string;
    category: GarmentCategory;
    meshCount: number;
    triangleCount: number;
    hasUVs: boolean;
    hasTextures: boolean;
  },
  onProgress?: (percent: number) => void,
): Promise<StoredClothingAsset> {
  return new Promise((resolve, reject) => {
    const params = new URLSearchParams({
      filename: file.name,
      name: meta.name,
      category: meta.category,
      meshCount: String(meta.meshCount),
      triangleCount: String(meta.triangleCount),
      hasUVs: String(meta.hasUVs),
      hasTextures: String(meta.hasTextures),
    });

    const xhr = new XMLHttpRequest();
    xhr.open('POST', `/api/admin/uploads?${params.toString()}`);
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && onProgress) {
        onProgress(Math.min(100, Math.round((ev.loaded / ev.total) * 100)));
      }
    };

    xhr.onload = () => {
      try {
        const parsed = JSON.parse(xhr.responseText || '{}') as {
          asset?: StoredClothingAsset;
          error?: string;
        };
        if (xhr.status >= 200 && xhr.status < 300 && parsed.asset) {
          resolve(parsed.asset);
        } else {
          reject(new Error(parsed.error || `Upload failed (${xhr.status})`));
        }
      } catch {
        reject(new Error(`Upload failed (${xhr.status})`));
      }
    };
    xhr.onerror = () => reject(new Error('Network error while uploading GLB file.'));
    xhr.send(file);
  });
}

export async function uploadAssetThumbnail(
  token: string,
  assetId: string,
  dataUrl: string,
): Promise<StoredClothingAsset> {
  const res = await fetch(`/api/admin/uploads/${encodeURIComponent(assetId)}/thumbnail`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders(token),
    },
    body: JSON.stringify({ dataUrl }),
  });
  const data = await parseJsonOrThrow<{ asset: StoredClothingAsset }>(res);
  return data.asset;
}

export async function updateAdminAsset(
  token: string,
  assetId: string,
  patch: { name?: string; category?: GarmentCategory },
): Promise<StoredClothingAsset> {
  const res = await fetch(`/api/admin/uploads/${encodeURIComponent(assetId)}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders(token),
    },
    body: JSON.stringify(patch),
  });
  const data = await parseJsonOrThrow<{ asset: StoredClothingAsset }>(res);
  return data.asset;
}

export async function publishAdminAssets(
  token: string,
  ids?: string[],
): Promise<{ publishedCount: number; published: StoredClothingAsset[] }> {
  const res = await fetch('/api/admin/publish', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders(token),
    },
    body: JSON.stringify(ids ? { ids } : {}),
  });
  return parseJsonOrThrow(res);
}

export async function deleteAdminAsset(token: string, assetId: string): Promise<void> {
  const res = await fetch(`/api/admin/uploads/${encodeURIComponent(assetId)}`, {
    method: 'DELETE',
    headers: authHeaders(token),
  });
  await parseJsonOrThrow(res);
}

export async function fetchGlbArrayBuffer(
  url: string,
  token: string | null = null,
): Promise<ArrayBuffer> {
  const res = await fetch(url, { headers: authHeaders(token) });
  if (!res.ok) {
    throw new Error(`Failed to fetch GLB model (${res.status})`);
  }
  return res.arrayBuffer();
}

export function triggerUrlDownload(url: string, filename: string): void {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

/**
 * Renders a crisp studio-lit 360x360 PNG thumbnail for any loaded Three.js GLB Group.
 */
export function renderGlbGroupThumbnail(group: THREE.Group): string {
  if (typeof document === 'undefined') return '';
  const size = 360;
  let renderer: THREE.WebGLRenderer | null = null;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
    });
    renderer.setSize(size, size, false);
    renderer.setPixelRatio(1);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    const scene = new THREE.Scene();
    const previewGroup = group.clone(true);

    // Frame nicely
    const box = new THREE.Box3().setFromObject(previewGroup);
    const sz = new THREE.Vector3();
    const ctr = new THREE.Vector3();
    box.getSize(sz);
    box.getCenter(ctr);
    const maxDim = Math.max(sz.x, sz.y, sz.z, 0.01);
    const scale = 1.6 / maxDim;
    previewGroup.scale.multiplyScalar(scale);
    previewGroup.position.sub(ctr.multiplyScalar(scale));
    scene.add(previewGroup);

    const cam = new THREE.PerspectiveCamera(34, 1, 0.05, 50);
    cam.position.set(0.45, 0.35, 3.15);
    cam.lookAt(0, 0, 0);

    scene.add(new THREE.HemisphereLight('#E2DCFF', '#141024', 1.15));
    const key = new THREE.DirectionalLight('#FFF8F0', 2.4);
    key.position.set(2.4, 3.4, 3.6);
    scene.add(key);
    const fill = new THREE.DirectionalLight('#C8B6FF', 1.0);
    fill.position.set(-2.5, 1.5, 2.2);
    scene.add(fill);
    const rim = new THREE.DirectionalLight('#A855F7', 2.1);
    rim.position.set(0, 2.2, -3.2);
    scene.add(rim);

    renderer.setClearColor('#171329', 1);
    renderer.render(scene, cam);
    return canvas.toDataURL('image/png');
  } catch {
    return '';
  } finally {
    if (renderer) {
      renderer.dispose();
      renderer.forceContextLoss();
    }
  }
}

/**
 * Converts any procedural Template design into a real downloadable .glb file directly from Templates.
 */
export async function exportPresetTemplateToGLB(
  design: GarmentDesignState,
): Promise<{ sizeBytes: number; filename: string }> {
  const root = new THREE.Group();
  root.name = design.name;
  const p = design.parts;
  const t = design.tailoring;

  const mkMat = (cfg: typeof p.body) =>
    new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      map: getPatternAlbedoTexture(cfg.materialType, cfg.color, cfg.pattern, cfg.patternColor, 1024),
      roughness: cfg.roughness,
      metalness: cfg.metalness,
      side: THREE.DoubleSide,
    });

  const bodyMat = mkMat(p.body);
  const sleeveMat = mkMat(p.sleeves);
  const trimMat = mkMat(p.trim);
  const hoodMat = mkMat(p.hood);
  const pocketMat = mkMat(p.pockets);
  const hwMat = mkMat(p.hardware);
  const stripeMat = mkMat(p.stripe);

  const createdMats = [bodyMat, sleeveMat, trimMat, hoodMat, pocketMat, hwMat, stripeMat];
  const createdGeoms: THREE.BufferGeometry[] = [];
  const addPart = (name: string, geom: THREE.BufferGeometry, mat: THREE.Material, pos?: [number, number, number]) => {
    createdGeoms.push(geom);
    const m = new THREE.Mesh(geom, mat);
    m.name = name;
    if (pos) m.position.set(...pos);
    root.add(m);
  };

  if (design.category === 'jacket' || design.category === 'hoodie' || design.category === 'tshirt') {
    const isTee = design.category === 'tshirt';
    const openFront = design.category === 'jacket' && t.showInnerLayer;
    addPart('Torso', createLoftedTorsoGeometry({ width: t.width, length: t.length, openFront, isTee }), bodyMat);
    if (!isTee) addPart('Hem', createRibbedHemGeometry(t.width, t.length, t.ribThickness, openFront), trimMat);
    if (openFront) {
      addPart('Placket_L', createPlacketGeometry(-1, t.width, t.length), trimMat);
      addPart('Placket_R', createPlacketGeometry(1, t.width, t.length), trimMat);
    }
    if (t.sleeveLength > 0.05) {
      const slL = createSculptedSleeve(
        -1,
        t.width,
        t.length,
        t.sleeveLength,
        t.sleeveVolume,
        t.ribThickness,
        isTee || t.sleeveLength < 0.55,
      );
      const slR = createSculptedSleeve(
        1,
        t.width,
        t.length,
        t.sleeveLength,
        t.sleeveVolume,
        t.ribThickness,
        isTee || t.sleeveLength < 0.55,
      );
      addPart('Sleeve_L', slL.sleeveGeom, sleeveMat);
      addPart('Sleeve_R', slR.sleeveGeom, sleeveMat);
      if (!isTee) {
        addPart('Cuff_L', slL.cuffGeom, trimMat);
        addPart('Cuff_R', slR.cuffGeom, trimMat);
      }
      slL.stripeGeom.dispose();
      slL.decalGeom.dispose();
      slL.seamGeom.dispose();
      slR.stripeGeom.dispose();
      slR.decalGeom.dispose();
      slR.seamGeom.dispose();
    }
    if (t.collarStyle === 'hood') addPart('Hood', createSculptedHoodGeometry(t.collarScale), hoodMat);
    else if (t.collarStyle === 'open') addPart('Collar_Lapel', createFoldedLapelCollarGeometry(t.width, t.length, t.collarScale, openFront), hoodMat);
    else addPart('Collar', createFittedCollarGeometry(t.width, t.length, t.collarScale, isTee, t.collarStyle, openFront), hoodMat);

    if (t.pocketStyle === 'kangaroo') addPart('Kangaroo_Pocket', createKangarooPocketGeometry(t.width, t.length), pocketMat);
    else if (t.pocketStyle === 'welt') {
      addPart('Pocket_L', createWeltPocketGeometry(-1, t.width, t.length), pocketMat);
      addPart('Pocket_R', createWeltPocketGeometry(1, t.width, t.length), pocketMat);
    } else if (t.pocketStyle === 'chest' || t.pocketStyle === 'cargo') {
      const cpL = createCurvedTorsoPocketGeometry(-1, t.width, t.length, 0.52, 0.72, 0.44, 0.21, 0.024);
      const cpR = createCurvedTorsoPocketGeometry(1, t.width, t.length, 0.52, 0.72, 0.44, 0.21, 0.024);
      addPart('Chest_Pocket_L', cpL.bodyGeom, pocketMat);
      addPart('Chest_Pocket_Flap_L', cpL.flapGeom, trimMat);
      addPart('Chest_Pocket_R', cpR.bodyGeom, pocketMat);
      addPart('Chest_Pocket_Flap_R', cpR.flapGeom, trimMat);
    }
    if (t.closureStyle === 'zipper' || t.closureStyle === 'halfzip') {
      const zip = createZipperAssemblyGeometry(t.width, t.length, t.closureStyle === 'halfzip');
      addPart('Zipper', zip.tapeGeom, hwMat);
    }
  } else if (design.category === 'pants' || design.category === 'shorts') {
    const isShort = design.category === 'shorts';
    const ps = t.pantsStyle ?? 'cargo';
    addPart('Pelvis', createSculptedPelvisGeometry(t.width, t.length, isShort, ps), bodyMat);
    addPart('Leg_L', createTrouserLegGeometry(-1, t.width, t.length, isShort, ps), bodyMat);
    addPart('Leg_R', createTrouserLegGeometry(1, t.width, t.length, isShort, ps), bodyMat);
    if (!isShort && t.pocketStyle === 'cargo') {
      const cgL = createPantsCargoPocketGeometry(-1, t.width, t.length, false);
      const cgR = createPantsCargoPocketGeometry(1, t.width, t.length, false);
      addPart('Cargo_L', cgL.pocketGeom, pocketMat);
      addPart('Cargo_Flap_L', cgL.flapGeom, trimMat);
      addPart('Cargo_R', cgR.pocketGeom, pocketMat);
      addPart('Cargo_Flap_R', cgR.flapGeom, trimMat);
    }
  } else if (design.category === 'shoes') {
    const snk = createSculptedSneakerGeometries(1);
    addPart('Upper', snk.upperGeom, bodyMat);
    addPart('Outsole', snk.outsoleGeom, trimMat);
    addPart('Collar', snk.collarGeom, sleeveMat);
    addPart('Tongue', snk.tongueGeom, hoodMat);
    snk.laceGeoms.forEach((lg, idx) => addPart(`Lace_${idx + 1}`, lg, stripeMat));
  } else if (design.category === 'gloves') {
    const glv = createSculptedGloveGeometries(1);
    addPart('Palm', glv.palmGeom, bodyMat);
    glv.fingerGeoms.forEach((fg, idx) => addPart(`Finger_${idx + 1}`, fg, bodyMat));
    addPart('Thumb', glv.thumbGeom, bodyMat);
    addPart('Knuckle', glv.knuckleGeom, trimMat);
    addPart('Cuff', glv.cuffGeom, sleeveMat);
  } else if (design.category === 'hat') {
    addPart('Crown', new THREE.SphereGeometry(0.55, 28, 20, 0, Math.PI * 2, 0, Math.PI * 0.54), bodyMat);
    if (t.hatStyle !== 'beanie') addPart('Brim', createCapBrimGeometry(), sleeveMat);
  } else {
    addPart('Body', createBeveledBoxGeometry(0.95, 0.72, 0.28, 0.08), bodyMat);
  }

  try {
    return await exportGarmentToGLTF(root, {
      format: 'glb',
      filename: design.name,
      embedImages: true,
      maxTextureSize: 1024,
    });
  } finally {
    createdGeoms.forEach((g) => g.dispose());
    createdMats.forEach((m) => {
      m.map?.dispose();
      m.dispose();
    });
  }
}
