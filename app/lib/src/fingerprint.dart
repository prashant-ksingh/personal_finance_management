// Fingerprint unlock on the phone (decision 2026-12-15): the board password is kept by
// biometric_storage, sealed with an Android Keystore key that needs a fingerprint for every
// use (biometric only, no PIN fallback) and is voided when a new fingerprint is enrolled.
// A plain marker file says only that it is turned on; it holds nothing secret.

import 'dart:io';

import 'package:biometric_storage/biometric_storage.dart';
import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';

import 'app_state.dart';

class PhoneFingerprint implements FingerprintKey {
  static const _name = 'prfc_board_password';
  static const _prompt = PromptInfo(
    androidPromptInfo: AndroidPromptInfo(
      title: 'Open your board',
      subtitle: 'Touch the fingerprint sensor',
      negativeButton: 'Use password',
      confirmationRequired: false,
    ),
  );

  Future<File> _marker() async => File(p.join((await getApplicationSupportDirectory()).path, 'fingerprint_on'));

  Future<BiometricStorageFile> _file() => BiometricStorage().getStorage(
        _name,
        options: StorageFileInitOptions(authenticationRequired: true, androidBiometricOnly: true),
        promptInfo: _prompt,
      );

  @override
  Future<bool> available() async => await BiometricStorage().canAuthenticate() == CanAuthenticateResponse.success;

  @override
  Future<bool> isSet() async => (await _marker()).exists();

  @override
  Future<String?> read() async {
    try {
      return await (await _file()).read();
    } on AuthException catch (e) {
      if (e.code != AuthExceptionCode.unknown) rethrow; // cancelled or timed out: try again later
      await forget();
      rethrow;
    } catch (_) {
      // A new fingerprint was enrolled (the key is voided) or the store is gone: turn it off;
      // the password still works and the fingerprint can be turned on again in Profile.
      await forget();
      rethrow;
    }
  }

  @override
  Future<void> save(String password) async {
    await (await _file()).write(password);
    await (await _marker()).writeAsString('1');
  }

  @override
  Future<void> forget() async {
    final m = await _marker();
    if (await m.exists()) await m.delete();
    try {
      await (await _file()).delete();
    } catch (_) {
      // Nothing kept, or the key was already voided.
    }
  }
}
