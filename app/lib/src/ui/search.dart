// Search on the phone (owner, 2026-12-17): one screen for everything or for one list. The words
// and the records stay on this phone.

import 'package:material_ui/material_ui.dart';

import '../app_state.dart';
import '../board.dart';
import '../search.dart';
import '../search_docs.dart';
import 'common.dart';
import 'home.dart';
import 'inbox.dart';
import 'life.dart';
import 'more.dart';
import 'pending.dart';
import 'people.dart';
import 'tasks_board.dart';
import 'theme.dart';
import 'usage.dart';

/// Shown at first in each group, and added by each "Show more".
const _firstMany = 5, _firstOne = 50, _more = 50, _clip = 60;

void openSearch(BuildContext context, AppState state, {String? tab}) => openPage(context, state, (s) => SearchPage(state: s, tab: tab));

/// Looks like a search box and opens the search of one list: "Search Tasks".
class SearchField extends StatelessWidget {
  const SearchField({super.key, required this.state, required this.tab});
  final AppState state;
  final String tab;
  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context);
    final words = 'Search ${tabLabel[tab]}';
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Semantics(
        button: true,
        label: words,
        excludeSemantics: true,
        child: Material(
          color: p.surface,
          shape: StadiumBorder(side: BorderSide(color: p.line)),
          child: InkWell(
            customBorder: const StadiumBorder(),
            onTap: () => openSearch(context, state, tab: tab),
            child: Container(
              constraints: const BoxConstraints(minHeight: 48),
              padding: const EdgeInsets.symmetric(horizontal: 16),
              child: Row(children: [
                Icon(Icons.search, size: 22, color: p.muted),
                const SizedBox(width: 10),
                Expanded(child: Text(words, style: TextStyle(fontSize: 16, color: p.muted))),
              ]),
            ),
          ),
        ),
      ),
    );
  }
}

/// Where a found record lives: its tab, its screen from the menu, or the person's own page.
void openDoc(BuildContext context, AppState state, BoardDoc d) {
  final nav = Navigator.of(context)..popUntil((r) => r.isFirst);
  final home = nav.context;
  if (d.tab == 'people' && state.people.any((x) => x.id == d.card)) {
    HomeShell.show(AppTab.people);
    return openPage(home, state, (s) => PersonPage(state: s, personId: d.card));
  }
  final page = switch (d.tab) {
    'tasks' => (AppState s) => TasksBoardPage(state: s) as Widget,
    'inbox' => (AppState s) => InboxPage(state: s, show: state.inbox.where((x) => x.item.id == d.id).firstOrNull?.item.status ?? 'new') as Widget,
    'decisions' => (AppState s) => DecisionsPage(state: s) as Widget,
    'pending' => (AppState s) => PendingPage(state: s) as Widget,
    'projects' => (AppState s) => ProjectsPage(state: s) as Widget,
    'health' => switch (d.type) {
        'Habit' => (AppState s) => HabitsPage(state: s) as Widget,
        'Food' => (AppState s) => FoodPage(state: s) as Widget,
        'Screen-time limit' => (AppState s) => ScreenTimePage(state: s) as Widget,
        'Grocery' || 'Meal plan' => (AppState s) => GroceriesPage(state: s) as Widget,
        _ => (AppState s) => HealthPage(state: s) as Widget,
      },
    'bylaws' => (AppState s) => BylawsPage(state: s) as Widget,
    _ => null,
  };
  if (page != null) return openPage(home, state, page);
  HomeShell.show(switch (d.tab) { 'money' => AppTab.money, 'people' => AppTab.people, 'reviews' => AppTab.reviews, _ => AppTab.today });
}

class SearchPage extends StatefulWidget {
  const SearchPage({super.key, required this.state, this.tab});
  final AppState state;

  /// Only this list at first; null is everything.
  final String? tab;
  @override
  State<SearchPage> createState() => _SearchPageState();
}

class _SearchPageState extends State<SearchPage> {
  final box = TextEditingController();
  late String? tab = widget.tab;
  bool exact = false;
  String seen = '';
  final more = <String, int>{};

  SearchIndex<BoardDoc>? _index;
  List<Object> _from = const [];

  @override
  void initState() {
    super.initState();
    box.addListener(() {
      if (box.text == seen) return; // the cursor moved
      setState(() {
        seen = box.text;
        exact = false;
        more.clear();
      });
    });
  }

  @override
  void dispose() {
    box.dispose();
    super.dispose();
  }

  /// Made when something is typed, not before, and again when the records change.
  SearchIndex<BoardDoc> get index {
    final s = widget.state;
    final from = <Object>[s.entries, s.entries.length, s.limits, s.limits.length, s.others, s.others.length];
    var same = _from.length == from.length;
    for (var i = 0; same && i < from.length; i++) {
      same = from[i] is int ? from[i] == _from[i] : identical(from[i], _from[i]);
    }
    if (!same || _index == null) {
      _from = from;
      _index = SearchIndex(searchDocs(s.entries, s.limits, s.others, s.clock()));
    }
    return _index!;
  }

  void _use(String q) => box.value = TextEditingValue(text: q, selection: TextSelection.collapsed(offset: q.length));

  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context);
    final some = words(box.text).isNotEmpty;
    return Scaffold(
      appBar: AppBar(
        toolbarHeight: 68,
        leading: const BackButton(),
        titleSpacing: 0,
        title: Padding(
          padding: const EdgeInsets.only(right: 12),
          child: TextField(
            controller: box,
            autofocus: true,
            textInputAction: TextInputAction.search,
            // Nothing typed here teaches the keyboard or goes to a spelling service.
            autocorrect: false,
            enableSuggestions: false,
            enableIMEPersonalizedLearning: false,
            maxLength: 200,
            style: const TextStyle(fontSize: 16),
            decoration: InputDecoration(
              hintText: tab == null ? 'Search everything' : 'Search ${tabLabel[tab]}',
              counterText: '',
              suffixIcon: box.text.isEmpty ? null : IconButton(tooltip: 'Clear the search', icon: const Icon(Icons.close), onPressed: box.clear),
            ),
          ),
        ),
      ),
      body: ListView(
        keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
        padding: const EdgeInsets.fromLTRB(14, 4, 14, 24),
        children: [
          if (widget.tab != null)
            Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: Wrap(spacing: 8, children: [
                for (final (v, l) in [(widget.tab, 'Only ${tabLabel[widget.tab]}'), (null, 'Everywhere')])
                  ChoiceChip(
                    label: Text(l),
                    showCheckmark: false,
                    selected: tab == v,
                    onSelected: (_) {
                      tapFeel();
                      setState(() {
                        tab = v;
                        exact = false;
                        more.clear();
                      });
                    },
                  ),
              ]),
            ),
          if (!some)
            Padding(
              padding: const EdgeInsets.fromLTRB(4, 8, 4, 0),
              child: Text('Type a word, a name or an amount. Small spelling mistakes are fine. The search stays on this phone.', style: TextStyle(fontSize: 15, color: p.muted)),
            )
          else
            ..._results(context, p),
        ],
      ),
    );
  }

  List<Widget> _results(BuildContext context, Pal p) {
    final typed = box.text.trim();
    final a = search(index, box.text, tab: tab, exact: exact);
    final groups = <String, List<BoardDoc>>{};
    for (final d in a.hits) {
      (groups[d.tab] ??= []).add(d);
    }
    final first = groups.length > 1 ? _firstMany : _firstOne;
    final bold = TextStyle(fontWeight: FontWeight.w800, color: p.text);
    final say = switch (a.mode) {
      Found.fixed => [const TextSpan(text: 'Showing results for '), TextSpan(text: a.used, style: bold), const TextSpan(text: '. ')],
      Found.suggest => [TextSpan(text: 'Nothing for “$typed”. Did you mean:')],
      Found.none => [TextSpan(text: 'Nothing found for “$typed”${tab == null ? '' : ' in ${tabLabel[tab]}'}.')],
      _ => const <TextSpan>[],
    };
    Widget choice(String l, VoidCallback onTap) => ActionChip(
          label: Text(l, maxLines: 2, overflow: TextOverflow.ellipsis),
          onPressed: () {
            tapFeel();
            onTap();
          },
        );
    final missed = a.mode != Found.found;
    return [
      Semantics(
        liveRegion: true,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(4, 4, 4, 8),
          child: Text.rich(TextSpan(children: [...say, if (a.hits.isNotEmpty) TextSpan(text: '${a.hits.length} found')]), style: TextStyle(fontSize: 15, color: p.muted)),
        ),
      ),
      if (missed)
        Padding(
          padding: const EdgeInsets.only(bottom: 10),
          child: Wrap(spacing: 8, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
            if (a.mode == Found.fixed && a.options.isNotEmpty) Text('Or:', style: TextStyle(fontSize: 15, color: p.muted)),
            for (final o in a.options) choice(o, () => _use(o)),
            if (a.mode == Found.fixed) choice('Search for “$typed” instead', () => setState(() => exact = true)),
            if (tab != null) choice('Search everywhere', () => setState(() => tab = null)),
          ]),
        ),
      for (final MapEntry(key: t, value: ds) in groups.entries)
        Panel(children: [
          PanelHead(tabLabel[t]!, sub: '${ds.length} found'),
          for (final d in ds.take(more[t] ?? first)) _Hit(d: d, used: a.used, onTap: () => _detail(context, d, a.used)),
          if (ds.length > (more[t] ?? first))
            TextButton(
              onPressed: () => setState(() => more[t] = (more[t] ?? first) + _more),
              child: Text('Show more (${ds.length - (more[t] ?? first)} left)'),
            ),
        ]),
    ];
  }

  Future<void> _detail(BuildContext context, BoardDoc d, String used) async {
    tapFeel();
    FocusScope.of(context).unfocus();
    final go = await showModalBottomSheet<bool>(
      context: context,
      useSafeArea: true,
      isScrollControlled: true,
      builder: (ctx) => _Detail(d: d, used: used),
    );
    if (go == true && context.mounted) openDoc(context, widget.state, d);
  }
}

/// The text with the parts that fit the search marked.
TextSpan _marked(BuildContext context, String text, String used) {
  final p = Pal.of(context);
  return TextSpan(children: [
    for (final m in marks(text, used)) TextSpan(text: m.text, style: m.on ? TextStyle(backgroundColor: p.blueSoft, color: p.blueInk, fontWeight: FontWeight.w800) : null),
  ]);
}

/// A long note is cut to the words around the first find.
String _cut(String text, String used) {
  var at = 0;
  for (final m in marks(text, used)) {
    if (m.on) break;
    at += m.text.length;
  }
  final from = at > _clip ? text.lastIndexOf(' ', at - _clip ~/ 2) + 1 : 0;
  final end = (at > from ? at : from) + _clip * 2;
  return '${from > 0 ? '…' : ''}${text.substring(from, end < text.length ? end : text.length)}${end < text.length ? '…' : ''}';
}

class _Hit extends StatelessWidget {
  const _Hit({required this.d, required this.used, required this.onTap});
  final BoardDoc d;
  final String used;
  final VoidCallback onTap;

  /// The lines that say why the record was found, when its title does not.
  Iterable<DocRow> get _why {
    final missing = used.split(' ').where((q) => !marks(d.title, q).any((m) => m.on));
    return d.rows.where((r) => !r.quiet && r.label != 'Type' && missing.any((q) => marks(r.value, q).any((m) => m.on))).take(2);
  }

  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context);
    final small = TextStyle(fontSize: 14, color: p.muted);
    return MergeSemantics(
      child: Semantics(
        button: true,
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(12),
          child: Container(
            constraints: const BoxConstraints(minHeight: 56),
            padding: const EdgeInsets.symmetric(vertical: 8),
            decoration: BoxDecoration(border: Border(bottom: BorderSide(color: p.line))),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text.rich(_marked(context, _cut(d.title, used), used), style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: p.text)),
              Text.rich(
                TextSpan(children: [
                  _marked(context, d.type, used),
                  TextSpan(text: ' · ${d.when}'),
                  if (d.amount != null) ...[const TextSpan(text: ' · '), _marked(context, formatRupees(d.amount!), used)],
                ]),
                style: small,
              ),
              for (final r in _why) Text.rich(TextSpan(children: [TextSpan(text: '${r.label}: '), _marked(context, _cut(r.value, used), used)]), style: small),
            ]),
          ),
        ),
      ),
    );
  }
}

class _Detail extends StatelessWidget {
  const _Detail({required this.d, required this.used});
  final BoardDoc d;
  final String used;
  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context);
    return SafeArea(
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(20, 0, 20, 16),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
          Text.rich(_marked(context, d.title, used), style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: p.text)),
          const SizedBox(height: 12),
          for (final r in d.rows)
            Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(r.label, style: TextStyle(fontSize: 14, color: p.muted)),
                Text.rich(r.quiet ? TextSpan(text: r.value) : _marked(context, r.value, used), style: TextStyle(fontSize: 16, color: p.text)),
              ]),
            ),
          const SizedBox(height: 6),
          FilledButton(onPressed: () => Navigator.of(context).pop(true), child: Text('Open ${tabLabel[d.tab]}')),
        ]),
      ),
    );
  }
}
