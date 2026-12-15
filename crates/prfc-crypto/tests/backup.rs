//! Option C (owner, 2026-12-15): a copy of the vault header kept on the server,
//! locked with a key that only the recovery code gives. Written before the code (TDD).

use prfc_crypto::*;

fn fast() -> KdfParams {
    KdfParams {
        m_kib: MIN_M_KIB,
        t: 1,
        p: 1,
    }
}

#[test]
fn the_backup_opens_with_the_recovery_code_and_the_header_then_opens_the_vault() {
    let (header, master, code) = VaultHeader::create(b"real pw", &fast()).unwrap();
    let (id, envelope) = seal_header_backup(&code, &header.to_bytes()).unwrap();
    assert_eq!(id, header_backup_id(&code).unwrap());
    check_envelope_format(&envelope).unwrap();
    let back = open_header_backup(&code, &envelope).unwrap();
    assert_eq!(back, header);
    assert_eq!(
        back.unlock_with_recovery(&code)
            .unwrap()
            .master()
            .as_bytes(),
        master.as_bytes()
    );
}

#[test]
fn another_code_finds_another_place_and_cannot_open_it() {
    let (header, _, code) = VaultHeader::create(b"real pw", &fast()).unwrap();
    let other = RecoveryKey::generate().to_code();
    let (_, envelope) = seal_header_backup(&code, &header.to_bytes()).unwrap();
    assert_ne!(
        header_backup_id(&code).unwrap(),
        header_backup_id(&other).unwrap()
    );
    assert!(matches!(
        open_header_backup(&other, &envelope),
        Err(CryptoError::Decrypt)
    ));
}

#[test]
fn a_header_the_code_does_not_open_is_never_backed_up() {
    let (header, _, _) = VaultHeader::create(b"real pw", &fast()).unwrap();
    let other = RecoveryKey::generate().to_code();
    assert!(seal_header_backup(&other, &header.to_bytes()).is_err());
    assert!(seal_header_backup("not a code", &header.to_bytes()).is_err());
}

#[test]
fn the_backup_is_bound_to_its_place() {
    // Moved to another id (or changed), it does not open.
    let (header, _, code) = VaultHeader::create(b"real pw", &fast()).unwrap();
    let (_, mut envelope) = seal_header_backup(&code, &header.to_bytes()).unwrap();
    let last = envelope.len() - 1;
    envelope[last] ^= 1;
    assert!(open_header_backup(&code, &envelope).is_err());
}

#[test]
fn the_backup_still_opens_after_a_password_change() {
    let (header, _, code) = VaultHeader::create(b"real pw", &fast()).unwrap();
    let (_, envelope) = seal_header_backup(&code, &header.to_bytes()).unwrap();
    let opened = header.unlock(b"real pw").unwrap();
    let mut changed = header.clone();
    changed
        .change_password(&opened, b"new pw", &fast())
        .unwrap();
    assert_ne!(changed, header);
    // The old copy still opens with the code; the owner then picks a new password.
    let old = open_header_backup(&code, &envelope).unwrap();
    assert!(old.unlock_with_recovery(&code).is_ok());
    assert!(changed.unlock_with_recovery(&code).is_ok());
}

#[test]
fn the_place_is_a_fixed_uuid_shaped_id_pinned_for_every_platform() {
    let code = RecoveryKey::from_bytes([7u8; KEY_LEN]).to_code();
    let id = header_backup_id(&code).unwrap();
    assert_eq!(id.len(), 36);
    assert_eq!(&id[14..15], "4");
    assert!(matches!(&id[19..20], "8" | "9" | "a" | "b"));
    assert_eq!(id, header_backup_id(&code.to_lowercase()).unwrap());
    // Pinned: the WebAssembly build and the phone app must find the same place.
    assert_eq!(id, PINNED_ID);
}

// Checked independently with Node.js crypto.hkdfSync (2026-12-15).
const PINNED_ID: &str = "f5b81e0f-1769-4122-9421-c074abeff1c1";
