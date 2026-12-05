# PC and Android device testing

Use the same commit for all components. The PC and Android test builds workflow can be run manually against main-v2 after it is merged, and uploads Windows x64 V2 installers, an experimental V3 Electron ZIP, V3 static web assets and debug APKs for the standalone and companion Android apps. No releases are published. PR artifacts are built from the PR merge revision. Download only artifacts from a trusted successful run and note the commit SHA in bug reports.

## Download and verify matching CI builds

Open [PC and Android test builds](https://github.com/RepGraphics/streamcloud/actions/workflows/device-test-builds.yml), select Run workflow on main-v2, and use a successful run. The verification job checks that all five component artifacts are present, starts the same-revision local backend using the downloaded web assets, and checks the local home route, POST-only RPC boundary and no-store headers without signing in or contacting Xbox.

Download the five component artifacts and the verification artifact. Extract each component ZIP into a directory named exactly as its artifact (including the commit suffix), alongside SHA256SUMS.txt and BUILD-COMMIT.txt from the verification artifact. On a POSIX shell, run `sha256sum -c SHA256SUMS.txt` from that directory. On Windows, use `Get-FileHash -Algorithm SHA256` on individual extracted files and compare with the corresponding checksum entry. Checksums verify matching bytes, not publisher identity or code signing. The APK and development installers may be unsigned or debug-signed; the local smoke test is not a real Xbox or Android device test.

## Fast V3 syntax check

Run `node packages/desktop-v3/scripts/check-syntax.cjs` after installing dependencies to check renderer, main, shared, player, platform and Pages TypeScript syntax before packaging. This does not replace the full Next.js type check or build. The client regression workflow runs it automatically. The combined device-build workflow now also triggers for V3 renderer/main/shared and shared player/platform source changes; a superseded run on the same ref is cancelled.

## Electron boot smoke checks

The matching Windows build workflow now runs the isolated-profile V2 and V3 Electron boot checks after compilation and before packaging. These verify the signed-out screen and local Electron IPC without requiring Xbox sign-in. They do not prove real streaming or validate the packaged installer on physical hardware. To reproduce against already-built local apps, run:

```powershell
node packages/desktop/tests/smoke.cjs v2
node packages/desktop/tests/smoke.cjs v3
```

The runner creates and removes a temporary local profile. Never run the smoke script against an existing user profile.

## Windows (PowerShell)

Install Git, Node.js 24 and Yarn Classic 1.22.22. From the repository root:

```powershell
git submodule update --init --recursive
npm install -g yarn@1.22.22
yarn install --frozen-lockfile
yarn desktop test
yarn desktop build --no-pack
yarn desktop package:local --win --x64
```

The V2 installer and ZIP are in packages/desktop/dist. Classic and the experimental V3 engine in the V2 desktop app can be tested here.

```powershell
yarn build:depsv3
yarn desktopv3 test:smoke
yarn desktopv3 package:local --win zip --x64
```

The separate V3 Electron alpha ZIP is in packages/desktop-v3/dist. Extract it into its own directory rather than installing over V2. It retains experimental package identity. Use yarn desktop dev or yarn desktopv3 dev to run the respective development app, after building V3 dependencies for the latter.

## Web and local RPC backend

```powershell
yarn build:pages
yarn pages dev --local --ip 127.0.0.1 --port 8787
```

Visit http://127.0.0.1:8787/home/ on the PC. The static export is packages/desktop-v3/web-out; the generated packages/pages/public directory is replaced by the build. Do not store personal files there. The static export alone is not a working Xbox backend. The Pages workspace serves same-origin RPC locally. Do not use yarn deploy:pages for public testing.

## Android

Install the artifact named `streamcloud-android-standalone-debug-<commit>`. It opens directly to Microsoft sign-in and needs only the Xbox and Microsoft services. It can be installed alongside the companion APK.

To build it locally, install JDK 17, Gradle 8.11.1, Android SDK platform 35 and Build Tools 35.0.0, and run from the repository root:

```sh
yarn build:depsv3
yarn desktopv3 build:android
cd packages/android
gradle --no-daemon :app:assembleStandaloneDebug :app:lintStandaloneDebug
adb install -r app/build/outputs/apk/standalone/debug/app-standalone-debug.apk
```

Use an up-to-date Android System WebView. For a clean backend-independence check, leave Electron and the V3 backend stopped. Open the app, authorize the Microsoft device code, stream a cloud game and use Remote Play with a configured console. Try Remote Play once from standby and again with the console already on. End both streaming modes from the player and verify a second session can start. If a connection fails, open **Connection history and diagnostics** and export the JSON. The Android request history identifies which connection step failed.

The Android CI emulator runs the packaged Remote Play UI against test Xbox responses. It verifies standby wake, signaling failure and diagnostic export, playback from a local WebRTC peer, and session cleanup. Use the device checklist below to verify Xbox service responses and playback on physical hardware.

The optional companion APK uses the original desktop and private backend modes. See the [Android guide](packages/android/README.md) for deployment requirements.

## Device checklist

- V2: sign in, discover Xbox, test Classic and experimental V3 Remote Play, controller input, audio, captures, end and reconnect.
- Separate V3 Electron and web: sign in, Remote Play and Cloud Gaming, controller presets, touch, voice chat (compatible browser), captures/replay, and session termination.
- Android: standalone Microsoft sign-in and both streaming modes, rotation, fullscreen and Back, physical controller and touch input, audio, background and resume, and acknowledged stream termination. Test the companion modes separately when targeting their APK.
- Record build SHA, OS/device, player engine and failure stage. Export sanitized diagnostics where available; never attach tokens or authentication screenshots. Compilation and automated checks do not establish real Xbox interoperability.
