import React, { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Crosshair,
  Eraser,
  Eye,
  EyeOff,
  ImagePlus,
  Lock,
  Magnet,
  Move,
  Redo2,
  RotateCcw,
  RotateCw,
  Scaling,
  Trash2,
  Type,
  Undo2,
  Unlock,
  Upload,
} from 'lucide-react';
import { EMBLEMS, getEmblemPreviewUrl } from '../../data/emblems';
import { removeImageBackground } from '../../three/fabricTextures';
import type {
  DecalFontFamily,
  DecalLayer,
  DecalZone,
  EmblemId,
  GizmoMode,
  GizmoSpace,
  TextureResolution,
} from '../../types/studio';

interface DecalsPanelProps {
  decals: DecalLayer[];
  selectedDecalId: string | null;
  onSelectDecal: (id: string | null) => void;
  onAddEmblem: (emblemId: EmblemId, zone?: DecalZone) => void;
  onAddImage: (file: File, zone?: DecalZone) => void;
  onAddText: (text: string, font: DecalFontFamily, color: string, zone: DecalZone) => void;
  onUpdateDecal: (id: string, patch: Partial<DecalLayer>, commit?: boolean) => void;
  onDuplicateDecal: (id: string) => void;
  onDeleteDecal: (id: string) => void;
  onReorderDecal: (id: string, dir: -1 | 1) => void;
  onResetDecalTransform: (id: string) => void;
  gizmoMode: GizmoMode;
  onChangeGizmoMode: (mode: GizmoMode) => void;
  gizmoSpace: GizmoSpace;
  onChangeGizmoSpace: (space: GizmoSpace) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  importedMissingUVs?: boolean;
}

const ZONES: { id: DecalZone; label: string }[] = [
  { id: 'front', label: 'Front' },
  { id: 'back', label: 'Back' },
  { id: 'leftSleeve', label: 'L. Sleeve' },
  { id: 'rightSleeve', label: 'R. Sleeve' },
  { id: 'pocket', label: 'Pocket' },
];

const FONTS: DecalFontFamily[] = [
  'Outfit',
  'Oswald',
  'Anton',
  'Plus Jakarta Sans',
  'Playfair Display',
  'JetBrains Mono',
];

const RESOLUTIONS: TextureResolution[] = [512, 1024, 2048, 4096];

export const DecalsPanel: React.FC<DecalsPanelProps> = ({
  decals,
  selectedDecalId,
  onSelectDecal,
  onAddEmblem,
  onAddImage,
  onAddText,
  onUpdateDecal,
  onDuplicateDecal,
  onDeleteDecal,
  onReorderDecal,
  onResetDecalTransform,
  gizmoMode,
  onChangeGizmoMode,
  gizmoSpace,
  onChangeGizmoSpace,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  importedMissingUVs = false,
}) => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const padRef = useRef<HTMLDivElement | null>(null);
  const [draggingPad, setDraggingPad] = useState(false);
  const [newText, setNewText] = useState('STUDIO 26');
  const [newFont, setNewFont] = useState<DecalFontFamily>('Oswald');
  const [newTextColor, setNewTextColor] = useState('#FFFFFF');
  const [activeZone, setActiveZone] = useState<DecalZone>('front');
  const [processingBg, setProcessingBg] = useState(false);
  const [uniformScaleLock, setUniformScaleLock] = useState(true);

  const selected = decals.find((d) => d.id === selectedDecalId) ?? decals[decals.length - 1] ?? null;

  const handlePadPointer = (e: React.PointerEvent<HTMLDivElement>, commit = false) => {
    if (!selected || !padRef.current) return;
    const rect = padRef.current.getBoundingClientRect();
    const nx = Math.max(-1, Math.min(1, ((e.clientX - rect.left) / rect.width) * 2 - 1));
    const ny = Math.max(-1, Math.min(1, -(((e.clientY - rect.top) / rect.height) * 2 - 1)));
    onUpdateDecal(
      selected.id,
      {
        x: Number(nx.toFixed(2)),
        y: Number(ny.toFixed(2)),
        position3D: undefined,
        rotation3D: undefined,
      },
      commit,
    );
  };

  const handleToggleRemoveBg = async (layer: DecalLayer, nextEnabled: boolean, tol?: number) => {
    const tolerance = tol ?? layer.removeBgTolerance ?? 42;
    if (!nextEnabled) {
      onUpdateDecal(layer.id, { removeBg: false, removeBgTolerance: tolerance }, true);
      return;
    }
    if (!layer.imageDataUrl) return;
    setProcessingBg(true);
    try {
      const cleaned = await removeImageBackground(layer.imageDataUrl, tolerance);
      onUpdateDecal(
        layer.id,
        {
          removeBg: true,
          removeBgTolerance: tolerance,
          processedImageDataUrl: cleaned,
        },
        true,
      );
    } finally {
      setProcessingBg(false);
    }
  };

  const pos3D = selected?.position3D ?? [selected?.x ?? 0, selected?.y ?? 0, 0.3];
  const rotDeg: [number, number, number] = selected?.rotation3D
    ? [
        Math.round((selected.rotation3D[0] * 180) / Math.PI),
        Math.round((selected.rotation3D[1] * 180) / Math.PI),
        Math.round((selected.rotation3D[2] * 180) / Math.PI),
      ]
    : [0, 0, Math.round(selected?.rotation ?? 0)];
  const sc3D = selected?.scale3D ?? [
    0.45 * (selected?.scale ?? 0.6),
    0.45 * (selected?.scale ?? 0.6),
    selected?.decalDepth ?? 0.36,
  ];

  return (
    <div className="space-y-4">
      <input
        ref={fileRef}
        type="file"
        accept="image/png,image/jpeg,image/jpg,image/webp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onAddImage(f, activeZone);
          e.target.value = '';
        }}
      />

      {importedMissingUVs && (
        <div className="rounded-xl border border-amber-400/35 bg-amber-500/10 px-3 py-2 text-[10.5px] text-amber-200">
          Imported GLB has missing mesh UVs — surface raycast &amp; 3D projection decals still wrap accurately over the mesh geometry.
        </div>
      )}

      {/* Target Zone Picker for New Placements */}
      <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-[#110E1F] p-1">
        {ZONES.map((z) => (
          <button
            key={z.id}
            type="button"
            onClick={() => setActiveZone(z.id)}
            className={`flex-1 rounded-lg py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
              activeZone === z.id
                ? 'bg-[#782BFF] text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            {z.label}
          </button>
        ))}
      </div>

      {/* Upload Custom Image Box */}
      <button
        type="button"
        onClick={() => fileRef.current?.click()}
        className="flex w-full items-center justify-between gap-3 rounded-xl border border-dashed border-[#8E3DFF]/55 bg-[#1B1533]/70 px-3.5 py-2.5 text-left transition-colors hover:border-[#A855F7] hover:bg-[#241B44]"
      >
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#782BFF]/30 text-[#DEC9FF]">
            <ImagePlus className="h-4 w-4" />
          </div>
          <div>
            <span className="block text-xs font-semibold text-white">Upload Logo / Graphic</span>
            <span className="text-[10px] text-slate-400">PNG, JPG, JPEG, WEBP · Up to 4K projection</span>
          </div>
        </div>
        <span className="studio-btn-primary inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold text-white whitespace-nowrap shrink-0">
          <Upload className="h-3 w-3" />
          Upload
        </span>
      </button>

      {/* Add Custom Text */}
      <div className="rounded-xl border border-white/10 bg-[#120F21] p-3">
        <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-white">
          <Type className="h-3.5 w-3.5 text-[#B77CFF]" />
          <span>Add Custom Text</span>
        </div>
        <div className="flex gap-1.5">
          <input
            type="text"
            value={newText}
            maxLength={24}
            onChange={(e) => setNewText(e.target.value)}
            placeholder="Enter print text..."
            className="min-w-0 flex-1 rounded-lg border border-white/12 bg-[#1A162D] px-2.5 py-1.5 text-xs text-white outline-none focus:border-[#A855F7]"
          />
          <input
            type="color"
            value={newTextColor}
            onChange={(e) => setNewTextColor(e.target.value)}
            aria-label="Text color"
            className="h-8 w-8 shrink-0 rounded-lg border border-white/15 bg-transparent p-0.5"
          />
          <button
            type="button"
            onClick={() => {
              if (newText.trim()) {
                onAddText(newText.trim(), newFont, newTextColor, activeZone);
              }
            }}
            className="studio-btn-primary shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold text-white"
          >
            Add
          </button>
        </div>
        <div className="mt-2 flex items-center gap-2">
          <label className="text-[11px] text-slate-400 shrink-0">Font</label>
          <select
            value={newFont}
            onChange={(e) => setNewFont(e.target.value as DecalFontFamily)}
            className="w-full rounded-lg border border-white/12 bg-[#1A162D] px-2 py-1 text-[11px] text-white outline-none focus:border-[#A855F7]"
          >
            {FONTS.map((f) => (
              <option key={f} value={f} className="bg-[#171426]">
                {f}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Built-In Emblem Library */}
      <div>
        <span className="mb-1.5 block text-[11px] font-semibold text-slate-400">
          Emblem &amp; Graphic Library
        </span>
        <div className="grid grid-cols-6 gap-1.5">
          {EMBLEMS.map((em) => (
            <button
              key={em.id}
              type="button"
              title={`Place ${em.name} on ${activeZone}`}
              onClick={() => onAddEmblem(em.id, activeZone)}
              className="group flex aspect-square items-center justify-center rounded-xl border border-white/10 bg-[#1B172E] p-1.5 transition-all hover:border-[#A855F7] hover:bg-[#261E44]"
            >
              <img
                src={getEmblemPreviewUrl(
                  em.id,
                  em.defaultColor === '#12101B' || em.defaultColor === '#161321'
                    ? '#F5F3FF'
                    : em.defaultColor,
                  em.defaultAccent,
                )}
                alt={em.name}
                className="h-full w-full object-contain transition-transform group-hover:scale-110"
              />
            </button>
          ))}
        </div>
      </div>

      {/* Layer Stack Management */}
      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <span className="text-[11px] font-semibold text-slate-400">
            Active Layers ({decals.length})
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              title="Undo"
              className="rounded-md border border-white/10 bg-[#181429] p-1 text-slate-300 hover:text-white disabled:opacity-30"
            >
              <Undo2 className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={onRedo}
              disabled={!canRedo}
              title="Redo"
              className="rounded-md border border-white/10 bg-[#181429] p-1 text-slate-300 hover:text-white disabled:opacity-30"
            >
              <Redo2 className="h-3 w-3" />
            </button>
          </div>
        </div>
        {decals.length === 0 ? (
          <div className="rounded-xl border border-white/8 bg-[#120F21] px-3 py-4 text-center text-[11px] text-slate-400">
            Click an emblem, add text, or upload a logo to place on your 3D garment.
          </div>
        ) : (
          <div className="max-h-32 space-y-1 overflow-y-auto pr-0.5 studio-scroll">
            {[...decals].reverse().map((layer) => {
              const isSel = selected?.id === layer.id;
              return (
                <div
                  key={layer.id}
                  onClick={() => onSelectDecal(layer.id)}
                  className={`flex cursor-pointer items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 text-xs transition-colors ${
                    isSel
                      ? 'border-[#A855F7] bg-[#782BFF]/20 text-white'
                      : 'border-white/8 bg-[#171328] text-slate-300 hover:border-white/20'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[11px] font-semibold">{layer.name}</p>
                    <p className="text-[10px] text-slate-400 capitalize">
                      {layer.kind} ·{' '}
                      {layer.zone === 'leftSleeve'
                        ? 'L. Sleeve'
                        : layer.zone === 'rightSleeve'
                          ? 'R. Sleeve'
                          : layer.zone === 'pocket'
                            ? 'Pocket'
                            : layer.zone}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-0.5" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      title={layer.visible ? 'Hide layer' : 'Show layer'}
                      onClick={() => onUpdateDecal(layer.id, { visible: !layer.visible }, true)}
                      className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                    >
                      {layer.visible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                    </button>
                    <button
                      type="button"
                      title="Move layer up"
                      onClick={() => onReorderDecal(layer.id, 1)}
                      className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                    >
                      <ArrowUp className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      title="Move layer down"
                      onClick={() => onReorderDecal(layer.id, -1)}
                      className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                    >
                      <ArrowDown className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      title="Duplicate layer"
                      onClick={() => onDuplicateDecal(layer.id)}
                      className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                    >
                      <Copy className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      title="Delete layer"
                      onClick={() => onDeleteDecal(layer.id)}
                      className="rounded p-1 text-rose-400/80 hover:bg-rose-500/20 hover:text-rose-200"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Selected Layer 3D Transform & Surface Projection Inspector */}
      {selected && (
        <div className="space-y-3 rounded-2xl border border-[#782BFF]/30 bg-[#120E22] p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-xs font-bold text-white">3D Transform: {selected.name}</span>
            <div className="flex items-center gap-1">
              <select
                value={selected.zone}
                onChange={(e) =>
                  onUpdateDecal(
                    selected.id,
                    {
                      zone: e.target.value as DecalZone,
                      position3D: undefined,
                      rotation3D: undefined,
                    },
                    true,
                  )
                }
                className="rounded-lg border border-white/12 bg-[#1B172E] px-2 py-0.5 text-[11px] text-[#DEC9FF] outline-none"
              >
                {ZONES.map((z) => (
                  <option key={z.id} value={z.id} className="bg-[#171426]">
                    {z.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => onResetDecalTransform(selected.id)}
                title="Reset 3D transform"
                className="rounded-lg border border-white/10 bg-[#1B172E] p-1 text-slate-300 hover:border-[#A855F7] hover:text-white"
              >
                <RotateCcw className="h-3 w-3" />
              </button>
            </div>
          </div>

          {/* 3D Gizmo Tool Switcher */}
          <div className="grid grid-cols-4 gap-1">
            {[
              { id: 'translate' as const, label: 'Move', icon: Move },
              { id: 'rotate' as const, label: 'Rotate', icon: RotateCw },
              { id: 'scale' as const, label: 'Scale', icon: Scaling },
              { id: 'place' as const, label: 'Surface', icon: Crosshair },
            ].map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => onChangeGizmoMode(id)}
                className={`flex items-center justify-center gap-1 rounded-lg border py-1.5 text-[10.5px] font-semibold transition-colors whitespace-nowrap ${
                  gizmoMode === id
                    ? 'border-[#A855F7] bg-[#782BFF]/30 text-white'
                    : 'border-white/10 bg-[#19152B] text-slate-300 hover:text-white'
                }`}
              >
                <Icon className="h-3 w-3" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between gap-2 text-[10.5px]">
            <button
              type="button"
              onClick={() =>
                onUpdateDecal(selected.id, { snapToSurface: !selected.snapToSurface }, true)
              }
              className={`flex flex-1 items-center justify-center gap-1 rounded-lg border py-1 font-medium transition-colors ${
                selected.snapToSurface
                  ? 'border-sky-500/60 bg-sky-500/15 text-sky-200'
                  : 'border-white/10 bg-[#19152B] text-slate-400 hover:text-white'
              }`}
            >
              <Magnet className="h-3 w-3" />
              <span>Snap to Cloth: {selected.snapToSurface ? 'On' : 'Off'}</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeGizmoSpace(gizmoSpace === 'local' ? 'world' : 'local')}
              className="rounded-lg border border-white/10 bg-[#19152B] px-2.5 py-1 font-semibold uppercase text-slate-300 hover:border-[#A855F7]"
            >
              {gizmoSpace} Space
            </button>
          </div>

          {/* 2D Zone Drag Pad + Quick Opacity & Uniform Scale */}
          <div className="flex gap-3">
            <div
              ref={padRef}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                setDraggingPad(true);
                handlePadPointer(e, false);
              }}
              onPointerMove={(e) => {
                if (draggingPad) handlePadPointer(e, false);
              }}
              onPointerUp={(e) => {
                if (draggingPad) {
                  setDraggingPad(false);
                  handlePadPointer(e, true);
                }
              }}
              className="relative h-24 w-24 shrink-0 cursor-crosshair overflow-hidden rounded-xl border border-[#782BFF]/40 bg-[#1A1530]"
              title="Quick zone offset pad"
            >
              <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-white/10" />
              <div className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-white/10" />
              <div
                className="pointer-events-none absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-[#8E3DFF] shadow"
                style={{
                  left: `${(selected.x * 0.5 + 0.5) * 100}%`,
                  top: `${(-selected.y * 0.5 + 0.5) * 100}%`,
                }}
              />
              <span className="pointer-events-none absolute bottom-1 left-1.5 text-[9px] text-slate-400">
                Zone pad
              </span>
            </div>

            <div className="min-w-0 flex-1 space-y-2">
              <div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-300">Width / Scale</span>
                  <button
                    type="button"
                    onClick={() => setUniformScaleLock((v) => !v)}
                    title="Toggle uniform vs independent X/Y scaling"
                    className="flex items-center gap-1 text-[10px] text-[#C4B5FD]"
                  >
                    {uniformScaleLock ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                    <span>{uniformScaleLock ? 'Uniform' : 'Free X/Y'}</span>
                  </button>
                </div>
                <input
                  type="range"
                  min={0.08}
                  max={1.5}
                  step={0.01}
                  value={sc3D[0]}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    const ratio = sc3D[0] > 0.01 ? sc3D[1] / sc3D[0] : 1;
                    onUpdateDecal(selected.id, {
                      scale3D: [v, uniformScaleLock ? Number((v * ratio).toFixed(3)) : sc3D[1], sc3D[2]],
                    });
                  }}
                  className="studio-slider w-full"
                />
              </div>

              {!uniformScaleLock && (
                <div>
                  <div className="flex justify-between text-[11px]">
                    <span className="text-slate-300">Height (Y)</span>
                    <span className="font-mono-num text-[#C4B5FD]">{sc3D[1].toFixed(2)}m</span>
                  </div>
                  <input
                    type="range"
                    min={0.08}
                    max={1.5}
                    step={0.01}
                    value={sc3D[1]}
                    onChange={(e) =>
                      onUpdateDecal(selected.id, {
                        scale3D: [sc3D[0], parseFloat(e.target.value), sc3D[2]],
                      })
                    }
                    className="studio-slider w-full"
                  />
                </div>
              )}

              <div>
                <div className="flex justify-between text-[11px]">
                  <span className="text-slate-300">Opacity</span>
                  <span className="font-mono-num text-[#C4B5FD]">
                    {Math.round(selected.opacity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.05}
                  max={1}
                  step={0.01}
                  value={selected.opacity}
                  onChange={(e) => onUpdateDecal(selected.id, { opacity: parseFloat(e.target.value) })}
                  className="studio-slider w-full"
                />
              </div>
            </div>
          </div>

          {/* Numeric X/Y/Z Position & Rotation Inputs */}
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                3D Position (X/Y/Z)
              </span>
              <div className="grid grid-cols-3 gap-1">
                {(['X', 'Y', 'Z'] as const).map((axis, idx) => (
                  <input
                    key={axis}
                    type="number"
                    step={0.02}
                    value={Number(pos3D[idx].toFixed(2))}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value) || 0;
                      const next: [number, number, number] = [...pos3D] as [number, number, number];
                      next[idx] = val;
                      onUpdateDecal(selected.id, { position3D: next }, true);
                    }}
                    title={`Position ${axis}`}
                    className="font-mono-num w-full rounded-md border border-white/10 bg-[#1B172E] px-1.5 py-1 text-center text-[10.5px] text-white outline-none focus:border-[#A855F7]"
                  />
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                3D Rotation (deg)
              </span>
              <div className="grid grid-cols-3 gap-1">
                {(['RX', 'RY', 'RZ'] as const).map((axis, idx) => (
                  <input
                    key={axis}
                    type="number"
                    step={5}
                    value={rotDeg[idx]}
                    onChange={(e) => {
                      const deg = parseFloat(e.target.value) || 0;
                      const nextDeg: [number, number, number] = [...rotDeg] as [
                        number,
                        number,
                        number,
                      ];
                      nextDeg[idx] = deg;
                      onUpdateDecal(
                        selected.id,
                        {
                          rotation3D: [
                            (nextDeg[0] * Math.PI) / 180,
                            (nextDeg[1] * Math.PI) / 180,
                            (nextDeg[2] * Math.PI) / 180,
                          ],
                        },
                        true,
                      );
                    }}
                    title={`Rotation ${axis}`}
                    className="font-mono-num w-full rounded-md border border-white/10 bg-[#1B172E] px-1.5 py-1 text-center text-[10.5px] text-white outline-none focus:border-[#A855F7]"
                  />
                ))}
              </div>
            </div>
          </div>

          {/* Decal Depth, Surface Offset (mm) & Logo Texture Resolution (up to 4K) */}
          <div className="grid grid-cols-2 gap-2.5 pt-0.5">
            <div>
              <div className="flex justify-between text-[10px] text-slate-400">
                <span>Surface Offset</span>
                <span className="font-mono-num text-[#C4B5FD]">
                  {((selected.surfaceOffset ?? 0.006) * 1000).toFixed(1)}mm
                </span>
              </div>
              <input
                type="range"
                min={0.001}
                max={0.04}
                step={0.001}
                value={selected.surfaceOffset ?? 0.006}
                onChange={(e) =>
                  onUpdateDecal(selected.id, { surfaceOffset: parseFloat(e.target.value) })
                }
                className="studio-slider w-full"
              />
            </div>

            <div>
              <div className="flex justify-between text-[10px] text-slate-400">
                <span>Projection Depth</span>
                <span className="font-mono-num text-[#C4B5FD]">{sc3D[2].toFixed(2)}m</span>
              </div>
              <input
                type="range"
                min={0.08}
                max={1.1}
                step={0.02}
                value={sc3D[2]}
                onChange={(e) => {
                  const d = parseFloat(e.target.value);
                  onUpdateDecal(selected.id, {
                    decalDepth: d,
                    scale3D: [sc3D[0], sc3D[1], d],
                  });
                }}
                className="studio-slider w-full"
              />
            </div>
          </div>

          <div className="pt-0.5">
            <span className="mb-1 block text-[10px] text-slate-400">Logo Texture Resolution</span>
            <div className="grid grid-cols-4 gap-1">
              {RESOLUTIONS.map((res) => {
                const active = (selected.textureResolution ?? 1024) === res;
                return (
                  <button
                    key={res}
                    type="button"
                    onClick={() =>
                      onUpdateDecal(selected.id, { textureResolution: res }, true)
                    }
                    className={`rounded-md py-1 text-[10px] font-semibold ${
                      active
                        ? 'bg-[#782BFF] text-white'
                        : 'border border-white/10 bg-[#1A162D] text-slate-400 hover:text-white'
                    }`}
                  >
                    {res >= 1024 ? `${res / 1024}K` : res}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Emblem / Text specific styling */}
          {(selected.kind === 'emblem' || selected.kind === 'text') && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <label className="flex items-center gap-1.5 text-[11px] text-slate-300">
                <span>Color</span>
                <input
                  type="color"
                  value={selected.color}
                  onChange={(e) => onUpdateDecal(selected.id, { color: e.target.value })}
                  className="h-6 w-7 rounded border border-white/15 bg-transparent"
                />
              </label>
              {selected.kind === 'text' && (
                <>
                  <input
                    type="text"
                    value={selected.text ?? ''}
                    onChange={(e) =>
                      onUpdateDecal(selected.id, { text: e.target.value, name: e.target.value || 'Text' })
                    }
                    className="min-w-0 flex-1 rounded-lg border border-white/12 bg-[#1A162D] px-2 py-1 text-[11px] text-white outline-none"
                  />
                  <select
                    value={selected.fontFamily ?? 'Outfit'}
                    onChange={(e) =>
                      onUpdateDecal(selected.id, { fontFamily: e.target.value as DecalFontFamily }, true)
                    }
                    className="w-full rounded-lg border border-white/12 bg-[#1A162D] px-2 py-1 text-[11px] text-white outline-none"
                  >
                    {FONTS.map((f) => (
                      <option key={f} value={f} className="bg-[#171426]">
                        {f}
                      </option>
                    ))}
                  </select>
                </>
              )}
            </div>
          )}

          {/* Client-side Background Removal for uploaded images */}
          {selected.kind === 'image' && (
            <div className="space-y-2 rounded-xl border border-white/10 bg-[#18142A] p-2.5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-[11px] font-semibold text-white">
                  <Eraser className="h-3.5 w-3.5 text-[#C084FC]" />
                  Remove Solid Background
                </span>
                <button
                  type="button"
                  disabled={processingBg}
                  onClick={() => void handleToggleRemoveBg(selected, !selected.removeBg)}
                  className={`rounded-lg px-2.5 py-1 text-[10px] font-semibold transition-colors ${
                    selected.removeBg
                      ? 'bg-[#782BFF] text-white'
                      : 'border border-white/15 bg-[#231D3A] text-slate-300 hover:text-white'
                  }`}
                >
                  {processingBg ? 'Cleaning...' : selected.removeBg ? 'On' : 'Enable'}
                </button>
              </div>
              {selected.removeBg && (
                <div>
                  <div className="flex justify-between text-[10px] text-slate-400">
                    <span>Tolerance</span>
                    <span className="font-mono-num">{selected.removeBgTolerance ?? 42}</span>
                  </div>
                  <input
                    type="range"
                    min={8}
                    max={110}
                    step={2}
                    value={selected.removeBgTolerance ?? 42}
                    onChange={(e) =>
                      void handleToggleRemoveBg(selected, true, parseInt(e.target.value, 10))
                    }
                    className="studio-slider w-full"
                  />
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
