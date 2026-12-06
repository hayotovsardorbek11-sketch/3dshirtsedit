import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { createServer as createViteServer } from 'vite';
import {
  createBeltLoopsGeometry,
  createFittedCollarGeometry,
  createFlyPlacketGeometry,
  createHoodDrawcordsGeometry,
  createKangarooPocketGeometry,
  createLoftedTorsoGeometry,
  createLowerCuffGeometry,
  createNeckWellGeometry,
  createPantsCargoPocketGeometry,
  createRibbedHemGeometry,
  createSculptedHoodPairGeometry,
  createSculptedPelvisGeometry,
  createSculptedSleeve,
  createSculptedSneakerGeometries,
  createTrouserLegGeometry,
  createWaistbandAndLiningGeometry,
  createZipperAssemblyGeometry,
  evalTorsoPoint,
} from './src/three/garmentGeometries.ts';

type GarmentCategory =
  | 'jacket'
  | 'hoodie'
  | 'tshirt'
  | 'pants'
  | 'shorts'
  | 'shoes'
  | 'hat'
  | 'gloves'
  | 'accessory';

interface StoredClothingAsset {
  id: string;
  name: string;
  category: GarmentCategory;
  format: 'glb' | 'gltf';
  filename: string;
  fileHash: string;
  fileSize: number;
  modelUrl: string;
  thumbnailUrl: string;
  status: 'draft' | 'published';
  source: 'admin-upload' | 'studio-seed';
  meshCount: number;
  triangleCount: number;
  hasUVs: boolean;
  hasTextures: boolean;
  createdAt: string;
  publishedAt: string | null;
}

interface AdminCredential {
  salt: string;
  hash: string;
  createdAt: string;
}

interface AssetDatabase {
  adminCredential?: AdminCredential;
  assets: StoredClothingAsset[];
}

const VALID_CATEGORIES = new Set<GarmentCategory>([
  'jacket',
  'hoodie',
  'tshirt',
  'pants',
  'shorts',
  'shoes',
  'hat',
  'gloves',
  'accessory',
]);

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const GLB_DIR = path.resolve(DATA_DIR, 'glb');
const THUMB_DIR = path.resolve(DATA_DIR, 'thumbnails');
const DB_PATH = path.resolve(DATA_DIR, 'assets.json');
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const SESSION_TTL_MS = 1000 * 60 * 60 * 24;

function ensureDirs() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(GLB_DIR, { recursive: true });
  fs.mkdirSync(THUMB_DIR, { recursive: true });
}

function resolveSafePath(baseDir: string, leafName: string): string | null {
  const safe = path.basename(leafName);
  if (!safe || safe === '.' || safe === '..') return null;
  const target = path.resolve(baseDir, safe);
  if (!target.startsWith(baseDir + path.sep)) return null;
  return target;
}

function isValidAssetId(id: string): boolean {
  return /^[a-z0-9-]{4,64}$/.test(id);
}

function sanitizeCategory(raw: unknown): GarmentCategory {
  if (typeof raw === 'string' && VALID_CATEGORIES.has(raw as GarmentCategory)) {
    return raw as GarmentCategory;
  }
  return 'jacket';
}

function sanitizeName(raw: unknown, fallback = 'Untitled Clothing'): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(/[\r\n\t<>]/g, ' ').trim().slice(0, 80);
  return cleaned || fallback;
}

function sanitizeFilename(raw: unknown, format: 'glb' | 'gltf'): string {
  const base =
    typeof raw === 'string'
      ? path.basename(raw).replace(/[^a-zA-Z0-9._-]+/g, '-').slice(0, 96)
      : '';
  if (base && (base.toLowerCase().endsWith('.glb') || base.toLowerCase().endsWith('.gltf'))) {
    return base;
  }
  return `garment-${Date.now()}.${format}`;
}

function loadDb(): AssetDatabase {
  ensureDirs();
  if (!fs.existsSync(DB_PATH)) {
    return { assets: [] };
  }
  try {
    const raw = fs.readFileSync(DB_PATH, 'utf8');
    const parsed = JSON.parse(raw) as AssetDatabase;
    return {
      adminCredential: parsed.adminCredential,
      assets: Array.isArray(parsed.assets) ? parsed.assets : [],
    };
  } catch {
    return { assets: [] };
  }
}

function saveDb(db: AssetDatabase): void {
  ensureDirs();
  const tmpPath = `${DB_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpPath, DB_PATH);
}

function hashSha256(buf: Buffer): string {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function hashPasswordScrypt(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function timingSafeMatchStrings(a: string, b: string): boolean {
  const d1 = crypto.createHash('sha256').update(a).digest();
  const d2 = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(d1, d2);
}

function signAdminToken(): string {
  const payload = Buffer.from(
    JSON.stringify({ role: 'admin', exp: Date.now() + SESSION_TTL_MS }),
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyAdminToken(token: string | undefined): boolean {
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  if (sig.length !== expected.length) return false;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return false;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      role?: string;
      exp?: number;
    };
    return data.role === 'admin' && typeof data.exp === 'number' && data.exp > Date.now();
  } catch {
    return false;
  }
}

function getBearerToken(req: Request): string | undefined {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return undefined;
  return header.slice(7).trim();
}

function isRequestAdmin(req: Request): boolean {
  return verifyAdminToken(getBearerToken(req));
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!isRequestAdmin(req)) {
    res.status(401).json({ error: 'Administrator sign-in required for this operation.' });
    return;
  }
  next();
}

function validateModelBuffer(
  buf: Buffer,
  filename: string,
): { ok: true; format: 'glb' | 'gltf' } | { ok: false; error: string } {
  if (!buf || buf.byteLength < 16) {
    return { ok: false, error: 'Uploaded file is empty or too small to be a valid 3D model.' };
  }
  const lower = filename.toLowerCase();
  const isGlbMagic = buf.byteLength >= 12 && buf.readUInt32LE(0) === 0x46546c67;

  if (lower.endsWith('.glb') || isGlbMagic) {
    if (!isGlbMagic) {
      return { ok: false, error: 'Invalid GLB file header. Expected binary glTF 2.0 container.' };
    }
    const version = buf.readUInt32LE(4);
    const declaredLength = buf.readUInt32LE(8);
    if (version !== 2 || declaredLength < 12 || declaredLength > buf.byteLength) {
      return { ok: false, error: 'Corrupted or unsupported GLB version (requires glTF 2.0).' };
    }
    return { ok: true, format: 'glb' };
  }

  if (lower.endsWith('.gltf')) {
    try {
      const parsed = JSON.parse(buf.toString('utf8')) as { asset?: { version?: string } };
      if (!parsed || typeof parsed !== 'object' || !parsed.asset?.version) {
        return { ok: false, error: 'Invalid GLTF JSON: missing asset metadata.' };
      }
      return { ok: true, format: 'gltf' };
    } catch {
      return { ok: false, error: 'Invalid GLTF file: malformed JSON.' };
    }
  }

  return { ok: false, error: 'Only .glb and .gltf 3D clothing files are supported.' };
}

async function exportThreeGroupToGlbBuffer(group: THREE.Group): Promise<Buffer> {
  if (typeof globalThis.FileReader === 'undefined') {
    class NodeBlobFileReader {
      result: ArrayBuffer | null = null;
      onloadend: (() => void) | null = null;
      onload: (() => void) | null = null;
      onerror: ((err: unknown) => void) | null = null;
      readAsArrayBuffer(blob: Blob) {
        blob
          .arrayBuffer()
          .then((ab) => {
            this.result = ab;
            this.onload?.();
            this.onloadend?.();
          })
          .catch((err) => {
            this.onerror?.(err);
            this.onloadend?.();
          });
      }
      readAsDataURL(blob: Blob) {
        blob
          .arrayBuffer()
          .then((ab) => {
            const b64 = Buffer.from(ab).toString('base64');
            this.result = `data:${blob.type || 'application/octet-stream'};base64,${b64}` as unknown as ArrayBuffer;
            this.onload?.();
            this.onloadend?.();
          })
          .catch((err) => {
            this.onerror?.(err);
            this.onloadend?.();
          });
      }
    }
    (globalThis as unknown as { FileReader: unknown }).FileReader = NodeBlobFileReader;
  }

  const exporter = new GLTFExporter();
  const ab = await new Promise<ArrayBuffer>((resolve, reject) => {
    exporter.parse(
      group,
      (result) => {
        if (result instanceof ArrayBuffer) {
          resolve(result);
        } else {
          reject(new Error('Expected binary ArrayBuffer from GLTFExporter'));
        }
      },
      (err) => reject(err instanceof Error ? err : new Error(String(err))),
      { binary: true, embedImages: false },
    );
  });
  return Buffer.from(ab);
}

function countGroupStats(group: THREE.Object3D): { meshCount: number; triangleCount: number } {
  let meshCount = 0;
  let triangleCount = 0;
  group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    meshCount++;
    const idx = mesh.geometry.index;
    const pos = mesh.geometry.getAttribute('position');
    if (idx) triangleCount += Math.floor(idx.count / 3);
    else if (pos) triangleCount += Math.floor(pos.count / 3);
  });
  return { meshCount, triangleCount };
}

async function seedStarterAssetsIfFirstRun(): Promise<void> {
  ensureDirs();
  const hasDb = fs.existsSync(DB_PATH);
  const db: AssetDatabase = hasDb ? loadDb() : { assets: [] };

  const makeMat = (color: string, roughness: number, metalness = 0) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness });

  // 1. Sculpted Heavyweight Hoodie GLB
  const buildHoodie = () => {
    const g = new THREE.Group();
    const bodyM = makeMat('#1A1826', 0.88);
    const trimM = makeMat('#13111C', 0.92);
    const innerM = makeMat('#0E0C17', 0.94);
    const cordM = makeMat('#D1D5DB', 0.65);

    const torso = new THREE.Mesh(
      createLoftedTorsoGeometry({
        width: 1.08,
        length: 1.02,
        openFront: false,
        isTee: false,
        upperStyle: 'hoodie',
      }),
      bodyM,
    );
    torso.name = 'Hoodie_Torso';
    const neck = new THREE.Mesh(
      createNeckWellGeometry(1.08, 1.02, false, 'hoodie', false),
      innerM,
    );
    neck.name = 'Hoodie_Neck_Well';
    const hem = new THREE.Mesh(
      createRibbedHemGeometry(1.08, 1.02, 1.0, false, 'hoodie'),
      trimM,
    );
    hem.name = 'Hoodie_Hem';
    const hoodAnchorY =
      evalTorsoPoint(1.0, Math.PI * 0.5, 1.08, 1.02, false, 0, 'hoodie').y + 0.008;
    const hoodPair = createSculptedHoodPairGeometry(1.04);
    const hoodOuter = new THREE.Mesh(hoodPair.outerGeom, bodyM);
    hoodOuter.position.set(0, hoodAnchorY, -0.01);
    hoodOuter.name = 'Hoodie_Hood';
    const hoodInner = new THREE.Mesh(hoodPair.innerGeom, innerM);
    hoodInner.position.set(0, hoodAnchorY, -0.01);
    hoodInner.name = 'Hoodie_Hood_Lining';
    const pocket = new THREE.Mesh(createKangarooPocketGeometry(1.08, 1.02), bodyM);
    pocket.name = 'Hoodie_Pocket';
    const slLRes = createSculptedSleeve(-1, 1.08, 1.02, 1.02, 1.06, 1.0, false, 'hoodie');
    const slRRes = createSculptedSleeve(1, 1.08, 1.02, 1.02, 1.06, 1.0, false, 'hoodie');
    const slL = new THREE.Mesh(slLRes.sleeveGeom, bodyM);
    slL.name = 'Hoodie_Sleeve_L';
    const slR = new THREE.Mesh(slRRes.sleeveGeom, bodyM);
    slR.name = 'Hoodie_Sleeve_R';
    const cuffL = new THREE.Mesh(slLRes.cuffGeom, trimM);
    cuffL.name = 'Hoodie_Cuff_L';
    const cuffR = new THREE.Mesh(slRRes.cuffGeom, trimM);
    cuffR.name = 'Hoodie_Cuff_R';
    const cords = createHoodDrawcordsGeometry(1.08, 1.02, 'hoodie');
    const cordL = new THREE.Mesh(cords.cordL, cordM);
    cordL.name = 'Hoodie_Drawcord_L';
    const cordR = new THREE.Mesh(cords.cordR, cordM);
    cordR.name = 'Hoodie_Drawcord_R';
    g.add(torso, neck, hem, hoodOuter, hoodInner, pocket, slL, slR, cuffL, cuffR, cordL, cordR);
    return g;
  };

  // 2. Sculpted Varsity Bomber Jacket GLB
  const buildVarsity = () => {
    const g = new THREE.Group();
    const woolM = makeMat('#161420', 0.9);
    const leatherM = makeMat('#EDEBE4', 0.38, 0.05);
    const metalM = makeMat('#CBD5E1', 0.22, 0.92);

    const torso = new THREE.Mesh(
      createLoftedTorsoGeometry({
        width: 1.06,
        length: 0.98,
        openFront: true,
        isTee: false,
        upperStyle: 'bomber',
      }),
      woolM,
    );
    torso.name = 'Varsity_Body';
    const hem = new THREE.Mesh(
      createRibbedHemGeometry(1.06, 0.98, 1.0, true, 'bomber'),
      woolM,
    );
    hem.name = 'Varsity_Rib_Hem';
    const collar = new THREE.Mesh(
      createFittedCollarGeometry(1.06, 0.98, 1.0, false, 'stand', true, 'bomber'),
      woolM,
    );
    collar.name = 'Varsity_Collar';
    const slLRes = createSculptedSleeve(-1, 1.06, 0.98, 1.0, 1.04, 1.0, false, 'bomber');
    const slRRes = createSculptedSleeve(1, 1.06, 0.98, 1.0, 1.04, 1.0, false, 'bomber');
    const slL = new THREE.Mesh(slLRes.sleeveGeom, leatherM);
    slL.name = 'Varsity_Sleeve_L';
    const slR = new THREE.Mesh(slRRes.sleeveGeom, leatherM);
    slR.name = 'Varsity_Sleeve_R';
    const cuffL = new THREE.Mesh(slLRes.cuffGeom, woolM);
    cuffL.name = 'Varsity_Cuff_L';
    const cuffR = new THREE.Mesh(slRRes.cuffGeom, woolM);
    cuffR.name = 'Varsity_Cuff_R';
    const zipData = createZipperAssemblyGeometry(1.06, 0.98, false, 'bomber');
    const zip = new THREE.Mesh(zipData.tapeGeom, metalM);
    zip.name = 'Varsity_Hardware';
    g.add(torso, hem, collar, slL, slR, cuffL, cuffR, zip);
    return g;
  };

  // 3. Sculpted Oversized T-Shirt GLB
  const buildTee = () => {
    const g = new THREE.Group();
    const teeM = makeMat('#242038', 0.86);
    const collarM = makeMat('#1C182C', 0.9);
    const innerM = makeMat('#120F1F', 0.92);
    const torso = new THREE.Mesh(
      createLoftedTorsoGeometry({
        width: 1.08,
        length: 1.04,
        openFront: false,
        isTee: true,
        upperStyle: 'oversized',
      }),
      teeM,
    );
    torso.name = 'Tee_Body';
    const neck = new THREE.Mesh(
      createNeckWellGeometry(1.08, 1.04, true, 'oversized', false),
      innerM,
    );
    neck.name = 'Tee_Neck_Well';
    const collar = new THREE.Mesh(
      createFittedCollarGeometry(1.08, 1.04, 1.0, true, 'crew', false, 'oversized'),
      collarM,
    );
    collar.name = 'Tee_Collar';
    const slLRes = createSculptedSleeve(-1, 1.08, 1.04, 0.45, 1.08, 1.0, true, 'oversized');
    const slRRes = createSculptedSleeve(1, 1.08, 1.04, 0.45, 1.08, 1.0, true, 'oversized');
    const slL = new THREE.Mesh(slLRes.sleeveGeom, teeM);
    slL.name = 'Tee_Sleeve_L';
    const slR = new THREE.Mesh(slRRes.sleeveGeom, teeM);
    slR.name = 'Tee_Sleeve_R';
    g.add(torso, neck, collar, slL, slR);
    return g;
  };

  // 4. Tactical Cargo Pants GLB
  const buildPants = () => {
    const g = new THREE.Group();
    const canvasM = makeMat('#2B2838', 0.9);
    const trimM = makeMat('#1D1A28', 0.92);
    const innerM = makeMat('#110F19', 0.95);
    const pocketM = makeMat('#23202E', 0.92);
    const pelvis = new THREE.Mesh(createSculptedPelvisGeometry(1.02, 1.0, false, 'cargo'), canvasM);
    pelvis.name = 'Cargo_Pelvis';
    const waist = createWaistbandAndLiningGeometry(1.02, 1.0, 1.0, false, 'cargo');
    const waistband = new THREE.Mesh(waist.waistbandGeom, trimM);
    waistband.name = 'Cargo_Waistband';
    const waistInner = new THREE.Mesh(waist.innerCavityGeom, innerM);
    waistInner.name = 'Cargo_Waist_Inner';
    const fly = createFlyPlacketGeometry(1.02, 1.0, false, 'cargo');
    const flyMesh = new THREE.Mesh(fly.flyGeom, canvasM);
    flyMesh.name = 'Cargo_Fly';
    const legL = new THREE.Mesh(createTrouserLegGeometry(-1, 1.02, 1.0, false, 'cargo'), canvasM);
    legL.name = 'Cargo_Leg_L';
    const legR = new THREE.Mesh(createTrouserLegGeometry(1, 1.02, 1.0, false, 'cargo'), canvasM);
    legR.name = 'Cargo_Leg_R';
    const cuffL = new THREE.Mesh(createLowerCuffGeometry(-1, 1.02, 1.0, 1.0, false, 'cargo'), trimM);
    cuffL.name = 'Cargo_Cuff_L';
    const cuffR = new THREE.Mesh(createLowerCuffGeometry(1, 1.02, 1.0, 1.0, false, 'cargo'), trimM);
    cuffR.name = 'Cargo_Cuff_R';
    const pkLData = createPantsCargoPocketGeometry(-1, 1.02, 1.0, false);
    const pkL = new THREE.Mesh(pkLData.pocketGeom, pocketM);
    pkL.name = 'Cargo_Pocket_L';
    const pkRData = createPantsCargoPocketGeometry(1, 1.02, 1.0, false);
    const pkR = new THREE.Mesh(pkRData.pocketGeom, pocketM);
    pkR.name = 'Cargo_Pocket_R';
    g.add(pelvis, waistband, waistInner, flyMesh, legL, legR, cuffL, cuffR, pkL, pkR);
    createBeltLoopsGeometry(1.02, 1.0, 1.0, false, 'cargo').forEach((bg, bi) => {
      const lm = new THREE.Mesh(bg, canvasM);
      lm.name = `Cargo_BeltLoop_${bi + 1}`;
      g.add(lm);
    });
    return g;
  };

  // 5. High-Top Street Sneaker GLB
  const buildSneaker = () => {
    const g = new THREE.Group();
    const snk = createSculptedSneakerGeometries(1);
    const upperM = makeMat('#1D1A2B', 0.44);
    const soleM = makeMat('#F1F0F5', 0.72);
    const accentM = makeMat('#782BFF', 0.45);
    const innerM = makeMat('#110E1C', 0.92);
    const upper = new THREE.Mesh(snk.upperGeom, upperM);
    upper.name = 'Sneaker_Upper';
    const sole = new THREE.Mesh(snk.outsoleGeom, soleM);
    sole.name = 'Sneaker_Outsole';
    const midsole = new THREE.Mesh(snk.midsoleGeom, soleM);
    midsole.name = 'Sneaker_Midsole';
    const heelCounter = new THREE.Mesh(snk.heelCounterGeom, accentM);
    heelCounter.name = 'Sneaker_Heel_Counter';
    const eyestay = new THREE.Mesh(snk.eyestayGeom, upperM);
    eyestay.name = 'Sneaker_Eyestay';
    const collar = new THREE.Mesh(snk.collarGeom, accentM);
    collar.name = 'Sneaker_Collar';
    const lining = new THREE.Mesh(snk.collarLiningGeom, innerM);
    lining.name = 'Sneaker_Sockliner';
    const tongue = new THREE.Mesh(snk.tongueGeom, upperM);
    tongue.name = 'Sneaker_Tongue';
    const swoop = new THREE.Mesh(snk.swoopGeom, accentM);
    swoop.name = 'Sneaker_Swoop';
    g.add(upper, sole, midsole, heelCounter, eyestay, collar, lining, tongue, swoop);
    snk.laceGeoms.forEach((lg, idx) => {
      const lace = new THREE.Mesh(lg, soleM);
      lace.name = `Sneaker_Lace_${idx + 1}`;
      g.add(lace);
    });
    return g;
  };

  const seeds: {
    id: string;
    name: string;
    category: GarmentCategory;
    build: () => THREE.Group;
  }[] = [
    { id: 'asset-studio-hoodie', name: 'Studio Heavyweight Hoodie GLB', category: 'hoodie', build: buildHoodie },
    { id: 'asset-studio-varsity', name: 'Varsity Bomber Jacket GLB', category: 'jacket', build: buildVarsity },
    { id: 'asset-studio-tee', name: 'Boxy Streetwear Tee GLB', category: 'tshirt', build: buildTee },
    { id: 'asset-studio-cargo', name: 'Tactical Cargo Pants GLB', category: 'pants', build: buildPants },
    { id: 'asset-studio-sneaker', name: 'Cyber High-Top Sneaker GLB', category: 'shoes', build: buildSneaker },
  ];

  const now = new Date().toISOString();
  let mutated = !hasDb;

  for (const s of seeds) {
    try {
      const existing = db.assets.find((a) => a.id === s.id);
      if (hasDb && (!existing || existing.source !== 'studio-seed')) {
        continue;
      }
      const grp = s.build();
      const buf = await exportThreeGroupToGlbBuffer(grp);
      const nextHash = hashSha256(buf);
      const stats = countGroupStats(grp);
      const filePath = resolveSafePath(GLB_DIR, `${s.id}.glb`);
      if (!filePath) continue;

      if (!existing) {
        fs.writeFileSync(filePath, buf);
        db.assets.push({
          id: s.id,
          name: s.name,
          category: s.category,
          format: 'glb',
          filename: `${s.id}.glb`,
          fileHash: nextHash,
          fileSize: buf.byteLength,
          modelUrl: `/api/assets/${s.id}/model`,
          thumbnailUrl: '',
          status: 'published',
          source: 'studio-seed',
          meshCount: stats.meshCount,
          triangleCount: stats.triangleCount,
          hasUVs: true,
          hasTextures: false,
          createdAt: now,
          publishedAt: now,
        });
        mutated = true;
      } else if (existing.fileHash !== nextHash) {
        // Safely refresh only studio-seed binary mesh; never touch admin-upload entries
        fs.writeFileSync(filePath, buf);
        existing.fileHash = nextHash;
        existing.fileSize = buf.byteLength;
        existing.meshCount = stats.meshCount;
        existing.triangleCount = stats.triangleCount;
        mutated = true;
      }
    } catch (err) {
      console.warn(`Starter GLB seed skipped (${s.id}):`, err);
    }
  }

  if (mutated) {
    saveDb(db);
  }
}

async function startServer() {
  await seedStarterAssetsIfFirstRun();

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '10mb' }));

  // ----------------------------- AUTH ROUTES -----------------------------
  app.get('/api/auth/status', (req: Request, res: Response) => {
    const db = loadDb();
    const envPass = process.env.ADMIN_PASSCODE?.trim() ?? '';
    const usesEnvPasscode = envPass.length > 0;
    const needsSetup = !usesEnvPasscode && !db.adminCredential;
    res.json({
      isAdmin: isRequestAdmin(req),
      needsSetup,
      usesEnvPasscode,
    });
  });

  app.post('/api/auth/setup', (req: Request, res: Response) => {
    const db = loadDb();
    const envPass = process.env.ADMIN_PASSCODE?.trim() ?? '';
    if (envPass.length > 0 || db.adminCredential) {
      res.status(403).json({ error: 'Administrator password is already configured.' });
      return;
    }
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Password must be between 6 and 128 characters.' });
      return;
    }
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = hashPasswordScrypt(password, salt);
    db.adminCredential = {
      salt,
      hash,
      createdAt: new Date().toISOString(),
    };
    saveDb(db);
    const token = signAdminToken();
    res.status(201).json({ token, isAdmin: true });
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    const db = loadDb();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!password) {
      res.status(400).json({ error: 'Password is required.' });
      return;
    }

    const envPass = process.env.ADMIN_PASSCODE?.trim() ?? '';
    let valid = false;
    if (envPass.length > 0) {
      valid = timingSafeMatchStrings(password, envPass);
    } else if (db.adminCredential) {
      const candidate = hashPasswordScrypt(password, db.adminCredential.salt);
      valid = timingSafeMatchStrings(candidate, db.adminCredential.hash);
    }

    if (!valid) {
      res.status(401).json({ error: 'Invalid administrator password.' });
      return;
    }
    const token = signAdminToken();
    res.json({ token, isAdmin: true });
  });

  app.post('/api/auth/logout', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  // ---------------------------- PUBLIC ASSETS ----------------------------
  app.get('/api/assets', (_req: Request, res: Response) => {
    const db = loadDb();
    const published = db.assets
      .filter((a) => a.status === 'published')
      .sort((a, b) => (b.publishedAt || b.createdAt).localeCompare(a.publishedAt || a.createdAt));
    res.json({ assets: published });
  });

  app.get('/api/assets/:id/model', (req: Request, res: Response) => {
    const id = String(req.params.id ?? '');
    if (!isValidAssetId(id)) {
      res.status(400).json({ error: 'Invalid asset id.' });
      return;
    }
    const db = loadDb();
    const asset = db.assets.find((a) => a.id === id);
    if (!asset) {
      res.status(404).json({ error: 'Asset not found.' });
      return;
    }
    if (asset.status !== 'published' && !isRequestAdmin(req)) {
      res.status(403).json({ error: 'This GLB asset is private.' });
      return;
    }
    const filePath = resolveSafePath(GLB_DIR, `${asset.id}.${asset.format}`);
    if (!filePath || !fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Stored GLB file not found.' });
      return;
    }
    res.setHeader(
      'Content-Type',
      asset.format === 'glb' ? 'model/gltf-binary' : 'model/gltf+json',
    );
    res.setHeader('Content-Disposition', `inline; filename="${asset.filename}"`);
    res.sendFile(filePath);
  });

  app.get('/api/assets/:id/thumbnail', (req: Request, res: Response) => {
    const id = String(req.params.id ?? '');
    if (!isValidAssetId(id)) {
      res.status(400).json({ error: 'Invalid asset id.' });
      return;
    }
    const db = loadDb();
    const asset = db.assets.find((a) => a.id === id);
    if (!asset) {
      res.status(404).json({ error: 'Asset not found.' });
      return;
    }
    if (asset.status !== 'published' && !isRequestAdmin(req)) {
      res.status(403).json({ error: 'Thumbnail access restricted.' });
      return;
    }
    const thumbPath = resolveSafePath(THUMB_DIR, `${asset.id}.png`);
    if (!thumbPath || !fs.existsSync(thumbPath)) {
      res.status(404).json({ error: 'Thumbnail not generated.' });
      return;
    }
    res.setHeader('Content-Type', 'image/png');
    res.sendFile(thumbPath);
  });

  // ------------------------- PRIVATE ADMIN ROUTES -------------------------
  app.get('/api/admin/uploads', requireAdmin, (_req: Request, res: Response) => {
    const db = loadDb();
    const uploads = db.assets
      .filter((a) => a.source === 'admin-upload')
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    res.json({ uploads });
  });

  app.post(
    '/api/admin/uploads',
    requireAdmin,
    express.raw({ type: 'application/octet-stream', limit: '65mb' }),
    (req: Request, res: Response) => {
      const bodyBuf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      const rawFilename =
        typeof req.query.filename === 'string'
          ? req.query.filename
          : String(req.headers['x-asset-filename'] ?? 'clothing.glb');

      const validation = validateModelBuffer(bodyBuf, rawFilename);
      if (!validation.ok) {
        res.status(400).json({ error: validation.error });
        return;
      }

      const fileHash = hashSha256(bodyBuf);
      const db = loadDb();
      const duplicate = db.assets.find((a) => a.fileHash === fileHash);
      if (duplicate) {
        res.status(409).json({
          error: `Duplicate GLB rejected: "${duplicate.name}" has already been uploaded.`,
          existingAsset: duplicate,
        });
        return;
      }

      const id = `glb-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
      const filename = sanitizeFilename(rawFilename, validation.format);
      const defaultName = filename.replace(/\.(glb|gltf)$/i, '').replace(/[-_]+/g, ' ');
      const name = sanitizeName(req.query.name ?? req.headers['x-asset-name'], defaultName);
      const category = sanitizeCategory(req.query.category ?? req.headers['x-asset-category']);

      const meshCount = Math.max(0, Number(req.query.meshCount ?? req.headers['x-mesh-count'] ?? 1) || 1);
      const triangleCount = Math.max(
        0,
        Number(req.query.triangleCount ?? req.headers['x-triangle-count'] ?? 0) || 0,
      );
      const hasUVs = String(req.query.hasUVs ?? req.headers['x-has-uvs'] ?? 'true') !== 'false';
      const hasTextures =
        String(req.query.hasTextures ?? req.headers['x-has-textures'] ?? 'false') === 'true';

      const glbPath = resolveSafePath(GLB_DIR, `${id}.${validation.format}`);
      if (!glbPath) {
        res.status(400).json({ error: 'Invalid storage path.' });
        return;
      }
      fs.writeFileSync(glbPath, bodyBuf);

      const newAsset: StoredClothingAsset = {
        id,
        name,
        category,
        format: validation.format,
        filename,
        fileHash,
        fileSize: bodyBuf.byteLength,
        modelUrl: `/api/assets/${id}/model`,
        thumbnailUrl: '',
        status: 'draft',
        source: 'admin-upload',
        meshCount,
        triangleCount,
        hasUVs,
        hasTextures,
        createdAt: new Date().toISOString(),
        publishedAt: null,
      };

      db.assets.unshift(newAsset);
      saveDb(db);
      res.status(201).json({ asset: newAsset });
    },
  );

  app.put('/api/admin/uploads/:id/thumbnail', requireAdmin, (req: Request, res: Response) => {
    const id = String(req.params.id ?? '');
    if (!isValidAssetId(id)) {
      res.status(400).json({ error: 'Invalid asset id.' });
      return;
    }
    const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl : '';
    const match = dataUrl.match(/^data:image\/png;base64,([A-Za-z0-9+/=]+)$/);
    if (!match) {
      res.status(400).json({ error: 'Expected PNG base64 dataUrl.' });
      return;
    }
    const pngBuf = Buffer.from(match[1], 'base64');
    if (pngBuf.byteLength > 5 * 1024 * 1024) {
      res.status(400).json({ error: 'Thumbnail exceeds 5MB limit.' });
      return;
    }

    const db = loadDb();
    const asset = db.assets.find((a) => a.id === id);
    if (!asset) {
      res.status(404).json({ error: 'Asset not found.' });
      return;
    }
    const thumbPath = resolveSafePath(THUMB_DIR, `${id}.png`);
    if (!thumbPath) {
      res.status(400).json({ error: 'Invalid thumbnail path.' });
      return;
    }
    fs.writeFileSync(thumbPath, pngBuf);
    asset.thumbnailUrl = `/api/assets/${id}/thumbnail`;
    saveDb(db);
    res.json({ asset });
  });

  app.patch('/api/admin/uploads/:id', requireAdmin, (req: Request, res: Response) => {
    const id = String(req.params.id ?? '');
    if (!isValidAssetId(id)) {
      res.status(400).json({ error: 'Invalid asset id.' });
      return;
    }
    const db = loadDb();
    const asset = db.assets.find((a) => a.id === id);
    if (!asset) {
      res.status(404).json({ error: 'Asset not found.' });
      return;
    }
    if (typeof req.body?.name === 'string') {
      asset.name = sanitizeName(req.body.name, asset.name);
    }
    if (typeof req.body?.category === 'string') {
      asset.category = sanitizeCategory(req.body.category);
    }
    saveDb(db);
    res.json({ asset });
  });

  // "Tayyor" — validates drafts and permanently publishes them into public Clothing Assets
  app.post('/api/admin/publish', requireAdmin, (req: Request, res: Response) => {
    const db = loadDb();
    const requestedIds: string[] | null = Array.isArray(req.body?.ids)
      ? req.body.ids.filter((x: unknown): x is string => typeof x === 'string' && isValidAssetId(x))
      : null;

    const candidates = db.assets.filter((a) => {
      if (requestedIds) return requestedIds.includes(a.id);
      return a.status === 'draft';
    });

    if (candidates.length === 0) {
      res.status(400).json({ error: 'No pending GLB uploads selected to publish.' });
      return;
    }

    // Validate all candidate GLB files exist & are intact before publishing
    for (const asset of candidates) {
      const glbPath = resolveSafePath(GLB_DIR, `${asset.id}.${asset.format}`);
      if (!glbPath || !fs.existsSync(glbPath)) {
        res.status(400).json({ error: `Original GLB file missing for "${asset.name}".` });
        return;
      }
      const buf = fs.readFileSync(glbPath);
      const check = validateModelBuffer(buf, asset.filename);
      if (!check.ok) {
        res.status(400).json({ error: `Validation failed for "${asset.name}": ${check.error}` });
        return;
      }
    }

    const now = new Date().toISOString();
    for (const asset of candidates) {
      asset.status = 'published';
      if (!asset.publishedAt) asset.publishedAt = now;
    }
    saveDb(db);
    res.json({ publishedCount: candidates.length, published: candidates });
  });

  app.delete('/api/admin/uploads/:id', requireAdmin, (req: Request, res: Response) => {
    const id = String(req.params.id ?? '');
    if (!isValidAssetId(id)) {
      res.status(400).json({ error: 'Invalid asset id.' });
      return;
    }
    const db = loadDb();
    const idx = db.assets.findIndex((a) => a.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Asset not found.' });
      return;
    }
    const [removed] = db.assets.splice(idx, 1);
    saveDb(db);

    const glbPath = resolveSafePath(GLB_DIR, `${removed.id}.${removed.format}`);
    if (glbPath && fs.existsSync(glbPath)) fs.unlinkSync(glbPath);
    const thumbPath = resolveSafePath(THUMB_DIR, `${removed.id}.png`);
    if (thumbPath && fs.existsSync(thumbPath)) fs.unlinkSync(thumbPath);

    res.json({ deletedId: removed.id });
  });

  // ------------------------- FRONTEND HOSTING ----------------------------
  const isProd = process.env.NODE_ENV === 'production';
  if (isProd && fs.existsSync(path.resolve(process.cwd(), 'dist'))) {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`3D Outfit Studio server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start 3D Outfit Studio server:', err);
  process.exit(1);
});
