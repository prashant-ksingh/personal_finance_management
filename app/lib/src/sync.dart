// The PRFC server, as the phone sees it: the same protocol as the website
// (web/src/api.ts and sync.ts). Only ciphertext crosses this line.

import 'dart:convert';
import 'dart:typed_data';

import 'package:http/http.dart' as http;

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
  final res = await http.Response.fromStream(await c.send(req));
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
  Future<int> getCursor() async => _cursor;
  @override
  Future<void> setCursor(int seq) async => _cursor = seq;
}

const pushBatch = 500;
const pullBatch = 1000;
const pushBytes = 1200 * 1024;
int _sent(StoredRecord r) => (r.envelope.length / 3).ceil() * 4 + 80;

/// Sends what this phone wrote, then fetches what other devices wrote. Returns the new records.
Future<({int pushed, List<StoredRecord> pulled})> syncOnce(RecordStore store, Api api) async {
  var pushed = 0;
  for (;;) {
    final queued = await store.pending(pushBatch);
    if (queued.isEmpty) break;
    // The old "profile" id is refused by the server and would block every push after it:
    // keep it on this phone (it still reads) but take it off the queue.
    final legacy = queued.where((r) => r.id == legacyProfileId).toList();
    if (legacy.isNotEmpty) await store.markPushed(legacy);
    final waiting = queued.where((r) => r.id != legacyProfileId).toList();
    if (waiting.isEmpty) {
      if (queued.length < pushBatch) break;
      continue;
    }
    var bytes = _sent(waiting[0]);
    var n = 1;
    while (n < waiting.length && bytes + _sent(waiting[n]) <= pushBytes) {
      bytes += _sent(waiting[n++]);
    }
    final batch = waiting.sublist(0, n);
    pushed += await api.push(batch);
    await store.markPushed(batch);
    if (queued.length < pushBatch && n == waiting.length) break;
  }

  final pulled = <StoredRecord>[];
  var after = await store.getCursor();
  for (;;) {
    final res = await api.pull(after, pullBatch);
    for (final (_, r) in res.records) {
      if (await store.addPulled(r)) pulled.add(r);
    }
    if (res.next > after) {
      after = res.next;
      await store.setCursor(after);
    }
    if (res.records.length < pullBatch && !(res.more && res.records.isNotEmpty)) break;
  }
  return (pushed: pushed, pulled: pulled);
}
