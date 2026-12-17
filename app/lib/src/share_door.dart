// What other apps share with PRFC (Android's Share menu), and opening a kept link in another app.
// Shared words stay in memory only, until they are kept or closed. The other way, only what the owner
// gives to Android's Share menu leaves.

import 'package:flutter/services.dart';

typedef Shared = ({String text, String subject});

abstract class ShareDoor {
  /// Called each time something is waiting.
  void listen(void Function() waiting);

  /// What is waiting; asking takes it away.
  Future<Shared?> take();

  /// Opens a web link in the phone's browser or its own app; false when nothing can.
  Future<bool> open(String url);

  /// Opens Android's Share menu with this text; the owner picks the app. False when it did not open.
  Future<bool> send(String text);
}

class PhoneShareDoor implements ShareDoor {
  static const _channel = MethodChannel('com.prfc.prfc_app/share');

  @override
  void listen(void Function() waiting) => _channel.setMethodCallHandler((call) async {
        if (call.method == 'waiting') waiting();
      });

  @override
  Future<Shared?> take() async {
    final m = await _channel.invokeMapMethod<String, String>('take');
    return m == null ? null : (text: m['text'] ?? '', subject: m['subject'] ?? '');
  }

  @override
  Future<bool> open(String url) async => await _channel.invokeMethod<bool>('open', url) ?? false;

  @override
  Future<bool> send(String text) async => await _channel.invokeMethod<bool>('send', text) ?? false;
}
