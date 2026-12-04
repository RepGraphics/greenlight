StreamCloud V3 3.0.0-alpha.1 includes the desktop client, the standalone Android client, and a password-protected web bundle for private self-hosting.

| Platform | Download |
| --- | --- |
| Windows x64 | EXE installer or portable ZIP |
| Linux x64 | AppImage or DEB |
| Apple silicon | arm64 DMG |
| Android | Standalone debug-signed APK |
| Self-host | Archive for Node.js 24 |

Verify downloads against `SHA256SUMS.txt`. Desktop builds are unsigned previews. Android updates an existing install in place when the signing certificate matches. Export settings before replacing an installation signed with a different key.

- The standalone Android app connects directly to Xbox and Microsoft, adapts its layout to portrait and landscape, and uses the Android file picker for exports.
- Remote Play checks standby wake, records connection stages, and can retry once after an interruption once video has played.
- V3 includes updated console cards, persistent settings, a desktop account picker, library filters and streaming controls.
- The web bundle asks for a site username and password before Microsoft device-code sign-in.

Android emulator checks use simulated Xbox services for wake, reconnect and playback. Physical Xbox playback remains a device test.

[V3 user guide](https://github.com/RepGraphics/streamcloud/blob/release/streamcloud-v3-alpha-1/USER-GUIDE.md) · [Android guide](https://github.com/RepGraphics/streamcloud/blob/release/streamcloud-v3-alpha-1/packages/android/README.md) · [Self-hosting guide](https://github.com/RepGraphics/streamcloud/blob/release/streamcloud-v3-alpha-1/packages/pages/SELF-HOSTING.md)
