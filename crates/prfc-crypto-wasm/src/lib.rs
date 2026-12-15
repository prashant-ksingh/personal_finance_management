//! prfc-crypto for the React website (WebAssembly).
//!
//! Opened vaults are kept as handles inside WebAssembly memory: JavaScript
//! never receives the master key or the record key, only ciphertext and the
//! plaintext it asked for.

use prfc_crypto as core;
use wasm_bindgen::prelude::*;

fn err(e: core::CryptoError) -> JsError {
    JsError::new(&e.to_string())
}

fn key(bytes: &[u8]) -> Result<core::Key, JsError> {
    let arr: [u8; core::KEY_LEN] = bytes
        .try_into()
        .map_err(|_| JsError::new("key must be 32 bytes"))?;
    Ok(core::Key::from_bytes(arr))
}

fn params(m_kib: u32, t: u32, p: u32) -> core::KdfParams {
    core::KdfParams { m_kib, t, p }
}

// ------------------------------------------------ low-level (test vectors)

#[wasm_bindgen]
pub fn seal_with_nonce(
    key_bytes: &[u8],
    nonce: &[u8],
    aad: &[u8],
    plaintext: &[u8],
) -> Result<Vec<u8>, JsError> {
    let n: [u8; core::NONCE_LEN] = nonce
        .try_into()
        .map_err(|_| JsError::new("nonce must be 24 bytes"))?;
    core::seal_with_nonce(&key(key_bytes)?, &n, aad, plaintext).map_err(err)
}

#[wasm_bindgen]
pub fn open(key_bytes: &[u8], aad: &[u8], envelope: &[u8]) -> Result<Vec<u8>, JsError> {
    core::open(&key(key_bytes)?, aad, envelope).map_err(err)
}

#[wasm_bindgen]
pub fn derive_password_key(
    password: &[u8],
    salt: &[u8],
    m_kib: u32,
    t: u32,
    p: u32,
) -> Result<Vec<u8>, JsError> {
    let s: [u8; core::SALT_LEN] = salt
        .try_into()
        .map_err(|_| JsError::new("salt must be 16 bytes"))?;
    Ok(
        core::derive_password_key(password, &s, &params(m_kib, t, p))
            .map_err(err)?
            .as_bytes()
            .to_vec(),
    )
}

#[wasm_bindgen]
pub fn record_aad(record_id: &str, version: u64) -> Vec<u8> {
    core::record_aad(record_id, version)
}

// ------------------------------------------------ vault

/// A newly created vault: its header (to store) and the recovery code (show once).
#[wasm_bindgen]
pub struct CreatedVault {
    header: Vec<u8>,
    code: String,
}

#[wasm_bindgen]
impl CreatedVault {
    pub fn header(&self) -> Vec<u8> {
        self.header.clone()
    }
    pub fn recovery_code(&self) -> String {
        self.code.clone()
    }
}

/// An opened vault. The keys stay in here.
#[wasm_bindgen]
pub struct Vault {
    inner: core::UnlockedVault,
}

#[wasm_bindgen]
impl Vault {
    pub fn create(password: &str, m_kib: u32, t: u32, p: u32) -> Result<CreatedVault, JsError> {
        let (h, _master, code) =
            core::VaultHeader::create(password.as_bytes(), &params(m_kib, t, p)).map_err(err)?;
        Ok(CreatedVault {
            header: h.to_bytes(),
            code,
        })
    }

    pub fn unlock(header: &[u8], password: &str) -> Result<Vault, JsError> {
        let h = core::VaultHeader::from_bytes(header).map_err(err)?;
        Ok(Vault {
            inner: h.unlock(password.as_bytes()).map_err(err)?,
        })
    }

    pub fn unlock_with_recovery(header: &[u8], code: &str) -> Result<Vault, JsError> {
        let h = core::VaultHeader::from_bytes(header).map_err(err)?;
        Ok(Vault {
            inner: h.unlock_with_recovery(code).map_err(err)?,
        })
    }

    /// Sets the decoy; returns the new header to store. (From inside the
    /// decoy this pretends to work and returns the header unchanged.)
    pub fn set_decoy(
        &self,
        header: &[u8],
        decoy_password: &str,
        m_kib: u32,
        t: u32,
        p: u32,
    ) -> Result<Vec<u8>, JsError> {
        let mut h = core::VaultHeader::from_bytes(header).map_err(err)?;
        h.set_decoy(&self.inner, decoy_password.as_bytes(), &params(m_kib, t, p))
            .map_err(err)?;
        Ok(h.to_bytes())
    }

    pub fn change_password(
        &self,
        header: &[u8],
        new_password: &str,
        m_kib: u32,
        t: u32,
        p: u32,
    ) -> Result<Vec<u8>, JsError> {
        let mut h = core::VaultHeader::from_bytes(header).map_err(err)?;
        h.change_password(&self.inner, new_password.as_bytes(), &params(m_kib, t, p))
            .map_err(err)?;
        Ok(h.to_bytes())
    }

    pub fn seal_record(
        &self,
        record_id: &str,
        version: u64,
        plaintext: &[u8],
    ) -> Result<Vec<u8>, JsError> {
        core::seal(
            &self.inner.record_key(),
            &core::record_aad(record_id, version),
            plaintext,
        )
        .map_err(err)
    }

    pub fn open_record(
        &self,
        record_id: &str,
        version: u64,
        envelope: &[u8],
    ) -> Result<Vec<u8>, JsError> {
        core::open(
            &self.inner.record_key(),
            &core::record_aad(record_id, version),
            envelope,
        )
        .map_err(err)
    }
}

// ------------------------------------------------ header backup (option C)

/// The server record id of the header backup for this recovery code.
#[wasm_bindgen]
pub fn header_backup_id(code: &str) -> Result<String, JsError> {
    core::header_backup_id(code).map_err(err)
}

/// Locks a copy of the header with a key from the recovery code (record version 1).
#[wasm_bindgen]
pub fn seal_header_backup(code: &str, header: &[u8]) -> Result<Vec<u8>, JsError> {
    Ok(core::seal_header_backup(code, header).map_err(err)?.1)
}

/// Opens the backup on a new device; returns the header bytes to store.
#[wasm_bindgen]
pub fn open_header_backup(code: &str, envelope: &[u8]) -> Result<Vec<u8>, JsError> {
    Ok(core::open_header_backup(code, envelope)
        .map_err(err)?
        .to_bytes())
}
