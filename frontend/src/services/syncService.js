/**
 * Sync Service — Local-First Architecture for Web
 *
 * Responsibilities:
 *  1. Monitor online/offline status.
 *  2. When online:  push pending operations to POST /api/v1/sync
 *                   pull server changes via GET /api/v1/sync/delta
 *  3. When offline: operations go through enqueueOperation() and are
 *                   stored in IndexedDB until connectivity is restored.
 *
 * Usage:
 *   import syncService from './syncService';
 *
 *   // Start monitoring (call once on app init)
 *   syncService.start();
 *
 *   // Queue an offline operation:
 *   await syncService.queueOrExecute('create_order', payload, onlineApiFn);
 *
 *   // Listen for sync events:
 *   syncService.on('sync:complete', ({ pushed, conflicts }) => { ... });
 *   syncService.on('sync:conflict', (conflict) => { ... });
 *   syncService.on('online', () => { ... });
 *   syncService.on('offline', () => { ... });
 */

import api from './api';
import {
  enqueueOperation,
  getPendingOperations,
  markOperationSynced,
  clearSyncedOperations,
  setLastSyncTs,
  getLastSyncTs,
} from './offlineQueue';

const SYNC_DEBOUNCE_MS = 3000; // wait 3 s after reconnect before syncing

class SyncService extends EventTarget {
  constructor() {
    super();
    this._online        = navigator.onLine;
    this._syncTimer     = null;
    this._isSyncing     = false;
    this._deltaHandlers = [];
  }

  get isOnline() { return this._online; }

  // ── Lifecycle ──────────────────────────────────────────────────────────────

  start() {
    window.addEventListener('online',  () => this._handleOnline());
    window.addEventListener('offline', () => this._handleOffline());
  }

  _handleOnline() {
    this._online = true;
    this.dispatchEvent(new CustomEvent('online'));
    // Debounce: wait a moment for the connection to stabilise
    clearTimeout(this._syncTimer);
    this._syncTimer = setTimeout(() => this._runSync(), SYNC_DEBOUNCE_MS);
  }

  _handleOffline() {
    this._online = false;
    this.dispatchEvent(new CustomEvent('offline'));
  }

  // ── Main sync cycle ────────────────────────────────────────────────────────

  async _runSync() {
    if (this._isSyncing || !this._online) return;
    this._isSyncing = true;

    try {
      const [pushed, conflicts] = await this._pushPending();
      await this._pullDelta();
      this.dispatchEvent(new CustomEvent('sync:complete', { detail: { pushed, conflicts } }));
    } catch (err) {
      console.warn('[SyncService] Sync failed:', err.message);
    } finally {
      this._isSyncing = false;
    }
  }

  /** Manually trigger a sync (e.g. after user taps "Sync Now") */
  async triggerSync() {
    return this._runSync();
  }

  // ── Push: send queued offline ops to server ────────────────────────────────

  async _pushPending() {
    const pending = await getPendingOperations();
    if (!pending.length) return [0, 0];

    const operations = pending.map(op => ({
      op_type:   op.op_type,
      client_id: op.client_id,
      entity_id: op.entity_id,
      version:   op.version,
      payload:   op.payload,
      client_ts: op.client_ts,
    }));

    const { data } = await api.post('/sync', { operations });
    const results  = data.results || [];

    let pushed    = 0;
    let conflicts = 0;

    for (let i = 0; i < results.length; i++) {
      const result = results[i];
      const op     = pending[i];

      if (result.status === 'applied' || result.status === 'already_applied') {
        await markOperationSynced(op.local_id);
        pushed++;
      } else if (result.status === 'conflict') {
        conflicts++;
        this.dispatchEvent(new CustomEvent('sync:conflict', { detail: result }));
        // Mark as synced so we don't retry endlessly — app layer must resolve
        await markOperationSynced(op.local_id);
      }
      // 'error' ops are left in queue for manual retry
    }

    await clearSyncedOperations();
    return [pushed, conflicts];
  }

  // ── Pull: fetch server changes since last sync ─────────────────────────────

  async _pullDelta() {
    const since   = await getLastSyncTs();
    const params  = since ? { since } : {};
    const { data } = await api.get('/sync/delta', { params });

    // Notify all registered delta handlers
    for (const handler of this._deltaHandlers) {
      try { handler(data); } catch (_) {}
    }

    if (data.server_ts) await setLastSyncTs(data.server_ts);
  }

  /**
   * Register a callback to receive delta data on every pull.
   * Use this to update React state / context with fresh server data.
   *
   * @param {function} handler  Called with { orders, menu_items, tables, inventory, server_ts }
   */
  onDelta(handler) {
    this._deltaHandlers.push(handler);
    return () => {
      this._deltaHandlers = this._deltaHandlers.filter(h => h !== handler);
    };
  }

  // ── Hybrid execute: online → immediate API call, offline → queue ───────────

  /**
   * If online, executes `onlineFn` immediately and returns the result.
   * If offline, queues the operation and returns a local stub.
   *
   * @param {string}   opType      e.g. 'create_order'
   * @param {object}   payload     Body for the sync operation
   * @param {function} onlineFn    Async function that calls the live API
   * @param {object}   opts        { entity_id, version, localStub }
   * @returns {Promise<object>}
   */
  async queueOrExecute(opType, payload, onlineFn, opts = {}) {
    if (this._online) {
      try {
        return await onlineFn();
      } catch (err) {
        // Network error (not a 4xx): queue for later
        if (!err.response) {
          const local_id = await enqueueOperation(opType, payload, opts);
          return opts.localStub || { _offline: true, local_id };
        }
        throw err;
      }
    }

    const local_id = await enqueueOperation(opType, payload, opts);
    return opts.localStub || { _offline: true, local_id };
  }
}

const syncService = new SyncService();
export default syncService;
