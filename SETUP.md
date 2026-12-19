# Set up PRFC on a laptop

Written for Windows 11 with PowerShell. Run each step from the project's main folder unless it says otherwise.

| You want | Do steps |
| :--- | :--- |
| The website only | 1, 2 |
| Website with sync | 1, 2, 3 |
| The phone app as well | 1, 2, 3, 4 |

## 1. Install the tools

| Tool | Version used | Needed for |
| :--- | :--- | :--- |
| [Git](https://git-scm.com/downloads) | any recent | everything |
| [Rust](https://rustup.rs) | 1.93 | everything |
| Visual Studio Build Tools, "Desktop development with C++" | 2022 | Rust on Windows |
| [Node.js](https://nodejs.org) | 22 or later | website |
| [Docker Desktop](https://www.docker.com/products/docker-desktop/) | any recent | database |
| [Flutter](https://docs.flutter.dev/get-started/install) | 3.50.1 (needs Dart 3.14 or later) | phone app |
| Android Studio with the Android SDK | platform 37, NDK | phone app |
| JDK | 17 | phone app |

Then add the two WebAssembly parts. The `wasm-bindgen` version must be exactly this one:

```powershell
rustup target add wasm32-unknown-unknown
cargo install wasm-bindgen-cli --version 0.2.130 --locked
```

Keep about 10 GB free for the website and server, and 20 GB or more with the phone app. Build files grow.

## 2. Get the code and run the website

```powershell
git clone https://github.com/prashant-ksingh/personal_finance_management.git
cd personal_finance_management\web
npm ci
npm run dev
```

Open <http://localhost:4317>, choose a password and **write down the recovery code**.
Without a server the data stays in this one browser.

## 3. Run everything with sync

### 3.1 Start a database

Replace `CHANGE_ME` with a password of your own (letters and digits, so it needs no escaping in the address).

```powershell
docker run -d --name prfc-pg -p 127.0.0.1:55433:5432 -e POSTGRES_PASSWORD=CHANGE_ME -e POSTGRES_DB=prfc -v prfc-pgdata:/var/lib/postgresql/data postgres:17
```

After a restart of the laptop: `docker start prfc-pg`.

### 3.2 Build the website for this server

```powershell
cd web
$env:VITE_PRFC_API = "self"
npm run build
cd ..
```

### 3.3 Start the server

Use your own setup token of at least 24 characters.

```powershell
$env:DATABASE_URL = "postgres://postgres:CHANGE_ME@127.0.0.1:55433/prfc"
$env:PRFC_SETUP_TOKEN = "PUT_A_LONG_RANDOM_TOKEN_HERE"
$env:PRFC_WEB_DIR = "web/dist"
$env:PORT = "8099"
cargo run -p prfc-server
```

The tables are created at the first start. Check <http://localhost:8099/health>, then open
<http://localhost:8099>.

### 3.4 Connect the first device

1. Create your board.
2. Press the sync button at the top.
3. Enter the setup token and a name for the device.

### Website with live reload and sync

Keep the server running with one more setting, `$env:PRFC_WEB_ORIGIN = "http://localhost:4317"`.
In a second window:

```powershell
cd web
$env:VITE_PRFC_API = "http://localhost:8099"
npm run dev
```

`localhost:4317` and `localhost:8099` keep separate browser data. Pick one for your real board.

## 4. Run the Android app

1. Turn on USB debugging on the phone, connect it, and check it with `adb devices`.
2. Let the phone reach the server on the laptop:

   ```powershell
   adb reverse tcp:8099 tcp:8099
   ```

3. Start the app:

   ```powershell
   cd app
   flutter pub get
   flutter run --dart-define=PRFC_API=http://127.0.0.1:8099
   ```

4. On the website open **Profile → Pair a new device**, and scan the code with the app.

The first build is slow, because it also compiles the Rust code for Android. To make an APK:

```powershell
flutter build apk --debug --dart-define=PRFC_API=http://127.0.0.1:8099
```

It is saved as `app\build\app\outputs\flutter-apk\app-debug.apk`.

## 5. Run the tests

```powershell
cd web; npm test; npm run lint; cd ..
cd app; flutter test; flutter analyze; cd ..
cargo test --workspace
```

The database tests print `SKIPPED` unless they get a **throwaway** database. Never use your real one:

```powershell
docker run -d --name prfc-test-pg -p 127.0.0.1:55432:5432 -e POSTGRES_PASSWORD=test postgres:17
$env:TEST_DATABASE_URL = "postgres://postgres:test@127.0.0.1:55432/postgres"
cargo test --workspace
```

Browser tests also need `npx playwright install chromium`, run once in `web`. Set `PRFC_SHOTS` to a
folder for the screenshots, because the default is a path on the original PC. The sync part needs
`PRFC_E2E_DATABASE_URL` with an empty throwaway database. Then run `npm run e2e`.

## 6. Bring your existing data

Git holds the code only. Your board, database, passwords and `local_only` folder are not in it.

- **Old device still works and syncs to a server the new laptop can reach:** open **Profile → Pair a new device** there.
- **Database on the old PC:** back it up, copy the file privately (not through GitHub), and restore it
  into an **empty** database before you start the server:

  ```powershell
  # old PC: use the container and database names from that PC
  docker exec prfc-pg pg_dump -U postgres -Fc -f /tmp/prfc.dump prfc
  docker cp prfc-pg:/tmp/prfc.dump .\prfc.dump

  # new laptop
  docker cp .\prfc.dump prfc-pg:/tmp/prfc.dump
  docker exec prfc-pg pg_restore -U postgres -d prfc /tmp/prfc.dump
  ```

You still need your password or recovery code. Test that the board opens on the new laptop before you
delete anything on the old PC.

## 7. Daily work with Git

```powershell
git pull
git switch -c feature/my-change
git add -p
git commit -m "What changed"
git push -u origin feature/my-change
```

## Problems

| What you see | What to do |
| :--- | :--- |
| `wasm-bindgen` not found, or a version mismatch | Install exactly 0.2.130 (step 1) |
| `link.exe` not found | Install the C++ Build Tools (step 1) |
| "No server set" on the website | Set `VITE_PRFC_API`, then build again |
| `PRFC_WEB_DIR has no index.html` | Build the website first (step 3.2) |
| `PRFC_SETUP_TOKEN must be at least 24 characters` | Use a longer token |
| The browser blocks calls to the server | `PRFC_WEB_ORIGIN` must match the website address exactly |
| Port 4317 is in use | Stop the other website; the port is fixed |
| The phone cannot reach the server | Run `adb reverse` again after reconnecting the cable |
| Flutter says the Dart SDK is too old | Run `flutter upgrade`; Dart 3.14 or later is needed |
| Android build runs out of memory | Lower `-Xmx8G` in `app/android/gradle.properties` |
| Disk is full | Run `cargo clean` in the main folder and `flutter clean` in `app` |
