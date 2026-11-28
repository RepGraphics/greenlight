#!/usr/bin/env bash
set -euo pipefail

apk="${1:?Path to the standalone APK is required}"
package=uk.repgraphics.greenlight.android
adb install -r "$apk"
adb shell cmd connectivity airplane-mode enable
adb shell svc wifi disable
adb shell svc data disable
trap 'adb shell cmd connectivity airplane-mode disable; adb shell svc wifi enable; adb shell svc data enable' EXIT
adb shell rm -f /sdcard/greenlight-window.xml
adb shell am start -W -n "$package/uk.repgraphics.greenlight.companion.MainActivity"

for attempt in {1..12}; do
    if adb shell uiautomator dump /sdcard/greenlight-window.xml >/dev/null &&
        adb shell cat /sdcard/greenlight-window.xml | grep -F 'Sign in with Microsoft' >/dev/null; then
        exit 0
    fi
    sleep 2
done
adb shell cat /sdcard/greenlight-window.xml
exit 1
