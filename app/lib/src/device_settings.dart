// The phone's own small settings, one plain file each in the app's private folder.
// Only harmless choices go here (the lock time); nothing from the board.

import 'dart:io';

import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';

import 'app_state.dart';

class FileSettings implements DeviceSettings {
  static final _key = RegExp(r'^[a-z_]{1,40}$');

  Future<File> _file(String key) async {
    if (!_key.hasMatch(key)) throw ArgumentError.value(key, 'key');
    return File(p.join((await getApplicationSupportDirectory()).path, 'setting_$key'));
  }

  @override
  Future<String?> read(String key) async {
    final f = await _file(key);
    return await f.exists() ? f.readAsString() : null;
  }

  @override
  Future<void> write(String key, String value) async => (await _file(key)).writeAsString(value, flush: true);
}
