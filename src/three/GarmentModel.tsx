import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { TransformControls } from '@react-three/drei';
import { MATERIAL_PRESET_MAP, getPartConfig } from '../data/presets';
import {
  getFabricMaps,
  getPatternAlbedoTexture,
  getRibbedStripeTexture,
  loadCustomTextureMap,
} from './fabricTextures';
import {
  createBeltLoopsGeometry,
  createBeveledBoxGeometry,
  createCurvedTorsoPocketGeometry,
  createFittedCollarGeometry,
  createFlyPlacketGeometry,
  createFoldedLapelCollarGeometry,
  createHoodDrawcordsGeometry,
  createJeansPocketsGeometry,
  createKangarooPocketGeometry,
  createLegSideStripeGeometry,
  createLoftedTorsoGeometry,
  createLowerCuffGeometry,
  createLowerDrawcordsGeometry,
  createNeckWellGeometry,
  createPantsCargoPocketGeometry,
  createPlacketGeometry,
  createRibbedHemGeometry,
  createSculptedGloveGeometries,
  createSculptedHatGeometries,
  createSculptedHoodPairGeometry,
  createSculptedPelvisGeometry,
  createSculptedSleeve,
  createSculptedSneakerGeometries,
  createSleeveArmholeBindGeometry,
  createSleeveUtilityPocketGeometry,
  createTrouserLegGeometry,
  createUpperYokeSeamsGeometry,
  createWaistbandAndLiningGeometry,
  createWeltPocketGeometry,
  createZipperAssemblyGeometry,
  evalTorsoPoint,
} from './garmentGeometries';
import { DecalProjectionSystem } from './DecalProjectionSystem';
import type {
  DecalLayer,
  GarmentDesignState,
  GarmentPartId,
  GizmoAxisFilter,
  GizmoMode,
  GizmoSpace,
  GizmoTarget,
  PartMaterialConfig,
  TextureResolution,
} from '../types/studio';

interface GarmentModelProps {
  design: GarmentDesignState;
  wireframe: boolean;
  clayPreview: boolean;
  textureResolution: TextureResolution;
  selectedPart: GarmentPartId;
  onSelectPart: (part: GarmentPartId) => void;
  exportGroupRef: React.RefObject<THREE.Group | null>;
  customLoadedScene?: THREE.Group | null;
  selectedImportedSlot?: string | null;
  onSelectImportedSlot?: (slotId: string) => void;
  isSoftwareGl: boolean;
  // Interactive 3D Decal Projection + Gizmo props
  selectedDecalId: string | null;
  onSelectDecal: (id: string | null) => void;
  onUpdateDecalTransform: (id: string, patch: Partial<DecalLayer>, commit?: boolean) => void;
  gizmoMode: GizmoMode;
  gizmoSpace: GizmoSpace;
  gizmoAxis: GizmoAxisFilter;
  gizmoTarget: GizmoTarget;
  onSelectGizmoTarget: (target: GizmoTarget) => void;
  onUpdateModelTransform: (
    patch: {
      position?: [number, number, number];
      rotation?: [number, number, number];
      scaleXYZ?: [number, number, number];
    },
    commit?: boolean,
  ) => void;
  onGizmoDraggingChange?: (dragging: boolean) => void;
  onSyncOrbitEnabled?: (enabled: boolean) => void;
  snapRequestCounter?: number;
}

const SelectionBoxHighlight: React.FC<{
  target: THREE.Object3D | null;
  color?: string;
  depsKey?: string;
  partFilter?: GarmentPartId | null;
  slotGroupIndex?: number | null;
}> = ({ target, color = '#A855F7', depsKey, partFilter = null, slotGroupIndex = null }) => {
  const { scene } = useThree();
  useEffect(() => {
    if (!target) return;
    target.updateMatrixWorld(true);
    const box = new THREE.Box3();
    const vTmp = new THREE.Vector3();

    const matchesPart = (mesh: THREE.Mesh): boolean => {
      if (!partFilter) return true;
      const pid = mesh.userData?.garmentPartId as GarmentPartId | undefined;
      if (!pid) return false;
      if (partFilter === 'sleeves') {
        return pid === 'sleeves' || pid === 'leftSleeve' || pid === 'rightSleeve';
      }
      return pid === partFilter;
    };

    target.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || !mesh.visible) return;
      if (mesh.userData?.isDecalMesh || mesh.userData?.isGizmoHelper) return;
      if (!matchesPart(mesh)) return;

      if (slotGroupIndex !== null && slotGroupIndex !== undefined && mesh.geometry?.groups?.length) {
        const pos = mesh.geometry.getAttribute('position');
        const idx = mesh.geometry.index;
        if (pos) {
          for (const grp of mesh.geometry.groups) {
            if ((grp.materialIndex ?? 0) !== slotGroupIndex) continue;
            const end = Math.min(idx ? idx.count : pos.count, grp.start + grp.count);
            for (let i = grp.start; i < end; i++) {
              const vi = idx ? idx.getX(i) : i;
              vTmp.fromBufferAttribute(pos, vi).applyMatrix4(mesh.matrixWorld);
              box.expandByPoint(vTmp);
            }
          }
          return;
        }
      }

      mesh.geometry?.computeBoundingBox();
      if (!mesh.geometry?.boundingBox) return;
      const b = mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld);
      box.union(b);
    });

    // Fallback to whole target if part filter had no matching meshes
    if (box.isEmpty() && partFilter) {
      target.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh || !mesh.visible) return;
        if (mesh.userData?.isDecalMesh || mesh.userData?.isGizmoHelper) return;
        mesh.geometry?.computeBoundingBox();
        if (!mesh.geometry?.boundingBox) return;
        box.union(mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld));
      });
    }

    if (box.isEmpty()) return;
    box.expandByScalar(0.022);
    const helper = new THREE.Box3Helper(box, new THREE.Color(color));
    helper.userData.isGizmoHelper = true;
    const mat = helper.material as THREE.LineBasicMaterial;
    mat.transparent = true;
    mat.opacity = 0.72;
    scene.add(helper);
    return () => {
      scene.remove(helper);
      helper.geometry.dispose();
      mat.dispose();
    };
  }, [target, color, scene, depsKey, partFilter, slotGroupIndex]);
  return null;
};

interface CustomTexCache {
  albedo?: THREE.Texture | null;
  normal?: THREE.Texture | null;
  roughness?: THREE.Texture | null;
}

function configureClonedTex(
  src: THREE.Texture,
  repeatX: number,
  repeatY: number,
  isColor: boolean,
): THREE.Texture {
  const t = src.clone();
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.repeat.set(repeatX, repeatY);
  t.needsUpdate = true;
  return t;
}

function buildPbrMaterial(
  cfg: PartMaterialConfig,
  opts: {
    wireframe: boolean;
    clayPreview: boolean;
    iridescence: number;
    emissiveBoost?: number;
    emissiveColor?: string;
    doubleSide?: boolean;
    customMap?: THREE.CanvasTexture | null;
    customTexOverrides?: CustomTexCache;
    resolution: TextureResolution;
    isSoftwareGl: boolean;
  },
): THREE.MeshPhysicalMaterial {
  if (opts.clayPreview) {
    return new THREE.MeshPhysicalMaterial({
      color: '#C7C3D8',
      roughness: 0.72,
      metalness: 0.0,
      wireframe: opts.wireframe,
      side: opts.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
    });
  }

  const spec = MATERIAL_PRESET_MAP[cfg.materialType] ?? MATERIAL_PRESET_MAP.cotton;
  const effRes = (opts.isSoftwareGl
    ? Math.min(1024, opts.resolution)
    : opts.resolution) as TextureResolution;
  const { normalMap, roughnessMap, bumpMap, aoMap } = getFabricMaps(cfg.materialType, effRes);

  const albedo =
    opts.customMap ??
    opts.customTexOverrides?.albedo ??
    getPatternAlbedoTexture(cfg.materialType, cfg.color, cfg.pattern, cfg.patternColor, effRes);

  const tileX = cfg.uvTilingX ?? 1;
  const tileY = cfg.uvTilingY ?? 1;
  const patScale =
    cfg.pattern === 'lightning' || cfg.pattern === 'gradient'
      ? Math.max(0.8, Math.min(3.5, cfg.textureScale))
      : cfg.textureScale;

  const mapClone = configureClonedTex(
    albedo,
    opts.customMap ? tileX : patScale * tileX,
    opts.customMap ? tileY : patScale * tileY,
    true,
  );

  const normSrc = opts.customTexOverrides?.normal ?? normalMap;
  const normClone = configureClonedTex(
    normSrc,
    cfg.textureScale * tileX,
    cfg.textureScale * tileY,
    false,
  );

  const roughSrc = opts.customTexOverrides?.roughness ?? roughnessMap;
  const roughClone = configureClonedTex(
    roughSrc,
    cfg.textureScale * tileX,
    cfg.textureScale * tileY,
    false,
  );

  const bumpClone = configureClonedTex(
    bumpMap,
    cfg.textureScale * tileX,
    cfg.textureScale * tileY,
    false,
  );

  const aoClone = configureClonedTex(
    aoMap,
    cfg.textureScale * tileX,
    cfg.textureScale * tileY,
    false,
  );

  const hasEmissive = (opts.emissiveBoost ?? 0) > 0.01;
  const tintCustomAlbedo = Boolean(opts.customTexOverrides?.albedo);

  return new THREE.MeshPhysicalMaterial({
    color: tintCustomAlbedo ? cfg.color : '#FFFFFF',
    map: mapClone,
    normalMap: normClone,
    normalScale: new THREE.Vector2(cfg.normalScale * 0.68, cfg.normalScale * 0.68),
    bumpMap: bumpClone,
    bumpScale: (cfg.bumpScale ?? spec.bumpScale ?? 0.015) * 0.45,
    roughnessMap: roughClone,
    roughness: cfg.roughness,
    metalness: cfg.metalness,
    aoMap: aoClone,
    aoMapIntensity: cfg.aoIntensity ?? spec.aoIntensity ?? 0.4,
    sheen: opts.isSoftwareGl ? 0 : spec.sheen,
    sheenRoughness: spec.sheenRoughness,
    sheenColor: new THREE.Color(cfg.color).lerp(new THREE.Color('#FFFFFF'), 0.35),
    clearcoat: opts.isSoftwareGl ? 0 : spec.clearcoat,
    clearcoatRoughness: Math.max(0.08, cfg.roughness * 0.4),
    iridescence: opts.isSoftwareGl ? 0 : opts.iridescence,
    iridescenceIOR: 1.38,
    emissive: hasEmissive
      ? new THREE.Color(opts.emissiveColor ?? '#A855F7')
      : cfg.pattern === 'lightning'
        ? new THREE.Color(cfg.patternColor)
        : new THREE.Color('#000000'),
    emissiveIntensity: hasEmissive
      ? opts.emissiveBoost! * 0.65
      : cfg.pattern === 'lightning'
        ? 0.22
        : 0,
    transparent: cfg.opacity < 0.99,
    opacity: cfg.opacity,
    wireframe: opts.wireframe,
    side: opts.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
    envMapIntensity:
      cfg.materialType === 'metal'
        ? 1.45
        : cfg.materialType === 'leather' || cfg.materialType === 'silk'
          ? 1.05
          : cfg.materialType === 'nylon' || cfg.materialType === 'polyester' || cfg.materialType === 'techSports'
            ? 0.82
            : 0.65,
  });
}

export const GarmentModel: React.FC<GarmentModelProps> = ({
  design,
  wireframe,
  clayPreview,
  textureResolution,
  selectedPart,
  onSelectPart,
  exportGroupRef,
  customLoadedScene,
  selectedImportedSlot,
  onSelectImportedSlot,
  isSoftwareGl,
  selectedDecalId,
  onSelectDecal,
  onUpdateDecalTransform,
  gizmoMode,
  gizmoSpace,
  gizmoAxis,
  gizmoTarget,
  onSelectGizmoTarget,
  onUpdateModelTransform,
  onGizmoDraggingChange,
  onSyncOrbitEnabled,
  snapRequestCounter,
}) => {
  const floatRef = useRef<THREE.Group | null>(null);
  const [exportRootObj, setExportRootObj] = useState<THREE.Group | null>(null);
  const [modelTcInstance, setModelTcInstance] = useState<THREE.Object3D | null>(null);
  const lastModelDragRef = useRef<number>(0);
  const isChildGizmoDraggingRef = useRef<boolean>(false);
  const lastDragEndMsRef = useRef<number>(0);
  const { invalidate } = useThree();

  const handleRelayGizmoDragging = useCallback(
    (dragging: boolean) => {
      isChildGizmoDraggingRef.current = dragging;
      if (!dragging) {
        lastDragEndMsRef.current = performance.now();
      }
      onGizmoDraggingChange?.(dragging);
    },
    [onGizmoDraggingChange],
  );

  const handleExportGroupRef = useCallback(
    (el: THREE.Group | null) => {
      exportGroupRef.current = el;
      setExportRootObj((prev) => (prev === el ? prev : el));
    },
    [exportGroupRef],
  );

  const handleModelTcRef = useCallback((el: unknown) => {
    const obj = (el as THREE.Object3D | null) ?? null;
    setModelTcInstance((prev) => (prev === obj ? prev : obj));
  }, []);

  // Direct Three.js dragging-changed listener on model TransformControls
  useEffect(() => {
    if (!modelTcInstance) return;
    const ctrl = modelTcInstance as unknown as {
      addEventListener: (ev: string, fn: (e: { value: unknown }) => void) => void;
      removeEventListener: (ev: string, fn: (e: { value: unknown }) => void) => void;
    };
    const onDragChanged = (e: { value: unknown }) => {
      const dragging = Boolean(e.value);
      onSyncOrbitEnabled?.(!dragging);
      handleRelayGizmoDragging(dragging);
    };
    ctrl.addEventListener('dragging-changed', onDragChanged);
    return () => {
      ctrl.removeEventListener('dragging-changed', onDragChanged);
      onSyncOrbitEnabled?.(true);
    };
  }, [modelTcInstance, onSyncOrbitEnabled, handleRelayGizmoDragging]);

  const readRootTransform = useCallback(() => {
    if (!exportRootObj) return null;
    const p = exportRootObj.position;
    const r = exportRootObj.rotation;
    const s = exportRootObj.scale;
    return {
      position: [Number(p.x.toFixed(3)), Number(p.y.toFixed(3)), Number(p.z.toFixed(3))] as [
        number,
        number,
        number,
      ],
      rotation: [Number(r.x.toFixed(4)), Number(r.y.toFixed(4)), Number(r.z.toFixed(4))] as [
        number,
        number,
        number,
      ],
      scaleXYZ: [
        THREE.MathUtils.clamp(Number(s.x.toFixed(3)), 0.25, 3.0),
        THREE.MathUtils.clamp(Number(s.y.toFixed(3)), 0.25, 3.0),
        THREE.MathUtils.clamp(Number(s.z.toFixed(3)), 0.25, 3.0),
      ] as [number, number, number],
    };
  }, [exportRootObj]);

  const handleModelGizmoChange = useCallback(() => {
    const now = performance.now();
    if (now - lastModelDragRef.current < 24) return;
    lastModelDragRef.current = now;
    const tf = readRootTransform();
    if (tf) onUpdateModelTransform(tf, false);
  }, [readRootTransform, onUpdateModelTransform]);

  const handleModelGizmoUp = useCallback(() => {
    onSyncOrbitEnabled?.(true);
    handleRelayGizmoDragging(false);
    const tf = readRootTransform();
    if (tf) onUpdateModelTransform(tf, true);
  }, [readRootTransform, onUpdateModelTransform, onSyncOrbitEnabled, handleRelayGizmoDragging]);

  const selectedSlotLookup = useMemo(() => {
    if (!customLoadedScene || !selectedImportedSlot) {
      return { obj: null as THREE.Object3D | null, groupIndex: null as number | null };
    }
    let found: THREE.Object3D | null = null;
    let groupIndex: number | null = null;
    customLoadedScene.traverse((obj) => {
      if (found) return;
      const multiIds = obj.userData?.meshSlotIds as string[] | undefined;
      if (Array.isArray(multiIds)) {
        const idx = multiIds.indexOf(selectedImportedSlot);
        if (idx !== -1) {
          found = obj;
          groupIndex = idx;
          return;
        }
      }
      if (obj.userData?.meshSlotId === selectedImportedSlot) {
        found = obj;
        groupIndex = null;
      }
    });
    return { obj: found, groupIndex };
  }, [customLoadedScene, selectedImportedSlot]);

  // Load any user-uploaded custom material maps asynchronously
  const [customPartTexMap, setCustomPartTexMap] = useState<Record<string, CustomTexCache>>({});
  const customMapSignature = useMemo(
    () =>
      JSON.stringify({
        parts: Object.entries(design.parts).map(([k, v]) => [
          k,
          v.customAlbedoUrl,
          v.customNormalUrl,
          v.customRoughnessUrl,
        ]),
        overrides: Object.entries(design.importedPartOverrides ?? {}).map(([k, v]) => [
          k,
          v.customAlbedoUrl,
          v.customNormalUrl,
          v.customRoughnessUrl,
        ]),
      }),
    [design.parts, design.importedPartOverrides],
  );

  useEffect(() => {
    let cancelled = false;
    const entries: [string, PartMaterialConfig][] = [
      ...Object.entries(design.parts),
      ...Object.entries(design.importedPartOverrides ?? {}),
    ];
    const needed = entries.filter(
      ([, cfg]) => cfg.customAlbedoUrl || cfg.customNormalUrl || cfg.customRoughnessUrl,
    );
    if (needed.length === 0) {
      setCustomPartTexMap((prev) => (Object.keys(prev).length === 0 ? prev : {}));
      return;
    }
    Promise.all(
      needed.map(async ([key, cfg]) => {
        const [albedo, normal, roughness] = await Promise.all([
          cfg.customAlbedoUrl ? loadCustomTextureMap(cfg.customAlbedoUrl, true) : Promise.resolve(null),
          cfg.customNormalUrl ? loadCustomTextureMap(cfg.customNormalUrl, false) : Promise.resolve(null),
          cfg.customRoughnessUrl
            ? loadCustomTextureMap(cfg.customRoughnessUrl, false)
            : Promise.resolve(null),
        ]);
        return [key, { albedo, normal, roughness }] as const;
      }),
    ).then((loaded) => {
      if (cancelled) return;
      const next: Record<string, CustomTexCache> = {};
      for (const [k, v] of loaded) next[k] = v;
      setCustomPartTexMap(next);
      invalidate();
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customMapSignature, invalidate]);

  // Build PBR materials for all garment parts and dispose cleanly when replaced
  const materials = useMemo(() => {
    const { parts, tailoring, effects } = design;
    const ribTex = getRibbedStripeTexture(
      parts.trim.color,
      parts.stripe.color,
      tailoring.showStripes,
    );
    const baseOpts = {
      wireframe,
      clayPreview,
      iridescence: effects.iridescence,
      resolution: textureResolution,
      isSoftwareGl,
    };

    const leftSleeveCfg = getPartConfig(parts, 'leftSleeve');
    const rightSleeveCfg = getPartConfig(parts, 'rightSleeve');

    const map: Record<GarmentPartId | 'ribbedStripe', THREE.MeshPhysicalMaterial> = {
      body: buildPbrMaterial(parts.body, {
        ...baseOpts,
        doubleSide: true,
        customTexOverrides: customPartTexMap.body,
      }),
      sleeves: buildPbrMaterial(parts.sleeves, {
        ...baseOpts,
        doubleSide: true,
        customTexOverrides: customPartTexMap.sleeves,
      }),
      leftSleeve: buildPbrMaterial(leftSleeveCfg, {
        ...baseOpts,
        doubleSide: true,
        customTexOverrides: customPartTexMap.leftSleeve ?? customPartTexMap.sleeves,
      }),
      rightSleeve: buildPbrMaterial(rightSleeveCfg, {
        ...baseOpts,
        doubleSide: true,
        customTexOverrides: customPartTexMap.rightSleeve ?? customPartTexMap.sleeves,
      }),
      hood: buildPbrMaterial(parts.hood, {
        ...baseOpts,
        doubleSide: true,
        customTexOverrides: customPartTexMap.hood,
      }),
      trim: buildPbrMaterial(parts.trim, {
        ...baseOpts,
        doubleSide: true,
        customTexOverrides: customPartTexMap.trim,
      }),
      ribbedStripe: buildPbrMaterial(parts.trim, {
        ...baseOpts,
        doubleSide: true,
        customMap: ribTex,
      }),
      pockets: buildPbrMaterial(parts.pockets, {
        ...baseOpts,
        doubleSide: true,
        customTexOverrides: customPartTexMap.pockets,
      }),
      hardware: buildPbrMaterial(parts.hardware, {
        ...baseOpts,
        customTexOverrides: customPartTexMap.hardware,
      }),
      inner: buildPbrMaterial(parts.inner, {
        ...baseOpts,
        doubleSide: true,
        customTexOverrides: customPartTexMap.inner,
      }),
      stripe: buildPbrMaterial(parts.stripe, {
        ...baseOpts,
        emissiveBoost: effects.emissiveTrim,
        emissiveColor: effects.emissiveTrimColor,
        customTexOverrides: customPartTexMap.stripe,
      }),
      stitching: buildPbrMaterial(parts.stitching, {
        ...baseOpts,
        emissiveBoost: effects.emissiveTrim * 0.5,
        emissiveColor: effects.emissiveTrimColor,
        customTexOverrides: customPartTexMap.stitching,
      }),
    };
    return map;
  }, [
    design.parts,
    design.tailoring.showStripes,
    design.effects,
    wireframe,
    clayPreview,
    textureResolution,
    customPartTexMap,
    isSoftwareGl,
  ]);

  useEffect(() => {
    invalidate();
    return () => {
      Object.values(materials).forEach((m) => {
        m.map?.dispose();
        m.normalMap?.dispose();
        m.roughnessMap?.dispose();
        m.bumpMap?.dispose();
        m.aoMap?.dispose();
        m.dispose();
      });
    };
  }, [materials, invalidate]);

  // Apply live preserved/recolored/overridden materials to imported GLB/GLTF scene (full replacement slots)
  const importedSlotMaterials = useMemo(() => {
    const out: Record<string, THREE.MeshPhysicalMaterial> = {};
    const overrides = design.importedPartOverrides ?? {};
    for (const [slotId, cfg] of Object.entries(overrides)) {
      if (cfg.preserveOriginalTextures) continue;
      out[slotId] = buildPbrMaterial(cfg, {
        wireframe,
        clayPreview,
        iridescence: design.effects.iridescence,
        doubleSide: true,
        customTexOverrides: customPartTexMap[slotId],
        resolution: textureResolution,
        isSoftwareGl,
      });
    }
    return out;
  }, [
    design.importedPartOverrides,
    design.effects.iridescence,
    wireframe,
    clayPreview,
    customPartTexMap,
    textureResolution,
    isSoftwareGl,
  ]);

  useEffect(() => {
    return () => {
      Object.values(importedSlotMaterials).forEach((m) => {
        m.map?.dispose();
        m.normalMap?.dispose();
        m.roughnessMap?.dispose();
        m.bumpMap?.dispose();
        m.aoMap?.dispose();
        m.dispose();
      });
    };
  }, [importedSlotMaterials]);

  useEffect(() => {
    if (!customLoadedScene) return;
    const keepOriginal = design.keepOriginalMaterials !== false;
    const overrides = design.importedPartOverrides ?? {};
    const createdTempMats: THREE.Material[] = [];

    const resolveSlotMaterial = (
      slotId: string | undefined,
      origMat: THREE.Material | undefined,
    ): THREE.Material => {
      if (clayPreview) return materials.body;
      if (slotId && importedSlotMaterials[slotId]) {
        return importedSlotMaterials[slotId];
      }
      const ov = slotId ? overrides[slotId] : undefined;
      if (ov?.preserveOriginalTextures && origMat) {
        const cloned = origMat.clone();
        const std = cloned as THREE.MeshStandardMaterial;
        if (std.isMeshStandardMaterial) {
          std.wireframe = wireframe;
          if (std.color) std.color.set(ov.color);
          if (typeof ov.roughness === 'number') std.roughness = ov.roughness;
          if (typeof ov.metalness === 'number') std.metalness = ov.metalness;
          if (typeof ov.opacity === 'number') {
            std.transparent = ov.opacity < 0.99;
            std.opacity = ov.opacity;
          }
        }
        createdTempMats.push(cloned);
        return cloned;
      }
      if (keepOriginal && origMat) {
        const cloned = origMat.clone();
        const std = cloned as THREE.MeshStandardMaterial;
        if (std.isMeshStandardMaterial) {
          std.wireframe = wireframe;
        }
        createdTempMats.push(cloned);
        return cloned;
      }
      return materials.body;
    };

    customLoadedScene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = !isSoftwareGl;
      mesh.receiveShadow = !isSoftwareGl;

      if (clayPreview) {
        mesh.material = materials.body;
        return;
      }

      const multiSlotIds = mesh.userData.meshSlotIds as string[] | undefined;
      const orig = mesh.userData.originalMaterial as THREE.Material | THREE.Material[] | undefined;

      if (Array.isArray(multiSlotIds) && Array.isArray(orig)) {
        mesh.material = multiSlotIds.map((subId, idx) => resolveSlotMaterial(subId, orig[idx] ?? orig[0]));
        return;
      }

      const slotId = mesh.userData.meshSlotId as string | undefined;
      const firstOrig = Array.isArray(orig) ? orig[0] : orig;
      mesh.material = resolveSlotMaterial(slotId, firstOrig);
    });

    invalidate();
    return () => {
      createdTempMats.forEach((m) => m.dispose());
    };
  }, [
    customLoadedScene,
    design.keepOriginalMaterials,
    design.importedPartOverrides,
    importedSlotMaterials,
    materials.body,
    clayPreview,
    wireframe,
    isSoftwareGl,
    invalidate,
  ]);

  // Subtle levitation / turntable animation
  useFrame((state, delta) => {
    if (!floatRef.current) return;
    const dt = Math.min(delta, 0.05);
    if (design.effects.levitate && !isSoftwareGl) {
      const targetY = 0.24 + Math.sin(state.clock.elapsedTime * 1.35) * 0.045;
      floatRef.current.position.y = THREE.MathUtils.damp(floatRef.current.position.y, targetY, 6, dt);
    } else {
      floatRef.current.position.y = 0.24;
    }
    if (design.effects.autoRotate && !isSoftwareGl) {
      floatRef.current.rotation.y += dt * 0.55 * design.effects.autoRotateSpeed;
    }
  });

  const handlePartClick = (part: GarmentPartId) => (e: { stopPropagation: () => void }) => {
    e.stopPropagation();
    if (
      gizmoMode === 'place' ||
      isChildGizmoDraggingRef.current ||
      performance.now() - lastDragEndMsRef.current < 260
    ) {
      return;
    }
    onSelectGizmoTarget('model');
    onSelectPart(part);
  };

  const t = design.tailoring;
  const isUpper =
    design.category === 'jacket' || design.category === 'hoodie' || design.category === 'tshirt';
  const isTee = design.category === 'tshirt';

  const resolvedUpperStyle = useMemo(() => {
    if (t.upperStyle) return t.upperStyle;
    if (design.category === 'hoodie') return 'hoodie';
    if (design.category === 'tshirt') return t.width >= 1.02 ? 'oversized' : 'regular';
    if (t.closureStyle === 'buttons' || t.pocketStyle === 'chest') return 'denim';
    if (t.collarStyle === 'open') return 'moto';
    return 'bomber';
  }, [design.category, t.upperStyle, t.width, t.closureStyle, t.pocketStyle, t.collarStyle]);

  // Upper-body sculpted geometries
  const upperGeoms = useMemo(() => {
    if (!isUpper) return null;
    const openFront = design.category === 'jacket' && t.showInnerLayer;
    const torso = createLoftedTorsoGeometry({
      width: t.width,
      length: t.length,
      openFront,
      isTee,
      upperStyle: resolvedUpperStyle,
    });
    const neckWell = createNeckWellGeometry(
      t.width,
      t.length,
      isTee,
      resolvedUpperStyle,
      openFront,
    );
    const innerTorso = openFront
      ? createLoftedTorsoGeometry({
          width: t.width * 0.91,
          length: t.length * 0.95,
          openFront: false,
          isTee: true,
          upperStyle: 'regular',
        })
      : null;
    const hem = !isTee
      ? createRibbedHemGeometry(t.width, t.length, t.ribThickness, openFront, resolvedUpperStyle)
      : null;
    const leftPlacket = openFront
      ? createPlacketGeometry(-1, t.width, t.length, 0.135, resolvedUpperStyle)
      : null;
    const rightPlacket = openFront
      ? createPlacketGeometry(1, t.width, t.length, 0.135, resolvedUpperStyle)
      : null;

    const showSleeves = t.sleeveLength > 0.08;
    const leftSleeve = showSleeves
      ? createSculptedSleeve(
          -1,
          t.width,
          t.length,
          t.sleeveLength,
          t.sleeveVolume,
          t.ribThickness,
          isTee || t.sleeveLength < 0.55,
          resolvedUpperStyle,
        )
      : null;
    const rightSleeve = showSleeves
      ? createSculptedSleeve(
          1,
          t.width,
          t.length,
          t.sleeveLength,
          t.sleeveVolume,
          t.ribThickness,
          isTee || t.sleeveLength < 0.55,
          resolvedUpperStyle,
        )
      : null;

    const sleeveArmholeBindL = !showSleeves
      ? createSleeveArmholeBindGeometry(-1, t.width, t.length, isTee, resolvedUpperStyle)
      : null;
    const sleeveArmholeBindR = !showSleeves
      ? createSleeveArmholeBindGeometry(1, t.width, t.length, isTee, resolvedUpperStyle)
      : null;
    const sleeveUtilityPocket =
      leftSleeve && resolvedUpperStyle === 'bomber'
        ? createSleeveUtilityPocketGeometry(leftSleeve, -1)
        : null;

    const hoodPair =
      t.collarStyle === 'hood' ? createSculptedHoodPairGeometry(t.collarScale) : null;
    const hoodAnchorY =
      evalTorsoPoint(1.0, Math.PI * 0.5, t.width, t.length, isTee, 0, resolvedUpperStyle).y + 0.008;

    const fittedCollar =
      t.collarStyle === 'crew' ||
      t.collarStyle === 'stand' ||
      t.collarStyle === 'mock' ||
      t.collarStyle === 'vneck'
        ? createFittedCollarGeometry(
            t.width,
            t.length,
            t.collarScale,
            isTee,
            t.collarStyle,
            openFront,
            resolvedUpperStyle,
          )
        : null;
    const lapelCollar =
      t.collarStyle === 'open'
        ? createFoldedLapelCollarGeometry(
            t.width,
            t.length,
            t.collarScale,
            openFront,
            resolvedUpperStyle,
          )
        : null;

    const kangaroo =
      t.pocketStyle === 'kangaroo'
        ? createKangarooPocketGeometry(t.width, t.length, resolvedUpperStyle)
        : null;
    const weltL =
      t.pocketStyle === 'welt'
        ? createWeltPocketGeometry(-1, t.width, t.length, resolvedUpperStyle)
        : null;
    const weltR =
      t.pocketStyle === 'welt'
        ? createWeltPocketGeometry(1, t.width, t.length, resolvedUpperStyle)
        : null;

    const chestPocketL =
      t.pocketStyle === 'chest' || t.pocketStyle === 'cargo'
        ? createCurvedTorsoPocketGeometry(
            -1,
            t.width,
            t.length,
            0.52,
            0.71,
            0.44,
            0.21,
            0.024,
            resolvedUpperStyle,
          )
        : null;
    const chestPocketR =
      t.pocketStyle === 'chest' || t.pocketStyle === 'cargo'
        ? createCurvedTorsoPocketGeometry(
            1,
            t.width,
            t.length,
            0.52,
            0.71,
            0.44,
            0.21,
            0.024,
            resolvedUpperStyle,
          )
        : null;
    const cargoPocketL =
      t.pocketStyle === 'cargo'
        ? createCurvedTorsoPocketGeometry(
            -1,
            t.width,
            t.length,
            0.14,
            0.38,
            0.52,
            0.24,
            0.032,
            resolvedUpperStyle,
          )
        : null;
    const cargoPocketR =
      t.pocketStyle === 'cargo'
        ? createCurvedTorsoPocketGeometry(
            1,
            t.width,
            t.length,
            0.14,
            0.38,
            0.52,
            0.24,
            0.032,
            resolvedUpperStyle,
          )
        : null;

    const snapPoints: THREE.Vector3[] = [];
    const buttonCount = 6;
    const thetaBtn = openFront ? 0.135 : 0;
    for (let i = 0; i < buttonCount; i++) {
      const vt = 0.12 + (i / (buttonCount - 1)) * 0.68;
      snapPoints.push(
        evalTorsoPoint(vt, thetaBtn, t.width, t.length, false, 0.024, resolvedUpperStyle),
      );
    }

    const zipper = createZipperAssemblyGeometry(
      t.width,
      t.length,
      t.closureStyle === 'halfzip',
      resolvedUpperStyle,
    );

    const drawcords = createHoodDrawcordsGeometry(t.width, t.length, resolvedUpperStyle);
    const yokeSeams = createUpperYokeSeamsGeometry(
      t.width,
      t.length,
      resolvedUpperStyle,
      openFront,
    );

    const stitchL = new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3(
        Array.from({ length: 14 }, (_, i) => {
          const vt = 0.1 + (i / 13) * 0.74;
          return evalTorsoPoint(
            vt,
            Math.PI * 2 - 0.86,
            t.width,
            t.length,
            isTee,
            0.005,
            resolvedUpperStyle,
          );
        }),
      ),
      18,
      0.004,
      5,
      false,
    );
    const stitchR = new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3(
        Array.from({ length: 14 }, (_, i) => {
          const vt = 0.1 + (i / 13) * 0.74;
          return evalTorsoPoint(vt, 0.86, t.width, t.length, isTee, 0.005, resolvedUpperStyle);
        }),
      ),
      18,
      0.004,
      5,
      false,
    );

    return {
      openFront,
      torso,
      neckWell,
      innerTorso,
      hem,
      leftPlacket,
      rightPlacket,
      leftSleeve,
      rightSleeve,
      sleeveArmholeBindL,
      sleeveArmholeBindR,
      sleeveUtilityPocket,
      hoodPair,
      hoodAnchorY,
      fittedCollar,
      lapelCollar,
      kangaroo,
      weltL,
      weltR,
      chestPocketL,
      chestPocketR,
      cargoPocketL,
      cargoPocketR,
      snapPoints,
      zipper,
      drawcords,
      yokeSeams,
      stitchL,
      stitchR,
    };
  }, [
    isUpper,
    isTee,
    design.category,
    resolvedUpperStyle,
    t.width,
    t.length,
    t.sleeveLength,
    t.sleeveVolume,
    t.collarStyle,
    t.collarScale,
    t.ribThickness,
    t.pocketStyle,
    t.closureStyle,
    t.showInnerLayer,
  ]);

  useEffect(() => {
    return () => {
      if (!upperGeoms) return;
      upperGeoms.torso.dispose();
      upperGeoms.neckWell.dispose();
      upperGeoms.innerTorso?.dispose();
      upperGeoms.hem?.dispose();
      upperGeoms.leftPlacket?.dispose();
      upperGeoms.rightPlacket?.dispose();
      upperGeoms.leftSleeve?.sleeveGeom.dispose();
      upperGeoms.leftSleeve?.cuffGeom.dispose();
      upperGeoms.leftSleeve?.stripeGeom.dispose();
      upperGeoms.leftSleeve?.seamGeom.dispose();
      upperGeoms.leftSleeve?.decalGeom.dispose();
      upperGeoms.rightSleeve?.sleeveGeom.dispose();
      upperGeoms.rightSleeve?.cuffGeom.dispose();
      upperGeoms.rightSleeve?.stripeGeom.dispose();
      upperGeoms.rightSleeve?.seamGeom.dispose();
      upperGeoms.rightSleeve?.decalGeom.dispose();
      upperGeoms.sleeveArmholeBindL?.dispose();
      upperGeoms.sleeveArmholeBindR?.dispose();
      upperGeoms.sleeveUtilityPocket?.bodyGeom.dispose();
      upperGeoms.sleeveUtilityPocket?.zipLineGeom.dispose();
      upperGeoms.hoodPair?.outerGeom.dispose();
      upperGeoms.hoodPair?.innerGeom.dispose();
      upperGeoms.fittedCollar?.dispose();
      upperGeoms.lapelCollar?.dispose();
      upperGeoms.kangaroo?.dispose();
      upperGeoms.weltL?.dispose();
      upperGeoms.weltR?.dispose();
      upperGeoms.chestPocketL?.bodyGeom.dispose();
      upperGeoms.chestPocketL?.flapGeom.dispose();
      upperGeoms.chestPocketR?.bodyGeom.dispose();
      upperGeoms.chestPocketR?.flapGeom.dispose();
      upperGeoms.cargoPocketL?.bodyGeom.dispose();
      upperGeoms.cargoPocketL?.flapGeom.dispose();
      upperGeoms.cargoPocketR?.bodyGeom.dispose();
      upperGeoms.cargoPocketR?.flapGeom.dispose();
      upperGeoms.zipper.tapeGeom.dispose();
      upperGeoms.drawcords.cordL.dispose();
      upperGeoms.drawcords.cordR.dispose();
      upperGeoms.yokeSeams.forEach((y) => y.dispose());
      upperGeoms.stitchL.dispose();
      upperGeoms.stitchR.dispose();
    };
  }, [upperGeoms]);

  // Lower-body garments (Pants: Cargo / Jeans / Joggers & Shorts)
  const lowerGeoms = useMemo(() => {
    if (design.category !== 'pants' && design.category !== 'shorts') return null;
    const isShorts = design.category === 'shorts';
    const pantsStyle = t.pantsStyle ?? 'cargo';
    const pelvis = createSculptedPelvisGeometry(t.width, t.length, isShorts, pantsStyle);
    const waist = createWaistbandAndLiningGeometry(
      t.width,
      t.length,
      t.ribThickness,
      isShorts,
      pantsStyle,
    );
    const beltLoops =
      pantsStyle !== 'joggers'
        ? createBeltLoopsGeometry(t.width, t.length, t.ribThickness, isShorts, pantsStyle)
        : [];
    const fly = createFlyPlacketGeometry(t.width, t.length, isShorts, pantsStyle);
    const jeansPockets =
      pantsStyle === 'jeans' && !isShorts
        ? createJeansPocketsGeometry(t.width, t.length, isShorts)
        : null;
    const drawcords = createLowerDrawcordsGeometry(t.width, t.length, isShorts, pantsStyle);
    const legL = createTrouserLegGeometry(-1, t.width, t.length, isShorts, pantsStyle);
    const legR = createTrouserLegGeometry(1, t.width, t.length, isShorts, pantsStyle);
    const cuffL = createLowerCuffGeometry(-1, t.width, t.length, t.ribThickness, isShorts, pantsStyle);
    const cuffR = createLowerCuffGeometry(1, t.width, t.length, t.ribThickness, isShorts, pantsStyle);
    const stripeL = createLegSideStripeGeometry(-1, t.width, t.length, isShorts, pantsStyle);
    const stripeR = createLegSideStripeGeometry(1, t.width, t.length, isShorts, pantsStyle);
    const cargoL = createPantsCargoPocketGeometry(-1, t.width, t.length, isShorts, pantsStyle);
    const cargoR = createPantsCargoPocketGeometry(1, t.width, t.length, isShorts, pantsStyle);
    return {
      pelvis,
      waist,
      beltLoops,
      fly,
      jeansPockets,
      drawcords,
      legL,
      legR,
      cuffL,
      cuffR,
      stripeL,
      stripeR,
      cargoL,
      cargoR,
      isShorts,
      pantsStyle,
    };
  }, [design.category, t.width, t.length, t.ribThickness, t.pantsStyle]);

  useEffect(() => {
    return () => {
      if (!lowerGeoms) return;
      lowerGeoms.pelvis.dispose();
      lowerGeoms.waist.waistbandGeom.dispose();
      lowerGeoms.waist.innerCavityGeom.dispose();
      lowerGeoms.beltLoops.forEach((b) => b.dispose());
      lowerGeoms.fly.flyGeom.dispose();
      lowerGeoms.fly.jStitchGeom.dispose();
      lowerGeoms.jeansPockets?.scoopL.dispose();
      lowerGeoms.jeansPockets?.scoopR.dispose();
      lowerGeoms.jeansPockets?.backPocketL.dispose();
      lowerGeoms.jeansPockets?.backPocketR.dispose();
      lowerGeoms.jeansPockets?.backYokeGeom.dispose();
      lowerGeoms.drawcords.cordL.dispose();
      lowerGeoms.drawcords.cordR.dispose();
      lowerGeoms.legL.dispose();
      lowerGeoms.legR.dispose();
      lowerGeoms.cuffL.dispose();
      lowerGeoms.cuffR.dispose();
      lowerGeoms.stripeL.dispose();
      lowerGeoms.stripeR.dispose();
      lowerGeoms.cargoL.pocketGeom.dispose();
      lowerGeoms.cargoL.flapGeom.dispose();
      lowerGeoms.cargoR.pocketGeom.dispose();
      lowerGeoms.cargoR.flapGeom.dispose();
    };
  }, [lowerGeoms]);

  // Sculpted high-top sneakers pair
  const sneakerGeoms = useMemo(() => {
    if (design.category !== 'shoes') return null;
    return {
      left: createSculptedSneakerGeometries(-1),
      right: createSculptedSneakerGeometries(1),
    };
  }, [design.category]);

  useEffect(() => {
    return () => {
      if (!sneakerGeoms) return;
      [sneakerGeoms.left, sneakerGeoms.right].forEach((s) => {
        s.outsoleGeom.dispose();
        s.midsoleGeom.dispose();
        s.upperGeom.dispose();
        s.mudguardGeom.dispose();
        s.eyestayGeom.dispose();
        s.heelCounterGeom.dispose();
        s.collarGeom.dispose();
        s.collarLiningGeom.dispose();
        s.tongueGeom.dispose();
        s.swoopGeom.dispose();
        s.laceGeoms.forEach((l) => l.dispose());
      });
    };
  }, [sneakerGeoms]);

  // Ergonomic sculpted gloves pair
  const gloveGeoms = useMemo(() => {
    if (design.category !== 'gloves') return null;
    return {
      left: createSculptedGloveGeometries(-1),
      right: createSculptedGloveGeometries(1),
    };
  }, [design.category]);

  useEffect(() => {
    return () => {
      if (!gloveGeoms) return;
      [gloveGeoms.left, gloveGeoms.right].forEach((g) => {
        g.palmGeom.dispose();
        g.cuffGeom.dispose();
        g.cuffLiningGeom.dispose();
        g.knuckleGeom.dispose();
        g.thumbGeom.dispose();
        g.strapGeom.dispose();
        g.buckleGeom.dispose();
        g.fingerGeoms.forEach((f) => f.dispose());
      });
    };
  }, [gloveGeoms]);

  // Custom sculpted Hats (Snapback Cap / Bucket Hat / Ribbed Beanie)
  const hatGeoms = useMemo(() => {
    if (design.category !== 'hat') return null;
    return createSculptedHatGeometries(t.hatStyle ?? 'cap', t.width, t.length);
  }, [design.category, t.hatStyle, t.width, t.length]);

  useEffect(() => {
    return () => {
      if (!hatGeoms) return;
      hatGeoms.crownGeom.dispose();
      hatGeoms.innerGeom.dispose();
      hatGeoms.brimOrCuffGeom.dispose();
      hatGeoms.bandOrUnderBrimGeom.dispose();
      hatGeoms.stitchGeoms.forEach((s) => s.dispose());
      hatGeoms.snapStrapGeom?.dispose();
      hatGeoms.buttonGeom?.dispose();
    };
  }, [hatGeoms]);

  // Beveled bags
  const miscGeoms = useMemo(() => {
    if (design.category === 'accessory') {
      if (t.accessorySubtype === 'backpack') {
        return {
          bagMain: createBeveledBoxGeometry(0.84, 1.12, 0.42, 0.1),
          bagPocket: createBeveledBoxGeometry(0.66, 0.5, 0.16, 0.05),
        };
      }
      if (t.accessorySubtype === 'bag' || !t.accessorySubtype) {
        return {
          bagMain: createBeveledBoxGeometry(0.88, 0.62, 0.28, 0.07),
          bagPocket: createBeveledBoxGeometry(0.72, 0.36, 0.08, 0.035),
        };
      }
    }
    return null;
  }, [design.category, t.accessorySubtype]);

  useEffect(() => {
    return () => {
      miscGeoms?.bagMain?.dispose();
      miscGeoms?.bagPocket?.dispose();
    };
  }, [miscGeoms]);

  // Signal DecalProjectionSystem whenever geometry structure changes
  const geometryVersion = useMemo(
    () =>
      JSON.stringify([
        design.category,
        resolvedUpperStyle,
        t.width,
        t.length,
        t.sleeveLength,
        t.sleeveVolume,
        t.collarStyle,
        t.collarScale,
        t.pocketStyle,
        t.hatStyle,
        t.pantsStyle,
        t.accessorySubtype,
        Boolean(customLoadedScene),
        design.customGlbName,
        design.customGlbScale,
        design.customGlbRotation,
      ]),
    [
      design.category,
      resolvedUpperStyle,
      design.customGlbName,
      design.customGlbScale,
      design.customGlbRotation,
      customLoadedScene,
      t,
    ],
  );
  const geometryVersionHash = useMemo(() => {
    let h = 0;
    for (let i = 0; i < geometryVersion.length; i++) {
      h = (h * 31 + geometryVersion.charCodeAt(i)) | 0;
    }
    return h;
  }, [geometryVersion]);

  const resolvedScaleXYZ: [number, number, number] = design.customGlbScaleXYZ ?? [
    design.customGlbScale ?? 1,
    design.customGlbScale ?? 1,
    design.customGlbScale ?? 1,
  ];
  const resolvedPos: [number, number, number] = design.customGlbPosition ?? [0, 0, 0];
  const resolvedRot: [number, number, number] = design.customGlbRotation ?? [0, 0, 0];
  const highlightDepsKey = `${design.id}|${design.customGlbName}|${resolvedPos.join(',')}|${resolvedRot.join(',')}|${resolvedScaleXYZ.join(',')}|${selectedImportedSlot}`;
  const modelTcMode: 'translate' | 'rotate' | 'scale' =
    gizmoMode === 'rotate' ? 'rotate' : gizmoMode === 'scale' ? 'scale' : 'translate';

  return (
    <group ref={floatRef} position={[0, 0.24, 0]}>
      <group
        ref={handleExportGroupRef}
        name={`garment-${design.id}`}
        position={resolvedPos}
        rotation={resolvedRot}
        scale={resolvedScaleXYZ}
      >
        {customLoadedScene ? (
          <group
            name="imported_glb_transform"
            onClick={(e: ThreeEvent<MouseEvent>) => {
              if (
                gizmoMode === 'place' ||
                isChildGizmoDraggingRef.current ||
                performance.now() - lastDragEndMsRef.current < 260
              ) {
                return;
              }
              e.stopPropagation();
              onSelectGizmoTarget('model');
              const clickedMesh = e.object as THREE.Mesh;
              const multiIds = clickedMesh?.userData?.meshSlotIds as string[] | undefined;
              if (
                Array.isArray(multiIds) &&
                typeof e.faceIndex === 'number' &&
                clickedMesh.geometry?.groups?.length
              ) {
                const vertOffset = e.faceIndex * 3;
                const grp = clickedMesh.geometry.groups.find(
                  (g) => vertOffset >= g.start && vertOffset < g.start + g.count,
                );
                const matIdx = grp?.materialIndex ?? 0;
                const subId = multiIds[matIdx] ?? multiIds[0];
                if (subId && onSelectImportedSlot) {
                  onSelectImportedSlot(subId);
                  return;
                }
              }
              const slotId = clickedMesh?.userData?.meshSlotId as string | undefined;
              if (slotId && onSelectImportedSlot) {
                onSelectImportedSlot(slotId);
              }
            }}
          >
            <primitive object={customLoadedScene} />
          </group>
        ) : isUpper && upperGeoms ? (
          <group scale={[1.05, 1.05, 1.05]}>
            {/* Primary sculpted torso shell */}
            <mesh
              name="part_body"
              geometry={upperGeoms.torso}
              material={materials.body}
              userData={{ garmentPartId: 'body' }}
              castShadow={!isSoftwareGl}
              receiveShadow={!isSoftwareGl}
              onClick={handlePartClick('body')}
            />

            {/* Contoured anatomical inner neck-well lining */}
            <mesh
              name="part_neck_well"
              geometry={upperGeoms.neckWell}
              material={materials.inner}
              userData={{ decalIgnore: true, garmentPartId: 'inner' }}
              onClick={handlePartClick('inner')}
            />

            {/* Inner layered crew shirt for open Jackets */}
            {upperGeoms.innerTorso && (
              <mesh
                name="part_inner"
                geometry={upperGeoms.innerTorso}
                material={materials.inner}
                userData={{ garmentPartId: 'inner' }}
                castShadow={!isSoftwareGl}
                receiveShadow={!isSoftwareGl}
                onClick={handlePartClick('inner')}
              />
            )}

            {/* Open front plackets with optional contrast stripe */}
            {upperGeoms.leftPlacket && (
              <mesh
                name="part_placket_left"
                geometry={upperGeoms.leftPlacket}
                material={materials.body}
                userData={{ garmentPartId: 'body' }}
                onClick={handlePartClick('body')}
              />
            )}
            {upperGeoms.rightPlacket && (
              <mesh
                name="part_placket_right"
                geometry={upperGeoms.rightPlacket}
                material={materials.body}
                userData={{ garmentPartId: 'body' }}
                onClick={handlePartClick('body')}
              />
            )}
            {upperGeoms.openFront && t.showStripes && upperGeoms.leftPlacket && (
              <mesh
                geometry={upperGeoms.leftPlacket}
                scale={[1.01, 1, 1.02]}
                position={[0.015, 0, 0.005]}
                material={materials.stripe}
                userData={{ garmentPartId: 'stripe' }}
                onClick={handlePartClick('stripe')}
              />
            )}

            {/* Ribbed striped bottom waistband */}
            {upperGeoms.hem && (
              <mesh
                name="part_hem"
                geometry={upperGeoms.hem}
                material={materials.ribbedStripe}
                userData={{ garmentPartId: 'trim' }}
                castShadow={!isSoftwareGl}
                receiveShadow={!isSoftwareGl}
                onClick={handlePartClick('trim')}
              />
            )}

            {/* Left & Right Independent Sculpted Curved Sleeves + Cuffs + Armhole Seam Stitching + Stripes */}
            {upperGeoms.leftSleeve && (
              <group name="sleeve_left_group">
                <mesh
                  name="part_sleeve_left"
                  geometry={upperGeoms.leftSleeve.sleeveGeom}
                  material={materials.leftSleeve}
                  userData={{ garmentPartId: 'leftSleeve' }}
                  castShadow={!isSoftwareGl}
                  receiveShadow={!isSoftwareGl}
                  onClick={handlePartClick('leftSleeve')}
                />
                <mesh
                  name="part_cuff_left"
                  geometry={upperGeoms.leftSleeve.cuffGeom}
                  material={isTee ? materials.leftSleeve : materials.ribbedStripe}
                  userData={{ garmentPartId: isTee ? 'leftSleeve' : 'trim' }}
                  castShadow={!isSoftwareGl}
                  onClick={handlePartClick(isTee ? 'leftSleeve' : 'trim')}
                />
                {t.showStitching && (
                  <mesh
                    geometry={upperGeoms.leftSleeve.seamGeom}
                    material={materials.stitching}
                    userData={{ decalIgnore: true, garmentPartId: 'stitching' }}
                    onClick={handlePartClick('stitching')}
                  />
                )}
                {t.showShoulderAccent && (
                  <mesh
                    geometry={upperGeoms.leftSleeve.stripeGeom}
                    material={materials.stripe}
                    userData={{ garmentPartId: 'stripe' }}
                    onClick={handlePartClick('stripe')}
                  />
                )}
              </group>
            )}

            {upperGeoms.rightSleeve && (
              <group name="sleeve_right_group">
                <mesh
                  name="part_sleeve_right"
                  geometry={upperGeoms.rightSleeve.sleeveGeom}
                  material={materials.rightSleeve}
                  userData={{ garmentPartId: 'rightSleeve' }}
                  castShadow={!isSoftwareGl}
                  receiveShadow={!isSoftwareGl}
                  onClick={handlePartClick('rightSleeve')}
                />
                <mesh
                  name="part_cuff_right"
                  geometry={upperGeoms.rightSleeve.cuffGeom}
                  material={isTee ? materials.rightSleeve : materials.ribbedStripe}
                  userData={{ garmentPartId: isTee ? 'rightSleeve' : 'trim' }}
                  castShadow={!isSoftwareGl}
                  onClick={handlePartClick(isTee ? 'rightSleeve' : 'trim')}
                />
                {t.showStitching && (
                  <mesh
                    geometry={upperGeoms.rightSleeve.seamGeom}
                    material={materials.stitching}
                    userData={{ decalIgnore: true, garmentPartId: 'stitching' }}
                    onClick={handlePartClick('stitching')}
                  />
                )}
                {t.showShoulderAccent && (
                  <mesh
                    geometry={upperGeoms.rightSleeve.stripeGeom}
                    material={materials.stripe}
                    userData={{ garmentPartId: 'stripe' }}
                    onClick={handlePartClick('stripe')}
                  />
                )}
              </group>
            )}

            {/* Bound armhole trim when sleeveless */}
            {upperGeoms.sleeveArmholeBindL && upperGeoms.sleeveArmholeBindR && (
              <group userData={{ decalIgnore: true }} onClick={handlePartClick('trim')}>
                <mesh
                  geometry={upperGeoms.sleeveArmholeBindL}
                  material={materials.trim}
                  userData={{ decalIgnore: true, garmentPartId: 'trim' }}
                />
                <mesh
                  geometry={upperGeoms.sleeveArmholeBindR}
                  material={materials.trim}
                  userData={{ decalIgnore: true, garmentPartId: 'trim' }}
                />
              </group>
            )}

            {/* MA-1 Bomber Zippered Sleeve Utility Pocket */}
            {upperGeoms.sleeveUtilityPocket && (
              <group onClick={handlePartClick('pockets')}>
                <mesh
                  name="part_sleeve_pocket"
                  geometry={upperGeoms.sleeveUtilityPocket.bodyGeom}
                  material={materials.pockets}
                  userData={{ garmentPartId: 'pockets' }}
                  castShadow={!isSoftwareGl}
                />
                <mesh
                  geometry={upperGeoms.sleeveUtilityPocket.zipLineGeom}
                  material={materials.hardware}
                  userData={{ decalIgnore: true, garmentPartId: 'hardware' }}
                />
              </group>
            )}

            {/* Double-Walled Sculpted Cowl Hood */}
            {t.collarStyle === 'hood' && upperGeoms.hoodPair && (
              <group
                position={[0, upperGeoms.hoodAnchorY, -0.01]}
                onClick={handlePartClick('hood')}
              >
                <mesh
                  name="part_hood_outer"
                  geometry={upperGeoms.hoodPair.outerGeom}
                  material={materials.hood}
                  userData={{ garmentPartId: 'hood' }}
                  castShadow={!isSoftwareGl}
                  receiveShadow={!isSoftwareGl}
                />
                <mesh
                  name="part_hood_lining"
                  geometry={upperGeoms.hoodPair.innerGeom}
                  material={materials.inner}
                  userData={{ decalIgnore: true, garmentPartId: 'hood' }}
                />
              </group>
            )}

            {upperGeoms.fittedCollar && (
              <mesh
                name="part_collar_fitted"
                geometry={upperGeoms.fittedCollar}
                material={
                  t.collarStyle === 'stand' || t.collarStyle === 'mock'
                    ? materials.hood
                    : materials.trim
                }
                userData={{
                  garmentPartId:
                    t.collarStyle === 'stand' || t.collarStyle === 'mock' ? 'hood' : 'trim',
                }}
                castShadow={!isSoftwareGl}
                onClick={handlePartClick(
                  t.collarStyle === 'stand' || t.collarStyle === 'mock' ? 'hood' : 'trim',
                )}
              />
            )}

            {upperGeoms.lapelCollar && (
              <mesh
                name="part_collar_lapel"
                geometry={upperGeoms.lapelCollar}
                material={materials.hood}
                userData={{ garmentPartId: 'hood' }}
                castShadow={!isSoftwareGl}
                onClick={handlePartClick('hood')}
              />
            )}

            {/* Curved Sculpted Pockets */}
            {t.pocketStyle === 'kangaroo' && upperGeoms.kangaroo && (
              <mesh
                name="part_pocket_kangaroo"
                geometry={upperGeoms.kangaroo}
                material={materials.pockets}
                userData={{ garmentPartId: 'pockets' }}
                castShadow={!isSoftwareGl}
                receiveShadow={!isSoftwareGl}
                onClick={handlePartClick('pockets')}
              />
            )}

            {t.pocketStyle === 'welt' && upperGeoms.weltL && upperGeoms.weltR && (
              <group onClick={handlePartClick('pockets')}>
                <mesh
                  name="part_welt_l"
                  geometry={upperGeoms.weltL}
                  material={materials.pockets}
                  userData={{ garmentPartId: 'pockets' }}
                />
                <mesh
                  name="part_welt_r"
                  geometry={upperGeoms.weltR}
                  material={materials.pockets}
                  userData={{ garmentPartId: 'pockets' }}
                />
              </group>
            )}

            {upperGeoms.chestPocketL && upperGeoms.chestPocketR && (
              <group onClick={handlePartClick('pockets')}>
                {[upperGeoms.chestPocketL, upperGeoms.chestPocketR].map((pkt, idx) => (
                  <group key={`cp-${idx}`}>
                    <mesh
                      geometry={pkt.bodyGeom}
                      material={materials.pockets}
                      userData={{ garmentPartId: 'pockets' }}
                      castShadow={!isSoftwareGl}
                      receiveShadow={!isSoftwareGl}
                    />
                    <mesh
                      geometry={pkt.flapGeom}
                      material={materials.trim}
                      userData={{ garmentPartId: 'trim' }}
                      castShadow={!isSoftwareGl}
                    />
                    <mesh
                      position={[pkt.snapPos.x, pkt.snapPos.y, pkt.snapPos.z]}
                      rotation={[Math.PI * 0.45, 0, 0]}
                      material={materials.hardware}
                      userData={{ decalIgnore: true, garmentPartId: 'hardware' }}
                    >
                      <cylinderGeometry args={[0.012, 0.012, 0.009, 14]} />
                    </mesh>
                  </group>
                ))}
              </group>
            )}

            {upperGeoms.cargoPocketL && upperGeoms.cargoPocketR && (
              <group onClick={handlePartClick('pockets')}>
                {[upperGeoms.cargoPocketL, upperGeoms.cargoPocketR].map((pkt, idx) => (
                  <group key={`cgp-${idx}`}>
                    <mesh
                      geometry={pkt.bodyGeom}
                      material={materials.pockets}
                      userData={{ garmentPartId: 'pockets' }}
                      castShadow={!isSoftwareGl}
                      receiveShadow={!isSoftwareGl}
                    />
                    <mesh
                      geometry={pkt.flapGeom}
                      material={materials.trim}
                      userData={{ garmentPartId: 'trim' }}
                      castShadow={!isSoftwareGl}
                    />
                    <mesh
                      position={[pkt.snapPos.x, pkt.snapPos.y, pkt.snapPos.z]}
                      rotation={[Math.PI * 0.45, 0, 0]}
                      material={materials.hardware}
                      userData={{ decalIgnore: true, garmentPartId: 'hardware' }}
                    >
                      <cylinderGeometry args={[0.012, 0.012, 0.009, 14]} />
                    </mesh>
                  </group>
                ))}
              </group>
            )}

            {/* Sculpted Rim Buttons / Snaps */}
            {(t.showButtons || t.closureStyle === 'snaps' || t.closureStyle === 'buttons') && (
              <group
                name="part_buttons"
                userData={{ decalIgnore: true }}
                onClick={handlePartClick('hardware')}
              >
                {upperGeoms.snapPoints.map((pt, idx) => (
                  <group key={idx} position={[pt.x, pt.y, pt.z]} rotation={[Math.PI / 2, 0, 0]}>
                    <mesh material={materials.hardware} userData={{ decalIgnore: true, garmentPartId: 'hardware' }}>
                      <cylinderGeometry
                        args={[
                          t.closureStyle === 'buttons' ? 0.02 : 0.015,
                          t.closureStyle === 'buttons' ? 0.02 : 0.015,
                          0.01,
                          16,
                        ]}
                      />
                    </mesh>
                    <mesh
                      position={[0, 0.005, 0]}
                      rotation={[Math.PI / 2, 0, 0]}
                      material={materials.hardware}
                      userData={{ decalIgnore: true, garmentPartId: 'hardware' }}
                    >
                      <torusGeometry args={[t.closureStyle === 'buttons' ? 0.015 : 0.011, 0.003, 6, 14]} />
                    </mesh>
                  </group>
                ))}
              </group>
            )}

            {/* Realistic Toothed Metal Zipper + Slider Pull */}
            {(t.closureStyle === 'zipper' || t.closureStyle === 'halfzip') && !upperGeoms.openFront && (
              <group
                name="part_zipper"
                userData={{ decalIgnore: true }}
                onClick={handlePartClick('hardware')}
              >
                <mesh
                  geometry={upperGeoms.zipper.tapeGeom}
                  material={materials.trim}
                  userData={{ decalIgnore: true, garmentPartId: 'trim' }}
                />
                {upperGeoms.zipper.teethPoints.map((tooth, ti) => (
                  <mesh
                    key={ti}
                    position={tooth.pos}
                    rotation={[tooth.rotX, 0, 0]}
                    material={materials.hardware}
                    userData={{ decalIgnore: true, garmentPartId: 'hardware' }}
                  >
                    <boxGeometry args={[0.011, 0.009, 0.008]} />
                  </mesh>
                ))}
                {/* Sculpted slider housing + dangling pull tab */}
                <group position={upperGeoms.zipper.sliderPos}>
                  <mesh material={materials.hardware} userData={{ decalIgnore: true, garmentPartId: 'hardware' }}>
                    <boxGeometry args={[0.024, 0.026, 0.016]} />
                  </mesh>
                  <mesh
                    position={[0, -0.028, 0.006]}
                    rotation={[0.14, 0, 0]}
                    material={materials.hardware}
                    userData={{ decalIgnore: true, garmentPartId: 'hardware' }}
                  >
                    <boxGeometry args={[0.016, 0.044, 0.007]} />
                  </mesh>
                </group>
              </group>
            )}

            {/* Torso-surface anchored drawstrings with grommet eyelets & tapered metal aglets */}
            {t.showDrawstrings && t.collarStyle === 'hood' && (
              <group
                name="part_drawstrings"
                userData={{ decalIgnore: true }}
                onClick={handlePartClick('stripe')}
              >
                <mesh
                  geometry={upperGeoms.drawcords.cordL}
                  material={materials.stripe}
                  userData={{ decalIgnore: true, garmentPartId: 'stripe' }}
                />
                <mesh
                  geometry={upperGeoms.drawcords.cordR}
                  material={materials.stripe}
                  userData={{ decalIgnore: true, garmentPartId: 'stripe' }}
                />
                {[upperGeoms.drawcords.eyeletL, upperGeoms.drawcords.eyeletR].map((ep, i) => (
                  <mesh
                    key={`ey-${i}`}
                    position={ep}
                    material={materials.hardware}
                    userData={{ decalIgnore: true, garmentPartId: 'hardware' }}
                  >
                    <torusGeometry args={[0.012, 0.0035, 8, 14]} />
                  </mesh>
                ))}
                {[upperGeoms.drawcords.agletPosL, upperGeoms.drawcords.agletPosR].map((ap, i) => (
                  <mesh
                    key={`ag-${i}`}
                    position={ap}
                    material={materials.hardware}
                    userData={{ decalIgnore: true, garmentPartId: 'hardware' }}
                  >
                    <cylinderGeometry args={[0.0095, 0.0075, 0.034, 12]} />
                  </mesh>
                ))}
              </group>
            )}

            {/* Contrast topstitching details & Jacket Yoke/Pleat Seams */}
            {t.showStitching && (
              <group
                name="part_stitching"
                userData={{ decalIgnore: true }}
                onClick={handlePartClick('stitching')}
              >
                <mesh
                  geometry={upperGeoms.stitchL}
                  material={materials.stitching}
                  userData={{ decalIgnore: true, garmentPartId: 'stitching' }}
                />
                <mesh
                  geometry={upperGeoms.stitchR}
                  material={materials.stitching}
                  userData={{ decalIgnore: true, garmentPartId: 'stitching' }}
                />
                {upperGeoms.yokeSeams.map((yg, yi) => (
                  <mesh
                    key={`yk-${yi}`}
                    geometry={yg}
                    material={materials.stitching}
                    userData={{ decalIgnore: true, garmentPartId: 'stitching' }}
                  />
                ))}
              </group>
            )}
          </group>
        ) : lowerGeoms ? (
          /* UNIFIED SCULPTED PANTS (CARGO / JEANS / JOGGERS) & SHORTS — ZERO PRIMITIVES */
          <group position={[0, lowerGeoms.isShorts ? 0.12 : 0.0, 0]} scale={[1.05, 1.05, 1.05]}>
            {/* Sculpted pelvis saddle */}
            <mesh
              name="part_pelvis"
              geometry={lowerGeoms.pelvis}
              material={materials.body}
              userData={{ garmentPartId: 'body' }}
              castShadow={!isSoftwareGl}
              receiveShadow={!isSoftwareGl}
              onClick={handlePartClick('body')}
            />
            {/* Contoured Double-Walled Waistband + Deep Inner Waist Cavity */}
            <mesh
              name="part_waistband"
              geometry={lowerGeoms.waist.waistbandGeom}
              material={materials.trim}
              userData={{ garmentPartId: 'trim' }}
              castShadow={!isSoftwareGl}
              onClick={handlePartClick('trim')}
            />
            <mesh
              name="part_waist_inner"
              geometry={lowerGeoms.waist.innerCavityGeom}
              material={materials.inner}
              userData={{ decalIgnore: true, garmentPartId: 'inner' }}
              onClick={handlePartClick('inner')}
            />

            {/* Curved Sculpted Belt Loops (Jeans & Cargo) */}
            {lowerGeoms.beltLoops.length > 0 && (
              <group userData={{ decalIgnore: true }} onClick={handlePartClick('body')}>
                {lowerGeoms.beltLoops.map((loopGeom, bi) => (
                  <mesh
                    key={`loop-${bi}`}
                    geometry={loopGeom}
                    material={materials.body}
                    userData={{ decalIgnore: true, garmentPartId: 'body' }}
                  />
                ))}
              </group>
            )}

            {/* Sculpted J-Stitch Front Fly Placket */}
            {lowerGeoms.pantsStyle !== 'joggers' && (
              <group userData={{ decalIgnore: true }}>
                <mesh
                  geometry={lowerGeoms.fly.flyGeom}
                  material={materials.body}
                  userData={{ decalIgnore: true, garmentPartId: 'body' }}
                  onClick={handlePartClick('body')}
                />
                {t.showStitching && (
                  <mesh
                    geometry={lowerGeoms.fly.jStitchGeom}
                    material={materials.stitching}
                    userData={{ decalIgnore: true, garmentPartId: 'stitching' }}
                    onClick={handlePartClick('stitching')}
                  />
                )}
              </group>
            )}

            {/* Top Tack / Fly Button */}
            {t.showButtons && (
              <mesh
                position={lowerGeoms.fly.buttonPos}
                rotation={[Math.PI / 2, 0, 0]}
                material={materials.hardware}
                userData={{ decalIgnore: true, garmentPartId: 'hardware' }}
                onClick={handlePartClick('hardware')}
              >
                <cylinderGeometry args={[0.022, 0.022, 0.014, 16]} />
              </mesh>
            )}

            {/* 5-Pocket Jeans Scoop Welts, Back Yoke & Back Patch Pockets */}
            {lowerGeoms.jeansPockets && (
              <group>
                <mesh
                  geometry={lowerGeoms.jeansPockets.scoopL}
                  material={materials.stitching}
                  userData={{ decalIgnore: true, garmentPartId: 'stitching' }}
                  onClick={handlePartClick('stitching')}
                />
                <mesh
                  geometry={lowerGeoms.jeansPockets.scoopR}
                  material={materials.stitching}
                  userData={{ decalIgnore: true, garmentPartId: 'stitching' }}
                  onClick={handlePartClick('stitching')}
                />
                <mesh
                  geometry={lowerGeoms.jeansPockets.backYokeGeom}
                  material={materials.stitching}
                  userData={{ decalIgnore: true, garmentPartId: 'stitching' }}
                  onClick={handlePartClick('stitching')}
                />
                <mesh
                  name="part_back_pocket_l"
                  geometry={lowerGeoms.jeansPockets.backPocketL}
                  material={materials.pockets}
                  userData={{ garmentPartId: 'pockets' }}
                  castShadow={!isSoftwareGl}
                  onClick={handlePartClick('pockets')}
                />
                <mesh
                  name="part_back_pocket_r"
                  geometry={lowerGeoms.jeansPockets.backPocketR}
                  material={materials.pockets}
                  userData={{ garmentPartId: 'pockets' }}
                  castShadow={!isSoftwareGl}
                  onClick={handlePartClick('pockets')}
                />
              </group>
            )}

            {/* Curved Waist Drawstrings + Metal Aglets (Joggers / Shorts) */}
            {t.showDrawstrings && (
              <group userData={{ decalIgnore: true }} onClick={handlePartClick('stripe')}>
                <mesh
                  geometry={lowerGeoms.drawcords.cordL}
                  material={materials.stripe}
                  userData={{ decalIgnore: true, garmentPartId: 'stripe' }}
                />
                <mesh
                  geometry={lowerGeoms.drawcords.cordR}
                  material={materials.stripe}
                  userData={{ decalIgnore: true, garmentPartId: 'stripe' }}
                />
                {[lowerGeoms.drawcords.agletL, lowerGeoms.drawcords.agletR].map((ap, ai) => (
                  <mesh
                    key={`lag-${ai}`}
                    position={ap}
                    material={materials.hardware}
                    userData={{ decalIgnore: true, garmentPartId: 'hardware' }}
                  >
                    <cylinderGeometry args={[0.009, 0.007, 0.028, 10]} />
                  </mesh>
                ))}
              </group>
            )}

            {/* Left & Right Sculpted Legs */}
            <mesh
              name="part_leg_left"
              geometry={lowerGeoms.legL}
              material={materials.body}
              userData={{ garmentPartId: 'body' }}
              castShadow={!isSoftwareGl}
              receiveShadow={!isSoftwareGl}
              onClick={handlePartClick('body')}
            />
            <mesh
              name="part_leg_right"
              geometry={lowerGeoms.legR}
              material={materials.body}
              userData={{ garmentPartId: 'body' }}
              castShadow={!isSoftwareGl}
              receiveShadow={!isSoftwareGl}
              onClick={handlePartClick('body')}
            />

            {/* Double-Walled Ankle / Hem Cuffs */}
            <mesh
              name="part_leg_cuff_l"
              geometry={lowerGeoms.cuffL}
              material={lowerGeoms.pantsStyle === 'jeans' ? materials.body : materials.ribbedStripe}
              userData={{ garmentPartId: lowerGeoms.pantsStyle === 'jeans' ? 'body' : 'trim' }}
              castShadow={!isSoftwareGl}
              onClick={handlePartClick(lowerGeoms.pantsStyle === 'jeans' ? 'body' : 'trim')}
            />
            <mesh
              name="part_leg_cuff_r"
              geometry={lowerGeoms.cuffR}
              material={lowerGeoms.pantsStyle === 'jeans' ? materials.body : materials.ribbedStripe}
              userData={{ garmentPartId: lowerGeoms.pantsStyle === 'jeans' ? 'body' : 'trim' }}
              castShadow={!isSoftwareGl}
              onClick={handlePartClick(lowerGeoms.pantsStyle === 'jeans' ? 'body' : 'trim')}
            />

            {/* Leg-Hugging Curved Side Piping Stripes */}
            {t.showStripes && (
              <group onClick={handlePartClick('stripe')}>
                <mesh
                  geometry={lowerGeoms.stripeL}
                  material={materials.stripe}
                  userData={{ garmentPartId: 'stripe' }}
                />
                <mesh
                  geometry={lowerGeoms.stripeR}
                  material={materials.stripe}
                  userData={{ garmentPartId: 'stripe' }}
                />
              </group>
            )}

            {/* Curved Thigh-Hugging Cargo Bellow Pockets */}
            {(t.pocketStyle === 'cargo' || t.pocketStyle === 'chest') && (
              <group onClick={handlePartClick('pockets')}>
                {[lowerGeoms.cargoL, lowerGeoms.cargoR].map((cg, ci) => (
                  <group key={`p-cg-${ci}`}>
                    <mesh
                      geometry={cg.pocketGeom}
                      material={materials.pockets}
                      userData={{ garmentPartId: 'pockets' }}
                      castShadow={!isSoftwareGl}
                      receiveShadow={!isSoftwareGl}
                    />
                    <mesh
                      geometry={cg.flapGeom}
                      material={materials.trim}
                      userData={{ garmentPartId: 'trim' }}
                      castShadow={!isSoftwareGl}
                    />
                    <mesh
                      position={cg.snapPos}
                      rotation={[0, 0, Math.PI / 2]}
                      material={materials.hardware}
                      userData={{ decalIgnore: true, garmentPartId: 'hardware' }}
                    >
                      <cylinderGeometry args={[0.013, 0.013, 0.01, 12]} />
                    </mesh>
                  </group>
                ))}
              </group>
            )}
          </group>
        ) : design.category === 'shoes' && sneakerGeoms ? (
          /* ANATOMICALLY SCULPTED HIGH-TOP SNEAKERS PAIR */
          <group position={[0, -0.08, 0]} scale={[1.22, 1.22, 1.22]}>
            {[
              { side: -1 as const, geom: sneakerGeoms.left },
              { side: 1 as const, geom: sneakerGeoms.right },
            ].map(({ side, geom }) => (
              <group
                key={side}
                position={[side * 0.41, 0, side === -1 ? 0.07 : -0.07]}
                rotation={[0, side === -1 ? 0.4 : -0.5, 0]}
              >
                <mesh
                  name={`part_outsole_${side}`}
                  geometry={geom.outsoleGeom}
                  material={materials.stripe}
                  userData={{ garmentPartId: 'stripe' }}
                  castShadow={!isSoftwareGl}
                  receiveShadow={!isSoftwareGl}
                  onClick={handlePartClick('stripe')}
                />
                <mesh
                  name={`part_midsole_${side}`}
                  geometry={geom.midsoleGeom}
                  material={materials.trim}
                  userData={{ garmentPartId: 'trim' }}
                  castShadow={!isSoftwareGl}
                  receiveShadow={!isSoftwareGl}
                  onClick={handlePartClick('trim')}
                />
                <mesh
                  name={`part_shoe_upper_${side}`}
                  geometry={geom.upperGeom}
                  material={materials.body}
                  userData={{ garmentPartId: 'body' }}
                  castShadow={!isSoftwareGl}
                  receiveShadow={!isSoftwareGl}
                  onClick={handlePartClick('body')}
                />
                <mesh
                  name={`part_mudguard_${side}`}
                  geometry={geom.mudguardGeom}
                  material={materials.sleeves}
                  userData={{ garmentPartId: 'sleeves' }}
                  castShadow={!isSoftwareGl}
                  onClick={handlePartClick('sleeves')}
                />
                <mesh
                  name={`part_heel_counter_${side}`}
                  geometry={geom.heelCounterGeom}
                  material={materials.sleeves}
                  userData={{ garmentPartId: 'sleeves' }}
                  castShadow={!isSoftwareGl}
                  onClick={handlePartClick('sleeves')}
                />
                <mesh
                  name={`part_eyestay_${side}`}
                  geometry={geom.eyestayGeom}
                  material={materials.sleeves}
                  userData={{ garmentPartId: 'sleeves' }}
                  castShadow={!isSoftwareGl}
                  onClick={handlePartClick('sleeves')}
                />
                <mesh
                  name={`part_collar_${side}`}
                  geometry={geom.collarGeom}
                  material={materials.hood}
                  userData={{ garmentPartId: 'hood' }}
                  castShadow={!isSoftwareGl}
                  onClick={handlePartClick('hood')}
                />
                <mesh
                  name={`part_sockliner_${side}`}
                  geometry={geom.collarLiningGeom}
                  material={materials.inner}
                  userData={{ decalIgnore: true, garmentPartId: 'inner' }}
                  onClick={handlePartClick('inner')}
                />
                <mesh
                  name={`part_tongue_${side}`}
                  geometry={geom.tongueGeom}
                  material={materials.pockets}
                  userData={{ garmentPartId: 'pockets' }}
                  castShadow={!isSoftwareGl}
                  onClick={handlePartClick('pockets')}
                />
                {t.showStripes && (
                  <mesh
                    geometry={geom.swoopGeom}
                    material={materials.stripe}
                    userData={{ garmentPartId: 'stripe' }}
                    castShadow={!isSoftwareGl}
                    onClick={handlePartClick('stripe')}
                  />
                )}
                {t.showDrawstrings && (
                  <group userData={{ decalIgnore: true }}>
                    {geom.laceGeoms.map((lg, li) => (
                      <mesh
                        key={`lc-${li}`}
                        geometry={lg}
                        material={materials.trim}
                        userData={{ decalIgnore: true, garmentPartId: 'trim' }}
                        onClick={handlePartClick('trim')}
                      />
                    ))}
                    {geom.eyeletPositions.map((ep, ei) => (
                      <mesh
                        key={`ey-${ei}`}
                        position={ep}
                        rotation={[0, Math.PI / 2, 0]}
                        material={materials.hardware}
                        userData={{ decalIgnore: true, garmentPartId: 'hardware' }}
                        onClick={handlePartClick('hardware')}
                      >
                        <torusGeometry args={[0.012, 0.003, 6, 12]} />
                      </mesh>
                    ))}
                  </group>
                )}
              </group>
            ))}
          </group>
        ) : design.category === 'hat' && hatGeoms ? (
          /* HATS: SCULPTED 6-PANEL SNAPBACK CAP / BUCKET HAT / RIBBED BEANIE */
          <group
            position={[0, 0.05, 0]}
            scale={[1.38, 1.38, 1.38]}
            rotation={hatGeoms.hatStyle === 'cap' ? [0.08, -0.22, 0] : [0, 0, 0]}
          >
            <mesh
              name="part_hat_crown"
              geometry={hatGeoms.crownGeom}
              material={materials.body}
              userData={{ garmentPartId: 'body' }}
              castShadow={!isSoftwareGl}
              receiveShadow={!isSoftwareGl}
              onClick={handlePartClick('body')}
            />
            <mesh
              name="part_hat_lining"
              geometry={hatGeoms.innerGeom}
              material={materials.inner}
              userData={{ decalIgnore: true, garmentPartId: 'inner' }}
              onClick={handlePartClick('inner')}
            />
            <mesh
              name="part_hat_brim_or_cuff"
              geometry={hatGeoms.brimOrCuffGeom}
              material={
                hatGeoms.hatStyle === 'beanie' ? materials.ribbedStripe : materials.sleeves
              }
              userData={{ garmentPartId: hatGeoms.hatStyle === 'beanie' ? 'trim' : 'sleeves' }}
              castShadow={!isSoftwareGl}
              onClick={handlePartClick(hatGeoms.hatStyle === 'beanie' ? 'trim' : 'sleeves')}
            />
            {hatGeoms.hatStyle !== 'beanie' && (
              <mesh
                geometry={hatGeoms.bandOrUnderBrimGeom}
                material={materials.trim}
                userData={{ garmentPartId: 'trim' }}
                onClick={handlePartClick('trim')}
              />
            )}
            {t.showStitching && (
              <group userData={{ decalIgnore: true }} onClick={handlePartClick('stitching')}>
                {hatGeoms.stitchGeoms.map((sg, si) => (
                  <mesh
                    key={`hst-${si}`}
                    geometry={sg}
                    material={materials.stitching}
                    userData={{ decalIgnore: true, garmentPartId: 'stitching' }}
                  />
                ))}
              </group>
            )}
            {hatGeoms.snapStrapGeom && (
              <mesh
                geometry={hatGeoms.snapStrapGeom}
                material={materials.hardware}
                userData={{ decalIgnore: true, garmentPartId: 'hardware' }}
                onClick={handlePartClick('hardware')}
              />
            )}
            {t.showButtons && hatGeoms.buttonGeom && (
              <mesh
                geometry={hatGeoms.buttonGeom}
                material={materials.trim}
                userData={{ decalIgnore: true, garmentPartId: 'trim' }}
                onClick={handlePartClick('trim')}
              />
            )}
          </group>
        ) : design.category === 'gloves' && gloveGeoms ? (
          /* ERGONOMIC SCULPTED STREET / TACTICAL GLOVES PAIR */
          <group position={[0, 0.02, 0]} scale={[1.25, 1.25, 1.25]}>
            {[
              { side: -1 as const, geom: gloveGeoms.left },
              { side: 1 as const, geom: gloveGeoms.right },
            ].map(({ side, geom }) => (
              <group
                key={side}
                position={[side * 0.44, 0, 0]}
                rotation={[0.16, side * -0.24, side * -0.08]}
              >
                <mesh
                  name={`part_glove_palm_${side}`}
                  geometry={geom.palmGeom}
                  material={materials.body}
                  userData={{ garmentPartId: 'body' }}
                  castShadow={!isSoftwareGl}
                  receiveShadow={!isSoftwareGl}
                  onClick={handlePartClick('body')}
                />
                {geom.fingerGeoms.map((fg, fi) => (
                  <mesh
                    key={`fg-${fi}`}
                    geometry={fg}
                    material={materials.body}
                    userData={{ garmentPartId: 'body' }}
                    castShadow={!isSoftwareGl}
                    onClick={handlePartClick('body')}
                  />
                ))}
                <mesh
                  geometry={geom.thumbGeom}
                  material={materials.body}
                  userData={{ garmentPartId: 'body' }}
                  castShadow={!isSoftwareGl}
                  onClick={handlePartClick('body')}
                />
                <mesh
                  geometry={geom.knuckleGeom}
                  material={materials.trim}
                  userData={{ garmentPartId: 'trim' }}
                  castShadow={!isSoftwareGl}
                  onClick={handlePartClick('trim')}
                />
                <mesh
                  geometry={geom.cuffGeom}
                  material={materials.sleeves}
                  userData={{ garmentPartId: 'sleeves' }}
                  castShadow={!isSoftwareGl}
                  onClick={handlePartClick('sleeves')}
                />
                <mesh
                  geometry={geom.cuffLiningGeom}
                  material={materials.inner}
                  userData={{ decalIgnore: true, garmentPartId: 'inner' }}
                  onClick={handlePartClick('inner')}
                />
                <mesh
                  geometry={geom.strapGeom}
                  material={materials.stripe}
                  userData={{ garmentPartId: 'stripe' }}
                  onClick={handlePartClick('stripe')}
                />
                <mesh
                  geometry={geom.buckleGeom}
                  material={materials.hardware}
                  userData={{ decalIgnore: true, garmentPartId: 'hardware' }}
                  onClick={handlePartClick('hardware')}
                />
              </group>
            ))}
          </group>
        ) : (
          /* ACCESSORIES: BAG / GLASSES / CHAIN / BACKPACK */
          <group scale={[1.15, 1.15, 1.15]}>
            {t.accessorySubtype === 'glasses' ? (
              <group position={[0, 0.08, 0]} rotation={[0.06, -0.18, 0]}>
                <mesh
                  rotation={[0, -Math.PI * 0.28, 0]}
                  material={materials.hood}
                  userData={{ garmentPartId: 'hood' }}
                  onClick={handlePartClick('hood')}
                >
                  <cylinderGeometry args={[0.68, 0.68, 0.28, 36, 1, true, 0, Math.PI * 0.56]} />
                </mesh>
                <mesh
                  position={[0, 0.145, 0]}
                  rotation={[Math.PI / 2, 0, -Math.PI * 0.78]}
                  material={materials.body}
                  userData={{ garmentPartId: 'body' }}
                  onClick={handlePartClick('body')}
                >
                  <torusGeometry args={[0.68, 0.028, 12, 36, Math.PI * 0.56]} />
                </mesh>
                <mesh
                  position={[0, 0.16, 0]}
                  rotation={[Math.PI / 2, 0, -Math.PI * 0.78]}
                  material={materials.stripe}
                  userData={{ garmentPartId: 'stripe' }}
                  onClick={handlePartClick('stripe')}
                >
                  <torusGeometry args={[0.695, 0.011, 8, 36, Math.PI * 0.56]} />
                </mesh>
                {[-1, 1].map((side) => (
                  <mesh
                    key={side}
                    position={[side * 0.54, 0.09, 0.02]}
                    rotation={[0, side * 0.1, 0]}
                    material={materials.sleeves}
                    userData={{ garmentPartId: 'sleeves' }}
                    onClick={handlePartClick('sleeves')}
                  >
                    <boxGeometry args={[0.04, 0.06, 0.92]} />
                  </mesh>
                ))}
              </group>
            ) : t.accessorySubtype === 'chain' ? (
              <group position={[0, 0.12, 0]} rotation={[0.24, 0, 0]}>
                {Array.from({ length: 26 }, (_, i) => {
                  const ang = (i / 26) * Math.PI * 2;
                  const rx = 0.58;
                  const rz = 0.64;
                  const x = Math.sin(ang) * rx;
                  const y = -Math.cos(ang) * rz * 0.85;
                  const z = Math.cos(ang) * 0.18;
                  return (
                    <mesh
                      key={i}
                      position={[x, y, z]}
                      rotation={[i % 2 === 0 ? 0.45 : -0.45, ang, ang]}
                      material={materials.body}
                      userData={{ garmentPartId: 'body' }}
                      castShadow={!isSoftwareGl}
                      onClick={handlePartClick('body')}
                    >
                      <torusGeometry args={[0.085, 0.029, 12, 20]} />
                    </mesh>
                  );
                })}
                <mesh
                  position={[0, -0.72, 0.22]}
                  rotation={[0, 0, Math.PI / 4]}
                  material={materials.hood}
                  userData={{ garmentPartId: 'hood' }}
                  castShadow={!isSoftwareGl}
                  onClick={handlePartClick('hood')}
                >
                  <octahedronGeometry args={[0.19, 0]} />
                </mesh>
                <mesh
                  position={[0, -0.53, 0.2]}
                  material={materials.hardware}
                  userData={{ decalIgnore: true, garmentPartId: 'hardware' }}
                >
                  <torusGeometry args={[0.055, 0.016, 10, 18]} />
                </mesh>
              </group>
            ) : t.accessorySubtype === 'backpack' && miscGeoms?.bagMain && miscGeoms?.bagPocket ? (
              <group position={[0, 0.04, 0]}>
                <mesh
                  geometry={miscGeoms.bagMain}
                  material={materials.body}
                  userData={{ garmentPartId: 'body' }}
                  castShadow={!isSoftwareGl}
                  onClick={handlePartClick('body')}
                />
                <mesh
                  geometry={miscGeoms.bagPocket}
                  position={[0, -0.22, 0.24]}
                  material={materials.pockets}
                  userData={{ garmentPartId: 'pockets' }}
                  castShadow={!isSoftwareGl}
                  onClick={handlePartClick('pockets')}
                />
                <mesh
                  position={[0, 0.14, 0.22]}
                  material={materials.stripe}
                  userData={{ garmentPartId: 'stripe' }}
                  onClick={handlePartClick('stripe')}
                >
                  <boxGeometry args={[0.74, 0.045, 0.04]} />
                </mesh>
                <mesh
                  position={[0, 0.62, -0.02]}
                  material={materials.hood}
                  userData={{ garmentPartId: 'hood' }}
                  onClick={handlePartClick('hood')}
                >
                  <torusGeometry args={[0.14, 0.032, 10, 22, Math.PI]} />
                </mesh>
                {[-0.24, 0.24].map((sx, i) => (
                  <mesh
                    key={i}
                    position={[sx, 0, -0.26]}
                    material={materials.sleeves}
                    userData={{ garmentPartId: 'sleeves' }}
                    onClick={handlePartClick('sleeves')}
                  >
                    <boxGeometry args={[0.13, 0.94, 0.07]} />
                  </mesh>
                ))}
                <mesh
                  position={[0.16, 0.05, 0.34]}
                  material={materials.hardware}
                  userData={{ decalIgnore: true, garmentPartId: 'hardware' }}
                >
                  <boxGeometry args={[0.036, 0.085, 0.02]} />
                </mesh>
              </group>
            ) : miscGeoms?.bagMain && miscGeoms?.bagPocket ? (
              /* Stealth Crossbody Bag */
              <group position={[0, 0.05, 0]}>
                <mesh
                  geometry={miscGeoms.bagMain}
                  material={materials.body}
                  userData={{ garmentPartId: 'body' }}
                  castShadow={!isSoftwareGl}
                  onClick={handlePartClick('body')}
                />
                <mesh
                  geometry={miscGeoms.bagPocket}
                  position={[0, -0.08, 0.16]}
                  material={materials.pockets}
                  userData={{ garmentPartId: 'pockets' }}
                  onClick={handlePartClick('pockets')}
                />
                <mesh
                  position={[0, 0.14, 0.155]}
                  material={materials.stripe}
                  userData={{ garmentPartId: 'stripe' }}
                  onClick={handlePartClick('stripe')}
                >
                  <boxGeometry args={[0.84, 0.038, 0.03]} />
                </mesh>
                <mesh
                  position={[0, 0.12, 0.2]}
                  material={materials.hardware}
                  userData={{ decalIgnore: true, garmentPartId: 'hardware' }}
                  onClick={handlePartClick('hardware')}
                >
                  <boxGeometry args={[0.14, 0.11, 0.04]} />
                </mesh>
                <mesh
                  position={[0, 0.26, -0.02]}
                  material={materials.sleeves}
                  userData={{ garmentPartId: 'sleeves' }}
                  onClick={handlePartClick('sleeves')}
                >
                  <torusGeometry args={[0.62, 0.038, 10, 36, Math.PI]} />
                </mesh>
              </group>
            ) : null}
          </group>
        )}

        {/* Interactive 3D Surface-Projected Logos & Blender-Style Gizmo */}
        <DecalProjectionSystem
          garmentRoot={exportRootObj}
          decals={design.decals}
          selectedDecalId={selectedDecalId}
          onSelectDecal={(id) => {
            onSelectDecal(id);
            if (id) onSelectGizmoTarget('decal');
          }}
          onUpdateDecalTransform={onUpdateDecalTransform}
          gizmoMode={gizmoMode}
          gizmoSpace={gizmoSpace}
          gizmoAxis={gizmoAxis}
          gizmoTarget={gizmoTarget}
          textureResolution={textureResolution}
          clayPreview={clayPreview}
          category={design.category}
          tailoring={design.tailoring}
          geometryVersion={geometryVersionHash}
          isSoftwareGl={isSoftwareGl}
          onGizmoDraggingChange={handleRelayGizmoDragging}
          onSyncOrbitEnabled={onSyncOrbitEnabled}
          snapRequestCounter={snapRequestCounter}
        />
      </group>

      {/* Visual Selection Highlighting: ONLY selected part/slot when isolating, or full model when editing entire GLB */}
      {gizmoTarget === 'model' && exportRootObj && !customLoadedScene && (
        <SelectionBoxHighlight
          target={exportRootObj}
          color="#A855F7"
          partFilter={selectedPart}
          depsKey={`${highlightDepsKey}|${selectedPart}`}
        />
      )}
      {gizmoTarget === 'model' && exportRootObj && customLoadedScene && !selectedSlotLookup.obj && (
        <SelectionBoxHighlight
          target={exportRootObj}
          color="#A855F7"
          depsKey={highlightDepsKey}
        />
      )}
      {selectedSlotLookup.obj && (
        <SelectionBoxHighlight
          target={selectedSlotLookup.obj}
          color="#38BDF8"
          slotGroupIndex={selectedSlotLookup.groupIndex}
          depsKey={`${highlightDepsKey}|grp:${selectedSlotLookup.groupIndex ?? 'all'}`}
        />
      )}

      {/* Reliable 3D TransformControls for the Selected Clothing Model / Imported GLB */}
      {gizmoTarget === 'model' && gizmoMode !== 'place' && exportRootObj && (
        <TransformControls
          ref={handleModelTcRef}
          object={exportRootObj}
          mode={modelTcMode}
          space={gizmoSpace}
          size={0.92}
          showX={gizmoAxis === 'all' || gizmoAxis === 'X'}
          showY={gizmoAxis === 'all' || gizmoAxis === 'Y'}
          showZ={gizmoAxis === 'all' || gizmoAxis === 'Z'}
          onMouseDown={() => {
            onSyncOrbitEnabled?.(false);
            handleRelayGizmoDragging(true);
          }}
          onMouseUp={handleModelGizmoUp}
          onObjectChange={handleModelGizmoChange}
        />
      )}
    </group>
  );
};
