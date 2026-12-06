import React, { useMemo, useState } from 'react';
import { Download, Eye, Loader2, Pencil, Search, Sparkles } from 'lucide-react';
import { CATEGORY_LABELS, GARMENT_PRESETS } from '../../data/presets';
import { exportPresetTemplateToGLB } from '../../utils/assetApi';
import { renderGarmentThumbnail } from '../../utils/thumbnails';
import type { GarmentCategory, GarmentDesignState } from '../../types/studio';

interface TemplatesPageProps {
  onSelectTemplate: (preset: GarmentDesignState) => void;
  onPreviewTemplate: (preset: GarmentDesignState) => void;
  onNotify: (msg: string, tone?: 'success' | 'info' | 'error') => void;
}

export const TemplatesPage: React.FC<TemplatesPageProps> = ({
  onSelectTemplate,
  onPreviewTemplate,
  onNotify,
}) => {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<GarmentCategory | 'all'>('all');
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return GARMENT_PRESETS.filter((p) => {
      if (category !== 'all' && p.category !== category) return false;
      if (q && !`${p.name} ${p.category} ${p.parts.body.materialType}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [category, query]);

  const handleDownloadGlb = async (preset: GarmentDesignState) => {
    setDownloadingId(preset.id);
    try {
      const res = await exportPresetTemplateToGLB(preset);
      onNotify(`Downloaded template GLB: ${res.filename}`, 'success');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Failed to convert template to GLB.',
        'error',
      );
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <div className="studio-scroll flex-1 overflow-y-auto bg-[#0B0915] px-6 py-8 lg:px-12">
      <div className="mx-auto max-w-[1280px] space-y-6">
        {/* Header */}
        <div className="rounded-3xl border border-[#782BFF]/30 bg-gradient-to-br from-[#18122B] via-[#110D20] to-[#0B0915] p-6 lg:p-8">
          <div className="inline-flex items-center gap-1.5 rounded-lg border border-[#9B5CFF]/40 bg-[#782BFF]/20 px-2.5 py-1 text-[11px] font-semibold text-[#DEC9FF]">
            <Sparkles className="h-3.5 w-3.5" /> Procedural Clothing Templates
          </div>
          <h1 className="mt-2 font-display text-2xl font-bold text-white lg:text-3xl">
            Studio Garment Templates
          </h1>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-300">
            Customizable parametric clothing templates created by the studio system—separate from uploaded GLB assets. Preview in 3D, edit tailoring, materials &amp; decals, or convert any template directly into a downloadable GLB file.
          </p>
        </div>

        {/* Search & Categories */}
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search hoodies, jackets, pants..."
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
              All ({GARMENT_PRESETS.length})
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

        {/* Template Grid */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filtered.map((preset) => {
            const thumb = renderGarmentThumbnail(preset);
            const busy = downloadingId === preset.id;
            return (
              <article
                key={preset.id}
                className="group flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#141024] transition-all hover:border-[#A855F7]/70"
              >
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#19142E]">
                  <img
                    src={thumb}
                    alt={preset.name}
                    className="h-full w-full object-contain p-2 transition-transform duration-200 group-hover:scale-105"
                  />
                  <span className="absolute left-2.5 top-2.5 rounded-lg border border-white/15 bg-[#120E20]/85 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-300">
                    Template
                  </span>
                  <button
                    type="button"
                    onClick={() => onPreviewTemplate(preset)}
                    title="Preview Template in 3D"
                    className="absolute right-2.5 top-2.5 flex h-8 items-center gap-1 rounded-xl border border-white/15 bg-[#120E20]/90 px-2.5 text-[11px] font-semibold text-white transition-colors hover:border-[#A855F7] hover:bg-[#782BFF]"
                  >
                    <Eye className="h-3.5 w-3.5" /> 3D
                  </button>
                </div>

                <div className="flex flex-1 flex-col justify-between p-4">
                  <div>
                    <h3 className="truncate font-display text-sm font-bold text-white">
                      {preset.name}
                    </h3>
                    <p className="mt-0.5 text-[11px] capitalize text-slate-400">
                      {preset.category} · {preset.parts.body.materialType} ·{' '}
                      {preset.decals.filter((d) => d.visible).length} decal
                      {preset.decals.filter((d) => d.visible).length === 1 ? '' : 's'}
                    </p>
                  </div>

                  <div className="mt-4 flex items-center gap-2 border-t border-white/[0.06] pt-3">
                    <button
                      type="button"
                      onClick={() => onSelectTemplate(preset)}
                      className="studio-btn-primary inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-1.5 text-[11.5px] font-semibold text-white"
                    >
                      <Pencil className="h-3.5 w-3.5" /> Customize
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDownloadGlb(preset)}
                      title="Convert Template & Download as .GLB"
                      className="inline-flex h-8 items-center gap-1 rounded-xl border border-white/12 bg-[#1B1630] px-2.5 text-[11px] font-semibold text-slate-200 hover:border-[#A855F7] hover:text-white disabled:opacity-50"
                    >
                      {busy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Download className="h-3.5 w-3.5" />
                      )}
                      <span>GLB</span>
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
