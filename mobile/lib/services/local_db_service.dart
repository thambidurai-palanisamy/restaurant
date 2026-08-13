import 'dart:convert';
import 'package:sqflite/sqflite.dart';
import 'package:path/path.dart';

/// Offline-first local SQLite database for caching critical data
/// so the app can work without internet connectivity.
class LocalDbService {
  static final LocalDbService _instance = LocalDbService._();
  factory LocalDbService() => _instance;
  LocalDbService._();

  Database? _db;

  Future<Database> get database async {
    _db ??= await _initDb();
    return _db!;
  }

  Future<Database> _initDb() async {
    final dbPath = await getDatabasesPath();
    return openDatabase(
      join(dbPath, 'rms_local.db'),
      version: 2,
      onCreate: _createSchema,
      onUpgrade: (db, oldVersion, newVersion) async {
        if (oldVersion < 2) await _addV2Tables(db);
      },
    );
  }

  Future<void> _createSchema(Database db, int version) async {
    await db.execute('''
      CREATE TABLE menu_items (
        id            TEXT PRIMARY KEY,
        name          TEXT NOT NULL,
        description   TEXT,
        price         REAL NOT NULL,
        tax_rate      REAL DEFAULT 0,
        category_id   TEXT,
        category_name TEXT,
        is_available  INTEGER DEFAULT 1,
        is_veg        INTEGER DEFAULT 1,
        barcode       TEXT,
        synced_at     TEXT
      )
    ''');
    // Generic pending-operations queue (mirrors backend sync API)
    await db.execute('''
      CREATE TABLE pending_operations (
        local_id    TEXT PRIMARY KEY,
        op_type     TEXT NOT NULL,
        payload     TEXT NOT NULL,
        entity_id   TEXT,
        version     INTEGER,
        client_ts   TEXT NOT NULL,
        synced      INTEGER DEFAULT 0,
        created_at  TEXT NOT NULL
      )
    ''');
    // Legacy tables kept for backwards-compat
    await db.execute('''
      CREATE TABLE pending_orders (
        local_id    TEXT PRIMARY KEY,
        payload     TEXT NOT NULL,
        created_at  TEXT NOT NULL,
        synced      INTEGER DEFAULT 0
      )
    ''');
    await db.execute('''
      CREATE TABLE pending_bills (
        local_id    TEXT PRIMARY KEY,
        payload     TEXT NOT NULL,
        created_at  TEXT NOT NULL,
        synced      INTEGER DEFAULT 0
      )
    ''');
    // Tables snapshot for offline table-status display
    await db.execute('''
      CREATE TABLE restaurant_tables (
        id            TEXT PRIMARY KEY,
        table_number  TEXT NOT NULL,
        status        TEXT DEFAULT 'available',
        capacity      INTEGER DEFAULT 4,
        floor         TEXT DEFAULT 'Ground',
        synced_at     TEXT
      )
    ''');
    // Key-value store (e.g. last_sync_ts)
    await db.execute('''
      CREATE TABLE kv_store (
        key   TEXT PRIMARY KEY,
        value TEXT
      )
    ''');
  }

  Future<void> _addV2Tables(Database db) async {
    // Idempotent upgrade: add new tables if missing
    await db.execute('''
      CREATE TABLE IF NOT EXISTS pending_operations (
        local_id    TEXT PRIMARY KEY,
        op_type     TEXT NOT NULL,
        payload     TEXT NOT NULL,
        entity_id   TEXT,
        version     INTEGER,
        client_ts   TEXT NOT NULL,
        synced      INTEGER DEFAULT 0,
        created_at  TEXT NOT NULL
      )
    ''');
    await db.execute('''
      CREATE TABLE IF NOT EXISTS restaurant_tables (
        id            TEXT PRIMARY KEY,
        table_number  TEXT NOT NULL,
        status        TEXT DEFAULT 'available',
        capacity      INTEGER DEFAULT 4,
        floor         TEXT DEFAULT 'Ground',
        synced_at     TEXT
      )
    ''');
    await db.execute('''
      CREATE TABLE IF NOT EXISTS kv_store (
        key   TEXT PRIMARY KEY,
        value TEXT
      )
    ''');
  }

  // ── Menu Items ────────────────────────────────────────────────────────────
  Future<void> cacheMenuItems(List<Map<String, dynamic>> items) async {
    final db = await database;
    final batch = db.batch();
    batch.delete('menu_items');
    for (final item in items) {
      batch.insert('menu_items', {
        'id':            item['id'],
        'name':          item['name'],
        'description':   item['description'],
        'price':         double.parse(item['price'].toString()),
        'tax_rate':      double.parse((item['tax_rate'] ?? 0).toString()),
        'category_id':   item['category_id'],
        'category_name': item['category_name'],
        'is_available':  (item['is_available'] == true) ? 1 : 0,
        'is_veg':        (item['is_veg'] == true) ? 1 : 0,
        'barcode':       item['barcode'],
        'synced_at':     DateTime.now().toIso8601String(),
      });
    }
    await batch.commit(noResult: true);
  }

  Future<List<Map<String, dynamic>>> getCachedMenuItems() async {
    final db = await database;
    return db.query('menu_items', where: 'is_available = 1');
  }

  // ── Restaurant Tables ─────────────────────────────────────────────────────
  Future<void> cacheTables(List<Map<String, dynamic>> tables) async {
    final db = await database;
    final batch = db.batch();
    batch.delete('restaurant_tables');
    for (final t in tables) {
      batch.insert('restaurant_tables', {
        'id':           t['id'],
        'table_number': t['table_number'],
        'status':       t['status'] ?? 'available',
        'capacity':     (t['capacity'] as num?)?.toInt() ?? 4,
        'floor':        t['floor'] ?? 'Ground',
        'synced_at':    DateTime.now().toIso8601String(),
      });
    }
    await batch.commit(noResult: true);
  }

  Future<List<Map<String, dynamic>>> getCachedTables() async {
    final db = await database;
    return db.query('restaurant_tables', orderBy: 'table_number');
  }

  Future<void> updateTableStatus(String tableId, String status) async {
    final db = await database;
    await db.update(
      'restaurant_tables',
      {'status': status},
      where: 'id = ?',
      whereArgs: [tableId],
    );
  }

  // ── Generic Pending Operations Queue ─────────────────────────────────────
  Future<String> enqueuePendingOp({
    required String opType,
    required Map<String, dynamic> payload,
    String? entityId,
    int? version,
  }) async {
    final db      = await database;
    final localId = '${opType}_${DateTime.now().millisecondsSinceEpoch}_${payload.hashCode.abs()}';
    await db.insert('pending_operations', {
      'local_id':  localId,
      'op_type':   opType,
      'payload':   jsonEncode(payload),
      'entity_id': entityId,
      'version':   version,
      'client_ts': DateTime.now().toIso8601String(),
      'created_at': DateTime.now().toIso8601String(),
    });
    return localId;
  }

  Future<List<Map<String, dynamic>>> getPendingOps() async {
    final db   = await database;
    final rows = await db.query(
      'pending_operations',
      where: 'synced = 0',
      orderBy: 'created_at ASC',
    );
    return rows.map((row) => {
      ...row,
      'payload': jsonDecode(row['payload'] as String),
    }).toList();
  }

  Future<void> markOpSynced(String localId) async {
    final db = await database;
    await db.update(
      'pending_operations',
      {'synced': 1},
      where: 'local_id = ?',
      whereArgs: [localId],
    );
  }

  Future<int> getPendingOpCount() async {
    final db  = await database;
    final res = await db.rawQuery('SELECT COUNT(*) AS cnt FROM pending_operations WHERE synced = 0');
    return (res.first['cnt'] as int?) ?? 0;
  }

  // ── Pending Orders (offline queue — legacy, kept for compatibility) ────────
  Future<void> savePendingOrder(String localId, Map<String, dynamic> payload) async {
    final db = await database;
    await db.insert('pending_orders', {
      'local_id':   localId,
      'payload':    jsonEncode(payload),
      'created_at': DateTime.now().toIso8601String(),
    });
    // Also enqueue in the generic operations table for the sync service
    await enqueuePendingOp(opType: 'create_order', payload: payload);
  }

  Future<List<Map<String, dynamic>>> getPendingOrders() async {
    final db = await database;
    return db.query('pending_orders', where: 'synced = 0');
  }

  Future<void> markOrderSynced(String localId) async {
    final db = await database;
    await db.update('pending_orders', {'synced': 1}, where: 'local_id = ?', whereArgs: [localId]);
  }

  // ── Pending Bills ─────────────────────────────────────────────────────────
  Future<void> savePendingBill(String localId, Map<String, dynamic> payload) async {
    final db = await database;
    await db.insert('pending_bills', {
      'local_id':   localId,
      'payload':    jsonEncode(payload),
      'created_at': DateTime.now().toIso8601String(),
    });
    await enqueuePendingOp(opType: 'create_bill', payload: payload);
  }

  Future<List<Map<String, dynamic>>> getPendingBills() async {
    final db = await database;
    final rows = await db.query('pending_bills', where: 'synced = 0');
    return rows.map((r) => {...r, 'payload': jsonDecode(r['payload'] as String)}).toList();
  }

  Future<void> markBillSynced(String localId) async {
    final db = await database;
    await db.update('pending_bills', {'synced': 1}, where: 'local_id = ?', whereArgs: [localId]);
  }

  // ── Key-Value Store ───────────────────────────────────────────────────────
  Future<void> setKv(String key, String value) async {
    final db = await database;
    await db.insert('kv_store', {'key': key, 'value': value},
        conflictAlgorithm: ConflictAlgorithm.replace);
  }

  Future<String?> getKv(String key) async {
    final db  = await database;
    final res = await db.query('kv_store', where: 'key = ?', whereArgs: [key]);
    return res.isEmpty ? null : res.first['value'] as String?;
  }

  // ── Housekeeping ──────────────────────────────────────────────────────────
  Future<void> clearSynced() async {
    final db = await database;
    await db.delete('pending_orders',     where: 'synced = 1');
    await db.delete('pending_bills',      where: 'synced = 1');
    await db.delete('pending_operations', where: 'synced = 1');
  }
}
