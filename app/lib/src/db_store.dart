// The phone's own store: locked records in SQLite (still sealed, exactly as the server has them),
// the locked vault header, the server link and the sync position.

import 'dart:convert';
import 'dart:typed_data';

import 'package:path/path.dart' as p;
import 'package:sqflite/sqflite.dart';

import 'app_state.dart';
import 'sync.dart';

class DbStore implements PhoneStore {
  DbStore._(this.db);
  final Database db;

  static Future<DbStore> open({String name = 'prfc.db'}) async {
    final path = p.join(await getDatabasesPath(), name);
    final db = await openDatabase(path, version: 1, onCreate: (db, _) async {
      await db.execute('create table records (id text not null, version integer not null, envelope blob not null, '
          'pushed integer not null, primary key (id, version))');
      await db.execute('create table meta (k text primary key, v blob not null)');
    });
    return DbStore._(db);
  }

  Future<Uint8List?> _get(String k) async {
    final rows = await db.query('meta', where: 'k = ?', whereArgs: [k]);
    return rows.isEmpty ? null : rows.first['v'] as Uint8List;
  }

  Future<void> _set(String k, List<int> v) =>
      db.insert('meta', {'k': k, 'v': Uint8List.fromList(v)}, conflictAlgorithm: ConflictAlgorithm.replace);

  Future<Uint8List?> header() => _get('header');
  Future<void> setHeader(Uint8List h) => _set('header', h);

  Future<ServerLink?> link() async {
    final v = await _get('link');
    return v == null ? null : ServerLink.fromJson(jsonDecode(utf8.decode(v)));
  }

  Future<void> setLink(ServerLink l) => _set('link', utf8.encode(jsonEncode(l.toJson())));

  @override
  Future<int> getCursor() async {
    final v = await _get('cursor');
    return v == null ? 0 : int.parse(utf8.decode(v));
  }

  @override
  Future<void> setCursor(int seq) => _set('cursor', utf8.encode('$seq'));

  StoredRecord _row(Map<String, Object?> r) => StoredRecord(r['id'] as String, r['version'] as int, r['envelope'] as Uint8List);

  @override
  Future<List<StoredRecord>> pending(int limit) async =>
      (await db.query('records', where: 'pushed = 0', limit: limit)).map(_row).toList();

  @override
  Future<void> markPushed(List<StoredRecord> records) async {
    final b = db.batch();
    for (final r in records) {
      b.update('records', {'pushed': 1}, where: 'id = ? and version = ?', whereArgs: [r.id, r.version]);
    }
    await b.commit(noResult: true);
  }

  Future<bool> _insert(StoredRecord r, int pushed) async {
    // Asked first: what insert returns for an ignored row differs between platforms.
    final seen = await db.query('records', columns: ['id'], where: 'id = ? and version = ?', whereArgs: [r.id, r.version]);
    if (seen.isNotEmpty) return false;
    await db.insert('records', {'id': r.id, 'version': r.version, 'envelope': r.envelope, 'pushed': pushed},
        conflictAlgorithm: ConflictAlgorithm.ignore);
    return true;
  }

  @override
  Future<bool> addPulled(StoredRecord r) => _insert(r, 1);

  @override
  Future<bool> add(StoredRecord r) => _insert(r, 0);

  @override
  Future<List<StoredRecord>> all() async => (await db.query('records')).map(_row).toList();

  @override
  Future<List<StoredRecord>> versions(String id) async =>
      (await db.query('records', where: 'id = ?', whereArgs: [id], orderBy: 'version desc')).map(_row).toList();
}
