#!/usr/bin/env bash
set -euo pipefail

apk="${1:?Path to the standalone APK is required}"
package=uk.repgraphics.greenlight.android
hierarchy=/sdcard/greenlight-window.xml
activity="$package/uk.repgraphics.greenlight.companion.MainActivity"
network_restored=false

enable_network() {
    adb shell cmd connectivity airplane-mode disable
    adb shell svc wifi enable
    adb shell svc data enable
}

cleanup() {
    if [[ "$network_restored" != true ]]; then
        enable_network
    fi
    adb shell am force-stop "$package"
    adb shell rm -f "$hierarchy"
}

dump_window() {
    adb shell rm -f "$hierarchy"
    adb shell uiautomator dump "$hierarchy" >/dev/null &&
        adb shell cat "$hierarchy"
}

button_position() {
    python3 -c '
import re
import sys
import xml.etree.ElementTree as ET

label = sys.argv[1]
root = ET.parse(sys.stdin)
parents = {child: node for node in root.iter() for child in node}

def bounds(node):
    match = re.fullmatch(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]", node.get("bounds", ""))
    if match:
        left, top, right, bottom = map(int, match.groups())
        if right > left and bottom > top:
            return ((left + right) // 2, (top + bottom) // 2)
    return None

for node in root.iter("node"):
    labels = (node.get("text", ""), node.get("content-desc", ""))
    if not any(value.strip().rstrip("↗").strip() == label for value in labels):
        continue
    # WebView may expose the link name on a text node inside the tap target.
    position = bounds(node)
    if not position:
        parent = parents.get(node)
        while parent is not None and not position:
            if parent.get("clickable") == "true":
                position = bounds(parent)
            parent = parents.get(parent)
    if position:
        print(*position)
        sys.exit(0)
sys.exit(1)
' "$1"
}

tap_button() {
    local position x y
    position=$(printf '%s' "$window" | button_position "$1") || {
        echo "Could not locate the accessible control: $1" >&2
        return 1
    }
    read -r x y <<< "$position"
    adb shell input tap "$x" "$y"
}

open_greenlight() {
    adb shell am start -W -a android.intent.action.MAIN -c android.intent.category.LAUNCHER \
        -f 0x10200000 -n "$activity"
}

verify_browser_handoff() {
    local browser foreground
    browser=$(adb shell cmd package resolve-activity --brief \
        -a android.intent.action.VIEW -c android.intent.category.BROWSABLE \
        -d https://microsoft.com/devicelogin | sed -nE 's@^([^/[:space:]]+)/[^[:space:]]+$@\1@p' | tail -n 1)
    if [[ -z "$browser" ]]; then
        echo 'The Android emulator has no system browser for Microsoft sign-in.' >&2
        return 1
    fi
    # On a short display the WebView may need scrolling to expose the link.
    local size width height
    size=$(adb shell wm size | sed -nE 's/.*: ([0-9]+x[0-9]+).*/\1/p' | tail -n 1)
    IFS=x read -r width height <<< "$size"
    local tapped=false
    for scroll in {1..4}; do
        if tap_button 'Open Microsoft sign-in'; then
            tapped=true
            break
        fi
        if [[ "$width" =~ ^[0-9]+$ && "$height" =~ ^[0-9]+$ ]]; then
            adb shell input swipe "$((width / 2))" "$((height * 4 / 5))" "$((width / 2))" "$((height * 2 / 5))" 350
        fi
        window=$(dump_window) || continue
    done
    if [[ "$tapped" != 'true' ]]; then
        return 1
    fi

    for attempt in {1..12}; do
        foreground=$(adb shell dumpsys activity activities | grep -E 'topResumedActivity|mResumedActivity' || true)
        if [[ "$foreground" == *"$browser/"* ]]; then
            echo 'StreamCloud opened Microsoft sign-in in the system browser.'
            open_greenlight || return 1
            for return_attempt in {1..8}; do
                if window=$(dump_window) && [[ "$window" == *'Enter your sign-in code'* ]]; then
                    echo 'The sign-in prompt remained active after returning to StreamCloud.'
                    return 0
                fi
                sleep 2
            done
            echo 'The sign-in prompt was lost when returning to StreamCloud.' >&2
            return 1
        fi
        sleep 2
    done
    echo "StreamCloud did not hand off Microsoft sign-in to the system browser (expected package: $browser)." >&2
    printf '%s\n' "$foreground" | sed -nE 's@.* ([A-Za-z0-9_.]+/[A-Za-z0-9_.$]+) t[0-9]+.*@Foreground activity: \1@p' >&2
    return 1
}

adb install -r "$apk"
trap cleanup EXIT
adb shell cmd connectivity airplane-mode enable
adb shell svc wifi disable
adb shell svc data disable
open_greenlight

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

enable_network
# The instrumentation following this smoke test also needs a restored default route.
for attempt in {1..15}; do
    if adb shell dumpsys connectivity | grep -E '^[[:space:]]*Active default network: [0-9]+[[:space:]]*$' >/dev/null; then
        network_restored=true
        break
    fi
    sleep 2
done
if [[ "$network_restored" != 'true' ]]; then
    echo 'The emulator did not restore its network connection.' >&2
    exit 1
fi
echo 'The emulator restored its default network.'

if [[ "${VERIFY_MICROSOFT:-false}" != 'true' ]]; then
    exit 0
fi

tap_button 'Sign in with Microsoft'

for attempt in {1..14}; do
    if window=$(dump_window); then
        if [[ "$window" == *'Enter your sign-in code'* && "$window" == *'Open Microsoft sign-in'* ]]; then
            echo 'Standalone Android received a live Microsoft device code.'
            verify_browser_handoff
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
