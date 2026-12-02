# StreamCloud V3 preview

This separate V3 frontend supports Xbox Remote Play and Cloud Gaming through the shared player and an experimental RPC backend. It is not the default desktop installer or a production-ready public service.

## Features

- Microsoft device-code sign-in. The Windows Electron preview can save and switch between Xbox accounts.
- Console discovery, local console names and images, cloud game artwork, and library filters.
- Xbox profile, Gamerscore, paginated achievement history, friends and presence. Open the profile using the sidebar account tile.
- Controller dashboard navigation, local streaming defaults, application themes and accent colours.
- 720p/1080p resolution preferences and requested bitrate caps.
- Save a stream setup for a specific Xbox or cloud game. It applies before the sign-in preset and device defaults and is stored on this device. Review and clear these overrides under **Settings → Saved setups** or from that game's or console's stream setup. Device-default settings backups omit saved console and game setups.
- Physical and on-screen controllers, remappable keyboard and mouse controller inputs, experimental direct touch and multiple-controller support, and Remote Play console-paired mode.
- Physical controller presets, stick deadzone, Y-axis inversion, stick swapping and optional vibration.
- Audio mute and volume, Xbox guide in the playback bar, toggleable streaming statistics, video refresh requests and acknowledged session termination.
- Experimental local PNG screenshots, bounded WebM clips and non-destructive clip trimming in compatible browsers.
- Local video appearance controls and optional GPU upscaling to 1440p or 4K.
- Experimental opt-in microphone voice chat in secure, compatible browsers.
- Browser-native picture-in-picture playback where supported.

In **Settings ? Controller**, enable keyboard and mouse controller emulation. Choose the WASD + mouse preset for movement, right-stick aim and mouse-button triggers, or bind individual actions to keys, mouse buttons and wheel directions. Click the stream to give it input focus. Press Escape to release mouse capture. You can save bindings in a per-console or per-game setup. Console-paired mode routes input through the controller connected to your Xbox.

Open **Test keyboard & mouse bindings** in **Settings → Controller** to check the current mappings locally. The test shows both sticks, held buttons and the last button press so you can verify short taps and wheel bindings. Click the test area to capture the mouse, and press Escape to release it.

Local captures contain decoded game video, not the desktop or web UI. WebM clips use available remote audio and are limited to the selected 1, 3 or 5 minute duration or the shared 128 MiB recorder size limit. Choose 1.5, 3 or 6 Mbps recording video bitrate; higher quality may hit the size limit earlier. Preview screenshots and clips locally before saving, or discard the current capture. Preview media URLs are released when hidden or removed. Save the capture explicitly before leaving, reconnecting or starting another capture. Nothing is uploaded. Android WebView does not currently support saving these downloads.

Before starting a session, expand Advanced physical controller options to select Standard, Southpaw, Inverted or Alternate face buttons and adjust the deadzone and axes. Changes in stream setup apply to the selected session; use Settings to save reusable defaults. Console-paired mode bypasses local controller input. During playback, adjust volume independently of mute or toggle streaming statistics. Browser and hardware support determine vibration availability. Expand Custom button mappings to assign any supported Xbox button to a physical button index (0–63), or listen for a press on a selected connected controller. Listening requires focus and ends after ten seconds; held or simultaneous presses require release before capture. Confirm with Apply mapping. Mappings apply to all local physical controllers for the session; defaults saved in Settings can be reused.

During playback, use **Video appearance** to adjust SDR brightness, contrast, saturation and sharpening. Choose Neutral to reset the filters. **GPU upscaling** renders the decoded picture at up to 1440p or 4K on a supported GPU. The incoming Xbox stream keeps its negotiated resolution, and saved captures use the decoded source video.

During a connected stream, choose Enable microphone (experimental) to request browser permission and negotiate Xbox voice chat. The microphone starts disabled, is independent of playback mute, and is never enabled automatically after disconnection. Cancel a pending microphone request or disable active capture at any time. Actual voice transmission depends on the Xbox service, browser permissions and hardware. Compatible Android Private V3 companion builds also require explicit native consent and Android microphone permission. Actual Xbox voice chat and background media behavior still require device testing.

During a connected session, Picture-in-picture opens the decoded game video in a floating browser window where supported. It never replaces an unrelated video's picture-in-picture window. Ending the session closes a window opened by this control; the floating window is video-only and does not contain the touch controller or capture controls. Browser support, permissions and mobile compatibility vary. Android companion support is not guaranteed.

Resolution and bitrate are negotiated when connecting, not guaranteed or adjusted live. Xbox services, browser support and individual games determine actual compatibility.

In **My Consoles**, choose **Check Remote Play** to refresh the selected Xbox’s reported power and remote features, and review account authorization, the streaming region, WebRTC and advertised H.264 support. Download the results to share those checks. Start a session to verify the network route and playback. [Xbox Remote Play requirements](https://www.xbox.com/en-GB/consoles/remote-play)

On Windows, **Wake Xbox** checks power automatically for a short time after Xbox accepts the request. Use **Recheck** if the console takes longer to turn on.

Use the pin next to a console name to keep that Xbox at the top of **My Consoles**. **Pinned only** works with console search and availability filters. Each Xbox account keeps its own pins on this device.

**Last played console** appears after a Remote Play session connects and decodes its first frame. The shortcut opens stream setup for that Xbox when it is still listed on the signed-in account. Each account keeps one shortcut on this device. Use the clear button to remove it.

The Cloud Gaming library offers Favourites and Recently opened collections. On Windows, a saved Xbox account keeps its own lists across restarts. Removing the saved account also removes its lists from this device. Temporary sign-ins and the web preview keep the lists for the current sign-in only. Recently opened tracks when you open stream setup. Both collections use the current Xbox catalog and availability filter, and you can clear each list from its own view.

Settings saves streaming quality by mode, preferred game language, video filters, audio, controller mappings, capture defaults, and library layout on this device. Export or import these preferences from Backup. The backup contains only settings. Changes made in stream setup apply to that session. Recording and replay still start only when you enable them during playback.

The Cloud Gaming library remembers your availability filter and sort order on this device. Changing availability uses the current catalog and fetches any remaining game details in the background. Choose **Refresh** to check for catalog and access changes from Xbox.

Use Save stream defaults in setup to reuse the selected resolution and bitrate for that mode. For Remote Play, it also saves the console-paired controller choice. After a connection failure, Back to stream setup waits for Xbox to acknowledge termination and retains your choices. Startup failures can be exported to diagnostics before any video metrics arrive.

Open the Windows preview with the same local app profile to keep settings and saved accounts between launches. The first launch with native settings imports any preferences already saved in that profile. On startup, the picker focuses your last successfully opened Xbox profile. Use the D-pad or arrow keys to move and select with A or Enter. Saved gamerpics use the local artwork cache when available. Add account opens Microsoft sign-in. Use the account control in the sidebar to return to the picker. Open Manage accounts to remove a saved profile and its Cloud Gaming lists from this device. The web preview signs in again after a reload.

On Windows, set **Open after sign-in** under **Settings → Streaming** to choose Cloud Gaming or My Consoles. This device preference applies after you open a saved account or sign in with Microsoft.

Before connecting, open Controller test and stick drift calibration to inspect the four axes of a standard-mapped physical controller. Measure drift with both sticks untouched for three seconds, then explicitly apply the suggested deadzone. A lost controller, interrupted sampling, unfocused tab or large stick movement invalidates the measurement. The recommendation applies to all local controllers for this session only.

Instant replay is opt-in during a connected session. Choose 15, 30 or 60 second rolling segments, then enable the replay buffer. Save replay and stop finalizes the current or recent completed segment using the existing bounded desktop recorder; it is not an exact continuous history. Save the resulting capture explicitly, preview it, or discard it. Only one capture mode runs at a time. Disabling replay or ending playback releases the buffered media. Nothing is uploaded, and microphone audio is not included.

Save to library keeps a screenshot, clip, replay or trimmed copy on this device across app restarts. Open Captures to search, preview, rename, download or delete saved items. The library holds up to 200 captures and 512 MiB. Download stays available when the library reaches its limit.

Use **Select captures** to remove several captures at once. **Select shown** selects the current search and filter results. Confirm the deletion to remove the selected captures from this device.

In the Windows preview, **Export selected** copies selected captures to a folder you choose. StreamCloud adds a number to duplicate filenames and keeps originals in the library.

Select **Take screenshot** on the playback bar to capture the current game frame and open the Captures controls for review and saving.

By default, **F8** toggles stream controls. In **Settings → Controller → Playback shortcuts**, assign function keys to mute, fullscreen, and screenshots. Press Escape to release mouse capture before using them.

During a connected stream, use Fullscreen to expand the playback surface. The stream controls and on-screen controller remain available. A disconnect releases owned fullscreen, including a request that completes after the disconnect. Use Exit fullscreen or the browser?s exit gesture to return to the window.

Connection history and diagnostics shows elapsed time for stages such as Xbox authorization, network route exchange and the first decoded frame. It keeps up to five minutes of measurements for the current stream and up to three failed attempts from the same stream page. Export the JSON before leaving and reopen it from Activity to review each attempt. The report contains numeric measurements and known connection stages and states.

Activity can open Classic and V3 diagnostics files locally and compare attempts in a report. Turn on session history there to keep up to 100 summaries on this device. The history includes start time, connected time, mode, outcome and connection metrics. Filter entries by mode or outcome, export them as CSV, or clear the history from Activity.

During a connected stream, select Keep screen awake in the playback toolbar to request a screen wake lock on compatible secure browsers. The opt-in lasts only for that connected session. Hiding the tab or disconnecting releases the lock; returning to a visible tab requests it again while enabled. Battery-saving or browser policies can revoke or deny it; use Retry wake lock or Allow screen sleep. The Android companion already requests native screen-awake behavior while connected. This does not keep the device awake in the background.

Connection diagnostics can suggest a lower requested bitrate after sustained recent latency or jitter. Choose End and use suggested cap to stop the stream and return to the current title's setup with that cap, only after confirmed teardown. You can also end and return to setup without changing quality, including after a failed connection. Save captures first. Starting another session is always explicit, may rejoin a cloud queue, and does not provide live bitrate adaptation. A failed stop retains ownership and requires a retry; the suggested cap is not applied when teardown fails.

In a compatible browser, open a WebM recording or replay preview, choose the start and end in seconds, and select **Prepare trimmed copy**. The browser re-encodes the selection at normal playback speed. Output timing can vary slightly with browser seeking and recording. Save the original or the trimmed copy separately. Cancel the trim or hide the preview to stop processing. Both copies stay in memory until discarded, replaced by a new capture, or released when the stream ends.

With a standard-mapped controller and the browser tab focused, use the D-pad or left stick to move focus and A to activate a link or button. Use left and right to change a focused dropdown, and B to leave a form field or return from My Consoles to the Dashboard. Some browsers detect a controller only after a physical button press. After opening or refocusing a page, release any held controls before pressing again. Use the keyboard, mouse or touch to configure and start a session after opening it.

Settings includes a Compatibility category with local API and H.264 receiver capability checks and a shareable credential-free report. Where the browser supports file sharing, Share capture and Share trimmed copy use the native chooser; no application upload service is used. Android WebView support varies.

Use Remember setup for this sign-in to override the device defaults independently for Remote Play and Cloud Gaming, including controller mappings, touch, volume, stats and appearance. Restore device defaults clears that mode’s override. Sign-out, account switches and reload discard both overrides. Mute remains a separate playback/device preference and microphone permission is never remembered. Hiding the page disables requested voice chat without automatically reenabling it.

Completed captures, requested replay saves, and local trims can survive ending a stream and returning to setup. Active recordings stop for finalization. Use Save to library to keep a capture across app restarts. Setup prompts before leaving with an unsaved capture.

The V3 watchdog monitors video report freshness and decoded-frame progress independently of audio. It uses inbound video bytes when the browser omits decoded-frame counters. Hidden pages and reconnecting transports receive a fresh recovery window. Diagnostics distinguish stale statistics from stalled video.

Enable **Automatically reconnect Remote Play** in **Settings → Streaming** to allow one automatic retry after a session has played video and then loses transport, video, statistics or the Xbox keepalive. Cancel the retry from the error screen or while Xbox is closing the old session. A new attempt starts after Xbox confirms teardown, with captures and diagnostics available on the stream page. Use **Reconnect** to retry Cloud Gaming.

## Development

From the repository root, use Node.js 24 and Yarn Classic 1.22.22:

```sh
yarn install --frozen-lockfile
yarn build:depsv3
yarn desktopv3 build:web
yarn desktop test
# Optional desktop boot check after building dependencies:
yarn desktopv3 test:smoke
```

The static web export is in `packages/desktop-v3/web-out/`. On Windows or POSIX shells, `yarn build:pages` also prepares the Pages workspace assets. Building does not provision a trusted deployment.

## Private testing only

Use a trusted, access-controlled HTTPS origin serving the web frontend and same-origin RPC backend over a private network or VPN. The backend handles sensitive Xbox credentials. Do not deploy it publicly; gateway authorization and operational protections remain necessary.

See [authentication boundaries](AUTH-BOUNDARY.md), [Android testing](../android/README.md) and the [main user guide](../../USER-GUIDE.md). End the active session before closing the browser. If teardown times out, retry ending the same session. The client retains ownership, waits for outstanding signaling before DELETE, and shares any pending stop request rather than issuing overlapping requests. A timeout does not confirm cancellation or remote termination. The shared session lifecycle limits each visible exit wait to two minutes, even before a session ID arrives, while retaining the underlying serialized cleanup. A new session cannot overtake unresolved provisioning or teardown. Real Xbox, mobile WebRTC and device/controller compatibility remain unverified.
