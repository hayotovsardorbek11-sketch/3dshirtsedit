import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Eye,
  FileBox,
  Loader2,
  Lock,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { CATEGORY_LABELS } from '../data/presets';
import { loadCustomGarmentFile } from '../three/gltfIO';
import {
  deleteAdminAsset,
  fetchAdminUploads,
  publishAdminAssets,
  renderGlbGroupThumbnail,
  updateAdminAsset,
  uploadAdminGlbFile,
  uploadAssetThumbnail,
} from '../utils/assetApi';
import type { GarmentCategory, StoredClothingAsset } from '../types/studio';

interface UploadQueueItem {
  localId: string;
  filename: string;
  progress: number;
  status: 'validating' | 'uploading' | 'done' | 'error';
  error?: string;
}

interface AdminUploadModalProps {
  open: boolean;
  authToken: string;
  onClose: () => void;
  onPreviewAsset: (asset: StoredClothingAsset) => void;
  onPublishSuccess: (published: StoredClothingAsset[]) => void;
  onAssetsMutated: () => void;
  onNotify: (msg: string, tone?: 'success' | 'info' | 'error') => void;
}

function inferCategoryFromName(filename: string): GarmentCategory {
  const lower = filename.toLowerCase();
  if (lower.includes('hood')) return 'hoodie';
  if (lower.includes('tee') || lower.includes('shirt')) return 'tshirt';
  if (lower.includes('pant') || lower.includes('cargo') || lower.includes('jean') || lower.includes('jogger')) return 'pants';
  if (lower.includes('short')) return 'shorts';
  if (lower.includes('shoe') || lower.includes('sneaker') || lower.includes('boot')) return 'shoes';
  if (lower.includes('hat') || lower.includes('cap') || lower.includes('beanie')) return 'hat';
  if (lower.includes('glove')) return 'gloves';
  if (lower.includes('bag') || lower.includes('pack') || lower.includes('chain') || lower.includes('glass')) return 'accessory';
  return 'jacket';
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const AdminUploadModal: React.FC<AdminUploadModalProps> = ({
  open,
  authToken,
  onClose,
  onPreviewAsset,
  onPublishSuccess,
  onAssetsMutated,
  onNotify,
}) => {
  const [uploads, setUploads] = useState<StoredClothingAsset[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [queue, setQueue] = useState<UploadQueueItem[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadUploads = useCallback(async () => {
    setLoadingList(true);
    try {
      const list = await fetchAdminUploads(authToken);
      setUploads(list);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Unable to load private uploads.',
        'error',
      );
    } finally {
      setLoadingList(false);
    }
  }, [authToken, onNotify]);

  useEffect(() => {
    if (open) {
      void loadUploads();
      setConfirmDeleteId(null);
    }
  }, [open, loadUploads]);

  const processFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    for (const file of files) {
      const localId = `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setQueue((prev) => [
        { localId, filename: file.name, progress: 8, status: 'validating' },
        ...prev,
      ]);

      try {
        if (!/\.(glb|gltf)$/i.test(file.name)) {
          throw new Error('Only .GLB and .GLTF files are allowed.');
        }

        const loaded = await loadCustomGarmentFile(file);
        const category = inferCategoryFromName(file.name);
        const cleanName =
          file.name
            .replace(/\.(glb|gltf)$/i, '')
            .replace(/[_-]+/g, ' ')
            .trim() || 'Clothing Model';
        const thumbDataUrl = renderGlbGroupThumbnail(loaded.group);

        setQueue((prev) =>
          prev.map((q) =>
            q.localId === localId ? { ...q, status: 'uploading', progress: 20 } : q,
          ),
        );

        const created = await uploadAdminGlbFile(
          authToken,
          file,
          {
            name: cleanName,
            category,
            meshCount: loaded.inspection.meshCount,
            triangleCount: loaded.inspection.triangleCount,
            hasUVs: loaded.inspection.hasAnyUVs,
            hasTextures: loaded.inspection.slots.some((s) => s.hasBaseMap),
          },
          (pct) => {
            setQueue((prev) =>
              prev.map((q) => (q.localId === localId ? { ...q, progress: pct } : q)),
            );
          },
        );

        let finalAsset = created;
        if (thumbDataUrl) {
          try {
            finalAsset = await uploadAssetThumbnail(authToken, created.id, thumbDataUrl);
          } catch {
            // Keep uploaded GLB even if thumbnail upload fails
          }
        }

        setUploads((prev) => [finalAsset, ...prev]);
        setQueue((prev) =>
          prev.map((q) =>
            q.localId === localId ? { ...q, status: 'done', progress: 100 } : q,
          ),
        );
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Upload failed.';
        setQueue((prev) =>
          prev.map((q) =>
            q.localId === localId ? { ...q, status: 'error', error: message } : q,
          ),
        );
      }
    }
  };

  const handleRenameOrCategory = async (
    assetId: string,
    patch: { name?: string; category?: GarmentCategory },
  ) => {
    try {
      const updated = await updateAdminAsset(authToken, assetId, patch);
      setUploads((prev) => prev.map((u) => (u.id === assetId ? updated : u)));
      onAssetsMutated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not update metadata.', 'error');
    }
  };

  const handleDelete = async (assetId: string) => {
    setDeletingId(assetId);
    try {
      await deleteAdminAsset(authToken, assetId);
      setUploads((prev) => prev.filter((u) => u.id !== assetId));
      setConfirmDeleteId(null);
      onAssetsMutated();
      onNotify('Deleted uploaded GLB file', 'info');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Delete failed.', 'error');
    } finally {
      setDeletingId(null);
    }
  };

  const draftUploads = uploads.filter((u) => u.status === 'draft');

  const handleTayyor = async () => {
    if (draftUploads.length === 0) {
      onNotify('Upload at least one new GLB clothing model before publishing.', 'info');
      return;
    }
    setPublishing(true);
    try {
      const res = await publishAdminAssets(
        authToken,
        draftUploads.map((d) => d.id),
      );
      setQueue([]);
      onPublishSuccess(res.published);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Publishing failed.', 'error');
    } finally {
      setPublishing(false);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm sm:p-5">
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl border border-[#782BFF]/45 bg-[#120E21] shadow-2xl">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-white/10 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#782BFF]/25 text-[#C084FC]">
              <Lock className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-white">
                Private GLB Upload Workspace
              </h2>
              <p className="text-xs text-slate-400">
                Owner-only staging vault · Upload one or multiple .GLB files, preview in 3D, then press Tayyor to publish permanently.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Hide Private GLB Upload"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/12 bg-[#1A152E] text-slate-300 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="studio-scroll flex-1 space-y-5 overflow-y-auto p-6">
          {/* Dropzone */}
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".glb,.gltf"
            className="hidden"
            onChange={(e) => {
              if (e.target.files) void processFiles(e.target.files);
              e.target.value = '';
            }}
          />

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              if (e.dataTransfer.files?.length) {
                void processFiles(e.dataTransfer.files);
              }
            }}
            className={`flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed p-7 text-center transition-colors ${
              isDragging
                ? 'border-[#A855F7] bg-[#782BFF]/15'
                : 'border-white/15 bg-[#161129] hover:border-[#9B5CFF]/60'
            }`}
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#782BFF]/25 text-[#D8B4FE]">
              <Upload className="h-6 w-6" />
            </div>
            <div>
              <p className="font-display text-sm font-bold text-white">
                Drag &amp; drop one or multiple .GLB clothing models here
              </p>
              <p className="mt-0.5 text-xs text-slate-400">
                Files are saved safely on the server and remain available across page refreshes
              </p>
            </div>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="studio-btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold text-white"
            >
              <FileBox className="h-4 w-4" />
              Select GLB / GLTF Files
            </button>
          </div>

          {/* Active upload progress / error queue */}
          {queue.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-300">Upload Activity</span>
                <button
                  type="button"
                  onClick={() => setQueue([])}
                  className="text-[11px] text-slate-400 hover:text-white"
                >
                  Clear log
                </button>
              </div>
              {queue.map((item) => (
                <div
                  key={item.localId}
                  className="rounded-xl border border-white/10 bg-[#17122B] px-3.5 py-2.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-semibold text-white">{item.filename}</span>
                    {item.status === 'done' ? (
                      <span className="inline-flex items-center gap-1 text-emerald-300">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Saved
                      </span>
                    ) : item.status === 'error' ? (
                      <span className="inline-flex items-center gap-1 text-rose-300">
                        <AlertCircle className="h-3.5 w-3.5" /> Failed
                      </span>
                    ) : (
                      <span className="font-mono-num text-[#C4B5FD]">{item.progress}%</span>
                    )}
                  </div>
                  {item.error ? (
                    <p className="mt-1 text-[11px] text-rose-300">{item.error}</p>
                  ) : (
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#782BFF] to-[#A855F7] transition-all"
                        style={{ width: `${item.progress}%` }}
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Persisted Admin Vault List */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-white">
                Uploaded Administrator Models ({uploads.length})
              </h3>
              <span className="text-xs text-slate-400">
                {draftUploads.length} awaiting Tayyor publish ·{' '}
                {uploads.length - draftUploads.length} already published
              </span>
            </div>

            {loadingList ? (
              <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-400">
                <Loader2 className="h-4 w-4 animate-spin text-[#A855F7]" /> Loading uploaded models...
              </div>
            ) : uploads.length === 0 ? (
              <div className="rounded-2xl border border-white/10 bg-[#151027] p-8 text-center text-xs text-slate-400">
                No private GLB models uploaded yet. Drop files above to prepare your clothing release.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {uploads.map((item) => {
                  const isDraft = item.status === 'draft';
                  const confirming = confirmDeleteId === item.id;
                  return (
                    <div
                      key={item.id}
                      className={`flex gap-3 rounded-2xl border p-3 transition-colors ${
                        isDraft
                          ? 'border-[#A855F7]/50 bg-[#1B1433]'
                          : 'border-white/10 bg-[#151126]'
                      }`}
                    >
                      {/* Thumbnail */}
                      <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-xl border border-white/10 bg-[#0F0C1B]">
                        {item.thumbnailUrl ? (
                          <img
                            src={`${item.thumbnailUrl}?v=${item.createdAt}`}
                            alt={item.name}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-slate-500">
                            <FileBox className="h-7 w-7" />
                          </div>
                        )}
                        <span
                          className={`absolute left-1.5 top-1.5 rounded-md px-1.5 py-0.5 text-[9.5px] font-bold uppercase ${
                            isDraft
                              ? 'bg-amber-500/25 text-amber-200 border border-amber-400/40'
                              : 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/40'
                          }`}
                        >
                          {isDraft ? 'Draft' : 'Live'}
                        </span>
                      </div>

                      {/* Details & Controls */}
                      <div className="flex min-w-0 flex-1 flex-col justify-between gap-2">
                        <div className="space-y-1.5">
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              defaultValue={item.name}
                              onBlur={(e) => {
                                const v = e.target.value.trim();
                                if (v && v !== item.name) {
                                  void handleRenameOrCategory(item.id, { name: v });
                                }
                              }}
                              className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#0E0B1A] px-2 py-1 text-xs font-semibold text-white outline-none focus:border-[#A855F7]"
                            />
                            <select
                              value={item.category}
                              onChange={(e) =>
                                void handleRenameOrCategory(item.id, {
                                  category: e.target.value as GarmentCategory,
                                })
                              }
                              className="rounded-lg border border-white/10 bg-[#0E0B1A] px-2 py-1 text-[11px] font-medium text-slate-200 outline-none focus:border-[#A855F7]"
                            >
                              {(Object.keys(CATEGORY_LABELS) as GarmentCategory[]).map((cat) => (
                                <option key={cat} value={cat} className="bg-[#171426]">
                                  {CATEGORY_LABELS[cat]}
                                </option>
                              ))}
                            </select>
                          </div>
                          <p className="truncate text-[10.5px] text-slate-400">
                            {item.filename} · {formatBytes(item.fileSize)} · {item.meshCount} mesh ·{' '}
                            {item.triangleCount.toLocaleString()} tris
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => onPreviewAsset(item)}
                            className="inline-flex items-center gap-1 rounded-lg border border-white/12 bg-[#221A3D] px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:border-[#A855F7] hover:text-white"
                          >
                            <Eye className="h-3.5 w-3.5" /> Preview 3D
                          </button>

                          {confirming ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={deletingId === item.id}
                                onClick={() => void handleDelete(item.id)}
                                className="rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-500"
                              >
                                {deletingId === item.id ? 'Deleting...' : 'Confirm Delete'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="rounded-lg border border-white/12 px-2 py-1 text-[11px] text-slate-300"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(item.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-[11px] font-semibold text-rose-300 hover:bg-rose-500/20"
                            >
                              <Trash2 className="h-3.5 w-3.5" /> Delete
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Sticky Footer with Tayyor button */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-white/10 bg-[#0F0C1C] px-6 py-4">
          <p className="text-xs text-slate-400">
            {draftUploads.length > 0
              ? `${draftUploads.length} prepared GLB model${draftUploads.length > 1 ? 's' : ''} ready to publish into public Clothing Assets.`
              : 'Upload new GLB files above to publish them with Tayyor.'}
          </p>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-white/12 px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-white/5 hover:text-white"
            >
              Hide Panel
            </button>
            <button
              type="button"
              disabled={publishing || draftUploads.length === 0}
              onClick={() => void handleTayyor()}
              className="studio-btn-primary inline-flex items-center gap-2 rounded-xl px-6 py-2.5 text-sm font-bold text-white shadow-lg disabled:cursor-not-allowed disabled:opacity-45"
            >
              {publishing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
              <span>Tayyor</span>
              {draftUploads.length > 0 && (
                <span className="inline-flex items-center gap-0.5 rounded-md bg-white/20 px-1.5 py-0.5 text-[11px]">
                  <Check className="h-3 w-3" /> {draftUploads.length}
                </span>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
