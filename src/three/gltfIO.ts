import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { ImportedGlbInspection, ImportedMeshSlotInfo } from '../types/studio';

export interface ExportOptions {
  format: 'glb' | 'gltf';
  filename: string;
  embedImages?: boolean;
  maxTextureSize?: number;
}

export interface LoadedCustomGarment {
  group: THREE.Group;
  inspection: ImportedGlbInspection;
  buffer: ArrayBuffer;
  filename: string;
}

/**
 * Exports a live Three.js garment group (including all procedural geometry,
 * PBR materials, 4K CanvasTextures, and projected 3D decal meshes) as binary .glb or JSON .gltf.
 * Temporarily hides gizmo/helper overlays so only actual garment meshes & decals export.
 */
export async function exportGarmentToGLTF(
  group: THREE.Object3D,
  options: ExportOptions,
): Promise<{ sizeBytes: number; filename: string }> {
  const exporter = new GLTFExporter();
  const isBinary = options.format === 'glb';
  const safeBase =
    options.filename
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'outfit-model';
  const fullName = `${safeBase}.${options.format}`;

  // Temporarily hide interactive gizmo helper nodes during export
  const hiddenHelpers: { obj: THREE.Object3D; prevVisible: boolean }[] = [];
  group.traverse((obj) => {
    if (obj.userData?.isGizmoHelper) {
      hiddenHelpers.push({ obj, prevVisible: obj.visible });
      obj.visible = false;
    }
  });

  group.updateMatrixWorld(true);

  const restoreHelpers = () => {
    for (const entry of hiddenHelpers) {
      entry.obj.visible = entry.prevVisible;
    }
  };

  return new Promise((resolve, reject) => {
    try {
      exporter.parse(
        group,
        (result) => {
          restoreHelpers();
          let blob: Blob;
          if (result instanceof ArrayBuffer) {
            blob = new Blob([result], { type: 'model/gltf-binary' });
          } else {
            const json = JSON.stringify(result, null, 2);
            blob = new Blob([json], { type: 'model/gltf+json' });
          }
          const url = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = url;
          link.download = fullName;
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          window.setTimeout(() => URL.revokeObjectURL(url), 4000);
          resolve({ sizeBytes: blob.size, filename: fullName });
        },
        (error) => {
          restoreHelpers();
          reject(error instanceof Error ? error : new Error(String(error)));
        },
        {
          binary: isBinary,
          onlyVisible: true,
          embedImages: options.embedImages ?? true,
          maxTextureSize: options.maxTextureSize ?? 4096,
        },
      );
    } catch (err) {
      restoreHelpers();
      reject(err instanceof Error ? err : new Error(String(err)));
    }
  });
}

function readMaterialSummary(mat: THREE.Material | THREE.Material[] | undefined, matIndex = 0): {
  materialName: string;
  hasBaseMap: boolean;
  hasNormalMap: boolean;
  hasRoughnessMap: boolean;
  originalColor: string;
} {
  const first = Array.isArray(mat) ? (mat[matIndex] ?? mat[0]) : mat;
  if (!first) {
    return {
      materialName: 'Default Material',
      hasBaseMap: false,
      hasNormalMap: false,
      hasRoughnessMap: false,
      originalColor: '#CCCCCC',
    };
  }
  const std = first as THREE.MeshStandardMaterial;
  const colHex = std.color ? `#${std.color.getHexString()}` : '#CCCCCC';
  return {
    materialName: first.name || 'Material',
    hasBaseMap: Boolean(std.map),
    hasNormalMap: Boolean(std.normalMap),
    hasRoughnessMap: Boolean(std.roughnessMap),
    originalColor: colHex,
  };
}

interface SegmentedSlotResult {
  geometry: THREE.BufferGeometry;
  materials: THREE.Material[];
  slotIds: string[];
  slotLabels: string[];
}

/**
 * Spatial fallback for single-mesh, single-material GLB garments:
 * segments triangles into Core/Body, Left Zone, Right Zone, and Collar/Hem Trim
 * using contiguous geometry.groups so each zone can be selected & edited independently
 * while preserving original UVs, normals, and textures.
 */
function segmentSingleMeshIntoSlots(
  geom: THREE.BufferGeometry,
  origMat: THREE.Material,
  baseLabel: string,
): SegmentedSlotResult | null {
  geom.computeBoundingBox();
  const bb = geom.boundingBox;
  if (!bb) return null;
  const size = new THREE.Vector3();
  bb.getSize(size);
  if (size.x < 1e-4 || size.y < 1e-4) return null;

  const work = geom.index ? geom.toNonIndexed() : geom.clone();
  const posAttr = work.getAttribute('position');
  if (!posAttr || posAttr.count < 72) {
    work.dispose();
    return null;
  }
  if (!work.getAttribute('normal')) {
    work.computeVertexNormals();
  }
  const normAttr = work.getAttribute('normal');
  const uvAttr = work.getAttribute('uv');
  const uv2Attr = work.getAttribute('uv2');
  const colAttr = work.getAttribute('color');

  const triCount = Math.floor(posAttr.count / 3);
  const buckets: number[][] = [[], [], [], []];

  for (let t = 0; t < triCount; t++) {
    const i0 = t * 3;
    const i1 = t * 3 + 1;
    const i2 = t * 3 + 2;
    const cx = (posAttr.getX(i0) + posAttr.getX(i1) + posAttr.getX(i2)) / 3;
    const cy = (posAttr.getY(i0) + posAttr.getY(i1) + posAttr.getY(i2)) / 3;
    const nx = ((cx - bb.min.x) / size.x) * 2 - 1;
    const ny = (cy - bb.min.y) / size.y;

    let region = 0; // Core / Body
    if (ny > 0.84 || ny < 0.14) {
      region = 3; // Trim / Collar / Hem
    } else if (nx < -0.32) {
      region = 1; // Left Zone / Sleeve
    } else if (nx > 0.32) {
      region = 2; // Right Zone / Sleeve
    }
    buckets[region].push(t);
  }

  const regionDefs = [
    { id: 'slot_0_body', label: `${baseLabel} · Core / Body`, tris: buckets[0] },
    { id: 'slot_0_left', label: `${baseLabel} · Left Side`, tris: buckets[1] },
    { id: 'slot_0_right', label: `${baseLabel} · Right Side`, tris: buckets[2] },
    { id: 'slot_0_trim', label: `${baseLabel} · Trim / Collar`, tris: buckets[3] },
  ].filter((r) => r.tris.length > 0);

  if (regionDefs.length < 2) {
    work.dispose();
    return null;
  }

  const newPos = new Float32Array(triCount * 9);
  const newNorm = normAttr ? new Float32Array(triCount * 9) : null;
  const newUv = uvAttr ? new Float32Array(triCount * 6) : null;
  const newUv2 = uv2Attr ? new Float32Array(triCount * 6) : null;
  const newCol = colAttr ? new Float32Array(triCount * 3 * colAttr.itemSize) : null;

  const outGeom = new THREE.BufferGeometry();
  outGeom.clearGroups();

  let writeTri = 0;
  regionDefs.forEach((reg, matIdx) => {
    const startVert = writeTri * 3;
    for (const srcTri of reg.tris) {
      for (let k = 0; k < 3; k++) {
        const srcIdx = srcTri * 3 + k;
        const dstIdx = writeTri * 3 + k;
        newPos[dstIdx * 3] = posAttr.getX(srcIdx);
        newPos[dstIdx * 3 + 1] = posAttr.getY(srcIdx);
        newPos[dstIdx * 3 + 2] = posAttr.getZ(srcIdx);
        if (newNorm && normAttr) {
          newNorm[dstIdx * 3] = normAttr.getX(srcIdx);
          newNorm[dstIdx * 3 + 1] = normAttr.getY(srcIdx);
          newNorm[dstIdx * 3 + 2] = normAttr.getZ(srcIdx);
        }
        if (newUv && uvAttr) {
          newUv[dstIdx * 2] = uvAttr.getX(srcIdx);
          newUv[dstIdx * 2 + 1] = uvAttr.getY(srcIdx);
        }
        if (newUv2 && uv2Attr) {
          newUv2[dstIdx * 2] = uv2Attr.getX(srcIdx);
          newUv2[dstIdx * 2 + 1] = uv2Attr.getY(srcIdx);
        }
        if (newCol && colAttr) {
          for (let c = 0; c < colAttr.itemSize; c++) {
            newCol[dstIdx * colAttr.itemSize + c] = colAttr.array[srcIdx * colAttr.itemSize + c];
          }
        }
      }
      writeTri++;
    }
    outGeom.addGroup(startVert, reg.tris.length * 3, matIdx);
  });

  outGeom.setAttribute('position', new THREE.BufferAttribute(newPos, 3));
  if (newNorm) outGeom.setAttribute('normal', new THREE.BufferAttribute(newNorm, 3));
  if (newUv) outGeom.setAttribute('uv', new THREE.BufferAttribute(newUv, 2));
  if (newUv2) outGeom.setAttribute('uv2', new THREE.BufferAttribute(newUv2, 2));
  else if (newUv) outGeom.setAttribute('uv2', new THREE.BufferAttribute(newUv.slice(), 2));
  if (newCol && colAttr) outGeom.setAttribute('color', new THREE.BufferAttribute(newCol, colAttr.itemSize));
  outGeom.computeBoundingBox();
  outGeom.computeBoundingSphere();

  work.dispose();

  return {
    geometry: outGeom,
    materials: regionDefs.map((r) => {
      const m = origMat.clone();
      m.name = r.label;
      return m;
    }),
    slotIds: regionDefs.map((r) => r.id),
    slotLabels: regionDefs.map((r) => r.label),
  };
}

/**
 * Parses and validates a .glb or .gltf file (or saved ArrayBuffer), preserves existing
 * UVs and original materials/textures, extracts inspection metadata, and normalizes bounds.
 */
export async function loadCustomGarmentFile(
  source: File | ArrayBuffer,
  filenameHint = 'imported-garment.glb',
): Promise<LoadedCustomGarment> {
  const filename = source instanceof File ? source.name : filenameHint;
  const lower = filename.toLowerCase();
  if (source instanceof File && !lower.endsWith('.glb') && !lower.endsWith('.gltf')) {
    throw new Error('Unsupported 3D file format. Please upload a .glb or .gltf garment model.');
  }

  const buffer = source instanceof File ? await source.arrayBuffer() : source;
  if (buffer.byteLength < 12) {
    throw new Error('The selected 3D model file is empty or corrupted.');
  }

  const loader = new GLTFLoader();

  return new Promise((resolve, reject) => {
    loader.parse(
      buffer,
      '',
      (gltf) => {
        const root = gltf.scene || new THREE.Group();
        const wrapper = new THREE.Group();
        wrapper.name = `imported-${filename}`;

        const renderMeshes: THREE.Mesh[] = [];
        root.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (!mesh.isMesh) return;
          if (!mesh.geometry || !mesh.geometry.getAttribute('position')) return;
          renderMeshes.push(mesh);
        });

        if (renderMeshes.length === 0) {
          reject(
            new Error(
              'No renderable 3D meshes were found in this GLB/GLTF file. Please verify your export includes geometry.',
            ),
          );
          return;
        }

        let meshCount = 0;
        let triangleCount = 0;
        let hasAnyUVs = false;
        let isAutoSegmentedSingleMesh = false;
        const missingUVMeshes: string[] = [];
        const missingTextureMaterials: string[] = [];
        const slots: ImportedMeshSlotInfo[] = [];

        renderMeshes.forEach((mesh) => {
          let geom = mesh.geometry;
          const slotIdx = meshCount++;
          const label = mesh.name?.trim() || `Part ${slotIdx + 1}`;

          if (!geom.getAttribute('normal')) {
            geom.computeVertexNormals();
          }
          const uvAttr = geom.getAttribute('uv');
          const hasUVs = Boolean(uvAttr && uvAttr.count > 0);
          if (hasUVs) {
            hasAnyUVs = true;
            if (!geom.getAttribute('uv2')) {
              geom.setAttribute('uv2', uvAttr.clone());
            }
          } else {
            missingUVMeshes.push(label);
          }

          if (geom.index) {
            triangleCount += Math.floor(geom.index.count / 3);
          } else {
            triangleCount += Math.floor(geom.getAttribute('position').count / 3);
          }

          // Preserve untouched original material clone(s) so original textures & shaders are never destroyed
          const origMat: THREE.Material | THREE.Material[] = Array.isArray(mesh.material)
            ? mesh.material.map((m) => m.clone())
            : mesh.material
              ? mesh.material.clone()
              : new THREE.MeshStandardMaterial({ color: '#D4D4D8', roughness: 0.72 });

          if (Array.isArray(origMat) && geom.groups.length > 1) {
            // Multi-material single/sub-mesh GLB: expose each material slot independently
            const subIds: string[] = [];
            const subLabels: string[] = [];
            origMat.forEach((_, matIdx) => {
              const subId = `slot_${slotIdx}_mat_${matIdx}`;
              const summary = readMaterialSummary(origMat, matIdx);
              const subLabel =
                summary.materialName && summary.materialName !== 'Material'
                  ? `${label} · ${summary.materialName}`
                  : `${label} · Zone ${matIdx + 1}`;
              subIds.push(subId);
              subLabels.push(subLabel);
              if (!summary.hasBaseMap && !missingTextureMaterials.includes(summary.materialName)) {
                missingTextureMaterials.push(summary.materialName);
              }
              slots.push({
                meshId: subId,
                meshName: subLabel,
                materialName: summary.materialName,
                hasUVs,
                hasBaseMap: summary.hasBaseMap,
                hasNormalMap: summary.hasNormalMap,
                hasRoughnessMap: summary.hasRoughnessMap,
                originalColor: summary.originalColor,
                geometryGroupIndex: matIdx,
              });
            });
            mesh.userData.originalMaterial = origMat;
            mesh.userData.meshSlotId = subIds[0];
            mesh.userData.meshSlotIds = subIds;
            mesh.userData.meshSlotLabels = subLabels;
            mesh.userData.meshSlotLabel = label;
            return;
          }

          // Single-mesh single-material GLB fallback -> spatial 4-zone segmentation
          if (renderMeshes.length === 1 && !Array.isArray(origMat)) {
            const segmented = segmentSingleMeshIntoSlots(geom, origMat, label);
            if (segmented) {
              geom.dispose();
              mesh.geometry = segmented.geometry;
              geom = segmented.geometry;
              mesh.material = segmented.materials;
              mesh.userData.originalMaterial = segmented.materials.map((m) => m.clone());
              mesh.userData.meshSlotId = segmented.slotIds[0];
              mesh.userData.meshSlotIds = segmented.slotIds;
              mesh.userData.meshSlotLabels = segmented.slotLabels;
              mesh.userData.meshSlotLabel = label;
              mesh.userData.isSegmentedSingleMesh = true;
              isAutoSegmentedSingleMesh = true;

              const baseSummary = readMaterialSummary(origMat);
              if (!baseSummary.hasBaseMap && !missingTextureMaterials.includes(baseSummary.materialName)) {
                missingTextureMaterials.push(baseSummary.materialName);
              }

              segmented.slotIds.forEach((subId, matIdx) => {
                slots.push({
                  meshId: subId,
                  meshName: segmented.slotLabels[matIdx],
                  materialName: baseSummary.materialName,
                  hasUVs,
                  hasBaseMap: baseSummary.hasBaseMap,
                  hasNormalMap: baseSummary.hasNormalMap,
                  hasRoughnessMap: baseSummary.hasRoughnessMap,
                  originalColor: baseSummary.originalColor,
                  geometryGroupIndex: matIdx,
                  isSegmentedRegion: true,
                });
              });
              return;
            }
          }

          const slotId = `slot_${slotIdx}`;
          mesh.userData.originalMaterial = origMat;
          mesh.userData.meshSlotId = slotId;
          mesh.userData.meshSlotLabel = label;

          const summary = readMaterialSummary(origMat);
          if (!summary.hasBaseMap && !missingTextureMaterials.includes(summary.materialName)) {
            missingTextureMaterials.push(summary.materialName);
          }

          slots.push({
            meshId: slotId,
            meshName: label,
            materialName: summary.materialName,
            hasUVs,
            hasBaseMap: summary.hasBaseMap,
            hasNormalMap: summary.hasNormalMap,
            hasRoughnessMap: summary.hasRoughnessMap,
            originalColor: summary.originalColor,
          });
        });

        const box = new THREE.Box3().setFromObject(root);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);

        const maxDim = Math.max(size.x, size.y, size.z, 0.001);
        const targetScale = 1.68 / maxDim;
        root.scale.setScalar(targetScale);
        root.position.set(
          -center.x * targetScale,
          -center.y * targetScale,
          -center.z * targetScale,
        );

        wrapper.add(root);

        resolve({
          group: wrapper,
          inspection: {
            meshCount,
            triangleCount,
            hasAnyUVs,
            missingUVMeshes,
            missingTextureMaterials,
            slots,
            isAutoSegmentedSingleMesh,
          },
          buffer,
          filename,
        });
      },
      (err) => {
        const msg = err instanceof Error ? err.message : String(err);
        reject(new Error(`Failed to parse GLB/GLTF file (${msg}). Make sure it is a valid glTF 2.0 asset.`));
      },
    );
  });
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
