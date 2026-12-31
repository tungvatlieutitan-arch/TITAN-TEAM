/**
 * Lightweight zero-dependency IndexedDB key-value store for large client caches
 * (customer list cache, logo/stamp base64 images, queues, and archived drafts).
 * Always fails soft to undefined/false/0 if IndexedDB is unavailable (e.g. SSR or strict private mode).
 */

const IDB_DB_NAME = 'titan_automation_idb_v1';
const IDB_STORE_NAME = 'kv';
const IDB_VERSION = 1;

export const IDB_KEYS = {
  customersCache: 'customers_cache_v1',
  sellerImages: 'seller_images_v1',
  archivedQuotes: 'archived_quotes_v1',
  bbgnHistory: 'bbgn_history_v1',
  hdnHistory: 'hdn_history_v1',
  quotationQueue: 'quotation_queue_v1',
  bbgnQueue: 'bbgn_queue_v1',
  hdnQueue: 'hdn_queue_v1',
  exportDirHandle: 'export_dir_handle_v1',
} as const;

let dbPromise: Promise<IDBDatabase | null> | null = null;

function isIdbAvailable(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function openTitanIdb(): Promise<IDBDatabase | null> {
  if (!isIdbAvailable()) return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const request = window.indexedDB.open(IDB_DB_NAME, IDB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(IDB_STORE_NAME)) {
          db.createObjectStore(IDB_STORE_NAME);
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        resolve(db);
      };
      request.onerror = () => {
        dbPromise = null;
        resolve(null);
      };
      request.onblocked = () => {
        resolve(null);
      };
    } catch {
      dbPromise = null;
      resolve(null);
    }
  });

  return dbPromise;
}

export async function idbGet<T>(key: string): Promise<T | undefined> {
  const db = await openTitanIdb();
  if (!db) return undefined;
  return new Promise<T | undefined>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_NAME, 'readonly');
      const store = tx.objectStore(IDB_STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result as T | undefined);
      req.onerror = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
}

export async function idbSet<T>(key: string, value: T): Promise<boolean> {
  const db = await openTitanIdb();
  if (!db) return false;
  return new Promise<boolean>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
      const store = tx.objectStore(IDB_STORE_NAME);
      store.put(value, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function idbDelete(key: string): Promise<boolean> {
  const db = await openTitanIdb();
  if (!db) return false;
  return new Promise<boolean>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
      const store = tx.objectStore(IDB_STORE_NAME);
      store.delete(key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export interface IdbUsageSnapshot {
  usedBytes: number;
  quotaBytes: number | null;
  entryBytes: Record<string, number>;
}

/**
 * Computes approximate UTF-16 byte size of values stored in Titan IndexedDB,
 * plus total browser storage quota when navigator.storage.estimate is available.
 */
export async function getIdbUsageSnapshot(): Promise<IdbUsageSnapshot> {
  const entryBytes: Record<string, number> = {};
  let usedBytes = 0;

  const db = await openTitanIdb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE_NAME, 'readonly');
        const store = tx.objectStore(IDB_STORE_NAME);
        const req = store.openCursor();
        req.onsuccess = () => {
          const cursor = req.result;
          if (!cursor) {
            resolve();
            return;
          }
          try {
            const keyStr = String(cursor.key);
            const serialized = JSON.stringify(cursor.value) ?? '';
            const bytes = (keyStr.length + serialized.length) * 2;
            entryBytes[keyStr] = bytes;
            usedBytes += bytes;
          } catch {
            // Skip unserializable entry
          }
          cursor.continue();
        };
        req.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  let quotaBytes: number | null = null;
  if (
    typeof navigator !== 'undefined' &&
    navigator.storage &&
    typeof navigator.storage.estimate === 'function'
  ) {
    try {
      const est = await navigator.storage.estimate();
      if (typeof est.quota === 'number' && Number.isFinite(est.quota)) {
        quotaBytes = est.quota;
      }
    } catch {
      // Ignore estimate failures
    }
  }

  return { usedBytes, quotaBytes, entryBytes };
}
