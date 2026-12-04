# StreamCloud for Android

The standalone APK opens directly to Microsoft sign-in. It bundles the V3 interface and Xbox session logic. Android sends sign-in, catalog and signaling requests directly to Microsoft and Xbox over HTTPS. There is no server to deploy, endpoint to configure, or desktop app to run. Xbox Remote Play and Cloud Gaming still require internet access, a Microsoft account and the applicable console setup or Xbox entitlement.

## Install and use

Download the **StreamCloud Android** APK from the [V3 releases](https://github.com/RepGraphics/streamcloud/releases). Use Android 8.0 or later with an up-to-date Android System WebView. Open the APK and, if Android asks, allow your browser or file manager to install it. Preview APKs use debug signing. Android updates the existing installation in place when the signing certificate matches. Export a settings backup before removing an installation signed with a different key.

1. Open **StreamCloud Android** and select **Sign in with Microsoft**.
2. Copy the device code and open the Microsoft sign-in link. Enter the code in your browser and return to StreamCloud.
3. Choose a game under **Cloud Gaming** or a console under **My Consoles**. Choose your input and quality settings and start the stream.
4. Use the player’s End stream action before exiting. This lets the Xbox service acknowledge termination.

For Remote Play from standby, enable remote features and set the console to Sleep during its active hours. Starting Remote Play sends a wake request when Xbox reports the console is asleep and remote management is available. **Check Remote Play** also offers a manual **Wake Xbox** action. If a connection fails, use **Connection history and diagnostics** to export the attempt. Android reports include named connection steps, timing, HTTP statuses and connection failure categories. Open a saved report in **Profile → Activity** to review them. [Xbox power options and Remote Play](https://news.xbox.com/en-us/2023/04/12/xbox-april-2023-update-available-today/)

The bottom navigation switches between Cloud, Consoles, Friends, Profile and Settings. On wider landscape screens these tabs sit alongside the content. Use **Profile** to see your Gamertag and Gamerscore, open Xbox Achievements or sign out. Open **Settings → Compatibility → Share diagnostics** for the Android client report. Android Back dismisses dialogs and open stream controls, leaves fullscreen, and returns from detail screens to their parent. Use **End session** when you’re done playing.

In a connected stream, tap **Fullscreen** to give the game more room. The button at the bottom of the screen shows or hides the playback toolbar. Use Android **Back** or **Exit fullscreen** on the revealed toolbar to return to the normal player layout. Touch input and other playback settings are under **Stream controls**.

Choose **On-screen controller** under **Touch input** to use the Android screen as a gamepad. On taller portrait screens, the shoulder buttons sit above the video and the sticks and action buttons sit below it. In landscape, the controls scale to fit over the video.

Sign-in credentials stay in memory for the current app session, and streaming and controller preferences stay on this device. Capture downloads, diagnostics JSON, settings backups, and CSV session history open Android’s file picker. Use **Profile → Activity** to reopen saved diagnostics, compare attempts, or export session history. To restore preferences, use **Settings → Backup → Import settings**.

## Diagnose a connection that ends before video

1. In **Consoles**, select **Check Remote Play** for the affected Xbox. Confirm that remote features are enabled and the Xbox appears under the same Microsoft account.
2. Try once with the Xbox fully on. If that connects, try again from Sleep. This separates standby wake from the rest of the connection.
3. Keep StreamCloud in the foreground through device authorization and until the first video frame. Start with automatic bitrate and 1080p or 720p.
4. Open **Connection history and diagnostics** on the failed stream and export the JSON. Record the Android version, WebView version, console model, exact time and whether the Xbox was awake. Review the file before attaching it to an issue.

For the browser build on your own server, see [Self-host StreamCloud V3](../pages/SELF-HOSTING.md).

## Build

From the repository root with Node.js 24 and Yarn Classic 1.22.22:

```sh
yarn install --frozen-lockfile
yarn build:depsv3
yarn desktopv3 build:android
```

From `packages/android` with JDK 17, Gradle 8.11.1 and Android SDK 35:

```sh
gradle :app:assembleStandaloneDebug :app:lintStandaloneDebug
```

The APK is `app/build/outputs/apk/standalone/debug/app-standalone-debug.apk`. This is a debug-signed build. CI checks that the standalone app opens to sign-in in an Android emulator with Wi-Fi and mobile data disabled. Xbox sign-in, playback, and controller compatibility require live device testing.

## Companion APK

The separate companion APK keeps the original application ID and contains Desktop companion and Private V3 modes. Desktop companion loads a trusted desktop WebUI. Private V3 loads a matching access-controlled V3 web frontend and RPC backend. The companion builds with `gradle :app:assembleCompanionDebug :app:lintCompanionDebug`, with output in `app/build/outputs/apk/companion/debug/`.

## Private testing

Only use an HTTPS endpoint you administer, reachable through a private network/VPN with an authenticated reverse proxy preserving the desktop WebUI's Host/Origin, HTTP Basic authentication and WebSocket upgrade. The proxy must be configured by the operator, must not publicly expose the loopback WebUI, and must have a valid trusted certificate. No proxy is provisioned by this app. Never enter the WebUI token on an untrusted endpoint.

In the desktop, obtain the WebUI access token in settings. Enter the HTTPS origin (port 443, no path, query or embedded credentials) and token in the companion. The app responds only to the expected WebUI Basic challenge. The token is not intentionally persisted, but WebView's authentication session may cache credentials until disconnect. Site storage is cleared on disconnect. No JS-native bridge, arbitrary navigation, cleartext, certificate bypass or camera access is provided. Microphone access is denied in Desktop companion mode and requires explicit permission in Private V3 mode. External resources are blocked, so artwork or other cross-origin features may not work. The WebView is not a separate network sandbox; trust the endpoint's scripts and deployment. WebSocket Basic authentication, Xbox streaming, touch/gamepad input, backgrounding and device lifecycle still need testing on a real Android device.

End the Xbox stream using the WebUI before closing the companion. Closing the WebView does not acknowledge remote stop; desktop session cleanup remains the backend's responsibility. The companion is not a solution for exposing the desktop WebUI remotely.

## Private V3 backend (experimental)

Use an operator-managed, access-controlled HTTPS origin serving the experimental V3 static web export and same-origin /trpc RPC backend. Restrict access to a private network/VPN and enforce authorization at the gateway; this app does not provision or authenticate that gateway. Do not publicly deploy the experimental RPC backend. The web frontend must be updated to the memory-only device-code authentication implementation. Experimental Remote Play and Cloud Gaming integrations are now included in `main-v2`; use a matching frontend and backend build. See the [V3 web client guide](../desktop-v3/README.md).

Select Private V3 backend and enter its origin. No desktop access token is accepted or sent in this mode, and HTTP Basic challenges are rejected. Start Microsoft sign-in inside the web client, note its device code, then tap Open Microsoft device sign-in. The app opens the fixed official device-login URL in your system browser, without including any device code or credential in the URL. Complete authorization there, return to the app, and allow the web client to finish the exchange. No Microsoft password entry inside the WebView is needed. The backend is still trusted with tokens, which is why private deployment and gateway access control are mandatory.

Session credentials remain in the experimental web client's memory; disconnect or process death requires signing in again. Android WebRTC playback, backgrounding during sign-in, gamepad support, and remote session cleanup are unverified. End sessions explicitly before disconnecting.

## Remembering a connection

Optionally select **Remember endpoint and connection mode (not credentials)** before connecting. The app stores only the canonical HTTPS origin and the selected mode in private app preferences. Next launch pre-fills these fields but never automatically connects or signs in. Desktop tokens and Microsoft credentials are not saved by this feature. Uncheck the option or tap **Forget saved connection** on the connection screen to clear the saved preference; the latter also clears the current input fields. Android app backup remains disabled. Remembering an origin does not verify its trustworthiness or bypass TLS checks.

## Small-screen and keyboard testing

The connection form scrolls when space is limited, including landscape and when the keyboard is visible. The connected native toolbar scrolls horizontally, leaving more vertical space for playback. Endpoint and token inputs opt out of Android autofill and request no personalised keyboard learning; this is a platform hint, not a guarantee about third-party keyboards. The existing no-persistence and private-origin policies are unchanged.

Device verification checklist (not yet executed):

- Rotate the connection screen to landscape with the keyboard open; verify Connect, Remember and Forget remain reachable by scrolling.
- Submit an invalid endpoint/token and verify the validation message is brought into view and announced by accessibility services.
- Connect in both modes on a narrow display; scroll the native toolbar to reach Disconnect, Fullscreen and (V3 only) Microsoft device sign-in.
- Enter fullscreen, rotate, exit using Back and verify the same WebView remains active. Confirm that the keyboard and system bars do not cover required controls.

## Fullscreen playback

In either connected mode, tap **Fullscreen (Back to exit)** to hide the native controls and system bars without recreating the WebView. Swipe from the screen edge to temporarily reveal the system bars; use Android Back to restore the controls before disconnecting. The connected WebView requests that the screen stay awake while visible; this does not keep the device awake in the background. Disconnecting resets fullscreen. Real device, gesture navigation and rotation testing remain necessary.

## Connection troubleshooting and diagnostics

Main-frame failures show a local error category and private-network troubleshooting guidance. A failed page load does not become successful just because WebView calls its page-finished callback. A renderer crash destroys the unusable WebView and returns to setup; this does not confirm Xbox stream termination. The app never retries or creates a new session automatically.

Use Share connection diagnostics from the connection screen or connected toolbar to preview and explicitly share a plain-text report containing Android API level, application and WebView versions, connection mode, native page state and fullscreen state. It excludes the endpoint, credentials, account/game identifiers and raw WebView error descriptions. Do not interpret PAGE_LOADED as successful Xbox playback. On launch and disconnect, the app clears site storage and waits for the asynchronous cookie removal callback before allowing a new connection. Real-device cleanup and authentication behavior remain to be tested.

## Experimental microphone support

Private V3 mode supports explicit audio-only permission requests from the selected trusted HTTPS origin while the activity is foregrounded. Enable microphone in the web streaming controls, approve the app confirmation, then allow Android microphone access if requested. If the Android permission dialog interrupts the WebView request, enable the microphone again after returning. Every new web request requires explicit app consent; Android's runtime permission may remain granted between sessions. Requests from other origins, desktop companion mode, camera or mixed/unknown resources are denied. Pending requests are cancelled when leaving the activity or disconnecting. Disable the microphone in the web client or disconnect to stop capture; a granted stream's actual background behavior depends on Android and WebView and is not verified. No microphone permission is requested at launch. Only connect to a backend you trust.
