// Private things hidden on this phone: the bar that says so, and the way to show them (D11).

import 'package:material_ui/material_ui.dart';

import '../app_state.dart';
import 'common.dart';
import 'theme.dart';

class PrivateBar extends StatelessWidget {
  const PrivateBar({super.key, required this.state});
  final AppState state;
  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context), n = state.privateCount;
    return Container(
      margin: const EdgeInsets.fromLTRB(14, 4, 14, 8),
      padding: const EdgeInsets.fromLTRB(16, 6, 6, 6),
      decoration: BoxDecoration(color: p.blueSoft, borderRadius: BorderRadius.circular(16)),
      child: Row(children: [
        Icon(Icons.visibility_off_outlined, color: p.blueInk),
        const SizedBox(width: 10),
        Expanded(child: Text('Private hidden · ${n == 1 ? '1 thing' : '$n things'}', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700, color: p.blueInk))),
        TextButton(style: TextButton.styleFrom(minimumSize: const Size(56, 48)), onPressed: () => showPrivateThings(context, state), child: const Text('Show')),
      ]),
    );
  }
}

/// In place of a page that holds nothing but private things.
class PrivatePage extends StatelessWidget {
  const PrivatePage(this.name, {super.key, required this.state});
  final String name;
  final AppState state;
  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context);
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Icon(Icons.lock_outline, size: 48, color: p.muted),
          const SizedBox(height: 12),
          Text('$name: private', textAlign: TextAlign.center, style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: p.text)),
          const SizedBox(height: 6),
          Text('It is hidden on this phone.', textAlign: TextAlign.center, style: TextStyle(fontSize: 16, color: p.muted)),
          const SizedBox(height: 16),
          FilledButton(onPressed: () => showPrivateThings(context, state), child: const Text('Show private things')),
        ]),
      ),
    );
  }
}

/// A whole page (from the menu) that is private while private things are hidden.
Widget orPrivate(AppState s, String name, Widget page) => ListenableBuilder(
      listenable: s,
      builder: (context, _) => s.privateHidden ? Scaffold(appBar: AppBar(leading: const BackButton()), body: PrivatePage(name, state: s)) : page,
    );

/// Asks for the fingerprint where it is on, and for the password otherwise.
Future<void> showPrivateThings(BuildContext context, AppState s) async {
  if (s.fingerOn == true) {
    try {
      await s.showPrivateWithFingerprint();
      return;
    } on StateError {
      // Not read: the password still works.
    }
  }
  if (!context.mounted) return;
  await showDialog<void>(context: context, builder: (_) => _PasswordDialog(state: s));
}

class _PasswordDialog extends StatefulWidget {
  const _PasswordDialog({required this.state});
  final AppState state;
  @override
  State<_PasswordDialog> createState() => _PasswordDialogState();
}

class _PasswordDialogState extends State<_PasswordDialog> {
  final password = TextEditingController();
  String error = '';
  bool busy = false;

  @override
  void dispose() {
    password.dispose();
    super.dispose();
  }

  Future<void> _show() async {
    setState(() {
      busy = true;
      error = '';
    });
    try {
      await widget.state.showPrivate(password.text);
      if (mounted) Navigator.of(context).pop();
    } on StateError catch (e) {
      if (!mounted) return;
      setState(() {
        busy = false;
        error = e.message;
      });
    }
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
        title: const Text('Show private things'),
        content: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [PasswordField(password, autofocus: true, busy: busy, onSubmitted: (_) => busy ? null : _show()), ErrorText(error)]),
        actions: [
          TextButton(onPressed: () => Navigator.of(context).pop(), child: const Text('Cancel')),
          FilledButton(onPressed: busy ? null : _show, child: Text(busy ? 'Checking…' : 'Show')),
        ],
      );
}
