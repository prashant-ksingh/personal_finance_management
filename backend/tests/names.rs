//! Board name rules and suggestions (W1). Pure rules, no database.

use prfc_server::names::{candidates, is_reserved, parse};

#[test]
fn good_names_are_accepted_and_stored_in_lower_case() {
    for (given, stored) in [
        ("prashant", "prashant"),
        ("Prashant", "prashant"),
        ("  prashant-k ", "prashant-k"),
        ("p92", "p92"),
        (&"a".repeat(30), &"a".repeat(30)),
    ] {
        assert_eq!(parse(given).as_deref(), Ok(stored), "{given:?}");
    }
}

#[test]
fn names_that_break_the_rules_are_refused() {
    for bad in [
        "",
        "ab",
        &"a".repeat(31),
        "9lives",
        "-abc",
        "abc-",
        "ab--cd",
        "xn--abc",
        "a b c",
        "a.b.c",
        "a_b_c",
        "abc/def",
        "abc'; DROP DATABASE x",
        "abc\0",
        "abc\n def",
    ] {
        assert!(parse(bad).is_err(), "{bad:?} must be refused");
    }
}

#[test]
fn look_alike_letters_are_refused() {
    // Cyrillic a, Greek omicron, full-width p, accented e, and the Kelvin sign (which
    // full Unicode lower-casing would quietly turn into a plain k).
    for bad in [
        "pr\u{430}shant",
        "j\u{3bf}hn",
        "\u{ff50}rashant",
        "ren\u{e9}",
        "\u{212a}umar",
    ] {
        assert!(parse(bad).is_err(), "{bad:?} must be refused");
    }
}

#[test]
fn reserved_names_are_refused_in_any_case() {
    for r in [
        "www", "api", "app", "admin", "mail", "support", "help", "billing", "status", "docs",
        "blog", "static", "assets", "cdn", "login", "signup", "join", "prfc", "root", "test",
        "dev", "staging",
    ] {
        assert!(is_reserved(r), "{r}");
    }
    assert!(is_reserved(&parse("Admin").unwrap()));
    assert!(!is_reserved("prashant"));
}

#[test]
fn suggestions_follow_the_rules_and_never_offer_the_taken_or_a_reserved_name() {
    for wanted in [
        "prashant",
        "admin",
        "abc",
        &"a".repeat(30),
        "Prashant Kumar",
        "a-b",
    ] {
        let all = candidates(wanted);
        assert!(all.len() >= 20, "{wanted}: only {} ideas", all.len());
        let mut seen = std::collections::HashSet::new();
        for c in &all {
            assert_eq!(parse(c).as_deref(), Ok(c.as_str()), "{c} breaks the rules");
            assert!(!is_reserved(c), "{c} is reserved");
            assert_ne!(c, wanted);
            assert!(seen.insert(c), "{c} offered twice");
        }
    }
}

#[test]
fn suggestions_stay_close_to_the_wanted_name() {
    assert!(candidates("prashant")
        .iter()
        .all(|c| c.contains("prashant")));
    assert!(candidates("Prashant Kumar").contains(&"prashant-kumar".to_string()));
}

#[test]
fn nothing_usable_typed_gives_no_suggestions() {
    for s in ["", "--", "\u{430}\u{431}", "42"] {
        assert!(candidates(s).is_empty(), "{s:?}");
    }
}
