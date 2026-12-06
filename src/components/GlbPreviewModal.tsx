import React, { useEffect, useState } from 'react';
import * as THREE from 'three';
import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { Box, Download, Loader2, Pencil, RotateCw, X } from 'lucide-react';
import { loadCustomGarmentFile } from '../three/gltfIO';
import { fetchGlbArrayBuffer } from '../utils/assetApi';
import { GarmentModel } from '../three/GarmentModel';
import type { GarmentDesignState, StoredClothingAsset } from '../types/studio';

interface GlbPreviewModalProps {
  open: boolean;
  asset?: StoredClothingAsset | null;
  templateDesign?: GarmentDesignState | null;
  authToken?: string | null;
  onClose: () => void;
  onOpenInEditor?: () => void;
  onDownload?: () => void;
}

export const GlbPreviewModal: React.FC<GlbPreviewModalProps> = ({
  open,
  asset,
  templateDesign,
  authToken,
  onClose,
  onOpenInEditor,
  onDownload,
}) => {
  const [loadedGroup, setLoadedGroup] = useState<THREE.Group | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [autoRotate, setAutoRotate] = useState(true);
  const dummyExportRef = React.useRef<THREE.Group | null>(null);

  useEffect(() => {
    if (!open) {
      setLoadedGroup(null);
      setError(null);
      return;
    }
    if (!asset) {
      setLoadedGroup(null);
      setError(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    fetchGlbArrayBuffer(asset.modelUrl, authToken ?? null)
      .then((buf) => loadCustomGarmentFile(buf, asset.filename))
      .then((res) => {
        if (!cancelled) {
          setLoadedGroup(res.group);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load 3D preview.');
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [open, asset, authToken]);

  if (!open || (!asset && !templateDesign)) return null;

  const title = asset ? asset.name : templateDesign?.name ?? '3D Preview';
  const subtitle = asset
    ? `${asset.category} · ${asset.format.toUpperCase()} · ${asset.meshCount} mesh${asset.meshCount === 1 ? '' : 'es'} · ${asset.triangleCount.toLocaleString()} tris`
    : templateDesign
      ? `${templateDesign.category} template · Procedural PBR garment`
      : '';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="flex w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-[#782BFF]/40 bg-[#120E21] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-3.5">
          <div className="min-w-0">
            <h2 className="truncate font-display text-base font-bold text-white">{title}</h2>
            <p className="truncate text-[11px] capitalize text-slate-400">{subtitle}</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setAutoRotate((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                autoRotate
                  ? 'border-[#A855F7] bg-[#782BFF]/25 text-white'
                  : 'border-white/12 bg-[#1A152E] text-slate-300'
              }`}
            >
              <RotateCw className="h-3.5 w-3.5" /> Spin
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close 3D preview"
              className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 bg-[#1A152E] text-slate-300 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* 3D Canvas */}
        <div className="relative h-[410px] w-full bg-gradient-to-b from-[#17122B] to-[#0B0915]">
          {loading ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 text-xs text-slate-300">
              <Loader2 className="h-7 w-7 animate-spin text-[#A855F7]" />
              <span>Loading 3D clothing geometry...</span>
            </div>
          ) : error ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center text-xs text-rose-300">
              <Box className="h-8 w-8 text-rose-400" />
              <span>{error}</span>
            </div>
          ) : (
            <Canvas
              dpr={[1, 2]}
              camera={{ position: [0.35, 0.25, 3.3], fov: 36 }}
              gl={{
                antialias: true,
                toneMapping: THREE.ACESFilmicToneMapping,
                outputColorSpace: THREE.SRGBColorSpace,
              }}
            >
              <color attach="background" args={['#100C1E']} />
              <hemisphereLight args={['#E0D8FF', '#120C24', 1.2]} />
              <directionalLight position={[2.6, 3.4, 3.8]} intensity={2.2} color="#FFF9F2" />
              <directionalLight position={[-2.6, 1.4, 2.2]} intensity={0.95} color="#C8B6FF" />
              <directionalLight position={[0, 2.2, -3.4]} intensity={1.9} color="#A855F7" />

              {asset && loadedGroup ? (
                <group position={[0, 0.1, 0]}>
                  <primitive object={loadedGroup} />
                </group>
              ) : templateDesign ? (
                <GarmentModel
                  design={templateDesign}
                  wireframe={false}
                  clayPreview={false}
                  textureResolution={1024}
                  selectedPart="body"
                  onSelectPart={() => {}}
                  exportGroupRef={dummyExportRef}
                  isSoftwareGl={false}
                  selectedDecalId={null}
                  onSelectDecal={() => {}}
                  onUpdateDecalTransform={() => {}}
                  gizmoMode="translate"
                  gizmoSpace="local"
                  gizmoAxis="all"
                  gizmoTarget="decal"
                  onSelectGizmoTarget={() => {}}
                  onUpdateModelTransform={() => {}}
                />
              ) : null}

              <OrbitControls
                enablePan={false}
                autoRotate={autoRotate}
                autoRotateSpeed={2.2}
                minDistance={1.4}
                maxDistance={6.5}
              />
            </Canvas>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-[#0F0C1C] px-5 py-3.5">
          <span className="text-[11px] text-slate-400">
            Drag to rotate 360° · Scroll to zoom
          </span>
          <div className="flex items-center gap-2">
            {onDownload && (
              <button
                type="button"
                onClick={onDownload}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#1B1631] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-[#A855F7] hover:text-white"
              >
                <Download className="h-3.5 w-3.5" /> Download GLB
              </button>
            )}
            {onOpenInEditor && (
              <button
                type="button"
                onClick={onOpenInEditor}
                className="studio-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white"
              >
                <Pencil className="h-3.5 w-3.5" /> Open in 3D Editor
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
