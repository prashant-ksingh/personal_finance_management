// The one-box add: guesses what was typed (owner-approved sample, 2026-12-15).
// "250 chai" is a spend on food, "6pm gym" a schedule item, "call bank" a task, the rest a note.
// Only a guess: the sheet shows it and the owner can change every part before saving.

import 'board.dart';

class SmartGuess {
  SmartGuess({this.kind, this.amount, this.category, this.time, this.tomorrow = false, this.personId, this.text = ''});
  final String? kind;

  /// Paise.
  final int? amount;
  final String? category;

  /// HH:MM
  final String? time;
  final bool tomorrow;
  final String? personId;

  /// What to save as the text: for a spend, the words without the amount.
  final String text;
}

final _words = <String, RegExp>{
  'food': RegExp(r'chai|tea|coffee|lunch|dinner|breakfast|food|swiggy|zomato|snack|grocer|sabzi|milk', caseSensitive: false),
  'transport': RegExp(r'auto|uber|ola|cab|metro|bus|petrol|diesel|fuel|train|rapido|parking', caseSensitive: false),
  'bills': RegExp(r'bill|electric|recharge|rent|wifi|internet|emi|gas', caseSensitive: false),
  'health': RegExp(r'medic|doctor|pharma|tablet|clinic|test', caseSensitive: false),
  'family': RegExp(r'maa|papa|mom|dad|family|didi|bhai|gift', caseSensitive: false),
  'shopping': RegExp(r'amazon|flipkart|shirt|shoes|clothes|shop', caseSensitive: false),
  'work': RegExp(r'office|client|printer|work|stationery', caseSensitive: false),
};
final _verb = RegExp(r'^(call|send|buy|pay|book|fix|email|mail|meet|finish|submit|check|ask|get|order|renew|review|write|clean|plan)\b', caseSensitive: false);
final _time = RegExp(r'\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b|\b([01]?\d|2[0-3]):([0-5]\d)\b', caseSensitive: false);
final _money = RegExp(r'(?:₹\s*|\brs\.?\s*)?(\d{1,3}(?:,\d{2,3})+|\d{1,7})(\.\d{1,2})?(?!\s*(?:am|pm|:|\d))', caseSensitive: false);
final _tomorrow = RegExp(r'\btomorrow\b|\bkal\b', caseSensitive: false);

SmartGuess parseSmart(String input, {Map<String, String> people = const {}}) {
  final s = input.trim();
  if (s.isEmpty) return SmartGuess();
  final t = _time.firstMatch(s);
  if (t != null) {
    var h = int.parse(t.group(1) ?? t.group(4)!);
    final m = int.parse(t.group(2) ?? t.group(5) ?? '0');
    final ap = (t.group(3) ?? '').toLowerCase();
    if (h > 23 || m > 59 || (ap.isNotEmpty && (h < 1 || h > 12))) return SmartGuess(kind: 'note', text: s);
    if (ap == 'pm' && h < 12) h += 12;
    if (ap == 'am' && h == 12) h = 0;
    return SmartGuess(kind: 'schedule', time: '${two(h)}:${two(m)}', tomorrow: _tomorrow.hasMatch(s), text: s);
  }
  final m = _money.firstMatch(s);
  if (m != null) {
    final paise = parseRupees('${m.group(1)}${m.group(2) ?? ''}');
    if (paise != null && paise > 0) {
      final rest = (s.substring(0, m.start) + s.substring(m.end)).replaceAll(RegExp(r'\s+'), ' ').trim();
      String? personId;
      for (final p in people.entries) {
        if (RegExp('\\b${RegExp.escape(p.value)}\\b', caseSensitive: false).hasMatch(rest)) {
          personId = p.key;
          break;
        }
      }
      final cat = _words.entries.where((w) => w.value.hasMatch(rest)).map((w) => w.key).firstOrNull ?? 'other';
      return SmartGuess(kind: 'spend', amount: paise, category: cat, personId: personId, text: rest);
    }
  }
  return SmartGuess(kind: _verb.hasMatch(s) ? 'task' : 'note', text: s);
}
