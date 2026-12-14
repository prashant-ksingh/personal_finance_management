//! The vault header: the owner's real vault and an optional decoy vault.
//!
//! The header always holds **two** slot pairs (password + recovery). Without
//! a decoy, the second pair is random filler shaped exactly like a real pair,
//! so the stored bytes never reveal whether a decoy exists. Unlocking always
//! runs the password derivation for both pairs, so the time taken does not
//! reveal which pair opened (ARCHITECTURE, REFINED 2026-12-13: decoy password).

use crate::*;

/// Wrapped master key: envelope of a 32-byte key.
const WRAPPED_LEN: usize = 1 + NONCE_LEN + KEY_LEN + TAG_LEN; // 73
const PAIR_LEN: usize = SALT_LEN + WRAPPED_LEN + WRAPPED_LEN; // 162
const HEADER_VERSION: u8 = 1;
/// Fixed size of a saved header, decoy or not.
pub const HEADER_LEN: usize = 1 + 12 + 2 * PAIR_LEN; // 337

const RECORD_KEY_INFO: &[u8] = b"prfc:records:v1";

#[derive(Clone, PartialEq, Eq)]
struct SlotPair {
    salt: [u8; SALT_LEN],
    password: Vec<u8>,
    recovery: Vec<u8>,
}

impl SlotPair {
    fn real(password: &[u8], master: &Key, params: &KdfParams) -> Result<(Self, String)> {
        let mut salt = [0u8; SALT_LEN];
        OsRng.fill_bytes(&mut salt);
        let kek = derive_password_key(password, &salt, params)?;
        let rk = RecoveryKey::generate();
        Ok((
            SlotPair {
                salt,
                password: seal(&kek, SLOT_AAD_PASSWORD, master.as_bytes())?,
                recovery: seal(&rk.kek(), SLOT_AAD_RECOVERY, master.as_bytes())?,
            },
            rk.to_code(),
        ))
    }

    /// Random bytes shaped exactly like a real pair.
    fn filler() -> Self {
        let mut salt = [0u8; SALT_LEN];
        OsRng.fill_bytes(&mut salt);
        let fill = || {
            let mut w = vec![0u8; WRAPPED_LEN];
            OsRng.fill_bytes(&mut w);
            w[0] = FORMAT_VERSION;
            w
        };
        SlotPair {
            salt,
            password: fill(),
            recovery: fill(),
        }
    }
}

/// An opened vault. Holds the master key; wiped when dropped.
pub struct UnlockedVault {
    master: Key,
    slot: usize,
}

impl UnlockedVault {
    pub fn master(&self) -> &Key {
        &self.master
    }

    /// The key that encrypts this vault's records (derived; never the master key itself).
    pub fn record_key(&self) -> Key {
        let mut out = [0u8; KEY_LEN];
        Hkdf::<Sha256>::new(None, self.master.as_bytes())
            .expand(RECORD_KEY_INFO, &mut out)
            .expect("32 bytes is a valid HKDF-SHA256 length");
        let k = Key::from_bytes(out);
        out.zeroize();
        k
    }
}

impl std::fmt::Debug for UnlockedVault {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("UnlockedVault(<hidden>)")
    }
}

#[derive(Clone, PartialEq, Eq)]
pub struct VaultHeader {
    params: KdfParams,
    pairs: [SlotPair; 2],
}

impl std::fmt::Debug for VaultHeader {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("VaultHeader(<hidden>)")
    }
}

impl VaultHeader {
    /// A new vault. Returns the header, the master key and the recovery code
    /// to show the owner once.
    pub fn create(password: &[u8], params: &KdfParams) -> Result<(Self, Key, String)> {
        let master = Key::generate();
        let (pair, code) = SlotPair::real(password, &master, params)?;
        Ok((
            VaultHeader {
                params: *params,
                pairs: [pair, SlotPair::filler()],
            },
            master,
            code,
        ))
    }

    /// Opens whichever vault the password belongs to. Always does the full
    /// work for both pairs, so timing gives nothing away.
    pub fn unlock(&self, password: &[u8]) -> Result<UnlockedVault> {
        let mut found = None;
        for (i, pair) in self.pairs.iter().enumerate() {
            let kek = derive_password_key(password, &pair.salt, &self.params)?;
            if let Ok(master) = unwrap_master(&kek, SLOT_AAD_PASSWORD, &pair.password) {
                if found.is_none() {
                    found = Some(UnlockedVault { master, slot: i });
                }
            }
        }
        found.ok_or(CryptoError::Decrypt)
    }

    pub fn unlock_with_recovery(&self, code: &str) -> Result<UnlockedVault> {
        let rk = RecoveryKey::parse(code).map_err(|_| CryptoError::Decrypt)?;
        let kek = rk.kek();
        let mut found = None;
        for (i, pair) in self.pairs.iter().enumerate() {
            if let Ok(master) = unwrap_master(&kek, SLOT_AAD_RECOVERY, &pair.recovery) {
                if found.is_none() {
                    found = Some(UnlockedVault { master, slot: i });
                }
            }
        }
        found.ok_or(CryptoError::Decrypt)
    }

    /// Sets (or replaces) the decoy. Only works from inside the real vault;
    /// from inside the decoy it pretends to work and changes nothing.
    /// Returns the decoy master key and the decoy's recovery code.
    pub fn set_decoy(
        &mut self,
        from: &UnlockedVault,
        decoy_password: &[u8],
        params: &KdfParams,
    ) -> Result<(Key, String)> {
        if *params != self.params {
            return Err(CryptoError::ParamsMismatch);
        }
        if from.slot != 0 {
            return Ok((Key::generate(), RecoveryKey::generate().to_code()));
        }
        let real_kek = derive_password_key(decoy_password, &self.pairs[0].salt, &self.params)?;
        if unwrap_master(&real_kek, SLOT_AAD_PASSWORD, &self.pairs[0].password).is_ok() {
            return Err(CryptoError::DecoyMatchesReal);
        }
        let decoy_master = Key::generate();
        let (pair, code) = SlotPair::real(decoy_password, &decoy_master, &self.params)?;
        self.pairs[1] = pair;
        Ok((decoy_master, code))
    }

    /// Changes the password of the vault that is open. The recovery code is kept.
    pub fn change_password(
        &mut self,
        from: &UnlockedVault,
        new_password: &[u8],
        params: &KdfParams,
    ) -> Result<()> {
        if *params != self.params {
            return Err(CryptoError::ParamsMismatch);
        }
        let other = 1 - from.slot;
        let other_kek = derive_password_key(new_password, &self.pairs[other].salt, &self.params)?;
        if unwrap_master(&other_kek, SLOT_AAD_PASSWORD, &self.pairs[other].password).is_ok() {
            if from.slot == 0 {
                return Err(CryptoError::DecoyMatchesReal);
            }
            // From the decoy, a clash with the real password must not be revealed.
            return Ok(());
        }
        let mut salt = [0u8; SALT_LEN];
        OsRng.fill_bytes(&mut salt);
        let kek = derive_password_key(new_password, &salt, &self.params)?;
        let pair = &mut self.pairs[from.slot];
        pair.salt = salt;
        pair.password = seal(&kek, SLOT_AAD_PASSWORD, from.master.as_bytes())?;
        Ok(())
    }

    /// Fixed-size bytes: `version | m_kib | t | p | pair0 | pair1`.
    pub fn to_bytes(&self) -> Vec<u8> {
        let mut out = Vec::with_capacity(HEADER_LEN);
        out.push(HEADER_VERSION);
        out.extend_from_slice(&self.params.m_kib.to_be_bytes());
        out.extend_from_slice(&self.params.t.to_be_bytes());
        out.extend_from_slice(&self.params.p.to_be_bytes());
        for pair in &self.pairs {
            out.extend_from_slice(&pair.salt);
            out.extend_from_slice(&pair.password);
            out.extend_from_slice(&pair.recovery);
        }
        debug_assert_eq!(out.len(), HEADER_LEN);
        out
    }

    pub fn from_bytes(bytes: &[u8]) -> Result<Self> {
        if bytes.len() != HEADER_LEN || bytes[0] != HEADER_VERSION {
            return Err(CryptoError::Malformed);
        }
        let u32_at = |o: usize| u32::from_be_bytes(bytes[o..o + 4].try_into().unwrap());
        let params = KdfParams {
            m_kib: u32_at(1),
            t: u32_at(5),
            p: u32_at(9),
        };
        if params.m_kib < MIN_M_KIB || params.t < 1 || params.p < 1 {
            return Err(CryptoError::WeakParams);
        }
        let pair_at = |o: usize| SlotPair {
            salt: bytes[o..o + SALT_LEN].try_into().unwrap(),
            password: bytes[o + SALT_LEN..o + SALT_LEN + WRAPPED_LEN].to_vec(),
            recovery: bytes[o + SALT_LEN + WRAPPED_LEN..o + PAIR_LEN].to_vec(),
        };
        Ok(VaultHeader {
            params,
            pairs: [pair_at(13), pair_at(13 + PAIR_LEN)],
        })
    }
}

/// Byte offsets of the four wrapped slots in `to_bytes()` (for tests and audits).
pub fn slot_offsets() -> [usize; 4] {
    let p0 = 13 + SALT_LEN;
    let p1 = 13 + PAIR_LEN + SALT_LEN;
    [p0, p0 + WRAPPED_LEN, p1, p1 + WRAPPED_LEN]
}

/// Format check without a key (used by the server): an envelope of the
/// current version, long enough to hold a nonce and a tag.
pub fn check_envelope_format(envelope: &[u8]) -> Result<()> {
    match envelope.first() {
        None => Err(CryptoError::Malformed),
        Some(&v) if v != FORMAT_VERSION => Err(CryptoError::UnsupportedVersion(v)),
        Some(_) if envelope.len() < 1 + NONCE_LEN + TAG_LEN => Err(CryptoError::Malformed),
        Some(_) => Ok(()),
    }
}
