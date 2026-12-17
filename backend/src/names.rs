//! Board names: the first label of a board's address (`<name>.<root>`).
//!
//! 3 to 30 characters, a-z, 0-9 and single hyphens, starting with a letter. ASCII only, so no
//! name can look like another one through a foreign letter. Stored in lower case. Whether a name
//! is free is decided by the unique column in the control database, not here.

use rand_core::{OsRng, RngCore};

pub const MIN: usize = 3;
pub const MAX: usize = 30;

/// Never given to a board: addresses PRFC may need itself, or that could mislead people.
const RESERVED: &[&str] = &[
    "about",
    "abuse",
    "account",
    "accounts",
    "admin",
    "administrator",
    "api",
    "app",
    "apps",
    "assets",
    "auth",
    "autoconfig",
    "autodiscover",
    "backup",
    "beta",
    "billing",
    "blog",
    "board",
    "boards",
    "bot",
    "cdn",
    "contact",
    "control",
    "dashboard",
    "demo",
    "dev",
    "dns",
    "docs",
    "download",
    "downloads",
    "email",
    "files",
    "ftp",
    "health",
    "healthcheck",
    "help",
    "home",
    "hostmaster",
    "imap",
    "info",
    "internal",
    "invite",
    "invites",
    "join",
    "legal",
    "live",
    "localhost",
    "login",
    "logout",
    "mail",
    "media",
    "mobile",
    "names",
    "news",
    "noreply",
    "official",
    "owner",
    "pay",
    "payment",
    "payments",
    "pop",
    "postmaster",
    "prfc",
    "privacy",
    "prod",
    "production",
    "register",
    "root",
    "sales",
    "secure",
    "security",
    "server",
    "setup",
    "signin",
    "signup",
    "smtp",
    "ssl",
    "staff",
    "staging",
    "static",
    "status",
    "support",
    "system",
    "team",
    "terms",
    "test",
    "testing",
    "verify",
    "voice",
    "web",
    "webmail",
    "webmaster",
    "www",
];

/// The name as it is stored, or what is wrong with it in plain words.
pub fn parse(raw: &str) -> Result<String, &'static str> {
    // ASCII lower-casing only: full Unicode folding turns some foreign letters into plain ones.
    let name = raw.trim_matches(' ').to_ascii_lowercase();
    if !name
        .bytes()
        .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
    {
        return Err("Use only the letters a to z, numbers and hyphens.");
    }
    if name.len() < MIN || name.len() > MAX {
        return Err("Use 3 to 30 characters.");
    }
    if !name.as_bytes()[0].is_ascii_lowercase() {
        return Err("Start with a letter.");
    }
    if name.ends_with('-') || name.contains("--") {
        return Err("Use single hyphens, and not at the end.");
    }
    Ok(name)
}

pub fn is_reserved(name: &str) -> bool {
    RESERVED.contains(&name)
}

/// What was typed, brought as close to the rules as possible ("Prashant Kumar" → "prashant-kumar").
fn tidy(raw: &str) -> String {
    let mut out = String::new();
    for c in raw.chars().take(100) {
        let c = c.to_ascii_lowercase();
        if c.is_ascii_lowercase() || (c.is_ascii_digit() && !out.is_empty()) {
            out.push(c);
        } else if matches!(c, ' ' | '-' | '_' | '.') && !out.is_empty() && !out.ends_with('-') {
            out.push('-');
        }
    }
    out.truncate(MAX);
    out.trim_end_matches('-').to_string()
}

/// Ideas close to the wanted name, best first. All follow the rules and none is reserved; the
/// caller still has to check which are free.
pub fn candidates(wanted: &str) -> Vec<String> {
    let base = tidy(wanted);
    if base.is_empty() {
        return Vec::new();
    }
    let typed = wanted.trim_matches(' ').to_ascii_lowercase();
    let mut out: Vec<String> = Vec::new();
    let mut offer = |c: String| {
        if c != typed
            && parse(&c).as_deref() == Ok(c.as_str())
            && !is_reserved(&c)
            && !out.contains(&c)
        {
            out.push(c);
        }
    };
    // Room for an ending: a long name is cut, never the ending.
    let with = |end: &str| {
        let keep = base.len().min(MAX - end.len());
        format!("{}{end}", base[..keep].trim_end_matches('-'))
    };
    let random = |below: u32| OsRng.next_u32() % below;
    let letter = || char::from(b'a' + random(26) as u8);

    offer(base.clone());
    offer(with(&format!("-{}", letter())));
    offer(with(&format!("{}{}", letter(), letter())));
    offer(with(&format!("{}", 10 + random(90))));
    offer(with("-board"));
    offer(with(&format!("-{}", 10 + random(90))));
    offer(with("-home"));
    // Plenty of spares, for popular names whose first ideas are gone too.
    for _ in 0..12 {
        offer(with(&format!("{}", 100 + random(900))));
        offer(with(&format!("-{}{}", letter(), letter())));
        offer(with(&format!("-{}", 1000 + random(9000))));
    }
    out
}
