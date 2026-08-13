/**
 * Offline Queue — IndexedDB-backed local-first operation queue.
 *
 * Stores operations that failed due to network unavailability so they
 * can be replayed when connectivity is restored.
 *
 * Stores two object stores:
 *  - "operations"  : pending ops to push to POST /api/v1/sync
 *  - "delta_cache" : last server timestamp used for GET /api/v1/sync/delta
 */

const DB_NAME    = 'rms_offline';
const DB_VERSION = 1;

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = (event) => {
      const db = event.target.result;

      if (!db.objectStoreNames.contains('operations')) {
        const store = db.createObjectStore('operations', { keyPath: 'local_id' });
        store.createIndex('by_synced', 'synced');
        store.createIndex('by_created', 'created_at');
      }

      if (!db.objectStoreNames.contains('delta_cache')) {
        db.createObjectStore('delta_cache', { keyPath: 'key' });
      }
    };

    req.onsuccess = () => resolve(req.result);
    req.onerror   = () => reject(req.error);
  });
}

// ── CRUD helpers ───────────────────────────────────────────────────────────────

function txStore(db, storeName, mode = 'readonly') {
  return db.transaction(storeName, mode).objectStore(storeName);
}

function promisify(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror   = () => reject(req.error);
  });
}

// ── Public API ─────────────────────────────────────────────────────────────────

/**
 * Enqueue an offline operation.
 *
 * @param {string} opType   e.g. 'create_order' | 'update_order_status' | 'create_bill' | 'update_inventory'
 * @param {object} payload  The request body for the operation
 * @param {object} opts     { entity_id, version, client_id }
 * @returns {Promise<string>} local_id of the queued operation
 */
export async function enqueueOperation(opType, payload, opts = {}) {
  const db = await openDb();
  const local_id = `${opType}_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const op = {
    local_id,
    op_type:    opType,
    payload,
    client_id:  opts.client_id  || local_id,
    entity_id:  opts.entity_id  || null,
    version:    opts.version    !== undefined ? opts.version : null,
    client_ts:  new Date().toISOString(),
    synced:     0,
    created_at: Date.now(),
  };
  await promisify(txStore(db, 'operations', 'readwrite').put(op));
  return local_id;
}

/**
 * Get all pending (unsynced) operations ordered by creation time.
 * @returns {Promise<Array>}
 */
export async function getPendingOperations() {
  const db = await openDb();
  const store = txStore(db, 'operations');
  const index = store.index('by_created');
  const all   = await promisify(index.getAll());
  return all.filter(op => op.synced === 0);
}

/**
 * Mark an operation as successfully synced.
 * @param {string} localId
 */
export async function markOperationSynced(localId) {
  const db  = await openDb();
  const store = txStore(db, 'operations', 'readwrite');
  const op  = await promisify(store.get(localId));
  if (op) {
    op.synced = 1;
    await promisify(store.put(op));
  }
}

/**
 * Delete all synced operations (housekeeping).
 */
export async function clearSyncedOperations() {
  const db    = await openDb();
  const store = txStore(db, 'operations', 'readwrite');
  const all   = await promisify(store.getAll());
  for (const op of all.filter(o => o.synced === 1)) {
    await promisify(store.delete(op.local_id));
  }
}

/**
 * Persist the timestamp of the last successful delta pull.
 * @param {string} isoTs
 */
export async function setLastSyncTs(isoTs) {
  const db = await openDb();
  await promisify(
    txStore(db, 'delta_cache', 'readwrite').put({ key: 'last_sync_ts', value: isoTs })
  );
}

/**
 * Retrieve the timestamp of the last successful delta pull.
 * @returns {Promise<string|null>}
 */
export async function getLastSyncTs() {
  const db  = await openDb();
  const rec = await promisify(txStore(db, 'delta_cache').get('last_sync_ts'));
  return rec ? rec.value : null;
}

/** Total number of unsynced operations */
export async function getPendingCount() {
  const pending = await getPendingOperations();
  return pending.length;
}
