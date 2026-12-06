import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Info, AlertCircle } from 'lucide-react';
import { EMBLEM_MAP } from './data/emblems';
import {
  COLOR_HARMONY_PRESETS,
  DEFAULT_VIEWPORT_SETTINGS,
  GARMENT_PRESETS,
  INITIAL_HERO_DESIGN,
  PART_LABELS,
  cloneDesign,
  createBlankTemplate,
  getPartConfig,
} from './data/presets';
import { StudioViewport, type StudioViewportHandle } from './three/StudioViewport';
import { TopNavBar } from './components/TopNavBar';
import { LeftSidebar } from './components/LeftSidebar';
import { RightEditorPanel } from './components/RightEditorPanel';
import { ExportModal } from './components/ExportModal';
import { AdminAuthModal } from './components/AdminAuthModal';
import { AdminUploadModal } from './components/AdminUploadModal';
import { GlbPreviewModal } from './components/GlbPreviewModal';
import { AssetsLibraryPage } from './components/pages/AssetsLibraryPage';
import { TemplatesPage } from './components/pages/TemplatesPage';
import {
  MarketplaceView,
  MyDesignsView,
  ProfileView,
} from './components/pages/StudioPages';
import {
  deleteAdminAsset,
  fetchAuthStatus,
  fetchPublicAssets,
  logoutAdmin,
  triggerUrlDownload,
} from './utils/assetApi';
import { renderGarmentThumbnail } from './utils/thumbnails';
import type {
  AuthStatus,
  CustomMaterialPreset,
  DecalFontFamily,
  DecalLayer,
  DecalZone,
  EmblemId,
  GarmentCategory,
  GarmentDesignState,
  GarmentEffects,
  GarmentPartId,
  GarmentTailoring,
  GizmoAxisFilter,
  GizmoMode,
  GizmoSpace,
  GizmoTarget,
  ImportedGlbInspection,
  LeftSidebarSection,
  MarketplaceItem,
  PartMaterialConfig,
  RightPanelTab,
  SavedDesign,
  StoredClothingAsset,
  TextureResolution,
  TopNavPage,
  UserProfile,
  ViewportSettings,
} from './types/studio';

const STORAGE_DESIGNS_KEY = 'outfit_studio_designs_v1';
const STORAGE_PROFILE_KEY = 'outfit_studio_profile_v1';
const STORAGE_LIKES_KEY = 'outfit_studio_likes_v1';
const STORAGE_CUSTOM_MATS_KEY = 'outfit_studio_custom_mats_v1';
const MAX_HISTORY = 35;

const DEFAULT_PROFILE: UserProfile = {
  displayName: 'Alex Mercer',
  handle: '@alex3dstudio',
  bio: '3D streetwear designer crafting custom PBR jackets, hoodies, and footwear.',
  gems: 1250,
  exportedCount: 0,
  unlockedIds: ['mkt-varsity-23', 'mkt-cargo-tactical', 'mkt-astral-cream', 'mkt-snapback-crown'],
  defaultExportFormat: 'glb',
  embedTextures: true,
};

function createStarterSavedDesigns(): SavedDesign[] {
  const seeds = [
    GARMENT_PRESETS.find((p) => p.id === 'jacket-varsity-23')!,
    GARMENT_PRESETS.find((p) => p.id === 'hoodie-void-lightning')!,
    GARMENT_PRESETS.find((p) => p.id === 'shoes-cyber-hightop')!,
  ].filter(Boolean);
  const now = Date.now();
  return seeds.map((s, idx) => ({
    id: `saved-seed-${s.id}`,
    name: s.name,
    category: s.category,
    createdAt: new Date(now - (idx + 1) * 86400000).toISOString(),
    updatedAt: new Date(now - idx * 43200000).toISOString(),
    thumbnailDataUrl: renderGarmentThumbnail(s),
    state: cloneDesign(s),
    published: false,
  }));
}

function loadFromStorage<T>(key: string, fallback: () => T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback();
    return JSON.parse(raw) as T;
  } catch {
    return fallback();
  }
}

interface ToastState {
  id: number;
  message: string;
  tone: 'success' | 'info' | 'error';
}

export function App() {
  // Default landing page is Clothing Assets library
  const [activePage, setActivePage] = useState<TopNavPage>('assets');
  const [leftSection, setLeftSection] = useState<LeftSidebarSection>('clothes');
  const [rightTab, setRightTab] = useState<RightPanelTab>('clothes');
  const [categoryFilter, setCategoryFilter] = useState<GarmentCategory | 'all'>('all');
  const [isFocusMode, setIsFocusMode] = useState(false);

  // Admin session stored strictly in React state memory (never localStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthStatus>({
    isAdmin: false,
    needsSetup: false,
    usesEnvPasscode: false,
  });
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [privateUploadOpen, setPrivateUploadOpen] = useState(false);

  // Server-backed public GLB Clothing Assets
  const [publicAssets, setPublicAssets] = useState<StoredClothingAsset[]>([]);
  const [assetsLoading, setAssetsLoading] = useState(true);

  // Reusable 3D Preview Modal (for Assets, Templates, and Admin Uploads)
  const [previewState, setPreviewState] = useState<{
    open: boolean;
    asset?: StoredClothingAsset | null;
    template?: GarmentDesignState | null;
  }>({ open: false });

  const [baseSnapshot, setBaseSnapshot] = useState<GarmentDesignState>(() =>
    cloneDesign(INITIAL_HERO_DESIGN),
  );
  const [design, setDesign] = useState<GarmentDesignState>(() => cloneDesign(INITIAL_HERO_DESIGN));
  const [historyPast, setHistoryPast] = useState<GarmentDesignState[]>([]);
  const [historyFuture, setHistoryFuture] = useState<GarmentDesignState[]>([]);
  const dragSnapshotRef = useRef<GarmentDesignState | null>(null);

  const [selectedPart, setSelectedPart] = useState<GarmentPartId>('body');
  const [selectedDecalId, setSelectedDecalId] = useState<string | null>(
    INITIAL_HERO_DESIGN.decals[0]?.id ?? null,
  );
  const [gizmoTarget, setGizmoTarget] = useState<GizmoTarget>('model');
  const [gizmoMode, setGizmoMode] = useState<GizmoMode>('translate');
  const [gizmoSpace, setGizmoSpace] = useState<GizmoSpace>('local');
  const [gizmoAxis, setGizmoAxis] = useState<GizmoAxisFilter>('all');

  const [importedInspection, setImportedInspection] = useState<ImportedGlbInspection | null>(null);
  const [selectedImportedSlot, setSelectedImportedSlot] = useState<string | null>(null);

  const [viewportSettings, setViewportSettings] = useState<ViewportSettings>(
    DEFAULT_VIEWPORT_SETTINGS,
  );

  const [savedDesigns, setSavedDesigns] = useState<SavedDesign[]>(() =>
    loadFromStorage(STORAGE_DESIGNS_KEY, createStarterSavedDesigns),
  );
  const [profile, setProfile] = useState<UserProfile>(() =>
    loadFromStorage(STORAGE_PROFILE_KEY, () => ({ ...DEFAULT_PROFILE })),
  );
  const [likedIds, setLikedIds] = useState<string[]>(() =>
    loadFromStorage(STORAGE_LIKES_KEY, () => ['mkt-varsity-23']),
  );
  const [customMaterials, setCustomMaterials] = useState<CustomMaterialPreset[]>(() =>
    loadFromStorage(STORAGE_CUSTOM_MATS_KEY, () => []),
  );

  const [exportOpen, setExportOpen] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const viewportRef = useRef<StudioViewportHandle | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const notify = useCallback((message: string, tone: 'success' | 'info' | 'error' = 'info') => {
    setToast({ id: Date.now(), message, tone });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3400);
  }, []);

  const refreshAssets = useCallback(async () => {
    setAssetsLoading(true);
    try {
      const items = await fetchPublicAssets();
      setPublicAssets(items);
    } catch {
      // Fallback gracefully if offline
    } finally {
      setAssetsLoading(false);
    }
  }, []);

  const refreshAuth = useCallback(async (token: string | null) => {
    try {
      const status = await fetchAuthStatus(token);
      setAuthStatus(status);
      if (token && !status.isAdmin) {
        setAdminToken(null);
        setPrivateUploadOpen(false);
      }
    } catch {
      // Ignore network hiccup
    }
  }, []);

  useEffect(() => {
    void refreshAssets();
    void refreshAuth(null);
  }, [refreshAssets, refreshAuth]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_DESIGNS_KEY, JSON.stringify(savedDesigns));
    } catch {
      // Ignore quota exceeded
    }
  }, [savedDesigns]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_PROFILE_KEY, JSON.stringify(profile));
    } catch {
      // Ignore storage error
    }
  }, [profile]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_LIKES_KEY, JSON.stringify(likedIds));
    } catch {
      // Ignore storage error
    }
  }, [likedIds]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_CUSTOM_MATS_KEY, JSON.stringify(customMaterials));
    } catch {
      // Ignore storage error
    }
  }, [customMaterials]);

  const commitDesign = useCallback(
    (updater: (prev: GarmentDesignState) => GarmentDesignState, pushHistory = true) => {
      setDesign((prev) => {
        const next = updater(prev);
        if (pushHistory && next !== prev) {
          setHistoryPast((past) => [...past.slice(-(MAX_HISTORY - 1)), cloneDesign(prev)]);
          setHistoryFuture([]);
        }
        return next;
      });
    },
    [],
  );

  const handleUndo = useCallback(() => {
    dragSnapshotRef.current = null;
    setHistoryPast((past) => {
      if (past.length === 0) return past;
      const previous = past[past.length - 1];
      setDesign((curr) => {
        setHistoryFuture((fut) => [cloneDesign(curr), ...fut.slice(0, MAX_HISTORY - 1)]);
        const validDecal =
          selectedDecalId && previous.decals.some((d) => d.id === selectedDecalId)
            ? selectedDecalId
            : previous.decals[previous.decals.length - 1]?.id ?? null;
        setSelectedDecalId(validDecal);
        return cloneDesign(previous);
      });
      return past.slice(0, -1);
    });
  }, [selectedDecalId]);

  const handleRedo = useCallback(() => {
    dragSnapshotRef.current = null;
    setHistoryFuture((fut) => {
      if (fut.length === 0) return fut;
      const nextState = fut[0];
      setDesign((curr) => {
        setHistoryPast((past) => [...past.slice(-(MAX_HISTORY - 1)), cloneDesign(curr)]);
        const validDecal =
          selectedDecalId && nextState.decals.some((d) => d.id === selectedDecalId)
            ? selectedDecalId
            : nextState.decals[nextState.decals.length - 1]?.id ?? null;
        setSelectedDecalId(validDecal);
        return cloneDesign(nextState);
      });
      return fut.slice(1);
    });
  }, [selectedDecalId]);

  // Synchronize left vertical sidebar clicks with right editor panel views
  const handleSelectLeftSection = (sec: LeftSidebarSection) => {
    setLeftSection(sec);
    setActivePage('editor');
    setIsFocusMode(false);
    switch (sec) {
      case 'clothes':
        setRightTab('clothes');
        setCategoryFilter('all');
        break;
      case 'create':
        setRightTab('clothes');
        break;
      case 'accessories':
        setRightTab('clothes');
        setCategoryFilter('accessory');
        break;
      case 'emblems':
        setRightTab('decals');
        break;
      case 'colors':
        setRightTab('colors');
        break;
      case 'textures':
      case 'materials':
        setRightTab('materials');
        break;
      case 'effects':
        setRightTab('settings');
        break;
    }
  };

  const handleSelectRightTab = (tab: RightPanelTab) => {
    setRightTab(tab);
    if (tab === 'clothes' && leftSection === 'create') {
      setLeftSection('clothes');
    } else if (tab === 'decals') {
      setLeftSection('emblems');
    } else if (tab === 'colors') {
      setLeftSection('colors');
    } else if (tab === 'materials' && leftSection !== 'textures') {
      setLeftSection('materials');
    } else if (tab === 'settings') {
      setLeftSection('effects');
    }
  };

  const handleSelectPreset = (preset: GarmentDesignState) => {
    const copy = cloneDesign(preset);
    if (!preset.customGlbName && !preset.customGlbAssetId) {
      copy.customGlbName = undefined;
      copy.customGlbAssetId = undefined;
      copy.customGlbStorageId = undefined;
      copy.importedPartOverrides = undefined;
      setImportedInspection(null);
      setSelectedImportedSlot(null);
    }
    dragSnapshotRef.current = null;
    setDesign(copy);
    setBaseSnapshot(cloneDesign(copy));
    setHistoryPast([]);
    setHistoryFuture([]);
    setSelectedDecalId(copy.decals[0]?.id ?? null);
    setGizmoTarget('model');
    if (gizmoMode === 'place') setGizmoMode('translate');
  };

  const handleOpenAssetInEditor = useCallback(
    (asset: StoredClothingAsset) => {
      const base = cloneDesign(createBlankTemplate(asset.category));
      base.id = `asset-edit-${asset.id}`;
      base.name = asset.name;
      base.category = asset.category;
      base.customGlbName = asset.filename;
      base.customGlbAssetId = asset.id;
      base.customGlbStorageId = undefined;
      base.customGlbPosition = [0, 0, 0];
      base.customGlbRotation = [0, 0, 0];
      base.customGlbScale = 1;
      base.customGlbScaleXYZ = [1, 1, 1];
      base.keepOriginalMaterials = true;
      base.importedPartOverrides = {};
      base.parts.body.color = '#FFFFFF';
      base.decals = [];

      dragSnapshotRef.current = null;
      setImportedInspection(null);
      setSelectedImportedSlot(null);
      setDesign(base);
      setBaseSnapshot(cloneDesign(base));
      setHistoryPast([]);
      setHistoryFuture([]);
      setSelectedDecalId(null);
      setGizmoTarget('model');
      setGizmoMode('translate');
      setLeftSection('clothes');
      setRightTab('clothes');
      setActivePage('editor');
      notify(`Loaded "${asset.name}" in 3D Editor`, 'success');
    },
    [notify],
  );

  const handleUpdateModelTransform = useCallback(
    (
      patch: {
        position?: [number, number, number];
        rotation?: [number, number, number];
        scaleXYZ?: [number, number, number];
      },
      commit = true,
    ) => {
      const applyPatch = (prev: GarmentDesignState): GarmentDesignState => {
        const nextScaleXYZ = patch.scaleXYZ ?? prev.customGlbScaleXYZ;
        const avgScale = nextScaleXYZ
          ? Number(((nextScaleXYZ[0] + nextScaleXYZ[1] + nextScaleXYZ[2]) / 3).toFixed(3))
          : prev.customGlbScale;
        return {
          ...prev,
          ...(patch.position !== undefined ? { customGlbPosition: patch.position } : {}),
          ...(patch.rotation !== undefined ? { customGlbRotation: patch.rotation } : {}),
          ...(nextScaleXYZ !== undefined
            ? { customGlbScaleXYZ: nextScaleXYZ, customGlbScale: avgScale }
            : {}),
        };
      };

      if (!commit) {
        setDesign((prev) => {
          if (!dragSnapshotRef.current) {
            dragSnapshotRef.current = cloneDesign(prev);
          }
          return applyPatch(prev);
        });
        return;
      }

      if (dragSnapshotRef.current) {
        const snapshot = dragSnapshotRef.current;
        dragSnapshotRef.current = null;
        setHistoryPast((past) => [...past.slice(-(MAX_HISTORY - 1)), snapshot]);
        setHistoryFuture([]);
        setDesign(applyPatch);
      } else {
        commitDesign(applyPatch);
      }
    },
    [commitDesign],
  );

  const handleResetModelTransform = useCallback(() => {
    commitDesign((prev) => ({
      ...prev,
      customGlbPosition: [0, 0, 0],
      customGlbRotation: [0, 0, 0],
      customGlbScale: 1,
      customGlbScaleXYZ: [1, 1, 1],
    }));
    notify('Reset clothing model 3D transform', 'info');
  }, [commitDesign, notify]);

  const handleUpdatePart = (
    part: GarmentPartId,
    patch: Partial<PartMaterialConfig>,
    applyAll = false,
  ) => {
    commitDesign((prev) => {
      const nextParts = { ...prev.parts };
      if (applyAll) {
        const fabricParts: GarmentPartId[] = [
          'body',
          'sleeves',
          'leftSleeve',
          'rightSleeve',
          'hood',
          'trim',
          'pockets',
        ];
        for (const fp of fabricParts) {
          const baseCfg = getPartConfig(nextParts, fp);
          nextParts[fp] = { ...baseCfg, ...patch };
        }
      } else if (part === 'sleeves') {
        nextParts.sleeves = { ...nextParts.sleeves, ...patch };
        nextParts.leftSleeve = { ...getPartConfig(nextParts, 'leftSleeve'), ...patch };
        nextParts.rightSleeve = { ...getPartConfig(nextParts, 'rightSleeve'), ...patch };
      } else if (part === 'leftSleeve' || part === 'rightSleeve') {
        nextParts[part] = { ...getPartConfig(nextParts, part), ...patch };
      } else {
        nextParts[part] = { ...nextParts[part], ...patch };
      }
      return { ...prev, parts: nextParts };
    });
  };

  const handleUpdateImportedSlotMaterial = (
    slotId: string,
    patch: Partial<PartMaterialConfig>,
    applyAllSlots = false,
  ) => {
    commitDesign((prev) => {
      const nextOverrides = { ...(prev.importedPartOverrides ?? {}) };
      const targetSlotIds =
        applyAllSlots && importedInspection?.slots?.length
          ? importedInspection.slots.map((s) => s.meshId)
          : slotId
            ? [slotId]
            : [];

      for (const sid of targetSlotIds) {
        const existing = nextOverrides[sid];
        const slotMeta = importedInspection?.slots.find((s) => s.meshId === sid);
        const seed: PartMaterialConfig = existing ?? {
          ...prev.parts.body,
          color: slotMeta?.originalColor || '#FFFFFF',
          preserveOriginalTextures: patch.preserveOriginalTextures ?? true,
        };
        nextOverrides[sid] = {
          ...seed,
          ...patch,
          preserveOriginalTextures:
            patch.preserveOriginalTextures !== undefined
              ? patch.preserveOriginalTextures
              : seed.preserveOriginalTextures,
        };
      }

      return {
        ...prev,
        importedPartOverrides: nextOverrides,
      };
    });
  };

  const handleClearImportedSlotOverride = (slotId: string) => {
    commitDesign((prev) => {
      const nextOverrides = { ...(prev.importedPartOverrides ?? {}) };
      delete nextOverrides[slotId];
      return { ...prev, importedPartOverrides: nextOverrides };
    });
    notify('Restored original material for mesh slot', 'info');
  };

  const handleApplyHarmony = (h: (typeof COLOR_HARMONY_PRESETS)[number]) => {
    commitDesign((prev) => ({
      ...prev,
      parts: {
        ...prev.parts,
        body: { ...prev.parts.body, color: h.body },
        sleeves: { ...prev.parts.sleeves, color: h.sleeves },
        leftSleeve: { ...getPartConfig(prev.parts, 'leftSleeve'), color: h.sleeves },
        rightSleeve: { ...getPartConfig(prev.parts, 'rightSleeve'), color: h.sleeves },
        trim: { ...prev.parts.trim, color: h.trim },
        stripe: { ...prev.parts.stripe, color: h.stripe },
        hood: { ...prev.parts.hood, color: h.hood },
        hardware: { ...prev.parts.hardware, color: h.hardware },
      },
    }));
    notify(`Applied ${h.name} colorway`, 'info');
  };

  const handleUpdateTailoring = (patch: Partial<GarmentTailoring>) => {
    commitDesign((prev) => ({
      ...prev,
      tailoring: { ...prev.tailoring, ...patch },
    }));
  };

  const handleUpdateEffects = (patch: Partial<GarmentEffects>) => {
    commitDesign((prev) => ({
      ...prev,
      effects: { ...prev.effects, ...patch },
    }));
  };

  const handleUpdateDesignFields = (patch: Partial<GarmentDesignState>) => {
    commitDesign((prev) => ({ ...prev, ...patch }));
  };

  const getDefaultDecalPlacement = (zone: DecalZone, kind: 'emblem' | 'image' | 'text') => {
    const baseScale =
      zone === 'pocket'
        ? 0.42
        : design.category === 'hat' || design.category === 'shoes' || design.category === 'gloves'
          ? 0.45
          : kind === 'image'
            ? 0.72
            : 0.56;
    const x =
      zone === 'front' && design.category === 'jacket' && design.tailoring.showInnerLayer
        ? -0.34
        : 0;
    const y = zone === 'pocket' ? 0 : design.category === 'hat' ? 0.12 : 0.16;
    return { x, y, scale: baseScale };
  };

  const handleAddEmblem = (emblemId: EmblemId, zone: DecalZone = 'front') => {
    const def = EMBLEM_MAP[emblemId];
    if (!def) return;
    const bodyHex = design.parts.body.color.replace('#', '');
    const r = parseInt(bodyHex.slice(0, 2), 16) || 20;
    const g = parseInt(bodyHex.slice(2, 4), 16) || 20;
    const b = parseInt(bodyHex.slice(4, 6), 16) || 20;
    const lum = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
    const autoColor =
      def.id === 'cloud'
        ? '#DC2626'
        : def.id === 'lightning'
          ? '#B56BFF'
          : def.id === 'diamond'
            ? '#A855F7'
            : lum > 0.65
              ? '#161420'
              : '#FFFFFF';

    const placement = getDefaultDecalPlacement(zone, 'emblem');
    const newLayer: DecalLayer = {
      id: `decal-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: def.name,
      kind: 'emblem',
      emblemId,
      visible: true,
      zone,
      x: placement.x,
      y: placement.y,
      scale: placement.scale,
      rotation: 0,
      opacity: 1,
      color: autoColor,
      accentColor: def.defaultAccent,
      decalDepth: 0.38,
      surfaceOffset: 0.006,
      textureResolution: 1024,
      snapToSurface: true,
    };
    commitDesign((prev) => ({ ...prev, decals: [...prev.decals, newLayer] }));
    setSelectedDecalId(newLayer.id);
    setGizmoTarget('decal');
    notify(`Placed ${def.name} on ${zone}`, 'success');
  };

  const handleAddImage = (file: File, zone: DecalZone = 'front') => {
    if (!/\.(png|jpe?g|webp)$/i.test(file.name)) {
      notify('Supported image formats: PNG, JPG, JPEG, WEBP.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result ?? '');
      if (!dataUrl) return;
      const placement = getDefaultDecalPlacement(zone, 'image');
      const newLayer: DecalLayer = {
        id: `img-${Date.now()}`,
        name: file.name.replace(/\.[^.]+$/, ''),
        kind: 'image',
        visible: true,
        zone,
        x: placement.x,
        y: placement.y,
        scale: placement.scale,
        rotation: 0,
        opacity: 1,
        color: '#FFFFFF',
        imageDataUrl: dataUrl,
        removeBg: false,
        removeBgTolerance: 42,
        decalDepth: 0.38,
        surfaceOffset: 0.006,
        textureResolution: 2048,
        snapToSurface: true,
      };
      commitDesign((prev) => ({ ...prev, decals: [...prev.decals, newLayer] }));
      setSelectedDecalId(newLayer.id);
      setGizmoTarget('decal');
      notify(`Uploaded "${newLayer.name}" onto garment`, 'success');
    };
    reader.readAsDataURL(file);
  };

  const handleAddText = (
    text: string,
    fontFamily: DecalFontFamily,
    color: string,
    zone: DecalZone,
  ) => {
    const placement = getDefaultDecalPlacement(zone, 'text');
    const newLayer: DecalLayer = {
      id: `txt-${Date.now()}`,
      name: text,
      kind: 'text',
      text,
      fontFamily,
      color,
      visible: true,
      zone,
      x: placement.x,
      y: placement.y,
      scale: placement.scale,
      rotation: 0,
      opacity: 1,
      letterSpacing: 2,
      outlineColor: '#0B0915',
      outlineWidth: 0,
      decalDepth: 0.38,
      surfaceOffset: 0.006,
      textureResolution: 1024,
      snapToSurface: true,
    };
    commitDesign((prev) => ({ ...prev, decals: [...prev.decals, newLayer] }));
    setSelectedDecalId(newLayer.id);
    setGizmoTarget('decal');
    notify(`Added text "${text}"`, 'success');
  };

  const handleUpdateDecal = useCallback(
    (id: string, patch: Partial<DecalLayer>, commit = true) => {
      if (!commit) {
        setDesign((prev) => {
          if (!dragSnapshotRef.current) {
            dragSnapshotRef.current = cloneDesign(prev);
          }
          return {
            ...prev,
            decals: prev.decals.map((d) => (d.id === id ? { ...d, ...patch } : d)),
          };
        });
        return;
      }

      if (dragSnapshotRef.current) {
        const snapshot = dragSnapshotRef.current;
        dragSnapshotRef.current = null;
        setHistoryPast((past) => [...past.slice(-(MAX_HISTORY - 1)), snapshot]);
        setHistoryFuture([]);
        setDesign((prev) => ({
          ...prev,
          decals: prev.decals.map((d) => (d.id === id ? { ...d, ...patch } : d)),
        }));
      } else {
        commitDesign((prev) => ({
          ...prev,
          decals: prev.decals.map((d) => (d.id === id ? { ...d, ...patch } : d)),
        }));
      }
    },
    [commitDesign],
  );

  const handleDuplicateDecal = (id: string) => {
    commitDesign((prev) => {
      const src = prev.decals.find((d) => d.id === id);
      if (!src) return prev;
      const offset3D: [number, number, number] | undefined = src.position3D
        ? [src.position3D[0] + 0.08, src.position3D[1] - 0.06, src.position3D[2]]
        : undefined;
      const copy: DecalLayer = {
        ...src,
        id: `dup-${Date.now()}`,
        name: `${src.name} copy`,
        x: Math.min(0.85, Number((src.x + 0.14).toFixed(2))),
        y: Math.max(-0.85, Number((src.y - 0.12).toFixed(2))),
        position3D: offset3D,
      };
      setSelectedDecalId(copy.id);
      setGizmoTarget('decal');
      return { ...prev, decals: [...prev.decals, copy] };
    });
  };

  const handleDeleteDecal = (id: string) => {
    commitDesign((prev) => {
      const next = prev.decals.filter((d) => d.id !== id);
      if (selectedDecalId === id) {
        const fallback = next[next.length - 1]?.id ?? null;
        setSelectedDecalId(fallback);
        if (!fallback) setGizmoTarget('model');
      }
      return { ...prev, decals: next };
    });
  };

  const handleReorderDecal = (id: string, dir: -1 | 1) => {
    commitDesign((prev) => {
      const idx = prev.decals.findIndex((d) => d.id === id);
      const nextIdx = idx + dir;
      if (idx < 0 || nextIdx < 0 || nextIdx >= prev.decals.length) return prev;
      const copy = [...prev.decals];
      const [moved] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, moved);
      return { ...prev, decals: copy };
    });
  };

  const handleResetDecalTransform = (id: string) => {
    commitDesign((prev) => ({
      ...prev,
      decals: prev.decals.map((d) =>
        d.id === id
          ? {
              ...d,
              x: 0,
              y: 0.16,
              scale: 0.6,
              rotation: 0,
              position3D: undefined,
              rotation3D: undefined,
              scale3D: undefined,
              decalDepth: 0.38,
              surfaceOffset: 0.006,
            }
          : d,
      ),
    }));
    notify('Reset decal 3D transform', 'info');
  };

  const handleSaveCustomMaterial = (name: string, config: PartMaterialConfig) => {
    const entry: CustomMaterialPreset = {
      id: `cmat-${Date.now()}`,
      name,
      createdAt: new Date().toISOString(),
      config: { ...config },
    };
    setCustomMaterials((prev) => [entry, ...prev.slice(0, 19)]);
    notify(`Saved "${name}" material preset`, 'success');
  };

  const handleDeleteCustomMaterial = (id: string) => {
    setCustomMaterials((prev) => prev.filter((m) => m.id !== id));
  };

  const handleReset = () => {
    dragSnapshotRef.current = null;
    setDesign(cloneDesign(baseSnapshot));
    setHistoryPast([]);
    setHistoryFuture([]);
    setSelectedDecalId(baseSnapshot.decals[0]?.id ?? null);
    setGizmoTarget('model');
    viewportRef.current?.resetCamera();
    notify('Reset garment to base snapshot', 'info');
  };

  const handleApplyAndSave = () => {
    const snap = viewportRef.current?.captureSnapshot() || renderGarmentThumbnail(design);
    const now = new Date().toISOString();
    const saveId = `saved-${design.id}-${Date.now().toString(36)}`;
    const entry: SavedDesign = {
      id: saveId,
      name: design.name.trim() || 'Untitled 3D Outfit',
      category: design.category,
      createdAt: now,
      updatedAt: now,
      thumbnailDataUrl: snap,
      state: cloneDesign(design),
      published: false,
    };
    setSavedDesigns((prev) => [entry, ...prev]);
    setBaseSnapshot(cloneDesign(design));
    notify(`Saved "${entry.name}" to My Designs`, 'success');
  };

  const handleDownloadSnapshot = (baseName = design.name, highRes4K = false) => {
    const dataUrl = viewportRef.current?.captureSnapshot(highRes4K);
    if (!dataUrl) {
      notify('Could not capture 3D viewport render.', 'error');
      return;
    }
    const safe =
      baseName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'outfit-render';
    const suffix = highRes4K ? '-4k' : '';
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `${safe}${suffix}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    notify(`Downloaded ${safe}${suffix}.png`, 'success');
  };

  const handleExportProjectJson = (target: GarmentDesignState = design) => {
    const blob = new Blob([JSON.stringify(target, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const safe =
      target.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'outfit-project';
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safe}.outfit.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 3000);
    notify(`Exported ${safe}.outfit.json`, 'success');
  };

  const handleImportProjectJson = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as GarmentDesignState;
        if (!parsed?.parts?.body || !parsed?.tailoring) {
          throw new Error('Invalid format');
        }
        handleSelectPreset(parsed);
        setActivePage('editor');
        notify(`Loaded project "${parsed.name}"`, 'success');
      } catch {
        notify('Invalid outfit project JSON file.', 'error');
      }
    };
    reader.readAsText(file);
  };

  const handleExportGLTF = async (
    format: 'glb' | 'gltf',
    filename: string,
    embedImages: boolean,
    maxTextureSize: TextureResolution = 4096,
  ) => {
    if (!viewportRef.current) {
      throw new Error('Switch to the 3D Editor tab to export the active 3D model.');
    }
    const res = await viewportRef.current.exportModel(format, filename, embedImages, maxTextureSize);
    setProfile((prev) => ({ ...prev, exportedCount: prev.exportedCount + 1 }));
    notify(`Downloaded ${res.filename}`, 'success');
    return res;
  };

  const userPublishedItems: MarketplaceItem[] = useMemo(() => {
    return savedDesigns
      .filter((d) => d.published)
      .map((d) => ({
        id: `pub-${d.id}`,
        title: d.name,
        creator: profile.displayName,
        category: d.category,
        priceGems: 0,
        downloads: 1,
        likes: 1,
        description: `Custom ${d.state.parts.body.materialType} ${d.category} created in 3D Outfit Studio.`,
        preset: d.state,
      }));
  }, [savedDesigns, profile.displayName]);

  const handleUnlockOrLoadMarketplace = (item: MarketplaceItem) => {
    const owned = item.priceGems === 0 || profile.unlockedIds.includes(item.id);
    if (!owned) {
      if (profile.gems < item.priceGems) {
        notify(`Need ${item.priceGems - profile.gems} more demo credits. Click + in the top bar!`, 'error');
        return;
      }
      setProfile((prev) => ({
        ...prev,
        gems: prev.gems - item.priceGems,
        unlockedIds: [...prev.unlockedIds, item.id],
      }));
      notify(`Unlocked "${item.title}" and loaded in 3D Editor`, 'success');
    } else {
      notify(`Loaded "${item.title}" in 3D Editor`, 'info');
    }
    handleSelectPreset(item.preset);
    setLeftSection('clothes');
    setRightTab('clothes');
    setActivePage('editor');
  };

  const handleAddGems = () => {
    setProfile((prev) => ({ ...prev, gems: prev.gems + 500 }));
    notify('Added +500 demo studio credits', 'success');
  };

  const handleResetWorkspace = () => {
    localStorage.removeItem(STORAGE_DESIGNS_KEY);
    localStorage.removeItem(STORAGE_PROFILE_KEY);
    localStorage.removeItem(STORAGE_LIKES_KEY);
    localStorage.removeItem(STORAGE_CUSTOM_MATS_KEY);
    setSavedDesigns(createStarterSavedDesigns());
    setProfile({ ...DEFAULT_PROFILE });
    setLikedIds(['mkt-varsity-23']);
    setCustomMaterials([]);
    handleSelectPreset(INITIAL_HERO_DESIGN);
    notify('Local studio workspace reset to defaults', 'info');
  };

  const handleOpenPrivateUpload = () => {
    if (adminToken && authStatus.isAdmin) {
      setPrivateUploadOpen(true);
    } else {
      setAuthModalOpen(true);
    }
  };

  const handleLogoutAdmin = async () => {
    await logoutAdmin(adminToken);
    setAdminToken(null);
    setAuthStatus((prev) => ({ ...prev, isAdmin: false }));
    setPrivateUploadOpen(false);
    notify('Signed out of Administrator mode', 'info');
  };

  const handleDeletePublicAsset = async (asset: StoredClothingAsset) => {
    if (!adminToken) return;
    await deleteAdminAsset(adminToken, asset.id);
    setPublicAssets((prev) => prev.filter((a) => a.id !== asset.id));
    notify(`Deleted "${asset.name}" from Clothing Assets`, 'info');
  };

  const isAdmin = Boolean(adminToken && authStatus.isAdmin);

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#0B0915] text-white">
      <TopNavBar
        activePage={activePage}
        onSelectPage={(page) => {
          setActivePage(page);
          setIsFocusMode(false);
        }}
        profile={profile}
        savedCount={savedDesigns.length}
        assetsCount={publicAssets.length}
        isAdmin={isAdmin}
        onOpenExport={() => {
          if (activePage !== 'editor') setActivePage('editor');
          setExportOpen(true);
        }}
        onAddGems={handleAddGems}
        onOpenPrivateUpload={handleOpenPrivateUpload}
        onOpenAdminAuth={() => setAuthModalOpen(true)}
        onLogoutAdmin={() => void handleLogoutAdmin()}
      />

      {activePage === 'assets' ? (
        <AssetsLibraryPage
          assets={publicAssets}
          loading={assetsLoading}
          isAdmin={isAdmin}
          onPreviewAsset={(asset) => setPreviewState({ open: true, asset })}
          onOpenAssetInEditor={handleOpenAssetInEditor}
          onOpenPrivateUpload={handleOpenPrivateUpload}
          onDeleteAsset={handleDeletePublicAsset}
        />
      ) : activePage === 'templates' ? (
        <TemplatesPage
          onSelectTemplate={(preset) => {
            handleSelectPreset(preset);
            setLeftSection('clothes');
            setRightTab('clothes');
            setActivePage('editor');
            notify(`Loaded template "${preset.name}"`, 'success');
          }}
          onPreviewTemplate={(template) => setPreviewState({ open: true, template })}
          onNotify={notify}
        />
      ) : activePage === 'editor' ? (
        <main className="relative flex min-h-0 flex-1 flex-col overflow-hidden lg:flex-row">
          {!isFocusMode && (
            <LeftSidebar
              activeSection={leftSection}
              onSelectSection={handleSelectLeftSection}
              onOpenExport={() => setExportOpen(true)}
            />
          )}

          {/* Central Unobstructed 3D Viewport */}
          <section
            aria-label="3D clothing viewport"
            className="relative min-h-[380px] flex-1 overflow-hidden"
          >
            <StudioViewport
              ref={viewportRef}
              design={design}
              settings={viewportSettings}
              selectedPart={selectedPart}
              onSelectPart={(p) => {
                setSelectedPart(p);
                setGizmoTarget('model');
                notify(`Selected part: ${PART_LABELS[p] ?? p}`, 'info');
              }}
              selectedDecalId={selectedDecalId}
              onSelectDecal={(id) => {
                setSelectedDecalId(id);
                if (id) setGizmoTarget('decal');
              }}
              onUpdateDecalTransform={handleUpdateDecal}
              onDuplicateDecal={handleDuplicateDecal}
              onDeleteDecal={handleDeleteDecal}
              onResetDecalTransform={handleResetDecalTransform}
              gizmoTarget={gizmoTarget}
              onChangeGizmoTarget={setGizmoTarget}
              onUpdateModelTransform={handleUpdateModelTransform}
              onResetModelTransform={handleResetModelTransform}
              gizmoMode={gizmoMode}
              onChangeGizmoMode={setGizmoMode}
              gizmoSpace={gizmoSpace}
              onChangeGizmoSpace={setGizmoSpace}
              gizmoAxis={gizmoAxis}
              onChangeGizmoAxis={setGizmoAxis}
              canUndo={historyPast.length > 0}
              canRedo={historyFuture.length > 0}
              onUndo={handleUndo}
              onRedo={handleRedo}
              onToggleGrid={() =>
                setViewportSettings((prev) => ({ ...prev, showGrid: !prev.showGrid }))
              }
              onToggleWireframe={() =>
                setViewportSettings((prev) => ({ ...prev, wireframe: !prev.wireframe }))
              }
              onToggleAutoRotate={() =>
                handleUpdateEffects({ autoRotate: !design.effects.autoRotate })
              }
              isFocusMode={isFocusMode}
              onToggleFocusMode={() => setIsFocusMode((v) => !v)}
              onCustomModelLoaded={({ filename, storageId, inspection }) => {
                setImportedInspection(inspection);
                setSelectedImportedSlot(null);
                setGizmoTarget('model');
                commitDesign((prev) => ({
                  ...prev,
                  name: filename.replace(/\.(glb|gltf)$/i, ''),
                  customGlbName: filename,
                  customGlbAssetId: undefined,
                  customGlbStorageId: storageId,
                  customGlbPosition: [0, 0, 0],
                  customGlbScale: 1,
                  customGlbScaleXYZ: [1, 1, 1],
                  customGlbRotation: [0, 0, 0],
                  keepOriginalMaterials: true,
                  importedPartOverrides: {},
                  parts: {
                    ...prev.parts,
                    body: { ...prev.parts.body, color: '#FFFFFF' },
                  },
                }));
              }}
              onAssetInspectionLoaded={(inspection) => {
                setImportedInspection(inspection);
              }}
              authToken={adminToken}
              selectedImportedSlot={selectedImportedSlot}
              onSelectImportedSlot={(slotId) => {
                setSelectedImportedSlot(slotId);
                setGizmoTarget('model');
                const slotName =
                  importedInspection?.slots.find((s) => s.meshId === slotId)?.meshName ??
                  slotId.replace(/_/g, ' ');
                notify(`Selected mesh slot: ${slotName}`, 'info');
              }}
              onClearCustomModel={() => handleSelectPreset(INITIAL_HERO_DESIGN)}
              onNotify={notify}
            />
          </section>

          {!isFocusMode && (
            <RightEditorPanel
              activeTab={rightTab}
              onSelectTab={handleSelectRightTab}
              leftSection={leftSection}
              design={design}
              selectedPart={selectedPart}
              onSelectPart={setSelectedPart}
              selectedDecalId={selectedDecalId}
              onSelectDecal={(id) => {
                setSelectedDecalId(id);
                if (id) setGizmoTarget('decal');
              }}
              categoryFilter={categoryFilter}
              onCategoryFilterChange={setCategoryFilter}
              onSelectPreset={handleSelectPreset}
              onUpdatePart={handleUpdatePart}
              onApplyHarmony={handleApplyHarmony}
              onUpdateTailoring={handleUpdateTailoring}
              onUpdateDesignFields={handleUpdateDesignFields}
              onRenameDesign={(name) => setDesign((prev) => ({ ...prev, name }))}
              onAddEmblem={handleAddEmblem}
              onAddImage={handleAddImage}
              onAddText={handleAddText}
              onUpdateDecal={handleUpdateDecal}
              onDuplicateDecal={handleDuplicateDecal}
              onDeleteDecal={handleDeleteDecal}
              onReorderDecal={handleReorderDecal}
              onResetDecalTransform={handleResetDecalTransform}
              gizmoMode={gizmoMode}
              onChangeGizmoMode={setGizmoMode}
              gizmoSpace={gizmoSpace}
              onChangeGizmoSpace={setGizmoSpace}
              canUndo={historyPast.length > 0}
              canRedo={historyFuture.length > 0}
              onUndo={handleUndo}
              onRedo={handleRedo}
              onUpdateEffects={handleUpdateEffects}
              viewportSettings={viewportSettings}
              onUpdateViewportSettings={(patch) =>
                setViewportSettings((prev) => ({ ...prev, ...patch }))
              }
              onSetCameraAngle={(ang) => viewportRef.current?.setCameraAngle(ang)}
              onImportGlb={() => viewportRef.current?.triggerImportGlb()}
              importedInspection={importedInspection}
              selectedImportedSlot={selectedImportedSlot}
              onSelectImportedSlot={setSelectedImportedSlot}
              onUpdateImportedSlotMaterial={handleUpdateImportedSlotMaterial}
              onClearImportedSlotOverride={handleClearImportedSlotOverride}
              customMaterials={customMaterials}
              onSaveCustomMaterial={handleSaveCustomMaterial}
              onDeleteCustomMaterial={handleDeleteCustomMaterial}
              onOpenExport={() => setExportOpen(true)}
              onDownloadSnapshot={() => handleDownloadSnapshot(design.name, false)}
              onReset={handleReset}
              onApplyAndSave={handleApplyAndSave}
            />
          )}
        </main>
      ) : activePage === 'designs' ? (
        <MyDesignsView
          designs={savedDesigns}
          onOpenDesign={(entry) => {
            handleSelectPreset(entry.state);
            setLeftSection('clothes');
            setRightTab('clothes');
            setActivePage('editor');
            notify(`Opened "${entry.name}"`, 'info');
          }}
          onDuplicate={(id) => {
            const src = savedDesigns.find((d) => d.id === id);
            if (!src) return;
            const now = new Date().toISOString();
            const copy: SavedDesign = {
              ...src,
              id: `saved-dup-${Date.now()}`,
              name: `${src.name} (Copy)`,
              createdAt: now,
              updatedAt: now,
              state: { ...cloneDesign(src.state), name: `${src.name} (Copy)` },
              published: false,
            };
            setSavedDesigns((prev) => [copy, ...prev]);
            notify(`Duplicated "${src.name}"`, 'success');
          }}
          onDelete={(id) => {
            setSavedDesigns((prev) => prev.filter((d) => d.id !== id));
            notify('Removed design from My Designs', 'info');
          }}
          onTogglePublish={(id) => {
            setSavedDesigns((prev) =>
              prev.map((d) => (d.id === id ? { ...d, published: !d.published } : d)),
            );
            notify('Updated Marketplace listing status', 'success');
          }}
          onExportJson={(entry) => handleExportProjectJson(entry.state)}
          onImportJson={handleImportProjectJson}
          onNewDesign={() => {
            handleSelectPreset(createBlankTemplate('hoodie'));
            setLeftSection('create');
            setRightTab('clothes');
            setActivePage('editor');
          }}
        />
      ) : activePage === 'marketplace' ? (
        <MarketplaceView
          profile={profile}
          userPublishedItems={userPublishedItems}
          likedIds={likedIds}
          onToggleLike={(id) =>
            setLikedIds((prev) =>
              prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
            )
          }
          onUnlockOrLoad={handleUnlockOrLoadMarketplace}
        />
      ) : (
        <ProfileView
          profile={profile}
          savedCount={savedDesigns.length}
          isAdmin={isAdmin}
          onOpenAdminAuth={() => setAuthModalOpen(true)}
          onOpenPrivateUpload={handleOpenPrivateUpload}
          onLogoutAdmin={() => void handleLogoutAdmin()}
          onUpdateProfile={(patch) => setProfile((prev) => ({ ...prev, ...patch }))}
          onAddGems={handleAddGems}
          onResetWorkspace={handleResetWorkspace}
        />
      )}

      {/* Interactive 3D Modal Viewer for Assets, Templates & Admin Uploads */}
      <GlbPreviewModal
        open={previewState.open}
        asset={previewState.asset}
        templateDesign={previewState.template}
        authToken={adminToken}
        onClose={() => setPreviewState({ open: false })}
        onDownload={
          previewState.asset
            ? () => triggerUrlDownload(previewState.asset!.modelUrl, previewState.asset!.filename)
            : undefined
        }
        onOpenInEditor={
          previewState.asset && previewState.asset.status === 'published'
            ? () => {
                const asset = previewState.asset!;
                setPreviewState({ open: false });
                handleOpenAssetInEditor(asset);
              }
            : previewState.template
              ? () => {
                  const tmpl = previewState.template!;
                  setPreviewState({ open: false });
                  handleSelectPreset(tmpl);
                  setLeftSection('clothes');
                  setRightTab('clothes');
                  setActivePage('editor');
                }
              : undefined
        }
      />

      {/* Administrator Auth Modal */}
      <AdminAuthModal
        open={authModalOpen}
        authStatus={authStatus}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={(token) => {
          setAdminToken(token);
          setAuthStatus((prev) => ({ ...prev, isAdmin: true, needsSetup: false }));
          setAuthModalOpen(false);
          setPrivateUploadOpen(true);
          notify('Administrator access unlocked', 'success');
        }}
      />

      {/* Private GLB Upload Workspace (Owner only) */}
      {isAdmin && adminToken && (
        <AdminUploadModal
          open={privateUploadOpen}
          authToken={adminToken}
          onClose={() => setPrivateUploadOpen(false)}
          onPreviewAsset={(asset) => setPreviewState({ open: true, asset })}
          onAssetsMutated={() => void refreshAssets()}
          onPublishSuccess={(published) => {
            setPrivateUploadOpen(false);
            setActivePage('assets');
            void refreshAssets();
            notify(
              `Published ${published.length} GLB model${published.length === 1 ? '' : 's'} into Clothing Assets!`,
              'success',
            );
          }}
          onNotify={notify}
        />
      )}

      {/* Real GLTFExporter Modal */}
      <ExportModal
        open={exportOpen}
        design={design}
        defaultFormat={profile.defaultExportFormat}
        defaultEmbed={profile.embedTextures}
        onClose={() => setExportOpen(false)}
        onExportGLTF={handleExportGLTF}
        onDownloadSnapshot={handleDownloadSnapshot}
        onExportProjectJson={() => handleExportProjectJson(design)}
      />

      {/* Lightweight Toast Notification */}
      {toast && (
        <div
          key={toast.id}
          role="status"
          className="fixed bottom-5 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-2xl border border-[#9B5CFF]/45 bg-[#17122B] px-4 py-2.5 text-xs font-semibold text-white shadow-2xl"
        >
          {toast.tone === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          ) : toast.tone === 'error' ? (
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
          ) : (
            <Info className="h-4 w-4 shrink-0 text-[#C084FC]" />
          )}
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}

export default App;
