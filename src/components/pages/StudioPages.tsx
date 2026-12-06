import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  Download,
  FolderOpen,
  Gem,
  Heart,
  Layers,
  Lock,
  Plus,
  Scissors,
  Search,
  Share2,
  ShieldCheck,
  Shirt,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  CATEGORY_LABELS,
  GARMENT_PRESETS,
  MARKETPLACE_ITEMS,
  createBlankTemplate,
} from '../../data/presets';
import { renderGarmentThumbnail } from '../../utils/thumbnails';
import type {
  GarmentCategory,
  GarmentDesignState,
  MarketplaceItem,
  SavedDesign,
  UserProfile,
} from '../../types/studio';

/* -------------------------------------------------------------------------- */
/* HOME VIEW                                                                  */
/* -------------------------------------------------------------------------- */
interface HomeViewProps {
  savedDesigns: SavedDesign[];
  onLaunchEditor: (preset?: GarmentDesignState, openCreator?: boolean) => void;
  onGoToPage: (page: 'designs' | 'marketplace') => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  savedDesigns,
  onLaunchEditor,
  onGoToPage,
}) => {
  const heroShowcase = useMemo(() => GARMENT_PRESETS.slice(4, 8), []);
  const categories = Object.keys(CATEGORY_LABELS) as GarmentCategory[];

  return (
    <div className="studio-scroll flex-1 overflow-y-auto bg-[#0B0915] px-6 py-10 lg:px-12">
      <div className="mx-auto max-w-[1240px] space-y-12">
        {/* Hero Split */}
        <section className="relative overflow-hidden rounded-3xl border border-[#782BFF]/30 bg-gradient-to-br from-[#19132E] via-[#120E22] to-[#0B0915] p-8 lg:p-12">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-[#782BFF]/25 blur-3xl"
          />
          <div className="relative grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
            <div className="space-y-5 lg:col-span-6">
              <p className="text-xs font-semibold tracking-wide text-[#C084FC]">
                Real-Time WebGL Apparel Studio · GLB &amp; GLTF Export
              </p>
              <h1
                className="font-display text-4xl font-extrabold leading-[1.08] tracking-tight text-white lg:text-5xl"
                style={{ textWrap: 'balance' }}
              >
                Design &amp; tailor standalone 3D clothing in your browser.
              </h1>
              <p className="max-w-lg text-[15px] leading-relaxed text-slate-300">
                Sculpt hoodies, varsity jackets, oversized tees, cargo pants, sneakers, hats, and
                accessories. Paint individual parts, switch 9 physical fabric weaves, place custom
                uploaded logos with instant background removal, and export production-ready 3D
                models.
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => onLaunchEditor()}
                  className="studio-btn-primary inline-flex items-center gap-2 rounded-2xl px-6 py-3.5 text-sm font-semibold text-white transition-transform active:scale-[0.98]"
                >
                  <Shirt className="h-4 w-4" />
                  <span>Open 3D Editor</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onLaunchEditor(createBlankTemplate('hoodie'), true)}
                  className="inline-flex items-center gap-2 rounded-2xl border border-white/15 bg-[#1C1732] px-5 py-3.5 text-sm font-semibold text-slate-100 transition-colors hover:border-[#A855F7] hover:bg-[#241E40]"
                >
                  <Scissors className="h-4 w-4 text-[#C084FC]" />
                  <span>Create from Scratch</span>
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-2 text-xs text-slate-400">
                <span>
                  <strong className="font-mono-num text-white">9</strong> garment categories
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  <strong className="font-mono-num text-white">9</strong> PBR fabric weaves
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  <strong className="font-mono-num text-white">{savedDesigns.length}</strong> saved
                  project{savedDesigns.length === 1 ? '' : 's'}
                </span>
              </div>
            </div>

            {/* 2x2 Featured Interactive Preset Jump Grid */}
            <div className="grid grid-cols-2 gap-3.5 lg:col-span-6">
              {heroShowcase.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onLaunchEditor(preset)}
                  className="group flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#151126] p-3 text-left transition-all hover:border-[#A855F7] hover:shadow-[0_0_24px_rgba(120,43,255,0.28)]"
                >
                  <div className="aspect-[4/3] w-full overflow-hidden rounded-xl bg-[#1A1530]">
                    <img
                      src={renderGarmentThumbnail(preset)}
                      alt={preset.name}
                      className="h-full w-full object-contain transition-transform duration-200 group-hover:scale-105"
                    />
                  </div>
                  <div className="mt-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-display text-sm font-bold text-white">
                        {preset.name}
                      </p>
                      <p className="text-[11px] text-slate-400 capitalize">
                        {preset.category} · {preset.parts.body.materialType}
                      </p>
                    </div>
                    <ArrowRight className="h-4 w-4 shrink-0 text-slate-500 transition-colors group-hover:text-[#C084FC]" />
                  </div>
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Browse by 3D Clothing Category */}
        <section className="space-y-4">
          <div className="flex items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-xl font-bold text-white">
                Start with a 3D Clothing Template
              </h2>
              <p className="text-xs text-slate-400">
                Every model renders as an isolated, interactive 3D garment with editable parts.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onGoToPage('marketplace')}
              className="text-xs font-semibold text-[#C084FC] hover:text-white whitespace-nowrap"
            >
              Browse Marketplace →
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {categories.map((cat) => {
              const sample = GARMENT_PRESETS.find((p) => p.category === cat) ?? GARMENT_PRESETS[0];
              const count = GARMENT_PRESETS.filter((p) => p.category === cat).length;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => onLaunchEditor(sample)}
                  className="group flex items-center gap-3 rounded-2xl border border-white/10 bg-[#141024] p-2.5 text-left transition-all hover:border-[#9B5CFF]/70 hover:bg-[#1B1631]"
                >
                  <img
                    src={renderGarmentThumbnail(sample)}
                    alt={CATEGORY_LABELS[cat]}
                    className="h-14 w-14 shrink-0 rounded-xl object-cover"
                  />
                  <div className="min-w-0">
                    <p className="truncate font-display text-sm font-bold text-white">
                      {CATEGORY_LABELS[cat]}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {count} preset{count === 1 ? '' : 's'}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Studio Capabilities */}
        <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {[
            {
              icon: Scissors,
              title: 'Parametric Tailoring',
              body: 'Adjust torso fit, length, sleeve reach and volume, hoods, collars, pockets, zippers, snap buttons, and contrast topstitching live.',
            },
            {
              icon: Layers,
              title: 'Procedural PBR Fabrics',
              body: 'Switch across Cotton, Denim, Leather, Wool, Silk, Nylon, Polyester, Metal, and Rubber with generated normal and roughness maps.',
            },
            {
              icon: Sparkles,
              title: 'Custom Logos & Export',
              body: 'Upload PNG/JPG/WEBP artwork, strip solid backgrounds automatically, add custom typography, and download packed .GLB or .GLTF files.',
            },
          ].map(({ icon: Icon, title, body }) => (
            <div
              key={title}
              className="rounded-2xl border border-white/10 bg-[#141024] p-5"
            >
              <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-[#782BFF]/20 text-[#C084FC]">
                <Icon className="h-5 w-5" />
              </div>
              <h3 className="font-display text-base font-bold text-white">{title}</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-400">{body}</p>
            </div>
          ))}
        </section>

        {/* Recent Saved Designs */}
        {savedDesigns.length > 0 && (
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xl font-bold text-white">Recent Studio Saves</h2>
              <button
                type="button"
                onClick={() => onGoToPage('designs')}
                className="text-xs font-semibold text-[#C084FC] hover:text-white"
              >
                View All ({savedDesigns.length}) →
              </button>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {savedDesigns.slice(0, 4).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onLaunchEditor(item.state)}
                  className="group overflow-hidden rounded-2xl border border-white/10 bg-[#141024] text-left transition-all hover:border-[#A855F7]"
                >
                  <div className="aspect-[4/3] w-full bg-[#19142E]">
                    <img
                      src={item.thumbnailDataUrl || renderGarmentThumbnail(item.state)}
                      alt={item.name}
                      className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                    />
                  </div>
                  <div className="p-3.5">
                    <p className="truncate font-display text-sm font-bold text-white">{item.name}</p>
                    <p className="mt-0.5 text-[11px] text-slate-400 capitalize">
                      {item.category} · Updated {new Date(item.updatedAt).toLocaleDateString()}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* MY DESIGNS VIEW                                                            */
/* -------------------------------------------------------------------------- */
interface MyDesignsViewProps {
  designs: SavedDesign[];
  onOpenDesign: (design: SavedDesign) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  onTogglePublish: (id: string) => void;
  onExportJson: (design: SavedDesign) => void;
  onImportJson: (file: File) => void;
  onNewDesign: () => void;
}

export const MyDesignsView: React.FC<MyDesignsViewProps> = ({
  designs,
  onOpenDesign,
  onDuplicate,
  onDelete,
  onTogglePublish,
  onExportJson,
  onImportJson,
  onNewDesign,
}) => {
  const [query, setQuery] = useState('');
  const [catFilter, setCatFilter] = useState<GarmentCategory | 'all'>('all');
  const importRef = useRef<HTMLInputElement | null>(null);

  const visible = useMemo(() => {
    return designs.filter((d) => {
      if (catFilter !== 'all' && d.category !== catFilter) return false;
      if (query.trim() && !d.name.toLowerCase().includes(query.trim().toLowerCase())) return false;
      return true;
    });
  }, [designs, query, catFilter]);

  return (
    <div className="studio-scroll flex-1 overflow-y-auto bg-[#0B0915] px-6 py-8 lg:px-12">
      <input
        ref={importRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onImportJson(f);
          e.target.value = '';
        }}
      />
      <div className="mx-auto max-w-[1240px] space-y-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h1 className="font-display text-2xl font-bold text-white">My Designs</h1>
            <p className="mt-1 text-xs text-slate-400">
              {designs.length} saved 3D project{designs.length === 1 ? '' : 's'} stored locally in
              your browser
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => importRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/12 bg-[#181429] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-[#A855F7] hover:text-white"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Import JSON</span>
            </button>
            <button
              type="button"
              onClick={onNewDesign}
              className="studio-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New Clothing</span>
            </button>
          </div>
        </div>

        {/* Search & Filter Row */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search saved designs..."
              className="w-full rounded-xl border border-white/12 bg-[#141024] py-2 pl-9 pr-3 text-xs text-white outline-none focus:border-[#A855F7]"
            />
          </div>
          <div className="flex items-center gap-1 overflow-x-auto pb-1">
            {(['all', 'jacket', 'hoodie', 'tshirt', 'pants', 'shorts', 'shoes', 'hat', 'gloves', 'accessory'] as const).map(
              (c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCatFilter(c)}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    catFilter === c
                      ? 'bg-[#782BFF] text-white'
                      : 'text-slate-400 hover:bg-white/[0.06] hover:text-white'
                  }`}
                >
                  {c === 'all' ? 'All' : CATEGORY_LABELS[c]}
                </button>
              ),
            )}
          </div>
        </div>

        {visible.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-white/15 bg-[#120E20] px-6 py-16 text-center">
            <FolderOpen className="h-10 w-10 text-[#9B5CFF]" />
            <p className="mt-3 font-display text-base font-bold text-white">No designs found</p>
            <p className="mt-1 max-w-sm text-xs text-slate-400">
              Click Apply Changes inside the 3D Editor to capture a live render and save your
              custom garment here.
            </p>
            <button
              type="button"
              onClick={onNewDesign}
              className="studio-btn-primary mt-5 rounded-xl px-5 py-2.5 text-xs font-semibold text-white"
            >
              Start Creating
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {visible.map((item) => (
              <article
                key={item.id}
                className="flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#141024] transition-all hover:border-[#9B5CFF]/60"
              >
                <button
                  type="button"
                  onClick={() => onOpenDesign(item)}
                  className="group relative aspect-[4/3] w-full overflow-hidden bg-[#18132B]"
                >
                  <img
                    src={item.thumbnailDataUrl || renderGarmentThumbnail(item.state)}
                    alt={item.name}
                    className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                  />
                </button>
                <div className="flex flex-1 flex-col justify-between p-4">
                  <div>
                    <h3 className="truncate font-display text-sm font-bold text-white">
                      {item.name}
                    </h3>
                    <p className="mt-1 text-[11px] text-slate-400 capitalize">
                      {item.category} · {item.state.parts.body.materialType} ·{' '}
                      {item.state.decals.filter((d) => d.visible).length} decals
                      {item.published ? ' · Listed' : ''}
                    </p>
                  </div>
                  <div className="mt-4 flex items-center justify-between gap-1.5 border-t border-white/[0.06] pt-3">
                    <button
                      type="button"
                      onClick={() => onOpenDesign(item)}
                      className="studio-btn-primary rounded-lg px-3 py-1.5 text-[11px] font-semibold text-white"
                    >
                      Open
                    </button>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        title={item.published ? 'Listed in Marketplace' : 'Publish to Marketplace'}
                        onClick={() => onTogglePublish(item.id)}
                        className={`rounded-lg p-1.5 transition-colors ${
                          item.published
                            ? 'bg-[#782BFF]/30 text-[#DEC9FF]'
                            : 'text-slate-400 hover:bg-white/10 hover:text-white'
                        }`}
                      >
                        <Share2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Download project JSON"
                        onClick={() => onExportJson(item)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Duplicate design"
                        onClick={() => onDuplicate(item.id)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Delete design"
                        onClick={() => onDelete(item.id)}
                        className="rounded-lg p-1.5 text-rose-400/80 hover:bg-rose-500/20 hover:text-rose-200"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* MARKETPLACE VIEW                                                           */
/* -------------------------------------------------------------------------- */
interface MarketplaceViewProps {
  profile: UserProfile;
  userPublishedItems: MarketplaceItem[];
  likedIds: string[];
  onToggleLike: (id: string) => void;
  onUnlockOrLoad: (item: MarketplaceItem) => void;
}

export const MarketplaceView: React.FC<MarketplaceViewProps> = ({
  profile,
  userPublishedItems,
  likedIds,
  onToggleLike,
  onUnlockOrLoad,
}) => {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<GarmentCategory | 'all'>('all');
  const [priceFilter, setPriceFilter] = useState<'all' | 'free' | 'unlocked'>('all');

  const allItems = useMemo(
    () => [...userPublishedItems, ...MARKETPLACE_ITEMS],
    [userPublishedItems],
  );

  const filtered = useMemo(() => {
    return allItems.filter((item) => {
      if (category !== 'all' && item.category !== category) return false;
      const owned = item.priceGems === 0 || profile.unlockedIds.includes(item.id);
      if (priceFilter === 'free' && item.priceGems > 0) return false;
      if (priceFilter === 'unlocked' && !owned) return false;
      if (
        query.trim() &&
        !`${item.title} ${item.creator} ${item.description}`
          .toLowerCase()
          .includes(query.trim().toLowerCase())
      ) {
        return false;
      }
      return true;
    });
  }, [allItems, category, priceFilter, query, profile.unlockedIds]);

  return (
    <div className="studio-scroll flex-1 overflow-y-auto bg-[#0B0915] px-6 py-8 lg:px-12">
      <div className="mx-auto max-w-[1240px] space-y-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h1 className="font-display text-2xl font-bold text-white">3D Outfit Marketplace</h1>
            <p className="mt-1 text-xs text-slate-400">
              Curated 3D clothing blueprints ready to load, customize, and export as GLB or GLTF
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-300">
            <Gem className="h-4 w-4 text-[#B77CFF]" />
            <span className="font-mono-num font-bold text-white">
              {profile.gems.toLocaleString()}
            </span>
            <span className="text-slate-400">demo studio credits</span>
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-1 flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search jackets, hoodies, creators..."
                className="w-full rounded-xl border border-white/12 bg-[#141024] py-2 pl-9 pr-3 text-xs text-white outline-none focus:border-[#A855F7]"
              />
            </div>
            <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-[#141024] p-1">
              {(['all', 'free', 'unlocked'] as const).map((pf) => (
                <button
                  key={pf}
                  type="button"
                  onClick={() => setPriceFilter(pf)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold capitalize transition-colors ${
                    priceFilter === pf
                      ? 'bg-[#782BFF] text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {pf}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-1 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setCategory('all')}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                category === 'all'
                  ? 'bg-[#782BFF]/30 text-white border border-[#9B5CFF]/60'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              All
            </button>
            {(Object.keys(CATEGORY_LABELS) as GarmentCategory[]).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  category === cat
                    ? 'bg-[#782BFF]/30 text-white border border-[#9B5CFF]/60'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {CATEGORY_LABELS[cat]}
              </button>
            ))}
          </div>
        </div>

        {/* Grid */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filtered.map((item) => {
            const isOwned = item.priceGems === 0 || profile.unlockedIds.includes(item.id);
            const isLiked = likedIds.includes(item.id);
            return (
              <article
                key={item.id}
                className="flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#141024] transition-all hover:border-[#A855F7]/70"
              >
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#19142E]">
                  <img
                    src={renderGarmentThumbnail(item.preset)}
                    alt={item.title}
                    className="h-full w-full object-contain p-2 transition-transform duration-200 hover:scale-105"
                  />
                  <button
                    type="button"
                    aria-label={isLiked ? 'Unlike item' : 'Like item'}
                    onClick={() => onToggleLike(item.id)}
                    className={`absolute right-2.5 top-2.5 flex h-8 w-8 items-center justify-center rounded-full border transition-colors ${
                      isLiked
                        ? 'border-rose-400/50 bg-rose-500/20 text-rose-300'
                        : 'border-white/12 bg-[#120E20]/85 text-slate-300 hover:text-white'
                    }`}
                  >
                    <Heart className={`h-3.5 w-3.5 ${isLiked ? 'fill-current' : ''}`} />
                  </button>
                </div>

                <div className="flex flex-1 flex-col justify-between p-4">
                  <div>
                    <h3 className="truncate font-display text-sm font-bold text-white">
                      {item.title}
                    </h3>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      {item.creator} · <span className="capitalize">{item.category}</span> ·{' '}
                      <span className="font-mono-num">
                        {(item.likes + (isLiked ? 1 : 0)).toLocaleString()}
                      </span>{' '}
                      likes
                    </p>
                    <p className="mt-2 line-clamp-2 text-[11.5px] leading-relaxed text-slate-300/85">
                      {item.description}
                    </p>
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-white/[0.06] pt-3">
                    <span className="font-mono-num flex items-center gap-1 text-xs font-bold text-white">
                      {item.priceGems === 0 ? (
                        <span className="text-emerald-300">Free</span>
                      ) : isOwned ? (
                        <span className="inline-flex items-center gap-1 text-[#C4B5FD]">
                          <Check className="h-3.5 w-3.5" /> Owned
                        </span>
                      ) : (
                        <>
                          <Gem className="h-3.5 w-3.5 text-[#B77CFF]" />
                          {item.priceGems}
                        </>
                      )}
                    </span>

                    <button
                      type="button"
                      onClick={() => onUnlockOrLoad(item)}
                      className={`rounded-xl px-3.5 py-1.5 text-[11.5px] font-semibold transition-all ${
                        isOwned
                          ? 'studio-btn-primary text-white'
                          : 'border border-[#9B5CFF]/60 bg-[#782BFF]/20 text-white hover:bg-[#782BFF]'
                      }`}
                    >
                      {isOwned ? 'Load in 3D' : 'Unlock & Edit'}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* PROFILE VIEW                                                               */
/* -------------------------------------------------------------------------- */
interface ProfileViewProps {
  profile: UserProfile;
  savedCount: number;
  isAdmin?: boolean;
  onOpenAdminAuth?: () => void;
  onOpenPrivateUpload?: () => void;
  onLogoutAdmin?: () => void;
  onUpdateProfile: (patch: Partial<UserProfile>) => void;
  onAddGems: () => void;
  onResetWorkspace: () => void;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  profile,
  savedCount,
  isAdmin,
  onOpenAdminAuth,
  onOpenPrivateUpload,
  onLogoutAdmin,
  onUpdateProfile,
  onAddGems,
  onResetWorkspace,
}) => {
  const initials = profile.displayName
    .split(' ')
    .map((s) => s[0])
    .join('')
    .slice(0, 2)
    .toUpperCase() || 'OS';

  return (
    <div className="studio-scroll flex-1 overflow-y-auto bg-[#0B0915] px-6 py-8 lg:px-12">
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="rounded-3xl border border-[#782BFF]/30 bg-[#141024] p-6 sm:p-8">
          <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
            <div className="flex items-center gap-4">
              <div
                className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl font-display text-xl font-extrabold text-white"
                style={{
                  background: 'linear-gradient(135deg, #6E24F5 0%, #A855F7 100%)',
                  boxShadow: '0 0 26px rgba(120,43,255,0.45)',
                }}
              >
                {initials}
              </div>
              <div>
                <h1 className="font-display text-xl font-bold text-white">{profile.displayName}</h1>
                <p className="text-xs text-[#C4B5FD]">{profile.handle}</p>
                <p className="mt-1 text-xs text-slate-400">{profile.bio}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onAddGems}
              className="studio-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white whitespace-nowrap"
            >
              <Gem className="h-3.5 w-3.5" />
              <span>+500 Demo Credits</span>
            </button>
          </div>

          <div className="mt-6 grid grid-cols-3 gap-3 border-t border-white/[0.08] pt-6">
            <div>
              <span className="text-[11px] text-slate-400">Saved Designs</span>
              <p className="font-mono-num mt-0.5 text-2xl font-bold text-white">{savedCount}</p>
            </div>
            <div>
              <span className="text-[11px] text-slate-400">3D Exports</span>
              <p className="font-mono-num mt-0.5 text-2xl font-bold text-white">
                {profile.exportedCount}
              </p>
            </div>
            <div>
              <span className="text-[11px] text-slate-400">Studio Credits</span>
              <p className="font-mono-num mt-0.5 text-2xl font-bold text-[#C4B5FD]">
                {profile.gems.toLocaleString()}
              </p>
            </div>
          </div>
        </div>

        {/* Editable Creator Identity & Export Preferences */}
        <div className="space-y-4 rounded-3xl border border-white/10 bg-[#141024] p-6">
          <h2 className="font-display text-base font-bold text-white">Creator Settings</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-300">
                Display Name
              </label>
              <input
                type="text"
                value={profile.displayName}
                onChange={(e) => onUpdateProfile({ displayName: e.target.value })}
                className="w-full rounded-xl border border-white/12 bg-[#0F0C1C] px-3 py-2 text-sm text-white outline-none focus:border-[#A855F7]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-300">Handle</label>
              <input
                type="text"
                value={profile.handle}
                onChange={(e) => onUpdateProfile({ handle: e.target.value })}
                className="w-full rounded-xl border border-white/12 bg-[#0F0C1C] px-3 py-2 text-sm text-white outline-none focus:border-[#A855F7]"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-300">Studio Bio</label>
            <input
              type="text"
              value={profile.bio}
              onChange={(e) => onUpdateProfile({ bio: e.target.value })}
              className="w-full rounded-xl border border-white/12 bg-[#0F0C1C] px-3 py-2 text-sm text-white outline-none focus:border-[#A855F7]"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 border-t border-white/[0.08] pt-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                Default 3D Export Format
              </label>
              <div className="flex gap-2">
                {(['glb', 'gltf'] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => onUpdateProfile({ defaultExportFormat: fmt })}
                    className={`flex-1 rounded-xl border py-2 text-xs font-semibold uppercase transition-colors ${
                      profile.defaultExportFormat === fmt
                        ? 'border-[#A855F7] bg-[#782BFF]/25 text-white'
                        : 'border-white/10 bg-[#19152B] text-slate-400'
                    }`}
                  >
                    .{fmt}
                  </button>
                ))}
              </div>
            </div>
            <label className="flex items-center justify-between rounded-xl border border-white/10 bg-[#0F0C1C] px-3.5 py-2.5">
              <div>
                <span className="block text-xs font-semibold text-white">Embed Textures</span>
                <span className="text-[11px] text-slate-400">Pack maps inside GLB/GLTF</span>
              </div>
              <input
                type="checkbox"
                checked={profile.embedTextures}
                onChange={(e) => onUpdateProfile({ embedTextures: e.target.checked })}
                className="h-4 w-4 accent-[#782BFF]"
              />
            </label>
          </div>
        </div>

        {/* Admin Panel Access */}
        {(onOpenAdminAuth || onOpenPrivateUpload) && (
          <div className="flex flex-col items-start justify-between gap-3 rounded-2xl border border-[#782BFF]/30 bg-[#141024] px-5 py-4 sm:flex-row sm:items-center">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#782BFF]/20 text-[#C084FC]">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xs font-semibold text-white">
                  {isAdmin ? 'Admin Panel (Unlocked)' : 'Admin Panel'}
                </p>
                <p className="text-[11px] text-slate-400">
                  {isAdmin
                    ? 'Private GLB upload drafts, 3D previews, Tayyor publishing, and asset deletion are unlocked.'
                    : 'Authenticate as administrator to access Private GLB Upload and publish assets with Tayyor.'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {isAdmin ? (
                <>
                  {onOpenPrivateUpload && (
                    <button
                      type="button"
                      onClick={onOpenPrivateUpload}
                      className="studio-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-white whitespace-nowrap"
                    >
                      <Lock className="h-3.5 w-3.5" /> Open Admin Panel
                    </button>
                  )}
                  {onLogoutAdmin && (
                    <button
                      type="button"
                      onClick={onLogoutAdmin}
                      className="rounded-xl border border-white/15 px-3.5 py-2 text-xs font-semibold text-slate-300 hover:text-white whitespace-nowrap"
                    >
                      Sign Out
                    </button>
                  )}
                </>
              ) : (
                onOpenAdminAuth && (
                  <button
                    type="button"
                    onClick={onOpenAdminAuth}
                    className="rounded-xl border border-[#9B5CFF]/50 bg-[#782BFF]/20 px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#782BFF]/40 whitespace-nowrap"
                  >
                    Admin Panel
                  </button>
                )
              )}
            </div>
          </div>
        )}

        {/* Local storage info */}
        <div className="flex flex-col items-start justify-between gap-3 rounded-2xl border border-white/10 bg-[#120E20] px-5 py-4 sm:flex-row sm:items-center">
          <div>
            <p className="text-xs font-semibold text-white">Local Browser Storage</p>
            <p className="text-[11px] text-slate-400">
              All designs, unlocked items, and preferences are saved automatically on this device.
            </p>
          </div>
          <button
            type="button"
            onClick={onResetWorkspace}
            className="rounded-xl border border-rose-500/35 bg-rose-500/12 px-3.5 py-2 text-xs font-semibold text-rose-200 transition-colors hover:bg-rose-500/25 whitespace-nowrap"
          >
            Reset Local Data
          </button>
        </div>
      </div>
    </div>
  );
};
