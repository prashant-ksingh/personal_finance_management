// The unlocked app (approved sample, 2026-12-15): a header with the menu, the brand and the
// profile; four tabs at the bottom (Today, Finance, Projects, Reviews) around a round Add button;
// everything else from the side menu.

import 'package:material_ui/material_ui.dart';

import '../app_state.dart';
import '../board.dart';
import '../model.dart';
import '../parts.dart';
import '../pending.dart';
import '../tasks.dart';
import 'add.dart';
import 'common.dart';
import 'inbox.dart';
import 'more.dart';
import 'pending.dart';
import 'money.dart';
import 'notices.dart';
import 'people.dart';
import 'profile.dart';
import 'reviews.dart';
import 'search.dart';
import 'tasks_board.dart';
import 'private.dart';
import 'theme.dart';
import 'today.dart';

enum AppTab { today, money, projects, people, reviews }

class HomeShell extends StatefulWidget {
  const HomeShell({super.key, required this.state});
  final AppState state;

  /// Shows a tab from a screen that is not below the tabs (a search result); nothing when the board is closed.
  static void show(AppTab t) => _HomeShellState._open?.go(t);
  @override
  State<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends State<HomeShell> {
  AppTab tab = AppTab.today;
  static _HomeShellState? _open;

  @override
  void initState() {
    super.initState();
    _open = this;
    widget.state.addListener(_offerShared);
    _offerShared();
  }

  /// Something another app shared: asked about as soon as the board is open.
  void _offerShared() {
    if (widget.state.shared == null) return;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted || !widget.state.unlocked) return;
      final s = widget.state.sharedNow();
      if (s != null) keepShared(context, widget.state, s);
    });
  }

  @override
  void dispose() {
    widget.state.removeListener(_offerShared);
    if (_open == this) _open = null;
    super.dispose();
  }

  void go(AppTab t) {
    tapFeel();
    setState(() => tab = t);
  }

  @override
  Widget build(BuildContext context) {
    final s = widget.state;
    final p = Pal.of(context);
    final body = switch (tab) {
      AppTab.today => TodayPage(state: s, go: go),
      AppTab.money => MoneyPage(state: s),
      AppTab.projects => ProjectsPage(state: s, inTab: true),
      AppTab.people => s.privateHidden ? PrivatePage('People', state: s) : PeoplePage(state: s),
      AppTab.reviews => s.privateHidden ? PrivatePage('Reviews', state: s) : ReviewsPage(state: s),
    };
    return Scaffold(
      drawer: AppDrawer(state: s, go: go),
      body: SafeArea(
        bottom: false,
        child: Column(children: [
          _Header(state: s),
          if (s.privateHidden) PrivateBar(state: s),
          Expanded(child: KeyedSubtree(key: ValueKey(tab), child: body)),
        ]),
      ),
      bottomNavigationBar: SafeArea(
        child: Container(
          margin: const EdgeInsets.fromLTRB(10, 0, 10, 8),
          padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 6),
          decoration: BoxDecoration(
            color: p.surface,
            borderRadius: BorderRadius.circular(28),
            boxShadow: p.dark ? null : const [BoxShadow(color: Color(0x1A10161F), blurRadius: 24, offset: Offset(0, 6))],
          ),
          child: Row(children: [
            _NavItem('Today', Icons.home_outlined, tab == AppTab.today, () => go(AppTab.today)),
            _NavItem('Finance', Icons.currency_rupee, tab == AppTab.money, () => go(AppTab.money)),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 4),
              child: Tooltip(
                message: 'Add',
                child: Material(
                  color: p.blue,
                  shape: const CircleBorder(),
                  child: InkWell(
                    customBorder: const CircleBorder(),
                    onTap: () => openAdd(context, s),
                    child: SizedBox(width: 64, height: 64, child: Icon(Icons.add, size: 32, color: p.onBlue)),
                  ),
                ),
              ),
            ),
            _NavItem('Projects', Icons.timeline, tab == AppTab.projects, () => go(AppTab.projects)),
            _NavItem('Reviews', Icons.schedule, tab == AppTab.reviews, () => go(AppTab.reviews)),
          ]),
        ),
      ),
    );
  }
}

class _NavItem extends StatelessWidget {
  const _NavItem(this.label, this.icon, this.on, this.onTap);
  final String label;
  final IconData icon;
  final bool on;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context);
    final c = on ? p.text : p.muted;
    return Expanded(
      child: Semantics(
        selected: on,
        button: true,
        label: label,
        excludeSemantics: true,
        child: InkWell(
          borderRadius: BorderRadius.circular(20),
          onTap: onTap,
          child: Container(
            height: 60,
            decoration: BoxDecoration(color: on ? p.soft : null, borderRadius: BorderRadius.circular(20)),
            child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
              Icon(icon, color: c, size: 24),
              Text(label, maxLines: 1, overflow: TextOverflow.visible, style: TextStyle(fontSize: 14, color: c, fontWeight: on ? FontWeight.w800 : FontWeight.w500)),
            ]),
          ),
        ),
      ),
    );
  }
}

class _Header extends StatelessWidget {
  const _Header({required this.state});
  final AppState state;
  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context);
    return Padding(
      padding: const EdgeInsets.fromLTRB(8, 6, 12, 4),
      child: Row(children: [
        Builder(
          builder: (ctx) => IconButton(
            tooltip: 'Open the menu',
            style: IconButton.styleFrom(backgroundColor: p.surface, minimumSize: const Size(48, 48)),
            icon: Icon(Icons.menu, color: p.text),
            onPressed: () => Scaffold.of(ctx).openDrawer(),
          ),
        ),
        const Spacer(),
        const Brand(),
        const Spacer(),
        IconButton(
          tooltip: 'Search everything',
          style: IconButton.styleFrom(minimumSize: const Size(48, 48)),
          icon: Icon(Icons.search, color: p.text),
          onPressed: () => openSearch(context, state),
        ),
        SyncDot(state: state),
        const SizedBox(width: 6),
        Avatar(state: state, onTap: () => openPage(context, state, (s) => ProfilePage(state: s))),
      ]),
    );
  }
}

class Brand extends StatelessWidget {
  const Brand({super.key});
  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context);
    return Row(mainAxisSize: MainAxisSize.min, children: [
      Container(
        width: 34,
        height: 34,
        alignment: Alignment.center,
        decoration: BoxDecoration(color: p.blue, shape: BoxShape.circle),
        child: Text('P', style: TextStyle(color: p.onBlue, fontWeight: FontWeight.w800, fontSize: 16)),
      ),
      const SizedBox(width: 8),
      Text('PRFC', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 17, color: p.text, letterSpacing: .5)),
    ]);
  }
}

class Avatar extends StatelessWidget {
  const Avatar({super.key, required this.state, this.onTap, this.size = 48});
  final AppState state;
  final VoidCallback? onTap;
  final double size;
  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context);
    final circle = Container(
      width: size,
      height: size,
      alignment: Alignment.center,
      decoration: BoxDecoration(gradient: LinearGradient(colors: [p.blue, p.blueInk]), shape: BoxShape.circle),
      child: Text(initials(state.profile.name), style: TextStyle(color: p.onBlue, fontWeight: FontWeight.w800, fontSize: size * 0.34)),
    );
    if (onTap == null) return circle;
    return Semantics(button: true, label: 'Your profile', excludeSemantics: true, child: InkWell(customBorder: const CircleBorder(), onTap: onTap, child: circle));
  }
}

/// Sync state as a small dot with words for screen readers; tap to sync now.
class SyncDot extends StatelessWidget {
  const SyncDot({super.key, required this.state});
  final AppState state;
  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context);
    final (label, color) = switch (state.sync) {
      SyncState.syncing => ('Syncing', p.muted),
      SyncState.failed => ('Not synced: ${state.syncError}', p.red),
      SyncState.idle => state.refused > 0 ? (state.syncNote, p.red) : ('Synced', p.green),
      SyncState.off => ('Not linked', p.muted),
    };
    return Tooltip(
      message: label,
      child: Semantics(
        button: true,
        label: label,
        excludeSemantics: true,
        child: InkWell(
          customBorder: const CircleBorder(),
          onTap: state.syncNow,
          child: SizedBox(
            width: 48,
            height: 48,
            child: Center(
              child: state.sync == SyncState.syncing
                  ? SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2, color: color))
                  : Icon(state.sync == SyncState.failed ? Icons.cloud_off : Icons.cloud_done_outlined, color: color, size: 22),
            ),
          ),
        ),
      ),
    );
  }
}

/// A screen from the side menu, over the tabs, with a back arrow; it redraws when the board changes.
void openPage(BuildContext context, AppState state, Widget Function(AppState) page) {
  tapFeel();
  Navigator.of(context).push(MaterialPageRoute<void>(
    builder: (ctx) => ListenableBuilder(
      listenable: state,
      builder: (ctx, _) => state.unlocked ? page(state) : const SizedBox.shrink(),
    ),
  ));
}

/// A pushed screen: back arrow, then a scrolling list.
class SubPage extends StatelessWidget {
  const SubPage({super.key, required this.title, required this.children, this.kicker, this.fab, this.search, this.inTab = false});
  final String title;
  final String? kicker;
  final List<Widget> children;
  final Widget? fab;

  /// The search box of this list, above it.
  final Widget? search;

  /// Below the tabs, where the app's own header is already there.
  final bool inTab;
  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: inTab ? null : AppBar(toolbarHeight: 60, leading: const BackButton(), title: const Brand(), centerTitle: true),
        floatingActionButton: fab,
        body: ListView(
          padding: const EdgeInsets.fromLTRB(14, 4, 14, 96),
          children: [PageTitle(title, kicker: kicker), ?search, ...children],
        ),
      );
}

class AppDrawer extends StatelessWidget {
  const AppDrawer({super.key, required this.state, required this.go});
  final AppState state;
  final void Function(AppTab) go;

  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context);
    final open = board(state.latest).entries.where((e) => e.key == 'todo' || e.key == 'progress' || e.key == 'backlog').fold<int>(0, (n, e) => n + e.value.length);
    final waiting = state.inbox.where((x) => x.item.status == 'new').length;
    final latePending = openPending(state.pending).where((x) => x.lateOn(localDay(state.clock()))).length;
    Widget item(IconData icon, String label, VoidCallback onTap, {String? badge}) => Semantics(
          button: true,
          child: InkWell(
            borderRadius: BorderRadius.circular(14),
            onTap: () {
              Navigator.of(context).pop();
              onTap();
            },
            child: Container(
              constraints: const BoxConstraints(minHeight: 52),
              padding: const EdgeInsets.symmetric(horizontal: 12),
              child: Row(children: [
                SizedBox(width: 30, child: Icon(icon, size: 22, color: p.muted)),
                const SizedBox(width: 8),
                Expanded(child: Text(label, style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600, color: p.text))),
                if (badge != null) Tag(badge, color: p.blueInk, bg: p.blueSoft),
              ]),
            ),
          ),
        );
    Widget group(String t) => Padding(
          padding: const EdgeInsets.fromLTRB(12, 18, 12, 6),
          child: Text(t.toUpperCase(), style: TextStyle(fontSize: 14, fontWeight: FontWeight.w800, color: p.muted, letterSpacing: .8)),
        );
    final name = state.profile.name.isEmpty ? 'You' : state.profile.name;
    return Drawer(
      child: SafeArea(
        child: ListView(padding: const EdgeInsets.fromLTRB(10, 8, 10, 20), children: [
          Row(children: [
            const Padding(padding: EdgeInsets.only(left: 8), child: Brand()),
            const Spacer(),
            IconButton(tooltip: 'Close the menu', icon: const Icon(Icons.close), onPressed: () => Navigator.of(context).pop()),
          ]),
          const SizedBox(height: 8),
          InkWell(
            borderRadius: BorderRadius.circular(18),
            onTap: () {
              Navigator.of(context).pop();
              openPage(context, state, (s) => ProfilePage(state: s));
            },
            child: Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(color: p.soft, borderRadius: BorderRadius.circular(18)),
              child: Row(children: [
                Avatar(state: state, size: 44),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(name, style: TextStyle(fontWeight: FontWeight.w800, fontSize: 16, color: p.text)),
                    Text('Profile and settings', style: TextStyle(fontSize: 14, color: p.muted)),
                  ]),
                ),
              ]),
            ),
          ),
          group('Plan'),
          item(Icons.notifications_none, 'Notifications', () => openPage(context, state, (s) => NoticesPage(state: s)), badge: state.waitingNow.isEmpty ? null : '${state.waitingNow.length}'),
          item(Icons.view_kanban_outlined, 'Tasks board', () => openPage(context, state, (s) => TasksBoardPage(state: s)), badge: '$open'),
          item(Icons.inbox_outlined, 'Inbox', () => openPage(context, state, (s) => InboxPage(state: s)), badge: waiting == 0 ? null : '$waiting'),
          item(Icons.home_outlined, 'Today', () => go(AppTab.today)),
          item(Icons.schedule, 'Reviews', () => go(AppTab.reviews)),
          item(Icons.gavel, 'Decisions', () => openPage(context, state, (s) => DecisionsPage(state: s))),
          item(Icons.timeline, 'Projects', () => go(AppTab.projects)),
          group('Life'),
          item(Icons.currency_rupee, 'Finance', () => go(AppTab.money)),
          item(Icons.hourglass_empty, 'Pending', () => openPage(context, state, (s) => PendingPage(state: s)), badge: latePending == 0 ? null : '$latePending'),
          if (showPeople) item(Icons.person_outline, 'People', () => go(AppTab.people)),
          item(Icons.favorite_border, 'Health', () => openPage(context, state, (s) => orPrivate(s, 'Health', HealthPage(state: s)))),
          group('Board'),
          item(state.privateHidden ? Icons.visibility_outlined : Icons.visibility_off_outlined, state.privateHidden ? 'Show private things' : 'Hide private things',
              () => state.privateHidden ? showPrivateThings(context, state) : state.hidePrivate()),
          item(Icons.menu_book_outlined, 'Bylaws', () => openPage(context, state, (s) => BylawsPage(state: s))),
          item(Icons.bar_chart, 'Reports', () => openPage(context, state, (s) => ReportsPage(state: s))),
          item(Icons.lock_outline, 'Lock the board', state.lock),
        ]),
      ),
    );
  }
}
