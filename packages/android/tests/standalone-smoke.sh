#!/usr/bin/env bash
set -euo pipefail

apk="${1:?Path to the standalone APK is required}"
package=uk.repgraphics.greenlight.android
hierarchy=/sdcard/greenlight-window.xml

enable_network() {
    adb shell cmd connectivity airplane-mode disable
    adb shell svc wifi enable
    adb shell svc data enable
}

dump_window() {
    adb shell rm -f "$hierarchy"
    adb shell uiautomator dump "$hierarchy" >/dev/null &&
        adb shell cat "$hierarchy"
}

sign_in_position() {
    python3 -c '
import re
import sys
import xml.etree.ElementTree as ET

for node in ET.parse(sys.stdin).iter("node"):
    if "Sign in with Microsoft" not in (node.get("text"), node.get("content-desc")):
        continue
    match = re.fullmatch(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]", node.get("bounds", ""))
    if match and node.get("clickable") == "true":
        left, top, right, bottom = map(int, match.groups())
        if right > left and bottom > top:
            print((left + right) // 2, (top + bottom) // 2)
            sys.exit(0)
sys.exit(1)
'
}

adb install -r "$apk"
trap 'enable_network; adb shell am force-stop "$package"; adb shell rm -f "$hierarchy"' EXIT
adb shell cmd connectivity airplane-mode enable
adb shell svc wifi disable
adb shell svc data disable
adb shell am start -W -n "$package/uk.repgraphics.greenlight.companion.MainActivity"

window=''
for attempt in {1..12}; do
    if window=$(dump_window) && [[ "$window" == *'Sign in with Microsoft'* ]]; then
        break
    fi
    sleep 2
done
if [[ "$window" != *'Sign in with Microsoft'* ]]; then
    echo 'Standalone startup did not reach Microsoft sign-in while offline.' >&2
    exit 1
fi
echo 'Standalone sign-in screen opened offline.'

if [[ "${VERIFY_MICROSOFT:-false}" != 'true' ]]; then
    exit 0
fi

enable_network
# Wait for the emulator to restore a route before opening the device-code flow.
connected=false
for attempt in {1..15}; do
    if adb shell dumpsys connectivity | grep 'Active default network:' | grep -qv 'none'; then
        connected=true
        break
    fi
    sleep 2
done
if [[ "$connected" != 'true' ]]; then
    echo 'The emulator did not restore its network connection.' >&2
    exit 1
fi

position=$(printf '%s' "$window" | sign_in_position)
read -r x y <<< "$position"
adb shell input tap "$x" "$y"

for attempt in {1..14}; do
    if window=$(dump_window); then
        if [[ "$window" == *'Enter your sign-in code'* && "$window" == *'Open Microsoft sign-in'* ]]; then
            echo 'Standalone Android received a live Microsoft device code.'
            exit 0
        fi
        if [[ "$window" == *'Sign-in couldn'* && "$window" == *'Try again'* ]]; then
            break
        fi
    fi
    sleep 2
done
echo 'The installed app did not receive a Microsoft device code.' >&2
exit 1
