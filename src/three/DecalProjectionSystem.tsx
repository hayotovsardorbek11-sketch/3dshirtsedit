import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useThree, type ThreeEvent } from '@react-three/fiber';
import { TransformControls } from '@react-three/drei';
import { DecalGeometry } from 'three/examples/jsm/geometries/DecalGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { renderSingleDecalTexture, type RenderedDecalTexture } from './decalCanvas';
import type {
  DecalLayer,
  GarmentCategory,
  GarmentTailoring,
  GizmoAxisFilter,
  GizmoMode,
  GizmoSpace,
  GizmoTarget,
  TextureResolution,
} from '../types/studio';

export interface ResolvedDecalTransform {
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
}

interface DecalProjectionSystemProps {
  garmentRoot: THREE.Group | null;
  decals: DecalLayer[];
  selectedDecalId: string | null;
  onSelectDecal: (id: string | null) => void;
  onUpdateDecalTransform: (id: string, patch: Partial<DecalLayer>, commit?: boolean) => void;
  gizmoMode: GizmoMode;
  gizmoSpace: GizmoSpace;
  gizmoAxis: GizmoAxisFilter;
  gizmoTarget: GizmoTarget;
  textureResolution: TextureResolution;
  clayPreview: boolean;
  category: GarmentCategory;
  tailoring: GarmentTailoring;
  geometryVersion: number;
  isSoftwareGl: boolean;
  onGizmoDraggingChange?: (dragging: boolean) => void;
  onSyncOrbitEnabled?: (enabled: boolean) => void;
  snapRequestCounter?: number;
}

const _raycaster = new THREE.Raycaster();
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _nA = new THREE.Vector3();
const _nB = new THREE.Vector3();
const _nC = new THREE.Vector3();
const _bary = new THREE.Vector3();
const _localPt = new THREE.Vector3();
const _invMeshMat = new THREE.Matrix4();
const _normMat = new THREE.Matrix3();
const _lookMat = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _rootInv = new THREE.Matrix4();
const _worldPos = new THREE.Vector3();
const _worldQuat = new THREE.Quaternion();
const _worldEuler = new THREE.Euler();
const _worldScale = new THREE.Vector3();
const _box = new THREE.Box3();
const _sphere = new THREE.Sphere();

/**
 * Computes smoothly interpolated surface normal in world space using triangle barycentric weights.
 * Falls back cleanly to geometric face normal if vertex normals are absent.
 */
function computeInterpolatedHitNormalWorld(hit: THREE.Intersection): THREE.Vector3 {
  const normalWorld = new THREE.Vector3(0, 0, 1);
  if (!hit.face) return normalWorld;

  const mesh = hit.object as THREE.Mesh;
  const geom = mesh.geometry;
  const posAttr = geom?.getAttribute('position');
  const normAttr = geom?.getAttribute('normal');

  _normMat.getNormalMatrix(mesh.matrixWorld);

  if (posAttr && normAttr) {
    _invMeshMat.copy(mesh.matrixWorld).invert();
    _localPt.copy(hit.point).applyMatrix4(_invMeshMat);

    _vA.fromBufferAttribute(posAttr, hit.face.a);
    _vB.fromBufferAttribute(posAttr, hit.face.b);
    _vC.fromBufferAttribute(posAttr, hit.face.c);

    if (THREE.Triangle.getBarycoord(_localPt, _vA, _vB, _vC, _bary)) {
      _nA.fromBufferAttribute(normAttr, hit.face.a);
      _nB.fromBufferAttribute(normAttr, hit.face.b);
      _nC.fromBufferAttribute(normAttr, hit.face.c);
      const interpLocal = new THREE.Vector3()
        .addScaledVector(_nA, _bary.x)
        .addScaledVector(_nB, _bary.y)
        .addScaledVector(_nC, _bary.z);
      if (interpLocal.lengthSq() > 1e-10) {
        interpLocal.normalize();
        return interpLocal.applyMatrix3(_normMat).normalize();
      }
    }
  }

  return hit.face.normal.clone().applyMatrix3(_normMat).normalize();
}

/**
 * Collects all clothing surface meshes eligible for decal raycasting & projection,
 * excluding rendered decal overlays and gizmo helper objects.
 */
export function collectTargetMeshes(root: THREE.Object3D | null): THREE.Mesh[] {
  if (!root) return [];
  const list: THREE.Mesh[] = [];
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.visible) return;
    if (mesh.userData.isDecalMesh || mesh.userData.isGizmoHelper) return;
    if (mesh.userData.decalIgnore) return;
    const pos = mesh.geometry?.getAttribute('position');
    if (!pos || pos.count < 12) return;
    list.push(mesh);
  });
  return list;
}

/**
 * Converts a surface normal vector into an Euler orientation whose +Z faces outward along normal
 * and rotates around local Z by rollDeg.
 */
export function orientationFromNormal(
  normalLocal: THREE.Vector3,
  rollDeg = 0,
): [number, number, number] {
  const n = normalLocal.clone().normalize();
  const up = Math.abs(n.y) > 0.92 ? new THREE.Vector3(0, 0, -1) : new THREE.Vector3(0, 1, 0);
  const origin = new THREE.Vector3(0, 0, 0);
  _lookMat.lookAt(n, origin, up);
  _quat.setFromRotationMatrix(_lookMat);
  if (Math.abs(rollDeg) > 0.001) {
    const rollQ = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 0, 1),
      (-rollDeg * Math.PI) / 180,
    );
    _quat.multiply(rollQ);
  }
  _euler.setFromQuaternion(_quat, 'XYZ');
  return [_euler.x, _euler.y, _euler.z];
}

/**
 * Raycasts onto targetMeshes in garmentRoot local space to find surface contact point & normal.
 */
export function raycastGarmentSurfaceLocal(
  garmentRoot: THREE.Group,
  targetMeshes: THREE.Mesh[],
  originLocal: THREE.Vector3,
  dirLocal: THREE.Vector3,
): { point: THREE.Vector3; normal: THREE.Vector3 } | null {
  if (targetMeshes.length === 0) return null;
  garmentRoot.updateMatrixWorld(true);
  _rootInv.copy(garmentRoot.matrixWorld).invert();

  const originWorld = originLocal.clone().applyMatrix4(garmentRoot.matrixWorld);
  const dirWorld = dirLocal.clone().transformDirection(garmentRoot.matrixWorld).normalize();

  _raycaster.set(originWorld, dirWorld);
  const hits = _raycaster.intersectObjects(targetMeshes, false);
  if (hits.length === 0) return null;

  const hit = hits[0];
  const pointLocal = hit.point.clone().applyMatrix4(_rootInv);

  const normalWorld = computeInterpolatedHitNormalWorld(hit);
  // Transform normal into garmentRoot local space
  const normalLocal = normalWorld.clone().transformDirection(_rootInv).normalize();
  // Ensure normal faces toward incoming ray
  if (normalLocal.dot(dirLocal) > 0) {
    normalLocal.negate();
  }
  return { point: pointLocal, normal: normalLocal };
}

/**
 * Aligns an existing Euler orientation minimally so its local +Z axis faces hitNormal
 * while preserving the user's in-plane 3D rotation around the surface normal.
 */
export function alignOrientationToNormal(
  currentRotation: [number, number, number],
  hitNormal: THREE.Vector3,
): [number, number, number] {
  const targetN = hitNormal.clone().normalize();
  const qCurr = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(currentRotation[0], currentRotation[1], currentRotation[2], 'XYZ'),
  );
  const currFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(qCurr).normalize();
  if (currFwd.dot(targetN) < -0.999) {
    return orientationFromNormal(targetN, 0);
  }
  const deltaQ = new THREE.Quaternion().setFromUnitVectors(currFwd, targetN);
  const nextQ = deltaQ.multiply(qCurr);
  _euler.setFromQuaternion(nextQ, 'XYZ');
  return [_euler.x, _euler.y, _euler.z];
}

/**
 * Resolves a decal's 3D transform in garmentRoot local coordinates.
 * Uses stored position3D/rotation3D/scale3D when present, or auto-projects (zone, x, y, scale, rotation).
 */
export function resolveDecalTransform(
  layer: DecalLayer,
  aspectRatio: number,
  category: GarmentCategory,
  tailoring: GarmentTailoring,
  garmentRoot: THREE.Group | null,
  targetMeshes: THREE.Mesh[],
): ResolvedDecalTransform {
  const depth = Math.max(0.08, layer.scale3D?.[2] ?? layer.decalDepth ?? 0.36);

  if (layer.position3D && layer.rotation3D && layer.scale3D) {
    return {
      position: layer.position3D,
      rotation: layer.rotation3D,
      scale: [layer.scale3D[0], layer.scale3D[1], depth],
    };
  }

  const baseSize =
    layer.zone === 'pocket'
      ? 0.28
      : category === 'hat'
        ? 0.28
        : category === 'shoes' || category === 'gloves'
          ? 0.22
          : layer.zone === 'leftSleeve' || layer.zone === 'rightSleeve'
            ? 0.26
            : category === 'pants' || category === 'shorts'
              ? 0.34
              : 0.48;

  const uniform = Math.max(0.12, layer.scale);
  const defaultW = baseSize * uniform * (aspectRatio >= 1 ? 1 : aspectRatio);
  const defaultH = baseSize * uniform * (aspectRatio >= 1 ? 1 / Math.max(0.4, aspectRatio) : 1);
  const w = layer.scale3D ? layer.scale3D[0] : defaultW;
  const h = layer.scale3D ? layer.scale3D[1] : defaultH;

  if (garmentRoot && targetMeshes.length > 0) {
    garmentRoot.updateMatrixWorld(true);
    _rootInv.copy(garmentRoot.matrixWorld).invert();
    const localBox = new THREE.Box3();
    for (const m of targetMeshes) {
      m.geometry.computeBoundingBox();
      if (!m.geometry.boundingBox) continue;
      const b = m.geometry.boundingBox.clone();
      const relMat = new THREE.Matrix4().multiplyMatrices(_rootInv, m.matrixWorld);
      b.applyMatrix4(relMat);
      localBox.union(b);
    }
    const center = new THREE.Vector3();
    const size = new THREE.Vector3();
    localBox.getCenter(center);
    localBox.getSize(size);

    const spanX = Math.max(0.24, size.x * 0.32);
    const spanY = Math.max(0.24, size.y * 0.34);
    const spanZ = Math.max(0.2, size.z * 0.3);

    const origin = new THREE.Vector3();
    const dir = new THREE.Vector3(0, 0, -1);

    if (layer.zone === 'pocket') {
      if (category === 'pants' || category === 'shorts') {
        // Target outer right cargo/thigh pocket
        origin.set(
          center.x + size.x * 0.85,
          center.y - size.y * 0.04 + layer.y * spanY * 0.22,
          localBox.max.z + 1.0,
        );
        dir.set(-0.68, 0, -0.73).normalize();
      } else if (tailoring.pocketStyle === 'chest') {
        origin.set(
          center.x - size.x * 0.18 + layer.x * spanX * 0.25,
          center.y + size.y * 0.15 + layer.y * spanY * 0.2,
          localBox.max.z + 1.5,
        );
        dir.set(0, 0, -1);
      } else {
        // Lower kangaroo / welt pocket region
        origin.set(
          center.x + layer.x * spanX * 0.45,
          localBox.min.y + size.y * 0.26 + layer.y * spanY * 0.22,
          localBox.max.z + 1.5,
        );
        dir.set(0, 0, -1);
      }
    } else if (layer.zone === 'back') {
      origin.set(center.x - layer.x * spanX, center.y + layer.y * spanY, localBox.min.z - 1.5);
      dir.set(0, 0, 1);
    } else if (layer.zone === 'leftSleeve') {
      origin.set(
        localBox.min.x - 1.5,
        center.y + (category === 'shoes' ? -0.02 : 0.08) + layer.y * spanY * 0.55,
        center.z + layer.x * spanZ,
      );
      dir.set(1, 0, 0);
    } else if (layer.zone === 'rightSleeve') {
      origin.set(
        localBox.max.x + 1.5,
        center.y + (category === 'shoes' ? -0.02 : 0.08) + layer.y * spanY * 0.55,
        center.z - layer.x * spanZ,
      );
      dir.set(-1, 0, 0);
    } else {
      // 'front' with category-aware elevation
      if (category === 'hat') {
        origin.set(
          center.x + layer.x * spanX * 0.55,
          center.y + size.y * 0.12 + layer.y * spanY * 0.4,
          localBox.max.z + 1.5,
        );
        dir.set(0, -0.18, -1).normalize();
      } else if (category === 'shoes') {
        // Project onto lateral quarter panel so sneaker logos appear cleanly on the outer side
        origin.set(
          localBox.max.x + 1.4,
          center.y + layer.y * spanY * 0.35,
          center.z - size.z * 0.05 + layer.x * spanZ * 0.45,
        );
        dir.set(-1, -0.08, 0).normalize();
      } else if (category === 'gloves') {
        origin.set(
          center.x - size.x * 0.22 + layer.x * spanX * 0.35,
          center.y - size.y * 0.04 + layer.y * spanY * 0.35,
          localBox.max.z + 1.5,
        );
        dir.set(0, 0, -1);
      } else if (category === 'pants' || category === 'shorts') {
        origin.set(
          center.x + size.x * 0.2 + layer.x * spanX * 0.35,
          center.y + size.y * 0.1 + layer.y * spanY * 0.45,
          localBox.max.z + 1.5,
        );
        dir.set(0, 0, -1);
      } else {
        origin.set(center.x + layer.x * spanX, center.y + layer.y * spanY, localBox.max.z + 1.5);
        dir.set(0, 0, -1);
      }
    }

    let hit = raycastGarmentSurfaceLocal(garmentRoot, targetMeshes, origin, dir);
    if (!hit) {
      // Fallback ray aiming straight toward garment center so narrow sleeves/GLBs never miss surface contact
      const fallbackOrigin = new THREE.Vector3(
        layer.zone === 'leftSleeve'
          ? localBox.min.x - 1.5
          : layer.zone === 'rightSleeve'
            ? localBox.max.x + 1.5
            : center.x,
        center.y + (layer.zone === 'pocket' ? -size.y * 0.16 : 0.08),
        layer.zone === 'back'
          ? localBox.min.z - 1.5
          : layer.zone === 'leftSleeve' || layer.zone === 'rightSleeve'
            ? center.z
            : localBox.max.z + 1.5,
      );
      const fallbackDir = center.clone().sub(fallbackOrigin).normalize();
      hit = raycastGarmentSurfaceLocal(garmentRoot, targetMeshes, fallbackOrigin, fallbackDir);
    }
    if (hit) {
      return {
        position: [hit.point.x, hit.point.y, hit.point.z],
        rotation: orientationFromNormal(hit.normal, layer.rotation),
        scale: [w, h, depth],
      };
    }
  }

  // Fallback parametric surface estimate
  const fallbackZ = layer.zone === 'back' ? -0.32 : 0.32;
  const fallbackX =
    layer.zone === 'leftSleeve'
      ? -0.78
      : layer.zone === 'rightSleeve'
        ? 0.78
        : layer.zone === 'pocket' && (category === 'pants' || category === 'shorts')
          ? 0.34
          : layer.x * 0.28 * tailoring.width;
  const fallbackY = layer.zone === 'pocket' ? -0.22 : layer.y * 0.36 * tailoring.length;
  const fallbackNormal =
    layer.zone === 'back'
      ? new THREE.Vector3(0, 0, -1)
      : layer.zone === 'leftSleeve'
        ? new THREE.Vector3(-1, 0, 0)
        : layer.zone === 'rightSleeve'
          ? new THREE.Vector3(1, 0, 0)
          : new THREE.Vector3(0, 0, 1);

  return {
    position: [fallbackX, fallbackY, fallbackZ],
    rotation: orientationFromNormal(fallbackNormal, layer.rotation),
    scale: [w, h, depth],
  };
}

/**
 * Builds a single merged DecalGeometry projected onto all intersecting targetMeshes
 * and transforms its vertices cleanly back into garmentRoot local coordinates.
 */
function buildProjectedDecalGeometry(
  garmentRoot: THREE.Group,
  targetMeshes: THREE.Mesh[],
  transform: ResolvedDecalTransform,
  layerIndex: number,
  surfaceOffset = 0.006,
): THREE.BufferGeometry | null {
  if (targetMeshes.length === 0) return null;
  garmentRoot.updateMatrixWorld(true);
  _rootInv.copy(garmentRoot.matrixWorld).invert();

  // Compute decal projector in world space
  _vA.set(transform.position[0], transform.position[1], transform.position[2]);
  _worldPos.copy(_vA).applyMatrix4(garmentRoot.matrixWorld);

  _euler.set(transform.rotation[0], transform.rotation[1], transform.rotation[2], 'XYZ');
  _quat.setFromEuler(_euler);
  const projectorFwdLocal = new THREE.Vector3(0, 0, 1).applyQuaternion(_quat).normalize();
  garmentRoot.getWorldQuaternion(_worldQuat);
  _worldQuat.multiply(_quat);
  _worldEuler.setFromQuaternion(_worldQuat, 'XYZ');

  garmentRoot.getWorldScale(_worldScale);
  const wSize = new THREE.Vector3(
    Math.max(0.04, transform.scale[0]) * _worldScale.x,
    Math.max(0.04, transform.scale[1]) * _worldScale.y,
    Math.max(0.06, transform.scale[2]) * _worldScale.z,
  );

  const radius = wSize.length() * 0.58;
  _sphere.set(_worldPos, radius);

  const pieces: THREE.BufferGeometry[] = [];
  for (const mesh of targetMeshes) {
    mesh.updateMatrixWorld(true);
    mesh.geometry.computeBoundingBox();
    if (!mesh.geometry.boundingBox) continue;
    _box.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld);
    if (!_box.intersectsSphere(_sphere)) continue;

    try {
      const part = new DecalGeometry(mesh, _worldPos, _worldEuler, wSize);
      const posAttr = part.getAttribute('position');
      if (posAttr && posAttr.count >= 3) {
        // Transform from world space into garmentRoot local space so group animations & GLB export keep exact sync
        part.applyMatrix4(_rootInv);
        pieces.push(part);
      } else {
        part.dispose();
      }
    } catch {
      // Ignore degenerate single-mesh clip
    }
  }

  if (pieces.length === 0) return null;

  let merged: THREE.BufferGeometry;
  if (pieces.length === 1) {
    merged = pieces[0];
  } else {
    merged = mergeGeometries(pieces, false);
    pieces.forEach((p) => p.dispose());
  }

  if (!merged) return null;

  // Offset vertices along outward-verified surface normal so logos never sink inside cloth or z-fight
  const pos = merged.getAttribute('position');
  const norm = merged.getAttribute('normal');
  const clampedOffset = Math.max(0.001, Math.min(0.04, surfaceOffset));
  const push = clampedOffset + layerIndex * 0.0012;
  if (pos && norm) {
    for (let i = 0; i < pos.count; i++) {
      _vB.fromBufferAttribute(pos, i);
      _vC.fromBufferAttribute(norm, i);
      if (_vC.lengthSq() < 1e-10) {
        _vC.copy(projectorFwdLocal);
      } else {
        _vC.normalize();
        if (_vC.dot(projectorFwdLocal) < 0) {
          _vC.negate();
        }
      }
      norm.setXYZ(i, _vC.x, _vC.y, _vC.z);
      _vB.addScaledVector(_vC, push);
      pos.setXYZ(i, _vB.x, _vB.y, _vB.z);
    }
    pos.needsUpdate = true;
    norm.needsUpdate = true;
  }

  return merged;
}

export const DecalProjectionSystem: React.FC<DecalProjectionSystemProps> = ({
  garmentRoot,
  decals,
  selectedDecalId,
  onSelectDecal,
  onUpdateDecalTransform,
  gizmoMode,
  gizmoSpace,
  gizmoAxis,
  gizmoTarget,
  textureResolution,
  clayPreview,
  category,
  tailoring,
  geometryVersion,
  onGizmoDraggingChange,
  onSyncOrbitEnabled,
  snapRequestCounter = 0,
}) => {
  const { invalidate, camera, gl } = useThree();
  const [renderedTextures, setRenderedTextures] = useState<
    Record<string, RenderedDecalTexture>
  >({});
  const renderedTexturesRef = useRef<Record<string, RenderedDecalTexture>>({});
  const proxyRef = useRef<THREE.Group | null>(null);
  const [proxyObj, setProxyObj] = useState<THREE.Group | null>(null);
  const [tcInstance, setTcInstance] = useState<THREE.Object3D | null>(null);
  const lastDragCommitRef = useRef<number>(0);
  const isPlacingRef = useRef(false);
  const isDraggingGizmoRef = useRef(false);

  const handleProxyRef = useCallback((el: THREE.Group | null) => {
    proxyRef.current = el;
    setProxyObj((prev) => (prev === el ? prev : el));
  }, []);

  const handleTcRef = useCallback((el: unknown) => {
    const obj = (el as THREE.Object3D | null) ?? null;
    setTcInstance((prev) => (prev === obj ? prev : obj));
  }, []);

  const frameBoxGeom = useMemo(() => new THREE.BoxGeometry(1, 1, 0.16), []);
  useEffect(() => () => frameBoxGeom.dispose(), [frameBoxGeom]);

  // Key capturing texture-only fields (without spatial coordinates so gizmo dragging doesn't re-rasterize 4K logos!)
  const textureContentKey = useMemo(
    () =>
      JSON.stringify(
        decals.map((d) => ({
          id: d.id,
          visible: d.visible,
          kind: d.kind,
          opacity: d.opacity,
          color: d.color,
          accentColor: d.accentColor,
          emblemId: d.emblemId,
          imageDataUrl: d.imageDataUrl,
          processedImageDataUrl: d.processedImageDataUrl,
          removeBg: d.removeBg,
          text: d.text,
          fontFamily: d.fontFamily,
          outlineColor: d.outlineColor,
          outlineWidth: d.outlineWidth,
          letterSpacing: d.letterSpacing,
          textureResolution: d.textureResolution ?? textureResolution,
        })),
      ),
    [decals, textureResolution],
  );

  useEffect(() => {
    let cancelled = false;
    const active = decals.filter((d) => d.visible);
    Promise.all(
      active.map(async (layer) => {
        const res = await renderSingleDecalTexture(layer, textureResolution);
        return { id: layer.id, res };
      }),
    ).then((items) => {
      if (cancelled) {
        items.forEach((it) => it.res?.texture.dispose());
        return;
      }
      setRenderedTextures((prev) => {
        Object.values(prev).forEach((entry) => entry.texture.dispose());
        const next: Record<string, RenderedDecalTexture> = {};
        for (const it of items) {
          if (it.res) next[it.id] = it.res;
        }
        renderedTexturesRef.current = next;
        return next;
      });
      invalidate();
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [textureContentKey, invalidate]);

  // Clean up latest textures on unmount
  useEffect(() => {
    return () => {
      Object.values(renderedTexturesRef.current).forEach((entry) => entry.texture.dispose());
      renderedTexturesRef.current = {};
    };
  }, []);

  const targetMeshes = useMemo(
    () => collectTargetMeshes(garmentRoot),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [garmentRoot, geometryVersion, category, tailoring],
  );

  // Resolve 3D transform per visible decal
  const resolvedTransforms = useMemo(() => {
    const map: Record<string, ResolvedDecalTransform> = {};
    for (const layer of decals) {
      if (!layer.visible) continue;
      const aspect = renderedTextures[layer.id]?.aspectRatio ?? 1;
      map[layer.id] = resolveDecalTransform(
        layer,
        aspect,
        category,
        tailoring,
        garmentRoot,
        targetMeshes,
      );
    }
    return map;
  }, [decals, renderedTextures, category, tailoring, garmentRoot, targetMeshes]);

  // Build projected DecalGeometries
  const projectedGeoms = useMemo(() => {
    const out: Record<string, THREE.BufferGeometry> = {};
    if (!garmentRoot || targetMeshes.length === 0 || clayPreview) return out;

    decals.forEach((layer, idx) => {
      if (!layer.visible) return;
      const tf = resolvedTransforms[layer.id];
      if (!tf) return;
      const geom = buildProjectedDecalGeometry(
        garmentRoot,
        targetMeshes,
        tf,
        idx,
        layer.surfaceOffset ?? 0.006,
      );
      if (geom) {
        out[layer.id] = geom;
      }
    });
    return out;
  }, [decals, resolvedTransforms, garmentRoot, targetMeshes, clayPreview]);

  // Dispose DecalGeometries cleanly when rebuilt
  useEffect(() => {
    invalidate();
    return () => {
      Object.values(projectedGeoms).forEach((g) => g.dispose());
    };
  }, [projectedGeoms, invalidate]);

  // Sync proxy object transform whenever selected decal changes externally
  const selectedLayer = decals.find((d) => d.id === selectedDecalId && d.visible) ?? null;
  const selectedTransform = selectedLayer ? resolvedTransforms[selectedLayer.id] : null;

  useEffect(() => {
    // Do NOT fight active TransformControls or surface-place pointer drags mid-interaction
    if (isDraggingGizmoRef.current || isPlacingRef.current) return;
    if (!proxyRef.current || !selectedTransform) return;
    proxyRef.current.position.set(...selectedTransform.position);
    proxyRef.current.rotation.set(...selectedTransform.rotation);
    proxyRef.current.scale.set(...selectedTransform.scale);
    proxyRef.current.updateMatrixWorld(true);
  }, [selectedTransform]);

  // Explicit "Snap to Surface" handler (preserves existing roll angle)
  const snapSelectedToSurface = useCallback(() => {
    if (!selectedLayer || !selectedTransform || !garmentRoot || targetMeshes.length === 0) return;
    const pos = new THREE.Vector3(...selectedTransform.position);
    const eul = new THREE.Euler(...selectedTransform.rotation, 'XYZ');
    const fwd = new THREE.Vector3(0, 0, 1).applyEuler(eul).normalize();
    const rayOrigin = pos.clone().addScaledVector(fwd, 0.85);
    const rayDir = fwd.clone().negate();
    const hit = raycastGarmentSurfaceLocal(garmentRoot, targetMeshes, rayOrigin, rayDir);
    if (hit) {
      onUpdateDecalTransform(
        selectedLayer.id,
        {
          position3D: [hit.point.x, hit.point.y, hit.point.z],
          rotation3D: alignOrientationToNormal(selectedTransform.rotation, hit.normal),
          scale3D: selectedTransform.scale,
        },
        true,
      );
    }
  }, [selectedLayer, selectedTransform, garmentRoot, targetMeshes, onUpdateDecalTransform]);

  const prevSnapCounterRef = useRef(snapRequestCounter);
  useEffect(() => {
    if (snapRequestCounter !== prevSnapCounterRef.current) {
      prevSnapCounterRef.current = snapRequestCounter;
      snapSelectedToSurface();
    }
  }, [snapRequestCounter, snapSelectedToSurface]);

  // Direct Three.js dragging-changed listener prevents OrbitControls from moving on pointerdown
  useEffect(() => {
    if (!tcInstance) return;
    const ctrl = tcInstance as unknown as {
      addEventListener: (ev: string, fn: (e: { value: unknown }) => void) => void;
      removeEventListener: (ev: string, fn: (e: { value: unknown }) => void) => void;
    };
    const onDragChanged = (e: { value: unknown }) => {
      const dragging = Boolean(e.value);
      isDraggingGizmoRef.current = dragging;
      onSyncOrbitEnabled?.(!dragging);
      onGizmoDraggingChange?.(dragging);
    };
    ctrl.addEventListener('dragging-changed', onDragChanged);
    return () => {
      ctrl.removeEventListener('dragging-changed', onDragChanged);
      isDraggingGizmoRef.current = false;
      onSyncOrbitEnabled?.(true);
    };
  }, [tcInstance, onSyncOrbitEnabled, onGizmoDraggingChange]);

  // Surface-drag placement when gizmoMode === 'place' (direct click & drag over 3D garment)
  useEffect(() => {
    if (gizmoMode !== 'place' || !selectedLayer || !garmentRoot) return;
    const dom = gl.domElement;

    const projectPointerToGarment = (ev: PointerEvent, commit: boolean) => {
      if (targetMeshes.length === 0) return;
      const rect = dom.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((ev.clientX - rect.left) / rect.width) * 2 - 1,
        -((ev.clientY - rect.top) / rect.height) * 2 + 1,
      );
      garmentRoot.updateMatrixWorld(true);
      _rootInv.copy(garmentRoot.matrixWorld).invert();
      _raycaster.setFromCamera(ndc, camera);
      const hits = _raycaster.intersectObjects(targetMeshes, false);
      if (hits.length === 0) return;
      const hit = hits[0];
      const ptLocal = hit.point.clone().applyMatrix4(_rootInv);
      const normalWorld = computeInterpolatedHitNormalWorld(hit);
      const normalLocal = normalWorld.clone().transformDirection(_rootInv).normalize();
      if (normalLocal.dot(_raycaster.ray.direction.clone().transformDirection(_rootInv)) > 0) {
        normalLocal.negate();
      }
      const tf = resolvedTransforms[selectedLayer.id];
      const nextRot = tf?.rotation
        ? alignOrientationToNormal(tf.rotation, normalLocal)
        : orientationFromNormal(normalLocal, selectedLayer.rotation);
      onUpdateDecalTransform(
        selectedLayer.id,
        {
          position3D: [ptLocal.x, ptLocal.y, ptLocal.z],
          rotation3D: nextRot,
          scale3D: tf?.scale ?? [0.42, 0.42, selectedLayer.decalDepth ?? 0.36],
        },
        commit,
      );
    };

    const onPointerDown = (ev: PointerEvent) => {
      if (ev.button !== 0) return;
      const rect = dom.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((ev.clientX - rect.left) / rect.width) * 2 - 1,
        -((ev.clientY - rect.top) / rect.height) * 2 + 1,
      );
      _raycaster.setFromCamera(ndc, camera);
      if (_raycaster.intersectObjects(targetMeshes, false).length > 0) {
        isPlacingRef.current = true;
        onSyncOrbitEnabled?.(false);
        onGizmoDraggingChange?.(true);
        projectPointerToGarment(ev, false);
      }
    };
    const onPointerMove = (ev: PointerEvent) => {
      if (!isPlacingRef.current) return;
      const now = performance.now();
      if (now - lastDragCommitRef.current < 28) return;
      lastDragCommitRef.current = now;
      projectPointerToGarment(ev, false);
    };
    const onPointerUp = (ev: PointerEvent) => {
      if (!isPlacingRef.current) return;
      isPlacingRef.current = false;
      onSyncOrbitEnabled?.(true);
      onGizmoDraggingChange?.(false);
      projectPointerToGarment(ev, true);
    };

    dom.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      dom.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      if (isPlacingRef.current) {
        isPlacingRef.current = false;
        onSyncOrbitEnabled?.(true);
        onGizmoDraggingChange?.(false);
      }
    };
  }, [
    gizmoMode,
    selectedLayer,
    garmentRoot,
    targetMeshes,
    camera,
    gl,
    resolvedTransforms,
    onUpdateDecalTransform,
    onGizmoDraggingChange,
    onSyncOrbitEnabled,
  ]);

  const handleGizmoObjectChange = useCallback(() => {
    if (!proxyRef.current || !selectedLayer) return;
    const now = performance.now();
    if (now - lastDragCommitRef.current < 24) return;
    lastDragCommitRef.current = now;

    const p = proxyRef.current.position;
    const r = proxyRef.current.rotation;
    const s = proxyRef.current.scale;
    const sx = THREE.MathUtils.clamp(s.x, 0.05, 2.5);
    const sy = THREE.MathUtils.clamp(s.y, 0.05, 2.5);
    const sz = THREE.MathUtils.clamp(s.z, 0.08, 1.4);

    if (selectedLayer.snapToSurface && gizmoMode === 'translate' && garmentRoot && targetMeshes.length > 0) {
      const fwd = new THREE.Vector3(0, 0, 1).applyEuler(r).normalize();
      const hit = raycastGarmentSurfaceLocal(
        garmentRoot,
        targetMeshes,
        p.clone().addScaledVector(fwd, 0.65),
        fwd.clone().negate(),
      );
      if (hit) {
        onUpdateDecalTransform(
          selectedLayer.id,
          {
            position3D: [hit.point.x, hit.point.y, hit.point.z],
            rotation3D: alignOrientationToNormal([r.x, r.y, r.z], hit.normal),
            scale3D: [sx, sy, sz],
            decalDepth: sz,
          },
          false,
        );
        return;
      }
    }

    onUpdateDecalTransform(
      selectedLayer.id,
      {
        position3D: [p.x, p.y, p.z],
        rotation3D: [r.x, r.y, r.z],
        scale3D: [sx, sy, sz],
        decalDepth: sz,
      },
      false,
    );
  }, [selectedLayer, gizmoMode, garmentRoot, targetMeshes, onUpdateDecalTransform]);

  const handleGizmoMouseUp = useCallback(() => {
    isDraggingGizmoRef.current = false;
    onSyncOrbitEnabled?.(true);
    onGizmoDraggingChange?.(false);
    if (!proxyRef.current || !selectedLayer) return;
    const p = proxyRef.current.position;
    const r = proxyRef.current.rotation;
    const s = proxyRef.current.scale;
    const sx = THREE.MathUtils.clamp(s.x, 0.05, 2.5);
    const sy = THREE.MathUtils.clamp(s.y, 0.05, 2.5);
    const sz = THREE.MathUtils.clamp(s.z, 0.08, 1.4);

    // If snapToSurface is enabled while dragging Translate, auto-hug closest garment surface while keeping roll angle
    if (selectedLayer.snapToSurface && gizmoMode === 'translate' && garmentRoot && targetMeshes.length > 0) {
      const fwd = new THREE.Vector3(0, 0, 1).applyEuler(r).normalize();
      const hit = raycastGarmentSurfaceLocal(
        garmentRoot,
        targetMeshes,
        p.clone().addScaledVector(fwd, 0.65),
        fwd.clone().negate(),
      );
      if (hit) {
        onUpdateDecalTransform(
          selectedLayer.id,
          {
            position3D: [hit.point.x, hit.point.y, hit.point.z],
            rotation3D: alignOrientationToNormal([r.x, r.y, r.z], hit.normal),
            scale3D: [sx, sy, sz],
            decalDepth: sz,
          },
          true,
        );
        return;
      }
    }

    onUpdateDecalTransform(
      selectedLayer.id,
      {
        position3D: [p.x, p.y, p.z],
        rotation3D: [r.x, r.y, r.z],
        scale3D: [sx, sy, sz],
        decalDepth: sz,
      },
      true,
    );
  }, [selectedLayer, gizmoMode, garmentRoot, targetMeshes, onUpdateDecalTransform, onGizmoDraggingChange, onSyncOrbitEnabled]);

  const showTransformGizmo = Boolean(
    gizmoTarget === 'decal' && selectedLayer && selectedTransform && gizmoMode !== 'place',
  );
  const tcMode: 'translate' | 'rotate' | 'scale' =
    gizmoMode === 'rotate' ? 'rotate' : gizmoMode === 'scale' ? 'scale' : 'translate';

  return (
    <group name="decal_projection_layer">
      {/* Projected surface-conforming decal meshes (baked inside exportGroupRef) */}
      {!clayPreview &&
        decals.map((layer, idx) => {
          if (!layer.visible) return null;
          const geom = projectedGeoms[layer.id];
          const texEntry = renderedTextures[layer.id];
          if (!geom || !texEntry) return null;

          return (
            <mesh
              key={layer.id}
              name={`decal_mesh_${layer.id}`}
              geometry={geom}
              renderOrder={4 + idx}
              userData={{ isDecalMesh: true, decalId: layer.id }}
              onClick={(e: ThreeEvent<MouseEvent>) => {
                e.stopPropagation();
                onSelectDecal(layer.id);
              }}
            >
              <meshStandardMaterial
                map={texEntry.texture}
                transparent
                alphaTest={0.03}
                side={THREE.FrontSide}
                depthWrite={false}
                roughness={0.54}
                metalness={0.05}
                polygonOffset
                polygonOffsetFactor={-4 - idx}
                polygonOffsetUnits={-4 - idx}
              />
            </mesh>
          );
        })}

      {/* Blender-style interactive 3D gizmo + selection wireframe frame */}
      {gizmoTarget === 'decal' && selectedLayer && selectedTransform && (
        <>
          <group
            ref={handleProxyRef}
            name="decal_gizmo_proxy"
            userData={{ isGizmoHelper: true }}
            position={selectedTransform.position}
            rotation={selectedTransform.rotation}
            scale={selectedTransform.scale}
          >
            {/* Subtle neon-violet projector frame showing active decal bounds & projection depth */}
            <lineSegments userData={{ isGizmoHelper: true }}>
              <edgesGeometry args={[frameBoxGeom]} />
              <lineBasicMaterial color="#A855F7" transparent opacity={0.92} depthTest={false} />
            </lineSegments>
            {/* Forward surface normal indicator tick */}
            <mesh position={[0, 0, 0.16]} userData={{ isGizmoHelper: true }}>
              <sphereGeometry args={[0.028, 10, 10]} />
              <meshBasicMaterial color="#38BDF8" depthTest={false} />
            </mesh>
          </group>

          {showTransformGizmo && proxyObj && (
            <TransformControls
              ref={handleTcRef}
              object={proxyObj}
              mode={tcMode}
              space={gizmoSpace}
              size={0.86}
              showX={gizmoAxis === 'all' || gizmoAxis === 'X'}
              showY={gizmoAxis === 'all' || gizmoAxis === 'Y'}
              showZ={gizmoAxis === 'all' || gizmoAxis === 'Z'}
              onMouseDown={() => {
                isDraggingGizmoRef.current = true;
                onSyncOrbitEnabled?.(false);
                onGizmoDraggingChange?.(true);
              }}
              onMouseUp={() => {
                handleGizmoMouseUp();
              }}
              onObjectChange={handleGizmoObjectChange}
            />
          )}
        </>
      )}
    </group>
  );
};
