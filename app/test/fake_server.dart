import 'dart:convert';

import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

/// A fake server with the same rules as the real one: append-only, pulls in order, `more` when cut short.
class FakeServer {
  final rows = <(int, String, int, String)>[];
  final pushes = <int>[];
  final auth = <String?>[];
  int pageCap = 1000;

  /// Like the real server: one bad record refuses the whole push, with this status.
  bool Function(String id) refuse = (_) => false;
  int refuseWith = 422;

  /// Answers everything with this instead: a server in trouble, or a Wi-Fi sign-in page.
  http.Response? instead;

  /// No answer at all: the device is offline.
  bool down = false;

  http.Client client() => MockClient((req) async {
        auth.add(req.headers['authorization']);
        if (down) throw http.ClientException('offline');
        if (instead != null) return instead!;
        if (req.method == 'POST' && req.url.path == '/records') {
          final body = jsonDecode(req.body) as Map<String, Object?>;
          final list = (body['records'] as List).cast<Map<String, Object?>>();
          pushes.add(list.length);
          if (list.any((r) => refuse(r['id'] as String))) return http.Response(jsonEncode({'error': 'secret detail'}), refuseWith);
          var accepted = 0;
          for (final r in list) {
            if (rows.any((x) => x.$2 == r['id'] && x.$3 == r['version'])) continue;
            rows.add((rows.length + 1, r['id'] as String, r['version'] as int, r['envelope'] as String));
            accepted++;
          }
          return http.Response(jsonEncode({'accepted': accepted, 'duplicates': []}), 200);
        }
        if (req.method == 'GET' && req.url.path == '/records') {
          final after = int.parse(req.url.queryParameters['after']!);
          final limit = int.parse(req.url.queryParameters['limit']!);
          final page = rows.where((r) => r.$1 > after).take(limit < pageCap ? limit : pageCap).toList();
          final more = page.length == pageCap && rows.where((r) => r.$1 > after).length > pageCap;
          return http.Response(
              jsonEncode({
                'records': [for (final r in page) {'seq': r.$1, 'id': r.$2, 'version': r.$3, 'envelope': r.$4}],
                'next': page.isEmpty ? after : page.last.$1,
                if (more) 'more': true,
              }),
              200);
        }
        if (req.method == 'POST' && req.url.path == '/pair/complete') {
          final b = jsonDecode(req.body) as Map<String, Object?>;
          if (b['code'] != '123456') return http.Response(jsonEncode({'error': 'That code is wrong or has run out.'}), 401);
          return http.Response(jsonEncode({'device_id': 'dev-2', 'token': 'tok-2'}), 200);
        }
        return http.Response('{}', 404);
      });
}
