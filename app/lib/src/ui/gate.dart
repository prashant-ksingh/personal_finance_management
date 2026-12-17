// Linking the phone (QR code from the website, or typed codes) and unlocking it.

import 'package:material_ui/material_ui.dart';
import 'package:mobile_scanner/mobile_scanner.dart';

import '../app_state.dart';
import '../sync.dart';
import 'common.dart' show PasswordField;
import 'theme.dart';

class _Shell extends StatelessWidget {
  const _Shell({required this.title, required this.children});
  final String title;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) => Scaffold(
        body: SafeArea(
          child: Center(
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(20),
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 480),
                child: Card(
                  child: Padding(
                    padding: const EdgeInsets.all(22),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                      Text('PRFC', style: TextStyle(color: Pal.of(context).blue, fontWeight: FontWeight.w800, letterSpacing: 3)),
                      const SizedBox(height: 8),
                      Text(title, style: TextStyle(fontSize: 26, fontWeight: FontWeight.w800, color: Pal.of(context).text)),
                      const SizedBox(height: 12),
                      ...children,
                    ]),
                  ),
                ),
              ),
            ),
          ),
        ),
      );
}

class PairScreen extends StatefulWidget {
  const PairScreen({super.key, required this.state});
  final AppState state;
  @override
  State<PairScreen> createState() => _PairScreenState();
}

class _PairScreenState extends State<PairScreen> {
  bool typing = false;
  bool busy = false;
  String error = '';
  final server = TextEditingController(text: defaultServer);
  final pair = TextEditingController();
  final recovery = TextEditingController();

  Future<void> _run(Future<void> Function() f) async {
    setState(() {
      busy = true;
      error = '';
    });
    try {
      await f();
    } catch (e) {
      if (mounted) setState(() => error = e is ApiError ? e.message : (e is StateError ? e.message : 'That did not work. Check the codes and try again.'));
    }
    if (mounted) setState(() => busy = false);
  }

  Future<void> _scan() async {
    final text = await Navigator.of(context).push<String>(MaterialPageRoute(builder: (_) => const ScanScreen()));
    if (text == null) return;
    final qr = PairingCode.parse(text);
    if (qr == null) {
      setState(() => error = 'That is not a PRFC pairing code. On the website open Profile → Pair a new device.');
      return;
    }
    await _run(() => widget.state.pairWithQr(qr));
  }

  @override
  Widget build(BuildContext context) => _Shell(
        title: 'Link this phone',
        children: [
          Text('On the website, open Profile and choose “Pair a new device”. Then scan the code it shows. '
              'Your board stays locked: the phone opens it with your usual password.', style: TextStyle(color: Pal.of(context).muted, fontSize: 16, height: 1.4)),
          const SizedBox(height: 18),
          if (!typing) ...[
            FilledButton.icon(onPressed: busy ? null : _scan, icon: const Icon(Icons.qr_code_scanner), label: const Text('Scan the code')),
            const SizedBox(height: 10),
            OutlinedButton(onPressed: busy ? null : () => setState(() => typing = true), child: const Text('No camera? Type the codes')),
          ] else ...[
            TextField(controller: server, decoration: const InputDecoration(labelText: 'Server address'), keyboardType: TextInputType.url, autocorrect: false),
            const SizedBox(height: 12),
            TextField(controller: pair, decoration: const InputDecoration(labelText: 'Pairing code'), autocorrect: false, enableSuggestions: false),
            const SizedBox(height: 12),
            TextField(
              controller: recovery,
              decoration: const InputDecoration(labelText: 'Recovery code from the paper'),
              autocorrect: false,
              enableSuggestions: false,
              minLines: 2,
              maxLines: 3,
            ),
            const SizedBox(height: 14),
            FilledButton(
              onPressed: busy ? null : () => _run(() => widget.state.pairWithCodes(server.text.trim(), pair.text, recovery.text)),
              child: Text(busy ? 'Linking…' : 'Link this phone'),
            ),
            TextButton(onPressed: busy ? null : () => setState(() => typing = false), child: const Text('Scan instead')),
          ],
          if (error.isNotEmpty) ...[
            const SizedBox(height: 12),
            Semantics(liveRegion: true, child: Text(error, style: TextStyle(color: Pal.of(context).red, fontSize: 15))),
          ],
        ],
      );
}

class ScanScreen extends StatefulWidget {
  const ScanScreen({super.key});
  @override
  State<ScanScreen> createState() => _ScanScreenState();
}

class _ScanScreenState extends State<ScanScreen> {
  bool done = false;
  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Scan the code on the website')),
        body: MobileScanner(
          onDetect: (capture) {
            final v = capture.barcodes.isEmpty ? null : capture.barcodes.first.rawValue;
            if (v == null || done) return;
            done = true;
            Navigator.of(context).pop(v);
          },
        ),
      );
}

class UnlockScreen extends StatefulWidget {
  const UnlockScreen({super.key, required this.state});
  final AppState state;
  @override
  State<UnlockScreen> createState() => _UnlockScreenState();
}

class _UnlockScreenState extends State<UnlockScreen> {
  final password = TextEditingController();
  bool busy = false;
  String error = '';
  bool finger = false;

  @override
  void initState() {
    super.initState();
    _offerFingerprint();
  }

  /// Fingerprint OR password (decision 2026-12-15): when fingerprint is on, ask for it at once.
  Future<void> _offerFingerprint() async {
    final ready = await widget.state.fingerprintReady();
    if (!mounted) return;
    setState(() => finger = ready);
    if (ready) await _openWithFinger();
  }

  Future<void> _openWithFinger() async {
    setState(() {
      busy = true;
      error = '';
    });
    try {
      await widget.state.unlockWithFingerprint();
    } catch (e) {
      if (mounted) setState(() => error = e is StateError ? e.message : 'Fingerprint not read. Use your password.');
    }
    if (mounted) setState(() => busy = false);
  }

  Future<void> _open() async {
    if (password.text.isEmpty) return;
    setState(() {
      busy = true;
      error = '';
    });
    try {
      await widget.state.unlock(password.text);
    } catch (e) {
      if (mounted) setState(() => error = e is StateError ? e.message : "That password doesn't open this board.");
    }
    password.clear();
    if (mounted) setState(() => busy = false);
  }

  @override
  Widget build(BuildContext context) => _Shell(
        title: 'Open your board',
        children: [
          PasswordField(password, autofocus: true, busy: busy, onSubmitted: (_) => _open()),
          const SizedBox(height: 14),
          FilledButton(onPressed: busy ? null : _open, child: Text(busy ? 'Opening…' : 'Open')),
          if (finger) ...[
            const SizedBox(height: 10),
            OutlinedButton.icon(onPressed: busy ? null : _openWithFinger, icon: const Icon(Icons.fingerprint, size: 28), label: const Text('Use fingerprint')),
          ],
          if (error.isNotEmpty) ...[
            const SizedBox(height: 12),
            Semantics(liveRegion: true, child: Text(error, style: TextStyle(color: Pal.of(context).red, fontSize: 15))),
          ],
          const SizedBox(height: 12),
          if (widget.state.shared != null) const Padding(padding: EdgeInsets.only(bottom: 10), child: Text('Something you shared is waiting. Open the board to keep it.', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700))),
          Text('Forgot it? Use the recovery code on the website, then link this phone again.', style: TextStyle(color: Pal.of(context).muted)),
        ],
      );
}
