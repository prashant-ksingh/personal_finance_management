//! Prints the cross-platform test vectors (tests/vectors/v1.json).
//! Run: cargo run -p prfc-crypto --example gen_vectors
use prfc_crypto::*;

fn hex(b: &[u8]) -> String {
    b.iter().map(|x| format!("{x:02x}")).collect()
}

fn main() {
    let mut seal_cases = Vec::new();
    let cases: [(u8, u8, &[u8], &[u8]); 3] = [
        (0x01, 0x10, b"", b""),
        (0x02, 0x20, b"prfc:test", b"spent 450 on lunch"),
        (0x03, 0x30, b"", "मैंने तय किया: मदद नहीं। decided".as_bytes()),
    ];
    for (k, n, aad, pt) in cases {
        let key = Key::from_bytes([k; KEY_LEN]);
        let nonce = [n; NONCE_LEN];
        let env = seal_with_nonce(&key, &nonce, aad, pt).unwrap();
        seal_cases.push(format!(
            "    {{\"key\": \"{}\", \"nonce\": \"{}\", \"aad\": \"{}\", \"plaintext\": \"{}\", \"envelope\": \"{}\"}}",
            hex(key.as_bytes()), hex(&nonce), hex(aad), hex(pt), hex(&env)
        ));
    }
    let salt = [0x5a; SALT_LEN];
    let p = KdfParams {
        m_kib: MIN_M_KIB,
        t: 2,
        p: 1,
    };
    let k = derive_password_key(b"my board 2026", &salt, &p).unwrap();
    let rid = "0193c0de-0000-7000-8000-000000000001";
    println!("{{");
    println!("  \"format_version\": {FORMAT_VERSION},");
    println!("  \"seal\": [\n{}\n  ],", seal_cases.join(",\n"));
    println!(
        "  \"kdf\": [\n    {{\"password\": \"my board 2026\", \"salt\": \"{}\", \"m_kib\": {}, \"t\": {}, \"p\": {}, \"key\": \"{}\"}}\n  ],",
        hex(&salt), p.m_kib, p.t, p.p, hex(k.as_bytes())
    );
    println!(
        "  \"record_aad\": {{\"id\": \"{rid}\", \"version\": 7, \"aad\": \"{}\"}}",
        hex(&record_aad(rid, 7))
    );
    println!("}}");
}
