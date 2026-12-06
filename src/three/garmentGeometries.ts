import * as THREE from 'three';
import type { UpperGarmentStyle } from '../types/studio';

export interface TorsoParams {
  width: number;
  length: number;
  openFront: boolean;
  isTee: boolean;
  upperStyle?: UpperGarmentStyle;
}

/**
 * Ensures uv2 exists (required for Three.js aoMap) and vertex normals are crisp.
 */
export function finalizeGarmentGeometry(geom: THREE.BufferGeometry): THREE.BufferGeometry {
  if (!geom.getAttribute('normal')) {
    geom.computeVertexNormals();
  }
  const uv = geom.getAttribute('uv');
  if (uv && !geom.getAttribute('uv2')) {
    geom.setAttribute('uv2', uv.clone());
  }
  return geom;
}

/**
 * Helper: builds an indexed grid surface BufferGeometry from a grid of points & UVs.
 */
function buildGridGeometry(
  segU: number,
  segV: number,
  positions: number[],
  uvs: number[],
  flipWinding = false,
): THREE.BufferGeometry {
  const indices: number[] = [];
  const stride = segU + 1;
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * stride + iu;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      if (flipWinding) {
        indices.push(a, d, b);
        indices.push(a, c, d);
      } else {
        indices.push(a, b, d);
        indices.push(a, d, c);
      }
    }
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return finalizeGarmentGeometry(geom);
}

/**
 * Evaluates the sculpted torso outer surface point at vertical t in [0..1]
 * (0 = bottom hem, 1 = shoulder/neck ridge) and angle theta around Y.
 * theta = 0 is +Z (center front), PI is -Z (center back).
 * Differentiates fashion silhouettes across Regular Tee, Oversized Tee,
 * Heavyweight Hoodie, MA-1 Bomber Jacket, Type-III Denim Jacket, and Moto Leather.
 */
export function evalTorsoPoint(
  t: number,
  theta: number,
  widthScale: number,
  lengthScale: number,
  isTee: boolean,
  outRadiusOffset = 0,
  upperStyle?: UpperGarmentStyle,
): THREE.Vector3 {
  const style: UpperGarmentStyle = upperStyle ?? (isTee ? 'oversized' : 'hoodie');
  const heightMult =
    style === 'denim'
      ? 0.9
      : style === 'moto'
        ? 0.93
        : style === 'bomber'
          ? 0.96
          : style === 'regular'
            ? 0.98
            : style === 'oversized'
              ? 1.04
              : 1.01;
  const height = 1.44 * lengthScale * heightMult;
  const yBase = -height * 0.5;

  let rx = 0.54;
  let rz = 0.295;

  if (style === 'regular') {
    // Tailored athletic tee: sculpted waist taper, defined chest, clean higher shoulder
    if (t < 0.22) {
      const k = t / 0.22;
      rx = THREE.MathUtils.lerp(0.468, 0.462, Math.sin(k * Math.PI * 0.6));
      rz = THREE.MathUtils.lerp(0.252, 0.248, k);
    } else if (t < 0.74) {
      const k = (t - 0.22) / 0.52;
      const chest = Math.sin(k * Math.PI * 0.85);
      rx = 0.462 + chest * 0.064;
      rz = 0.248 + chest * 0.036;
    } else if (t < 0.89) {
      const k = (t - 0.74) / 0.15;
      rx = THREE.MathUtils.lerp(0.518, 0.478, k * k);
      rz = THREE.MathUtils.lerp(0.28, 0.242, Math.pow(k, 1.35));
    } else {
      const k = (t - 0.89) / 0.11;
      const s = Math.pow(k, 0.88);
      rx = THREE.MathUtils.lerp(0.478, 0.215, s);
      rz = THREE.MathUtils.lerp(0.242, 0.186, s);
    }
  } else if (style === 'oversized') {
    // Heavyweight boxy streetwear tee: straight vertical drape, wide drop-shoulder
    if (t < 0.16) {
      const k = t / 0.16;
      rx = THREE.MathUtils.lerp(0.578, 0.584, Math.sin(k * Math.PI * 0.5));
      rz = THREE.MathUtils.lerp(0.305, 0.312, Math.sin(k * Math.PI * 0.5));
    } else if (t < 0.74) {
      const k = (t - 0.16) / 0.58;
      const chest = Math.sin(k * Math.PI * 0.85);
      rx = 0.584 + chest * 0.038;
      rz = 0.312 + chest * 0.025;
    } else if (t < 0.88) {
      const k = (t - 0.74) / 0.14;
      rx = THREE.MathUtils.lerp(0.614, 0.562, k * k);
      rz = THREE.MathUtils.lerp(0.332, 0.278, Math.pow(k, 1.3));
    } else {
      const k = (t - 0.88) / 0.12;
      const s = Math.pow(k, 0.9);
      rx = THREE.MathUtils.lerp(0.562, 0.236, s);
      rz = THREE.MathUtils.lerp(0.278, 0.198, s);
    }
  } else if (style === 'bomber') {
    // MA-1 / Varsity Bomber: snug lower rib cinch, pronounced blouson volume above rib
    if (t < 0.12) {
      const k = t / 0.12;
      rx = THREE.MathUtils.lerp(0.458, 0.545, Math.pow(k, 0.65));
      rz = THREE.MathUtils.lerp(0.24, 0.315, Math.pow(k, 0.65));
    } else if (t < 0.72) {
      const k = (t - 0.12) / 0.6;
      const blouson = Math.sin(k * Math.PI * 0.78);
      rx = 0.545 + blouson * 0.078;
      rz = 0.315 + blouson * 0.056;
    } else if (t < 0.88) {
      const k = (t - 0.72) / 0.16;
      rx = THREE.MathUtils.lerp(0.61, 0.525, k * k);
      rz = THREE.MathUtils.lerp(0.358, 0.272, Math.pow(k, 1.35));
    } else {
      const k = (t - 0.88) / 0.12;
      const s = Math.pow(k, 0.88);
      rx = THREE.MathUtils.lerp(0.525, 0.238, s);
      rz = THREE.MathUtils.lerp(0.272, 0.202, s);
    }
  } else if (style === 'denim' || style === 'moto') {
    // Tailored cropped trucker / structured moto leather jacket
    if (t < 0.18) {
      const k = t / 0.18;
      rx = THREE.MathUtils.lerp(0.478, 0.495, k);
      rz = THREE.MathUtils.lerp(0.252, 0.272, k);
    } else if (t < 0.74) {
      const k = (t - 0.18) / 0.56;
      const chest = Math.sin(k * Math.PI * 0.82);
      rx = 0.495 + chest * 0.066;
      rz = 0.272 + chest * 0.044;
    } else if (t < 0.89) {
      const k = (t - 0.74) / 0.15;
      rx = THREE.MathUtils.lerp(0.555, 0.505, k * k);
      rz = THREE.MathUtils.lerp(0.308, 0.258, Math.pow(k, 1.4));
    } else {
      const k = (t - 0.89) / 0.11;
      const s = Math.pow(k, 0.9);
      rx = THREE.MathUtils.lerp(0.505, 0.232, s);
      rz = THREE.MathUtils.lerp(0.258, 0.196, s);
    }
  } else {
    // Hoodie: relaxed heavyweight fleece pooling softly above rib hem
    if (t < 0.14) {
      const k = t / 0.14;
      rx = THREE.MathUtils.lerp(0.488, 0.548, Math.sin(k * Math.PI * 0.55));
      rz = THREE.MathUtils.lerp(0.256, 0.304, Math.sin(k * Math.PI * 0.55));
    } else if (t < 0.72) {
      const k = (t - 0.14) / 0.58;
      const chestBulge = Math.sin(k * Math.PI * 0.85);
      rx = 0.548 + chestBulge * 0.068;
      rz = 0.304 + chestBulge * 0.046;
    } else if (t < 0.88) {
      const k = (t - 0.72) / 0.16;
      rx = THREE.MathUtils.lerp(0.605, 0.535, k * k);
      rz = THREE.MathUtils.lerp(0.34, 0.27, Math.pow(k, 1.38));
    } else {
      const k = (t - 0.88) / 0.12;
      const s = Math.pow(k, 0.9);
      rx = THREE.MathUtils.lerp(0.535, 0.244, s);
      rz = THREE.MathUtils.lerp(0.27, 0.208, s);
    }
  }

  rx *= widthScale;
  rz *= 0.88 + widthScale * 0.14;

  const sinT = Math.sin(theta);
  const cosT = Math.cos(theta);
  const exp = style === 'regular' || style === 'moto' ? 0.84 : 0.79;
  const sx = Math.sign(sinT) * Math.pow(Math.abs(sinT), exp);
  const sz = Math.sign(cosT) * Math.pow(Math.abs(cosT), exp);

  // Realistic gravity folds: pooling above rib hem for hoodie/bomber, soft vertical drape for tees
  const lowerPool =
    style === 'bomber' || style === 'hoodie'
      ? Math.exp(-Math.pow((t - 0.16) / 0.09, 2)) * 0.015
      : Math.max(0, 1 - t * 1.4) * 0.008;
  const sidePinch = Math.pow(Math.abs(sinT), 2.2);
  const crispFactor = style === 'denim' || style === 'moto' ? 0.55 : 1.0;

  const foldWave =
    (Math.sin(theta * 6.0 + t * 3.1) * 0.0085 * (0.3 + Math.max(0, 1 - t * 1.35) * 0.95) +
      Math.cos(theta * 11.0 - t * 4.2) * 0.004 * (Math.max(0, 1 - t * 1.3) + sidePinch * 0.5) +
      Math.sin(t * 24.0 + cosT * 2.5) * 0.0028 * sidePinch +
      Math.sin(theta * 9.0) * lowerPool) *
    crispFactor;

  // Type-III denim jacket V-pleat seam relief flanking front center
  const denimVRelief =
    style === 'denim' && cosT > 0.35 && t > 0.14 && t < 0.74
      ? Math.exp(-Math.pow((Math.abs(sinT) - 0.24) * 14, 2)) * 0.009
      : 0;

  // Yoke seam relief across upper chest & upper back on denim/bomber
  const yokeStep =
    (style === 'denim' || style === 'bomber') && t > 0.71 && t < 0.77
      ? Math.sin(((t - 0.71) / 0.06) * Math.PI) * 0.0065
      : 0;

  // Anatomical upper chest contour & shoulder-blade fullness
  const chestLift =
    cosT > 0
      ? Math.pow(cosT, 1.45) * Math.exp(-Math.pow((t - 0.63) / 0.21, 2)) * 0.032
      : Math.pow(-cosT, 1.5) * Math.exp(-Math.pow((t - 0.69) / 0.2, 2)) * 0.018;

  let y = yBase + t * height;
  if (t > 0.74) {
    const nt = (t - 0.74) / 0.26;
    const slopeAmt = style === 'oversized' ? 0.066 : style === 'regular' ? 0.05 : 0.056;
    const shoulderSlope = Math.abs(sinT) * slopeAmt * nt;
    const dipAmt =
      style === 'regular' || style === 'oversized' ? 0.095 : style === 'moto' ? 0.082 : 0.068;
    const frontNeckDip = cosT > 0 ? Math.pow(cosT, 1.8) * dipAmt * Math.pow(nt, 1.38) : 0;
    const backNeckRise = cosT < 0 ? Math.pow(-cosT, 1.6) * 0.036 * nt : 0;
    y = y - shoulderSlope - frontNeckDip + backNeckRise;
  }

  const finalRx = rx + foldWave + outRadiusOffset;
  const finalRz = rz + foldWave + chestLift + denimVRelief + yokeStep + outRadiusOffset;

  return new THREE.Vector3(sx * finalRx, y, sz * finalRz);
}

/**
 * Builds a sculpted double-walled torso shell with authentic rolled bottom hem & shoulder shaping.
 */
export function createLoftedTorsoGeometry(params: TorsoParams): THREE.BufferGeometry {
  const { width, length, openFront, isTee, upperStyle } = params;
  const segU = 68;
  const segV = 44;

  const gapAngle = openFront ? 0.135 : 0;
  const startTheta = gapAngle;
  const endTheta = Math.PI * 2 - gapAngle;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iv = 0; iv <= segV; iv++) {
    const t = iv / segV;
    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const theta = THREE.MathUtils.lerp(startTheta, endTheta, u);
      const p = evalTorsoPoint(t, theta, width, length, isTee, 0, upperStyle);
      positions.push(p.x, p.y, p.z);
      uvs.push(u * 2.0, t * 1.4);
    }
  }

  const stride = segU + 1;
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * stride + iu;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, b, d);
      indices.push(a, d, c);
    }
  }

  // Turned-up thick bottom hem facing ring (outside lip -> rounded fold -> inside return)
  const baseIdx = positions.length / 3;
  const hemSteps = [
    { t: 0.0, off: 0.0 },
    { t: -0.007, off: -0.008 },
    { t: -0.004, off: -0.017 },
    { t: 0.065, off: -0.019 },
  ];
  for (let hv = 0; hv < hemSteps.length; hv++) {
    const hs = hemSteps[hv];
    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const theta = THREE.MathUtils.lerp(startTheta, endTheta, u);
      const p = evalTorsoPoint(Math.max(0, hs.t), theta, width, length, isTee, hs.off, upperStyle);
      if (hs.t < 0) p.y += hs.t * 1.44 * length;
      positions.push(p.x, p.y, p.z);
      uvs.push(u * 2.0, hv * 0.04);
    }
  }
  for (let hv = 0; hv < hemSteps.length - 1; hv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = baseIdx + hv * stride + iu;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, d, b);
      indices.push(a, c, d);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return finalizeGarmentGeometry(geom);
}

/**
 * Contoured inner neck-well lining hugging the exact neckline curve instead of a raw cylinder.
 */
export function createNeckWellGeometry(
  widthScale: number,
  lengthScale: number,
  isTee: boolean,
  upperStyle: UpperGarmentStyle | undefined,
  openFront: boolean,
): THREE.BufferGeometry {
  const segU = 48;
  const segV = 8;
  const gapAngle = openFront ? 0.135 : 0;
  const startTheta = gapAngle;
  const endTheta = Math.PI * 2 - gapAngle;

  const positions: number[] = [];
  const uvs: number[] = [];

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV; // 0 = top neck seam -> 1 = deep inner lining bowl
    const inset = THREE.MathUtils.lerp(-0.008, -0.022, v);
    const drop = Math.pow(v, 1.15) * 0.23 * lengthScale;
    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const theta = THREE.MathUtils.lerp(startTheta, endTheta, u);
      const p = evalTorsoPoint(1.0, theta, widthScale, lengthScale, isTee, inset, upperStyle);
      p.y -= drop;
      positions.push(p.x, p.y, p.z);
      uvs.push(u * 2.0, v);
    }
  }

  // y decreases as v increases, so standard grid winding faces inward toward the neck cavity
  return buildGridGeometry(segU, segV, positions, uvs, false);
}

/**
 * Tailored folded front placket strip following the open jacket edge with clean beveled thickness.
 */
export function createPlacketGeometry(
  side: -1 | 1,
  width: number,
  length: number,
  gapAngle = 0.135,
  upperStyle?: UpperGarmentStyle,
): THREE.BufferGeometry {
  const segV = 28;
  const pts: THREE.Vector3[] = [];
  const theta = side === 1 ? gapAngle : Math.PI * 2 - gapAngle;
  for (let i = 0; i <= segV; i++) {
    const t = 0.02 + (i / segV) * 0.9;
    const p = evalTorsoPoint(t, theta, width, length, false, 0.006, upperStyle);
    pts.push(p);
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const geom = new THREE.TubeGeometry(curve, 32, 0.022, 10, false);
  geom.scale(0.92, 1, 0.58);
  geom.computeVertexNormals();
  return finalizeGarmentGeometry(geom);
}

/**
 * Ribbed waistband hugging the bottom torso edge with thick turned-in double wall.
 */
export function createRibbedHemGeometry(
  width: number,
  length: number,
  ribThickness: number,
  openFront: boolean,
  upperStyle?: UpperGarmentStyle,
): THREE.BufferGeometry {
  const segU = 58;
  const segV = 12;
  const gapAngle = openFront ? 0.135 : 0;
  const startTheta = gapAngle;
  const endTheta = Math.PI * 2 - gapAngle;

  const positions: number[] = [];
  const uvs: number[] = [];

  const bandTop = 0.108 * ribThickness;
  const bandBot = -0.024 * ribThickness;

  for (let iv = 0; iv <= segV; iv++) {
    const k = iv / segV;
    // Outer wall up -> rolled bottom fold -> inner return
    const isBottomReturn = k < 0.18;
    const v = isBottomReturn ? 0 : (k - 0.18) / 0.82;
    const t = isBottomReturn ? bandBot + 0.015 * (1 - k / 0.18) : THREE.MathUtils.lerp(bandBot, bandTop, v);
    const bulge = Math.sin(v * Math.PI) * 0.014;
    const off = isBottomReturn ? THREE.MathUtils.lerp(-0.016, 0.008, k / 0.18) : 0.008 + bulge;

    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const theta = THREE.MathUtils.lerp(startTheta, endTheta, u);
      const p = evalTorsoPoint(Math.max(0, t), theta, width, length, false, off, upperStyle);
      if (t < 0) p.y += t * 1.44 * length;
      positions.push(p.x, p.y, p.z);
      uvs.push(u * 4.0, v);
    }
  }

  return buildGridGeometry(segU, segV, positions, uvs);
}

/**
 * Conforming sculpted ribbed collar band (Crew / Stand / Mock / V-neck) with double-walled fold.
 */
export function createFittedCollarGeometry(
  widthScale: number,
  lengthScale: number,
  collarScale: number,
  isTee: boolean,
  style: 'crew' | 'stand' | 'mock' | 'vneck',
  openFront: boolean,
  upperStyle?: UpperGarmentStyle,
): THREE.BufferGeometry {
  const segU = 52;
  const segV = 12;
  const gapAngle = openFront ? 0.135 : 0;
  const startTheta = gapAngle;
  const endTheta = Math.PI * 2 - gapAngle;

  const positions: number[] = [];
  const uvs: number[] = [];

  const collarH =
    style === 'stand'
      ? 0.145 * collarScale
      : style === 'mock'
        ? 0.092 * collarScale
        : 0.056 * collarScale;

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV;
    // Outer climb (0..0.55) -> thick rounded rim (0.55..0.72) -> inner return neckband (0.72..1.0)
    const rise = v <= 0.58 ? v / 0.58 : v <= 0.72 ? 1.0 : 1.0 - ((v - 0.72) / 0.28) * 0.85;
    const bulgeOut = Math.sin(Math.min(1, v / 0.72) * Math.PI) * (style === 'crew' ? 0.018 : 0.014) * collarScale;
    const inward = v > 0.58 ? -((v - 0.58) / 0.42) * 0.028 : -v * 0.01;

    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const theta = THREE.MathUtils.lerp(startTheta, endTheta, u);
      const cosT = Math.cos(theta);
      const vDip = style === 'vneck' && cosT > 0 ? Math.pow(cosT, 2.2) * 0.165 * collarScale : 0;

      const base = evalTorsoPoint(
        1.0,
        theta,
        widthScale,
        lengthScale,
        isTee,
        bulgeOut + inward + 0.004,
        upperStyle,
      );
      base.y += rise * collarH - 0.014 - vDip;
      positions.push(base.x, base.y, base.z);
      uvs.push(u * 4.0, v);
    }
  }

  return buildGridGeometry(segU, segV, positions, uvs);
}

/**
 * Double-walled tailored folded shirt/denim/moto jacket lapel collar with crisp thickness.
 */
export function createFoldedLapelCollarGeometry(
  widthScale: number,
  lengthScale: number,
  collarScale: number,
  openFront: boolean,
  upperStyle?: UpperGarmentStyle,
): THREE.BufferGeometry {
  const segU = 48;
  const segV = 18;
  const gapAngle = openFront ? 0.135 : 0.045;
  const startTheta = gapAngle;
  const endTheta = Math.PI * 2 - gapAngle;

  const positions: number[] = [];
  const uvs: number[] = [];

  for (let iv = 0; iv <= segV; iv++) {
    const k = iv / segV;
    // 0..0.68: outer stand + top collar surface -> 0.68..0.78: beveled edge fold -> 0.78..1.0: under-collar return
    const v = k <= 0.72 ? k / 0.72 : 1.0 - ((k - 0.72) / 0.28) * 0.72;
    const underDrop = k > 0.72 ? -0.014 * ((k - 0.72) / 0.28) : 0;
    const underIn = k > 0.72 ? -0.008 * ((k - 0.72) / 0.28) : 0;

    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const theta = THREE.MathUtils.lerp(startTheta, endTheta, u);
      const cosT = Math.cos(theta);
      const frontAmt = Math.max(0, cosT);

      const standFrac = Math.min(1, v / 0.34);
      const foldFrac = Math.max(0, (v - 0.34) / 0.66);

      // Biker / moto jackets get wider notched lapels at front
      const lapelBoost = upperStyle === 'moto' ? frontAmt * 0.068 : frontAmt * 0.042;
      const radialPush = standFrac * 0.014 + foldFrac * (0.088 + lapelBoost) * collarScale + underIn;
      const yLift =
        standFrac * (0.092 - frontAmt * 0.022) * collarScale -
        Math.pow(foldFrac, 1.15) * (0.118 + frontAmt * 0.095) * collarScale +
        underDrop;

      const p = evalTorsoPoint(1.0, theta, widthScale, lengthScale, false, radialPush, upperStyle);
      p.y += yLift - 0.01;
      positions.push(p.x, p.y, p.z);
      uvs.push(u * 2.0, v);
    }
  }

  return buildGridGeometry(segU, segV, positions, uvs);
}

/**
 * Type-III denim / bomber yoke & front V-pleat topstitching seams.
 */
export function createUpperYokeSeamsGeometry(
  widthScale: number,
  lengthScale: number,
  upperStyle: UpperGarmentStyle,
  openFront: boolean,
): THREE.BufferGeometry[] {
  const curves: THREE.BufferGeometry[] = [];
  const makeCurve = (pts: THREE.Vector3[], radius = 0.0038) =>
    finalizeGarmentGeometry(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 22, radius, 6, false));

  if (upperStyle === 'denim' || upperStyle === 'bomber') {
    // Front & back horizontal yoke seam across upper chest/back
    const startA = openFront ? 0.16 : 0.05;
    const fPtsL: THREE.Vector3[] = [];
    const fPtsR: THREE.Vector3[] = [];
    for (let i = 0; i <= 12; i++) {
      const k = i / 12;
      const th = THREE.MathUtils.lerp(startA, 1.35, k);
      fPtsR.push(evalTorsoPoint(0.74, th, widthScale, lengthScale, false, 0.007, upperStyle));
      fPtsL.push(evalTorsoPoint(0.74, Math.PI * 2 - th, widthScale, lengthScale, false, 0.007, upperStyle));
    }
    curves.push(makeCurve(fPtsL), makeCurve(fPtsR));

    const bPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 18; i++) {
      const th = THREE.MathUtils.lerp(Math.PI - 1.15, Math.PI + 1.15, i / 18);
      bPts.push(evalTorsoPoint(0.76, th, widthScale, lengthScale, false, 0.007, upperStyle));
    }
    curves.push(makeCurve(bPts));
  }

  if (upperStyle === 'denim') {
    // Iconic dual vertical Type-III V-seams tapering inward toward waistband
    [-1, 1].forEach((side) => {
      [-0.08, 0.08].forEach((offset) => {
        const pts: THREE.Vector3[] = [];
        for (let i = 0; i <= 14; i++) {
          const k = i / 14;
          const vt = THREE.MathUtils.lerp(0.11, 0.74, k);
          const thMag = THREE.MathUtils.lerp(0.28, 0.44, k) + offset;
          const th = side === 1 ? thMag : Math.PI * 2 - thMag;
          pts.push(evalTorsoPoint(vt, th, widthScale, lengthScale, false, 0.006, upperStyle));
        }
        curves.push(makeCurve(pts, 0.0035));
      });
    });
  }

  return curves;
}

export interface SleeveCurveResult {
  sleeveGeom: THREE.BufferGeometry;
  cuffGeom: THREE.BufferGeometry;
  stripeGeom: THREE.BufferGeometry;
  decalGeom: THREE.BufferGeometry;
  seamGeom: THREE.BufferGeometry;
  curve: THREE.CatmullRomCurve3;
}

/**
 * Builds a naturally draped, anatomically socketed 3D sleeve with contoured armscye cap,
 * elbow creases, turned-in cuff thickness, armhole topstitch seam, and athletic stripe.
 */
export function createSculptedSleeve(
  side: -1 | 1,
  widthScale: number,
  lengthScale: number,
  sleeveLength: number,
  sleeveVolume: number,
  ribThickness: number,
  isTee: boolean,
  upperStyle?: UpperGarmentStyle,
): SleeveCurveResult {
  const style: UpperGarmentStyle = upperStyle ?? (isTee ? 'oversized' : 'hoodie');
  const armscyeTheta = side === 1 ? Math.PI * 0.5 : Math.PI * 1.5;
  const socketAnchor = evalTorsoPoint(0.79, armscyeTheta, widthScale, lengthScale, isTee, -0.025, style);

  const shoulderX = socketAnchor.x;
  const shoulderY = socketAnchor.y + (style === 'regular' ? 0.022 : 0.01);

  const fullLen = Math.max(0.16, sleeveLength);
  const spread = isTee ? (style === 'regular' ? 0.48 : 0.56) : 0.62;
  const drop = isTee ? (style === 'regular' ? 0.36 : 0.44) : 1.12;

  const p0 = new THREE.Vector3(shoulderX * 0.88, shoulderY + 0.028, socketAnchor.z - 0.012);
  const p1 = new THREE.Vector3(
    shoulderX + side * 0.22 * fullLen,
    shoulderY - (isTee ? 0.11 : 0.14) * fullLen,
    0.008,
  );
  const p2 = new THREE.Vector3(
    shoulderX + side * (spread * 0.64) * fullLen,
    shoulderY - drop * 0.54 * fullLen,
    0.048 * fullLen,
  );
  const p3 = new THREE.Vector3(
    shoulderX + side * spread * fullLen,
    shoulderY - drop * fullLen,
    0.105 * fullLen,
  );

  const curve = new THREE.CatmullRomCurve3([p0, p1, p2, p3]);
  const segV = 36;
  const segU = 34;
  const frames = curve.computeFrenetFrames(segV, false);

  const positions: number[] = [];
  const uvs: number[] = [];

  const getRadius = (t: number) => {
    const styleVol =
      style === 'regular' ? 0.88 : style === 'bomber' ? 1.09 : style === 'denim' ? 0.94 : 1.0;
    const baseShoulder = (isTee ? 0.226 : 0.252) * sleeveVolume * styleVol;
    const baseWrist = (isTee ? 0.17 : 0.122) * sleeveVolume * styleVol;
    const bicep = Math.sin(Math.min(1, t * 1.45) * Math.PI) * (style === 'bomber' ? 0.036 : 0.022) * sleeveVolume;
    const cuffGather =
      !isTee && t > 0.72
        ? Math.sin(((t - 0.72) / 0.28) * Math.PI) * (style === 'bomber' ? 0.038 : 0.024) * sleeveVolume
        : 0;
    const taper = THREE.MathUtils.lerp(baseShoulder, baseWrist, Math.pow(t, 0.82));
    return taper + bicep + cuffGather;
  };

  for (let iv = 0; iv <= segV; iv++) {
    const t = iv / segV;
    const center = curve.getPointAt(t);
    const tangent = frames.tangents[iv];
    const refUp = new THREE.Vector3(0, 0, 1);
    const binorm = new THREE.Vector3().crossVectors(tangent, refUp).normalize();
    const norm = new THREE.Vector3().crossVectors(binorm, tangent).normalize();

    const rBase = getRadius(t);
    const ovalY = t < 0.34 ? THREE.MathUtils.lerp(1.24, 1.0, t / 0.34) : 1.0;

    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const ang = u * Math.PI * 2;
      const elbowCrease =
        Math.exp(-Math.pow((t - 0.54) / 0.14, 2)) * Math.sin(t * 52 + ang * 2) * 0.011;
      const wristCrease =
        !isTee && t > 0.75 ? Math.sin(t * 62 + ang * 3) * 0.009 * ((t - 0.75) / 0.25) : 0;
      const bomberRuche =
        style === 'bomber' && t > 0.18 && t < 0.85
          ? Math.sin(t * 48) * 0.005 * Math.pow(Math.max(0, -Math.cos(ang)), 1.5)
          : 0;
      const r = rBase + elbowCrease + wristCrease + bomberRuche;

      const c = Math.cos(ang);
      const s = Math.sin(ang);
      positions.push(
        center.x + (binorm.x * c * ovalY + norm.x * s) * r,
        center.y + (binorm.y * c * ovalY + norm.y * s) * r,
        center.z + (binorm.z * c * ovalY + norm.z * s) * r,
      );
      uvs.push(u * 1.4, t * 1.6);
    }
  }

  const sleeveGeom = buildGridGeometry(segU, segV, positions, uvs, true);

  // Double-walled ribbed cuff (or turned-in blind-stitched tee hem)
  const cuffPositions: number[] = [];
  const cuffUvs: number[] = [];
  const cuffSegV = 12;
  const cuffEnd = curve.getPointAt(1);
  const endTan = frames.tangents[segV].clone().normalize();
  const cuffLen = (isTee ? 0.052 : 0.122) * ribThickness;
  const wristR = getRadius(1) * (isTee ? 1.01 : 0.88);
  const cBinorm = new THREE.Vector3().crossVectors(endTan, new THREE.Vector3(0, 0, 1)).normalize();
  const cNorm = new THREE.Vector3().crossVectors(cBinorm, endTan).normalize();

  for (let iv = 0; iv <= cuffSegV; iv++) {
    const k = iv / cuffSegV;
    const isReturn = k > 0.72;
    const v = isReturn ? 1 - (k - 0.72) / 0.28 : k / 0.72;
    const center = cuffEnd.clone().addScaledVector(endTan, (v - 0.15) * cuffLen);
    const thickInset = isReturn ? -0.016 * ((k - 0.72) / 0.28) : 0;
    const r = wristR * THREE.MathUtils.lerp(1.06, 0.9, v) + Math.sin(v * Math.PI) * 0.008 + thickInset;
    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const ang = u * Math.PI * 2;
      const c = Math.cos(ang);
      const s = Math.sin(ang);
      cuffPositions.push(
        center.x + (cBinorm.x * c + cNorm.x * s) * r,
        center.y + (cBinorm.y * c + cNorm.y * s) * r,
        center.z + (cBinorm.z * c + cNorm.z * s) * r,
      );
      cuffUvs.push(u * 2.5, 1 - v);
    }
  }
  const cuffGeom = buildGridGeometry(segU, cuffSegV, cuffPositions, cuffUvs, true);

  // Outer athletic stripe
  const stripePts: THREE.Vector3[] = [];
  for (let iv = 2; iv <= segV; iv++) {
    const t = iv / segV;
    const center = curve.getPointAt(t);
    const tangent = frames.tangents[iv];
    const binorm = new THREE.Vector3().crossVectors(tangent, new THREE.Vector3(0, 0, 1)).normalize();
    const outward = binorm.y > 0 ? binorm : binorm.clone().negate();
    const r = getRadius(t) * (t < 0.34 ? THREE.MathUtils.lerp(1.24, 1.0, t / 0.34) : 1.0) + 0.008;
    stripePts.push(center.clone().addScaledVector(outward, r));
  }
  const stripeGeom = finalizeGarmentGeometry(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(stripePts), 28, 0.014, 8, false),
  );

  // Armhole shoulder topstitching seam ring
  const armholePts: THREE.Vector3[] = [];
  const center0 = curve.getPointAt(0.08);
  const tan0 = frames.tangents[3];
  const b0 = new THREE.Vector3().crossVectors(tan0, new THREE.Vector3(0, 0, 1)).normalize();
  const n0 = new THREE.Vector3().crossVectors(b0, tan0).normalize();
  const r0 = getRadius(0.08) + 0.004;
  for (let i = 0; i <= 26; i++) {
    const ang = (i / 26) * Math.PI * 2;
    const c = Math.cos(ang) * 1.2;
    const s = Math.sin(ang);
    armholePts.push(
      new THREE.Vector3(
        center0.x + (b0.x * c + n0.x * s) * r0,
        center0.y + (b0.y * c + n0.y * s) * r0,
        center0.z + (b0.z * c + n0.z * s) * r0,
      ),
    );
  }
  const seamGeom = finalizeGarmentGeometry(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(armholePts, true), 28, 0.004, 6, true),
  );

  // Curved outer-sleeve decal zone reference patch
  const dSegU = 12;
  const dSegV = 12;
  const dPos: number[] = [];
  const dUv: number[] = [];
  const tStart = 0.22;
  const tEnd = isTee ? 0.88 : 0.68;

  for (let iv = 0; iv <= dSegV; iv++) {
    const v = iv / dSegV;
    const t = THREE.MathUtils.lerp(tEnd, tStart, v);
    const center = curve.getPointAt(t);
    const fIdx = Math.min(segV, Math.round(t * segV));
    const tangent = frames.tangents[fIdx];
    const binorm = new THREE.Vector3().crossVectors(tangent, new THREE.Vector3(0, 0, 1)).normalize();
    const norm = new THREE.Vector3().crossVectors(binorm, tangent).normalize();
    const outDir = binorm.x * side > 0 ? binorm.clone() : binorm.clone().negate();
    const fwdDir = norm.z > 0 ? norm.clone() : norm.clone().negate();
    const r = getRadius(t) + 0.014;

    for (let iu = 0; iu <= dSegU; iu++) {
      const u = iu / dSegU;
      const spreadAng = (u - 0.5) * 1.35 * side;
      const dir = outDir
        .clone()
        .multiplyScalar(Math.cos(spreadAng))
        .addScaledVector(fwdDir, Math.sin(spreadAng))
        .normalize();
      dir.z += 0.22;
      dir.normalize();
      const pt = center.clone().addScaledVector(dir, r);
      dPos.push(pt.x, pt.y, pt.z);
      dUv.push(u, v);
    }
  }
  const decalGeom = buildGridGeometry(dSegU, dSegV, dPos, dUv, side !== 1);

  return { sleeveGeom, cuffGeom, stripeGeom, decalGeom, seamGeom, curve };
}

/**
 * Bound armhole trim ring when sleeveLength <= 0.08 (sleeveless / vest finish).
 */
export function createSleeveArmholeBindGeometry(
  side: -1 | 1,
  widthScale: number,
  lengthScale: number,
  isTee: boolean,
  upperStyle?: UpperGarmentStyle,
): THREE.BufferGeometry {
  const pts: THREE.Vector3[] = [];
  const armscyeTheta = side === 1 ? Math.PI * 0.5 : Math.PI * 1.5;
  for (let i = 0; i <= 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const vt = 0.73 + Math.sin(a) * 0.14;
    const th = armscyeTheta + Math.cos(a) * 0.26;
    pts.push(evalTorsoPoint(vt, th, widthScale, lengthScale, isTee, 0.008, upperStyle));
  }
  return finalizeGarmentGeometry(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 28, 0.015, 10, true),
  );
}

/**
 * MA-1 bomber zippered utility sleeve pocket + pen slot sleeves mounted onto the left bicep.
 */
export function createSleeveUtilityPocketGeometry(
  sleeve: SleeveCurveResult,
  side: -1 | 1,
): { bodyGeom: THREE.BufferGeometry; zipLineGeom: THREE.BufferGeometry } {
  const segU = 10;
  const segV = 10;
  const pos: number[] = [];
  const uvs: number[] = [];
  const zipPts: THREE.Vector3[] = [];

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV;
    const t = THREE.MathUtils.lerp(0.24, 0.44, v);
    const center = sleeve.curve.getPointAt(t);
    const tan = sleeve.curve.getTangentAt(t).normalize();
    const binorm = new THREE.Vector3().crossVectors(tan, new THREE.Vector3(0, 0, 1)).normalize();
    const norm = new THREE.Vector3().crossVectors(binorm, tan).normalize();
    const outDir = binorm.x * side > 0 ? binorm.clone() : binorm.clone().negate();
    const fwdDir = norm.z > 0 ? norm.clone() : norm.clone().negate();
    const baseR = 0.245;

    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const ang = (u - 0.5) * 0.62;
      const bevel = Math.pow(Math.sin(u * Math.PI) * Math.sin(v * Math.PI), 0.35);
      const dir = outDir.clone().multiplyScalar(Math.cos(ang)).addScaledVector(fwdDir, Math.sin(ang)).normalize();
      const pt = center.clone().addScaledVector(dir, baseR + 0.018 * bevel);
      pos.push(pt.x, pt.y, pt.z);
      uvs.push(u, v);
      if (iu === 2) {
        zipPts.push(pt.clone().addScaledVector(dir, 0.005));
      }
    }
  }

  const bodyGeom = buildGridGeometry(segU, segV, pos, uvs, side !== 1);
  const zipLineGeom = finalizeGarmentGeometry(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(zipPts), 14, 0.006, 6, false),
  );
  return { bodyGeom, zipLineGeom };
}

export function createTorsoDecalPatch(
  zone: 'front' | 'back',
  widthScale: number,
  lengthScale: number,
  isTee: boolean,
  upperStyle?: UpperGarmentStyle,
): THREE.BufferGeometry {
  const segU = 22;
  const segV = 22;
  const positions: number[] = [];
  const uvs: number[] = [];

  const tMin = 0.16;
  const tMax = 0.8;
  const span = 0.96;

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV;
    const t = THREE.MathUtils.lerp(tMin, tMax, v);
    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const theta = zone === 'front' ? (u - 0.5) * span : Math.PI + (u - 0.5) * span;
      const p = evalTorsoPoint(t, theta, widthScale, lengthScale, isTee, 0.015, upperStyle);
      positions.push(p.x, p.y, p.z);
      uvs.push(u, v);
    }
  }

  return buildGridGeometry(segU, segV, positions, uvs);
}

/**
 * Structured double-walled heavyweight streetwear hood (outer crown + rolled front rim + continuous inner lining)
 * built in a single unified builder so there are zero detached torus collars or scaled duplicate shells.
 */
export function createSculptedHoodPairGeometry(collarScale: number): {
  outerGeom: THREE.BufferGeometry;
  innerGeom: THREE.BufferGeometry;
} {
  const segU = 44;
  const segV = 26;
  const sc = collarScale;

  const evalHood = (v: number, theta: number, wallOffset: number): THREE.Vector3 => {
    const foldArch = Math.sin(v * Math.PI);
    const rx =
      (THREE.MathUtils.lerp(0.242, 0.288, foldArch) + (v > 0.72 ? -(v - 0.72) * 0.14 : 0)) * sc +
      wallOffset;
    const rz = THREE.MathUtils.lerp(0.205, 0.28, Math.pow(v, 0.7)) * sc + wallOffset;
    const yOff = Math.sin(v * Math.PI * 0.66) * 0.282 * sc + wallOffset * 0.35;
    const zShift = -Math.pow(v, 1.2) * 0.108 * sc;

    const sx = Math.sin(theta);
    const sz = Math.cos(theta);
    const ripple = Math.sin(theta * 5 + v * 4.5) * 0.012 * foldArch * sc;
    const edgeDrop = Math.max(0, sz) * 0.082 * v * sc;
    const lipCurl =
      v > 0.84 ? Math.sin(((v - 0.84) / 0.16) * Math.PI * 0.5) * 0.03 * sc : 0;

    return new THREE.Vector3(
      sx * (rx + ripple - lipCurl * 0.5),
      yOff - edgeDrop - (v > 0.88 ? (v - 0.88) * 0.11 * sc : 0),
      sz * (rz + ripple - lipCurl * 0.35) + zShift,
    );
  };

  // Outer shell + rolled front collar binding lip
  const oPos: number[] = [];
  const oUv: number[] = [];
  const iPos: number[] = [];
  const iUv: number[] = [];

  for (let iv = 0; iv <= segV; iv++) {
    const k = iv / segV;
    // Outer progresses smoothly from base collar (v=0) over crown (v=0.88) to rolled lip (v=1.0)
    const v = k <= 0.86 ? k / 0.86 : 1.0 - ((k - 0.86) / 0.14) * 0.06;
    const lipOut = k > 0.86 ? Math.sin(((k - 0.86) / 0.14) * Math.PI) * 0.014 : 0;
    const openHalf = THREE.MathUtils.lerp(0.22, 0.62, Math.pow(v, 0.85));

    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const theta = THREE.MathUtils.lerp(openHalf, Math.PI * 2 - openHalf, u);
      const po = evalHood(v, theta, lipOut);
      oPos.push(po.x, po.y, po.z);
      oUv.push(u * 1.5, v);

      const pi = evalHood(v, theta, -0.017 * sc);
      iPos.push(pi.x, pi.y, pi.z);
      iUv.push(u * 1.5, v);
    }
  }

  return {
    outerGeom: buildGridGeometry(segU, segV, oPos, oUv),
    innerGeom: buildGridGeometry(segU, segV, iPos, iUv, true),
  };
}

/** Backward-compatible export used by server starter seed GLB builder */
export function createSculptedHoodGeometry(collarScale: number): THREE.BufferGeometry {
  return createSculptedHoodPairGeometry(collarScale).outerGeom;
}

/**
 * Torso-surface anchored hoodie drawcords curving smoothly down upper chest from grommets + bullet aglets.
 */
export function createHoodDrawcordsGeometry(
  widthScale: number,
  lengthScale: number,
  upperStyle?: UpperGarmentStyle,
): {
  cordL: THREE.BufferGeometry;
  cordR: THREE.BufferGeometry;
  eyeletL: THREE.Vector3;
  eyeletR: THREE.Vector3;
  agletPosL: THREE.Vector3;
  agletPosR: THREE.Vector3;
} {
  const mkCord = (side: -1 | 1) => {
    const pts: THREE.Vector3[] = [];
    const baseAngle = side * 0.21;
    const normBase = baseAngle < 0 ? Math.PI * 2 + baseAngle : baseAngle;
    for (let i = 0; i <= 10; i++) {
      const k = i / 10;
      const vt = THREE.MathUtils.lerp(0.955, 0.61, k);
      const wave = Math.sin(k * Math.PI * 1.2) * 0.018 * side;
      const th = normBase + wave;
      const p = evalTorsoPoint(vt, th, widthScale, lengthScale, false, 0.015 + k * 0.008, upperStyle);
      pts.push(p);
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const geom = finalizeGarmentGeometry(new THREE.TubeGeometry(curve, 18, 0.0082, 8, false));
    return {
      geom,
      eyelet: pts[0].clone().add(new THREE.Vector3(0, 0, -0.004)),
      agletPos: pts[pts.length - 1].clone(),
    };
  };

  const left = mkCord(-1);
  const right = mkCord(1);
  return {
    cordL: left.geom,
    cordR: right.geom,
    eyeletL: left.eyelet,
    eyeletR: right.eyelet,
    agletPosL: left.agletPos,
    agletPosR: right.agletPos,
  };
}

/**
 * Curved kangaroo pocket patch adhering smoothly to front lower hoodie torso with recessed hand welt openings.
 */
export function createKangarooPocketGeometry(
  widthScale: number,
  lengthScale: number,
  upperStyle?: UpperGarmentStyle,
): THREE.BufferGeometry {
  const segU = 24;
  const segV = 16;
  const positions: number[] = [];
  const uvs: number[] = [];

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV;
    const t = THREE.MathUtils.lerp(0.11, 0.37, v);
    const halfSpan = THREE.MathUtils.lerp(0.58, 0.39, Math.pow(v, 0.9));
    const centerBell = Math.sin(v * Math.PI) * 0.028 + 0.015;
    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const edgeTaper = Math.pow(Math.sin(u * Math.PI), 0.45);
      // Raised welt lip just inside angled side hand openings
      const slantRidge =
        v > 0.14 && v < 0.88
          ? Math.exp(-Math.pow((Math.abs(u - 0.5) - 0.42) * 18, 2)) * 0.009
          : 0;
      const theta = (u - 0.5) * 2 * halfSpan;
      const p = evalTorsoPoint(
        t,
        theta,
        widthScale,
        lengthScale,
        false,
        centerBell * (0.3 + 0.7 * edgeTaper) + slantRidge,
        upperStyle,
      );
      positions.push(p.x, p.y, p.z);
      uvs.push(u, v);
    }
  }

  return buildGridGeometry(segU, segV, positions, uvs);
}

/**
 * Curved torso-hugging chest/cargo patch pocket + angled flap conforming directly to torso curvature.
 */
export function createCurvedTorsoPocketGeometry(
  side: -1 | 1,
  widthScale: number,
  lengthScale: number,
  tMin: number,
  tMax: number,
  thetaCenter: number,
  halfSpan: number,
  thickness = 0.028,
  upperStyle?: UpperGarmentStyle,
): { bodyGeom: THREE.BufferGeometry; flapGeom: THREE.BufferGeometry; snapPos: THREE.Vector3 } {
  const buildPatch = (tmin: number, tmax: number, hspan: number, extraOut: number) => {
    const segU = 12;
    const segV = 10;
    const positions: number[] = [];
    const uvs: number[] = [];

    for (let iv = 0; iv <= segV; iv++) {
      const v = iv / segV;
      const t = THREE.MathUtils.lerp(tmin, tmax, v);
      const vProfile = Math.sin(v * Math.PI * 0.88);
      for (let iu = 0; iu <= segU; iu++) {
        const u = iu / segU;
        const edgeBevel = Math.pow(Math.sin(u * Math.PI), 0.35);
        const thetaRaw = side * (thetaCenter + (u - 0.5) * 2 * hspan);
        const theta = thetaRaw < 0 ? Math.PI * 2 + thetaRaw : thetaRaw;
        const p = evalTorsoPoint(
          t,
          theta,
          widthScale,
          lengthScale,
          false,
          0.008 + (extraOut + thickness * vProfile) * edgeBevel,
          upperStyle,
        );
        positions.push(p.x, p.y, p.z);
        uvs.push(u, v);
      }
    }
    return buildGridGeometry(segU, segV, positions, uvs);
  };

  const bodyGeom = buildPatch(tMin, tMax, halfSpan, 0.006);
  const flapMin = THREE.MathUtils.lerp(tMin, tMax, 0.68);
  const flapMax = tMax + 0.015;
  const flapGeom = buildPatch(flapMin, flapMax, halfSpan * 1.04, 0.018);

  const snapThetaRaw = side * thetaCenter;
  const snapTheta = snapThetaRaw < 0 ? Math.PI * 2 + snapThetaRaw : snapThetaRaw;
  const snapPos = evalTorsoPoint(
    THREE.MathUtils.lerp(flapMin, flapMax, 0.35),
    snapTheta,
    widthScale,
    lengthScale,
    false,
    0.032 + thickness * 0.7,
    upperStyle,
  );

  return { bodyGeom, flapGeom, snapPos };
}

export function createWeltPocketGeometry(
  side: -1 | 1,
  widthScale: number,
  lengthScale: number,
  upperStyle?: UpperGarmentStyle,
): THREE.BufferGeometry {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 10; i++) {
    const k = i / 10;
    const t = THREE.MathUtils.lerp(0.14, 0.36, k);
    const theta = side * THREE.MathUtils.lerp(0.54, 0.78, k);
    const normalizedTheta = theta < 0 ? Math.PI * 2 + theta : theta;
    const p = evalTorsoPoint(t, normalizedTheta, widthScale, lengthScale, false, 0.015, upperStyle);
    pts.push(p);
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const geom = new THREE.TubeGeometry(curve, 14, 0.017, 8, false);
  geom.scale(1, 1, 0.72);
  return finalizeGarmentGeometry(geom);
}

/**
 * Detailed metal zipper teeth + backing tape curving along front torso center.
 */
export function createZipperAssemblyGeometry(
  widthScale: number,
  lengthScale: number,
  halfZip: boolean,
  upperStyle?: UpperGarmentStyle,
): {
  tapeGeom: THREE.BufferGeometry;
  teethPoints: { pos: THREE.Vector3; rotX: number }[];
  sliderPos: THREE.Vector3;
} {
  const zipStart = halfZip ? 0.45 : 0.06;
  const zipEnd = 0.89;
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 20; i++) {
    const vt = THREE.MathUtils.lerp(zipStart, zipEnd, i / 20);
    pts.push(evalTorsoPoint(vt, 0, widthScale, lengthScale, false, 0.009, upperStyle));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const tapeGeom = finalizeGarmentGeometry(new THREE.TubeGeometry(curve, 24, 0.012, 8, false));

  const teethCount = halfZip ? 18 : 34;
  const teethPoints: { pos: THREE.Vector3; rotX: number }[] = [];
  for (let i = 0; i < teethCount; i++) {
    const k = i / (teethCount - 1);
    const pos = curve.getPointAt(k);
    const tan = curve.getTangentAt(k);
    const rotX = Math.atan2(tan.z, tan.y);
    pos.x += i % 2 === 0 ? -0.007 : 0.007;
    pos.z += 0.008;
    teethPoints.push({ pos, rotX });
  }

  const sliderPos = curve.getPointAt(halfZip ? 0.82 : 0.76).clone();
  sliderPos.z += 0.014;

  return { tapeGeom, teethPoints, sliderPos };
}

/**
 * Shared waist profile evaluation for lower garments (Cargo, Jeans, Joggers, Shorts)
 * so waistband, belt loops, fly, pockets, and pelvis match seamlessly.
 */
function evalWaistPoint(
  theta: number,
  vHeight: number,
  widthScale: number,
  lengthScale: number,
  isShorts: boolean,
  pantsStyle: 'cargo' | 'jeans' | 'joggers',
  radOffset = 0,
): THREE.Vector3 {
  const totalH = (isShorts ? 0.68 : 1.54) * lengthScale;
  const yWaist = totalH * 0.44;
  const rx = (pantsStyle === 'joggers' ? 0.365 : 0.378) * widthScale + radOffset;
  const rz = (pantsStyle === 'joggers' ? 0.21 : 0.222) * (0.86 + widthScale * 0.14) + radOffset * 0.75;
  const sx = Math.sin(theta);
  const sz = Math.cos(theta);
  const riseOffset = sz < 0 ? Math.pow(-sz, 1.5) * 0.032 : -Math.pow(sz, 1.8) * 0.014;
  const gather = pantsStyle === 'joggers' ? Math.sin(theta * 18) * 0.006 : 0;
  return new THREE.Vector3(sx * (rx + gather), yWaist + vHeight + riseOffset, sz * (rz + gather));
}

/**
 * Sculpted bifurcated trousers/shorts pelvis saddle transitioning into left & right legs.
 */
export function createSculptedPelvisGeometry(
  widthScale: number,
  lengthScale: number,
  isShorts: boolean,
  pantsStyle: 'cargo' | 'jeans' | 'joggers' = 'cargo',
): THREE.BufferGeometry {
  const segU = 56;
  const segV = 20;
  const totalH = (isShorts ? 0.68 : 1.54) * lengthScale;
  const yWaist = totalH * 0.44;
  const yCrotch = totalH * 0.14;

  const positions: number[] = [];
  const uvs: number[] = [];

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV;
    const y = THREE.MathUtils.lerp(yCrotch, yWaist, v);
    const hipCurve = Math.sin(v * Math.PI * 0.72);
    const rx = ((pantsStyle === 'joggers' ? 0.368 : 0.378) + hipCurve * 0.044) * widthScale;
    const rz = (0.218 + hipCurve * 0.034) * (0.86 + widthScale * 0.14);

    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const theta = u * Math.PI * 2;
      const sx = Math.sin(theta);
      const sz = Math.cos(theta);

      const crotchPinch = (1 - v) * Math.exp(-Math.pow(sx * 3.5, 2)) * 0.088;
      const pocketBulge =
        pantsStyle === 'joggers'
          ? Math.sin(theta * 4 + v * 3) * 0.008 * (1 - v) + Math.sin(theta * 18) * 0.004 * v
          : Math.sin(theta * 6 + v * 2) * 0.004;

      const riseOffset = sz < 0 ? Math.pow(-sz, 1.5) * 0.032 * v : -Math.pow(sz, 1.8) * 0.014 * v;
      const yFinal = y + crotchPinch * 0.45 + riseOffset;

      positions.push(sx * (rx + pocketBulge), yFinal, sz * (rz - crotchPinch + pocketBulge));
      uvs.push(u * 2.0, v * 0.6);
    }
  }

  return buildGridGeometry(segU, segV, positions, uvs);
}

/**
 * Double-walled sculpted waistband + deep recessed dark interior waist cavity (replaces cylinder + flat circle).
 */
export function createWaistbandAndLiningGeometry(
  widthScale: number,
  lengthScale: number,
  ribThickness: number,
  isShorts: boolean,
  pantsStyle: 'cargo' | 'jeans' | 'joggers' = 'cargo',
): { waistbandGeom: THREE.BufferGeometry; innerCavityGeom: THREE.BufferGeometry } {
  const segU = 56;
  const bandH = (pantsStyle === 'joggers' || isShorts ? 0.125 : 0.11) * ribThickness;

  // Waistband outer band + rolled top edge + inner collar face
  const segV = 12;
  const wPos: number[] = [];
  const wUv: number[] = [];
  for (let iv = 0; iv <= segV; iv++) {
    const k = iv / segV;
    const isInner = k > 0.72;
    const v = isInner ? 1.0 - ((k - 0.72) / 0.28) * 0.85 : k / 0.72;
    const outOff = isInner ? -0.018 : Math.sin(v * Math.PI) * 0.01 + 0.008;
    const vh = v * bandH - bandH * 0.18;
    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const th = u * Math.PI * 2;
      const p = evalWaistPoint(th, vh, widthScale, lengthScale, isShorts, pantsStyle, outOff);
      wPos.push(p.x, p.y, p.z);
      wUv.push(u * 4.0, v);
    }
  }
  const waistbandGeom = buildGridGeometry(segU, segV, wPos, wUv);

  // Recessed interior waist cavity (dives down inside pelvis instead of a flat top disk!)
  const iSegV = 8;
  const iPos: number[] = [];
  const iUv: number[] = [];
  for (let iv = 0; iv <= iSegV; iv++) {
    const v = iv / iSegV;
    const vh = THREE.MathUtils.lerp(bandH * 0.75, -bandH * 2.2, v);
    const inset = THREE.MathUtils.lerp(-0.016, -0.068, v);
    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const th = u * Math.PI * 2;
      const p = evalWaistPoint(th, vh, widthScale, lengthScale, isShorts, pantsStyle, inset);
      iPos.push(p.x, p.y, p.z);
      iUv.push(u * 2.0, v);
    }
  }
  const innerCavityGeom = buildGridGeometry(segU, iSegV, iPos, iUv, false);

  return { waistbandGeom, innerCavityGeom };
}

/**
 * 5 contoured curved belt loops hugging the elliptical waistband.
 */
export function createBeltLoopsGeometry(
  widthScale: number,
  lengthScale: number,
  ribThickness: number,
  isShorts: boolean,
  pantsStyle: 'cargo' | 'jeans' | 'joggers' = 'cargo',
): THREE.BufferGeometry[] {
  const angles = [0.38, 1.22, Math.PI, -1.22, -0.38];
  const bandH = 0.11 * ribThickness;
  return angles.map((ang) => {
    const th = ang < 0 ? Math.PI * 2 + ang : ang;
    const pBot = evalWaistPoint(th, -bandH * 0.18, widthScale, lengthScale, isShorts, pantsStyle, 0.022);
    const pMid = evalWaistPoint(th, bandH * 0.35, widthScale, lengthScale, isShorts, pantsStyle, 0.028);
    const pTop = evalWaistPoint(th, bandH * 0.85, widthScale, lengthScale, isShorts, pantsStyle, 0.021);
    const geom = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([pBot, pMid, pTop]), 10, 0.016, 8, false);
    geom.scale(1.15, 1, 0.55);
    return finalizeGarmentGeometry(geom);
  });
}

/**
 * Sculpted curved front J-stitch fly placket + button position conforming to pelvis front.
 */
export function createFlyPlacketGeometry(
  widthScale: number,
  lengthScale: number,
  isShorts: boolean,
  pantsStyle: 'cargo' | 'jeans' | 'joggers' = 'cargo',
): { flyGeom: THREE.BufferGeometry; jStitchGeom: THREE.BufferGeometry; buttonPos: THREE.Vector3 } {
  const totalH = (isShorts ? 0.68 : 1.54) * lengthScale;
  const yTop = totalH * 0.44 + 0.03;
  const yBot = totalH * 0.24;

  const segU = 8;
  const segV = 12;
  const pos: number[] = [];
  const uvs: number[] = [];
  const jPts: THREE.Vector3[] = [];

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV;
    const y = THREE.MathUtils.lerp(yBot, yTop, v);
    const rx = 0.385 * widthScale;
    const rz = 0.228 * (0.86 + widthScale * 0.14);
    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const th = (u - 0.35) * 0.15;
      const bevel = Math.sin(u * Math.PI) * 0.008;
      pos.push(Math.sin(th) * rx, y, Math.cos(th) * (rz + 0.014 + bevel));
      uvs.push(u, v);
    }
    const jTh = v < 0.22 ? THREE.MathUtils.lerp(0.0, 0.1, v / 0.22) : 0.1;
    jPts.push(new THREE.Vector3(Math.sin(jTh) * rx, y, Math.cos(jTh) * (rz + 0.022)));
  }

  const flyGeom = buildGridGeometry(segU, segV, pos, uvs);
  const jStitchGeom = finalizeGarmentGeometry(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(jPts), 14, 0.0038, 6, false),
  );
  const buttonPos = evalWaistPoint(0, 0.042, widthScale, lengthScale, isShorts, pantsStyle, 0.026);
  return { flyGeom, jStitchGeom, buttonPos };
}

/**
 * Jeans 5-pocket construction: curved front scoop welts, right coin pocket, back V-yoke & spade back patch pockets.
 */
export function createJeansPocketsGeometry(
  widthScale: number,
  lengthScale: number,
  isShorts: boolean,
): {
  scoopL: THREE.BufferGeometry;
  scoopR: THREE.BufferGeometry;
  backPocketL: THREE.BufferGeometry;
  backPocketR: THREE.BufferGeometry;
  backYokeGeom: THREE.BufferGeometry;
} {
  const totalH = (isShorts ? 0.68 : 1.54) * lengthScale;
  const evalPelvisSurface = (v: number, theta: number, extraOut = 0.01) => {
    const yWaist = totalH * 0.44;
    const yCrotch = totalH * 0.14;
    const y = THREE.MathUtils.lerp(yCrotch, yWaist, v);
    const hipCurve = Math.sin(v * Math.PI * 0.72);
    const rx = (0.378 + hipCurve * 0.044) * widthScale + extraOut;
    const rz = (0.218 + hipCurve * 0.034) * (0.86 + widthScale * 0.14) + extraOut;
    const sx = Math.sin(theta);
    const sz = Math.cos(theta);
    const riseOffset = sz < 0 ? Math.pow(-sz, 1.5) * 0.032 * v : -Math.pow(sz, 1.8) * 0.014 * v;
    return new THREE.Vector3(sx * rx, y + riseOffset, sz * rz);
  };

  const makeScoop = (side: -1 | 1) => {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 10; i++) {
      const k = i / 10;
      const v = THREE.MathUtils.lerp(0.96, 0.58, k);
      const thRaw = side * THREE.MathUtils.lerp(0.42, 1.18, Math.pow(k, 0.85));
      const th = thRaw < 0 ? Math.PI * 2 + thRaw : thRaw;
      pts.push(evalPelvisSurface(v, th, 0.008));
    }
    return finalizeGarmentGeometry(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 14, 0.007, 6, false),
    );
  };

  const makeBackPatch = (side: -1 | 1) => {
    const segU = 10;
    const segV = 10;
    const pos: number[] = [];
    const uvs: number[] = [];
    for (let iv = 0; iv <= segV; iv++) {
      const v = iv / segV;
      const vSurf = THREE.MathUtils.lerp(0.24, 0.74, v);
      const halfS = v < 0.25 ? THREE.MathUtils.lerp(0.06, 0.24, v / 0.25) : 0.24;
      for (let iu = 0; iu <= segU; iu++) {
        const u = iu / segU;
        const th = Math.PI + side * 0.42 + (u - 0.5) * 2 * halfS;
        const bevel = Math.pow(Math.sin(u * Math.PI) * Math.sin(v * Math.PI), 0.3);
        const p = evalPelvisSurface(vSurf, th, 0.004 + 0.015 * bevel);
        pos.push(p.x, p.y, p.z);
        uvs.push(u, v);
      }
    }
    return buildGridGeometry(segU, segV, pos, uvs);
  };

  const yokePts: THREE.Vector3[] = [];
  for (let i = 0; i <= 16; i++) {
    const k = i / 16;
    const th = THREE.MathUtils.lerp(Math.PI - 1.15, Math.PI + 1.15, k);
    const vDrop = Math.abs(k - 0.5) * 2;
    const v = THREE.MathUtils.lerp(0.75, 0.9, vDrop);
    yokePts.push(evalPelvisSurface(v, th, 0.007));
  }
  const backYokeGeom = finalizeGarmentGeometry(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(yokePts), 18, 0.005, 6, false),
  );

  return {
    scoopL: makeScoop(-1),
    scoopR: makeScoop(1),
    backPocketL: makeBackPatch(-1),
    backPocketR: makeBackPatch(1),
    backYokeGeom,
  };
}

/**
 * Curved waist-draped drawstrings for joggers & shorts with eyelet rings and aglets.
 */
export function createLowerDrawcordsGeometry(
  widthScale: number,
  lengthScale: number,
  isShorts: boolean,
  pantsStyle: 'cargo' | 'jeans' | 'joggers',
): { cordL: THREE.BufferGeometry; cordR: THREE.BufferGeometry; agletL: THREE.Vector3; agletR: THREE.Vector3 } {
  const mk = (side: -1 | 1) => {
    const start = evalWaistPoint(side * 0.14, 0.025, widthScale, lengthScale, isShorts, pantsStyle, 0.02);
    const mid = start.clone().add(new THREE.Vector3(side * 0.032, -0.1, 0.032));
    const end = start.clone().add(new THREE.Vector3(side * 0.025, -0.22, 0.026));
    const geom = finalizeGarmentGeometry(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3([start, mid, end]), 14, 0.0085, 8, false),
    );
    return { geom, end };
  };
  const l = mk(-1);
  const r = mk(1);
  return { cordL: l.geom, cordR: r.geom, agletL: l.end, agletR: r.end };
}

function evalTrouserLegCenter(
  side: -1 | 1,
  t: number,
  widthScale: number,
  lengthScale: number,
  isShorts: boolean,
  pantsStyle: 'cargo' | 'jeans' | 'joggers',
): { cx: number; cy: number; cz: number; rx: number; rz: number } {
  const totalH = (isShorts ? 0.68 : 1.54) * lengthScale;
  const topY = totalH * 0.25;
  const botY = -totalH * 0.54;
  const topOffsetX = 0.172 * widthScale * side;
  const botOffsetX =
    (isShorts ? 0.232 : pantsStyle === 'jeans' ? 0.205 : pantsStyle === 'joggers' ? 0.208 : 0.215) *
    widthScale *
    side;

  const cy = THREE.MathUtils.lerp(botY, topY, t);
  const cx = THREE.MathUtils.lerp(botOffsetX, topOffsetX, Math.pow(t, 0.85));
  const cz = Math.sin(t * Math.PI) * 0.022;

  const rTopX = 0.222 * widthScale;
  const rBotX =
    (isShorts ? 0.218 : pantsStyle === 'joggers' ? 0.128 : pantsStyle === 'jeans' ? 0.168 : 0.155) *
    widthScale;
  const rTopZ = 0.225 * (0.86 + widthScale * 0.14);
  const rBotZ =
    (isShorts ? 0.218 : pantsStyle === 'joggers' ? 0.132 : pantsStyle === 'jeans' ? 0.17 : 0.158) *
    (0.86 + widthScale * 0.14);

  const rx = THREE.MathUtils.lerp(rBotX, rTopX, Math.pow(t, 0.72));
  const rz = THREE.MathUtils.lerp(rBotZ, rTopZ, Math.pow(t, 0.72));
  return { cx, cy, cz, rx, rz };
}

export function createTrouserLegGeometry(
  side: -1 | 1,
  widthScale: number,
  lengthScale: number,
  isShorts: boolean,
  pantsStyle: 'cargo' | 'jeans' | 'joggers' = 'cargo',
): THREE.BufferGeometry {
  const segV = 36;
  const segU = 34;
  const positions: number[] = [];
  const uvs: number[] = [];

  for (let iv = 0; iv <= segV; iv++) {
    const t = iv / segV;
    const { cx, cy, cz, rx, rz } = evalTrouserLegCenter(
      side,
      t,
      widthScale,
      lengthScale,
      isShorts,
      pantsStyle,
    );

    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const theta = u * Math.PI * 2;
      const kneeFold = !isShorts
        ? Math.exp(-Math.pow((t - 0.44) / 0.12, 2)) *
          Math.sin(t * 54 + theta * 2) *
          (pantsStyle === 'cargo' ? 0.015 : 0.011)
        : 0;
      const ankleStack =
        !isShorts && t < 0.24
          ? Math.sin(t * 72 + theta * 2) *
            (pantsStyle === 'joggers' ? 0.014 : 0.01) *
            (1 - t / 0.24)
          : 0;
      const drape = Math.sin(theta * 5 + t * 3.5) * 0.007;

      const x = cx + Math.sin(theta) * (rx + kneeFold + ankleStack + drape);
      const z = cz + Math.cos(theta) * (rz + kneeFold + ankleStack + drape);
      positions.push(x, cy, z);
      uvs.push(u * 1.4, t * (isShorts ? 1.0 : 2.3));
    }
  }

  return buildGridGeometry(segU, segV, positions, uvs);
}

/**
 * Double-walled sculpted lower leg cuff / ribbed jogger ankle cuff / selvedge denim turn-up hem.
 */
export function createLowerCuffGeometry(
  side: -1 | 1,
  widthScale: number,
  lengthScale: number,
  ribThickness: number,
  isShorts: boolean,
  pantsStyle: 'cargo' | 'jeans' | 'joggers',
): THREE.BufferGeometry {
  const segU = 34;
  const segV = 10;
  const positions: number[] = [];
  const uvs: number[] = [];

  const { cx, cy, cz, rx, rz } = evalTrouserLegCenter(
    side,
    0,
    widthScale,
    lengthScale,
    isShorts,
    pantsStyle,
  );
  const cuffH =
    (isShorts ? 0.05 : pantsStyle === 'jeans' ? 0.055 : pantsStyle === 'joggers' ? 0.1 : 0.065) *
    ribThickness;

  for (let iv = 0; iv <= segV; iv++) {
    const k = iv / segV;
    const isReturn = k > 0.72;
    const v = isReturn ? 1.0 - (k - 0.72) / 0.28 : k / 0.72;
    const y = cy + (v - 0.5) * cuffH;
    const taper =
      pantsStyle === 'joggers' ? THREE.MathUtils.lerp(0.84, 1.04, v) : THREE.MathUtils.lerp(1.03, 1.01, v);
    const inset = isReturn ? -0.016 * ((k - 0.72) / 0.28) : 0.005;

    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const th = u * Math.PI * 2;
      positions.push(
        cx + Math.sin(th) * (rx * taper + inset),
        y,
        cz + Math.cos(th) * (rz * taper + inset),
      );
      uvs.push(u * 2.5, v);
    }
  }
  return buildGridGeometry(segU, segV, positions, uvs);
}

/**
 * Leg-conforming outer seam piping stripe replacing straight floating boxes on pants & shorts.
 */
export function createLegSideStripeGeometry(
  side: -1 | 1,
  widthScale: number,
  lengthScale: number,
  isShorts: boolean,
  pantsStyle: 'cargo' | 'jeans' | 'joggers',
): THREE.BufferGeometry {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 16; i++) {
    const t = THREE.MathUtils.lerp(0.03, 1.0, i / 16);
    const { cx, cy, cz, rx } = evalTrouserLegCenter(
      side,
      t,
      widthScale,
      lengthScale,
      isShorts,
      pantsStyle,
    );
    pts.push(new THREE.Vector3(cx + side * (rx + 0.007), cy, cz));
  }
  const geom = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 22, 0.013, 8, false);
  geom.scale(0.65, 1, 1.15);
  return finalizeGarmentGeometry(geom);
}

/**
 * Curved trouser cargo pocket conforming neatly around outer thigh cylinder.
 */
export function createPantsCargoPocketGeometry(
  side: -1 | 1,
  widthScale: number,
  lengthScale: number,
  isShorts: boolean,
  pantsStyle: 'cargo' | 'jeans' | 'joggers' = 'cargo',
): { pocketGeom: THREE.BufferGeometry; flapGeom: THREE.BufferGeometry; snapPos: THREE.Vector3 } {
  const segU = 12;
  const segV = 12;
  const tMin = isShorts ? 0.30 : 0.62;
  const tMax = isShorts ? 0.86 : 0.94;

  const buildArc = (tStart: number, tEnd: number, outThickness: number) => {
    const positions: number[] = [];
    const uvs: number[] = [];

    for (let iv = 0; iv <= segV; iv++) {
      const v = iv / segV;
      const t = THREE.MathUtils.lerp(tStart, tEnd, v);
      const { cx, cy, cz, rx, rz } = evalTrouserLegCenter(
        side,
        t,
        widthScale,
        lengthScale,
        isShorts,
        pantsStyle,
      );
      const bulge = Math.sin(v * Math.PI * 0.9);
      for (let iu = 0; iu <= segU; iu++) {
        const u = iu / segU;
        const ang = side * (Math.PI * 0.5 + (u - 0.5) * 1.15);
        const edgeBevel = Math.pow(Math.sin(u * Math.PI), 0.3);
        const outOff = 0.006 + outThickness * edgeBevel * (0.4 + 0.6 * bulge);
        const pleat = Math.exp(-Math.pow((u - 0.5) * 7, 2)) * 0.008 * outThickness * 14;
        positions.push(
          cx + Math.sin(ang) * (rx + outOff + pleat),
          cy,
          cz + Math.cos(ang) * (rz + outOff + pleat),
        );
        uvs.push(u, v);
      }
    }
    return buildGridGeometry(segU, segV, positions, uvs, side !== 1);
  };

  const pocketGeom = buildArc(tMin, tMax, 0.044);
  const flapMin = THREE.MathUtils.lerp(tMin, tMax, 0.72);
  const flapMax = Math.min(0.99, tMax + 0.025);
  const flapGeom = buildArc(flapMin, flapMax, 0.054);
  const midSnap = evalTrouserLegCenter(
    side,
    THREE.MathUtils.lerp(flapMin, flapMax, 0.45),
    widthScale,
    lengthScale,
    isShorts,
    pantsStyle,
  );
  const snapPos = new THREE.Vector3(
    midSnap.cx + side * (midSnap.rx + 0.068),
    midSnap.cy,
    midSnap.cz,
  );

  return { pocketGeom, flapGeom, snapPos };
}

export interface SneakerGeometries {
  outsoleGeom: THREE.BufferGeometry;
  midsoleGeom: THREE.BufferGeometry;
  upperGeom: THREE.BufferGeometry;
  mudguardGeom: THREE.BufferGeometry;
  eyestayGeom: THREE.BufferGeometry;
  heelCounterGeom: THREE.BufferGeometry;
  collarGeom: THREE.BufferGeometry;
  collarLiningGeom: THREE.BufferGeometry;
  tongueGeom: THREE.BufferGeometry;
  laceGeoms: THREE.BufferGeometry[];
  eyeletPositions: THREE.Vector3[];
  swoopGeom: THREE.BufferGeometry;
}

/**
 * Anatomically sculpted high-top court sneaker geometry suite:
 * curved last, treaded outsole, cupsole midsole, lofted upper, mudguard,
 * laced eyestay panels, heel counter + loop, double-walled padded ankle collar
 * with deep recessed sockliner cavity, tongue, eyelets, flat laces, and tapered side panel.
 */
export function createSculptedSneakerGeometries(side: -1 | 1): SneakerGeometries {
  const buildFootShape = (scaleW: number, scaleL: number) => {
    const shape = new THREE.Shape();
    const pts: [number, number][] = [];
    const steps = 44;
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      let halfW = 0.165;
      if (cosA < -0.15) {
        halfW = THREE.MathUtils.lerp(0.145, 0.165, (cosA + 1) / 0.85);
      } else if (cosA < 0.2) {
        halfW = 0.148 + Math.sin(((cosA + 0.15) / 0.35) * Math.PI) * -0.012;
      } else {
        halfW = THREE.MathUtils.lerp(0.155, 0.19, Math.sin(((cosA - 0.2) / 0.8) * Math.PI * 0.72));
      }
      const lateralShift = Math.sin(cosA * 1.3) * 0.012 * side;
      pts.push([sinA * halfW * scaleW + lateralShift, cosA * 0.49 * scaleL]);
    }
    shape.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]);
    shape.closePath();
    return shape;
  };

  // Outsole with tread lug relief + toe rocker
  const outsoleGeom = new THREE.ExtrudeGeometry(buildFootShape(1.015, 1.015), {
    depth: 0.048,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.011,
    bevelSegments: 3,
    curveSegments: 26,
  });
  outsoleGeom.rotateX(Math.PI / 2);
  outsoleGeom.translate(0, -0.21, 0);
  const oPos = outsoleGeom.getAttribute('position');
  for (let i = 0; i < oPos.count; i++) {
    const z = oPos.getZ(i);
    let y = oPos.getY(i);
    if (z > 0.24) y += Math.pow((z - 0.24) / 0.28, 2) * 0.038;
    // Sole tread ridges on bottom surface
    if (y < -0.24) y -= Math.sin(z * 58) * 0.006;
    oPos.setY(i, y);
  }
  outsoleGeom.computeVertexNormals();
  finalizeGarmentGeometry(outsoleGeom);

  // Midsole cupsole with sidewall groove
  const midsoleGeom = new THREE.ExtrudeGeometry(buildFootShape(1.03, 1.03), {
    depth: 0.09,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.012,
    bevelSegments: 3,
    curveSegments: 26,
  });
  midsoleGeom.rotateX(Math.PI / 2);
  midsoleGeom.translate(0, -0.115, 0);
  const mPos = midsoleGeom.getAttribute('position');
  for (let i = 0; i < mPos.count; i++) {
    const z = mPos.getZ(i);
    if (z > 0.24) {
      mPos.setY(i, mPos.getY(i) + Math.pow((z - 0.24) / 0.28, 2) * 0.038);
    }
  }
  midsoleGeom.computeVertexNormals();
  finalizeGarmentGeometry(midsoleGeom);

  // Sculpted Upper Shell
  const segU = 42;
  const segV = 24;
  const uPos: number[] = [];
  const uUv: number[] = [];

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV;
    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const a = u * Math.PI * 2;
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);

      let halfW = 0.165;
      if (cosA < -0.15) halfW = THREE.MathUtils.lerp(0.145, 0.165, (cosA + 1) / 0.85);
      else if (cosA < 0.2) halfW = 0.148;
      else halfW = THREE.MathUtils.lerp(0.155, 0.188, Math.sin(((cosA - 0.2) / 0.8) * Math.PI * 0.72));

      const toePinch = cosA > 0.1 ? Math.pow(v, 1.35) * (0.28 + cosA * 0.42) : v * 0.16;
      const archPinch = Math.exp(-Math.pow((cosA + 0.05) * 3, 2)) * v * 0.06;
      const x = sinA * halfW * (1 - toePinch - archPinch) + Math.sin(cosA * 1.3) * 0.011 * side;
      const z =
        cosA * 0.485 * (1 - (cosA > 0 ? Math.pow(v, 1.6) * 0.36 : v * 0.08)) -
        (cosA < 0 && v > 0.4 ? v * 0.04 : 0);

      const maxH =
        cosA > 0.25
          ? THREE.MathUtils.lerp(0.148, 0.082, (cosA - 0.25) / 0.75)
          : THREE.MathUtils.lerp(0.44, 0.148, Math.max(0, (cosA + 0.55) / 0.8));
      const toeSpring = z > 0.24 ? Math.pow((z - 0.24) / 0.28, 2) * 0.036 : 0;
      const y = -0.115 + Math.sin(v * Math.PI * 0.52) * maxH + toeSpring;

      uPos.push(x, y, z);
      uUv.push(u * 2.0, v);
    }
  }
  const upperGeom = buildGridGeometry(segU, segV, uPos, uUv);

  // Curved Toe Mudguard
  const mSegU = 28;
  const mSegV = 8;
  const mgPos: number[] = [];
  const mgUv: number[] = [];
  for (let iv = 0; iv <= mSegV; iv++) {
    const v = iv / mSegV;
    for (let iu = 0; iu <= mSegU; iu++) {
      const u = iu / mSegU;
      const a = (u - 0.5) * Math.PI * 1.12;
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      const halfW = THREE.MathUtils.lerp(0.158, 0.194, Math.sin(Math.max(0, cosA) * Math.PI * 0.72));
      const bevel = Math.sin(v * Math.PI) * 0.011;
      const x = sinA * (halfW + 0.008 + bevel) * (1 - v * 0.18);
      const z = cosA * 0.502 * (1 - v * 0.16);
      const toeSpring = z > 0.24 ? Math.pow((z - 0.24) / 0.28, 2) * 0.036 : 0;
      mgPos.push(x, -0.115 + v * 0.095 + toeSpring, z);
      mgUv.push(u, v);
    }
  }
  const mudguardGeom = buildGridGeometry(mSegU, mSegV, mgPos, mgUv);

  // Sculpted Rear Heel Counter Wrap
  const hSegU = 20;
  const hSegV = 10;
  const hcPos: number[] = [];
  const hcUv: number[] = [];
  for (let iv = 0; iv <= hSegV; iv++) {
    const v = iv / hSegV;
    for (let iu = 0; iu <= hSegU; iu++) {
      const u = iu / hSegU;
      const a = Math.PI + (u - 0.5) * Math.PI * 0.85;
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      const bevel = Math.sin(v * Math.PI) * 0.012;
      const rx = (0.152 + bevel) * (1 - v * 0.08);
      const x = sinA * rx + Math.sin(cosA * 1.3) * 0.01 * side;
      const z = cosA * (0.492 + bevel) * (1 - v * 0.05);
      const y = -0.115 + v * 0.24;
      hcPos.push(x, y, z);
      hcUv.push(u, v);
    }
  }
  const heelCounterGeom = buildGridGeometry(hSegU, hSegV, hcPos, hcUv);

  // Laced Eyestay Overlay Strips flanking the tongue
  const eyestayPtsL: THREE.Vector3[] = [];
  const eyestayPtsR: THREE.Vector3[] = [];
  const rows = 5;
  const laceGeoms: THREE.BufferGeometry[] = [];
  const eyeletPositions: THREE.Vector3[] = [];
  for (let i = 0; i < rows; i++) {
    const k = i / (rows - 1);
    const y = THREE.MathUtils.lerp(0.048, 0.275, k);
    const z = THREE.MathUtils.lerp(0.24, -0.02, k);
    const spanX = THREE.MathUtils.lerp(0.086, 0.118, k);
    eyeletPositions.push(new THREE.Vector3(-spanX, y, z));
    eyeletPositions.push(new THREE.Vector3(spanX, y, z));
    eyestayPtsL.push(new THREE.Vector3(-spanX - 0.008, y - 0.005, z));
    eyestayPtsR.push(new THREE.Vector3(spanX + 0.008, y - 0.005, z));

    if (i < rows - 1) {
      const kNext = (i + 1) / (rows - 1);
      const yNext = THREE.MathUtils.lerp(0.048, 0.275, kNext);
      const zNext = THREE.MathUtils.lerp(0.24, -0.02, kNext);
      const spanNext = THREE.MathUtils.lerp(0.086, 0.118, kNext);

      const c1 = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-spanX, y, z),
        new THREE.Vector3(0, (y + yNext) * 0.5 + 0.014, (z + zNext) * 0.5 + 0.015),
        new THREE.Vector3(spanNext, yNext, zNext),
      ]);
      const c2 = new THREE.CatmullRomCurve3([
        new THREE.Vector3(spanX, y, z),
        new THREE.Vector3(0, (y + yNext) * 0.5 + 0.007, (z + zNext) * 0.5 + 0.008),
        new THREE.Vector3(-spanNext, yNext, zNext),
      ]);
      const l1 = finalizeGarmentGeometry(new THREE.TubeGeometry(c1, 10, 0.0095, 6, false));
      l1.scale(1, 0.58, 1);
      const l2 = finalizeGarmentGeometry(new THREE.TubeGeometry(c2, 10, 0.0095, 6, false));
      l2.scale(1, 0.58, 1);
      laceGeoms.push(l1, l2);
    }
  }
  const eyestayGeom = finalizeGarmentGeometry(
    new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([...eyestayPtsL.reverse(), ...eyestayPtsR]),
      24,
      0.019,
      8,
      false,
    ),
  );
  eyestayGeom.scale(1, 0.85, 1);

  // Sculpted padded ankle collar & deep sockliner cavity (replaces torus + flat circle)
  const cSegU = 34;
  const cSegV = 12;
  const colPos: number[] = [];
  const colUv: number[] = [];
  const linPos: number[] = [];
  const linUv: number[] = [];

  for (let iv = 0; iv <= cSegV; iv++) {
    const k = iv / cSegV;
    const isTopRoll = k > 0.68;
    const v = isTopRoll ? 1.0 - ((k - 0.68) / 0.32) * 0.25 : k / 0.68;
    const rollOut = Math.sin(Math.min(1, k / 0.85) * Math.PI) * 0.024;
    const inset = isTopRoll ? -0.025 * ((k - 0.68) / 0.32) : 0;

    for (let iu = 0; iu <= cSegU; iu++) {
      const u = iu / cSegU;
      const a = (u - 0.5) * Math.PI * 1.48 + Math.PI; // wraps around back & sides, leaving front lacing notch
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      const rx = 0.132 + rollOut + inset;
      const rz = 0.18 + rollOut + inset;
      const yDip = cosA > 0 ? cosA * 0.035 : -cosA * 0.022;
      colPos.push(sinA * rx, 0.23 + v * 0.12 - yDip, -0.2 + cosA * rz);
      colUv.push(u * 2, v);

      // Deep dark sockliner cavity dropping down inside the shoe
      const linV = iv / cSegV;
      const linScale = THREE.MathUtils.lerp(1.0, 0.78, linV);
      linPos.push(sinA * 0.122 * linScale, 0.33 - linV * 0.38, -0.2 + cosA * 0.168 * linScale);
      linUv.push(u * 2, linV);
    }
  }
  const collarGeom = buildGridGeometry(cSegU, cSegV, colPos, colUv);
  // linV goes downward (0.33 -> -0.05), so flipWinding=false faces inward toward the sockliner
  const collarLiningGeom = buildGridGeometry(cSegU, cSegV, linPos, linUv, false);

  // Sculpted Curved Tongue
  const tShape = new THREE.Shape();
  tShape.moveTo(-0.082, 0);
  tShape.lineTo(0.082, 0);
  tShape.quadraticCurveTo(0.095, 0.22, 0.075, 0.34);
  tShape.quadraticCurveTo(0, 0.39, -0.075, 0.34);
  tShape.quadraticCurveTo(-0.095, 0.22, -0.082, 0);
  const tongueGeom = new THREE.ExtrudeGeometry(tShape, {
    depth: 0.024,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.006,
    bevelSegments: 2,
  });
  tongueGeom.rotateX(-0.56);
  tongueGeom.translate(0, 0.04, 0.14);
  finalizeGarmentGeometry(tongueGeom);

  // Sculpted tapered flat quarter swoosh overlay panel
  const sPts = [
    new THREE.Vector3(side * 0.158, 0.135, -0.34),
    new THREE.Vector3(side * 0.166, 0.005, -0.15),
    new THREE.Vector3(side * 0.162, -0.04, 0.07),
    new THREE.Vector3(side * 0.172, 0.035, 0.23),
  ];
  const swoopCurve = new THREE.CatmullRomCurve3(sPts);
  const swoopGeom = finalizeGarmentGeometry(new THREE.TubeGeometry(swoopCurve, 24, 0.024, 8, false));
  // Flatten laterally into a sleek leather overlay check rather than a round pipe
  const sAttr = swoopGeom.getAttribute('position');
  for (let i = 0; i < sAttr.count; i++) {
    const z = sAttr.getZ(i);
    const x = sAttr.getX(i);
    const targetX = side * 0.162;
    sAttr.setX(i, targetX + (x - targetX) * 0.35);
    if (z < -0.22) {
      sAttr.setY(i, sAttr.getY(i) * (1 - (-0.22 - z) * 0.45));
    }
  }
  swoopGeom.computeVertexNormals();

  return {
    outsoleGeom,
    midsoleGeom,
    upperGeom,
    mudguardGeom,
    eyestayGeom,
    heelCounterGeom,
    collarGeom,
    collarLiningGeom,
    tongueGeom,
    laceGeoms,
    eyeletPositions,
    swoopGeom,
  };
}

export interface GloveGeometries {
  palmGeom: THREE.BufferGeometry;
  cuffGeom: THREE.BufferGeometry;
  cuffLiningGeom: THREE.BufferGeometry;
  knuckleGeom: THREE.BufferGeometry;
  fingerGeoms: THREE.BufferGeometry[];
  thumbGeom: THREE.BufferGeometry;
  strapGeom: THREE.BufferGeometry;
  buckleGeom: THREE.BufferGeometry;
}

/**
 * Ergonomic sculpted leather/tactical street glove with lofted palm curvature,
 * 4 articulated tapered curved fingers + matching rounded-tip tapered opposable thumb,
 * open double-walled hollow wrist cuff, knuckle guard, curved strap, and beveled clasp.
 */
export function createSculptedGloveGeometries(side: -1 | 1): GloveGeometries {
  const segU = 32;
  const segV = 20;
  const pos: number[] = [];
  const uv: number[] = [];

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV;
    const y = THREE.MathUtils.lerp(-0.22, 0.18, v);
    const widthCurve = THREE.MathUtils.lerp(0.148, 0.205, Math.sin(v * Math.PI * 0.65));
    const depthCurve = THREE.MathUtils.lerp(0.068, 0.075, Math.sin(v * Math.PI));
    const palmCup = Math.sin(v * Math.PI) * 0.018;

    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const theta = u * Math.PI * 2;
      const sx = Math.sin(theta);
      const sz = Math.cos(theta);
      const knuckleRidge = v > 0.78 && sz > 0 ? Math.sin(sx * Math.PI * 4) * 0.006 : 0;
      pos.push(sx * widthCurve, y, sz * depthCurve + palmCup + knuckleRidge);
      uv.push(u * 2, v);
    }
  }
  const palmGeom = buildGridGeometry(segU, segV, pos, uv);

  // Curved tapered fingers with rounded tips & resting curl
  const fingerSpecs = [
    { x: -0.145 * side, len: 0.27, r: 0.036 },
    { x: -0.048 * side, len: 0.305, r: 0.038 },
    { x: 0.05 * side, len: 0.285, r: 0.036 },
    { x: 0.145 * side, len: 0.225, r: 0.032 },
  ];

  const fingerGeoms = fingerSpecs.map((f, fi) => {
    const fSegU = 16;
    const fSegV = 14;
    const fPos: number[] = [];
    const fUv: number[] = [];
    const curl = 0.045 + fi * 0.008;

    for (let iv = 0; iv <= fSegV; iv++) {
      const t = iv / fSegV;
      const cy = 0.15 + t * f.len;
      const cz = Math.pow(t, 1.6) * curl;
      const tipCap = t > 0.85 ? Math.sqrt(Math.max(0.02, 1 - Math.pow((t - 0.85) / 0.15, 2))) : 1;
      const r = f.r * THREE.MathUtils.lerp(1.06, 0.78, t) * tipCap;
      for (let iu = 0; iu <= fSegU; iu++) {
        const u = iu / fSegU;
        const th = u * Math.PI * 2;
        fPos.push(f.x + Math.sin(th) * r, cy, cz + Math.cos(th) * r * 0.92);
        fUv.push(u, t);
      }
    }
    return buildGridGeometry(fSegU, fSegV, fPos, fUv);
  });

  // Tapered rounded-tip opposable thumb (replaces open-ended tube)
  const thumbCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-side * 0.138, -0.04, 0.016),
    new THREE.Vector3(-side * 0.235, 0.055, 0.055),
    new THREE.Vector3(-side * 0.265, 0.155, 0.098),
  ]);
  const tSegV = 16;
  const tSegU = 16;
  const tFrames = thumbCurve.computeFrenetFrames(tSegV, false);
  const tPos: number[] = [];
  const tUv: number[] = [];
  for (let iv = 0; iv <= tSegV; iv++) {
    const t = iv / tSegV;
    const c = thumbCurve.getPointAt(t);
    const tan = tFrames.tangents[iv];
    const b = new THREE.Vector3().crossVectors(tan, new THREE.Vector3(0, 1, 0)).normalize();
    const n = new THREE.Vector3().crossVectors(b, tan).normalize();
    const tipCap = t > 0.84 ? Math.sqrt(Math.max(0.02, 1 - Math.pow((t - 0.84) / 0.16, 2))) : 1;
    const r = 0.046 * THREE.MathUtils.lerp(1.08, 0.76, t) * tipCap;
    for (let iu = 0; iu <= tSegU; iu++) {
      const u = iu / tSegU;
      const th = u * Math.PI * 2;
      const cs = Math.cos(th);
      const sn = Math.sin(th);
      tPos.push(c.x + (b.x * cs + n.x * sn) * r, c.y + (b.y * cs + n.y * sn) * r, c.z + (b.z * cs + n.z * sn) * r);
      tUv.push(u, t);
    }
  }
  const thumbGeom = buildGridGeometry(tSegU, tSegV, tPos, tUv, true);

  // Ergonomic knuckle armor bar
  const kCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.175, 0.145, 0.055),
    new THREE.Vector3(-0.06, 0.165, 0.082),
    new THREE.Vector3(0.06, 0.165, 0.082),
    new THREE.Vector3(0.175, 0.145, 0.055),
  ]);
  const knuckleGeom = finalizeGarmentGeometry(new THREE.TubeGeometry(kCurve, 16, 0.036, 10, false));

  // Hollow double-walled contoured wrist cuff & dark wrist opening cavity
  const cSegU = 30;
  const cSegV = 10;
  const cPos: number[] = [];
  const cUv: number[] = [];
  const clPos: number[] = [];
  const clUv: number[] = [];
  for (let iv = 0; iv <= cSegV; iv++) {
    const k = iv / cSegV;
    const isReturn = k > 0.72;
    const v = isReturn ? 1 - (k - 0.72) / 0.28 : k / 0.72;
    const y = THREE.MathUtils.lerp(-0.41, -0.19, v);
    const rx = THREE.MathUtils.lerp(0.174, 0.152, v) + (isReturn ? -0.016 : 0);
    const rz = THREE.MathUtils.lerp(0.098, 0.084, v) + (isReturn ? -0.012 : 0);
    for (let iu = 0; iu <= cSegU; iu++) {
      const u = iu / cSegU;
      const th = u * Math.PI * 2;
      cPos.push(Math.sin(th) * rx, y, Math.cos(th) * rz);
      cUv.push(u * 2, v);

      const linV = iv / cSegV;
      clPos.push(Math.sin(th) * 0.142, THREE.MathUtils.lerp(-0.4, -0.16, linV), Math.cos(th) * 0.075);
      clUv.push(u * 2, linV);
    }
  }
  const cuffGeom = buildGridGeometry(cSegU, cSegV, cPos, cUv);
  const cuffLiningGeom = buildGridGeometry(cSegU, cSegV, clPos, clUv, true);

  // Curved Velcro strap wrapping hollow cuff
  const strapGeom = finalizeGarmentGeometry(
    new THREE.CylinderGeometry(0.168, 0.172, 0.072, 28, 1, true, -Math.PI * 0.45, Math.PI * 1.15),
  );
  strapGeom.scale(1, 1, 0.62);
  strapGeom.translate(0, -0.31, 0);

  // Beveled rounded buckle clasp (replaces hard box)
  const buckleGeom = createBeveledBoxGeometry(0.056, 0.064, 0.022, 0.014);
  buckleGeom.translate(side * 0.138, -0.31, 0.096);

  return { palmGeom, cuffGeom, cuffLiningGeom, knuckleGeom, fingerGeoms, thumbGeom, strapGeom, buckleGeom };
}

export interface HatGeometries {
  hatStyle: 'cap' | 'bucket' | 'beanie';
  crownGeom: THREE.BufferGeometry;
  innerGeom: THREE.BufferGeometry;
  brimOrCuffGeom: THREE.BufferGeometry;
  bandOrUnderBrimGeom: THREE.BufferGeometry;
  stitchGeoms: THREE.BufferGeometry[];
  snapStrapGeom?: THREE.BufferGeometry;
  buttonGeom?: THREE.BufferGeometry;
}

/**
 * Custom sculpted geometry builder for all 3 Hat silhouettes (Snapback Cap, Bucket Hat, Ribbed Beanie)
 * with authentic hollow interior sweatband cavities, thick double-walled brims/cuffs, and curved hardware.
 */
export function createSculptedHatGeometries(
  hatStyle: 'cap' | 'bucket' | 'beanie',
  widthScale: number,
  lengthScale: number,
): HatGeometries {
  const w = widthScale;
  const l = lengthScale;

  if (hatStyle === 'bucket') {
    const segU = 46;
    const segV = 18;
    const cPos: number[] = [];
    const cUv: number[] = [];
    const iPos: number[] = [];
    const iUv: number[] = [];

    for (let iv = 0; iv <= segV; iv++) {
      const k = iv / segV; // 0 = lower band -> 0.72 = crown shoulder -> 1.0 = slightly dished flat top center
      const isTop = k > 0.68;
      const tSide = Math.min(1, k / 0.68);
      const tCap = isTop ? (k - 0.68) / 0.32 : 0;
      const rx = (isTop ? THREE.MathUtils.lerp(0.415, 0.02, tCap) : THREE.MathUtils.lerp(0.51, 0.415, tSide)) * w;
      const rz = rx * 1.04;
      const y = isTop
        ? (0.45 - Math.sin(tCap * Math.PI * 0.5) * 0.026) * l
        : THREE.MathUtils.lerp(-0.01, 0.45, tSide) * l;

      for (let iu = 0; iu <= segU; iu++) {
        const u = iu / segU;
        const th = u * Math.PI * 2;
        const seamWave = Math.sin(th * 4) * 0.004;
        cPos.push(Math.sin(th) * (rx + seamWave), y, Math.cos(th) * (rz + seamWave));
        cUv.push(u * 2, k);

        // Recessed inner cavity wall
        const irx = THREE.MathUtils.lerp(0.49, 0.36, k) * w;
        const iy = THREE.MathUtils.lerp(-0.01, 0.38, k) * l;
        iPos.push(Math.sin(th) * irx, iy, Math.cos(th) * irx * 1.04);
        iUv.push(u * 2, k);
      }
    }

    // Sloped wavy brim with thick rolled edge binding
    const bSegV = 12;
    const bPos: number[] = [];
    const bUv: number[] = [];
    for (let iv = 0; iv <= bSegV; iv++) {
      const k = iv / bSegV;
      const isReturn = k > 0.76;
      const v = isReturn ? 1 - (k - 0.76) / 0.24 : k / 0.76;
      const r = THREE.MathUtils.lerp(0.505, 0.8, v) * w;
      const yBase = THREE.MathUtils.lerp(0.0, -0.22, Math.pow(v, 0.92)) * l - (isReturn ? 0.014 : 0);
      for (let iu = 0; iu <= segU; iu++) {
        const u = iu / segU;
        const th = u * Math.PI * 2;
        const wave = Math.sin(th * 2 + 0.6) * 0.016 * v;
        bPos.push(Math.sin(th) * r, yBase + wave, Math.cos(th) * r * 1.04);
        bUv.push(u * 3, v);
      }
    }

    // Crown webbing band
    const bandPos: number[] = [];
    const bandUv: number[] = [];
    for (let iv = 0; iv <= 6; iv++) {
      const v = iv / 6;
      const r = THREE.MathUtils.lerp(0.514, 0.494, v) * w;
      const y = THREE.MathUtils.lerp(0.0, 0.095, v) * l;
      for (let iu = 0; iu <= segU; iu++) {
        const u = iu / segU;
        const th = u * Math.PI * 2;
        bandPos.push(Math.sin(th) * r, y, Math.cos(th) * r * 1.04);
        bandUv.push(u * 3, v);
      }
    }

    // Concentric bucket brim topstitching rings
    const stitchGeoms = [0.35, 0.65, 0.9].map((vRing) => {
      const pts: THREE.Vector3[] = [];
      const r = THREE.MathUtils.lerp(0.505, 0.8, vRing) * w;
      const yBase = THREE.MathUtils.lerp(0.0, -0.22, Math.pow(vRing, 0.92)) * l + 0.004;
      for (let i = 0; i <= 36; i++) {
        const th = (i / 36) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.sin(th) * r, yBase + Math.sin(th * 2 + 0.6) * 0.016 * vRing, Math.cos(th) * r * 1.04));
      }
      return finalizeGarmentGeometry(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 40, 0.0045, 6, true));
    });

    return {
      hatStyle: 'bucket',
      crownGeom: buildGridGeometry(segU, segV, cPos, cUv),
      innerGeom: buildGridGeometry(segU, segV, iPos, iUv, true),
      brimOrCuffGeom: buildGridGeometry(segU, bSegV, bPos, bUv, true),
      bandOrUnderBrimGeom: buildGridGeometry(segU, 6, bandPos, bandUv),
      stitchGeoms,
    };
  }

  if (hatStyle === 'beanie') {
    const segU = 54;
    const segV = 22;
    const cPos: number[] = [];
    const cUv: number[] = [];
    const iPos: number[] = [];
    const iUv: number[] = [];

    for (let iv = 0; iv <= segV; iv++) {
      const v = iv / segV; // 0 = base rim -> 1 = crown apex
      const phi = v * Math.PI * 0.5;
      const cosPhi = Math.max(0.008, Math.cos(phi));
      const r = cosPhi * 0.49 * w;
      const y = (0.06 + Math.sin(phi) * 0.56) * l;
      for (let iu = 0; iu <= segU; iu++) {
        const u = iu / segU;
        const th = u * Math.PI * 2;
        const rib = Math.sin(th * 28) * 0.008 * (1 - v * 0.7);
        const dart = Math.sin(th * 6) * 0.005 * Math.sin(v * Math.PI);
        cPos.push(Math.sin(th) * (r + rib + dart), y, Math.cos(th) * (r + rib + dart) * 1.04);
        cUv.push(u * 4, v);

        const ir = cosPhi * 0.44 * w;
        iPos.push(Math.sin(th) * ir, y - 0.03, Math.cos(th) * ir * 1.04);
        iUv.push(u * 2, v);
      }
    }

    // Double-walled folded ribbed turn-up cuff
    const cuffV = 14;
    const fPos: number[] = [];
    const fUv: number[] = [];
    for (let iv = 0; iv <= cuffV; iv++) {
      const k = iv / cuffV;
      const isReturn = k > 0.72;
      const v = isReturn ? 1 - (k - 0.72) / 0.28 : k / 0.72;
      const y = THREE.MathUtils.lerp(-0.11, 0.165, v) * l;
      const bulge = Math.sin(v * Math.PI) * 0.018;
      const inset = isReturn ? -0.025 * ((k - 0.72) / 0.28) : 0;
      for (let iu = 0; iu <= segU; iu++) {
        const u = iu / segU;
        const th = u * Math.PI * 2;
        const rib = Math.sin(th * 28) * 0.009;
        const r = (0.515 + bulge + inset + rib) * w;
        fPos.push(Math.sin(th) * r, y, Math.cos(th) * r * 1.04);
        fUv.push(u * 4, v);
      }
    }

    // 6-dart crown stitch ribs
    const stitchGeoms = Array.from({ length: 6 }, (_, i) => {
      const th = (i / 6) * Math.PI * 2;
      const pts: THREE.Vector3[] = [];
      for (let j = 0; j <= 10; j++) {
        const v = j / 10;
        const phi = v * Math.PI * 0.5;
        const r = (Math.cos(phi) * 0.495) * w;
        const y = (0.06 + Math.sin(phi) * 0.562) * l;
        pts.push(new THREE.Vector3(Math.sin(th) * r, y, Math.cos(th) * r * 1.04));
      }
      return finalizeGarmentGeometry(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 12, 0.005, 6, false));
    });

    return {
      hatStyle: 'beanie',
      crownGeom: buildGridGeometry(segU, segV, cPos, cUv),
      innerGeom: buildGridGeometry(segU, segV, iPos, iUv, true),
      brimOrCuffGeom: buildGridGeometry(segU, cuffV, fPos, fUv),
      bandOrUnderBrimGeom: buildGridGeometry(segU, cuffV, fPos, fUv),
      stitchGeoms,
    };
  }

  // Structured 6-Panel Snapback Cap with rear keyhole cutout, recessed inner sweatband, curved visor & snap strap
  const segU = 48;
  const segV = 20;
  const cPos: number[] = [];
  const cUv: number[] = [];
  const iPos: number[] = [];
  const iUv: number[] = [];

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV;
    const phi = v * Math.PI * 0.5;
    const cosPhi = Math.max(0.008, Math.cos(phi));
    const baseR = cosPhi * 0.525 * w;
    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const th = u * Math.PI * 2;
      const sx = Math.sin(th);
      const sz = Math.cos(th);
      // Keyhole cutout arch at center back (-Z)
      const backKeyhole = sz < -0.78 ? Math.max(0, (-sz - 0.78) / 0.22) * (1 - Math.min(1, v * 2.8)) * 0.14 : 0;
      const goreRib = Math.pow(Math.abs(Math.sin(th * 3)), 18) * -0.005 * Math.sin(v * Math.PI);
      const y = (backKeyhole + Math.sin(phi) * 0.495) * l;

      cPos.push(sx * (baseR + goreRib), y, sz * (baseR + goreRib) * 1.06);
      cUv.push(u * 2, v);

      const ir = cosPhi * 0.492 * w;
      iPos.push(sx * ir, y - 0.012, sz * ir * 1.06);
      iUv.push(u * 2, v);
    }
  }

  const brimRaw = createCapBrimGeometry();
  brimRaw.scale(w, l, w);
  const underBrimRaw = brimRaw.clone();
  underBrimRaw.translate(0, -0.016 * l, 0);

  // Curved perforated snapback strap across rear keyhole
  const strapPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 12; i++) {
    const k = i / 12;
    const th = THREE.MathUtils.lerp(Math.PI - 0.36, Math.PI + 0.36, k);
    strapPts.push(new THREE.Vector3(Math.sin(th) * 0.525 * w, 0.055 * l, Math.cos(th) * 0.558 * w));
  }
  const snapStrapGeom = finalizeGarmentGeometry(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(strapPts), 16, 0.024, 8, false),
  );
  snapStrapGeom.scale(1, 1.35, 0.6);

  const stitchGeoms = Array.from({ length: 6 }, (_, i) => {
    const th = (i / 6) * Math.PI * 2;
    const pts: THREE.Vector3[] = [];
    for (let j = 0; j <= 10; j++) {
      const phi = (j / 10) * Math.PI * 0.5;
      const r = Math.cos(phi) * 0.529 * w;
      pts.push(new THREE.Vector3(Math.sin(th) * r, Math.sin(phi) * 0.498 * l, Math.cos(th) * r * 1.06));
    }
    return finalizeGarmentGeometry(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 12, 0.0045, 6, false));
  });

  const buttonGeom = finalizeGarmentGeometry(new THREE.CylinderGeometry(0.044, 0.046, 0.022, 18));
  buttonGeom.translate(0, 0.495 * l, 0);

  return {
    hatStyle: 'cap',
    crownGeom: buildGridGeometry(segU, segV, cPos, cUv),
    innerGeom: buildGridGeometry(segU, segV, iPos, iUv, true),
    brimOrCuffGeom: brimRaw,
    bandOrUnderBrimGeom: underBrimRaw,
    stitchGeoms,
    snapStrapGeom,
    buttonGeom,
  };
}

/**
 * Beveled rounded bag / pocket body helper replacing hard-edged box primitives.
 */
export function createBeveledBoxGeometry(
  width: number,
  height: number,
  depth: number,
  radius = 0.06,
): THREE.BufferGeometry {
  const w = Math.max(0.01, width - radius * 2);
  const h = Math.max(0.01, height - radius * 2);
  const hw = w * 0.5;
  const hh = h * 0.5;

  const shape = new THREE.Shape();
  shape.moveTo(-hw, -hh - radius);
  shape.lineTo(hw, -hh - radius);
  shape.quadraticCurveTo(hw + radius, -hh - radius, hw + radius, -hh);
  shape.lineTo(hw + radius, hh);
  shape.quadraticCurveTo(hw + radius, hh + radius, hw, hh + radius);
  shape.lineTo(-hw, hh + radius);
  shape.quadraticCurveTo(-hw - radius, hh + radius, -hw - radius, hh);
  shape.lineTo(-hw - radius, -hh);
  shape.quadraticCurveTo(-hw - radius, -hh - radius, -hw, -hh - radius);

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.01, depth - radius * 0.8),
    bevelEnabled: true,
    bevelThickness: radius * 0.45,
    bevelSize: radius * 0.45,
    bevelSegments: 3,
    curveSegments: 10,
  });
  geom.center();
  return finalizeGarmentGeometry(geom);
}

/**
 * Sculpted double-faced curved visor brim for a 6-panel snapback cap.
 */
export function createCapBrimGeometry(): THREE.BufferGeometry {
  const segU = 34;
  const segV = 14;
  const positions: number[] = [];
  const uvs: number[] = [];

  for (let iv = 0; iv <= segV; iv++) {
    const k = iv / segV;
    const isUnder = k > 0.78;
    const v = isUnder ? 1 - (k - 0.78) / 0.22 : k / 0.78;
    const thicknessDrop = isUnder ? -0.014 : 0;

    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const ang = (u - 0.5) * Math.PI * 0.94;
      const innerR = 0.518;
      const reach = 0.44 * Math.pow(Math.cos(ang * 0.85), 0.72);
      const r = innerR + v * reach;
      const curveDown = -Math.pow(Math.abs(u - 0.5) * 2, 1.9) * 0.08 * v - v * 0.03;
      positions.push(Math.sin(ang) * r, -0.018 + curveDown + thicknessDrop, Math.cos(ang) * r * 1.06);
      uvs.push(u, v);
    }
  }

  return buildGridGeometry(segU, segV, positions, uvs, true);
}
