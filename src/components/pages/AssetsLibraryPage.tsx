import React, { useMemo, useState } from 'react';
import {
  Box,
  Download,
  Eye,
  Lock,
  Pencil,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { CATEGORY_LABELS, GARMENT_PRESETS } from '../../data/presets';
import { renderGarmentThumbnail } from '../../utils/thumbnails';
import { triggerUrlDownload } from '../../utils/assetApi';
import type { GarmentCategory, StoredClothingAsset } from '../../types/studio';

interface AssetsLibraryPageProps {
  assets: StoredClothingAsset[];
  loading: boolean;
  isAdmin: boolean;
  onPreviewAsset: (asset: StoredClothingAsset) => void;
  onOpenAssetInEditor: (asset: StoredClothingAsset) => void;
  onOpenPrivateUpload: () => void;
  onDeleteAsset: (asset: StoredClothingAsset) => Promise<void>;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const AssetsLibraryPage: React.FC<AssetsLibraryPageProps> = ({
  assets,
  loading,
  isAdmin,
  onPreviewAsset,
  onOpenAssetInEditor,
  onOpenPrivateUpload,
  onDeleteAsset,
}) => {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<GarmentCategory | 'all'>('all');
  const [deleteTarget, setDeleteTarget] = useState<StoredClothingAsset | null>(null);
  const [deleting, setDeleting] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return assets.filter((a) => {
      if (category !== 'all' && a.category !== category) return false;
      if (q && !`${a.name} ${a.filename} ${a.category}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [assets, category, query]);

  const getFallbackThumb = (cat: GarmentCategory) => {
    const match = GARMENT_PRESETS.find((p) => p.category === cat) ?? GARMENT_PRESETS[0];
    return renderGarmentThumbnail(match);
  };

  return (
    <div className="studio-scroll flex-1 overflow-y-auto bg-[#0B0915] px-6 py-8 lg:px-12">
      <div className="mx-auto max-w-[1280px] space-y-6">
        {/* Header Banner */}
        <div className="flex flex-col justify-between gap-4 rounded-3xl border border-[#782BFF]/30 bg-gradient-to-br from-[#19132E] via-[#120E22] to-[#0B0915] p-6 sm:flex-row sm:items-center lg:p-8">
          <div>
            <h1 className="font-display text-2xl font-bold text-white lg:text-3xl">
              3D Clothing Assets Library
            </h1>
            <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-slate-300">
              Browse ready-to-edit GLB garments published to the studio. Preview any model in 360°, customize PBR fabrics and surface decals in the 3D Editor, or download the raw GLB file.
            </p>
          </div>

          {isAdmin && (
            <button
              type="button"
              onClick={onOpenPrivateUpload}
              className="studio-btn-primary inline-flex shrink-0 items-center gap-2 rounded-2xl px-4 py-2.5 text-xs font-semibold text-white shadow-lg"
            >
              <Lock className="h-3.5 w-3.5" />
              <Upload className="h-3.5 w-3.5" />
              <span>Private GLB Upload</span>
            </button>
          )}
        </div>

        {/* Search & Categories */}
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search GLB clothing assets..."
              className="w-full rounded-xl border border-white/12 bg-[#141024] py-2 pl-9 pr-3 text-xs text-white outline-none focus:border-[#A855F7]"
            />
          </div>

          <div className="flex items-center gap-1 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setCategory('all')}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                category === 'all'
                  ? 'border border-[#9B5CFF]/60 bg-[#782BFF]/30 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              All ({assets.length})
            </button>
            {(Object.keys(CATEGORY_LABELS) as GarmentCategory[]).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  category === cat
                    ? 'border border-[#9B5CFF]/60 bg-[#782BFF]/30 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {CATEGORY_LABELS[cat]}
              </button>
            ))}
          </div>
        </div>

        {/* Asset Cards Grid */}
        {loading ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="h-72 animate-pulse rounded-2xl border border-white/10 bg-[#141024]"
              />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-3xl border border-white/10 bg-[#120E20] px-6 py-16 text-center">
            <Box className="h-11 w-11 text-[#9B5CFF]" />
            <p className="mt-3 font-display text-base font-bold text-white">
              No matching clothing assets found
            </p>
            <p className="mt-1 max-w-md text-xs text-slate-400">
              Try another category filter or search term.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {filtered.map((asset) => (
              <article
                key={asset.id}
                className="group flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#141024] transition-all hover:border-[#A855F7]/70"
              >
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#19142E]">
                  <img
                    src={asset.thumbnailUrl || getFallbackThumb(asset.category)}
                    alt={asset.name}
                    onError={(e) => {
                      e.currentTarget.src = getFallbackThumb(asset.category);
                    }}
                    className="h-full w-full object-contain p-2 transition-transform duration-200 group-hover:scale-105"
                  />

                  <span className="absolute left-2.5 top-2.5 rounded-lg border border-white/15 bg-[#120E20]/85 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#D8B4FE]">
                    {asset.format}
                  </span>

                  <button
                    type="button"
                    onClick={() => onPreviewAsset(asset)}
                    title="Preview 3D Model"
                    className="absolute right-2.5 top-2.5 flex h-8 items-center gap-1 rounded-xl border border-white/15 bg-[#120E20]/90 px-2.5 text-[11px] font-semibold text-white transition-colors hover:border-[#A855F7] hover:bg-[#782BFF]"
                  >
                    <Eye className="h-3.5 w-3.5" /> 3D
                  </button>
                </div>

                <div className="flex flex-1 flex-col justify-between p-4">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="truncate font-display text-sm font-bold text-white">
                        {asset.name}
                      </h3>
                    </div>
                    <p className="mt-0.5 text-[11px] capitalize text-slate-400">
                      {asset.category} · {formatBytes(asset.fileSize)}
                    </p>
                    <p className="mt-1.5 text-[10.5px] text-slate-400">
                      {asset.meshCount} mesh{asset.meshCount === 1 ? '' : 'es'} ·{' '}
                      {asset.triangleCount.toLocaleString()} tris
                    </p>
                  </div>

                  <div className="mt-4 flex items-center gap-2 border-t border-white/[0.06] pt-3">
                    <button
                      type="button"
                      onClick={() => onOpenAssetInEditor(asset)}
                      className="studio-btn-primary inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-1.5 text-[11.5px] font-semibold text-white"
                    >
                      <Pencil className="h-3.5 w-3.5" /> Edit in 3D
                    </button>

                    <button
                      type="button"
                      title="Download GLB"
                      onClick={() => triggerUrlDownload(asset.modelUrl, asset.filename)}
                      className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/12 bg-[#1B1630] text-slate-200 hover:border-[#A855F7] hover:text-white"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </button>

                    {isAdmin && (
                      <button
                        type="button"
                        title="Delete clothing asset (Admin)"
                        onClick={() => setDeleteTarget(asset)}
                        className="flex h-8 w-8 items-center justify-center rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/25"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      {/* Admin Delete Confirmation Dialog */}
      {isAdmin && deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-3xl border border-rose-500/40 bg-[#140F22] p-6 shadow-2xl">
            <h3 className="font-display text-base font-bold text-white">Delete Clothing Asset?</h3>
            <p className="mt-2 text-xs leading-relaxed text-slate-300">
              Permanently remove <strong className="text-white">{deleteTarget.name}</strong> ({deleteTarget.filename}) from the Clothing Assets library and server storage?
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="rounded-xl border border-white/15 px-4 py-2 text-xs font-semibold text-slate-300 hover:text-white"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={async () => {
                  setDeleting(true);
                  try {
                    await onDeleteAsset(deleteTarget);
                    setDeleteTarget(null);
                  } finally {
                    setDeleting(false);
                  }
                }}
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
              >
                {deleting ? 'Deleting...' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
