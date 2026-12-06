const DB_NAME = 'outfit_studio_glb_cache';
const STORE_NAME = 'glb_files';
const DB_VERSION = 1;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open GLB storage'));
  });
}

export async function saveGlbBinary(
  id: string,
  filename: string,
  buffer: ArrayBuffer,
): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put({
        id,
        filename,
        buffer,
        savedAt: Date.now(),
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to store GLB'));
    });
    db.close();
  } catch {
    // Graceful no-op if IndexedDB is blocked in private mode
  }
}

export async function loadGlbBinary(
  id: string,
): Promise<{ filename: string; buffer: ArrayBuffer } | null> {
  try {
    const db = await openDb();
    const record = await new Promise<{ id: string; filename: string; buffer: ArrayBuffer } | null>(
      (resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(id);
        req.onsuccess = () => resolve((req.result as { id: string; filename: string; buffer: ArrayBuffer }) ?? null);
        req.onerror = () => reject(req.error);
      },
    );
    db.close();
    return record ? { filename: record.filename, buffer: record.buffer } : null;
  } catch {
    return null;
  }
}

export async function deleteGlbBinary(id: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore
  }
}
