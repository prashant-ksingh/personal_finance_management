//! prfc-crypto for the Flutter phone app.
//!
//! An opened vault is an opaque handle: Dart never receives the master key or
//! the record key, only ciphertext and the plaintext it asked for.

use anyhow::{anyhow, Result};
use flutter_rust_bridge::frb;
use prfc_crypto as core;

fn key(bytes: &[u8]) -> Result<core::Key> {
    let arr: [u8; core::KEY_LEN] = bytes
        .try_into()
        .map_err(|_| anyhow!("key must be 32 bytes"))?;
    Ok(core::Key::from_bytes(arr))
}

fn params(m_kib: u32, t: u32, p: u32) -> core::KdfParams {
    core::KdfParams { m_kib, t, p }
}

// ------------------------------------------------ low-level (test vectors)

#[frb(sync)]
pub fn seal_with_nonce(
    key_bytes: Vec<u8>,
    nonce: Vec<u8>,
    aad: Vec<u8>,
    plaintext: Vec<u8>,
) -> Result<Vec<u8>> {
    let n: [u8; core::NONCE_LEN] = nonce
        .as_slice()
        .try_into()
        .map_err(|_| anyhow!("nonce must be 24 bytes"))?;
    Ok(core::seal_with_nonce(
        &key(&key_bytes)?,
        &n,
        &aad,
        &plaintext,
    )?)
}

#[frb(sync)]
pub fn open(key_bytes: Vec<u8>, aad: Vec<u8>, envelope: Vec<u8>) -> Result<Vec<u8>> {
    Ok(core::open(&key(&key_bytes)?, &aad, &envelope)?)
}

pub fn derive_password_key(
    password: Vec<u8>,
    salt: Vec<u8>,
    m_kib: u32,
    t: u32,
    p: u32,
) -> Result<Vec<u8>> {
    let s: [u8; core::SALT_LEN] = salt
        .as_slice()
        .try_into()
        .map_err(|_| anyhow!("salt must be 16 bytes"))?;
    Ok(
        core::derive_password_key(&password, &s, &params(m_kib, t, p))?
            .as_bytes()
            .to_vec(),
    )
}

#[frb(sync)]
pub fn record_aad(record_id: String, version: u64) -> Vec<u8> {
    core::record_aad(&record_id, version)
}

// ------------------------------------------------ vault

/// A newly created vault: its header (to store) and the recovery code (show once).
pub struct CreatedVault {
    pub header: Vec<u8>,
    pub recovery_code: String,
}

/// An opened vault. The keys stay on the Rust side.
#[frb(opaque)]
pub struct Vault {
    inner: core::UnlockedVault,
}

impl Vault {
    pub fn create(password: String, m_kib: u32, t: u32, p: u32) -> Result<CreatedVault> {
        let (h, _master, code) =
            core::VaultHeader::create(password.as_bytes(), &params(m_kib, t, p))?;
        Ok(CreatedVault {
            header: h.to_bytes(),
            recovery_code: code,
        })
    }

    pub fn unlock(header: Vec<u8>, password: String) -> Result<Vault> {
        let h = core::VaultHeader::from_bytes(&header)?;
        Ok(Vault {
            inner: h.unlock(password.as_bytes())?,
        })
    }

    pub fn unlock_with_recovery(header: Vec<u8>, code: String) -> Result<Vault> {
        let h = core::VaultHeader::from_bytes(&header)?;
        Ok(Vault {
            inner: h.unlock_with_recovery(&code)?,
        })
    }

    /// Sets the decoy; returns the new header to store.
    pub fn set_decoy(
        &self,
        header: Vec<u8>,
        decoy_password: String,
        m_kib: u32,
        t: u32,
        p: u32,
    ) -> Result<Vec<u8>> {
        let mut h = core::VaultHeader::from_bytes(&header)?;
        h.set_decoy(&self.inner, decoy_password.as_bytes(), &params(m_kib, t, p))?;
        Ok(h.to_bytes())
    }

    #[frb(sync)]
    pub fn seal_record(
        &self,
        record_id: String,
        version: u64,
        plaintext: Vec<u8>,
    ) -> Result<Vec<u8>> {
        Ok(core::seal(
            &self.inner.record_key(),
            &core::record_aad(&record_id, version),
            &plaintext,
        )?)
    }

    #[frb(sync)]
    pub fn open_record(
        &self,
        record_id: String,
        version: u64,
        envelope: Vec<u8>,
    ) -> Result<Vec<u8>> {
        Ok(core::open(
            &self.inner.record_key(),
            &core::record_aad(&record_id, version),
            &envelope,
        )?)
    }
}

#[frb(init)]
pub fn init_app() {
    flutter_rust_bridge::setup_default_user_utils();
}

// ------------------------------------------------ recovery backup (option C)

/// Where the locked header copy lives on the server, worked out from the recovery code.
#[frb(sync)]
pub fn header_backup_id(code: String) -> Result<String> {
    Ok(core::header_backup_id(&code)?)
}

/// The header from its backup; fails if the code does not open it.
#[frb(sync)]
pub fn open_header_backup(code: String, envelope: Vec<u8>) -> Result<Vec<u8>> {
    Ok(core::open_header_backup(&code, &envelope)?.to_bytes())
}

/// Seals the header backup (the website makes it; the phone can too). Returns (id, envelope).
pub fn seal_header_backup(code: String, header: Vec<u8>) -> Result<(String, Vec<u8>)> {
    Ok(core::seal_header_backup(&code, &header)?)
}
