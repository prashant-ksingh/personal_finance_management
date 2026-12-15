//! PRFC shared encryption core.
//!
//! One implementation for every side of PRFC: the Rust server (format checks
//! and tests only; it never holds keys), the React page (compiled to
//! WebAssembly) and the Flutter app (through `flutter_rust_bridge`).
//!
//! Design (ARCHITECTURE.md, REFINED 2026-12-13 / 2026-12-14):
//! - Records: XChaCha20-Poly1305 with a 256-bit key and a random 192-bit nonce.
//!   Envelope = `version (1) | nonce (24) | ciphertext | tag (16)`.
//! - The associated data binds each record to its id and version, so the
//!   server cannot swap records or replay an old version unnoticed.
//! - Master key: random 256-bit, wrapped in key slots: one opened by the
//!   password (Argon2id), one by the recovery key (HKDF-SHA256).
//! - Post-quantum: only 256-bit symmetric primitives are used on the data
//!   path, and no public-key exchange.

use argon2::{Algorithm, Argon2, Params, Version};
use chacha20poly1305::aead::{Aead, KeyInit, Payload};
use chacha20poly1305::{XChaCha20Poly1305, XNonce};
use hkdf::Hkdf;
use rand_core::{OsRng, RngCore};
use sha2::{Digest, Sha256};
use zeroize::{Zeroize, ZeroizeOnDrop};

mod vault;
pub use vault::{
    check_envelope_format, header_backup_id, open_header_backup, seal_header_backup, slot_offsets,
    UnlockedVault, VaultHeader, HEADER_LEN,
};

/// Version byte at the start of every envelope.
pub const FORMAT_VERSION: u8 = 1;
pub const KEY_LEN: usize = 32;
pub const NONCE_LEN: usize = 24;
pub const TAG_LEN: usize = 16;
pub const SALT_LEN: usize = 16;
/// Lowest Argon2id memory accepted (OWASP minimum, 19 MiB).
pub const MIN_M_KIB: u32 = 19_456;

const SLOT_AAD_PASSWORD: &[u8] = b"prfc:keyslot:v1:password";
const SLOT_AAD_RECOVERY: &[u8] = b"prfc:keyslot:v1:recovery";
const RECOVERY_KEK_INFO: &[u8] = b"prfc:recovery-kek:v1";
const RECOVERY_CHECK_DOMAIN: &[u8] = b"prfc:recovery-check:v1";

#[derive(Debug, thiserror::Error, PartialEq, Eq)]
pub enum CryptoError {
    /// Wrong key, wrong associated data, or tampered data. Deliberately one
    /// error, so nothing reveals which of these it was.
    #[error("could not decrypt")]
    Decrypt,
    #[error("malformed envelope")]
    Malformed,
    #[error("unsupported format version {0}")]
    UnsupportedVersion(u8),
    #[error("key-derivation parameters are too weak")]
    WeakParams,
    #[error("key derivation failed")]
    Kdf,
    #[error("recovery code is not valid")]
    BadRecoveryCode,
    #[error("this key slot is not of that kind")]
    WrongSlotKind,
    #[error("the decoy password must differ from the real one")]
    DecoyMatchesReal,
    #[error("both vaults must use the same key-derivation parameters")]
    ParamsMismatch,
}

pub type Result<T> = std::result::Result<T, CryptoError>;

// ---------------------------------------------------------------- keys

/// A 256-bit secret key. Wiped from memory when dropped; never printed.
#[derive(Clone, Zeroize, ZeroizeOnDrop)]
pub struct Key([u8; KEY_LEN]);

impl Key {
    pub fn from_bytes(bytes: [u8; KEY_LEN]) -> Self {
        Key(bytes)
    }
    pub fn generate() -> Self {
        let mut k = [0u8; KEY_LEN];
        OsRng.fill_bytes(&mut k);
        Key(k)
    }
    pub fn as_bytes(&self) -> &[u8; KEY_LEN] {
        &self.0
    }
}

impl std::fmt::Debug for Key {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("Key(<hidden>)")
    }
}

// ---------------------------------------------------------------- records

/// Associated data that binds a record to its id and version.
/// Length-prefixed, so ("a1", 0) and ("a", 10) can never collide.
pub fn record_aad(record_id: &str, version: u64) -> Vec<u8> {
    let id = record_id.as_bytes();
    let mut out = Vec::with_capacity(15 + 4 + id.len() + 8);
    out.extend_from_slice(b"prfc:record:v1:");
    out.extend_from_slice(&(id.len() as u32).to_be_bytes());
    out.extend_from_slice(id);
    out.extend_from_slice(&version.to_be_bytes());
    out
}

/// Encrypt with a fresh random nonce. This is the only call real code uses.
pub fn seal(key: &Key, aad: &[u8], plaintext: &[u8]) -> Result<Vec<u8>> {
    let mut nonce = [0u8; NONCE_LEN];
    OsRng.fill_bytes(&mut nonce);
    seal_with_nonce(key, &nonce, aad, plaintext)
}

/// Encrypt with a given nonce. **For test vectors only:** reusing a nonce
/// with the same key breaks the encryption.
pub fn seal_with_nonce(
    key: &Key,
    nonce: &[u8; NONCE_LEN],
    aad: &[u8],
    plaintext: &[u8],
) -> Result<Vec<u8>> {
    let cipher = XChaCha20Poly1305::new(key.as_bytes().into());
    let ct = cipher
        .encrypt(
            XNonce::from_slice(nonce),
            Payload {
                msg: plaintext,
                aad,
            },
        )
        .map_err(|_| CryptoError::Malformed)?;
    let mut env = Vec::with_capacity(1 + NONCE_LEN + ct.len());
    env.push(FORMAT_VERSION);
    env.extend_from_slice(nonce);
    env.extend_from_slice(&ct);
    Ok(env)
}

/// Decrypt an envelope. Fails on a wrong key, wrong associated data or any change.
pub fn open(key: &Key, aad: &[u8], envelope: &[u8]) -> Result<Vec<u8>> {
    let (&version, rest) = envelope.split_first().ok_or(CryptoError::Malformed)?;
    if version != FORMAT_VERSION {
        return Err(CryptoError::UnsupportedVersion(version));
    }
    if rest.len() < NONCE_LEN + TAG_LEN {
        return Err(CryptoError::Malformed);
    }
    let (nonce, ct) = rest.split_at(NONCE_LEN);
    XChaCha20Poly1305::new(key.as_bytes().into())
        .decrypt(XNonce::from_slice(nonce), Payload { msg: ct, aad })
        .map_err(|_| CryptoError::Decrypt)
}

// ---------------------------------------------------------------- password key

/// Argon2id cost. Stored with each password slot so it can be raised later.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct KdfParams {
    pub m_kib: u32,
    pub t: u32,
    pub p: u32,
}

impl Default for KdfParams {
    /// 64 MiB, 3 passes, 1 lane. Measured 2026-12-14 on the owner's PC
    /// (i5-7300U): 0.30 s native. Expect it to be slower in the browser
    /// (WebAssembly); time it again on Day 2.
    fn default() -> Self {
        KdfParams {
            m_kib: 65_536,
            t: 3,
            p: 1,
        }
    }
}

pub fn derive_password_key(
    password: &[u8],
    salt: &[u8; SALT_LEN],
    params: &KdfParams,
) -> Result<Key> {
    if params.m_kib < MIN_M_KIB || params.t < 1 || params.p < 1 {
        return Err(CryptoError::WeakParams);
    }
    let p = Params::new(params.m_kib, params.t, params.p, Some(KEY_LEN))
        .map_err(|_| CryptoError::WeakParams)?;
    let mut out = [0u8; KEY_LEN];
    Argon2::new(Algorithm::Argon2id, Version::V0x13, p)
        .hash_password_into(password, salt, &mut out)
        .map_err(|_| CryptoError::Kdf)?;
    let key = Key(out);
    out.zeroize();
    Ok(key)
}

// ---------------------------------------------------------------- recovery key

/// A 256-bit recovery key, shown once as a code the owner writes down.
#[derive(Clone, Zeroize, ZeroizeOnDrop)]
pub struct RecoveryKey([u8; KEY_LEN]);

// Crockford base32: no I, L, O or U, so it is easy to read and write by hand.
const B32: &[u8; 32] = b"0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const CODE_BYTES: usize = KEY_LEN + 2; // key + 16-bit typo check
const CODE_SYMBOLS: usize = (CODE_BYTES * 8).div_ceil(5); // 55

impl RecoveryKey {
    /// A key from known bytes: for cross-platform test vectors.
    pub fn from_bytes(key: [u8; KEY_LEN]) -> Self {
        RecoveryKey(key)
    }

    pub fn generate() -> Self {
        let mut k = [0u8; KEY_LEN];
        OsRng.fill_bytes(&mut k);
        RecoveryKey(k)
    }

    pub fn as_bytes(&self) -> &[u8; KEY_LEN] {
        &self.0
    }

    fn check(key: &[u8; KEY_LEN]) -> [u8; 2] {
        let d = Sha256::new()
            .chain_update(RECOVERY_CHECK_DOMAIN)
            .chain_update(key)
            .finalize();
        [d[0], d[1]]
    }

    /// The code to write down: 55 symbols in groups of 4, e.g. `7K3Q-…`.
    pub fn to_code(&self) -> String {
        let mut bytes = Vec::with_capacity(CODE_BYTES);
        bytes.extend_from_slice(&self.0);
        bytes.extend_from_slice(&Self::check(&self.0));
        let mut symbols = String::with_capacity(CODE_SYMBOLS);
        let (mut acc, mut bits) = (0u32, 0u32);
        for b in &bytes {
            acc = (acc << 8) | *b as u32;
            bits += 8;
            while bits >= 5 {
                bits -= 5;
                symbols.push(B32[((acc >> bits) & 31) as usize] as char);
            }
        }
        if bits > 0 {
            symbols.push(B32[((acc << (5 - bits)) & 31) as usize] as char);
        }
        bytes.zeroize();
        let groups: Vec<String> = symbols
            .as_bytes()
            .chunks(4)
            .map(|c| String::from_utf8_lossy(c).into_owned())
            .collect();
        symbols.zeroize();
        groups.join("-")
    }

    /// Read a code back. Forgives case, spaces, dashes, O for 0 and I/L for 1.
    /// Refuses wrong length, bad symbols and typos (16-bit check).
    pub fn parse(code: &str) -> Result<Self> {
        let mut values = Vec::with_capacity(CODE_SYMBOLS);
        for c in code.chars() {
            let c = c.to_ascii_uppercase();
            let c = match c {
                ' ' | '-' => continue,
                'O' => '0',
                'I' | 'L' => '1',
                other => other,
            };
            let v = B32
                .iter()
                .position(|&s| s as char == c)
                .ok_or(CryptoError::BadRecoveryCode)?;
            values.push(v as u32);
        }
        if values.len() != CODE_SYMBOLS {
            return Err(CryptoError::BadRecoveryCode);
        }
        let mut bytes = Vec::with_capacity(CODE_BYTES);
        let (mut acc, mut bits) = (0u32, 0u32);
        for v in values {
            acc = (acc << 5) | v;
            bits += 5;
            if bits >= 8 {
                bits -= 8;
                bytes.push((acc >> bits) as u8);
            }
        }
        // Leftover padding bits must be zero.
        if bits > 0 && (acc & ((1 << bits) - 1)) != 0 {
            return Err(CryptoError::BadRecoveryCode);
        }
        if bytes.len() != CODE_BYTES {
            return Err(CryptoError::BadRecoveryCode);
        }
        let mut key = [0u8; KEY_LEN];
        key.copy_from_slice(&bytes[..KEY_LEN]);
        let ok = Self::check(&key) == [bytes[KEY_LEN], bytes[KEY_LEN + 1]];
        bytes.zeroize();
        if !ok {
            key.zeroize();
            return Err(CryptoError::BadRecoveryCode);
        }
        Ok(RecoveryKey(key))
    }

    fn kek(&self) -> Key {
        let mut out = [0u8; KEY_LEN];
        Hkdf::<Sha256>::new(None, &self.0)
            .expand(RECOVERY_KEK_INFO, &mut out)
            .expect("32 bytes is a valid HKDF-SHA256 length");
        Key(out)
    }
}

// ---------------------------------------------------------------- key slots

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum SlotKind {
    Password {
        salt: [u8; SALT_LEN],
        params: KdfParams,
    },
    Recovery,
}

/// The master key, wrapped (encrypted) so only a password or the recovery key opens it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct KeySlot {
    pub kind: SlotKind,
    pub wrapped: Vec<u8>,
}

impl KeySlot {
    pub fn for_password(password: &[u8], master: &Key, params: &KdfParams) -> Result<Self> {
        let mut salt = [0u8; SALT_LEN];
        OsRng.fill_bytes(&mut salt);
        let kek = derive_password_key(password, &salt, params)?;
        Ok(KeySlot {
            kind: SlotKind::Password {
                salt,
                params: *params,
            },
            wrapped: seal(&kek, SLOT_AAD_PASSWORD, master.as_bytes())?,
        })
    }

    /// Makes a new recovery key and its slot. Returns the code to show the owner once.
    pub fn for_new_recovery_key(master: &Key) -> Result<(Self, String)> {
        let rk = RecoveryKey::generate();
        let slot = KeySlot {
            kind: SlotKind::Recovery,
            wrapped: seal(&rk.kek(), SLOT_AAD_RECOVERY, master.as_bytes())?,
        };
        Ok((slot, rk.to_code()))
    }

    pub fn unlock_with_password(&self, password: &[u8]) -> Result<Key> {
        let SlotKind::Password { salt, params } = &self.kind else {
            return Err(CryptoError::WrongSlotKind);
        };
        let kek = derive_password_key(password, salt, params)?;
        unwrap_master(&kek, SLOT_AAD_PASSWORD, &self.wrapped)
    }

    pub fn unlock_with_recovery(&self, rk: &RecoveryKey) -> Result<Key> {
        if self.kind != SlotKind::Recovery {
            return Err(CryptoError::WrongSlotKind);
        }
        unwrap_master(&rk.kek(), SLOT_AAD_RECOVERY, &self.wrapped)
    }
}

fn unwrap_master(kek: &Key, aad: &[u8], wrapped: &[u8]) -> Result<Key> {
    let mut raw = open(kek, aad, wrapped)?;
    let bytes: [u8; KEY_LEN] = raw
        .as_slice()
        .try_into()
        .map_err(|_| CryptoError::Malformed)?;
    raw.zeroize();
    Ok(Key(bytes))
}
