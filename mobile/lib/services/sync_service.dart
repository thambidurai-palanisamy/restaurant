import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'api_service.dart';
import 'local_db_service.dart';
import 'connectivity_service.dart';

/// Sync result returned after a push cycle.
class SyncResult {
  final int pushed;
  final int conflicts;
  final int errors;
  final List<Map<String, dynamic>> conflictDetails;

  const SyncResult({
    required this.pushed,
    required this.conflicts,
    required this.errors,
    required this.conflictDetails,
  });
}

/// Sync Service — Local-First Architecture for Flutter
///
/// Responsibilities:
///  1. Push pending offline operations to POST /api/v1/sync
///  2. Pull server changes via GET /api/v1/sync/delta (cache refresh)
///  3. React to connectivity changes (auto-sync on reconnect)
///
/// Usage:
///   final sync = SyncService();
///   await sync.start();                         // start monitoring
///   await sync.queueOrExecute(...)              // hybrid execute
///   sync.addListener(() { ... });               // ChangeNotifier
class SyncService extends ChangeNotifier {
  static final SyncService _instance = SyncService._();
  factory SyncService() => _instance;
  SyncService._();

  final _api          = ApiService();
  final _localDb      = LocalDbService();
  final _connectivity = ConnectivityService();

  bool _isSyncing      = false;
  bool _isOnline       = true;
  int  _pendingCount   = 0;
  String? _lastError;

  bool   get isSyncing    => _isSyncing;
  bool   get isOnline     => _isOnline;
  int    get pendingCount => _pendingCount;
  String? get lastError   => _lastError;

  // ── Lifecycle ──────────────────────────────────────────────────────────────

  Future<void> start() async {
    await _connectivity.start();
    _isOnline = _connectivity.isOnline;

    _connectivity.onConnected(() async {
      _isOnline = true;
      notifyListeners();
      await Future.delayed(const Duration(seconds: 3)); // settle time
      await sync();
    });

    _connectivity.onDisconnected(() {
      _isOnline = false;
      notifyListeners();
    });

    // Refresh pending count on startup
    _pendingCount = await _localDb.getPendingOpCount();
    notifyListeners();
  }

  // ── Main sync ──────────────────────────────────────────────────────────────

  Future<SyncResult?> sync() async {
    if (_isSyncing || !_isOnline) return null;
    _isSyncing = true;
    _lastError = null;
    notifyListeners();

    try {
      final result = await _pushPending();
      await _pullDelta();
      _pendingCount = await _localDb.getPendingOpCount();
      notifyListeners();
      return result;
    } catch (e) {
      _lastError = e.toString();
      notifyListeners();
      return null;
    } finally {
      _isSyncing = false;
      notifyListeners();
    }
  }

  // ── Push pending ops to server ─────────────────────────────────────────────

  Future<SyncResult> _pushPending() async {
    final pending = await _localDb.getPendingOps();
    if (pending.isEmpty) {
      return const SyncResult(pushed: 0, conflicts: 0, errors: 0, conflictDetails: []);
    }

    final operations = pending.map((op) => {
      'op_type':   op['op_type'],
      'client_id': op['local_id'],
      'entity_id': op['entity_id'],
      'version':   op['version'],
      'payload':   op['payload'],
      'client_ts': op['client_ts'],
    }).toList();

    final response = await _api.post('/sync', data: {'operations': operations});
    final results  = (response.data['results'] as List?) ?? [];

    int pushed    = 0;
    int conflicts = 0;
    int errors    = 0;
    final conflictDetails = <Map<String, dynamic>>[];

    for (int i = 0; i < results.length; i++) {
      final result  = results[i] as Map<String, dynamic>;
      final localId = (pending[i]['local_id'] as String?) ?? '';

      switch (result['status']) {
        case 'applied':
        case 'already_applied':
          await _localDb.markOpSynced(localId);
          pushed++;
          break;
        case 'conflict':
          conflicts++;
          conflictDetails.add(result);
          // Mark synced so we don't retry — conflict must be resolved at app layer
          await _localDb.markOpSynced(localId);
          break;
        case 'error':
        default:
          errors++;
          // Leave in queue for next retry cycle
          break;
      }
    }

    await _localDb.clearSynced();
    return SyncResult(
      pushed: pushed,
      conflicts: conflicts,
      errors: errors,
      conflictDetails: conflictDetails,
    );
  }

  // ── Pull delta from server ─────────────────────────────────────────────────

  Future<Map<String, dynamic>> _pullDelta() async {
    final since      = await _localDb.getKv('last_sync_ts');
    final params     = since != null ? {'since': since} : <String, dynamic>{};
    final response   = await _api.get('/sync/delta', params: params);
    final data       = response.data as Map<String, dynamic>;

    // Refresh local caches from delta
    final menuItems = (data['menu_items'] as List?)?.cast<Map<String, dynamic>>();
    final tables    = (data['tables']     as List?)?.cast<Map<String, dynamic>>();

    if (menuItems != null && menuItems.isNotEmpty) {
      await _localDb.cacheMenuItems(menuItems);
    }
    if (tables != null && tables.isNotEmpty) {
      await _localDb.cacheTables(tables);
    }

    // Persist last sync timestamp for next delta pull
    if (data['server_ts'] != null) {
      await _localDb.setKv('last_sync_ts', data['server_ts'] as String);
    }

    return data;
  }

  // ── Hybrid execute ─────────────────────────────────────────────────────────

  /// If online, calls [onlineFn] and returns the result.
  /// If offline (or if [onlineFn] fails with a network error), queues the
  /// operation in the local SQLite pending_operations table and returns null.
  ///
  /// [opType]    e.g. 'create_order'
  /// [payload]   Data for the sync operation
  /// [onlineFn]  Async function that calls the live API
  /// [entityId]  Server-side entity ID (for update ops)
  /// [version]   Current version (for optimistic locking)
  Future<T?> queueOrExecute<T>({
    required String opType,
    required Map<String, dynamic> payload,
    required Future<T> Function() onlineFn,
    String? entityId,
    int?    version,
  }) async {
    if (_isOnline) {
      try {
        return await onlineFn();
      } catch (e) {
        // Only queue genuine network errors (not 4xx business logic errors)
        final isNetworkError = e.toString().contains('SocketException') ||
            e.toString().contains('Connection') ||
            e.toString().contains('timeout');
        if (!isNetworkError) rethrow;
      }
    }

    // Offline path
    await _localDb.enqueuePendingOp(
      opType:   opType,
      payload:  payload,
      entityId: entityId,
      version:  version,
    );
    _pendingCount = await _localDb.getPendingOpCount();
    notifyListeners();
    return null;
  }
}
