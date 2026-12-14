//! Day 2: the vault header. One real vault, and a decoy vault that is
//! indistinguishable from "no decoy". Written before the code (TDD).

use prfc_crypto::*;

fn fast() -> KdfParams {
    KdfParams {
        m_kib: MIN_M_KIB,
        t: 1,
        p: 1,
    }
}

#[test]
fn a_new_vault_opens_with_its_password_and_its_recovery_code() {
    let (header, master, code) = VaultHeader::create(b"real pw", &fast()).unwrap();
    let a = header.unlock(b"real pw").unwrap();
    assert_eq!(a.master().as_bytes(), master.as_bytes());
    let b = header.unlock_with_recovery(&code).unwrap();
    assert_eq!(b.master().as_bytes(), master.as_bytes());
}

#[test]
fn a_wrong_password_or_code_opens_nothing() {
    let (header, _, _) = VaultHeader::create(b"real pw", &fast()).unwrap();
    assert!(matches!(
        header.unlock(b"real pW"),
        Err(CryptoError::Decrypt)
    ));
    let other_code = RecoveryKey::generate().to_code();
    assert!(matches!(
        header.unlock_with_recovery(&other_code),
        Err(CryptoError::Decrypt)
    ));
}

#[test]
fn the_decoy_password_opens_a_different_vault() {
    let (mut header, real_master, _) = VaultHeader::create(b"real pw", &fast()).unwrap();
    let real = header.unlock(b"real pw").unwrap();
    let (decoy_master, decoy_code) = header.set_decoy(&real, b"decoy pw", &fast()).unwrap();
    let d = header.unlock(b"decoy pw").unwrap();
    assert_eq!(d.master().as_bytes(), decoy_master.as_bytes());
    assert_ne!(d.master().as_bytes(), real_master.as_bytes());
    assert_eq!(
        header
            .unlock_with_recovery(&decoy_code)
            .unwrap()
            .master()
            .as_bytes(),
        decoy_master.as_bytes()
    );
    // The real password still opens the real vault.
    assert_eq!(
        header.unlock(b"real pw").unwrap().master().as_bytes(),
        real_master.as_bytes()
    );
}

#[test]
fn records_of_one_vault_cannot_be_read_with_the_other() {
    let (mut header, _, _) = VaultHeader::create(b"real pw", &fast()).unwrap();
    let real = header.unlock(b"real pw").unwrap();
    header.set_decoy(&real, b"decoy pw", &fast()).unwrap();
    let decoy = header.unlock(b"decoy pw").unwrap();
    let aad = record_aad("r1", 1);
    let env = seal(&real.record_key(), &aad, b"bylaw 1: never lend money").unwrap();
    assert!(open(&decoy.record_key(), &aad, &env).is_err());
    assert_eq!(
        open(&real.record_key(), &aad, &env).unwrap(),
        b"bylaw 1: never lend money"
    );
}

#[test]
fn the_decoy_password_must_differ_from_the_real_one() {
    let (mut header, _, _) = VaultHeader::create(b"same", &fast()).unwrap();
    let real = header.unlock(b"same").unwrap();
    assert!(matches!(
        header.set_decoy(&real, b"same", &fast()),
        Err(CryptoError::DecoyMatchesReal)
    ));
}

#[test]
fn from_inside_the_decoy_setting_a_decoy_changes_nothing_but_looks_fine() {
    let (mut header, real_master, _) = VaultHeader::create(b"real pw", &fast()).unwrap();
    let real = header.unlock(b"real pw").unwrap();
    header.set_decoy(&real, b"decoy pw", &fast()).unwrap();
    let before = header.to_bytes();
    let decoy = header.unlock(b"decoy pw").unwrap();
    // Under duress, someone in the decoy tries to set "a decoy": it must
    // appear to work, so nothing reveals a second vault, and must harm nothing.
    let (_, code) = header.set_decoy(&decoy, b"attacker pw", &fast()).unwrap();
    assert!(RecoveryKey::parse(&code).is_ok(), "looks like a real code");
    assert_eq!(header.to_bytes(), before, "nothing changed");
    assert_eq!(
        header.unlock(b"real pw").unwrap().master().as_bytes(),
        real_master.as_bytes()
    );
    assert!(header.unlock(b"attacker pw").is_err());
}

#[test]
fn a_header_with_a_decoy_looks_like_one_without() {
    let (mut with, _, _) = VaultHeader::create(b"real pw", &fast()).unwrap();
    let (without, _, _) = VaultHeader::create(b"real pw", &fast()).unwrap();
    let real = with.unlock(b"real pw").unwrap();
    with.set_decoy(&real, b"decoy pw", &fast()).unwrap();
    let (a, b) = (with.to_bytes(), without.to_bytes());
    assert_eq!(a.len(), HEADER_LEN);
    assert_eq!(b.len(), HEADER_LEN);
    // Every wrapped slot, real or filler, starts with the envelope version
    // byte and is not an obvious pattern.
    for h in [&a, &b] {
        for off in slot_offsets() {
            assert_eq!(h[off], FORMAT_VERSION);
            assert!(
                h[off + 1..off + 25].iter().any(|&x| x != 0),
                "nonce must look random"
            );
        }
    }
}

#[test]
fn a_header_survives_saving_and_loading() {
    let (mut header, _, _) = VaultHeader::create(b"real pw", &fast()).unwrap();
    let real = header.unlock(b"real pw").unwrap();
    let (decoy_master, _) = header.set_decoy(&real, b"decoy pw", &fast()).unwrap();
    let loaded = VaultHeader::from_bytes(&header.to_bytes()).unwrap();
    assert_eq!(
        loaded.unlock(b"decoy pw").unwrap().master().as_bytes(),
        decoy_master.as_bytes()
    );
    assert!(VaultHeader::from_bytes(&[0u8; 10]).is_err());
    let mut bad = header.to_bytes();
    bad[0] = 9;
    assert!(VaultHeader::from_bytes(&bad).is_err());
}

#[test]
fn changing_the_password_keeps_the_vault_and_drops_the_old_password() {
    let (mut header, master, code) = VaultHeader::create(b"old pw", &fast()).unwrap();
    let v = header.unlock(b"old pw").unwrap();
    header.change_password(&v, b"new pw", &fast()).unwrap();
    assert!(header.unlock(b"old pw").is_err());
    assert_eq!(
        header.unlock(b"new pw").unwrap().master().as_bytes(),
        master.as_bytes()
    );
    assert!(
        header.unlock_with_recovery(&code).is_ok(),
        "recovery code still works"
    );
}

#[test]
fn record_key_is_derived_and_not_the_master_key() {
    let (header, master, _) = VaultHeader::create(b"pw", &fast()).unwrap();
    let v = header.unlock(b"pw").unwrap();
    assert_ne!(v.record_key().as_bytes(), master.as_bytes());
    assert_eq!(
        v.record_key().as_bytes(),
        header.unlock(b"pw").unwrap().record_key().as_bytes()
    );
}

#[test]
fn envelope_format_check_accepts_envelopes_only() {
    let env = seal(&Key::generate(), b"x", b"y").unwrap();
    assert!(check_envelope_format(&env).is_ok());
    assert!(check_envelope_format(b"plain text").is_err());
    let mut v2 = env.clone();
    v2[0] = 2;
    assert!(check_envelope_format(&v2).is_err());
}
