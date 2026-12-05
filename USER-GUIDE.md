# StreamCloud — user and development guide

For a quick overview, screenshots and downloads, see the [project README](README.md).

## Start with the V3 preview

1. Choose your V3 build from [StreamCloud releases](https://github.com/RepGraphics/streamcloud/releases). On Windows, run the installer or extract the whole portable ZIP. On Android, open the standalone APK with the package installer.
2. Open StreamCloud, choose **Sign in with Microsoft**, and enter the displayed code on the official Microsoft sign-in page. Return to the app after Microsoft confirms the code.
3. Use **Consoles** for your Xbox or **Cloud Gaming** for games the signed-in account can stream. Choose **Check Remote Play** to see the console power, remote features and client compatibility.
4. Select **Controller connected directly to Xbox** only for a controller paired to the console. Android also offers **On-screen controller** in the stream controls.
5. Start with automatic bitrate and the default resolution. End the session from the playback toolbar so Xbox can acknowledge it.

On desktop, **Profile** shows your Xbox status, active title, and any activity details Xbox provides. In **Friends**, select **Activity** beside a friend to load their Xbox status and any details they share.

[Android setup and controls](packages/android/README.md) · [Run the browser client on your own server](packages/pages/SELF-HOSTING.md)

### Desktop V3 GPU upscaling

Choose **AMD FSR 1 · 1440p** or **AMD FSR 1 · 4K** under **Settings → Video & audio → GPU upscaling**. You can also change it in stream setup or in the playback toolbar. FSR 1 upscales and sharpens decoded video locally using accelerated WebGL on supported AMD, NVIDIA, and Intel GPUs. The output is limited by the selected target and the GPU. Stream resolution and capture quality follow the video Xbox sends.

DLSS Super Resolution requires motion and depth data from the game engine. Xbox Remote Play and Cloud Gaming deliver decoded video to the player. NVIDIA offers a separate RTX Video Super Resolution feature for supported video players and browsers. [AMD FSR 1](https://gpuopen.com/fidelityfx-superresolution/) · [NVIDIA DLSS integration](https://developer.nvidia.com/rtx/streamline/get-started) · [NVIDIA RTX Video](https://www.nvidia.com/content/Control-Panel-Help/vLatest/en-us/mergedProjects/Display/Reference_Adjust_Video_Image_Settings.htm)

### Diagnose V3 playback

| Symptom | First check |
| --- | --- |
| Console missing | Use the Microsoft account associated with the Xbox, enable remote features, then refresh the console list. |
| Xbox stays asleep | Check its Sleep schedule and remote features. Test with the Xbox fully on, then try again from standby. |
| Failure before video | Open **Connection history and diagnostics**. Export the JSON and compare the last completed stage in awake and standby attempts. |
| Video stalls after playing | Check video, transport and keepalive events. Compare a lower bitrate and disable upscaling temporarily. Optional Remote Play recovery can retry once after video has played. |
| Buttons or mouse do not respond | Check which device the controller is paired to. Test bindings in **Settings → Controller** and press Escape to release mouse capture. |

Use **Settings → Backup** to export device preferences. Activity can reopen diagnostics and keep optional local session history. Review diagnostic files before sharing. Include the device, console power state and approximate time of the failure.

[![Desktop installers](https://github.com/RepGraphics/streamcloud/actions/workflows/fork-installers.yml/badge.svg?branch=main-v2)](https://github.com/RepGraphics/streamcloud/actions/workflows/fork-installers.yml)
[![CodeQL](https://github.com/RepGraphics/streamcloud/actions/workflows/codeql-analysis.yml/badge.svg?branch=main-v2)](https://github.com/RepGraphics/streamcloud/actions/workflows/codeql-analysis.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

An independently maintained fork of [Greenlight](https://github.com/unknownskl/greenlight), an open-source desktop client for Xbox Remote Play and Xbox Cloud Gaming. StreamCloud develops a redesigned interface, additional streaming controls and an optional experimental V3 player.

**Windows · Linux · macOS · Linux handhelds**

[Downloads](#downloads) · [Features](#features) · [Getting started](#getting-started) · [Troubleshooting](#troubleshooting) · [Development](#development)

> The classic player remains the default and is recommended for reliability. V3 is experimental; compatibility with every console, controller and operating system is not yet established.

## Features

### Dashboard and library

- Xbox-inspired navigation, console search, favourites and quick reconnect.
- Cloud game library, favourites and recently played titles.
- Friends, social hub and achievement browsing.
- Handheld-friendly layout and controller-based dashboard navigation.

### Streaming

| Feature | Classic | V3 experimental |
| --- | --- | --- |
| Xbox Remote Play and Cloud Gaming | Yes | Yes |
| Bitrate presets and requested display resolution | Yes | Yes |
| Standard video playback | Yes | Yes |
| WebGPU rendering | — | Experimental |
| Controller profiles, remapping and calibration | Yes | Yes |
| Console-paired controller mode | Yes | Yes |
| On-screen touch gamepad | Experimental | Experimental |
| Direct touchscreen input | Experimental | Experimental (standard video, single contact) |
| Native mouse/keyboard | — | Experimental |
| Video filters and sharpening | Yes | Yes |
| Screenshots and picture-in-picture | Yes | Standard video only |
| Local clips | Yes | Standard video only |
| Live network graphs and diagnostic exports | Yes | Yes |
| Automatic Remote Play recovery | Opt-in | Opt-in |
| Local session history | Opt-in | Opt-in |

Some features depend on Xbox service capabilities and platform support. Requested resolution is a preference, not a guaranteed encoded resolution. Automatic recovery starts a new session, rather than seamlessly resuming the old one. Optional adaptive recovery lowers the next attempt's bitrate only when fresh metrics indicate sustained poor connection quality; saved preferences are unchanged. In either engine, open Connection quality to select a temporary bitrate (including unlimited / automatic). Confirm the restart to negotiate the new preference; this does not change bitrate live.

## Downloads

- [Fork releases](https://github.com/RepGraphics/streamcloud/releases): published releases, when available.
- [Fork desktop installers](https://github.com/RepGraphics/streamcloud/actions/workflows/fork-installers.yml): development builds from successful workflow runs on `main-v2`.

Open a successful workflow run and download the artifact for your platform. GitHub may require you to sign in. Extract the artifact archive before launching the installer.

| Platform | Package |
| --- | --- |
| Windows | NSIS installer (.exe) or ZIP |
| Linux | AppImage or Debian package (.deb) |
| macOS | Universal DMG |

Maintainers can manually run the installer workflow with **draft_release** enabled to prepare an unpublished development prerelease containing all three platform artifacts, SHA-256 checksums and recent commit notes. Review the draft before publishing.

Development installers are not guaranteed to be signed or notarized. Verify the source before running them. Artifacts expire according to GitHub retention settings.

For published versioned releases, Settings → About → Update Checker offers an integrated download when exactly one compatible installer has a GitHub-published SHA-256 digest (Windows x64 NSIS, Linux x64 AppImage or universal macOS DMG). Choose a destination folder; the app validates size and digest before making the file available. Existing files are not overwritten. Other releases retain the release-page link. A matching digest detects corruption, not publisher identity; the application never automatically executes an unsigned installer. Before revealing the downloaded file, it rechecks its SHA-256 digest, size and regular-file identity. Modified or missing files must be downloaded again. This cannot prevent a later modification in the file manager.

The original [Flathub package](https://flathub.org/apps/details/io.github.unknownskl.greenlight) belongs to upstream Greenlight and does not include this fork's changes.

## Getting started

1. Sign in with your Microsoft/Xbox account.
2. For Remote Play, enable remote features on your Xbox and select your console.
3. For Cloud Gaming, select an entitled game in the cloud library. Availability depends on account, subscription, game and region.
4. Configure streaming quality in **Settings → Streaming**.

### Experimental V3 player

Select V3 under **Settings → Streaming → Streaming engine**. Begin with standard video rendering, automatic bitrate and automatic H.264 profile selection. Return to Classic if you encounter stability or compatibility issues.

If your controller is paired directly to the Xbox, enable **Controller connected to Xbox** under **Settings → Input** before opening the stream. This prevents either player from registering a virtual controller or forwarding local input during Remote Play. The setting is saved between sessions.

Both engines support live brightness, contrast, saturation, sharpening, presets and display scaling. Use the video filters button in the streaming toolbar; save defaults explicitly to apply them to future sessions. Capture files remain unfiltered.

Press **F8** (default) to pin the streaming toolbar. Configure additional streaming shortcuts under Settings → Input. Use it to access network graphs, video adjustments, screenshots, clips and recovery controls.

Recording is opt-in, local WebM capture (up to five minutes, with a 128 MiB stop threshold). Screenshots and clips do not include visual filters or interface overlays. Save recordings before leaving the session; temporary clips are held in memory. Explicitly save screenshots and clips to the local Capture library under Settings for preview, rename, download or deletion. The library is limited to 512 MiB or 200 items and does not automatically delete existing captures.

### Keyboard gamepad emulation

Enable keyboard emulation in input settings. Default mappings include:

| Control | Key |
| --- | --- |
| D-pad | Arrow keys |
| A / B | A or Enter / B or Backspace |
| X / Y | X / Y |
| Nexus | N |
| LB / RB | [ / ] |
| LT / RT | - / = |
| View / Menu | V / M |

Classic's experimental on-screen controller is available with **Enable Touch input**; toggle the overlay with the Touch controls button. It uses the existing virtual controller slot and preserves native touchscreen input outside the overlay. Console-paired mode takes precedence. Live Xbox testing is still required.

### Multiple controllers (V3 experimental)

Enable Multiple client controllers under Settings → Input before starting V3. Up to four locally connected physical controllers receive separate slots; actual multiplayer support depends on the Xbox service and game. Keyboard and touch emulation use slot zero. Console-paired controller mode takes precedence.

### Instant replay (experimental)

Enable Instant replay in the streaming toolbar to keep recent standalone WebM segments in memory. Save recent segment to download or add it to the capture library. Segments rotate every 15, 30 or 60 seconds (configurable in Settings → Streaming), with a 32 MiB cap per segment; a saved segment may be shorter and is not guaranteed to contain exactly the selected preceding duration. Replay is opt-in per session, standard-video only, mutually exclusive with manual recording, and stops on disconnect. Unsaved replay buffers are discarded. It can increase encoding load.

## Troubleshooting

- **Black screen or frozen stream:** compare Classic and V3 with the same console and quality settings. V3 has media and statistics stall detection and an optional persistent auto-reconnect setting. A recurring failure should still be reported.
- **Console controller stops responding:** enable console-connected controller mode before starting Classic or V3 and reconnect the stream.
- **WebGPU or capture problems:** use standard video rendering. Screenshot, picture-in-picture and recording support depends on the platform.
- **Handheld controls:** enable the handheld layout in settings and configure the device's controller mapping as needed.

For V3 issues, press F8, open the toolbar and select **Export diagnostics**. Current exports retain up to three preceding attempts and include connection states and stale-statistics detection. Open exported reports locally under Settings → Diagnostics viewer to inspect individual recovery attempts and network graphs. Review any attachments before sharing. Never post authentication tokens, passwords, account identifiers or unredacted network logs.

Report fork-specific bugs and requests in [Issues](https://github.com/RepGraphics/streamcloud/issues). Include the exact commit/build, OS, player engine, controller connection method and reproduction steps.

## Development

Use Node.js 24 (the installer CI version) and Yarn Classic 1.22.22. The repository also contains a Node 22 version pin in `.nvmrc`; match CI when diagnosing build issues.

```sh
git clone --branch main-v2 https://github.com/RepGraphics/streamcloud.git
cd streamcloud
git submodule update --init --recursive
npm install --global yarn@1.22.22
yarn install --frozen-lockfile
yarn desktop test
# Node 24: test coverage report
yarn desktop test:coverage
yarn desktop dev
```

Build installers:

```sh
yarn desktop build
```

Output: `packages/desktop/dist/`. To compile without packaging, use `yarn desktop build --no-pack`.

See [desktop development](packages/desktop/README.md), [player internals](packages/player/README.md), [contribution guidance](CONTRIBUTING.md) and the [fork changelog](CHANGELOG.md).

## Privacy and security

Microsoft authentication is required for Xbox services. Desktop token storage uses Electron secure storage where supported; protection depends on the OS. The optional WebUI is intended for localhost and uses authentication. Do not expose it directly to the public internet. Session history is disabled by default; diagnostic and gameplay exports are user-initiated.

See [security reporting](SECURITY.md).

## Credits and licence

Based on [Greenlight by UnknownSKL (Jim Kroon)](https://github.com/unknownskl/greenlight) and its contributors, including [xbox-xcloud-player](https://github.com/unknownskl/xbox-xcloud-player). Fork maintained in [RepGraphics/streamcloud](https://github.com/RepGraphics/streamcloud). Original copyright and [MIT licence](LICENSE) retained.

StreamCloud is unofficial and not affiliated with Microsoft or Xbox. All trademarks belong to their respective owners.
