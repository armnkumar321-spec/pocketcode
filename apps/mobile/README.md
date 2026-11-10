# PocketCode test APK (Android)

A **test-only** Android app for trying PocketCode on a real phone before anything is deployed.
It is a Capacitor WebView that opens a PocketCode server; the app inside is the same production
web build a browser gets. It is not the product: PocketCode ships as a PWA (Blueprint), and this
APK is debug-signed.

On first launch it asks for the server address (prefilled with this Mac's Wi-Fi address on port
4173), remembers it, and opens it on later launches. If the server cannot be reached it shows the
form again; while it says "Opening…", **Change server** lets you pick another.

## 1. Start the servers on the Mac

Docker Desktop running, compose Postgres/Redis up (see HANDOFF). Replace `<LAN-IP>` with the Mac's
Wi-Fi address (`ipconfig getifaddr en0`):

```bash
APP_ORIGINS=http://localhost:4173,http://<LAN-IP>:4173 PUBLIC_APP_URL=http://<LAN-IP>:4173 pnpm --filter @pocketcode/api start
```

```bash
pnpm --filter @pocketcode/exec-adapter start
```

```bash
pnpm --filter @pocketcode/web build && pnpm --filter @pocketcode/web exec vite preview --host --port 4173
```

The phone must be on the **same Wi-Fi**. Stop everything afterwards with Ctrl-C (or
`pkill -f "tsx/dist/cli.mjs src/main.ts"; pkill -f "pocket1/.*tsx.*src/main.ts"`).

## 2. Install on the phone

- Copy `PocketCode-test.apk` to the phone (USB, Drive, or chat) and open it; allow "Install
  unknown apps" for that source when Android asks.
- Or over USB with debugging on: `~/Library/Android/sdk/platform-tools/adb install -r PocketCode-test.apk`

## What works, and what differs from production

- Editor, projects, symbol toolbar, Run (through the Mac's sandbox), problems, sign-in, sync.
- The page is plain `http://` on the LAN, so it is **not a secure context**: no service worker
  (no offline shell), no clipboard API. Projects are still saved on the phone (IndexedDB) for that
  server address; a different address (new Wi-Fi IP) starts with an empty device store.
- Android Back goes back inside the app; it leaves only from the first screen.
- Debugging: `chrome://inspect` on the Mac shows the app's WebView when the phone is on USB.

For an https test (service worker, offline, works on mobile data), run
`cloudflared tunnel --url http://localhost:4173`, add the tunnel origin to `APP_ORIGINS`, and enter
the `https://….trycloudflare.com` address in the app.

## Build

```bash
pnpm --filter @pocketcode/mobile apk
```

Needs Android Studio's JDK and the Android SDK:
`JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"`, `ANDROID_HOME=~/Library/Android/sdk`.
On networks where Java's IPv6 times out, also set `JAVA_TOOL_OPTIONS=-Djava.net.preferIPv4Stack=true`
(`android/gradle.properties` already does this for Gradle itself). The default address comes from
`POCKETCODE_URL` or this Mac's Wi-Fi IP (`scripts-write-config.mjs`). Output:
`android/app/build/outputs/apk/debug/app-debug.apk`.

Verified 2026-11-10 on the Android 16 emulator (WebView 155): launcher → app, new C++ project,
Run with input `6 7` → `42` from the sandbox, problems list (37) from the API, Back inside the app,
and data kept across app restarts.
