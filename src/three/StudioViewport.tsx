import React, {
  Component,
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import {
  Box,
  Copy,
  Crosshair,
  Grid3x3,
  Magnet,
  Maximize2,
  Minimize2,
  Move,
  Orbit,
  Redo2,
  RotateCcw,
  RotateCw,
  Scaling,
  SlidersHorizontal,
  Trash2,
  Triangle,
  Undo2,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { GarmentModel } from './GarmentModel';
import { StudioPedestal } from './StudioPedestal';
import { exportGarmentToGLTF, loadCustomGarmentFile } from './gltfIO';
import { fetchGlbArrayBuffer } from '../utils/assetApi';
import { loadGlbBinary, saveGlbBinary } from '../utils/glbStorage';
import type {
  CameraAngleId,
  DecalLayer,
  GarmentDesignState,
  GarmentPartId,
  GizmoAxisFilter,
  GizmoMode,
  GizmoSpace,
  GizmoTarget,
  ImportedGlbInspection,
  ViewportSettings,
} from '../types/studio';

export interface StudioViewportHandle {
  resetCamera: () => void;
  setCameraAngle: (angle: CameraAngleId) => void;
  zoomBy: (factor: number) => void;
  captureSnapshot: (highRes4K?: boolean) => string;
  exportModel: (
    format: 'glb' | 'gltf',
    filename: string,
    embedImages?: boolean,
    maxTextureSize?: number,
  ) => Promise<{ sizeBytes: number; filename: string }>;
  triggerImportGlb: () => void;
  importGlbFile: (file: File) => Promise<void>;
}

interface StudioViewportProps {
  design: GarmentDesignState;
  settings: ViewportSettings;
  selectedPart: GarmentPartId;
  onSelectPart: (part: GarmentPartId) => void;
  selectedDecalId: string | null;
  onSelectDecal: (id: string | null) => void;
  onUpdateDecalTransform: (id: string, patch: Partial<DecalLayer>, commit?: boolean) => void;
  onDuplicateDecal: (id: string) => void;
  onDeleteDecal: (id: string) => void;
  onResetDecalTransform: (id: string) => void;
  gizmoTarget: GizmoTarget;
  onChangeGizmoTarget: (target: GizmoTarget) => void;
  onUpdateModelTransform: (
    patch: {
      position?: [number, number, number];
      rotation?: [number, number, number];
      scaleXYZ?: [number, number, number];
    },
    commit?: boolean,
  ) => void;
  onResetModelTransform: () => void;
  gizmoMode: GizmoMode;
  onChangeGizmoMode: (mode: GizmoMode) => void;
  gizmoSpace: GizmoSpace;
  onChangeGizmoSpace: (space: GizmoSpace) => void;
  gizmoAxis: GizmoAxisFilter;
  onChangeGizmoAxis: (axis: GizmoAxisFilter) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onToggleGrid: () => void;
  onToggleWireframe: () => void;
  onToggleAutoRotate: () => void;
  isFocusMode: boolean;
  onToggleFocusMode: () => void;
  onCustomModelLoaded: (payload: {
    filename: string;
    storageId: string;
    inspection: ImportedGlbInspection;
  }) => void;
  onAssetInspectionLoaded?: (inspection: ImportedGlbInspection) => void;
  authToken?: string | null;
  selectedImportedSlot?: string | null;
  onSelectImportedSlot?: (slotId: string) => void;
  onClearCustomModel: () => void;
  onNotify: (msg: string, tone?: 'success' | 'info' | 'error') => void;
}

const CAMERA_PRESETS: Record<CameraAngleId, [number, number, number]> = {
  hero: [0, 0.22, 3.65],
  front: [0, 0.14, 3.45],
  back: [0, 0.14, -3.45],
  left: [-3.45, 0.16, 0],
  right: [3.45, 0.16, 0],
  top: [0, 3.3, 1.15],
};

function detectSoftwareWebGL(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

let rectAreaLightInitialized = false;

/** Sets up procedural RoomEnvironment PMREM map + RectAreaLight studio softbox support */
const StudioEnvironmentRig: React.FC<{ exposure: number; isSoftwareGl: boolean }> = ({
  exposure,
  isSoftwareGl,
}) => {
  const { gl, scene, invalidate } = useThree();

  useEffect(() => {
    if (!isSoftwareGl && !rectAreaLightInitialized) {
      RectAreaLightUniformsLib.init();
      rectAreaLightInitialized = true;
    }
    const pmrem = new THREE.PMREMGenerator(gl);
    const room = new RoomEnvironment();
    const envRT = pmrem.fromScene(room, 0.04);
    scene.environment = envRT.texture;
    scene.fog = new THREE.FogExp2('#0B0915', 0.075);
    room.dispose();
    pmrem.dispose();
    invalidate();
    return () => {
      scene.environment = null;
      envRT.dispose();
    };
  }, [gl, scene, invalidate, isSoftwareGl]);

  useEffect(() => {
    gl.toneMappingExposure = exposure;
    invalidate();
  }, [gl, exposure, invalidate]);

  return null;
};

/** Camera controller with smooth exponential damping toward preset targets */
const CameraRig: React.FC<{
  controlsRef: React.RefObject<OrbitControlsImpl | null>;
  targetCamPos: React.MutableRefObject<THREE.Vector3 | null>;
  targetLookAt: React.MutableRefObject<THREE.Vector3 | null>;
  isSoftwareGl: boolean;
  disabled: boolean;
}> = ({ controlsRef, targetCamPos, targetLookAt, isSoftwareGl, disabled }) => {
  const { camera, invalidate } = useThree();

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    if (targetCamPos.current && targetLookAt.current && controlsRef.current) {
      if (isSoftwareGl) {
        camera.position.copy(targetCamPos.current);
        controlsRef.current.target.copy(targetLookAt.current);
        targetCamPos.current = null;
        targetLookAt.current = null;
        controlsRef.current.update();
        return;
      }
      camera.position.x = THREE.MathUtils.damp(camera.position.x, targetCamPos.current.x, 7.5, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, targetCamPos.current.y, 7.5, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, targetCamPos.current.z, 7.5, dt);

      controlsRef.current.target.x = THREE.MathUtils.damp(
        controlsRef.current.target.x,
        targetLookAt.current.x,
        7.5,
        dt,
      );
      controlsRef.current.target.y = THREE.MathUtils.damp(
        controlsRef.current.target.y,
        targetLookAt.current.y,
        7.5,
        dt,
      );
      controlsRef.current.target.z = THREE.MathUtils.damp(
        controlsRef.current.target.z,
        targetLookAt.current.z,
        7.5,
        dt,
      );
      controlsRef.current.update();

      if (camera.position.distanceTo(targetCamPos.current) < 0.015) {
        camera.position.copy(targetCamPos.current);
        controlsRef.current.target.copy(targetLookAt.current);
        targetCamPos.current = null;
        targetLookAt.current = null;
      } else {
        invalidate();
      }
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enabled={!disabled}
      enableDamping={!isSoftwareGl}
      dampingFactor={0.07}
      enablePan
      enableZoom
      minDistance={1.25}
      maxDistance={7.5}
      maxPolarAngle={Math.PI * 0.56}
      minPolarAngle={0.18}
      target={[0, 0.14, 0]}
      onStart={() => {
        targetCamPos.current = null;
        targetLookAt.current = null;
      }}
      onChange={() => invalidate()}
    />
  );
};

/** Expose gl renderer for synchronous 4K snapshot capture */
const RendererBridge: React.FC<{
  glRef: React.MutableRefObject<THREE.WebGLRenderer | null>;
  sceneRef: React.MutableRefObject<THREE.Scene | null>;
  camRef: React.MutableRefObject<THREE.Camera | null>;
}> = ({ glRef, sceneRef, camRef }) => {
  const { gl, scene, camera } = useThree();
  useEffect(() => {
    glRef.current = gl;
    sceneRef.current = scene;
    camRef.current = camera;
  }, [gl, scene, camera, glRef, sceneRef, camRef]);
  return null;
};

class CanvasErrorBoundary extends Component<
  { children: React.ReactNode; fallback: React.ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    return this.state.hasError ? this.props.fallback : this.props.children;
  }
}

export const StudioViewport = forwardRef<StudioViewportHandle, StudioViewportProps>(
  (
    {
      design,
      settings,
      selectedPart,
      onSelectPart,
      selectedDecalId,
      onSelectDecal,
      onUpdateDecalTransform,
      onDuplicateDecal,
      onDeleteDecal,
      onResetDecalTransform,
      gizmoTarget,
      onChangeGizmoTarget,
      onUpdateModelTransform,
      onResetModelTransform,
      gizmoMode,
      onChangeGizmoMode,
      gizmoSpace,
      onChangeGizmoSpace,
      gizmoAxis,
      onChangeGizmoAxis,
      canUndo,
      canRedo,
      onUndo,
      onRedo,
      onToggleGrid,
      onToggleWireframe,
      onToggleAutoRotate,
      isFocusMode,
      onToggleFocusMode,
      onCustomModelLoaded,
      onAssetInspectionLoaded,
      authToken,
      selectedImportedSlot,
      onSelectImportedSlot,
      onClearCustomModel,
      onNotify,
    },
    ref,
  ) => {
    const isSoftwareGl = useMemo(() => detectSoftwareWebGL(), []);
    const [contextLost, setContextLost] = useState(false);
    const [customScene, setCustomScene] = useState<THREE.Group | null>(null);
    const [isDraggingGlb, setIsDraggingGlb] = useState(false);
    const [gizmoDragging, setGizmoDragging] = useState(false);
    const [snapRequestCounter, setSnapRequestCounter] = useState(0);
    const [showNumericBar, setShowNumericBar] = useState(false);

    const exportGroupRef = useRef<THREE.Group | null>(null);
    const controlsRef = useRef<OrbitControlsImpl | null>(null);
    const targetCamPos = useRef<THREE.Vector3 | null>(null);
    const targetLookAt = useRef<THREE.Vector3 | null>(null);
    const glRef = useRef<THREE.WebGLRenderer | null>(null);
    const sceneRef = useRef<THREE.Scene | null>(null);
    const camRef = useRef<THREE.Camera | null>(null);
    const fileInputRef = useRef<HTMLInputElement | null>(null);
    const loadedSourceKeyRef = useRef<string | undefined>(undefined);

    const syncOrbitEnabled = useCallback((enabled: boolean) => {
      if (controlsRef.current) {
        controlsRef.current.enabled = enabled;
      }
    }, []);

    // Sync custom GLB scene when design.customGlbAssetId or design.customGlbStorageId changes
    useEffect(() => {
      if (!design.customGlbName && !design.customGlbAssetId) {
        loadedSourceKeyRef.current = undefined;
        setCustomScene((prev) => (prev === null ? prev : null));
        return;
      }

      const sourceKey = design.customGlbAssetId
        ? `asset:${design.customGlbAssetId}`
        : design.customGlbStorageId
          ? `idb:${design.customGlbStorageId}`
          : undefined;

      if (!sourceKey || loadedSourceKeyRef.current === sourceKey) return;
      let cancelled = false;

      if (design.customGlbAssetId) {
        fetchGlbArrayBuffer(`/api/assets/${encodeURIComponent(design.customGlbAssetId)}/model`, authToken ?? null)
          .then(async (buffer) => {
            if (cancelled) return;
            const loaded = await loadCustomGarmentFile(
              buffer,
              design.customGlbName || `${design.customGlbAssetId}.glb`,
            );
            if (!cancelled) {
              loadedSourceKeyRef.current = sourceKey;
              setCustomScene(loaded.group);
              onAssetInspectionLoaded?.(loaded.inspection);
            }
          })
          .catch((err) => {
            if (!cancelled) {
              onNotify(
                err instanceof Error ? err.message : 'Could not load 3D clothing asset.',
                'error',
              );
            }
          });
      } else if (design.customGlbStorageId) {
        loadGlbBinary(design.customGlbStorageId)
          .then(async (record) => {
            if (!record || cancelled) return;
            const loaded = await loadCustomGarmentFile(
              record.buffer,
              record.filename || design.customGlbName,
            );
            if (!cancelled) {
              loadedSourceKeyRef.current = sourceKey;
              setCustomScene(loaded.group);
              onAssetInspectionLoaded?.(loaded.inspection);
            }
          })
          .catch(() => {
            // Silently ignore missing IndexedDB entry
          });
      }

      return () => {
        cancelled = true;
      };
    }, [
      design.customGlbName,
      design.customGlbAssetId,
      design.customGlbStorageId,
      authToken,
      onAssetInspectionLoaded,
      onNotify,
    ]);

    const moveToAngle = useCallback(
      (angle: CameraAngleId) => {
        const [x, y, z] = CAMERA_PRESETS[angle];
        targetCamPos.current = new THREE.Vector3(x, y, z);
        targetLookAt.current = new THREE.Vector3(0, 0.14, 0);
        if (isSoftwareGl && camRef.current && controlsRef.current) {
          camRef.current.position.set(x, y, z);
          controlsRef.current.target.set(0, 0.14, 0);
          controlsRef.current.update();
        }
      },
      [isSoftwareGl],
    );

    const zoomBy = useCallback(
      (factor: number) => {
        const cam = camRef.current;
        const ctrl = controlsRef.current;
        if (!cam || !ctrl) return;
        const offset = cam.position.clone().sub(ctrl.target);
        const nextDist = THREE.MathUtils.clamp(offset.length() * factor, 1.25, 7.2);
        offset.setLength(nextDist);
        const nextPos = ctrl.target.clone().add(offset);
        if (isSoftwareGl) {
          cam.position.copy(nextPos);
          ctrl.update();
        } else {
          targetCamPos.current = nextPos;
          targetLookAt.current = ctrl.target.clone();
        }
      },
      [isSoftwareGl],
    );

    const captureSnapshot = useCallback(
      (highRes4K = false) => {
        const gl = glRef.current;
        const scene = sceneRef.current;
        const cam = camRef.current as THREE.PerspectiveCamera | null;
        if (!gl || !scene || !cam) return '';

        // Hide interactive gizmos in rendered PNG output
        const hiddenHelpers: { obj: THREE.Object3D; prev: boolean }[] = [];
        scene.traverse((obj) => {
          if (obj.userData?.isGizmoHelper) {
            hiddenHelpers.push({ obj, prev: obj.visible });
            obj.visible = false;
          }
        });

        try {
          if (!highRes4K) {
            gl.render(scene, cam);
            return gl.domElement.toDataURL('image/png');
          }

          const prevSize = new THREE.Vector2();
          gl.getSize(prevSize);
          const prevPr = gl.getPixelRatio();
          const prevAspect = cam.aspect;

          const targetW = isSoftwareGl ? 1920 : 3840;
          const targetH = isSoftwareGl ? 1080 : 2160;

          gl.setPixelRatio(1);
          gl.setSize(targetW, targetH, false);
          cam.aspect = targetW / targetH;
          cam.updateProjectionMatrix();
          gl.render(scene, cam);
          const dataUrl = gl.domElement.toDataURL('image/png');

          gl.setPixelRatio(prevPr);
          gl.setSize(prevSize.x, prevSize.y, false);
          cam.aspect = prevAspect;
          cam.updateProjectionMatrix();
          gl.render(scene, cam);

          return dataUrl;
        } catch {
          return '';
        } finally {
          for (const entry of hiddenHelpers) {
            entry.obj.visible = entry.prev;
          }
        }
      },
      [isSoftwareGl],
    );

    const handleGlbFile = useCallback(
      async (file: File) => {
        try {
          const loaded = await loadCustomGarmentFile(file);
          const storageId = `glb-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
          await saveGlbBinary(storageId, loaded.filename, loaded.buffer);
          loadedSourceKeyRef.current = `idb:${storageId}`;
          setCustomScene(loaded.group);
          onCustomModelLoaded({
            filename: loaded.filename,
            storageId,
            inspection: loaded.inspection,
          });
          moveToAngle('hero');

          const warnParts: string[] = [];
          if (!loaded.inspection.hasAnyUVs) {
            warnParts.push('missing UV maps (recoloring works; decal mapping limited)');
          } else if (loaded.inspection.missingUVMeshes.length > 0) {
            warnParts.push(`${loaded.inspection.missingUVMeshes.length} mesh(es) lack UVs`);
          }
          if (loaded.inspection.missingTextureMaterials.length > 0 && loaded.inspection.slots.every((s) => !s.hasBaseMap)) {
            warnParts.push('no embedded diffuse textures');
          }

          if (warnParts.length > 0) {
            onNotify(`Loaded ${loaded.filename} (${warnParts.join('; ')})`, 'info');
          } else {
            onNotify(
              `Loaded ${loaded.filename} (${loaded.inspection.meshCount} mesh slot${loaded.inspection.meshCount > 1 ? 's' : ''})`,
              'success',
            );
          }
        } catch (err) {
          onNotify(
            err instanceof Error
              ? err.message
              : 'Could not parse that GLB/GLTF file. Try a valid glTF 2.0 asset.',
            'error',
          );
        }
      },
      [moveToAngle, onCustomModelLoaded, onNotify],
    );

    useImperativeHandle(
      ref,
      () => ({
        resetCamera: () => moveToAngle('hero'),
        setCameraAngle: (angle) => moveToAngle(angle),
        zoomBy,
        captureSnapshot,
        exportModel: async (format, filename, embedImages = true, maxTextureSize = 4096) => {
          if (!exportGroupRef.current) {
            throw new Error('No 3D garment loaded to export.');
          }
          return exportGarmentToGLTF(exportGroupRef.current, {
            format,
            filename,
            embedImages,
            maxTextureSize,
          });
        },
        triggerImportGlb: () => fileInputRef.current?.click(),
        importGlbFile: handleGlbFile,
      }),
      [moveToAngle, zoomBy, captureSnapshot, handleGlbFile],
    );

    // Keyboard shortcuts for Blender-style 3D gizmo + Undo/Redo
    useEffect(() => {
      const onKeyDown = (e: KeyboardEvent) => {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
          e.preventDefault();
          if (e.shiftKey) {
            if (canRedo) onRedo();
          } else if (canUndo) {
            onUndo();
          }
          return;
        }
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
          e.preventDefault();
          if (canRedo) onRedo();
          return;
        }

        const k = e.key.toLowerCase();
        if (k === 'g') {
          onChangeGizmoMode('translate');
        } else if (k === 'r') {
          onChangeGizmoMode('rotate');
        } else if (k === 's') {
          onChangeGizmoMode('scale');
        } else if (k === 'p' && selectedDecalId) {
          onChangeGizmoTarget('decal');
          onChangeGizmoMode('place');
        } else if (selectedDecalId && gizmoTarget === 'decal' && (e.key === 'Delete' || e.key === 'Backspace')) {
          e.preventDefault();
          onDeleteDecal(selectedDecalId);
        }
      };

      window.addEventListener('keydown', onKeyDown);
      return () => window.removeEventListener('keydown', onKeyDown);
    }, [
      selectedDecalId,
      gizmoTarget,
      canUndo,
      canRedo,
      onUndo,
      onRedo,
      onChangeGizmoMode,
      onChangeGizmoTarget,
      onDeleteDecal,
    ]);

    const activeSelectedDecal = design.decals.find(
      (d) => d.id === selectedDecalId && d.visible,
    );
    const effectiveTarget: GizmoTarget =
      gizmoTarget === 'decal' && activeSelectedDecal ? 'decal' : 'model';

    const modelPos: [number, number, number] = design.customGlbPosition ?? [0, 0, 0];
    const modelRotRad: [number, number, number] = design.customGlbRotation ?? [0, 0, 0];
    const modelScaleXYZ: [number, number, number] = design.customGlbScaleXYZ ?? [
      design.customGlbScale ?? 1,
      design.customGlbScale ?? 1,
      design.customGlbScale ?? 1,
    ];

    const continuousLoop = !isSoftwareGl && (design.effects.levitate || design.effects.autoRotate);

    const fallbackNode = (
      <div className="flex h-full w-full flex-col items-center justify-center gap-3 p-8 text-center">
        <Box className="h-12 w-12 text-[#9B5CFF]" />
        <p className="font-display text-lg font-semibold text-white">3D WebGL Preview Paused</p>
        <p className="max-w-xs text-xs text-slate-400">
          WebGL rendering context could not be initialized or was lost.
        </p>
        <button
          onClick={() => setContextLost(false)}
          className="studio-btn-primary mt-1 rounded-xl px-4 py-2 text-xs font-semibold text-white"
        >
          Reload Viewport
        </button>
      </div>
    );

    return (
      <div
        className="studio-viewport-bg relative flex h-full w-full select-none flex-col overflow-hidden"
        onDragOver={(e) => {
          if (Array.from(e.dataTransfer.items).some((i) => i.kind === 'file')) {
            e.preventDefault();
            setIsDraggingGlb(true);
          }
        }}
        onDragLeave={() => setIsDraggingGlb(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDraggingGlb(false);
          const f = e.dataTransfer.files[0];
          if (f && /\.(glb|gltf)$/i.test(f.name)) {
            void handleGlbFile(f);
          }
        }}
      >
        {/* Hidden GLB/GLTF file input */}
        <input
          ref={fileInputRef}
          type="file"
          accept=".glb,.gltf"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handleGlbFile(f);
            e.target.value = '';
          }}
        />

        {/* Subtle spotlight gradient glow behind garment */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden"
        >
          <div
            className="absolute left-1/2 top-[12%] h-[420px] w-[420px] -translate-x-1/2 rounded-full opacity-40"
            style={{
              background: `radial-gradient(circle, ${design.effects.rimGlowColor}44 0%, transparent 68%)`,
            }}
          />
          <svg
            viewBox="0 0 120 90"
            className="absolute right-[8%] top-[10%] h-36 w-44 text-[#6B38D4]/[0.11]"
            fill="currentColor"
          >
            <path d="M12 68 L4 22 L38 44 L60 8 L82 44 L116 22 L108 68 Z M14 74 H106 V84 H14 Z" />
          </svg>
        </div>

        {/* Left vertical floating viewport control dock */}
        <div className="pointer-events-auto absolute left-3 top-1/2 z-20 flex -translate-y-1/2 flex-col items-center gap-1 rounded-2xl border border-[#782BFF]/30 bg-[#141024]/92 p-1.5 shadow-xl sm:left-4">
          <button
            type="button"
            onClick={() => moveToAngle('hero')}
            title="Reset 3D camera"
            className="flex h-11 w-10 flex-col items-center justify-center gap-0.5 rounded-xl text-slate-200 transition-colors hover:bg-[#782BFF]/25 hover:text-white"
          >
            <Box className="h-4 w-4 text-[#B794FF]" />
            <span className="text-[10px] font-semibold leading-none tracking-wide">3D</span>
          </button>

          <button
            type="button"
            onClick={onToggleFocusMode}
            title={isFocusMode ? 'Exit focus view' : 'Expand 3D viewport'}
            className={`flex h-9 w-10 items-center justify-center rounded-xl transition-colors ${
              isFocusMode
                ? 'bg-[#782BFF] text-white'
                : 'text-slate-300 hover:bg-[#782BFF]/25 hover:text-white'
            }`}
          >
            {isFocusMode ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>

          <div className="my-0.5 h-px w-6 bg-white/10" />

          <button
            type="button"
            onClick={() => zoomBy(0.82)}
            title="Zoom in"
            className="flex h-9 w-10 items-center justify-center rounded-xl text-slate-300 transition-colors hover:bg-[#782BFF]/25 hover:text-white"
          >
            <ZoomIn className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => zoomBy(1.22)}
            title="Zoom out"
            className="flex h-9 w-10 items-center justify-center rounded-xl text-slate-300 transition-colors hover:bg-[#782BFF]/25 hover:text-white"
          >
            <ZoomOut className="h-4 w-4" />
          </button>

          <div className="my-0.5 h-px w-6 bg-white/10" />

          <button
            type="button"
            onClick={onToggleGrid}
            title="Toggle floor grid"
            className={`flex h-9 w-10 items-center justify-center rounded-xl transition-colors ${
              settings.showGrid
                ? 'bg-[#782BFF]/80 text-white'
                : 'text-slate-300 hover:bg-[#782BFF]/25 hover:text-white'
            }`}
          >
            <Grid3x3 className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onToggleWireframe}
            title="Toggle wireframe view"
            className={`flex h-9 w-10 items-center justify-center rounded-xl transition-colors ${
              settings.wireframe
                ? 'bg-[#782BFF]/80 text-white'
                : 'text-slate-300 hover:bg-[#782BFF]/25 hover:text-white'
            }`}
          >
            <Triangle className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onToggleAutoRotate}
            title="Toggle 360° turntable rotation"
            className={`flex h-9 w-10 items-center justify-center rounded-xl transition-colors ${
              design.effects.autoRotate
                ? 'bg-[#782BFF]/80 text-white'
                : 'text-slate-300 hover:bg-[#782BFF]/25 hover:text-white'
            }`}
          >
            <Orbit className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            title="Import custom .GLB / .GLTF garment"
            className="flex h-9 w-10 items-center justify-center rounded-xl text-slate-300 transition-colors hover:bg-[#782BFF]/25 hover:text-white"
          >
            <Upload className="h-4 w-4" />
          </button>

          <div className="my-0.5 h-px w-6 bg-white/10" />

          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            title="Undo (Ctrl+Z)"
            className="flex h-8 w-10 items-center justify-center rounded-xl text-slate-300 transition-colors hover:bg-[#782BFF]/25 hover:text-white disabled:opacity-30"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            title="Redo (Ctrl+Shift+Z)"
            className="flex h-8 w-10 items-center justify-center rounded-xl text-slate-300 transition-colors hover:bg-[#782BFF]/25 hover:text-white disabled:opacity-30"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Top-left active garment & selected part/slot */}
        <div className="pointer-events-none absolute left-4 top-3.5 z-10 flex flex-wrap items-center gap-2 text-xs text-slate-300/90">
          <span className="font-display text-sm font-semibold text-white">{design.name}</span>
          <span aria-hidden="true" className="text-slate-500">·</span>
          <span className="text-[#C4B5FD] capitalize">
            {design.customGlbName && selectedImportedSlot
              ? `${selectedImportedSlot.replace('_', ' ')} slot`
              : `${selectedPart} selected`}
          </span>
          {design.customGlbName && (
            <button
              type="button"
              onClick={onClearCustomModel}
              className="pointer-events-auto ml-1 inline-flex items-center gap-1 rounded-lg border border-white/15 bg-[#1B172E] px-2 py-0.5 text-[11px] text-slate-200 hover:border-[#A855F7] whitespace-nowrap shrink-0"
            >
              <RotateCcw className="h-3 w-3" /> Return to studio mesh
            </button>
          )}
        </div>

        {/* Unified Blender-Style 3D Transform Toolbar (Model + Decal Gizmos) */}
        <div className="pointer-events-auto absolute right-3 top-3 z-20 flex max-w-[calc(100%-24px)] flex-col items-end gap-1.5">
          <div className="flex flex-wrap items-center gap-1 rounded-xl border border-[#782BFF]/40 bg-[#141024]/94 px-2 py-1.5 shadow-xl">
            {/* Target Switcher: Clothing Model vs Logo/Decal */}
            <div className="mr-1 flex items-center rounded-lg border border-white/10 bg-[#0E0B1A] p-0.5">
              <button
                type="button"
                onClick={() => {
                  onChangeGizmoTarget('model');
                  if (gizmoMode === 'place') onChangeGizmoMode('translate');
                }}
                className={`rounded-md px-2 py-0.5 text-[10.5px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  effectiveTarget === 'model'
                    ? 'bg-[#782BFF] text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Model
              </button>
              <button
                type="button"
                disabled={!activeSelectedDecal}
                onClick={() => onChangeGizmoTarget('decal')}
                title={activeSelectedDecal ? `Transform ${activeSelectedDecal.name}` : 'Add/select a logo first'}
                className={`rounded-md px-2 py-0.5 text-[10.5px] font-semibold transition-colors whitespace-nowrap shrink-0 disabled:opacity-35 ${
                  effectiveTarget === 'decal'
                    ? 'bg-[#0EA5E9] text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {activeSelectedDecal ? activeSelectedDecal.name.slice(0, 12) : 'Logo'}
              </button>
            </div>

            <button
              type="button"
              onClick={() => onChangeGizmoMode('translate')}
              title="Move Tool (G)"
              className={`flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-medium whitespace-nowrap shrink-0 ${
                gizmoMode === 'translate'
                  ? 'bg-[#782BFF] text-white'
                  : 'text-slate-300 hover:bg-white/10'
              }`}
            >
              <Move className="h-3.5 w-3.5" /> Move
            </button>

            <button
              type="button"
              onClick={() => onChangeGizmoMode('rotate')}
              title="Rotate Tool (R)"
              className={`flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-medium whitespace-nowrap shrink-0 ${
                gizmoMode === 'rotate'
                  ? 'bg-[#782BFF] text-white'
                  : 'text-slate-300 hover:bg-white/10'
              }`}
            >
              <RotateCw className="h-3.5 w-3.5" /> Rotate
            </button>

            <button
              type="button"
              onClick={() => onChangeGizmoMode('scale')}
              title="Scale Tool (S)"
              className={`flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-medium whitespace-nowrap shrink-0 ${
                gizmoMode === 'scale'
                  ? 'bg-[#782BFF] text-white'
                  : 'text-slate-300 hover:bg-white/10'
              }`}
            >
              <Scaling className="h-3.5 w-3.5" /> Scale
            </button>

            {effectiveTarget === 'decal' && activeSelectedDecal && (
              <button
                type="button"
                onClick={() => onChangeGizmoMode('place')}
                title="Click & drag directly on garment surface (P)"
                className={`flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-medium whitespace-nowrap shrink-0 ${
                  gizmoMode === 'place'
                    ? 'bg-[#0EA5E9] text-white'
                    : 'text-slate-300 hover:bg-white/10'
                }`}
              >
                <Crosshair className="h-3.5 w-3.5" /> Place
              </button>
            )}

            <div className="mx-0.5 h-4 w-px bg-white/10" />

            {/* Axis constraints */}
            {(['all', 'X', 'Y', 'Z'] as GizmoAxisFilter[]).map((ax) => (
              <button
                key={ax}
                type="button"
                onClick={() => onChangeGizmoAxis(ax)}
                title={`Constraint axis: ${ax}`}
                className={`h-7 rounded-md px-1.5 text-[10px] font-semibold uppercase whitespace-nowrap shrink-0 ${
                  gizmoAxis === ax
                    ? 'bg-white/20 text-white'
                    : 'text-slate-400 hover:bg-white/10 hover:text-white'
                }`}
              >
                {ax}
              </button>
            ))}

            <button
              type="button"
              onClick={() => onChangeGizmoSpace(gizmoSpace === 'local' ? 'world' : 'local')}
              title="Toggle Local / World gizmo orientation"
              className="h-7 rounded-lg border border-white/10 px-2 text-[10px] font-semibold uppercase text-slate-200 hover:border-[#A855F7] whitespace-nowrap shrink-0"
            >
              {gizmoSpace}
            </button>

            {effectiveTarget === 'decal' && activeSelectedDecal && (
              <button
                type="button"
                onClick={() => setSnapRequestCounter((c) => c + 1)}
                title="Snap logo tightly to nearest garment surface"
                className="flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] text-sky-300 hover:bg-sky-500/20 whitespace-nowrap shrink-0"
              >
                <Magnet className="h-3.5 w-3.5" /> Snap
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowNumericBar((v) => !v)}
              title="Toggle exact XYZ numerical transform controls"
              className={`flex h-7 items-center gap-1 rounded-lg px-2 text-[10.5px] font-semibold whitespace-nowrap shrink-0 ${
                showNumericBar ? 'bg-[#782BFF]/40 text-white' : 'text-slate-300 hover:bg-white/10'
              }`}
            >
              <SlidersHorizontal className="h-3 w-3" /> XYZ
            </button>

            <div className="mx-0.5 h-4 w-px bg-white/10" />

            {effectiveTarget === 'decal' && activeSelectedDecal && (
              <>
                <button
                  type="button"
                  onClick={() => onDuplicateDecal(activeSelectedDecal.id)}
                  title="Duplicate Logo"
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-300 hover:bg-white/10 hover:text-white"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteDecal(activeSelectedDecal.id)}
                  title="Delete Logo (Del)"
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-rose-400 hover:bg-rose-500/20"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => {
                if (effectiveTarget === 'decal' && activeSelectedDecal) {
                  onResetDecalTransform(activeSelectedDecal.id);
                } else {
                  onResetModelTransform();
                }
              }}
              title={effectiveTarget === 'decal' ? 'Reset Logo Transform' : 'Reset Model Transform'}
              className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-300 hover:bg-white/10 hover:text-white"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Expandable Numerical Precision XYZ Panel */}
          {showNumericBar && (
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-white/12 bg-[#141024]/95 px-3 py-2 text-[10.5px] shadow-xl">
              {effectiveTarget === 'model' ? (
                <>
                  <div className="flex items-center gap-1">
                    <span className="font-semibold text-slate-400">Pos</span>
                    {(['X', 'Y', 'Z'] as const).map((lbl, idx) => (
                      <label key={lbl} className="flex items-center gap-0.5 text-slate-300">
                        <span className="text-[9.5px] text-slate-500">{lbl}</span>
                        <input
                          type="number"
                          step={0.05}
                          value={Number(modelPos[idx].toFixed(2))}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value) || 0;
                            const next: [number, number, number] = [...modelPos] as [number, number, number];
                            next[idx] = THREE.MathUtils.clamp(val, -2, 2);
                            onUpdateModelTransform({ position: next }, true);
                          }}
                          className="font-mono-num w-14 rounded border border-white/12 bg-[#0D0A1A] px-1 py-0.5 text-[10.5px] text-white outline-none focus:border-[#A855F7]"
                        />
                      </label>
                    ))}
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="font-semibold text-slate-400">Rot°</span>
                    {(['X', 'Y', 'Z'] as const).map((lbl, idx) => (
                      <label key={lbl} className="flex items-center gap-0.5 text-slate-300">
                        <span className="text-[9.5px] text-slate-500">{lbl}</span>
                        <input
                          type="number"
                          step={5}
                          value={Math.round((modelRotRad[idx] * 180) / Math.PI)}
                          onChange={(e) => {
                            const deg = parseFloat(e.target.value) || 0;
                            const next: [number, number, number] = [...modelRotRad] as [number, number, number];
                            next[idx] = (deg * Math.PI) / 180;
                            onUpdateModelTransform({ rotation: next }, true);
                          }}
                          className="font-mono-num w-14 rounded border border-white/12 bg-[#0D0A1A] px-1 py-0.5 text-[10.5px] text-white outline-none focus:border-[#A855F7]"
                        />
                      </label>
                    ))}
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="font-semibold text-slate-400">Scale</span>
                    {(['X', 'Y', 'Z'] as const).map((lbl, idx) => (
                      <label key={lbl} className="flex items-center gap-0.5 text-slate-300">
                        <span className="text-[9.5px] text-slate-500">{lbl}</span>
                        <input
                          type="number"
                          step={0.05}
                          min={0.25}
                          max={3}
                          value={Number(modelScaleXYZ[idx].toFixed(2))}
                          onChange={(e) => {
                            const val = THREE.MathUtils.clamp(parseFloat(e.target.value) || 1, 0.25, 3);
                            const next: [number, number, number] = [...modelScaleXYZ] as [number, number, number];
                            next[idx] = val;
                            onUpdateModelTransform({ scaleXYZ: next }, true);
                          }}
                          className="font-mono-num w-14 rounded border border-white/12 bg-[#0D0A1A] px-1 py-0.5 text-[10.5px] text-white outline-none focus:border-[#A855F7]"
                        />
                      </label>
                    ))}
                  </div>
                </>
              ) : activeSelectedDecal ? (
                <>
                  <div className="flex items-center gap-1">
                    <span className="font-semibold text-slate-400">Pos</span>
                    {(['X', 'Y', 'Z'] as const).map((lbl, idx) => {
                      const pos = activeSelectedDecal.position3D ?? [
                        activeSelectedDecal.x * 0.35,
                        activeSelectedDecal.y * 0.4,
                        0.28,
                      ];
                      return (
                        <label key={lbl} className="flex items-center gap-0.5 text-slate-300">
                          <span className="text-[9.5px] text-slate-500">{lbl}</span>
                          <input
                            type="number"
                            step={0.02}
                            value={Number(pos[idx].toFixed(2))}
                            onChange={(e) => {
                              const val = parseFloat(e.target.value) || 0;
                              const next: [number, number, number] = [...pos] as [number, number, number];
                              next[idx] = val;
                              onUpdateDecalTransform(activeSelectedDecal.id, { position3D: next }, true);
                            }}
                            className="font-mono-num w-14 rounded border border-white/12 bg-[#0D0A1A] px-1 py-0.5 text-[10.5px] text-white outline-none focus:border-[#A855F7]"
                          />
                        </label>
                      );
                    })}
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="font-semibold text-slate-400">Rot°</span>
                    {(['X', 'Y', 'Z'] as const).map((lbl, idx) => {
                      const rotRad = activeSelectedDecal.rotation3D ?? [
                        0,
                        0,
                        (activeSelectedDecal.rotation * Math.PI) / 180,
                      ];
                      return (
                        <label key={lbl} className="flex items-center gap-0.5 text-slate-300">
                          <span className="text-[9.5px] text-slate-500">{lbl}</span>
                          <input
                            type="number"
                            step={5}
                            value={Math.round((rotRad[idx] * 180) / Math.PI)}
                            onChange={(e) => {
                              const deg = parseFloat(e.target.value) || 0;
                              const next: [number, number, number] = [...rotRad] as [number, number, number];
                              next[idx] = (deg * Math.PI) / 180;
                              onUpdateDecalTransform(
                                activeSelectedDecal.id,
                                {
                                  rotation3D: next,
                                  ...(idx === 2 ? { rotation: deg } : {}),
                                },
                                true,
                              );
                            }}
                            className="font-mono-num w-14 rounded border border-white/12 bg-[#0D0A1A] px-1 py-0.5 text-[10.5px] text-white outline-none focus:border-[#A855F7]"
                          />
                        </label>
                      );
                    })}
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="font-semibold text-slate-400">Scale</span>
                    {(['X', 'Y', 'Z'] as const).map((lbl, idx) => {
                      const sc3 = activeSelectedDecal.scale3D ?? [
                        activeSelectedDecal.scale * 0.48,
                        activeSelectedDecal.scale * 0.48,
                        activeSelectedDecal.decalDepth ?? 0.36,
                      ];
                      return (
                        <label key={lbl} className="flex items-center gap-0.5 text-slate-300">
                          <span className="text-[9.5px] text-slate-500">{lbl}</span>
                          <input
                            type="number"
                            step={0.02}
                            min={0.06}
                            max={2.4}
                            value={Number(sc3[idx].toFixed(2))}
                            onChange={(e) => {
                              const val = THREE.MathUtils.clamp(parseFloat(e.target.value) || 0.25, 0.06, 2.4);
                              const next: [number, number, number] = [...sc3] as [number, number, number];
                              next[idx] = val;
                              onUpdateDecalTransform(
                                activeSelectedDecal.id,
                                {
                                  scale3D: next,
                                  ...(idx === 2 ? { decalDepth: val } : {}),
                                },
                                true,
                              );
                            }}
                            className="font-mono-num w-14 rounded border border-white/12 bg-[#0D0A1A] px-1 py-0.5 text-[10.5px] text-white outline-none focus:border-[#A855F7]"
                          />
                        </label>
                      );
                    })}
                  </div>
                </>
              ) : null}
            </div>
          )}
        </div>

        {/* 3D WebGL Canvas */}
        <div className="relative h-full w-full flex-1">
          {contextLost ? (
            fallbackNode
          ) : (
            <CanvasErrorBoundary fallback={fallbackNode}>
              <Canvas
                frameloop={continuousLoop ? 'always' : 'demand'}
                dpr={isSoftwareGl ? 1 : [1, 2]}
                shadows={!isSoftwareGl}
                camera={{ position: CAMERA_PRESETS.hero, fov: 36, near: 0.1, far: 60 }}
                gl={{
                  antialias: !isSoftwareGl,
                  powerPreference: 'high-performance',
                  alpha: true,
                  preserveDrawingBuffer: true,
                  toneMapping: THREE.ACESFilmicToneMapping,
                  toneMappingExposure: settings.exposure,
                  outputColorSpace: THREE.SRGBColorSpace,
                }}
                onCreated={({ gl }) => {
                  const dom = gl.domElement;
                  dom.addEventListener('webglcontextlost', (e) => {
                    e.preventDefault();
                    setContextLost(true);
                  });
                  dom.addEventListener('webglcontextrestored', () => {
                    setContextLost(false);
                  });
                }}
              >
                <StudioEnvironmentRig exposure={settings.exposure} isSoftwareGl={isSoftwareGl} />

                {/* Studio Lighting Rig: Hemisphere + Softbox RectAreaLights + 2048px Shadow Key + Neon Rim */}
                <hemisphereLight
                  args={['#D8D0FF', '#120C24', settings.ambientIntensity * 1.1]}
                />

                {!isSoftwareGl && (
                  <>
                    <rectAreaLight
                      position={[2.4, 2.6, 3.2]}
                      width={3.2}
                      height={3.2}
                      intensity={settings.keyIntensity * 2.2}
                      color="#FFF8F0"
                    />
                    <rectAreaLight
                      position={[-2.8, 1.5, 2.2]}
                      width={3.0}
                      height={2.8}
                      intensity={settings.keyIntensity * 1.1}
                      color="#C8B6FF"
                    />
                  </>
                )}

                <directionalLight
                  position={[2.8, 3.8, 4.2]}
                  intensity={settings.keyIntensity}
                  color="#FFF9F2"
                  castShadow={!isSoftwareGl}
                  shadow-mapSize={[2048, 2048]}
                  shadow-camera-left={-2.5}
                  shadow-camera-right={2.5}
                  shadow-camera-top={2.5}
                  shadow-camera-bottom={-2.5}
                  shadow-bias={-0.0003}
                  shadow-normalBias={0.02}
                />

                <directionalLight
                  position={[-3.4, 1.8, 2.2]}
                  intensity={settings.keyIntensity * 0.42}
                  color="#C8B6FF"
                />

                <directionalLight
                  position={[0, 2.6, -3.8]}
                  intensity={settings.rimIntensity}
                  color={settings.rimColor}
                />

                <pointLight
                  position={[0, -0.85, 0.2]}
                  intensity={2.2 * Math.max(0.2, design.effects.rimGlowIntensity)}
                  distance={4.2}
                  color={design.effects.rimGlowColor}
                />

                <GarmentModel
                  design={design}
                  wireframe={settings.wireframe}
                  clayPreview={settings.clayPreview}
                  textureResolution={settings.textureResolution}
                  selectedPart={selectedPart}
                  onSelectPart={onSelectPart}
                  exportGroupRef={exportGroupRef}
                  customLoadedScene={customScene}
                  selectedImportedSlot={selectedImportedSlot}
                  onSelectImportedSlot={onSelectImportedSlot}
                  isSoftwareGl={isSoftwareGl}
                  selectedDecalId={selectedDecalId}
                  onSelectDecal={onSelectDecal}
                  onUpdateDecalTransform={onUpdateDecalTransform}
                  gizmoMode={gizmoMode}
                  gizmoSpace={gizmoSpace}
                  gizmoAxis={gizmoAxis}
                  gizmoTarget={effectiveTarget}
                  onSelectGizmoTarget={onChangeGizmoTarget}
                  onUpdateModelTransform={onUpdateModelTransform}
                  onGizmoDraggingChange={setGizmoDragging}
                  onSyncOrbitEnabled={syncOrbitEnabled}
                  snapRequestCounter={snapRequestCounter}
                />

                <StudioPedestal
                  visible={settings.showPedestal}
                  showGrid={settings.showGrid}
                  glowColor={design.effects.rimGlowColor}
                  glowIntensity={design.effects.rimGlowIntensity}
                  isSoftwareGl={isSoftwareGl}
                />

                <CameraRig
                  controlsRef={controlsRef}
                  targetCamPos={targetCamPos}
                  targetLookAt={targetLookAt}
                  isSoftwareGl={isSoftwareGl}
                  disabled={gizmoDragging}
                />
                <RendererBridge glRef={glRef} sceneRef={sceneRef} camRef={camRef} />
              </Canvas>
            </CanvasErrorBoundary>
          )}
        </div>

        {/* Subtle curved 360° orbit hint arrows around pedestal */}
        {settings.showPedestal && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute bottom-[15%] left-1/2 z-10 flex w-[min(360px,74%)] -translate-x-1/2 items-center justify-between opacity-75"
          >
            <svg
              viewBox="0 0 42 28"
              className="h-6 w-9 text-[#8E5CFF]"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M26 22 C11 20, 6 12, 12 6" />
              <path d="M18 17 L27 22 L19 26" />
              <path d="M6 7 L13 5 L14 12" />
            </svg>
            <svg
              viewBox="0 0 42 28"
              className="h-6 w-9 scale-x-[-1] text-[#8E5CFF]"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M26 22 C11 20, 6 12, 12 6" />
              <path d="M18 17 L27 22 L19 26" />
              <path d="M6 7 L13 5 L14 12" />
            </svg>
          </div>
        )}

        {/* Quick camera angle bar */}
        <div className="pointer-events-auto absolute bottom-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1 rounded-xl border border-white/10 bg-[#120E20]/88 px-2 py-1 text-[11px] text-slate-300">
          {(['front', 'back', 'left', 'right', 'top'] as CameraAngleId[]).map((ang) => (
            <button
              key={ang}
              type="button"
              onClick={() => moveToAngle(ang)}
              className="rounded-lg px-2 py-1 capitalize transition-colors hover:bg-[#782BFF]/30 hover:text-white whitespace-nowrap shrink-0"
            >
              {ang}
            </button>
          ))}
        </div>

        {/* Drag-and-drop GLB overlay */}
        {isDraggingGlb && (
          <div className="pointer-events-none absolute inset-4 z-30 flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[#A855F7] bg-[#140F28]/90">
            <Upload className="h-9 w-9 text-[#C084FC]" />
            <p className="font-display text-base font-semibold text-white">
              Drop .GLB or .GLTF clothing model
            </p>
          </div>
        )}
      </div>
    );
  },
);

StudioViewport.displayName = 'StudioViewport';
