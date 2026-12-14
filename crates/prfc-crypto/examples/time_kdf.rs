//! Times the default Argon2id unlock on this machine.
//! Run: cargo run --release -p prfc-crypto --example time_kdf
fn main() {
    let t = std::time::Instant::now();
    prfc_crypto::derive_password_key(b"timing", &[7; 16], &prfc_crypto::KdfParams::default())
        .unwrap();
    println!("default Argon2id (64 MiB, t=3, p=1): {:?}", t.elapsed());
}
