// The phone app's encryption (Rust through flutter_rust_bridge) must match
// the shared test vectors exactly, like the server and the website.
//
// Runs on this PC against the Windows build of the bridge:
//   cargo build -p prfc_bridge --release   (from the repo root)
//   flutter test test/crypto_vectors_test.dart   (from app/)

import 'dart:convert';
import 'dart:io';

import 'package:flutter_rust_bridge/flutter_rust_bridge_for_generated.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:prfc_app/src/rust/api/crypto.dart';
import 'package:prfc_app/src/rust/frb_generated.dart';

Uint8List hex(String s) => Uint8List.fromList([
      for (var i = 0; i < s.length; i += 2) int.parse(s.substring(i, i + 2), radix: 16)
    ]);
String toHex(List<int> b) => b.map((x) => x.toRadixString(16).padLeft(2, '0')).join();

void main() {
  late Map<String, dynamic> v;

  setUpAll(() async {
    await RustLib.init(externalLibrary: ExternalLibrary.open('../target/release/prfc_bridge.dll'));
    v = jsonDecode(File('../crates/prfc-crypto/tests/vectors/v1.json').readAsStringSync());
  });

  test('seal vectors match Rust byte for byte', () {
    for (final c in v['seal'] as List) {
      final env = sealWithNonce(
          keyBytes: hex(c['key']), nonce: hex(c['nonce']), aad: hex(c['aad']), plaintext: hex(c['plaintext']));
      expect(toHex(env), c['envelope']);
      expect(toHex(open(keyBytes: hex(c['key']), aad: hex(c['aad']), envelope: env)), c['plaintext']);
    }
  });

  test('Argon2id vector matches Rust', () async {
    for (final c in v['kdf'] as List) {
      final k = await derivePasswordKey(
          password: utf8.encode(c['password']), salt: hex(c['salt']), mKib: c['m_kib'], t: c['t'], p: c['p']);
      expect(toHex(k), c['key']);
    }
  });

  test('record binding matches Rust', () {
    final a = v['record_aad'];
    expect(toHex(recordAad(recordId: a['id'], version: BigInt.from(a['version']))), a['aad']);
  });

  test('tampered data is refused', () {
    final c = (v['seal'] as List)[1];
    final env = hex(c['envelope']);
    env[env.length - 1] ^= 1;
    expect(() => open(keyBytes: hex(c['key']), aad: hex(c['aad']), envelope: env), throwsA(anything));
  });

  test('vault: real and decoy passwords open separate vaults', () async {
    final created = await Vault.create(password: 'real pw', mKib: 19456, t: 1, p: 1);
    final real = await Vault.unlock(header: created.header, password: 'real pw');
    final withDecoy = await real.setDecoy(header: created.header, decoyPassword: 'decoy pw', mKib: 19456, t: 1, p: 1);
    final decoy = await Vault.unlock(header: withDecoy, password: 'decoy pw');

    final env = real.sealRecord(recordId: 'rec-1', version: BigInt.one, plaintext: utf8.encode('bylaw 1'));
    expect(utf8.decode(real.openRecord(recordId: 'rec-1', version: BigInt.one, envelope: env)), 'bylaw 1');
    expect(() => decoy.openRecord(recordId: 'rec-1', version: BigInt.one, envelope: env), throwsA(anything));
    expect(withDecoy.length, created.header.length);
    await expectLater(Vault.unlockWithRecovery(header: withDecoy, code: created.recoveryCode), completes);
    await expectLater(Vault.unlock(header: withDecoy, password: 'wrong'), throwsA(anything));
  });
}
