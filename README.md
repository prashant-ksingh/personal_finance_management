# PRFC – Personal Finance Management

A private, end-to-end encrypted board for money and daily life. It runs as a website and as an
Android app, and both stay in step through a small sync server that **cannot read your data**.

**New laptop? Go straight to [SETUP.md](SETUP.md).**

## What it does

| Area | What is in it |
| :--- | :--- |
| Money | Finance records, instalments, money owed both ways, bills and papers |
| Work and tasks | Tasks, labels, views, projects, focus sessions, promises |
| Life | Health, habits, people, weekly sit-down, decisions, reviews |
| Reports | Charts, numbers, reports and export |
| Everyday use | Inbox, search, notifications, widgets, looks (themes), private items |

Some areas are on the website only, or look different on the phone.

## How it works

```
 Website (React)                  Android app (Flutter)
 crypto core as WebAssembly       crypto core as a native library
        |                                 |
        |      encrypted records only     |
        +---------------+-----------------+
                        |
               Sync server (Rust, Axum)
                        |
                    PostgreSQL
```

- Data is encrypted on your device, before it is stored or sent.
- All sides use the same Rust encryption code, in `crates/prfc-crypto`.
- The server never receives your password, your keys or readable data.
- Records are append-only: a change is saved as a new version, and the database refuses updates and deletes.

### Encryption

| Part | Method |
| :--- | :--- |
| Records | XChaCha20-Poly1305, 256-bit key, random nonce |
| Password | Argon2id |
| Recovery code | HKDF-SHA256 |
| Device login | Bearer token for each device; a device can be revoked |

> **Keep your password and your recovery code safe.** The server has no copy of either. If you lose
> both, nobody can open the data.

## Project layout

| Path | What it is |
| :--- | :--- |
| `web/` | Website: React 19, TypeScript, Vite |
| `app/` | Android app: Flutter |
| `app/rust/`, `app/rust_builder/` | Bridge from Flutter to the Rust encryption core |
| `backend/` | Sync server: Rust, Axum, SQLx |
| `backend/migrations/` | Database tables, applied when the server starts |
| `backend/control_migrations/` | Tables for running many boards on one server |
| `crates/prfc-crypto/` | Shared encryption core |
| `crates/prfc-crypto-wasm/` | The same core for the browser |
| `Dockerfile`, `railway.json` | Server and website in one image, for Railway |

## Quick start

With the tools from [SETUP.md](SETUP.md) installed, this runs the website alone. Data stays in that browser.

```bash
git clone https://github.com/prashant-ksingh/personal_finance_management.git
cd personal_finance_management/web
npm ci
npm run dev
```

Open <http://localhost:4317>. To sync between devices, also start the database and the server:
[SETUP.md, step 3](SETUP.md#3-run-everything-with-sync).

## Commands

| Where | Command | What it does |
| :--- | :--- | :--- |
| `web/` | `npm run dev` | Development website on port 4317 |
| `web/` | `npm run build` | Production build into `web/dist` |
| `web/` | `npm test` | Unit tests |
| `web/` | `npm run lint` | Code checks |
| `web/` | `npm run e2e` | Browser tests |
| root | `cargo run -p prfc-server` | Sync server |
| root | `cargo test --workspace` | Rust tests |
| `app/` | `flutter run` | App on a connected phone |
| `app/` | `flutter test` | App tests |
| `app/` | `flutter build apk --debug` | Debug APK |

## Server settings

| Variable | Needed | Meaning |
| :--- | :--- | :--- |
| `DATABASE_URL` | For sync | PostgreSQL address |
| `PRFC_SETUP_TOKEN` | For the first device | One-time token, at least 24 characters |
| `PRFC_WEB_ORIGIN` | If the website has another address | Website allowed to call the server |
| `PORT` | No | Default 8080 |
| `PRFC_WEB_DIR` | No | Built website to serve, for example `web/dist` |
| `PRFC_TRUST_PROXY` | Behind a proxy | `1` reads the caller's address from `X-Real-IP` |
| `RUST_LOG` | No | Log level, default `info` |

Many boards on one server, used instead of `DATABASE_URL` and `PRFC_WEB_ORIGIN`:

| Variable | Meaning |
| :--- | :--- |
| `PRFC_ROOT_DOMAIN` | Turns it on; boards live at `<name>.<domain>` |
| `PRFC_CONTROL_DATABASE_URL` | Database with the list of boards; its login must be able to create databases |
| `PRFC_MAX_OPEN_BOARDS` | Default 30 |

Website build settings: `VITE_PRFC_API` is the server address, or `self` when the server also serves
the website. `VITE_PRFC_ROOT` is the root domain for many boards.

## Before you put it online

- Use HTTPS, a new setup token and a strong database password.
- Never commit `.env` files, tokens, passwords, database dumps or APKs.
- The Android release build is still signed with the debug key. Add your own signing key before sharing it.

## Make your own

You are welcome to clone or fork this project and run your own PRFC. Follow [SETUP.md](SETUP.md) with
your own database, passwords and setup token. Your data stays on your devices and your own server.

## Licence

[MIT](LICENSE). You may use, change and share it, also commercially, if you keep the copyright notice.
It comes without any warranty. Code from other projects, such as `app/rust_builder/cargokit`, keeps its
own licence.
