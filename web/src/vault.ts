// The browser side of the shared Rust encryption core. An opened vault is a
// handle into WebAssembly memory: the keys never become JavaScript values.

import init, { header_backup_id, initSync, open_header_backup, seal_header_backup, Vault } from './wasm/prfc_crypto_wasm.js';
import { decodeAny, type BoardRecord } from './decisions';
import type { StoredRecord } from './store';

export interface KdfParams {
  m: number;
  t: number;
  p: number;
}

/** Argon2id 64 MiB, 3 passes: about 0.45 s to unlock in Chrome on the owner's PC. */
export const DEFAULT_KDF: KdfParams = { m: 65536, t: 3, p: 1 };

let loading: Promise<unknown> | null = null;

export function loadCrypto(): Promise<unknown> {
  return (loading ??= init());
}

/** For tests in Node: load from the .wasm bytes. */
export function loadCryptoSync(bytes: BufferSource): void {
  initSync({ module: bytes });
}

/** Makes a new vault. The recovery code is returned once and stored nowhere. */
export function createVault(password: string, kdf: KdfParams = DEFAULT_KDF): { header: Uint8Array; code: string } {
  const created = Vault.create(password, kdf.m, kdf.t, kdf.p);
  try {
    return { header: created.header(), code: created.recovery_code() };
  } finally {
    created.free();
  }
}

export class OpenVault {
  #v: Vault | null;

  private constructor(v: Vault) {
    this.#v = v;
  }

  /** Throws if the password opens neither the real vault nor the decoy. */
  static unlock(header: Uint8Array, password: string): OpenVault {
    return new OpenVault(Vault.unlock(header, password));
  }

  /** Opens with the paper recovery code; the owner must then choose a new password. */
  static unlockWithRecovery(header: Uint8Array, code: string): OpenVault {
    return new OpenVault(Vault.unlock_with_recovery(header, code))
  }

  /** Returns the new header to store. The recovery code stays the same. */
  changePassword(header: Uint8Array, newPassword: string, kdf: KdfParams = DEFAULT_KDF): Uint8Array {
    return this.#vault().change_password(header, newPassword, kdf.m, kdf.t, kdf.p)
  }

  /**
   * Returns the new header to store. The decoy opens a separate, empty board.
   * From inside the decoy this appears to work and changes nothing.
   */
  setDecoy(header: Uint8Array, decoyPassword: string, kdf: KdfParams = DEFAULT_KDF): Uint8Array {
    return this.#vault().set_decoy(header, decoyPassword, kdf.m, kdf.t, kdf.p)
  }

  #vault(): Vault {
    if (!this.#v) throw new Error('the vault is locked')
    return this.#v
  }

  seal(r: BoardRecord): StoredRecord {
    if (!this.#v) throw new Error('the vault is locked');
    const bytes = new TextEncoder().encode(JSON.stringify(r));
    return { id: r.id, version: r.version, envelope: this.#v.seal_record(r.id, BigInt(r.version), bytes) };
  }

  /** null when the record belongs to the other vault, was moved, or was changed. */
  open(r: StoredRecord): BoardRecord | null {
    if (!this.#v) return null;
    try {
      return decodeAny(this.#v.open_record(r.id, BigInt(r.version), r.envelope), r.id, r.version);
    } catch {
      return null;
    }
  }

  /** Wipes the keys from WebAssembly memory. */
  close(): void {
    this.#v?.free();
    this.#v = null;
  }
}

/**
 * Option C (owner, 2026-12-15): a copy of the header kept on the server as an ordinary-looking
 * record, locked with a key from the recovery code. Its id comes from the code too, so a new
 * device that knows the code can find and open it. Throws if the code does not open this header.
 */
export function headerBackup(code: string, header: Uint8Array): StoredRecord {
  return { id: header_backup_id(code), version: 1, envelope: seal_header_backup(code, header) };
}

export function headerBackupId(code: string): string {
  return header_backup_id(code);
}

/** The header from its backup; throws if the code does not open it. */
export function openHeaderBackup(code: string, envelope: Uint8Array): Uint8Array {
  return open_header_backup(code, envelope);
}
