// Search on this phone only, forgiving of spelling (owner, 2026-12-17). The same rules as the
// website (web/src/search.ts); both answer the same cases (web/src/search-cases.json).

class Doc {
  const Doc({required this.id, required this.tab, required this.title, required this.text, required this.at, this.amount});
  final String id;
  final String tab;
  final String title;

  /// More words that find this record: status, category, note, person.
  final String text;

  /// Newest first among equally good finds.
  final String at;

  /// Paise: "15000", "15,000" and "15k" find ₹15,000.
  final int? amount;
}

/// found: the words are there. fixed: nothing for the words as typed, one word is clearly closest.
/// suggest: several are equally close, so ask. none: nothing near.
enum Found { empty, found, fixed, suggest, none }

class Answer<T extends Doc> {
  const Answer(this.mode, this.used, {this.hits = const [], this.options = const []});
  final Found mode;

  /// The words the hits are for: as typed, or put right.
  final String used;
  final List<T> hits;
  final List<String> options;
}

const _maxOptions = 5;
const _accents = 'àáâãäåāăąçćčďèéêëēėęěìíîïīįñńňòóôõöøōőŕřśšşťùúûüūůűųýÿžźż';
const _plain = 'aaaaaaaaacccdeeeeeeeeiiiiiinnnoooooooorrssstuuuuuuuuyyzzz';
final _plainOf = {for (var i = 0; i < _accents.length; i++) _accents.codeUnitAt(i): _plain.codeUnitAt(i)};
String _fold(String s) => String.fromCharCodes(s.toLowerCase().codeUnits.map((c) => _plainOf[c] ?? c));

final _word = RegExp(r'\d+(?:\.\d+)?k(?![\p{L}\p{M}\p{N}])|\d+(?:\.\d+)?(?![\p{L}\p{M}\p{N}])|[\p{L}\p{M}\p{N}]+', unicode: true);
final _ending = RegExp(r"['’]s(?![\p{L}\p{M}\p{N}])", unicode: true);
final _quote = RegExp("['’]");
final _comma = RegExp(r'(\d),(?=\d{2,3}(?!\d))');
final _thousands = RegExp(r'^\d+(\.\d+)?k$');
final _digit = RegExp(r'\d');
final _digitFirst = RegExp(r'^\d');

String _number(num x) {
  final s = ((x * 100).round() / 100).toString();
  return s.endsWith('.0') ? s.substring(0, s.length - 2) : s;
}

/// Lower case, no accents or punctuation; "Ravi's" is ravi, "15,000" and "15k" are 15000.
List<String> words(String s) {
  final t = _fold(s).replaceAll(_ending, '').replaceAll(_quote, '').replaceAllMapped(_comma, (m) => m[1]!);
  return [
    for (final m in _word.allMatches(t))
      if (_thousands.hasMatch(m[0]!))
        _number(double.parse(m[0]!.substring(0, m[0]!.length - 1)) * 1000)
      else if (m[0]!.contains('.'))
        _number(double.parse(m[0]!))
      else
        m[0]!,
  ];
}

class SearchIndex<T extends Doc> {
  SearchIndex(this.docs) {
    void put(String w, int at) => (vocab[w] ??= []).add(at);
    for (var i = 0; i < docs.length; i++) {
      final d = docs[i];
      final title = words(d.title).toSet();
      titles.add(title.join(' '));
      for (final w in title) {
        put(w, i * 2);
      }
      for (final w in {...words(d.text), if (d.amount != null) _number(d.amount! / 100)}) {
        if (!title.contains(w)) put(w, i * 2 + 1);
      }
    }
  }
  final List<T> docs;
  final titles = <String>[];

  /// For each word: where it is, as the record's place × 2, + 1 when it is not in the title.
  final vocab = <String, List<int>>{};
}

/// 0 the word, 1 its start, 2 inside it, null not at all. Numbers are found from their start only.
int? _fit(String q, String w) {
  if (w == q) return 0;
  if (w.startsWith(q)) return 1;
  return q.length > 1 && !_digitFirst.hasMatch(q) && w.contains(q) ? 2 : null;
}

/// "slry" is "salary" with vowels left out.
bool _vowelsMissing(String q, String w) {
  var i = 0;
  for (var j = 0; j < w.length; j++) {
    if (i < q.length && w[j] == q[i]) {
      i++;
    } else if (!'aeiou'.contains(w[j])) {
      return false;
    }
  }
  return i == q.length;
}

/// Letters to change, add, drop or swap with their neighbour; more than [max] counts as max + 1.
int _distance(String a, String b, int max) {
  if ((a.length - b.length).abs() > max) return max + 1;
  var before = <int>[];
  var last = [for (var j = 0; j <= b.length; j++) j];
  for (var i = 1; i <= a.length; i++) {
    final row = [i];
    var least = i;
    for (var j = 1; j <= b.length; j++) {
      final same = a.codeUnitAt(i - 1) == b.codeUnitAt(j - 1);
      var d = last[j - 1] + (same ? 0 : 1);
      if (last[j] + 1 < d) d = last[j] + 1;
      if (row[j - 1] + 1 < d) d = row[j - 1] + 1;
      if (i > 1 && j > 1 && a.codeUnitAt(i - 1) == b.codeUnitAt(j - 2) && a.codeUnitAt(i - 2) == b.codeUnitAt(j - 1) && before[j - 2] + 1 < d) {
        d = before[j - 2] + 1;
      }
      row.add(d);
      if (d < least) least = d;
    }
    if (least > max) return max + 1;
    before = last;
    last = row;
  }
  return last[b.length];
}

/// How far a word is from what was typed; null when too far. Short words and numbers are never guessed.
int? _guess(String q, String w) {
  if (q.length < 3 || w.length < 3 || _digit.hasMatch(q) || _digit.hasMatch(w)) return null;
  final max = q.length <= 5 ? 1 : 2;
  final d = _distance(q, w, max);
  final cost = _vowelsMissing(q, w) ? 3 : (d <= max ? d * 4 : null);
  return cost == null ? null : cost + (q[0] == w[0] ? 0 : 2);
}

List<T> _find<T extends Doc>(SearchIndex<T> ix, List<String> qs, String? tab) {
  Map<int, int>? total;
  for (final q in qs) {
    final best = <int, int>{};
    for (final e in ix.vocab.entries) {
      final f = _fit(q, e.key);
      if (f == null) continue;
      for (final p in e.value) {
        final i = p >> 1;
        if ((total != null && !total.containsKey(i)) || (tab != null && ix.docs[i].tab != tab)) continue;
        final score = f * 2 + (p & 1);
        if (score < (best[i] ?? 99)) best[i] = score;
      }
    }
    final before = total;
    total = before == null ? best : best.map((i, s) => MapEntry(i, s + before[i]!));
  }
  final whole = qs.join(' ');
  final found = [for (final e in (total ?? const <int, int>{}).entries) (i: e.key, s: ix.titles[e.key] == whole ? -1 : e.value)];
  found.sort((a, b) {
    if (a.s != b.s) return a.s - b.s;
    final at = ix.docs[b.i].at.compareTo(ix.docs[a.i].at);
    return at != 0 ? at : a.i - b.i;
  });
  return [for (final x in found) ix.docs[x.i]];
}

/// [exact]: only the words as typed ("Search for slry instead").
Answer<T> search<T extends Doc>(SearchIndex<T> ix, String query, {String? tab, bool exact = false}) {
  final qs = words(query);
  final used = qs.join(' ');
  if (qs.isEmpty) return Answer(Found.empty, used);
  final hits = _find(ix, qs, tab);
  if (hits.isNotEmpty) return Answer(Found.found, used, hits: hits);
  if (exact) return Answer(Found.none, used);

  // For each word that is nowhere, the nearest words of the records.
  final choices = <List<({String w, int cost, int n})>>[];
  for (final q in qs) {
    var near = <({String w, int cost, int n})>[];
    for (final e in ix.vocab.entries) {
      final n = tab == null ? e.value.length : e.value.where((p) => ix.docs[p >> 1].tab == tab).length;
      if (n == 0) continue;
      if (_fit(q, e.key) != null) {
        near = [(w: q, cost: 0, n: 0)];
        break;
      }
      final cost = _guess(q, e.key);
      if (cost != null) near.add((w: e.key, cost: cost, n: n));
    }
    if (near.isEmpty) return Answer(Found.none, used);
    near.sort((a, b) => a.cost != b.cost ? a.cost - b.cost : (a.n != b.n ? b.n - a.n : a.w.compareTo(b.w)));
    choices.add(near.take(_maxOptions).toList());
  }
  // The nearest of each, then the others one word at a time.
  final best = [for (final c in choices) c.first];
  final lines = [
    best,
    for (var i = 0; i < choices.length; i++)
      for (final o in choices[i].skip(1)) [...best]..[i] = o,
  ];
  final tries = <({String q, int cost, int place, List<T> hits})>[];
  for (var i = 0; i < lines.length; i++) {
    final q = [for (final x in lines[i]) x.w];
    final h = _find(ix, q, tab);
    if (h.isNotEmpty) tries.add((q: q.join(' '), cost: lines[i].fold(0, (s, x) => s + x.cost), place: i, hits: h));
  }
  if (tries.isEmpty) return Answer(Found.none, used);
  tries.sort((a, b) => a.cost != b.cost ? a.cost - b.cost : a.place - b.place);
  final names = [for (final t in tries.take(_maxOptions)) t.q];
  if (tries.length > 1 && tries[1].cost == tries[0].cost) return Answer(Found.suggest, used, options: names);
  return Answer(Found.fixed, names.first, hits: tries.first.hits, options: names.sublist(1));
}

final _piece = RegExp(r'\d[\d,]*(?:\.\d+)?|[\p{L}\p{M}\p{N}]+', unicode: true);

/// The text cut into parts, with the parts that fit the words marked.
List<({String text, bool on})> marks(String text, String used) {
  final qs = used.split(' ').where((q) => q.isNotEmpty).toList();
  final out = <({String text, bool on})>[];
  void add(String t, bool on) {
    if (t.isEmpty) return;
    if (out.isNotEmpty && out.last.on == on) {
      out.last = (text: out.last.text + t, on: on);
    } else {
      out.add((text: t, on: on));
    }
  }

  var at = 0;
  for (final m in _piece.allMatches(text)) {
    add(text.substring(at, m.start), false);
    at = m.end;
    final piece = m[0]!;
    final ws = words(piece);
    final w = ws.isEmpty ? '' : ws.first;
    String? q;
    for (final x in qs) {
      if (_fit(x, w) != null && (q == null || x.length > q.length)) q = x;
    }
    // A number, or letters that do not fold one to one, are marked whole.
    if (q == null) {
      add(piece, false);
    } else if (_digitFirst.hasMatch(w) || w.length != piece.length) {
      add(piece, true);
    } else {
      final i = w.indexOf(q);
      add(piece.substring(0, i), false);
      add(piece.substring(i, i + q.length), true);
      add(piece.substring(i + q.length), false);
    }
  }
  add(text.substring(at), false);
  return out;
}
