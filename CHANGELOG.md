# Fork changelog

Changes on `main-v2` are development changes, not a new numbered release. See [commit history](https://github.com/RepGraphics/greenlight/commits/main-v2/) for individual changes and [upstream Greenlight](https://github.com/unknownskl/greenlight) for original release history.

## Unreleased

### Added

- V3 application themes and accent colours, StreamCloud display branding, and configurable keyboard or mouse bindings for the Xbox controller.

- V3 console display names, icons and local images, a customizable Xbox profile backdrop, and expanded Cloud Gaming, Achievements and Friends filters.

- Optional V3 GPU video upscaling to 1440p or 4K, with separate incoming stream and local output sizes.

- A refreshed V3 Cloud Gaming library with portrait covers, a featured game, genre filters and updated game details. The library keeps the current results visible during refresh and uses the device locale when Xbox omits the artwork market.

- Saved stream setup for individual consoles and cloud games in the separate V3 clients, including quality, controller options and playback preferences.

- An Xbox profile and paginated achievements in the separate V3 Electron and web clients. Open the profile from the sidebar account tile and browse games, Gamerscore and unlocked or locked achievements.

- A local Captures library in the separate V3 Electron and web clients. Save screenshots, clips, replays and trims from the player, then preview, rename, download or delete them in Captures.

- Activity in the separate V3 Electron and web clients, with opt-in local session history, CSV export and a viewer that can compare attempts in Classic or V3 diagnostics reports.

- Classic live video filters, sharpening, presets and aspect-ratio adjustments, sharing saved defaults with the experimental player.

- Classic configurable streaming shortcuts, mute control and wrapped capture toolbar; mapped gameplay keys and editable controls are protected.

- Classic gameplay recording and instant replay with explicit remote-audio capture, local clip saving and unsaved-capture exit protection.

- Explicit Classic reconnect action after a connection failure, with serialized old-session termination and duplicate-retry protection.

- Compare two Classic or V3 diagnostic exports locally with per-attempt metric differences and transport-state sampling.

- Classic screenshot download, screenshot library storage and picture-in-picture controls, with bounded decoded-frame validation.

- Classic diagnostics export from the stream toolbar and connection failure screen; local viewer supports Classic and V3 reports.

- Classic session history, engine and outcome filters, and local CSV export of filtered session records.

- Configurable 30–300 second diagnostics graph windows with visible gaps for missing samples; protected retry actions while captures are unsaved.

- Capture-library filename search and sorting; mocked provisioning, retry and duplicate-stop tests.

- Rename saved captures with portable filename validation; mocked session API and recording lifecycle tests.

- Opt-in desktop Remote Play keep-awake leases for Classic and V3, without simulated controller input.

- Local diagnostics viewer for V3 exports with validated import, per-attempt summaries and network graphs.

- Configurable instant replay segment duration and an optional save-replay keyboard shortcut, with bounded finalization wait.

- Opt-in adaptive quality during existing Remote Play recovery attempts, using fresh sustained congestion evidence without restarting healthy streams.

- Opt-in multi-controller support with stable assignments for up to four client-connected controllers and slot-based vibration routing.

- Experimental opt-in instant replay with rotating standalone WebM segments, capture-library integration and bounded memory.

- Opt-in draft development releases with platform installers, recent commit notes and SHA-256 checksums after successful builds.

- Persistent local V3 capture library with preview, download, deletion and bounded storage.

- Configurable V3 streaming shortcuts for controls, fullscreen, mute, HUD, screenshots, recording and graphs.

- Per-console and per-cloud-game requested resolution overrides for both streaming engines.

- Xbox-inspired dashboard, console favourites, cloud library favourites, social hub and achievement views.
- Handheld layout, keyboard/controller navigation and controller testing.
- Opt-in V3 player with standard video and experimental WebGPU.
- Controller calibration, remapping, saved profiles, console-paired controller mode and per-console/game streaming preferences.
- Quality presets, requested 720p/1080p display negotiation, video filters and sharpening.
- V3 screenshots, picture-in-picture and bounded local WebM recording.
- Performance HUD, network graphs, diagnostic exports, local session history and settings backup/restore.
- Persistent opt-in Remote Play recovery and Windows, Linux and macOS installer CI.

### Changed / fixed

- V3 loads artwork for playable cloud games first in smaller catalog requests and gets Achievements thumbnails from Xbox TitleHub using HTTPS.

- V3 detects sustained video stalls while audio or the connection is still active. It waits for decoded video at startup and resets the stall timer when playback returns to the foreground.

- The separate V3 Electron and web clients can reconnect directly after a stream failure. The new session starts after Xbox confirms the previous one ended, and diagnostic exports retain recent failed attempts.

- In the separate V3 Electron and web clients, captures remain available after a disconnect or return to setup. Ending a session finalizes an active clip, and leaving a page with a capture asks for confirmation.

- Testable Classic heartbeat lifecycle with immediate cancellation and recovery from transient keepalive failures; shared IPC permissions and independent regression/coverage workflow.

- Classic sends an immediate non-overlapping keepalive, retries failed requests and shows unexpected channel closures instead of silently navigating away. Explicit disconnect preserves the remote session.

- Classic Remote Play now honours console-paired controller mode, preventing virtual controller registration while preserving frame acknowledgements.

- Electron build entry point and packaging checks.
- Token storage and IPC/WebUI security hardening.
- Data-channel initialization, media monitoring, bounded session requests and renderer cleanup.
- ICE configuration aligned with Classic, removing duplicate Teredo expansion and retaining end-of-candidates handling.
- Diagnostic history retained across recovery attempts; stale stats excluded from quality summaries.
- Console-paired controller mode now suppresses the temporary controller handshake and local input packets.

### Known limitations

V3 is experimental. A recurring roughly one-minute stream interruption was reported and ICE changes improved stability in user testing; the underlying cause and cross-platform reliability are not conclusively verified. The latest console-paired controller changes still require live validation. Requested resolution is not guaranteed, WebGPU support varies, and automatic recovery restarts the session. Classic remains the default.
