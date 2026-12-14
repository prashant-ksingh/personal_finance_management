//! Day 1 behaviour of the PRFC encryption core. Written before the code (TDD).

use prfc_crypto::*;

fn key(b: u8) -> Key {
    Key::from_bytes([b; 32])
}

/// Fast parameters for tests only; production uses `KdfParams::default()`.
fn fast() -> KdfParams {
    KdfParams {
        m_kib: MIN_M_KIB,
        t: 1,
        p: 1,
    }
}

// ---------- records: seal / open ----------

#[test]
fn seal_then_open_returns_the_plaintext() {
    let k = key(7);
    let aad = record_aad("rec-1", 1);
    let env = seal(&k, &aad, b"spent 450 on lunch").unwrap();
    assert_eq!(open(&k, &aad, &env).unwrap(), b"spent 450 on lunch");
}

#[test]
fn envelope_layout_is_version_nonce_ciphertext_tag() {
    let env = seal(&key(1), b"a", b"hello").unwrap();
    assert_eq!(env[0], FORMAT_VERSION);
    assert_eq!(env.len(), 1 + NONCE_LEN + 5 + TAG_LEN);
}

#[test]
fn the_same_plaintext_never_gives_the_same_envelope() {
    let k = key(2);
    let a = seal(&k, b"x", b"same").unwrap();
    let b = seal(&k, b"x", b"same").unwrap();
    assert_ne!(a, b, "nonces must be random per record");
}

#[test]
fn wrong_key_is_refused() {
    let env = seal(&key(3), b"x", b"secret").unwrap();
    assert!(matches!(
        open(&key(4), b"x", &env),
        Err(CryptoError::Decrypt)
    ));
}

#[test]
fn a_record_moved_to_another_id_or_version_is_refused() {
    let k = key(5);
    let env = seal(&k, &record_aad("rec-1", 1), b"bylaw 3").unwrap();
    assert!(
        open(&k, &record_aad("rec-2", 1), &env).is_err(),
        "swapped id"
    );
    assert!(
        open(&k, &record_aad("rec-1", 2), &env).is_err(),
        "replayed version"
    );
}

#[test]
fn any_changed_byte_is_refused() {
    let k = key(6);
    let env = seal(&k, b"x", b"do not help him").unwrap();
    for i in 0..env.len() {
        let mut bad = env.clone();
        bad[i] ^= 0x01;
        assert!(
            open(&k, b"x", &bad).is_err(),
            "byte {i} changed but accepted"
        );
    }
}

#[test]
fn unknown_format_version_and_short_input_are_refused() {
    let k = key(8);
    let mut env = seal(&k, b"x", b"y").unwrap();
    env[0] = 99;
    assert!(matches!(
        open(&k, b"x", &env),
        Err(CryptoError::UnsupportedVersion(99))
    ));
    assert!(matches!(
        open(&k, b"x", &[FORMAT_VERSION, 1, 2]),
        Err(CryptoError::Malformed)
    ));
}

#[test]
fn record_aad_binds_id_and_version() {
    assert_ne!(record_aad("a", 1), record_aad("a", 2));
    assert_ne!(record_aad("a", 1), record_aad("b", 1));
    // No ambiguity between "a1"+"0" and "a"+"10".
    assert_ne!(record_aad("a1", 0), record_aad("a", 10));
}

// ---------- password key (Argon2id) ----------

#[test]
fn default_kdf_params_are_strong() {
    let p = KdfParams::default();
    assert_eq!((p.m_kib, p.t, p.p), (65_536, 3, 1));
}

#[test]
fn weak_kdf_params_are_refused() {
    let weak = KdfParams {
        m_kib: MIN_M_KIB - 1,
        t: 1,
        p: 1,
    };
    assert!(matches!(
        derive_password_key(b"pw", &[0; SALT_LEN], &weak),
        Err(CryptoError::WeakParams)
    ));
    let zero_t = KdfParams {
        m_kib: MIN_M_KIB,
        t: 0,
        p: 1,
    };
    assert!(derive_password_key(b"pw", &[0; SALT_LEN], &zero_t).is_err());
}

#[test]
fn password_key_depends_on_password_and_salt_only() {
    let s1 = [1u8; SALT_LEN];
    let s2 = [2u8; SALT_LEN];
    let a = derive_password_key(b"correct horse", &s1, &fast()).unwrap();
    let b = derive_password_key(b"correct horse", &s1, &fast()).unwrap();
    let c = derive_password_key(b"correct horse", &s2, &fast()).unwrap();
    let d = derive_password_key(b"wrong horse", &s1, &fast()).unwrap();
    assert_eq!(a.as_bytes(), b.as_bytes());
    assert_ne!(a.as_bytes(), c.as_bytes());
    assert_ne!(a.as_bytes(), d.as_bytes());
}

// ---------- key slots: the master key wrapped by password or recovery key ----------

#[test]
fn password_slot_unlocks_the_master_key_and_wrong_password_does_not() {
    let master = Key::generate();
    let slot = KeySlot::for_password(b"my board", &master, &fast()).unwrap();
    assert_eq!(
        slot.unlock_with_password(b"my board").unwrap().as_bytes(),
        master.as_bytes()
    );
    assert!(matches!(
        slot.unlock_with_password(b"my bored"),
        Err(CryptoError::Decrypt)
    ));
}

#[test]
fn recovery_slot_unlocks_the_master_key() {
    let master = Key::generate();
    let (slot, code) = KeySlot::for_new_recovery_key(&master).unwrap();
    let rk = RecoveryKey::parse(&code).unwrap();
    assert_eq!(
        slot.unlock_with_recovery(&rk).unwrap().as_bytes(),
        master.as_bytes()
    );
}

#[test]
fn a_password_slot_cannot_be_opened_as_a_recovery_slot_or_the_reverse() {
    let master = Key::generate();
    let pw_slot = KeySlot::for_password(b"pw", &master, &fast()).unwrap();
    let (rec_slot, code) = KeySlot::for_new_recovery_key(&master).unwrap();
    let rk = RecoveryKey::parse(&code).unwrap();
    assert!(pw_slot.unlock_with_recovery(&rk).is_err());
    assert!(rec_slot.unlock_with_password(b"pw").is_err());
}

// ---------- recovery key text ----------

#[test]
fn recovery_code_round_trips_and_is_grouped_for_writing_down() {
    let rk = RecoveryKey::generate();
    let code = rk.to_code();
    assert!(code.split('-').all(|g| g.len() <= 4), "groups of 4: {code}");
    assert_eq!(RecoveryKey::parse(&code).unwrap().as_bytes(), rk.as_bytes());
}

#[test]
fn recovery_code_forgives_case_spaces_and_look_alike_letters() {
    let rk = RecoveryKey::generate();
    let code = rk.to_code();
    let messy = code
        .to_lowercase()
        .replace('-', " ")
        .replace('0', "o")
        .replace('1', "l");
    assert_eq!(
        RecoveryKey::parse(&messy).unwrap().as_bytes(),
        rk.as_bytes()
    );
}

#[test]
fn recovery_code_with_a_typo_is_refused() {
    let code = RecoveryKey::generate().to_code();
    let mut chars: Vec<char> = code.chars().collect();
    let i = chars.iter().position(|c| *c != '-').unwrap();
    chars[i] = if chars[i] == 'A' { 'B' } else { 'A' };
    let typo: String = chars.into_iter().collect();
    assert!(matches!(
        RecoveryKey::parse(&typo),
        Err(CryptoError::BadRecoveryCode)
    ));
    assert!(RecoveryKey::parse("ABCD-EFGH").is_err(), "too short");
}

// ---------- cross-platform test vectors ----------

/// The same vectors are checked by the WebAssembly build (React) and the
/// Flutter bridge on Day 2, so all three sides encrypt identically.
#[test]
fn fixed_inputs_match_the_pinned_vectors() {
    let raw = std::fs::read_to_string(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/tests/vectors/v1.json"
    ))
    .expect("tests/vectors/v1.json");
    let v: serde_json::Value = serde_json::from_str(&raw).unwrap();
    for case in v["seal"].as_array().unwrap() {
        let k = Key::from_bytes(
            hex::decode(case["key"].as_str().unwrap())
                .unwrap()
                .try_into()
                .unwrap(),
        );
        let nonce: [u8; NONCE_LEN] = hex::decode(case["nonce"].as_str().unwrap())
            .unwrap()
            .try_into()
            .unwrap();
        let aad = hex::decode(case["aad"].as_str().unwrap()).unwrap();
        let pt = hex::decode(case["plaintext"].as_str().unwrap()).unwrap();
        let env = seal_with_nonce(&k, &nonce, &aad, &pt).unwrap();
        assert_eq!(hex::encode(&env), case["envelope"].as_str().unwrap());
        assert_eq!(open(&k, &aad, &env).unwrap(), pt);
    }
    for case in v["kdf"].as_array().unwrap() {
        let p = KdfParams {
            m_kib: case["m_kib"].as_u64().unwrap() as u32,
            t: case["t"].as_u64().unwrap() as u32,
            p: case["p"].as_u64().unwrap() as u32,
        };
        let salt: [u8; SALT_LEN] = hex::decode(case["salt"].as_str().unwrap())
            .unwrap()
            .try_into()
            .unwrap();
        let k =
            derive_password_key(case["password"].as_str().unwrap().as_bytes(), &salt, &p).unwrap();
        assert_eq!(hex::encode(k.as_bytes()), case["key"].as_str().unwrap());
    }
    let aad = &v["record_aad"];
    assert_eq!(
        hex::encode(record_aad(
            aad["id"].as_str().unwrap(),
            aad["version"].as_u64().unwrap()
        )),
        aad["aad"].as_str().unwrap()
    );
}
