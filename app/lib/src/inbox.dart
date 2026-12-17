// The Inbox (owner, 2026-12-17): links, reels and thoughts shared or written down, kept as sealed
// records until they are used. Only the link and the owner's own words are kept; nothing is
// fetched from the link. The same JSON and the same rules as the website (web/src/inbox.ts); both
// run the cases in web/src/share-cases.json.

import 'board.dart';
import 'model.dart';

const ideas = ['plan', 'health', 'money', 'people', 'learn'];
const ideaLabel = {'plan': 'Plan', 'health': 'Health', 'money': 'Money', 'people': 'People', 'learn': 'Learn'};
const inboxStatuses = ['new', 'used', 'away'];
const inboxStatusLabel = {'new': 'New', 'used': 'Used', 'away': 'Put away'};
const _maxTitle = 200, _maxUrl = 2000, _maxNote = 5000, _maxTags = 10, _maxTag = 30;

// ------------------------------------------------------------------ what was shared

final _link = RegExp('https?://[^\\s<>"\']+', caseSensitive: false);
final _linkOnly = RegExp('^https?://[^\\s<>"\']+\$', caseSensitive: false);
final _scheme = RegExp('^https?://', caseSensitive: false);
final _www = RegExp(r'^www\.', caseSensitive: false);
final _spaces = RegExp(r'\s+');
final _tail = RegExp(r'[.,;:!?)\]]+$');
final _real = RegExp(r'[^\s.,;:!?()[\]]');
const _sites = [
  ('Instagram', ['instagram.com']),
  ('YouTube', ['youtube.com', 'youtu.be']),
  ('WhatsApp', ['whatsapp.com', 'wa.me']),
  ('Facebook', ['facebook.com', 'fb.watch']),
  ('X', ['x.com', 'twitter.com']),
  ('LinkedIn', ['linkedin.com']),
  ('Reddit', ['reddit.com']),
  ('Telegram', ['t.me']),
];

/// Only web links are ever opened.
bool isLink(String v) => _linkOnly.hasMatch(v);

/// "Instagram" for a site we know, otherwise its address.
String sourceOf(String url) {
  final host = url.replaceFirst(_scheme, '').split(RegExp('[/?#]')).first.split('@').last.replaceFirst(_www, '');
  final h = host.toLowerCase();
  for (final (name, ends) in _sites) {
    if (ends.any((e) => h == e || h.endsWith('.$e'))) return name;
  }
  return host;
}

/// Without the marks that say who shared it (igsh, si, utm_…). Everything else stays as it was.
String _cleanUrl(String url) {
  final hash = url.indexOf('#');
  final head = hash < 0 ? url : url.substring(0, hash);
  final q = head.indexOf('?');
  if (q < 0) return url;
  final keep = head.substring(q + 1).split('&').where((p) {
    final k = p.split('=').first.toLowerCase();
    return p.isNotEmpty && !k.startsWith('utm_') && !const ['igsh', 'igshid', 'fbclid', 'gclid'].contains(k) && !(k == 'si' && sourceOf(url) == 'YouTube');
  }).join('&');
  return head.substring(0, q) + (keep.isEmpty ? '' : '?$keep') + (hash < 0 ? '' : url.substring(hash));
}

/// Splits shared text into a title, the first link and the rest.
({String title, String? url, String note}) readShared(String text, [String subject = '']) {
  final found = _link.firstMatch(text)?.group(0)!.replaceFirst(_tail, '');
  final url = found == null ? null : _cleanUrl(found);
  final lines = [
    for (final l in (found == null ? text : text.replaceFirst(found, '')).split(RegExp(r'\r?\n')))
      if (_real.hasMatch(l)) l.replaceAll(_spaces, ' ').trim(),
  ];
  var title = subject.replaceAll(_spaces, ' ').trim();
  if (lines.isNotEmpty && (title.isEmpty || lines.first == title)) title = lines.removeAt(0);
  if (title.length > _maxTitle) {
    lines.insert(0, title);
    title = '${title.substring(0, _maxTitle - 1)}…';
  }
  return (title: title.isEmpty && url != null ? '${sourceOf(url)} link' : title, url: url, note: lines.join('\n'));
}

/// "#Garden, home home" → garden, home.
List<String> readTags(String text) => {
      for (final t in text.split(RegExp(r'[\s,]+')))
        if (t.replaceFirst(RegExp('^#+'), '') case final w when w.isNotEmpty) (w.length > _maxTag ? w.substring(0, _maxTag) : w).toLowerCase(),
    }.take(_maxTags).toList();

// ------------------------------------------------------------------ records

bool _str(Object? v, int max, [int min = 0]) => v is String && v.length <= max && v.trim().length >= min;

class InboxItem extends Rec {
  InboxItem(super.m);
  String get title => m['title'] as String;
  String? get url => m['url'] as String?;
  String get note => m['note'] as String;
  String? get idea => m['idea'] as String?;
  List<String> get tags => (m['tags'] as List).cast<String>();
  String get area => m['area'] as String;
  String get status => m['status'] as String;

  /// The project it is filed under.
  String? get projectId => m['projectId'] as String?;

  /// The words a task, plan or note gets: the title and the link.
  String get words => url == null ? title : '$title $url';

  static bool valid(Json v) =>
      _str(v['title'], _maxTitle, 1) && _str(v['note'], _maxNote) && (v['url'] == null || (_str(v['url'], _maxUrl) && isLink(v['url'] as String))) &&
      (v['idea'] == null || ideas.contains(v['idea'])) && areas.contains(v['area']) && inboxStatuses.contains(v['status']) &&
      v['tags'] is List && (v['tags'] as List).length <= _maxTags && (v['tags'] as List).every((t) => _str(t, _maxTag, 1)) &&
      (v['madeId'] == null || _str(v['madeId'], 100, 1)) && (v['projectId'] == null || _str(v['projectId'], 100, 1));

  static InboxItem _checked(Json v) {
    final title = (v['title'] as String).trim(), url = (v['url'] as String?)?.trim() ?? '', note = (v['note'] as String).trim();
    if (title.isEmpty) throw ArgumentError('Paste a link or write something first.');
    if (title.length > _maxTitle) throw ArgumentError('Keep the title under $_maxTitle letters.');
    if (url.isNotEmpty && (!isLink(url) || url.length > _maxUrl)) throw ArgumentError('A link starts with https:// or http://.');
    if (note.length > _maxNote) throw ArgumentError('Keep the note under 5,000 letters.');
    return InboxItem({
      for (final e in v.entries)
        if (e.value != null && !(e.key == 'url' && url.isEmpty)) e.key: switch (e.key) { 'title' => title, 'url' => url, 'note' => note, _ => e.value },
    });
  }

  static InboxItem fresh({required String title, String? url, String note = '', String? idea, List<String> tags = const [], required String area, required DateTime now, required String id}) =>
      _checked({'type': 'inbox', 'id': id, 'version': 1, 'created': isoOf(now), 'title': title, 'url': url, 'note': note, 'idea': idea, 'tags': tags, 'area': area, 'status': 'new'});

  /// The next version; null in [patch] takes a field off.
  InboxItem changed(DateTime now, Json patch) => _checked(bump(now, patch));
}

/// Newest first. A change does not move an item: the day it was first kept ([since]) counts.
List<({InboxItem item, String since})> inboxList(Iterable<InboxItem> all) {
  final first = <String, String>{};
  for (final i in all) {
    final seen = first[i.id];
    if (seen == null || i.created.compareTo(seen) < 0) first[i.id] = i.created;
  }
  return [for (final i in latestOf(all)) (item: i, since: first[i.id]!)]..sort((a, b) => b.since.compareTo(a.since));
}

/// The same link, kept before.
InboxItem? sameLink(Iterable<({InboxItem item, String since})> all, String? url) => url == null ? null : all.where((x) => x.item.url == url).firstOrNull?.item;
