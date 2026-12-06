export type TopNavPage = 'assets' | 'editor' | 'templates' | 'designs' | 'marketplace' | 'profile';

export type LeftSidebarSection =
  | 'clothes'
  | 'create'
  | 'accessories'
  | 'emblems'
  | 'colors'
  | 'textures'
  | 'materials'
  | 'effects';

export type RightPanelTab = 'clothes' | 'decals' | 'colors' | 'materials' | 'settings';

export type GarmentCategory =
  | 'jacket'
  | 'hoodie'
  | 'tshirt'
  | 'pants'
  | 'shorts'
  | 'shoes'
  | 'hat'
  | 'gloves'
  | 'accessory';

export type AccessorySubtype = 'bag' | 'glasses' | 'chain' | 'backpack';

export type GarmentPartId =
  | 'body'
  | 'leftSleeve'
  | 'rightSleeve'
  | 'sleeves'
  | 'hood'
  | 'trim'
  | 'pockets'
  | 'hardware'
  | 'inner'
  | 'stripe'
  | 'stitching';

export type BaseGarmentPartId = Exclude<GarmentPartId, 'leftSleeve' | 'rightSleeve'>;

export type GarmentPartsMap = Record<BaseGarmentPartId, PartMaterialConfig> & {
  leftSleeve?: PartMaterialConfig;
  rightSleeve?: PartMaterialConfig;
};

export type FabricMaterialType =
  | 'cotton'
  | 'heavyCotton'
  | 'frenchTerry'
  | 'fleece'
  | 'denim'
  | 'washedDenim'
  | 'leather'
  | 'suede'
  | 'nylon'
  | 'polyester'
  | 'wool'
  | 'silk'
  | 'meshFabric'
  | 'ribbedFabric'
  | 'canvas'
  | 'knittedFabric'
  | 'techSports'
  | 'metal'
  | 'rubber';

export type TextureResolution = 512 | 1024 | 2048 | 4096;

export type PatternType =
  | 'solid'
  | 'lightning'
  | 'camo'
  | 'carbon'
  | 'checkered'
  | 'tiedye'
  | 'pinstripe'
  | 'topographic'
  | 'gradient'
  | 'splatter';

export type PocketStyle = 'none' | 'welt' | 'kangaroo' | 'chest' | 'cargo';
export type ClosureStyle = 'none' | 'zipper' | 'halfzip' | 'snaps' | 'buttons';
export type CollarStyle = 'hood' | 'crew' | 'vneck' | 'stand' | 'mock' | 'open';
export type UpperGarmentStyle = 'hoodie' | 'regular' | 'oversized' | 'bomber' | 'denim' | 'moto';

export type DecalZone = 'front' | 'back' | 'leftSleeve' | 'rightSleeve' | 'pocket';

export type GizmoMode = 'translate' | 'rotate' | 'scale' | 'place';
export type GizmoSpace = 'local' | 'world';
export type GizmoAxisFilter = 'all' | 'X' | 'Y' | 'Z';
export type GizmoTarget = 'model' | 'decal';

export type EmblemId =
  | 'crown'
  | 'dragon'
  | 'shuriken'
  | 'skull'
  | 'flame'
  | 'varsity23'
  | 'lightning'
  | 'cloud'
  | 'kanji'
  | 'star'
  | 'wings'
  | 'diamond';

export type DecalFontFamily =
  | 'Anton'
  | 'Oswald'
  | 'Outfit'
  | 'Plus Jakarta Sans'
  | 'Playfair Display'
  | 'JetBrains Mono';

export interface DecalLayer {
  id: string;
  name: string;
  kind: 'emblem' | 'image' | 'text';
  visible: boolean;
  zone: DecalZone;
  /** Normalized offset within zone (-1 to 1) */
  x: number;
  y: number;
  /** Uniform scale multiplier (0.15 to 2.2) */
  scale: number;
  /** Rotation in degrees (-180 to 180) */
  rotation: number;
  /** Opacity (0 to 1) */
  opacity: number;
  /** Color tint for emblems & text */
  color: string;
  /** Secondary / accent color */
  accentColor?: string;
  /** Emblem identifier when kind === 'emblem' */
  emblemId?: EmblemId;
  /** Original uploaded data URL when kind === 'image' */
  imageDataUrl?: string;
  /** Processed (bg-removed) data URL when bgRemovalEnabled */
  processedImageDataUrl?: string;
  /** Background removal toggle for uploaded images */
  removeBg?: boolean;
  /** Color distance tolerance (5 to 120) */
  removeBgTolerance?: number;
  /** Text payload when kind === 'text' */
  text?: string;
  fontFamily?: DecalFontFamily;
  outlineColor?: string;
  outlineWidth?: number;
  letterSpacing?: number;
  /** Full 3D spatial transform for Blender-style gizmo + DecalGeometry projection */
  position3D?: [number, number, number];
  /** Euler XYZ rotation in radians */
  rotation3D?: [number, number, number];
  /** Independent [width, height, depth] world dimensions in meters */
  scale3D?: [number, number, number];
  /** Projection volume depth to keep decal clinging to curved cloth without clipping */
  decalDepth?: number;
  /** Configurable outward surface offset in meters (prevents embedding or floating) */
  surfaceOffset?: number;
  /** Target texture resolution for this logo/decal */
  textureResolution?: TextureResolution;
  /** Lock gizmo translation onto garment surface */
  snapToSurface?: boolean;
}

export interface PartMaterialConfig {
  color: string;
  materialType: FabricMaterialType;
  roughness: number;
  metalness: number;
  normalScale: number;
  bumpScale?: number;
  aoIntensity?: number;
  textureScale: number;
  uvTilingX?: number;
  uvTilingY?: number;
  opacity: number;
  pattern: PatternType;
  patternColor: string;
  customAlbedoUrl?: string;
  customNormalUrl?: string;
  customRoughnessUrl?: string;
  /** When true on an imported GLB slot, keep original GLB maps and only tint/adjust PBR */
  preserveOriginalTextures?: boolean;
}

export interface CustomMaterialPreset {
  id: string;
  name: string;
  createdAt: string;
  config: PartMaterialConfig;
}

export interface GarmentTailoring {
  width: number; // 0.78 - 1.28
  length: number; // 0.75 - 1.28
  sleeveLength: number; // 0.0 (sleeveless) - 1.25 (extended)
  sleeveVolume: number; // 0.75 - 1.35
  collarStyle: CollarStyle;
  collarScale: number; // 0.7 - 1.35
  ribThickness: number; // 0.6 - 1.5
  pocketStyle: PocketStyle;
  closureStyle: ClosureStyle;
  showButtons: boolean;
  showStitching: boolean;
  showStripes: boolean;
  showDrawstrings: boolean;
  showInnerLayer: boolean;
  showShoulderAccent: boolean;
  upperStyle?: UpperGarmentStyle;
  hatStyle?: 'cap' | 'bucket' | 'beanie';
  pantsStyle?: 'cargo' | 'jeans' | 'joggers';
  accessorySubtype?: AccessorySubtype;
}

export interface GarmentEffects {
  rimGlowIntensity: number; // 0 - 2
  rimGlowColor: string;
  iridescence: number; // 0 - 1
  emissiveTrim: number; // 0 - 2
  emissiveTrimColor: string;
  levitate: boolean;
  autoRotate: boolean;
  autoRotateSpeed: number; // 0.2 - 3
}

export type LightingPresetId =
  | 'neonViolet'
  | 'studioDaylight'
  | 'cyberDual'
  | 'warmEditorial'
  | 'obsidianNoir';

export interface ViewportSettings {
  lightingPreset: LightingPresetId;
  keyIntensity: number;
  rimIntensity: number;
  rimColor: string;
  ambientIntensity: number;
  exposure: number;
  showGrid: boolean;
  wireframe: boolean;
  showPedestal: boolean;
  clayPreview: boolean;
  textureResolution: TextureResolution;
}

export interface ImportedMeshSlotInfo {
  meshId: string;
  meshName: string;
  materialName: string;
  hasUVs: boolean;
  hasBaseMap: boolean;
  hasNormalMap: boolean;
  hasRoughnessMap: boolean;
  originalColor: string;
  geometryGroupIndex?: number;
  isSegmentedRegion?: boolean;
}

export interface ImportedGlbInspection {
  meshCount: number;
  triangleCount: number;
  hasAnyUVs: boolean;
  missingUVMeshes: string[];
  missingTextureMaterials: string[];
  slots: ImportedMeshSlotInfo[];
  isAutoSegmentedSingleMesh?: boolean;
}

export interface GarmentDesignState {
  id: string;
  name: string;
  category: GarmentCategory;
  parts: GarmentPartsMap;
  tailoring: GarmentTailoring;
  decals: DecalLayer[];
  effects: GarmentEffects;
  customGlbName?: string;
  customGlbAssetId?: string;
  customGlbStorageId?: string;
  customGlbPosition?: [number, number, number];
  customGlbScale?: number;
  customGlbScaleXYZ?: [number, number, number];
  customGlbRotation?: [number, number, number];
  keepOriginalMaterials?: boolean;
  importedPartOverrides?: Record<string, PartMaterialConfig>;
}

export interface StoredClothingAsset {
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

export interface AuthStatus {
  isAdmin: boolean;
  needsSetup: boolean;
  usesEnvPasscode: boolean;
}

export interface SavedDesign {
  id: string;
  name: string;
  category: GarmentCategory;
  createdAt: string;
  updatedAt: string;
  thumbnailDataUrl: string;
  state: GarmentDesignState;
  published?: boolean;
}

export interface MarketplaceItem {
  id: string;
  title: string;
  creator: string;
  category: GarmentCategory;
  priceGems: number; // 0 = free
  downloads: number;
  likes: number;
  description: string;
  preset: GarmentDesignState;
  featured?: boolean;
}

export interface UserProfile {
  displayName: string;
  handle: string;
  bio: string;
  gems: number;
  exportedCount: number;
  unlockedIds: string[];
  defaultExportFormat: 'glb' | 'gltf';
  embedTextures: boolean;
}

export type CameraAngleId = 'hero' | 'front' | 'back' | 'left' | 'right' | 'top';
