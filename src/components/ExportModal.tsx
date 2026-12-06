import React, { useEffect, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Download,
  FileCode2,
  FileJson,
  Package,
  Sparkles,
  X,
} from 'lucide-react';
import { formatBytes } from '../three/gltfIO';
import type { GarmentDesignState, TextureResolution } from '../types/studio';

interface ExportModalProps {
  open: boolean;
  design: GarmentDesignState;
  defaultFormat: 'glb' | 'gltf';
  defaultEmbed: boolean;
  onClose: () => void;
  onExportGLTF: (
    format: 'glb' | 'gltf',
    filename: string,
    embedImages: boolean,
    maxTextureSize: TextureResolution,
  ) => Promise<{ sizeBytes: number; filename: string }>;
  onDownloadSnapshot: (filename: string, highRes4K?: boolean) => void;
  onExportProjectJson: () => void;
}

const EXPORT_RES_OPTIONS: { value: TextureResolution; label: string }[] = [
  { value: 1024, label: '1K (Fast)' },
  { value: 2048, label: '2K (Studio)' },
  { value: 4096, label: '4K (Ultra)' },
];

export const ExportModal: React.FC<ExportModalProps> = ({
  open,
  design,
  defaultFormat,
  defaultEmbed,
  onClose,
  onExportGLTF,
  onDownloadSnapshot,
  onExportProjectJson,
}) => {
  const [format, setFormat] = useState<'glb' | 'gltf'>(defaultFormat);
  const [filename, setFilename] = useState(
    design.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'outfit-design',
  );
  const [embedImages, setEmbedImages] = useState(defaultEmbed);
  const [maxTexSize, setMaxTexSize] = useState<TextureResolution>(4096);
  const [exporting, setExporting] = useState(false);
  const [lastExport, setLastExport] = useState<{ sizeBytes: number; filename: string } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setFilename(
        design.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') ||
          'outfit-design',
      );
      setFormat(defaultFormat);
      setEmbedImages(defaultEmbed);
      setLastExport(null);
      setErrorMsg(null);
    }
  }, [open, design.name, defaultFormat, defaultEmbed]);

  if (!open) return null;

  const visibleDecals = design.decals.filter((d) => d.visible).length;

  const handleRunExport = async () => {
    setExporting(true);
    setErrorMsg(null);
    try {
      const res = await onExportGLTF(format, filename, embedImages, maxTexSize);
      setLastExport(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      onClick={onClose}
    >
      <div
        className="studio-panel-surface w-full max-w-md rounded-2xl p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-bold text-white">Export 3D Clothing Model</h2>
            <p className="mt-0.5 text-xs text-slate-400">
              {design.name} · {design.category} · {visibleDecals} active decal
              {visibleDecals === 1 ? '' : 's'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close export modal"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* File Name */}
        <div className="mt-5">
          <label className="mb-1.5 block text-xs font-semibold text-slate-300">
            Output Filename
          </label>
          <div className="flex items-center overflow-hidden rounded-xl border border-white/12 bg-[#0F0C1C] focus-within:border-[#A855F7]">
            <input
              type="text"
              value={filename}
              onChange={(e) => setFilename(e.target.value)}
              className="w-full bg-transparent px-3 py-2.5 text-sm text-white outline-none"
              placeholder="my-3d-hoodie"
            />
            <span className="font-mono-num shrink-0 border-l border-white/10 px-3 py-2.5 text-xs text-[#C4B5FD]">
              .{format}
            </span>
          </div>
        </div>

        {/* Format Selection */}
        <div className="mt-4">
          <span className="mb-1.5 block text-xs font-semibold text-slate-300">3D Format</span>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setFormat('glb')}
              className={`flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition-all ${
                format === 'glb'
                  ? 'border-[#A855F7] bg-[#782BFF]/20 text-white'
                  : 'border-white/10 bg-[#141024] text-slate-300 hover:border-white/25'
              }`}
            >
              <div className="flex items-center gap-1.5 text-xs font-bold">
                <Package className="h-4 w-4 text-[#C084FC]" />
                <span>GLB (Binary)</span>
              </div>
              <span className="text-[11px] text-slate-400">
                Single packed file for Blender, Unity &amp; web
              </span>
            </button>

            <button
              type="button"
              onClick={() => setFormat('gltf')}
              className={`flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition-all ${
                format === 'gltf'
                  ? 'border-[#A855F7] bg-[#782BFF]/20 text-white'
                  : 'border-white/10 bg-[#141024] text-slate-300 hover:border-white/25'
              }`}
            >
              <div className="flex items-center gap-1.5 text-xs font-bold">
                <FileCode2 className="h-4 w-4 text-[#C084FC]" />
                <span>GLTF (JSON)</span>
              </div>
              <span className="text-[11px] text-slate-400">
                Readable scene graph with materials
              </span>
            </button>
          </div>
        </div>

        {/* Export Texture Resolution up to 4K */}
        <div className="mt-4">
          <span className="mb-1.5 block text-xs font-semibold text-slate-300">
            Embedded Texture Quality
          </span>
          <div className="grid grid-cols-3 gap-2">
            {EXPORT_RES_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setMaxTexSize(opt.value)}
                className={`rounded-xl border py-2 text-xs font-semibold transition-colors ${
                  maxTexSize === opt.value
                    ? 'border-[#A855F7] bg-[#782BFF]/25 text-white'
                    : 'border-white/10 bg-[#141024] text-slate-300 hover:border-white/25'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Embed PBR Textures checkbox */}
        <label className="mt-4 flex items-center justify-between rounded-xl border border-white/10 bg-[#120F21] px-3.5 py-2.5">
          <div>
            <span className="block text-xs font-semibold text-white">
              Embed PBR Textures &amp; 3D Decals
            </span>
            <span className="text-[11px] text-slate-400">
              Includes fabric weave, normal, bump, AO, roughness &amp; logos
            </span>
          </div>
          <input
            type="checkbox"
            checked={embedImages}
            onChange={(e) => setEmbedImages(e.target.checked)}
            className="h-4 w-4 accent-[#782BFF]"
          />
        </label>

        {lastExport && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/12 px-3 py-2 text-xs text-emerald-200">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            <span>
              Exported <strong>{lastExport.filename}</strong> ({formatBytes(lastExport.sizeBytes)})
            </span>
          </div>
        )}

        {errorMsg && (
          <div className="mt-4 rounded-xl border border-rose-500/35 bg-rose-500/12 px-3 py-2 text-xs text-rose-200">
            {errorMsg}
          </div>
        )}

        {/* Primary Export Button */}
        <button
          type="button"
          disabled={exporting}
          onClick={handleRunExport}
          className="studio-btn-primary mt-5 flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold text-white transition-all disabled:opacity-60"
        >
          <Download className="h-4 w-4" />
          <span>{exporting ? 'Packing 3D Model...' : `Download .${format.toUpperCase()} (${maxTexSize >= 4096 ? '4K' : `${maxTexSize / 1024}K`})`}</span>
        </button>

        {/* Secondary Export Utilities including 4K Studio Render PNG */}
        <div className="mt-3 grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => onDownloadSnapshot(filename, false)}
            className="flex items-center justify-center gap-1 rounded-xl border border-white/12 bg-[#1A162D] px-2 py-2 text-[11px] font-semibold text-slate-200 transition-colors hover:border-[#A855F7]/60 hover:text-white whitespace-nowrap"
          >
            <Camera className="h-3.5 w-3.5" />
            <span>PNG Shot</span>
          </button>
          <button
            type="button"
            onClick={() => onDownloadSnapshot(filename, true)}
            className="flex items-center justify-center gap-1 rounded-xl border border-[#782BFF]/40 bg-[#782BFF]/18 px-2 py-2 text-[11px] font-semibold text-[#DEC9FF] transition-colors hover:bg-[#782BFF]/35 hover:text-white whitespace-nowrap"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>4K PNG</span>
          </button>
          <button
            type="button"
            onClick={onExportProjectJson}
            className="flex items-center justify-center gap-1 rounded-xl border border-white/12 bg-[#1A162D] px-2 py-2 text-[11px] font-semibold text-slate-200 transition-colors hover:border-[#A855F7]/60 hover:text-white whitespace-nowrap"
          >
            <FileJson className="h-3.5 w-3.5" />
            <span>JSON</span>
          </button>
        </div>
      </div>
    </div>
  );
};
