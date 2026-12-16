// The PRFC server, as the phone sees it: the same protocol as the website
// (web/src/api.ts and sync.ts). Only ciphertext crosses this line.

import 'dart:convert';
import 'dart:typed_data';

import 'package:http/http.dart' as http;

import 'board.dart' show isoOf, kindLabel;
import 'model.dart' show legacyProfileId;

class StoredRecord {
  StoredRecord(this.id, this.version, this.envelope);
  final String id;
  final int version;
  final Uint8List envelope;
}

class ServerLink {
  ServerLink(this.base, this.token, this.deviceId);
  final String base;
  final String token;
  final String deviceId;

  Map<String, String> toJson() => {'base': base, 'token': token, 'deviceId': deviceId};
  static ServerLink? fromJson(Object? v) {
    if (v is! Map || v['base'] is! String || v['token'] is! String || v['deviceId'] is! String) return null;
    return ServerLink(v['base'] as String, v['token'] as String, v['deviceId'] as String);
  }
}

/// No answer at all: offline, or the server is down.
const noAnswer = 0;

/// Something answered, but not our server: a Wi-Fi sign-in page, a wrong address.
const notOurServer = 1;

class ApiError implements Exception {
  ApiError(this.status, this.message);
  final int status;
  final String message;
  @override
  String toString() => message;
}

String _trim(String base) => base.replaceAll(RegExp(r'/+$'), '');

Future<Map<String, Object?>> _call(http.Client c, String method, Uri url, {Map<String, String>? headers, Object? body}) async {
  final req = http.Request(method, url);
  if (headers != null) req.headers.addAll(headers);
  if (body != null) req.body = jsonEncode(body);
  final http.Response res;
  try {
    res = await http.Response.fromStream(await c.send(req));
  } catch (_) {
    throw ApiError(noAnswer, 'The server could not be reached.');
  }
  Object? json;
  try {
    json = jsonDecode(res.body);
  } catch (_) {
    json = null;
  }
  final map = json is Map<String, Object?> ? json : <String, Object?>{};
  if (res.statusCode < 200 || res.statusCode >= 300) {
    throw ApiError(res.statusCode, map['error'] is String ? map['error'] as String : 'server said ${res.statusCode}');
  }
  if (json is! Map) throw ApiError(notOurServer, 'Something other than the PRFC server answered.');
  return map;
}

class PullResult {
  PullResult(this.records, this.next, this.more);
  final List<(int, StoredRecord)> records;
  final int next;
  final bool more;
}

class Api {
  Api(String base, this.token, {http.Client? client})
      : root = _trim(base),
        client = client ?? http.Client();
  final String root;
  final String token;
  final http.Client client;

  Map<String, String> get _headers => {'authorization': 'Bearer $token', 'content-type': 'application/json'};

  Future<int> push(List<StoredRecord> records) async {
    final res = await _call(client, 'POST', Uri.parse('$root/records'), headers: _headers, body: {
      'records': [
        for (final r in records) {'id': r.id, 'version': r.version, 'envelope': base64Encode(r.envelope)},
      ],
    });
    return (res['accepted'] as int?) ?? 0;
  }

  Future<PullResult> pull(int after, int limit) async {
    final res = await _call(client, 'GET', Uri.parse('$root/records?after=$after&limit=$limit'), headers: _headers);
    final rows = (res['records'] as List? ?? const []).cast<Map<String, Object?>>();
    return PullResult(
      [
        for (final r in rows)
          (r['seq'] as int, StoredRecord(r['id'] as String, r['version'] as int, base64Decode(r['envelope'] as String))),
      ],
      res['next'] as int? ?? after,
      res['more'] == true,
    );
  }
}

/// The new device's side of pairing: the code from a linked device gives this phone its own login.
Future<ServerLink> completePairing(String base, String code, String name, {http.Client? client}) async {
  final c = client ?? http.Client();
  final res = await _call(c, 'POST', Uri.parse('${_trim(base)}/pair/complete'),
      headers: {'content-type': 'application/json'}, body: {'code': code, 'name': name});
  return ServerLink(_trim(base), res['token'] as String, res['device_id'] as String);
}

/// What the website's "Pair a new device" QR code carries: the server, the one-time code and
/// the locked vault header (useless without the password).
class PairingCode {
  PairingCode(this.server, this.code, this.header);
  final String server;
  final String code;
  final Uint8List header;

  static PairingCode? parse(String text) {
    Object? v;
    try {
      v = jsonDecode(text);
    } catch (_) {
      return null;
    }
    if (v is! Map || v['prfc'] != 1 || v['server'] is! String || v['code'] is! String || v['header'] is! String) return null;
    final server = v['server'] as String;
    final uri = Uri.tryParse(server);
    if (uri == null || !(uri.scheme == 'https' || uri.scheme == 'http') || uri.host.isEmpty) return null;
    try {
      final header = base64Decode(v['header'] as String);
      if (header.isEmpty || header.length > 4096) return null;
      return PairingCode(server, v['code'] as String, header);
    } catch (_) {
      return null;
    }
  }
}

/// Where the phone keeps the locked records and its sync position.
abstract class RecordStore {
  Future<List<StoredRecord>> pending(int limit);
  Future<void> markPushed(List<StoredRecord> records);
  /// False when this version is already here.
  Future<bool> addPulled(StoredRecord r);
  Future<bool> add(StoredRecord r);
  Future<List<StoredRecord>> all();

  /// Every stored version of one record, newest first.
  Future<List<StoredRecord>> versions(String id);
  Future<int> getCursor();
  Future<void> setCursor(int seq);
}

class MemoryStore implements RecordStore {
  final _rows = <String, (StoredRecord, bool)>{};
  int _cursor = 0;
  String _key(StoredRecord r) => '${r.id}:${r.version}';

  @override
  Future<List<StoredRecord>> pending(int limit) async => _rows.values.where((e) => !e.$2).map((e) => e.$1).take(limit).toList();
  @override
  Future<void> markPushed(List<StoredRecord> records) async {
    for (final r in records) {
      final row = _rows[_key(r)];
      if (row != null) _rows[_key(r)] = (row.$1, true);
    }
  }

  @override
  Future<bool> addPulled(StoredRecord r) async {
    if (_rows.containsKey(_key(r))) return false;
    _rows[_key(r)] = (r, true);
    return true;
  }

  @override
  Future<bool> add(StoredRecord r) async {
    if (_rows.containsKey(_key(r))) return false;
    _rows[_key(r)] = (r, false);
    return true;
  }

  @override
  Future<List<StoredRecord>> all() async => _rows.values.map((e) => e.$1).toList();
  @override
  Future<List<StoredRecord>> versions(String id) async =>
      _rows.values.map((e) => e.$1).where((r) => r.id == id).toList()..sort((a, b) => b.version - a.version);
  @override
  Future<int> getCursor() async => _cursor;
  @override
  Future<void> setCursor(int seq) async => _cursor = seq;
}

const pushBatch = 500;
const pullBatch = 1000;
const pushBytes = 1200 * 1024;

/// The server's answers that mean "not this record, ever", unlike a busy or broken server.
const _refusedStatus = [400, 413, 422];

/// Why a sync failed, in plain words for the screen. Never the server's own text.
String syncProblem(Object e) {
  if (e is! ApiError) return 'Something went wrong on this device. Close the app, open it and try again.';
  if (e.status == noAnswer) return 'No connection to the server. Your changes are safe here and will go when it is back.';
  if (e.status == notOurServer) return 'Something other than the PRFC server answered. If this Wi-Fi has a sign-in page, sign in first.';
  if (e.status == 401) return 'This phone was removed from the board. What is already here stays here, but nothing new is sent or received.';
  if (e.status == 429) return 'The server asked us to wait. Your changes are safe here and will go in a few minutes.';
  if (e.status >= 500) return 'The server has a problem. Your changes are safe here and will go when it is fixed.';
  return 'The server did not accept the request. Your changes are safe here.';
}

/// For records the server refused: they stay here and are tried again at every sync.
String refusedNote(int n) => switch (n) {
      0 => '',
      1 => '1 item could not be sent: the server did not accept it. It is safe here; everything else was sent.',
      _ => '$n items could not be sent: the server did not accept them. They are safe here; everything else was sent.',
    };

/// Opens and seals with the board that is open now; both throw once it is locked.
class Keys {
  Keys({required this.open, required this.seal});

  /// The record as JSON, or null when it belongs to the other board.
  final Map<String, Object?>? Function(StoredRecord) open;
  final StoredRecord Function(Map<String, Object?>) seal;
}

/// The version a save can use: one already taken gets the next free one.
Future<int> freeVersion(RecordStore store, String id, int version) async {
  final rows = await store.versions(id);
  return rows.any((r) => r.version == version) ? rows.first.version + 1 : version;
}

const _names = {'limit': 'spending limit', 'file': 'bill or statement'};

/// What to say when a record was changed here and on another device before either synced.
String clashNote(List<Map<String, Object?>> kept) => {
      for (final r in kept) r['type'] == null ? kindLabel[r['kind']]!.toLowerCase() : _names[r['type']] ?? '${r['type']}',
    }.map((n) => "Your $n was also changed on another device. This device's version was kept.").join(' ');

bool _same(Uint8List a, Uint8List b) {
  if (a.length != b.length) return false;
  for (var i = 0; i < a.length; i++) {
    if (a[i] != b[i]) return false;
  }
  return true;
}

int _sent(StoredRecord r) => (r.envelope.length / 3).ceil() * 4 + 80;

/// Sends what this phone wrote, then fetches what other devices wrote. Returns the new records.
Future<({int pushed, List<StoredRecord> pulled, int refused, int resaved, List<Map<String, Object?>> clashes})> syncOnce(RecordStore store, Api api, {Keys? keys}) async {
  var pushed = 0;
  final refused = <(String, int)>{};

  // One bad record refuses the whole push: halve it until the bad one stands alone, and set that one aside.
  Future<void> send(List<StoredRecord> batch) async {
    try {
      pushed += await api.push(batch);
      await store.markPushed(batch);
    } on ApiError catch (e) {
      if (!_refusedStatus.contains(e.status)) rethrow;
      if (batch.length == 1) {
        refused.add((batch[0].id, batch[0].version));
        return;
      }
      final half = (batch.length / 2).ceil();
      await send(batch.sublist(0, half));
      await send(batch.sublist(half));
    }
  }

  Future<void> pushAll() async {
    for (;;) {
      final queued = (await store.pending(pushBatch + refused.length)).where((r) => !refused.contains((r.id, r.version))).toList();
      if (queued.isEmpty) break;
      // The old "profile" id is refused by the server and would block every push after it:
      // keep it on this phone (it still reads) but take it off the queue.
      final legacy = queued.where((r) => r.id == legacyProfileId).toList();
      if (legacy.isNotEmpty) await store.markPushed(legacy);
      final waiting = queued.where((r) => r.id != legacyProfileId).toList();
      if (waiting.isEmpty) continue;
      var bytes = _sent(waiting[0]);
      var n = 1;
      while (n < waiting.length && bytes + _sent(waiting[n]) <= pushBytes) {
        bytes += _sent(waiting[n++]);
      }
      await send(waiting.sublist(0, n));
    }
  }

  await pushAll();

  final pulled = <StoredRecord>[];
  final arrived = <(String, int)>{};
  final clashes = <Map<String, Object?>>[];
  var resaved = 0;

  // The same version of a record was written here and on another device. Both stay in the history;
  // what this phone shows is saved once more as the newest version, so every device ends the same.
  Future<void> settle(String id, List<StoredRecord> theirs, Keys k) async {
    final rows = await store.versions(id);
    final own = rows.where((r) => !arrived.contains((r.id, r.version))).toList();
    bool clashed(StoredRecord r) => theirs.any((t) => t.version == r.version);
    Map<String, Object?>? keep;
    if (own.any((r) => clashed(r) && k.open(r) != null)) {
      final mine = own.firstWhere((r) => k.open(r) != null);
      keep = k.open(mine)!;
      if (theirs.any((t) => k.open(t) != null)) clashes.add(keep);
      if (mine.version == rows.first.version && !clashed(mine)) return; // a newer version of ours already settles it
    } else {
      // Ours belongs to the other board on this phone: take theirs, it is this board's.
      for (final t in [...theirs]..sort((a, b) => b.version - a.version)) {
        keep ??= k.open(t);
      }
      if (keep == null) return;
    }
    await store.add(k.seal({...keep, 'version': rows.first.version + 1, 'created': isoOf(DateTime.now())}));
    resaved++;
  }

  var after = await store.getCursor();
  for (;;) {
    final res = await api.pull(after, pullBatch);
    final theirs = <String, List<StoredRecord>>{};
    for (final (_, r) in res.records) {
      if (await store.addPulled(r)) {
        pulled.add(r);
        arrived.add((r.id, r.version));
      } else if (keys != null) {
        final ours = (await store.versions(r.id)).where((x) => x.version == r.version).firstOrNull;
        if (ours != null && !_same(ours.envelope, r.envelope)) theirs.putIfAbsent(r.id, () => []).add(r);
      }
    }
    // Before the cursor moves: if this stops half way, the next sync does it again.
    if (keys != null) {
      for (final e in theirs.entries) {
        await settle(e.key, e.value, keys);
      }
    }
    if (res.next > after) {
      after = res.next;
      await store.setCursor(after);
    }
    if (res.records.length < pullBatch && !(res.more && res.records.isNotEmpty)) break;
  }
  if (resaved > 0) await pushAll();
  return (pushed: pushed, pulled: pulled, refused: refused.length, resaved: resaved, clashes: clashes);
}
