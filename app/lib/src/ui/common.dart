// Small pieces every phone screen uses: the card, a list row, tags, the picker sheet, the undo
// toast and the page title. Targets are at least 48 px tall, text at least 14 px.

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../board.dart';
import '../model.dart';
import 'theme.dart';

const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const monthsShort = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/// "16 Dec" from YYYY-MM-DD; "Today" / "Tomorrow" / "Yesterday" near [today].
String dayWords(String day, String today) {
  final diff = dayNumber(day) - dayNumber(today);
  if (diff == 0) return 'Today';
  if (diff == 1) return 'Tomorrow';
  if (diff == -1) return 'Yesterday';
  final p = day.split('-').map(int.parse).toList();
  return '${p[2]} ${monthsShort[p[1] - 1]}';
}

String monthWords(String month) {
  final p = month.split('-').map(int.parse).toList();
  return '${months[p[1] - 1]} ${p[0]}';
}

void tapFeel() => HapticFeedback.selectionClick();
void doneFeel() => HapticFeedback.mediumImpact();

/// A white rounded card with the standard padding.
class Panel extends StatelessWidget {
  const Panel({super.key, required this.children, this.color, this.padding = const EdgeInsets.fromLTRB(18, 16, 18, 14)});
  final List<Widget> children;
  final Color? color;
  final EdgeInsets padding;
  @override
  Widget build(BuildContext context) => Card(
        color: color,
        child: Padding(padding: padding, child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: children)),
      );
}

/// A card's heading, with an optional line under it and a control on the right.
class PanelHead extends StatelessWidget {
  const PanelHead(this.title, {super.key, this.sub, this.trailing});
  final String title;
  final String? sub;
  final Widget? trailing;
  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context);
    return Padding(
      padding: const EdgeInsets.only(bottom: 6),
      child: Row(children: [
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Semantics(header: true, child: Text(title, style: TextStyle(fontSize: 19, fontWeight: FontWeight.w800, color: p.text))),
            if (sub != null) Text(sub!, style: TextStyle(fontSize: 14, color: p.muted)),
          ]),
        ),
        ?trailing,
      ]),
    );
  }
}

/// Page title at the top of a tab: a small line over a big heading.
class PageTitle extends StatelessWidget {
  const PageTitle(this.title, {super.key, this.kicker, this.sub, this.trailing});
  final String title;
  final String? kicker, sub;
  final Widget? trailing;
  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context);
    return Padding(
      padding: const EdgeInsets.fromLTRB(4, 4, 4, 12),
      child: Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            if (kicker != null) Text(kicker!, style: TextStyle(fontSize: 14, color: p.muted)),
            Semantics(header: true, child: Text(title, style: TextStyle(fontSize: 28, fontWeight: FontWeight.w800, color: p.text, height: 1.15))),
            if (sub != null) Padding(padding: const EdgeInsets.only(top: 4), child: Text(sub!, style: TextStyle(fontSize: 15, color: p.muted))),
          ]),
        ),
        ?trailing,
      ]),
    );
  }
}

/// A round soft badge with a symbol, used at the start of list rows.
class Disc extends StatelessWidget {
  const Disc(this.symbol, {super.key, this.bg, this.fg, this.size = 44});
  final String symbol;
  final Color? bg, fg;
  final double size;
  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context);
    return Container(
      width: size,
      height: size,
      alignment: Alignment.center,
      decoration: BoxDecoration(color: bg ?? p.blueSoft, shape: BoxShape.circle),
      child: Text(symbol, style: TextStyle(fontSize: size * 0.38, fontWeight: FontWeight.w800, color: fg ?? p.blueInk)),
    );
  }
}

/// A list row: badge, bold line, grey line, something on the right. Tappable when [onTap] is set.
class Line extends StatelessWidget {
  const Line({super.key, this.lead, required this.title, this.sub, this.trailing, this.onTap, this.divider = true, this.semantic});
  final Widget? lead;
  final String title;
  final String? sub;
  final Widget? trailing;
  final VoidCallback? onTap;
  final bool divider;
  final String? semantic;
  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context);
    final row = ConstrainedBox(
      constraints: const BoxConstraints(minHeight: 56),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 8),
        child: Row(children: [
          if (lead != null) ...[lead!, const SizedBox(width: 12)],
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
              Text(title, style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: p.text)),
              if (sub != null && sub!.isNotEmpty) Text(sub!, style: TextStyle(fontSize: 14, color: p.muted)),
            ]),
          ),
          if (trailing != null) ...[const SizedBox(width: 8), trailing!],
        ]),
      ),
    );
    final body = onTap == null ? row : InkWell(onTap: onTap, borderRadius: BorderRadius.circular(12), child: row);
    return DecoratedBox(
      decoration: BoxDecoration(border: divider ? Border(bottom: BorderSide(color: p.line)) : null),
      child: semantic == null ? body : Semantics(label: semantic, button: onTap != null, child: body),
    );
  }
}

/// A small coloured label.
class Tag extends StatelessWidget {
  const Tag(this.text, {super.key, this.color, this.bg});
  final String text;
  final Color? color, bg;
  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(color: bg ?? p.soft, borderRadius: BorderRadius.circular(999)),
      child: Text(text, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: color ?? p.muted)),
    );
  }
}

Tag areaTag(BuildContext context, String area) {
  final p = Pal.of(context);
  return switch (area) {
    'professional' => Tag('Work', color: p.blueInk, bg: p.blueSoft),
    'personal' => Tag('Personal', color: p.gold, bg: p.goldSoft),
    _ => Tag('Both', color: p.muted, bg: p.soft),
  };
}

/// A rounded button that fits in a row of quick actions.
class QuickButton extends StatelessWidget {
  const QuickButton(this.label, {super.key, required this.onPressed, this.strong = false, this.on = false});
  final String label;
  final VoidCallback? onPressed;
  final bool strong, on;
  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context);
    final bg = strong ? p.blue : (on ? p.greenSoft : p.soft);
    final fg = strong ? p.onBlue : (on ? p.green : p.text);
    return Semantics(
      selected: on,
      child: TextButton(
        style: TextButton.styleFrom(
          backgroundColor: bg,
          foregroundColor: fg,
          minimumSize: const Size(48, 48),
          padding: const EdgeInsets.symmetric(horizontal: 16),
          shape: const StadiumBorder(),
          textStyle: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700),
        ),
        onPressed: onPressed == null
            ? null
            : () {
                tapFeel();
                onPressed!();
              },
        child: Text(label),
      ),
    );
  }
}

/// Bottom sheet with one choice per row; returns the chosen value, or null when closed.
Future<T?> pickOne<T>(BuildContext context, {required String title, required List<(T, String, Widget?)> options, T? current}) =>
    showModalBottomSheet<T>(
      context: context,
      useSafeArea: true,
      isScrollControlled: true,
      builder: (ctx) {
        final p = Pal.of(ctx);
        return SafeArea(
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(4, 0, 4, 8),
                child: Text(title, style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: p.text)),
              ),
              for (final (value, label, lead) in options)
                Semantics(
                  selected: value == current,
                  child: InkWell(
                    borderRadius: BorderRadius.circular(14),
                    onTap: () {
                      tapFeel();
                      Navigator.of(ctx).pop(value);
                    },
                    child: Container(
                      constraints: const BoxConstraints(minHeight: 52),
                      padding: const EdgeInsets.symmetric(horizontal: 12),
                      decoration: BoxDecoration(color: value == current ? p.blueSoft : null, borderRadius: BorderRadius.circular(14)),
                      child: Row(children: [
                        if (lead != null) ...[SizedBox(width: 28, child: Center(child: lead)), const SizedBox(width: 12)],
                        Expanded(child: Text(label, style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600, color: p.text))),
                        if (value == current) Icon(Icons.check, color: p.blue),
                      ]),
                    ),
                  ),
                ),
            ]),
          ),
        );
      },
    );

/// A short message at the bottom with an Undo button (undo puts back the previous version).
void toast(BuildContext context, String message, {VoidCallback? undo}) {
  final m = ScaffoldMessenger.maybeOf(context);
  if (m == null) return;
  m.hideCurrentSnackBar();
  m.showSnackBar(SnackBar(
    content: Text(message),
    duration: const Duration(seconds: 4),
    action: undo == null ? null : SnackBarAction(label: 'Undo', onPressed: undo),
  ));
}

/// An error in words, read out by screen readers.
class ErrorText extends StatelessWidget {
  const ErrorText(this.text, {super.key});
  final String text;
  @override
  Widget build(BuildContext context) => text.isEmpty
      ? const SizedBox.shrink()
      : Padding(
          padding: const EdgeInsets.only(top: 8),
          child: Semantics(liveRegion: true, child: Text(text, style: TextStyle(color: Pal.of(context).red, fontSize: 15, fontWeight: FontWeight.w600))),
        );
}

/// Runs one save at a time: a quick double tap must not save the same thing twice.
class Once {
  bool _on = false;
  Future<void> call(Future<void> Function() save) async {
    if (_on) return;
    _on = true;
    try {
      await save();
    } finally {
      _on = false;
    }
  }
}

/// A one-line text box with a label; spell-checked unless [plain].
class Field extends StatelessWidget {
  const Field(this.controller, this.label, {super.key, this.number = false, this.lines = 1, this.plain = false, this.onSubmitted, this.autofocus = false, this.maxLength});
  final TextEditingController controller;
  final String label;
  final bool number, plain, autofocus;
  final int lines;
  final int? maxLength;
  final ValueChanged<String>? onSubmitted;
  @override
  Widget build(BuildContext context) => TextField(
        controller: controller,
        autofocus: autofocus,
        minLines: lines,
        maxLines: lines == 1 ? 1 : lines + 3,
        maxLength: maxLength,
        keyboardType: number ? const TextInputType.numberWithOptions(decimal: true) : null,
        textCapitalization: number ? TextCapitalization.none : TextCapitalization.sentences,
        spellCheckConfiguration: number || plain ? null : spellCheck,
        onSubmitted: onSubmitted,
        style: const TextStyle(fontSize: 16),
        decoration: InputDecoration(labelText: label),
      );
}

/// A box for a password, with an eye button that shows or hides what was typed. Hidden at first,
/// and hidden again as soon as it is sent ([busy]). The keyboard never suggests or learns it.
class PasswordField extends StatefulWidget {
  const PasswordField(this.controller, {super.key, this.label = 'Password', this.autofocus = false, this.busy = false, this.onSubmitted});
  final TextEditingController controller;
  final String label;
  final bool autofocus, busy;
  final ValueChanged<String>? onSubmitted;
  @override
  State<PasswordField> createState() => _PasswordFieldState();
}

class _PasswordFieldState extends State<PasswordField> {
  bool shown = false;

  @override
  void didUpdateWidget(PasswordField old) {
    super.didUpdateWidget(old);
    if (widget.busy) shown = false;
  }

  @override
  Widget build(BuildContext context) => TextField(
        controller: widget.controller,
        obscureText: !shown,
        autocorrect: false,
        enableSuggestions: false,
        enableIMEPersonalizedLearning: false,
        autofocus: widget.autofocus,
        onSubmitted: widget.onSubmitted,
        decoration: InputDecoration(
          labelText: widget.label,
          suffixIcon: IconButton(
            onPressed: () => setState(() => shown = !shown),
            icon: Icon(shown ? Icons.visibility_off_outlined : Icons.visibility_outlined),
            tooltip: shown ? 'Hide password' : 'Show password',
          ),
        ),
      );
}

/// A progress bar with an optional marker where it should be.
class Bar extends StatelessWidget {
  const Bar(this.value, {super.key, this.expected, this.bad = false, this.near = false});
  final double value;
  final double? expected;
  final bool bad, near;
  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context);
    return SizedBox(
      height: 12,
      child: LayoutBuilder(
        builder: (context, c) => Stack(children: [
          Container(decoration: BoxDecoration(color: p.soft, borderRadius: BorderRadius.circular(6))),
          Container(
            width: c.maxWidth * value.clamp(0, 1),
            decoration: BoxDecoration(color: bad ? p.red : (near ? p.gold : p.blue), borderRadius: BorderRadius.circular(6)),
          ),
          if (expected != null)
            Positioned(left: (c.maxWidth * expected!.clamp(0, 1) - 1).clamp(0, c.maxWidth - 2), top: 0, bottom: 0, child: Container(width: 2, color: p.text)),
        ]),
      ),
    );
  }
}

String rupees(int paise) => formatRupees(paise);

/// The person's colour on screen.
({Color fg, Color bg}) personColour(BuildContext context, String? colour) {
  final p = Pal.of(context);
  return switch (colour) {
    'red' => (fg: const Color(0xFFD93025), bg: const Color(0x21D93025)),
    'orange' => (fg: const Color(0xFFE8710A), bg: const Color(0x24E8710A)),
    'green' => (fg: const Color(0xFF1E8E3E), bg: const Color(0x211E8E3E)),
    'blue' => (fg: const Color(0xFF1A73E8), bg: const Color(0x211A73E8)),
    _ => (fg: p.muted, bg: p.soft),
  };
}

/// The person's initials in their colour.
class PersonDot extends StatelessWidget {
  const PersonDot(this.person, {super.key, this.size = 44});
  final Person person;
  final double size;
  @override
  Widget build(BuildContext context) {
    final c = personColour(context, person.colour);
    return Container(
      width: size,
      height: size,
      alignment: Alignment.center,
      decoration: BoxDecoration(color: c.bg, shape: BoxShape.circle, border: Border.all(color: c.fg, width: person.colour == null ? 0 : 2)),
      child: Text(initials(person.name), style: TextStyle(fontWeight: FontWeight.w800, fontSize: size * 0.34, color: c.fg)),
    );
  }
}

/// Saves, and says in words what went wrong.
Future<bool> keepIt(BuildContext context, Future<void> Function() work, [String? done]) async {
  try {
    await work();
    doneFeel();
    if (done != null && context.mounted) toast(context, done);
    return true;
  } catch (e) {
    if (context.mounted) toast(context, whyNot(e));
    return false;
  }
}

String whyNot(Object e) => switch (e) {
      ArgumentError e => '${e.message}',
      StateError e => e.message,
      _ => 'It was not saved. Try again.',
    };

Future<void> openSheet(BuildContext context, Widget sheet) =>
    showModalBottomSheet<void>(context: context, isScrollControlled: true, useSafeArea: true, builder: (_) => sheet);

/// A bottom sheet's title and what is in it, above the keyboard.
class SheetBody extends StatelessWidget {
  const SheetBody(this.title, this.children, {super.key});
  final String title;
  final List<Widget> children;
  @override
  Widget build(BuildContext context) => Padding(
        padding: EdgeInsets.fromLTRB(18, 0, 18, 18 + MediaQuery.viewInsetsOf(context).bottom),
        child: SingleChildScrollView(
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
            Semantics(header: true, child: Text(title, style: TextStyle(fontSize: 22, fontWeight: FontWeight.w800, color: Pal.of(context).text))),
            const SizedBox(height: 10),
            ...children,
          ]),
        ),
      );
}

/// A small heading inside a sheet.
Widget sheetLabel(BuildContext context, String t) => Padding(
      padding: const EdgeInsets.only(top: 14, bottom: 6),
      child: Text(t, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w800, color: Pal.of(context).muted)),
    );

/// One choice of a few.
Widget chipRow<T>(List<(T, String)> items, T selected, void Function(T) pick) => Wrap(spacing: 8, runSpacing: 8, children: [
      for (final (v, l) in items)
        ChoiceChip(
          label: Text(l),
          selected: v == selected,
          showCheckmark: false,
          materialTapTargetSize: MaterialTapTargetSize.padded,
          onSelected: (_) {
            tapFeel();
            pick(v);
          },
        ),
    ]);

/// On a tablet the pages keep a readable width, in the middle, instead of stretching (D30).
class TabletFrame extends StatelessWidget {
  const TabletFrame({super.key, required this.child});
  final Widget child;
  static const double widest = 760;
  @override
  Widget build(BuildContext context) {
    final media = MediaQuery.of(context);
    if (media.size.width <= widest) return child;
    return ColoredBox(
      color: Pal.of(context).bg,
      child: Center(
        child: SizedBox(
          width: widest,
          child: MediaQuery(data: media.copyWith(size: Size(widest, media.size.height)), child: child),
        ),
      ),
    );
  }
}
