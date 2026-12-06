import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookmarkPlus,
  Camera,
  Check,
  CheckCircle2,
  Download,
  Image as ImageIcon,
  Layers,
  Palette,
  Plus,
  RotateCcw,
  Settings,
  Shirt,
  Sparkles,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { EMBLEMS, getEmblemPreviewUrl } from '../data/emblems';
import {
  CATEGORY_LABELS,
  COLOR_HARMONY_PRESETS,
  GARMENT_PRESETS,
  LIGHTING_PRESETS,
  MATERIAL_PRESETS,
  MATERIAL_PRESET_MAP,
  PART_LABELS,
  PATTERN_PRESETS,
  QUICK_COLOR_SWATCHES,
  getPartConfig,
  type MaterialPresetSpec,
} from '../data/presets';
import { getFabricPreviewDataUrl } from '../three/fabricTextures';
import { renderGarmentThumbnail } from '../utils/thumbnails';
import { CreateClothingPanel } from './panels/CreateClothingPanel';
import { DecalsPanel } from './panels/DecalsPanel';
import type {
  CameraAngleId,
  CustomMaterialPreset,
  DecalFontFamily,
  DecalLayer,
  DecalZone,
  EmblemId,
  FabricMaterialType,
  GarmentCategory,
  GarmentDesignState,
  GarmentEffects,
  GarmentPartId,
  GarmentTailoring,
  GizmoMode,
  GizmoSpace,
  ImportedGlbInspection,
  LeftSidebarSection,
  LightingPresetId,
  PartMaterialConfig,
  PatternType,
  RightPanelTab,
  TextureResolution,
  ViewportSettings,
} from '../types/studio';

interface RightEditorPanelProps {
  activeTab: RightPanelTab;
  onSelectTab: (tab: RightPanelTab) => void;
  leftSection: LeftSidebarSection;
  design: GarmentDesignState;
  selectedPart: GarmentPartId;
  onSelectPart: (part: GarmentPartId) => void;
  selectedDecalId: string | null;
  onSelectDecal: (id: string | null) => void;
  categoryFilter: GarmentCategory | 'all';
  onCategoryFilterChange: (cat: GarmentCategory | 'all') => void;
  onSelectPreset: (preset: GarmentDesignState) => void;
  onUpdatePart: (part: GarmentPartId, patch: Partial<PartMaterialConfig>, applyAll?: boolean) => void;
  onApplyHarmony: (harmony: (typeof COLOR_HARMONY_PRESETS)[number]) => void;
  onUpdateTailoring: (patch: Partial<GarmentTailoring>) => void;
  onUpdateDesignFields: (patch: Partial<GarmentDesignState>) => void;
  onRenameDesign: (name: string) => void;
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
  onUpdateEffects: (patch: Partial<GarmentEffects>) => void;
  viewportSettings: ViewportSettings;
  onUpdateViewportSettings: (patch: Partial<ViewportSettings>) => void;
  onSetCameraAngle: (angle: CameraAngleId) => void;
  onImportGlb: () => void;
  importedInspection: ImportedGlbInspection | null;
  selectedImportedSlot: string | null;
  onSelectImportedSlot: (slotId: string | null) => void;
  onUpdateImportedSlotMaterial: (
    slotId: string,
    patch: Partial<PartMaterialConfig>,
    applyAllSlots?: boolean,
  ) => void;
  onClearImportedSlotOverride: (slotId: string) => void;
  customMaterials: CustomMaterialPreset[];
  onSaveCustomMaterial: (name: string, config: PartMaterialConfig) => void;
  onDeleteCustomMaterial: (id: string) => void;
  onOpenExport: () => void;
  onDownloadSnapshot: () => void;
  onReset: () => void;
  onApplyAndSave: () => void;
}

const TABS: {
  id: RightPanelTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'clothes', label: 'Clothes', icon: Shirt },
  { id: 'decals', label: 'Decals', icon: Star },
  { id: 'colors', label: 'Colors', icon: Palette },
  { id: 'materials', label: 'Materials', icon: Layers },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const QUICK_PARTS: GarmentPartId[] = [
  'body',
  'leftSleeve',
  'rightSleeve',
  'sleeves',
  'hood',
  'trim',
  'pockets',
  'stripe',
  'hardware',
  'inner',
  'stitching',
];

const MATERIAL_CATEGORIES: { id: 'all' | MaterialPresetSpec['category']; label: string }[] = [
  { id: 'all', label: 'All (19)' },
  { id: 'natural', label: 'Cotton/Wool' },
  { id: 'knit', label: 'Fleece/Knit' },
  { id: 'denim', label: 'Denim' },
  { id: 'leather', label: 'Leather' },
  { id: 'technical', label: 'Tech' },
  { id: 'trim', label: 'Trim' },
];

const TEXTURE_RES_LIST: { value: TextureResolution; label: string }[] = [
  { value: 512, label: '512' },
  { value: 1024, label: '1K' },
  { value: 2048, label: '2K' },
  { value: 4096, label: '4K' },
];

function hslToHex(h: number, s: number, l: number): string {
  const sn = s / 100;
  const ln = l / 100;
  const a = sn * Math.min(ln, 1 - ln);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const color = ln - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
    return Math.round(255 * color)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`.toUpperCase();
}

function hexToHue(hex: string): number {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return 260;
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max === min) return 195;
  const d = max - min;
  let h = 0;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
  else if (max === g) h = ((b - r) / d + 2) * 60;
  else h = ((r - g) / d + 4) * 60;
  return Math.round(h);
}

export const RightEditorPanel: React.FC<RightEditorPanelProps> = ({
  activeTab,
  onSelectTab,
  leftSection,
  design,
  selectedPart,
  onSelectPart,
  selectedDecalId,
  onSelectDecal,
  categoryFilter,
  onCategoryFilterChange,
  onSelectPreset,
  onUpdatePart,
  onApplyHarmony,
  onUpdateTailoring,
  onUpdateDesignFields,
  onRenameDesign,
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
  onUpdateEffects,
  viewportSettings,
  onUpdateViewportSettings,
  onSetCameraAngle,
  onImportGlb,
  importedInspection,
  selectedImportedSlot,
  onSelectImportedSlot,
  onUpdateImportedSlotMaterial,
  onClearImportedSlotOverride,
  customMaterials,
  onSaveCustomMaterial,
  onDeleteCustomMaterial,
  onOpenExport,
  onDownloadSnapshot,
  onReset,
  onApplyAndSave,
}) => {
  const quickUploadRef = useRef<HTMLInputElement | null>(null);
  const albedoUploadRef = useRef<HTMLInputElement | null>(null);
  const normalUploadRef = useRef<HTMLInputElement | null>(null);
  const roughUploadRef = useRef<HTMLInputElement | null>(null);

  const [applyAllFabric, setApplyAllFabric] = useState(false);
  const [matCategory, setMatCategory] = useState<'all' | MaterialPresetSpec['category']>('all');
  const [customMatName, setCustomMatName] = useState('Custom Fabric');

  const isImportedMode = Boolean(design.customGlbName);
  const selectedSlotMeta = useMemo(
    () =>
      isImportedMode && selectedImportedSlot
        ? importedInspection?.slots.find((s) => s.meshId === selectedImportedSlot)
        : undefined,
    [isImportedMode, selectedImportedSlot, importedInspection],
  );
  const activeSlotOverride =
    isImportedMode && selectedImportedSlot
      ? design.importedPartOverrides?.[selectedImportedSlot]
      : undefined;

  const activePartCfg: PartMaterialConfig = useMemo(() => {
    if (isImportedMode && selectedImportedSlot) {
      if (activeSlotOverride) return activeSlotOverride;
      return {
        ...design.parts.body,
        color: selectedSlotMeta?.originalColor || '#FFFFFF',
        preserveOriginalTextures: true,
      };
    }
    return getPartConfig(design.parts, selectedPart);
  }, [isImportedMode, selectedImportedSlot, activeSlotOverride, selectedSlotMeta, design.parts, selectedPart]);

  const [hue, setHue] = useState<number>(() => hexToHue(activePartCfg.color));
  const [hexDraft, setHexDraft] = useState<string>(activePartCfg.color);

  useEffect(() => {
    setHexDraft(activePartCfg.color.toUpperCase());
    setHue(hexToHue(activePartCfg.color));
  }, [selectedPart, selectedImportedSlot, activePartCfg.color]);

  const applyActiveMaterialPatch = (
    patch: Partial<PartMaterialConfig>,
    replaceFabric = false,
  ) => {
    if (isImportedMode) {
      if (selectedImportedSlot && !applyAllFabric) {
        const nextPatch: Partial<PartMaterialConfig> = replaceFabric
          ? { ...patch, preserveOriginalTextures: false }
          : {
              ...patch,
              ...(activeSlotOverride ? {} : { preserveOriginalTextures: true }),
            };
        onUpdateImportedSlotMaterial(selectedImportedSlot, nextPatch, false);
        return;
      }
      if (importedInspection?.slots?.length) {
        const nextPatch: Partial<PartMaterialConfig> = replaceFabric
          ? { ...patch, preserveOriginalTextures: false }
          : { ...patch };
        onUpdateImportedSlotMaterial(
          selectedImportedSlot ?? importedInspection.slots[0].meshId,
          nextPatch,
          true,
        );
        return;
      }
      onUpdateDesignFields({ keepOriginalMaterials: false });
      onUpdatePart('body', patch, true);
      return;
    }

    onUpdatePart(selectedPart, patch, applyAllFabric);
  };

  const handleHueSlide = (nextHue: number) => {
    setHue(nextHue);
    const hex = hslToHex(nextHue, 82, 54);
    setHexDraft(hex);
    applyActiveMaterialPatch({ color: hex }, false);
  };

  const handleColorSet = (hex: string) => {
    const normalized = hex.toUpperCase();
    setHexDraft(normalized);
    setHue(hexToHue(normalized));
    applyActiveMaterialPatch({ color: normalized }, false);
  };

  const handleCustomMapUpload = (
    file: File,
    field: 'customAlbedoUrl' | 'customNormalUrl' | 'customRoughnessUrl',
  ) => {
    if (!/\.(png|jpe?g|webp)$/i.test(file.name)) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result ?? '');
      if (!dataUrl) return;
      applyActiveMaterialPatch({ [field]: dataUrl }, true);
    };
    reader.readAsDataURL(file);
  };

  const filteredPresets = useMemo(() => {
    if (categoryFilter === 'all') return GARMENT_PRESETS;
    return GARMENT_PRESETS.filter((p) => p.category === categoryFilter);
  }, [categoryFilter]);

  const filteredMaterials = useMemo(() => {
    if (matCategory === 'all') return MATERIAL_PRESETS;
    return MATERIAL_PRESETS.filter((m) => m.category === matCategory);
  }, [matCategory]);

  const quickEmblems = useMemo(() => EMBLEMS.filter((e) => e.featuredInQuickBar), []);

  const showCreateMode = leftSection === 'create' && activeTab === 'clothes';

  const renderImportedInspector = () => {
    if (!design.customGlbName) return null;
    const rotDeg = Math.round(((design.customGlbRotation?.[1] ?? 0) * 180) / Math.PI);
    const scaleVal = design.customGlbScale ?? 1;
    const keepOrig = design.keepOriginalMaterials !== false;

    const scaleXYZ = design.customGlbScaleXYZ ?? [scaleVal, scaleVal, scaleVal];
    const posXYZ = design.customGlbPosition ?? [0, 0, 0];

    return (
      <div className="space-y-2.5 rounded-2xl border border-[#9B5CFF]/40 bg-[#141026] p-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-xs font-bold text-white">{design.customGlbName}</p>
            {importedInspection && (
              <p className="mt-0.5 text-[10.5px] text-slate-400">
                {importedInspection.meshCount} mesh{importedInspection.meshCount === 1 ? '' : 'es'} ·{' '}
                {importedInspection.triangleCount.toLocaleString()} tris
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onImportGlb}
            className="rounded-lg border border-white/15 bg-[#1C1633] px-2 py-1 text-[10.5px] font-semibold text-slate-200 hover:border-[#A855F7] whitespace-nowrap shrink-0"
          >
            Replace GLB
          </button>
        </div>

        {/* UV & Texture Validation */}
        {importedInspection && (
          <div className="space-y-1 text-[10.5px]">
            {importedInspection.hasAnyUVs && importedInspection.missingUVMeshes.length === 0 ? (
              <div className="flex items-center gap-1.5 text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span>UV coordinates verified on all meshes</span>
              </div>
            ) : (
              <div className="flex items-start gap-1.5 text-amber-300">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  Missing UVs on:{' '}
                  {importedInspection.missingUVMeshes.slice(0, 3).join(', ') || 'mesh'}. Procedural
                  triplanar/projection decals still work.
                </span>
              </div>
            )}
            {importedInspection.missingTextureMaterials.length > 0 && (
              <div className="flex items-start gap-1.5 text-amber-200/85">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  No image textures on {importedInspection.missingTextureMaterials.slice(0, 2).join(', ')}
                  .
                </span>
              </div>
            )}
            {importedInspection.isAutoSegmentedSingleMesh && (
              <div className="rounded-lg border border-sky-400/30 bg-sky-500/10 px-2 py-1 text-[10px] text-sky-200">
                Single-mesh GLB auto-segmented into 4 independent zones (Core, Left Side, Right Side, Trim).
              </div>
            )}
          </div>
        )}

        {/* Original Material Preservation & Mesh Slot Selection */}
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => onUpdateDesignFields({ keepOriginalMaterials: !keepOrig })}
            className={`rounded-lg border px-2 py-1.5 text-[10.5px] font-semibold transition-colors whitespace-nowrap ${
              keepOrig
                ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200'
                : 'border-white/12 bg-[#1A152E] text-slate-300'
            }`}
          >
            {keepOrig ? 'Keep Original Mats: On' : 'Override With Studio'}
          </button>

          {importedInspection && importedInspection.slots.length > 0 && (
            <select
              value={selectedImportedSlot ?? ''}
              onChange={(e) => onSelectImportedSlot(e.target.value || null)}
              className="rounded-lg border border-white/12 bg-[#1B1630] px-2 py-1.5 text-[10.5px] font-semibold text-white outline-none focus:border-[#A855F7]"
            >
              <option value="">All Mesh Slots</option>
              {importedInspection.slots.map((s) => (
                <option key={s.meshId} value={s.meshId} className="bg-[#171426]">
                  {s.meshName}
                </option>
              ))}
            </select>
          )}
        </div>

        {selectedImportedSlot && (
          <div className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#1B1630] px-2.5 py-1.5 text-[10.5px]">
            <span className="truncate text-slate-300">
              {activeSlotOverride
                ? activeSlotOverride.preserveOriginalTextures
                  ? 'Slot tinted (original maps intact)'
                  : 'Slot using custom studio fabric'
                : 'Slot using original GLB material'}
            </span>
            {activeSlotOverride ? (
              <button
                type="button"
                onClick={() => onClearImportedSlotOverride(selectedImportedSlot)}
                className="font-semibold text-amber-300 hover:text-amber-200 whitespace-nowrap shrink-0"
              >
                Restore Original
              </button>
            ) : (
              <button
                type="button"
                onClick={() =>
                  onUpdateImportedSlotMaterial(selectedImportedSlot, {
                    preserveOriginalTextures: false,
                  })
                }
                className="font-semibold text-[#C084FC] hover:text-white whitespace-nowrap shrink-0"
              >
                Customize Fabric
              </button>
            )}
          </div>
        )}

        {/* Model Scale, Rotation & Position */}
        <div className="grid grid-cols-2 gap-2 pt-0.5">
          <div>
            <div className="flex justify-between text-[10px] text-slate-300">
              <span>Uniform Scale</span>
              <span className="font-mono-num text-[#C4B5FD]">{scaleXYZ[0].toFixed(2)}×</span>
            </div>
            <input
              type="range"
              min={0.4}
              max={2.2}
              step={0.02}
              value={scaleXYZ[0]}
              onChange={(e) => {
                const s = parseFloat(e.target.value);
                onUpdateDesignFields({ customGlbScale: s, customGlbScaleXYZ: [s, s, s] });
              }}
              className="studio-slider w-full"
            />
          </div>
          <div>
            <div className="flex justify-between text-[10px] text-slate-300">
              <span>Model Rotate Y</span>
              <span className="font-mono-num text-[#C4B5FD]">{rotDeg}°</span>
            </div>
            <input
              type="range"
              min={-180}
              max={180}
              step={1}
              value={rotDeg}
              onChange={(e) =>
                onUpdateDesignFields({
                  customGlbRotation: [
                    design.customGlbRotation?.[0] ?? 0,
                    (parseFloat(e.target.value) * Math.PI) / 180,
                    design.customGlbRotation?.[2] ?? 0,
                  ],
                })
              }
              className="studio-slider w-full"
            />
          </div>
        </div>
        {(posXYZ[0] !== 0 || posXYZ[1] !== 0 || posXYZ[2] !== 0) && (
          <div className="flex items-center justify-between text-[10px] text-slate-400">
            <span className="font-mono-num">
              Offset: ({posXYZ[0].toFixed(2)}, {posXYZ[1].toFixed(2)}, {posXYZ[2].toFixed(2)})
            </span>
            <button
              type="button"
              onClick={() =>
                onUpdateDesignFields({
                  customGlbPosition: [0, 0, 0],
                  customGlbRotation: [0, 0, 0],
                  customGlbScale: 1,
                  customGlbScaleXYZ: [1, 1, 1],
                })
              }
              className="font-semibold text-[#C4B5FD] hover:text-white"
            >
              Reset Transform
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <aside className="studio-panel-surface z-20 flex h-full w-full shrink-0 flex-col overflow-hidden rounded-none border-t border-[#782BFF]/30 lg:m-3.5 lg:h-[calc(100%-28px)] lg:w-[416px] lg:rounded-3xl">
      {/* Hidden file inputs */}
      <input
        ref={quickUploadRef}
        type="file"
        accept="image/png,image/jpeg,image/jpg,image/webp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) {
            onAddImage(f, 'front');
            onSelectTab('decals');
          }
          e.target.value = '';
        }}
      />
      <input
        ref={albedoUploadRef}
        type="file"
        accept="image/png,image/jpeg,image/jpg,image/webp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleCustomMapUpload(f, 'customAlbedoUrl');
          e.target.value = '';
        }}
      />
      <input
        ref={normalUploadRef}
        type="file"
        accept="image/png,image/jpeg,image/jpg,image/webp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleCustomMapUpload(f, 'customNormalUrl');
          e.target.value = '';
        }}
      />
      <input
        ref={roughUploadRef}
        type="file"
        accept="image/png,image/jpeg,image/jpg,image/webp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleCustomMapUpload(f, 'customRoughnessUrl');
          e.target.value = '';
        }}
      />

      {/* Top Panel Tabs */}
      <div className="shrink-0 border-b border-white/[0.07] px-3 pt-3 pb-2.5">
        <div className="flex items-center gap-1 overflow-x-auto">
          {TABS.map(({ id, label, icon: Icon }) => {
            const isActive = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectTab(id)}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-[11.5px] font-semibold transition-all whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'studio-btn-primary text-white'
                    : 'text-slate-300 hover:bg-white/[0.06] hover:text-white'
                }`}
              >
                <Icon className={`h-3.5 w-3.5 shrink-0 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable Main Content */}
      <div className="studio-scroll flex-1 overflow-y-auto px-4 py-3.5">
        {showCreateMode ? (
          <CreateClothingPanel
            design={design}
            onReplaceDesign={onSelectPreset}
            onUpdateTailoring={onUpdateTailoring}
            onRename={onRenameDesign}
          />
        ) : activeTab === 'clothes' ? (
          <div className="space-y-4">
            {renderImportedInspector()}

            {/* Compact category filter strip */}
            <div className="flex items-center gap-1 overflow-x-auto pb-0.5 studio-scroll">
              <button
                type="button"
                onClick={() => onCategoryFilterChange('all')}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  categoryFilter === 'all'
                    ? 'bg-[#782BFF]/30 text-white border border-[#9B5CFF]/60'
                    : 'text-slate-400 hover:bg-white/[0.05] hover:text-white border border-transparent'
                }`}
              >
                All
              </button>
              {(Object.keys(CATEGORY_LABELS) as GarmentCategory[]).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => onCategoryFilterChange(cat)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    categoryFilter === cat
                      ? 'bg-[#782BFF]/30 text-white border border-[#9B5CFF]/60'
                      : 'text-slate-400 hover:bg-white/[0.05] hover:text-white border border-transparent'
                  }`}
                >
                  {CATEGORY_LABELS[cat]}
                </button>
              ))}
            </div>

            {/* 4-column garment preset grid */}
            <div className="grid max-h-[224px] grid-cols-4 gap-2 overflow-y-auto pr-0.5 studio-scroll">
              {filteredPresets.map((preset) => {
                const isSelected = design.id === preset.id && !design.customGlbName;
                const thumb = renderGarmentThumbnail(preset);
                return (
                  <button
                    key={preset.id}
                    type="button"
                    title={preset.name}
                    onClick={() => onSelectPreset(preset)}
                    className={`group relative aspect-square overflow-hidden rounded-2xl bg-[#1A162D] transition-all duration-150 ${
                      isSelected
                        ? 'studio-tile-active'
                        : 'border border-white/[0.08] hover:border-[#9B5CFF]/60'
                    }`}
                  >
                    <img
                      src={thumb}
                      alt={preset.name}
                      className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                    />
                    {isSelected && (
                      <span className="absolute right-1.5 top-1.5 flex h-4.5 w-4.5 items-center justify-center rounded-full bg-[#8E3DFF] text-white shadow">
                        <Check className="h-2.5 w-2.5 stroke-[3]" />
                      </span>
                    )}
                    <span className="sr-only">{preset.name}</span>
                  </button>
                );
              })}
            </div>

            {/* Quick GLB Import bar */}
            <div className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#141024] px-3 py-2">
              <div className="min-w-0">
                <p className="text-[11.5px] font-semibold text-white">Import Your Own 3D Clothing</p>
                <p className="truncate text-[10px] text-slate-400">
                  Supports .GLB &amp; .GLTF with UVs, textures &amp; decals
                </p>
              </div>
              <button
                type="button"
                onClick={onImportGlb}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#9B5CFF]/50 bg-[#782BFF]/25 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#782BFF]/40 whitespace-nowrap shrink-0"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Import GLB</span>
              </button>
            </div>

            {/* Add Image / Emblem quick strip */}
            <div className="space-y-2.5 pt-0.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[12.5px] font-semibold text-white">
                  <ImageIcon className="h-4 w-4 text-slate-300" />
                  <span>Add Image / Emblem</span>
                </div>
                <button
                  type="button"
                  onClick={() => quickUploadRef.current?.click()}
                  className="studio-btn-primary inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-semibold text-white transition-transform active:scale-95"
                >
                  <Upload className="h-3 w-3" />
                  <span>Upload</span>
                </button>
              </div>

              <div className="grid grid-cols-6 gap-1.5">
                {quickEmblems.map((em) => {
                  const hasEmblem = design.decals.some((d) => d.visible && d.emblemId === em.id);
                  return (
                    <button
                      key={em.id}
                      type="button"
                      title={`Place ${em.name}`}
                      onClick={() => onAddEmblem(em.id, 'front')}
                      className={`group flex aspect-square items-center justify-center rounded-xl p-2 transition-all ${
                        hasEmblem
                          ? 'studio-tile-active bg-[#241B44]'
                          : 'border border-white/10 bg-[#1B172E] hover:border-[#A855F7]/70 hover:bg-[#231C3E]'
                      }`}
                    >
                      <img
                        src={getEmblemPreviewUrl(em.id, '#FFFFFF')}
                        alt={em.name}
                        className="h-full w-full object-contain transition-transform group-hover:scale-110"
                      />
                    </button>
                  );
                })}
                <button
                  type="button"
                  title="Open full Decals, 3D Gizmo & Text editor"
                  onClick={() => onSelectTab('decals')}
                  className="flex aspect-square items-center justify-center rounded-xl border border-white/10 bg-[#1B172E] text-slate-300 transition-colors hover:border-[#A855F7] hover:bg-[#231C3E] hover:text-white"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Color Picker quick strip */}
            <div className="space-y-2.5 pt-0.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[12.5px] font-semibold text-white">
                  <Palette className="h-4 w-4 text-slate-300" />
                  <span>Color Picker</span>
                </div>
                {!isImportedMode && (
                  <select
                    value={selectedPart}
                    onChange={(e) => {
                      const p = e.target.value as GarmentPartId;
                      onSelectPart(p);
                      const cfg = getPartConfig(design.parts, p);
                      setHexDraft(cfg.color);
                      setHue(hexToHue(cfg.color));
                    }}
                    aria-label="Target clothing part"
                    className="rounded-lg border border-white/12 bg-[#1A162D] px-2 py-0.5 text-[11px] font-medium text-[#DEC9FF] outline-none focus:border-[#A855F7]"
                  >
                    {QUICK_PARTS.map((p) => (
                      <option key={p} value={p} className="bg-[#171426]">
                        Part: {PART_LABELS[p]}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <input
                type="range"
                min={0}
                max={359}
                value={hue}
                onChange={(e) => handleHueSlide(parseInt(e.target.value, 10))}
                aria-label="Color hue slider"
                className="hue-slider w-full"
              />

              <div className="grid grid-cols-10 gap-1.5 pt-0.5">
                {QUICK_COLOR_SWATCHES.map((hex) => {
                  const active = activePartCfg.color.toUpperCase() === hex.toUpperCase();
                  return (
                    <button
                      key={hex}
                      type="button"
                      title={`Set ${
                        isImportedMode && selectedSlotMeta
                          ? selectedSlotMeta.meshName
                          : PART_LABELS[selectedPart]
                      } to ${hex}`}
                      onClick={() => handleColorSet(hex)}
                      className={`aspect-square w-full rounded-md transition-transform hover:scale-110 ${
                        active
                          ? 'ring-2 ring-white ring-offset-2 ring-offset-[#171426]'
                          : 'border border-white/15'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  );
                })}
              </div>
            </div>
          </div>
        ) : activeTab === 'decals' ? (
          <DecalsPanel
            decals={design.decals}
            selectedDecalId={selectedDecalId}
            onSelectDecal={onSelectDecal}
            onAddEmblem={onAddEmblem}
            onAddImage={onAddImage}
            onAddText={onAddText}
            onUpdateDecal={onUpdateDecal}
            onDuplicateDecal={onDuplicateDecal}
            onDeleteDecal={onDeleteDecal}
            onReorderDecal={onReorderDecal}
            onResetDecalTransform={onResetDecalTransform}
            gizmoMode={gizmoMode}
            onChangeGizmoMode={onChangeGizmoMode}
            gizmoSpace={gizmoSpace}
            onChangeGizmoSpace={onChangeGizmoSpace}
            canUndo={canUndo}
            canRedo={canRedo}
            onUndo={onUndo}
            onRedo={onRedo}
            importedMissingUVs={Boolean(
              importedInspection &&
                (!importedInspection.hasAnyUVs || importedInspection.missingUVMeshes.length > 0),
            )}
          />
        ) : activeTab === 'colors' ? (
          <div className="space-y-4">
            {renderImportedInspector()}

            {!isImportedMode && (
              <div>
                <span className="mb-1.5 block text-[11px] font-semibold text-slate-400">
                  Select Clothing Part (or click on 3D model)
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {QUICK_PARTS.map((p) => {
                    const active = selectedPart === p;
                    const partColor = getPartConfig(design.parts, p).color;
                    return (
                      <button
                        key={p}
                        type="button"
                        onClick={() => {
                          onSelectPart(p);
                          setHexDraft(partColor);
                          setHue(hexToHue(partColor));
                        }}
                        className={`flex items-center gap-1.5 rounded-xl border px-2 py-1.5 text-[11px] font-semibold transition-colors ${
                          active
                            ? 'border-[#A855F7] bg-[#782BFF]/25 text-white'
                            : 'border-white/10 bg-[#181429] text-slate-300 hover:border-white/25'
                        }`}
                      >
                        <span
                          className="h-3 w-3 shrink-0 rounded-full border border-white/25"
                          style={{ backgroundColor: partColor }}
                        />
                        <span className="truncate">
                          {p === 'leftSleeve'
                            ? 'L. Sleeve'
                            : p === 'rightSleeve'
                              ? 'R. Sleeve'
                              : p === 'sleeves'
                                ? 'Sleeves'
                                : PART_LABELS[p].split(' ')[0]}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Explicit Scope Toggle for Colors */}
            <div className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#141024] px-3 py-1.5">
              <span className="text-[11px] font-medium text-slate-300">
                Editing:{' '}
                <strong className="text-white">
                  {applyAllFabric
                    ? 'Entire Garment'
                    : isImportedMode
                      ? selectedSlotMeta?.meshName ?? 'Entire Imported Garment'
                      : PART_LABELS[selectedPart]}
                </strong>
              </span>
              <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-[#DEC9FF]">
                <input
                  type="checkbox"
                  checked={applyAllFabric}
                  onChange={(e) => setApplyAllFabric(e.target.checked)}
                  className="h-3.5 w-3.5 accent-[#782BFF]"
                />
                <span>Edit Entire Garment</span>
              </label>
            </div>

            {/* Active Color + HEX Input + Native Picker */}
            <div className="space-y-3 rounded-2xl border border-white/10 bg-[#120F21] p-3.5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <input
                    type="color"
                    value={activePartCfg.color}
                    onChange={(e) => handleColorSet(e.target.value)}
                    aria-label="Pick exact color"
                    className="h-10 w-12 rounded-xl border border-white/15 bg-transparent p-0.5"
                  />
                  <div>
                    <p className="text-xs font-bold text-white">
                      {isImportedMode
                        ? applyAllFabric || !selectedImportedSlot
                          ? 'Entire Imported Garment'
                          : `Slot: ${selectedSlotMeta?.meshName ?? selectedImportedSlot.replace(/_/g, ' ')}`
                        : applyAllFabric
                          ? 'Entire Garment'
                          : PART_LABELS[selectedPart]}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {isImportedMode &&
                      (!activeSlotOverride || activeSlotOverride.preserveOriginalTextures)
                        ? 'Tints original GLB texture (#FFFFFF = neutral)'
                        : 'Click swatch for full spectrum'}
                    </p>
                  </div>
                </div>
                <input
                  type="text"
                  value={hexDraft}
                  onChange={(e) => {
                    const v = e.target.value.toUpperCase();
                    setHexDraft(v);
                    if (/^#[0-9A-F]{6}$/.test(v)) {
                      setHue(hexToHue(v));
                      applyActiveMaterialPatch({ color: v }, false);
                    }
                  }}
                  aria-label="HEX color code"
                  className="font-mono-num w-24 rounded-lg border border-white/15 bg-[#1B172E] px-2.5 py-1.5 text-center text-xs font-semibold text-white outline-none focus:border-[#A855F7]"
                />
              </div>

              <input
                type="range"
                min={0}
                max={359}
                value={hue}
                onChange={(e) => handleHueSlide(parseInt(e.target.value, 10))}
                className="hue-slider w-full"
              />

              <div className="grid grid-cols-10 gap-1.5">
                {[
                  ...QUICK_COLOR_SWATCHES,
                  '#F3EFE6',
                  '#0F172A',
                  '#3F3F46',
                  '#78716C',
                  '#991B1B',
                  '#1D4ED8',
                  '#581C87',
                  '#EA580C',
                  '#06B6D4',
                  '#EC4899',
                ].map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => handleColorSet(hex)}
                    className={`aspect-square rounded-md transition-transform hover:scale-110 ${
                      activePartCfg.color.toUpperCase() === hex.toUpperCase()
                        ? 'ring-2 ring-white ring-offset-1 ring-offset-[#120F21]'
                        : 'border border-white/15'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>

            {!isImportedMode && (
              <div>
                <span className="mb-1.5 block text-[11px] font-semibold text-slate-400">
                  Full Outfit Colorways
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {COLOR_HARMONY_PRESETS.map((h) => (
                    <button
                      key={h.name}
                      type="button"
                      onClick={() => onApplyHarmony(h)}
                      className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#181429] px-3 py-2 text-left transition-colors hover:border-[#A855F7]/70"
                    >
                      <span className="truncate text-[11px] font-semibold text-slate-200">
                        {h.name}
                      </span>
                      <div className="flex shrink-0 -space-x-1">
                        {[h.body, h.sleeves, h.stripe].map((c, idx) => (
                          <span
                            key={idx}
                            className="h-3.5 w-3.5 rounded-full border border-[#181429]"
                            style={{ backgroundColor: c }}
                          />
                        ))}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : activeTab === 'materials' ? (
          <div className="space-y-4">
            {renderImportedInspector()}

            {/* Target Part & Resolution Selector */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              {!isImportedMode ? (
                <select
                  value={selectedPart}
                  onChange={(e) => onSelectPart(e.target.value as GarmentPartId)}
                  className="rounded-xl border border-white/12 bg-[#1A162D] px-2.5 py-1.5 text-xs font-semibold text-white outline-none focus:border-[#A855F7]"
                >
                  {QUICK_PARTS.map((p) => (
                    <option key={p} value={p} className="bg-[#171426]">
                      {PART_LABELS[p]}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="text-xs font-semibold text-[#C4B5FD]">
                  {applyAllFabric || !selectedImportedSlot
                    ? 'Target: Entire Imported Garment'
                    : `Target: ${selectedSlotMeta?.meshName ?? selectedImportedSlot.replace(/_/g, ' ')}`}
                </span>
              )}

              <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-300">
                <input
                  type="checkbox"
                  checked={applyAllFabric}
                  onChange={(e) => setApplyAllFabric(e.target.checked)}
                  className="h-3.5 w-3.5 accent-[#782BFF]"
                />
                <span>Edit Entire Garment</span>
              </label>
            </div>

            {/* Viewport Material Texture Resolution (512 -> 4K) */}
            <div className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#120F21] px-3 py-2">
              <span className="text-[11px] font-semibold text-slate-300">Material Resolution</span>
              <div className="flex items-center gap-1">
                {TEXTURE_RES_LIST.map((r) => {
                  const active = viewportSettings.textureResolution === r.value;
                  return (
                    <button
                      key={r.value}
                      type="button"
                      onClick={() => onUpdateViewportSettings({ textureResolution: r.value })}
                      className={`rounded-md px-2 py-0.5 text-[10.5px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-[#782BFF] text-white'
                          : 'bg-[#1D1833] text-slate-400 hover:text-white'
                      }`}
                    >
                      {r.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Fabric Material Library Category Filter + Visual Swatches */}
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-[11px] font-semibold text-slate-400">
                  Fabric Material Library
                </span>
                <span className="text-[10px] text-slate-500">{filteredMaterials.length} fabrics</span>
              </div>

              <div className="mb-2 flex items-center gap-1 overflow-x-auto pb-1 studio-scroll">
                {MATERIAL_CATEGORIES.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setMatCategory(c.id)}
                    className={`rounded-lg px-2 py-1 text-[10.5px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      matCategory === c.id
                        ? 'bg-[#782BFF]/30 text-white border border-[#9B5CFF]/60'
                        : 'bg-[#181429] text-slate-400 hover:text-white border border-white/5'
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>

              <div className="grid max-h-[246px] grid-cols-3 gap-1.5 overflow-y-auto pr-0.5 studio-scroll">
                {filteredMaterials.map((mat) => {
                  const isActive = activePartCfg.materialType === mat.id;
                  const swatchImg = getFabricPreviewDataUrl(mat.id, mat.swatchHex);
                  return (
                    <button
                      key={mat.id}
                      type="button"
                      onClick={() => {
                        const spec = MATERIAL_PRESET_MAP[mat.id as FabricMaterialType];
                        applyActiveMaterialPatch(
                          {
                            materialType: spec.id,
                            roughness: spec.roughness,
                            metalness: spec.metalness,
                            normalScale: spec.normalScale,
                            bumpScale: spec.bumpScale,
                            aoIntensity: spec.aoIntensity,
                            textureScale: spec.textureScale,
                            customAlbedoUrl: undefined,
                            customNormalUrl: undefined,
                            customRoughnessUrl: undefined,
                          },
                          true,
                        );
                      }}
                      className={`flex flex-col items-start rounded-xl border p-1.5 text-left transition-all ${
                        isActive
                          ? 'border-[#A855F7] bg-[#782BFF]/22 text-white shadow'
                          : 'border-white/10 bg-[#181429] text-slate-300 hover:border-white/25'
                      }`}
                    >
                      <div className="relative h-10 w-full overflow-hidden rounded-lg border border-white/15">
                        <img
                          src={swatchImg}
                          alt={mat.label}
                          className="h-full w-full object-cover"
                        />
                        {isActive && (
                          <span className="absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#782BFF] text-white">
                            <Check className="h-2.5 w-2.5 stroke-[3]" />
                          </span>
                        )}
                      </div>
                      <span className="mt-1.5 w-full truncate text-[10.5px] font-bold leading-tight">
                        {mat.label}
                      </span>
                      <span className="mt-0.5 line-clamp-1 text-[9px] text-slate-400">
                        {mat.description}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Save & Apply Custom Material Presets */}
            <div className="space-y-2 rounded-2xl border border-white/10 bg-[#120F21] p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-white">Saved Custom Materials</span>
                <span className="text-[10px] text-slate-400">{customMaterials.length} saved</span>
              </div>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={customMatName}
                  onChange={(e) => setCustomMatName(e.target.value)}
                  placeholder="Material preset name"
                  className="min-w-0 flex-1 rounded-lg border border-white/12 bg-[#1A162D] px-2.5 py-1 text-[11px] text-white outline-none focus:border-[#A855F7]"
                />
                <button
                  type="button"
                  onClick={() =>
                    onSaveCustomMaterial(customMatName.trim() || 'Custom Material', activePartCfg)
                  }
                  className="inline-flex items-center gap-1 rounded-lg bg-[#782BFF] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#8E3DFF] whitespace-nowrap shrink-0"
                >
                  <BookmarkPlus className="h-3.5 w-3.5" />
                  <span>Save</span>
                </button>
              </div>
              {customMaterials.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {customMaterials.map((cm) => (
                    <div
                      key={cm.id}
                      className="flex items-center gap-1 rounded-lg border border-white/12 bg-[#19152B] pl-2 pr-1 py-1 text-[10.5px] text-slate-200"
                    >
                      <button
                        type="button"
                        onClick={() => applyActiveMaterialPatch({ ...cm.config }, true)}
                        className="flex items-center gap-1.5 hover:text-white"
                      >
                        <span
                          className="h-2.5 w-2.5 rounded-full border border-white/25"
                          style={{ backgroundColor: cm.config.color }}
                        />
                        <span className="max-w-[100px] truncate font-medium">{cm.name}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteCustomMaterial(cm.id)}
                        title="Delete custom material"
                        className="rounded p-0.5 text-slate-400 hover:text-rose-400"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Custom Texture Map Uploads (Albedo / Normal / Roughness) */}
            <div className="space-y-2 rounded-2xl border border-white/10 bg-[#120F21] p-3">
              <span className="block text-[11px] font-semibold text-white">
                Custom PBR Texture Maps
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  {
                    label: 'Albedo',
                    url: activePartCfg.customAlbedoUrl,
                    ref: albedoUploadRef,
                    field: 'customAlbedoUrl' as const,
                  },
                  {
                    label: 'Normal',
                    url: activePartCfg.customNormalUrl,
                    ref: normalUploadRef,
                    field: 'customNormalUrl' as const,
                  },
                  {
                    label: 'Roughness',
                    url: activePartCfg.customRoughnessUrl,
                    ref: roughUploadRef,
                    field: 'customRoughnessUrl' as const,
                  },
                ].map((m) => (
                  <div
                    key={m.field}
                    className={`flex items-center justify-between gap-1 rounded-lg border px-2 py-1.5 text-[10.5px] ${
                      m.url
                        ? 'border-[#A855F7]/70 bg-[#782BFF]/20 text-white'
                        : 'border-white/12 bg-[#1A162D] text-slate-300'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => m.ref.current?.click()}
                      className="flex min-w-0 flex-1 items-center gap-1 text-left font-medium"
                    >
                      <Upload className="h-3 w-3 shrink-0 text-[#C084FC]" />
                      <span className="truncate">{m.label}</span>
                    </button>
                    {m.url && (
                      <button
                        type="button"
                        onClick={() => applyActiveMaterialPatch({ [m.field]: undefined }, true)}
                        title={`Clear ${m.label} map`}
                        className="text-slate-300 hover:text-rose-400"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Procedural Surface Texture Patterns */}
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-[11px] font-semibold text-slate-400">
                  Surface Texture Pattern
                </span>
                <label className="flex items-center gap-1.5 text-[10.5px] text-slate-300">
                  <span>Accent</span>
                  <input
                    type="color"
                    value={activePartCfg.patternColor}
                    onChange={(e) =>
                      applyActiveMaterialPatch({ patternColor: e.target.value }, true)
                    }
                    className="h-5 w-6 rounded border border-white/15 bg-transparent"
                  />
                </label>
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {PATTERN_PRESETS.map((pat) => {
                  const isActive = activePartCfg.pattern === pat.id;
                  return (
                    <button
                      key={pat.id}
                      type="button"
                      title={pat.label}
                      onClick={() =>
                        applyActiveMaterialPatch(
                          {
                            pattern: pat.id as PatternType,
                            patternColor:
                              activePartCfg.pattern === 'solid'
                                ? pat.defaultColor
                                : activePartCfg.patternColor,
                          },
                          true,
                        )
                      }
                      className={`group flex flex-col items-center gap-1 rounded-xl border p-1 transition-all ${
                        isActive
                          ? 'border-[#A855F7] bg-[#782BFF]/20'
                          : 'border-white/10 bg-[#181429] hover:border-white/25'
                      }`}
                    >
                      <span
                        className="h-7 w-full rounded-lg border border-white/10"
                        style={{ background: pat.previewGradient }}
                      />
                      <span className="w-full truncate text-center text-[9.5px] font-medium text-slate-300">
                        {pat.label.split(' ')[0]}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Live PBR Sliders */}
            <div className="space-y-2.5 rounded-2xl border border-white/10 bg-[#120F21] p-3.5">
              <span className="block text-xs font-semibold text-white">PBR Surface Properties</span>
              {[
                {
                  label: 'Roughness',
                  val: activePartCfg.roughness,
                  min: 0.04,
                  max: 1,
                  step: 0.01,
                  fmt: (v: number) => v.toFixed(2),
                  key: 'roughness' as const,
                },
                {
                  label: 'Metalness',
                  val: activePartCfg.metalness,
                  min: 0,
                  max: 1,
                  step: 0.01,
                  fmt: (v: number) => v.toFixed(2),
                  key: 'metalness' as const,
                },
                {
                  label: 'Normal Map Depth',
                  val: activePartCfg.normalScale,
                  min: 0,
                  max: 2.5,
                  step: 0.05,
                  fmt: (v: number) => `${v.toFixed(2)}×`,
                  key: 'normalScale' as const,
                },
                {
                  label: 'Bump Depth',
                  val: activePartCfg.bumpScale ?? 0.45,
                  min: 0,
                  max: 1.5,
                  step: 0.05,
                  fmt: (v: number) => `${v.toFixed(2)}×`,
                  key: 'bumpScale' as const,
                },
                {
                  label: 'Ambient Occlusion',
                  val: activePartCfg.aoIntensity ?? 0.6,
                  min: 0,
                  max: 1.5,
                  step: 0.05,
                  fmt: (v: number) => `${Math.round(v * 100)}%`,
                  key: 'aoIntensity' as const,
                },
                {
                  label: 'Texture Scale',
                  val: activePartCfg.textureScale,
                  min: 1,
                  max: 12,
                  step: 0.25,
                  fmt: (v: number) => `${v.toFixed(1)}×`,
                  key: 'textureScale' as const,
                },
                {
                  label: 'UV Tiling X',
                  val: activePartCfg.uvTilingX ?? 1,
                  min: 0.25,
                  max: 6,
                  step: 0.05,
                  fmt: (v: number) => `${v.toFixed(2)}×`,
                  key: 'uvTilingX' as const,
                },
                {
                  label: 'UV Tiling Y',
                  val: activePartCfg.uvTilingY ?? 1,
                  min: 0.25,
                  max: 6,
                  step: 0.05,
                  fmt: (v: number) => `${v.toFixed(2)}×`,
                  key: 'uvTilingY' as const,
                },
                {
                  label: 'Opacity',
                  val: activePartCfg.opacity,
                  min: 0.2,
                  max: 1,
                  step: 0.01,
                  fmt: (v: number) => `${Math.round(v * 100)}%`,
                  key: 'opacity' as const,
                },
              ].map((s) => (
                <div key={s.key}>
                  <div className="flex justify-between text-[11px]">
                    <span className="text-slate-300">{s.label}</span>
                    <span className="font-mono-num text-[#C4B5FD]">{s.fmt(s.val)}</span>
                  </div>
                  <input
                    type="range"
                    min={s.min}
                    max={s.max}
                    step={s.step}
                    value={s.val}
                    onChange={(e) =>
                      applyActiveMaterialPatch({ [s.key]: parseFloat(e.target.value) }, false)
                    }
                    className="studio-slider w-full"
                  />
                </div>
              ))}
            </div>
          </div>
        ) : (
          /* SETTINGS & EFFECTS TAB */
          <div className="space-y-4">
            {/* Special Visual Effects */}
            <div className="space-y-2.5 rounded-2xl border border-[#782BFF]/30 bg-[#120F21] p-3.5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-bold text-white">
                  <Sparkles className="h-3.5 w-3.5 text-[#C084FC]" />
                  Studio Effects
                </span>
                <input
                  type="color"
                  value={design.effects.rimGlowColor}
                  title="Pedestal & rim glow color"
                  onChange={(e) =>
                    onUpdateEffects({
                      rimGlowColor: e.target.value,
                      emissiveTrimColor: e.target.value,
                    })
                  }
                  className="h-6 w-7 rounded border border-white/15 bg-transparent"
                />
              </div>

              <div>
                <div className="flex justify-between text-[11px]">
                  <span className="text-slate-300">Pedestal Aura Glow</span>
                  <span className="font-mono-num text-[#C4B5FD]">
                    {Math.round(design.effects.rimGlowIntensity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={2}
                  step={0.05}
                  value={design.effects.rimGlowIntensity}
                  onChange={(e) =>
                    onUpdateEffects({ rimGlowIntensity: parseFloat(e.target.value) })
                  }
                  className="studio-slider w-full"
                />
              </div>

              <div>
                <div className="flex justify-between text-[11px]">
                  <span className="text-slate-300">Holographic Iridescence</span>
                  <span className="font-mono-num text-[#C4B5FD]">
                    {Math.round(design.effects.iridescence * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={design.effects.iridescence}
                  onChange={(e) => onUpdateEffects({ iridescence: parseFloat(e.target.value) })}
                  className="studio-slider w-full"
                />
              </div>

              <div>
                <div className="flex justify-between text-[11px]">
                  <span className="text-slate-300">Neon Trim Emission</span>
                  <span className="font-mono-num text-[#C4B5FD]">
                    {Math.round(design.effects.emissiveTrim * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={2}
                  step={0.05}
                  value={design.effects.emissiveTrim}
                  onChange={(e) => onUpdateEffects({ emissiveTrim: parseFloat(e.target.value) })}
                  className="studio-slider w-full"
                />
              </div>

              <div className="grid grid-cols-2 gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => onUpdateEffects({ levitate: !design.effects.levitate })}
                  className={`rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                    design.effects.levitate
                      ? 'border-[#A855F7] bg-[#782BFF]/25 text-white'
                      : 'border-white/10 bg-[#19152B] text-slate-400'
                  }`}
                >
                  Levitate: {design.effects.levitate ? 'On' : 'Off'}
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateEffects({ autoRotate: !design.effects.autoRotate })}
                  className={`rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                    design.effects.autoRotate
                      ? 'border-[#A855F7] bg-[#782BFF]/25 text-white'
                      : 'border-white/10 bg-[#19152B] text-slate-400'
                  }`}
                >
                  Turntable: {design.effects.autoRotate ? 'On' : 'Off'}
                </button>
              </div>
            </div>

            {/* Studio Lighting */}
            <div className="space-y-2.5 rounded-2xl border border-white/10 bg-[#120F21] p-3.5">
              <span className="block text-xs font-bold text-white">Studio Lighting</span>
              <div className="flex flex-wrap gap-1.5">
                {(Object.keys(LIGHTING_PRESETS) as LightingPresetId[]).map((pid) => {
                  const p = LIGHTING_PRESETS[pid];
                  const active = viewportSettings.lightingPreset === pid;
                  return (
                    <button
                      key={pid}
                      type="button"
                      onClick={() =>
                        onUpdateViewportSettings({
                          lightingPreset: pid,
                          keyIntensity: p.keyIntensity,
                          rimIntensity: p.rimIntensity,
                          rimColor: p.rimColor,
                          ambientIntensity: p.ambientIntensity,
                          exposure: p.exposure,
                        })
                      }
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                        active
                          ? 'border-[#A855F7] bg-[#782BFF]/30 text-white'
                          : 'border-white/10 bg-[#19152B] text-slate-300 hover:border-white/25'
                      }`}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>

              <div>
                <div className="flex justify-between text-[11px]">
                  <span className="text-slate-300">Key Light</span>
                  <span className="font-mono-num text-[#C4B5FD]">
                    {viewportSettings.keyIntensity.toFixed(1)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0.4}
                  max={4.2}
                  step={0.1}
                  value={viewportSettings.keyIntensity}
                  onChange={(e) =>
                    onUpdateViewportSettings({ keyIntensity: parseFloat(e.target.value) })
                  }
                  className="studio-slider w-full"
                />
              </div>

              <div>
                <div className="flex justify-between text-[11px]">
                  <span className="text-slate-300">Rim Backlight</span>
                  <span className="font-mono-num text-[#C4B5FD]">
                    {viewportSettings.rimIntensity.toFixed(1)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={4.5}
                  step={0.1}
                  value={viewportSettings.rimIntensity}
                  onChange={(e) =>
                    onUpdateViewportSettings({ rimIntensity: parseFloat(e.target.value) })
                  }
                  className="studio-slider w-full"
                />
              </div>

              <div>
                <div className="flex justify-between text-[11px]">
                  <span className="text-slate-300">Exposure</span>
                  <span className="font-mono-num text-[#C4B5FD]">
                    {viewportSettings.exposure.toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0.65}
                  max={1.65}
                  step={0.02}
                  value={viewportSettings.exposure}
                  onChange={(e) =>
                    onUpdateViewportSettings({ exposure: parseFloat(e.target.value) })
                  }
                  className="studio-slider w-full"
                />
              </div>
            </div>

            {/* Viewport Display Toggles & Camera Angles */}
            <div className="space-y-2">
              <span className="block text-[11px] font-semibold text-slate-400">Viewport View</span>
              <div className="grid grid-cols-2 gap-1.5">
                {[
                  {
                    label: 'Floor Grid',
                    active: viewportSettings.showGrid,
                    toggle: () =>
                      onUpdateViewportSettings({ showGrid: !viewportSettings.showGrid }),
                  },
                  {
                    label: 'Wireframe',
                    active: viewportSettings.wireframe,
                    toggle: () =>
                      onUpdateViewportSettings({ wireframe: !viewportSettings.wireframe }),
                  },
                  {
                    label: 'Neon Pedestal',
                    active: viewportSettings.showPedestal,
                    toggle: () =>
                      onUpdateViewportSettings({ showPedestal: !viewportSettings.showPedestal }),
                  },
                  {
                    label: 'Clay Preview',
                    active: viewportSettings.clayPreview,
                    toggle: () =>
                      onUpdateViewportSettings({ clayPreview: !viewportSettings.clayPreview }),
                  },
                ].map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={item.toggle}
                    className={`rounded-xl border px-2.5 py-2 text-[11px] font-semibold transition-colors ${
                      item.active
                        ? 'border-[#A855F7] bg-[#782BFF]/25 text-white'
                        : 'border-white/10 bg-[#181429] text-slate-400 hover:text-white'
                    }`}
                  >
                    {item.label}: {item.active ? 'On' : 'Off'}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="block text-[11px] font-semibold text-slate-400">Camera Angles</span>
              <div className="grid grid-cols-3 gap-1.5">
                {(['hero', 'front', 'back', 'left', 'right', 'top'] as CameraAngleId[]).map((a) => (
                  <button
                    key={a}
                    type="button"
                    onClick={() => onSetCameraAngle(a)}
                    className="rounded-lg border border-white/10 bg-[#181429] py-1.5 text-[11px] font-semibold capitalize text-slate-200 hover:border-[#A855F7] hover:text-white"
                  >
                    {a === 'hero' ? 'Reset 3/4' : a}
                  </button>
                ))}
              </div>
            </div>

            {/* Import / Export Actions */}
            <div className="grid grid-cols-3 gap-1.5 pt-1">
              <button
                type="button"
                onClick={onImportGlb}
                className="flex flex-col items-center gap-1 rounded-xl border border-white/12 bg-[#1A162D] py-2.5 text-[11px] font-semibold text-slate-200 hover:border-[#A855F7]"
              >
                <Upload className="h-3.5 w-3.5 text-[#C084FC]" />
                Import GLB
              </button>
              <button
                type="button"
                onClick={onOpenExport}
                className="flex flex-col items-center gap-1 rounded-xl border border-[#782BFF]/45 bg-[#782BFF]/20 py-2.5 text-[11px] font-semibold text-white hover:bg-[#782BFF]/35"
              >
                <Download className="h-3.5 w-3.5 text-[#DEC9FF]" />
                Export 3D
              </button>
              <button
                type="button"
                onClick={onDownloadSnapshot}
                className="flex flex-col items-center gap-1 rounded-xl border border-white/12 bg-[#1A162D] py-2.5 text-[11px] font-semibold text-slate-200 hover:border-[#A855F7]"
              >
                <Camera className="h-3.5 w-3.5 text-[#C084FC]" />
                PNG Render
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Sticky Bottom Action Bar */}
      <div className="shrink-0 border-t border-white/[0.07] bg-[#131022] px-4 py-3">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onReset}
            className="flex flex-[0.42] items-center justify-center gap-2 rounded-2xl border border-white/12 bg-[#1A162D] px-4 py-3 text-[13px] font-semibold text-slate-200 transition-colors hover:border-white/25 hover:bg-[#231D3A] hover:text-white whitespace-nowrap"
          >
            <RotateCcw className="h-4 w-4 text-slate-300" />
            <span>Reset</span>
          </button>
          <button
            type="button"
            onClick={onApplyAndSave}
            className="studio-btn-primary flex flex-[0.58] items-center justify-center gap-2 rounded-2xl px-4 py-3 text-[13px] font-semibold text-white transition-transform active:scale-[0.98] whitespace-nowrap"
          >
            <Check className="h-4 w-4 stroke-[2.6]" />
            <span>Apply Changes</span>
          </button>
        </div>
      </div>
    </aside>
  );
};
