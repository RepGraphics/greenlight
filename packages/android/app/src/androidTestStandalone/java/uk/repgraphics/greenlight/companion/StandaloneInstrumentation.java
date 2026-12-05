package uk.repgraphics.greenlight.companion;

import android.Manifest;
import android.app.Activity;
import android.app.Instrumentation;
import android.app.UiAutomation;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.os.Bundle;
import android.os.ParcelFileDescriptor;
import android.os.SystemClock;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.view.accessibility.AccessibilityNodeInfo;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.BooleanSupplier;

public final class StandaloneInstrumentation extends Instrumentation {
    private static final String SETTINGS_NAME = "streamcloud-v3-settings.json";
    private static final String SETTINGS_BYTES = "{\"fixture\":true}";

    @Override public void onCreate(Bundle arguments) {
        super.onCreate(arguments);
        start();
    }

    @Override public void onStart() {
        Bundle output = new Bundle();
        try {
            Activity activity = openStandalone();
            WebView web = loadedWebView(activity);
            await(() -> fillsSafeArea(web), "the app left extra space between the WebView and the system bars");
            verifyBridgeRejection(web);
            output.putString("bridge", "Android bridge reports a blocked request");
            reportProgress("WebRTC loopback");
            verifyWebRtc(web);
            output.putString("webrtc", "Android WebView ICE and data channel passed");
            reportProgress("Native fullscreen and file picker");
            verifyFullscreen(activity, web);
            output.putString("stream", "Fullscreen playback surface passed");
            verifyArtworkPolicy(web);
            output.putString("artwork", "Artwork cache and packaged content policy passed");
            verifyFileSave(web);
            output.putString("export", "File export through Android picker passed");
            verifySettingsImport(web);
            output.putString("import", "Settings import through Android picker passed");
            verifyExport(web, "streamcloud-session-history.csv", "text/csv", "mode,outcome\r\nhome,ended\r\n");
            output.putString("history", "Session history CSV export passed");
            verifyExport(web, "streamcloud-v3-diagnostics.json", "application/json", "{\"mode\":\"home\"}");
            output.putString("diagnosticsExport", "StreamCloud diagnostics JSON export passed");
            reportProgress("Simulated Remote Play and fullscreen playback");
            verifyRemotePlay(activity, web);
            output.putString("remotePlay", "Remote Play wake, signaling retries, local video and cleanup passed");
            output.putString("reconnect", "Remote Play acknowledged the Xbox disconnect and reconnected once after the device returned online");
            output.putString("playbackToolbar", "Fullscreen Android playback toolbar passed");
            output.putString("touchController", "Android touch controller layout and input passed");
            reportProgress("Android navigation and saved preferences");
            verifyAndroidNavigation(activity, web);
            output.putString("navigation", "Android portrait and landscape navigation passed");
            verifyNativeDiagnostics(web);
            output.putString("diagnostics", "Settings opened the Android diagnostics dialog");
            verifyBackNavigation(web);
            output.putString("back", "Android Back navigated settings, profile and playback");
            output.putString("activity", "Session history cards and date filters passed");
            verifyBrowsing(web);
            output.putString("browse", "Friends and achievement filters and Android Back passed");
            verifyPreferencesReopen(activity, web);
            output.putString("storage", "Saved V3 appearance restored after reopening");
            output.putString("startup", "Android restored the chosen startup page after sign-in");
            finish(Activity.RESULT_OK, output);
        } catch (AssertionError | RuntimeException error) {
            output.putString("failure", error.getMessage());
            finish(Activity.RESULT_CANCELED, output);
        }
    }

    private void reportProgress(String stage) {
        Bundle progress = new Bundle();
        progress.putString("stage", stage);
        sendStatus(0, progress);
    }

    private void installRemotePlayFixture(WebView web) {
        try (InputStream script = getContext().getAssets().open("remote-play-fixture.js")) {
            require("true".equals(evaluate(web, new String(script.readAllBytes(), StandardCharsets.UTF_8))),
                "Remote Play fixture could not replace the Xbox bridge");
        } catch (IOException error) {
            throw new AssertionError("Remote Play fixture could not be loaded", error);
        }
    }

    private void verifyRemotePlay(Activity activity, WebView web) {
        evaluate(web, "document.getElementById('fullscreen-fixture')?.remove()");
        installRemotePlayFixture(web);
        try {
            boolean startsAtConsoles = "true".equals(evaluate(web, """
                JSON.parse(localStorage.getItem('greenlight.v3.stream-preferences'))?.startPage === 'consoles'
                """));
            String expectedPath = startsAtConsoles ? "/consoles/" : "/home/";
            clickControl(web, "button", "Sign in with Microsoft");
            await(() -> "true".equals(evaluate(web, "location.pathname === '" + expectedPath + "'")),
                "the startup page did not open at " + expectedPath);
            clickControl(web, "nav a", "Settings");
            clickControl(web, ".v3-android-settings-nav button", "Streaming");
            await(() -> "true".equals(evaluate(web, """
                (() => {
                    const select = document.querySelector('#start-page')
                    if (!select || select.disabled) return false
                    select.value = 'consoles'
                    select.dispatchEvent(new Event('change', {bubbles:true}))
                    return JSON.parse(localStorage.getItem('greenlight.v3.stream-preferences'))?.startPage === 'consoles'
                })()
                """)), "the Android startup page preference did not save");
            await(() -> "true".equals(evaluate(web, """
                (() => {
                    const toggle = document.querySelector('#remote-auto-reconnect')
                    if (!toggle) return false
                    if (!toggle.checked) toggle.click()
                    return toggle.checked
                })()
                """)), "the automatic Remote Play reconnect setting could not be enabled");
            clickControl(web, "nav a", "Consoles");
            clickControl(web, "article button", "Personalize", "Fixture Standby Xbox");
            await(() -> "true".equals(evaluate(web, "Boolean(document.querySelector('dialog[open]'))")),
                "console personalization did not open");
            sendKeyDownUpSync(KeyEvent.KEYCODE_BACK);
            await(() -> "true".equals(evaluate(web, """
                !document.querySelector('dialog[open]') && document.querySelector('h1')?.textContent === 'My Consoles'
                """)) && windowFocused(web), "Android Back did not dismiss console personalization");
            clickControl(web, "article button", "Remote Play", "Fixture Standby Xbox");
            clickControl(web, "button", "Start Remote Play");
            verifyRemotePlayReport(web);
            clickControl(web, "button", "End stream and return to setup");
            await(() -> "true".equals(evaluate(web, """
                [...document.querySelectorAll('button')].some(node => node.textContent.trim() === 'Back to consoles')
                """)), "the ended session did not return to setup");
            sendKeyDownUpSync(KeyEvent.KEYCODE_BACK);
            await(() -> "true".equals(evaluate(web, "document.querySelector('h1')?.textContent === 'My Consoles'")),
                "Android Back did not exit stream setup");
            clickControl(web, "article button", "Remote Play", "Fixture Awake Xbox");
            await(() -> "true".equals(evaluate(web, """
                (() => {
                    const input = [...document.querySelectorAll('select')].find(element =>
                        [...element.options].some(option => option.textContent === 'On-screen controller'))
                    if (!input) return false
                    input.value = 'controller'
                    input.dispatchEvent(new Event('change', {bubbles:true}))
                    return true
                })()
                """)), "the Android stream setup was missing the on-screen controller");
            clickControl(web, "button", "Start Remote Play");
            await(() -> "true".equals(evaluate(web, """
                (() => {
                    const elapsed = document.querySelector('.v3-playback-loading .v3-connection-elapsed')
                    return elapsed?.textContent.startsWith('Elapsed ') && !elapsed.textContent.endsWith('0:00')
                        && document.querySelector('.v3-playback-end')?.textContent.trim() === 'Cancel connection'
                })()
                """)), "the pending connection did not show its elapsed time and cancel action");
            await(() -> "true".equals(evaluate(web, """
                (() => {
                    const video = document.querySelector('#playerContainer video')
                    return window.remotePlayFixture.handshake && video?.videoWidth === 320
                        && video.videoHeight === 180 && video.currentTime > 0
                })()
                """)), "the powered-on Remote Play session did not render the fixture video");
            await(() -> "true".equals(evaluate(web, """
                JSON.stringify(window.remotePlayFixture.handshakeDeadlines) ===
                    '["provisioned:90000","answer:90000","ice-answer:45000"]'
                    && document.querySelector('.v3-playback-state')?.dataset.connected === 'true'
                """)), "Remote Play did not use separate SDP, ICE and peer connection deadlines");
            clickControl(web, "button[aria-label=\"Stream controls\"]", "Controls");
            await(() -> "true".equals(evaluate(web, "Boolean(document.querySelector('.v3-playback-tools:not([hidden])'))")),
                "stream controls did not open");
            sendKeyDownUpSync(KeyEvent.KEYCODE_BACK);
            await(() -> "true".equals(evaluate(web, """
                Boolean(document.querySelector('.v3-playback-tools[hidden]'))
                    && Boolean(document.querySelector('#playerContainer video')?.videoWidth)
                """)) && windowFocused(web), "Android Back did not close the tools while keeping the stream active");
            verifyTouchController(activity, web);
            verifyPlaybackToolbar(activity, web);
            verifyXboxDisconnectReconnect(web);
            clickControl(web, "button", "End session");
            await(() -> "true".equals(evaluate(web, """
                JSON.stringify(window.remotePlayFixture.attempts) ===
                    '[["wake","power-on","play","ready","transfer","connect","provisioned","sdp","stop"],' +
                    '["play","ready","transfer","connect","provisioned","sdp","sdp-unavailable","answer","ice","ice-unavailable","ice-answer","stop"],' +
                    '["play","ready","transfer","connect","provisioned","sdp","sdp-unavailable","answer","ice","ice-unavailable","ice-answer","stop"]]'
                """)), "Remote Play request sequence or cleanup differed");
            await(() -> "true".equals(evaluate(web, """
                document.querySelector('h1')?.textContent === 'My Consoles'
                """)), "ending Remote Play did not return to the console list");
            require("\"\"".equals(evaluate(web, "window.remotePlayFixture.failure")), "unexpected Remote Play request");
        } catch (AssertionError error) {
            throw new AssertionError(error.getMessage() + " (fixture: "
                + evaluate(web, "JSON.stringify(window.remotePlayFixture)") + ")", error);
        }
    }

    private void verifyXboxDisconnectReconnect(WebView web) {
        evaluate(web, """
            window.remotePlayFixture.setOnline(false);
            window.remotePlayFixture.notifyClientDisconnected()
            """);
        await(() -> "true".equals(evaluate(web, """
            window.remotePlayFixture.disconnectAcknowledgements === 1
                && document.querySelector('.v3-start-failure [role="alert"] p')?.textContent
                    === 'Xbox ended the session because it no longer detected this device.'
                && [...document.querySelectorAll('[role="status"]')].some(element =>
                    element.textContent === 'Waiting for this device to come back online.')
            """)), "Remote Play did not acknowledge the Xbox notice and wait for the device to return online");
        SystemClock.sleep(3300);
        require("true".equals(evaluate(web, """
            window.remotePlayFixture.attempts.length === 2
                && window.remotePlayFixture.attempts[1].at(-1) === 'ice-answer'
                && window.remotePlayFixture.offlineSessionRequests === 0
            """)), "automatic reconnect sent requests to Xbox while offline");
        evaluate(web, "window.remotePlayFixture.setOnline(true)");
        await(() -> "true".equals(evaluate(web, """
            window.remotePlayFixture.attempts.length === 3
                && window.remotePlayFixture.attempts[1].at(-1) === 'stop'
            """)), "automatic reconnect did not end the previous session before starting another");
        await(() -> "true".equals(evaluate(web, """
            document.querySelector('.v3-playback-state')?.dataset.connected === 'true'
                && document.querySelector('#playerContainer video')?.currentTime > 0
                && window.remotePlayFixture.attempts[2].at(-1) === 'ice-answer'
                && window.remotePlayFixture.canNotifyClientDisconnected
            """)), "Remote Play did not resume playback after returning online");
        evaluate(web, "window.remotePlayFixture.notifyClientDisconnected()");
        await(() -> "true".equals(evaluate(web, """
            window.remotePlayFixture.disconnectAcknowledgements === 2
                && document.querySelector('.v3-start-failure [role="alert"] p')?.textContent
                    === 'Xbox ended the session because it no longer detected this device.'
                && ![...document.querySelectorAll('button')].some(element =>
                    element.textContent.trim() === 'Cancel automatic reconnect')
                && window.remotePlayFixture.attempts.length === 3
            """)), "Remote Play did not limit the automatic reconnect to one attempt");
    }

    private void verifyTouchController(Activity activity, WebView web) {
        int orientation = activity.getRequestedOrientation();
        try {
            runOnMainSync(() -> activity.setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT));
            await(() -> "true".equals(evaluate(web, """
                (() => {
                    const player = document.querySelector('#playerContainer')?.getBoundingClientRect()
                    const shoulders = document.querySelector('.gl-touch-shoulders')?.getBoundingClientRect()
                    const dpad = document.querySelector('.gl-touch-dpad')?.getBoundingClientRect()
                    const stick = document.querySelector('.gl-stick-left')?.getBoundingClientRect()
                    const actionButtons = document.querySelector('.gl-touch-abxy')?.getBoundingClientRect()
                    const stage = document.querySelector('.v3-playback-viewport')?.getBoundingClientRect()
                    const roomy = stage?.height >= 500 && stage.width <= stage.height * 0.9
                    return innerHeight > innerWidth && dpad?.right < stick?.left
                        && (roomy ? shoulders?.bottom <= player?.top && dpad?.top >= player?.bottom
                            && actionButtons?.top >= player?.bottom : dpad?.bottom <= player?.bottom)
                })()
                """)), "portrait touch controls overlapped the video or the left stick");
            tapWebControl(web, ".gl-touch-abxy button[aria-label=\"A\"]");
            int[] stick = webControlPoint(web, ".gl-stick-left");
            long now = SystemClock.uptimeMillis();
            int drag = Math.round(20 * activity.getResources().getDisplayMetrics().density);
            sendTouch(now, MotionEvent.ACTION_DOWN, stick[0], stick[1]);
            sendTouch(now, MotionEvent.ACTION_MOVE, stick[0] + drag, stick[1]);
            SystemClock.sleep(100);
            sendTouch(now, MotionEvent.ACTION_UP, stick[0] + drag, stick[1]);
            await(() -> "true".equals(evaluate(web, "window.remotePlayFixture.touchInputPassed")),
                "touch did not send A and stick motion followed by release frames");
        } finally {
            runOnMainSync(() -> activity.setRequestedOrientation(orientation));
        }
    }

    private void verifyPlaybackToolbar(Activity activity, WebView web) {
        int initialOrientation = activity.getRequestedOrientation();
        String wasLandscape = evaluate(web, "innerWidth > innerHeight");
        AtomicReference<ViewGroup> playerWindow = new AtomicReference<>();
        runOnMainSync(() -> playerWindow.set((ViewGroup) web.getParent().getParent()));
        try {
            runOnMainSync(() -> activity.setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE));
            await(() -> "true".equals(evaluate(web, "innerWidth > innerHeight")) && fillsSafeArea(web),
                "the player did not rotate to landscape");
            require("true".equals(evaluate(web, """
                (() => {
                    const rect = selector => document.querySelector(selector)?.getBoundingClientRect()
                    return rect('.gl-touch-dpad')?.right < rect('.gl-stick-left')?.left
                        && rect('.gl-stick-right')?.right < rect('.gl-touch-abxy')?.left
                })()
                """)), "landscape touch buttons overlapped the sticks");
            evaluate(web, """
                window.playbackProbe = {
                    video: document.querySelector('#playerContainer video'),
                    height: document.querySelector('#playerContainer').getBoundingClientRect().height,
                }
                """);
            tapWebControl(web, "button[aria-label=\"Fullscreen\"]:enabled");
            await(() -> "true".equals(evaluate(web, """
                (() => {
                    const active = document.fullscreenElement
                    const player = document.querySelector('#playerContainer')
                    const toolbar = document.querySelector('.v3-playback-header')
                    return active?.classList.contains('web-fullscreen-surface')
                        && active.querySelector('.v3-playback[data-compact]')
                        && getComputedStyle(toolbar).display === 'none'
                        && player.getBoundingClientRect().height > window.playbackProbe.height
                        && player.querySelector('video') === window.playbackProbe.video
                })()
            """)) && fullscreenVisible(playerWindow.get()), "fullscreen did not enlarge the same video and collapse the toolbar");
            tapWebControl(web, "button[aria-label=\"Show playback toolbar\"]");
            await(() -> "true".equals(evaluate(web, """
                Boolean(document.querySelector('button[aria-label="Exit fullscreen"]')?.getBoundingClientRect().height)
                    && Boolean(document.querySelector('.v3-playback-end')?.getBoundingClientRect().height)
                """)), "the revealed fullscreen toolbar did not expose both exit actions");
            tapWebControl(web, "button[aria-label=\"Hide playback toolbar\"]");
            await(() -> "true".equals(evaluate(web, "Boolean(document.querySelector('.v3-playback[data-compact]'))")),
                "the fullscreen toolbar could not be collapsed again");
            await(() -> fullscreenWindowFocused(playerWindow.get()),
                "Android did not give the fullscreen surface window focus before Back");
            sendKeyDownUpSync(KeyEvent.KEYCODE_BACK);
            awaitPlaybackRestored(web, "Android Back");

            tapWebControl(web, "button[aria-label=\"Fullscreen\"]:enabled");
            await(() -> fullscreenVisible(playerWindow.get())
                && "true".equals(evaluate(web, "Boolean(document.fullscreenElement?.querySelector('.v3-playback[data-compact]'))")),
                "the same stream did not enter fullscreen again");
            tapWebControl(web, "button[aria-label=\"Show playback toolbar\"]");
            await(() -> "true".equals(evaluate(web, """
                Boolean(document.querySelector('button[aria-label="Exit fullscreen"]:enabled')?.getBoundingClientRect().height)
                """)), "the fullscreen exit button did not become usable");
            tapWebControl(web, "button[aria-label=\"Exit fullscreen\"]:enabled");
            awaitPlaybackRestored(web, "The fullscreen exit button");
        } catch (AssertionError error) {
            throw new AssertionError(error.getMessage() + " (fullscreen: " + fullscreenState(web) + ")", error);
        } finally {
            runOnMainSync(() -> activity.setRequestedOrientation(initialOrientation));
        }
        await(() -> wasLandscape.equals(evaluate(web, "innerWidth > innerHeight")) && fillsSafeArea(web),
            "the player did not settle after restoring rotation");
    }

    private boolean fullscreenWindowFocused(ViewGroup window) {
        AtomicReference<Boolean> focused = new AtomicReference<>(false);
        runOnMainSync(() -> focused.set(window.getChildCount() == 2 && window.getChildAt(1).hasWindowFocus()));
        return focused.get();
    }

    private void awaitPlaybackRestored(WebView web, String action) {
        await(() -> "true".equals(evaluate(web, """
            document.fullscreenElement === null && !document.querySelector('.v3-playback[data-compact]')
                && document.querySelector('#playerContainer video') === window.playbackProbe.video
            """)), action + " did not restore the regular toolbar while keeping the same stream");
        await(() -> fillsSafeArea(web), action + " restored playback but its view did not fill the safe area");
    }

    private String fullscreenState(WebView web) {
        String renderer = evaluate(web, """
            JSON.stringify({
                fullscreen: document.fullscreenElement !== null,
                compact: Boolean(document.querySelector('.v3-playback[data-compact]')),
                sameVideo: document.querySelector('#playerContainer video') === window.playbackProbe?.video,
                viewport: [innerWidth, innerHeight],
            })
            """);
        AtomicReference<String> nativeState = new AtomicReference<>();
        runOnMainSync(() -> {
            if (!(web.getParent() instanceof ViewGroup root) || !(root.getParent() instanceof ViewGroup window)) {
                nativeState.set("player detached");
                return;
            }
            WindowInsets insets = web.getRootWindowInsets();
            nativeState.set("overlay=" + (window.getChildCount() > 1)
                + ", windowFocused=" + window.hasWindowFocus()
                + ", webFocused=" + web.hasWindowFocus()
                + ", bars=" + (insets == null ? "unavailable" :
                    insets.isVisible(WindowInsets.Type.statusBars()) + "/" + insets.isVisible(WindowInsets.Type.navigationBars()))
                + ", view=" + web.getLeft() + "," + web.getTop() + "," + web.getRight() + "," + web.getBottom()
                + ", root=" + root.getWidth() + "x" + root.getHeight());
        });
        AccessibilityNodeInfo foreground = getUiAutomation().getRootInActiveWindow();
        return renderer + "; " + nativeState.get()
            + ", foreground=" + (foreground == null ? "unavailable" : foreground.getPackageName());
    }

    private void tapWebControl(WebView web, String selector) {
        int[] point = webControlPoint(web, selector);
        tap(point[0], point[1]);
    }

    private int[] webControlPoint(WebView web, String selector) {
        String point = evaluate(web, """
            (() => {
                const control = document.querySelector('%s')
                if (!control) return ''
                const rect = control.getBoundingClientRect()
                if (!rect.width || !rect.height) return ''
                return [rect.x + rect.width / 2, rect.y + rect.height / 2]
                    .map(value => Math.round(value * devicePixelRatio)).join(',')
            })()
            """.formatted(selector));
        require(point != null && point.matches("\"[0-9]+,[0-9]+\""), "control tap position was missing: " + selector);
        String[] offset = point.substring(1, point.length() - 1).split(",");
        int[] location = new int[2];
        runOnMainSync(() -> {
            ViewGroup window = (ViewGroup) web.getParent().getParent();
            View surface = window.getChildCount() == 2 ? window.getChildAt(1) : web;
            surface.getLocationOnScreen(location);
        });
        location[0] += Integer.parseInt(offset[0]);
        location[1] += Integer.parseInt(offset[1]);
        return location;
    }

    @android.annotation.TargetApi(30)
    private boolean fillsSafeArea(WebView web) {
        AtomicReference<Boolean> fills = new AtomicReference<>(false);
        runOnMainSync(() -> {
            ViewGroup root = (ViewGroup) web.getParent();
            WindowInsets insets = web.getRootWindowInsets();
            if (insets == null || !insets.isVisible(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars())) return;
            android.graphics.Insets safe = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
            fills.set(web.getLeft() == safe.left && web.getTop() == safe.top
                && web.getRight() == root.getWidth() - safe.right && web.getBottom() == root.getHeight() - safe.bottom);
        });
        return fills.get();
    }

    private void verifyAndroidNavigation(Activity activity, WebView web) {
        int initialOrientation = activity.getRequestedOrientation();
        String wasLandscape = evaluate(web, "innerWidth > innerHeight");
        try {
            runOnMainSync(() -> activity.setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT));
            await(() -> fillsSafeArea(web) && "true".equals(evaluate(web, """
                (() => {
                    const nav = document.querySelector('.v3-android-navigation')
                    const area = nav?.getBoundingClientRect()
                    return innerHeight > innerWidth && nav?.querySelectorAll('a').length === 5
                        && nav.querySelector('[aria-current="page"]')?.textContent === 'Consoles'
                        && !document.querySelector('.v3-sidebar') && Math.abs(area.bottom - innerHeight) < 1
                })()
                """)), "portrait navigation did not sit at the bottom of the safe area");
            runOnMainSync(() -> activity.setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE));
            await(() -> fillsSafeArea(web) && "true".equals(evaluate(web, """
                (() => {
                    const nav = document.querySelector('.v3-android-navigation')?.getBoundingClientRect()
                    const main = document.querySelector('#dashboard-content')?.getBoundingClientRect()
                    return innerWidth > innerHeight && nav?.left === 0 && nav.right === main?.left
                        && Math.abs(nav.height - innerHeight) < 1
                })()
                """)), "landscape navigation did not sit next to the content");
        } finally {
            runOnMainSync(() -> activity.setRequestedOrientation(initialOrientation));
        }
        await(() -> wasLandscape.equals(evaluate(web, "innerWidth > innerHeight")) && fillsSafeArea(web) && windowFocused(web),
            "the dashboard did not settle after restoring rotation");
    }

    private void verifyNativeDiagnostics(WebView web) {
        clickControl(web, "nav a", "Settings");
        clickControl(web, ".v3-android-settings-nav button", "Compatibility");
        String point = evaluate(web, """
            (() => {
                const link = document.querySelector('a[href="/android/share-diagnostics"]')
                if (!link) return ''
                link.scrollIntoView({block: 'center'})
                const rect = link.getBoundingClientRect()
                return [rect.x + rect.width / 2, rect.y + rect.height / 2]
                    .map(value => Math.round(value * devicePixelRatio)).join(',')
            })()
            """);
        require(point != null && point.matches("\"[0-9]+,[0-9]+\""), "the diagnostics action was missing from Settings");
        String[] offset = point.substring(1, point.length() - 1).split(",");
        int[] location = new int[2];
        runOnMainSync(() -> web.getLocationOnScreen(location));
        tap(location[0] + Integer.parseInt(offset[0]), location[1] + Integer.parseInt(offset[1]));
        UiAutomation automation = getUiAutomation();
        await(() -> {
            AccessibilityNodeInfo dialog = automation.getRootInActiveWindow();
            return dialog != null && !dialog.findAccessibilityNodeInfosByText("Share connection diagnostics?").isEmpty();
        }, "the app did not open the native diagnostics confirmation");
        sendKeyDownUpSync(KeyEvent.KEYCODE_BACK);
        await(() -> windowFocused(web), "the app did not regain focus after dismissing diagnostics");
    }

    private void verifyBackNavigation(WebView web) {
        sendKeyDownUpSync(KeyEvent.KEYCODE_BACK);
        await(() -> "true".equals(evaluate(web, """
            document.querySelector('h1')?.textContent === 'Settings'
                && document.querySelectorAll('.v3-android-settings-nav button').length === 9
                && !document.querySelector('.v3-preference-section')
            """)), "Android Back did not return to the settings categories");
        clickControl(web, ".v3-android-settings-nav button", "Appearance");
        await(() -> "true".equals(evaluate(web, """
            document.querySelector('h1')?.textContent === 'Appearance' && Boolean(document.querySelector('#application-theme'))
            """)), "the Android appearance category did not open");
        clickControl(web, "button[aria-label=\"Back to settings\"]", "");
        await(() -> "true".equals(evaluate(web, "Boolean(document.querySelector('.v3-android-settings-nav'))")),
            "the in-app back button did not return to settings");
        sendKeyDownUpSync(KeyEvent.KEYCODE_BACK);
        await(() -> "true".equals(evaluate(web, "location.pathname === '/home/'")) && windowFocused(web),
            "Android Back did not return from Settings to Cloud");
        clickControl(web, "nav a", "Profile");
        evaluate(web, """
            (() => {
                const now = Date.now()
                const row = {engine:'v3', durationSeconds:600, averageFps:60, rtt95:25, quality:'good'}
                localStorage.setItem('greenlight.v3.session-history', JSON.stringify([
                    {...row, startedAt:now-60000, type:'home', outcome:'ended'},
                    {...row, startedAt:now-2*86400000, type:'cloud', outcome:'failed'},
                    {...row, startedAt:now-40*86400000, type:'home', outcome:'interrupted'},
                ]))
            })()
            """);
        clickControl(web, "main a", "Activity");
        await(() -> "true".equals(evaluate(web, "location.pathname === '/activity/'")), "profile activity did not open");
        verifySessionHistory(web);
        sendKeyDownUpSync(KeyEvent.KEYCODE_BACK);
        await(() -> "true".equals(evaluate(web, "location.pathname === '/profile/'")) && windowFocused(web),
            "Android Back did not return from Activity to Profile");
    }

    private void verifyBrowsing(WebView web) {
        clickControl(web, "nav a", "Friends");
        await(() -> "true".equals(evaluate(web, "document.querySelectorAll('.v3-people li').length === 2")),
            "the friends fixture did not load");
        evaluate(web, """
            (() => {
                const filter = document.querySelector('select[aria-label="Filter friends"]')
                filter.value = 'offline'
                filter.dispatchEvent(new Event('change', {bubbles:true}))
            })()
            """);
        await(() -> "true".equals(evaluate(web, """
            document.querySelectorAll('.v3-people li').length === 1
                && document.querySelector('.v3-people li strong')?.textContent === 'Offline Fixture'
            """)), "the offline friends filter did not work");
        clickControl(web, "button", "Clear filters");
        await(() -> "true".equals(evaluate(web, "document.querySelectorAll('.v3-people li').length === 2")),
            "clearing the friends filter did not restore the list");
        clickControl(web, "nav a", "Profile");
        clickControl(web, "main a", "Achievements");
        await(() -> "true".equals(evaluate(web, """
            (() => {
                const filter = document.querySelector('select[aria-label="Filter achievement games"]')
                if (!filter || filter.disabled) return false
                if (filter.value !== 'all') {
                    filter.value = 'all'
                    filter.dispatchEvent(new Event('change', {bubbles:true}))
                    return false
                }
                return document.querySelectorAll('.v3-achievement-grid a').length === 3
            })()
            """)), "the unfiltered achievement game fixture did not load");
        evaluate(web, """
            (() => {
                const filter = document.querySelector('select[aria-label="Filter achievement games"]')
                filter.value = 'not-started'
                filter.dispatchEvent(new Event('change', {bubbles:true}))
            })()
            """);
        await(() -> "true".equals(evaluate(web, """
            document.querySelectorAll('.v3-achievement-grid a').length === 1
                && document.querySelector('.v3-achievement-grid h2')?.textContent === 'Quiet Fixture'
            """)), "the no-unlocks filter included a game with earned or unknown achievements");
        evaluate(web, "document.querySelector('.v3-achievement-grid a').click()");
        await(() -> "true".equals(evaluate(web, "document.querySelectorAll('.v3-achievement-grid li').length === 2")),
            "the game achievement details did not load");
        evaluate(web, """
            (() => {
                const search = document.querySelector('input[aria-label="Search achievements"]')
                Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(search,'silver key')
                search.dispatchEvent(new Event('input', {bubbles:true}))
            })()
            """);
        await(() -> "true".equals(evaluate(web, """
            document.querySelectorAll('.v3-achievement-grid li').length === 1
                && document.querySelector('.v3-achievement-grid h2')?.textContent === 'Explorer'
            """)), "achievement search did not match the description");
        sendKeyDownUpSync(KeyEvent.KEYCODE_BACK);
        await(() -> "true".equals(evaluate(web, """
            location.pathname === '/achievements/' && !location.search
                && document.querySelector('.v3-achievement-grid h2')?.textContent === 'Quiet Fixture'
            """)), "Android Back did not return to the filtered achievement games");
        clickControl(web, "button", "Clear filters");
    }

    private void verifySessionHistory(WebView web) {
        await(() -> "true".equals(evaluate(web, """
            (() => {
                const cards = document.querySelector('.v3-history-cards')
                return cards?.getClientRects().length > 0 && cards.children.length === 3
                    && !document.querySelector('.v3-history-table')?.getClientRects().length
                    && cards.scrollWidth <= cards.clientWidth
            })()
            """)), "session history did not show cards within the phone width");
        evaluate(web, """
            (() => {
                const range = document.querySelector('#history-period')
                range.value = '7'
                range.dispatchEvent(new Event('change', {bubbles:true}))
            })()
            """);
        await(() -> "true".equals(evaluate(web, """
            document.querySelectorAll('.v3-history-card').length === 2
                && document.querySelector('.v3-activity-metrics dd')?.textContent === '2'
            """)), "the date range did not filter the cards and totals");
        evaluate(web, """
            (() => {
                const mode = document.querySelector('#history-mode')
                mode.value = 'home'
                mode.dispatchEvent(new Event('change', {bubbles:true}))
            })()
            """);
        await(() -> "true".equals(evaluate(web, """
            document.querySelectorAll('.v3-history-card').length === 1
                && document.querySelector('.v3-history-card h3')?.textContent === 'Remote Play'
                && document.querySelector('.v3-activity-metrics dd')?.textContent === '1'
            """)), "the date and mode filters did not combine");
    }

    private void verifyRemotePlayReport(WebView web) {
        await(() -> "true".equals(evaluate(web, """
            [...document.querySelectorAll('[role="alert"] h2')].some(node => node.textContent === 'Connection failed')
            """)), "Remote Play did not show the connection failure");
        clickControl(web, "summary", "Connection history and diagnostics");
        clickControl(web, "button", "Save to Activity");
        await(() -> "true".equals(evaluate(web, """
            (() => {
                const key = Object.keys(localStorage).find(key => key.startsWith('greenlight.v3.saved-diagnostic.'))
                if (!key) return false
                const {report} = JSON.parse(localStorage.getItem(key))
                const data = JSON.parse(report)
                const requests = data.androidRequests?.map(({step, status}) => step + ':' + status).join(',')
                window.remotePlayFixture.lastReport = {requests, reason: data.failureReason, state: data.state}
                if (requests !== 'wake:202,play:202,state:200,transfer:200,connect:204,sdp-send:503'
                    || data.failureReason !== 'sdp-exchange' || report.includes('fixture-')) return false
                localStorage.removeItem(key)
                return true
            })()
            """)), "Remote Play diagnostics did not contain the expected request outcomes");
    }

    private void clickControl(WebView web, String selector, String label) {
        clickControl(web, selector, label, "");
    }

    private void clickControl(WebView web, String selector, String label, String heading) {
        String script = """
            (() => {
                const heading = '%s'
                const control = [...document.querySelectorAll('%s')]
                    .find(node => node.textContent.trim() === '%s' && !node.disabled
                        && (!heading || node.closest('article')?.querySelector('h2')?.textContent === heading))
                if (!control) return false
                control.click()
                return true
            })()
            """.formatted(heading, selector, label);
        await(() -> "true".equals(evaluate(web, script)), "App control was unavailable: " + selector + " " + label + " " + heading);
    }

    private void verifyBridgeRejection(WebView web) {
        require("true".equals(evaluate(web, """
            (() => {
                const bridge = window.greenlightXbox
                if (!bridge) return false
                const id = 987654321
                const previous = bridge.onmessage
                bridge.onmessage = event => {
                    const reply = JSON.parse(event.data)
                    if (reply.id !== id) return
                    bridge.onmessage = previous
                    window.xboxBridgeBlocked = reply.failure === 'blocked' && reply.status === 0 && reply.body === ''
                }
                bridge.postMessage(JSON.stringify({
                    id, url: 'https://appassets.androidplatform.net/trpc',
                    method: 'GET', headers: {}, body: null,
                }))
                return true
            })()
            """)), "Android Xbox bridge did not open");
        await(() -> "true".equals(evaluate(web, "window.xboxBridgeBlocked")),
            "Android Xbox bridge did not classify its route rejection");
    }

    private void verifyWebRtc(WebView web) {
        require(getTargetContext().checkSelfPermission(Manifest.permission.ACCESS_NETWORK_STATE)
            == PackageManager.PERMISSION_GRANTED, "Android WebView could not read network state");
        evaluate(web, """
            (() => {
                const sender = new RTCPeerConnection({iceServers: []})
                const receiver = new RTCPeerConnection({iceServers: []})
                const probe = window.peerProbe = {result: 'pending', phase: 'offer gathering'}
                const outgoing = sender.createDataChannel('remote-play-probe')
                receiver.ondatachannel = ({channel}) => {
                    channel.onmessage = ({data}) => channel.send(data)
                }
                const gather = async peer => {
                    await peer.setLocalDescription()
                    await new Promise(resolve => {
                        const complete = () => {
                            if (peer.iceGatheringState !== 'complete') return
                            peer.removeEventListener('icegatheringstatechange', complete)
                            resolve()
                        }
                        peer.addEventListener('icegatheringstatechange', complete)
                        complete()
                    })
                }
                const echo = new Promise(resolve => {
                    outgoing.onopen = () => outgoing.send('connected')
                    outgoing.onmessage = ({data}) => resolve(data)
                })
                const negotiate = async () => {
                    await gather(sender)
                    await receiver.setRemoteDescription(sender.localDescription)
                    probe.phase = 'answer gathering'
                    await gather(receiver)
                    await sender.setRemoteDescription(receiver.localDescription)
                    probe.phase = 'data channel echo'
                    return echo
                }
                const record = result => {
                    const candidates = peer => (peer.localDescription?.sdp.match(/^a=candidate:/gm) ?? []).length
                    Object.assign(probe, {
                        result,
                        online: navigator.onLine,
                        offerCandidates: candidates(sender),
                        answerCandidates: candidates(receiver),
                        offerIce: sender.iceConnectionState,
                        answerIce: receiver.iceConnectionState,
                    })
                }
                let deadline
                const timeout = new Promise(resolve => { deadline = setTimeout(() => resolve('timed out'), 8000) })
                Promise.race([negotiate(), timeout]).then(
                    record,
                    error => record(error.name)
                ).finally(() => {
                    clearTimeout(deadline)
                    sender.close()
                    receiver.close()
                })
            })()
            """);
        await(() -> "true".equals(evaluate(web, "Boolean(window.peerProbe && window.peerProbe.result !== 'pending')")),
            "the WebView ICE check did not report its result");
        require("\"connected\"".equals(evaluate(web, "window.peerProbe.result")),
            "the WebView ICE check failed: " + evaluate(web, "JSON.stringify(window.peerProbe)"));
    }

    private Activity openStandalone() {
        Intent intent = new Intent(getTargetContext(), MainActivity.class)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
        return startActivitySync(intent);
    }

    private WebView loadedWebView(Activity activity) {
        waitForIdleSync();
        AtomicReference<WebView> browser = new AtomicReference<>();
        runOnMainSync(() -> browser.set(findWebView(activity.findViewById(android.R.id.content))));
        WebView web = browser.get();
        require(web != null, "standalone WebView did not open");
        await(() -> "\"complete\"".equals(evaluate(web, "document.readyState"))
            && "true".equals(evaluate(web, "location.origin === 'https://appassets.androidplatform.net'")),
            "packaged renderer did not load");
        return web;
    }

    private void verifyFullscreen(Activity activity, WebView web) {
        AtomicReference<ViewGroup> container = new AtomicReference<>();
        int[] point = new int[2];
        runOnMainSync(() -> {
            container.set((ViewGroup) web.getParent().getParent());
            web.getLocationOnScreen(point);
            point[0] += web.getWidth() / 2;
            point[1] += web.getHeight() / 2;
        });
        ViewGroup window = container.get();

        String installed = evaluate(web, """
            (() => {
                const player = document.createElement('div')
                player.id = 'fullscreen-fixture'
                Object.assign(player.style, {position:'fixed', inset:0, zIndex:100000, background:'#000'})
                const button = document.createElement('button')
                button.textContent = 'Enter fullscreen for the test player'
                Object.assign(button.style, {position:'absolute', inset:0, width:'100%', height:'100%'})
                button.onclick = () => player.requestFullscreen().catch(error => {
                    document.body.dataset.fullscreenError = error.name
                })
                player.appendChild(button)
                document.body.appendChild(player)
                return document.fullscreenEnabled
            })()
            """);
        require("true".equals(installed), "WebView reported fullscreen unavailable");
        tap(point[0], point[1]);
        await(() -> "\"fullscreen-fixture\"".equals(evaluate(web, "document.fullscreenElement?.id"))
            && fullscreenVisible(window), "fullscreen did not fill the Android window, request result: "
            + evaluate(web, "document.body.dataset.fullscreenError ?? 'pending'"));

        sendKeyDownUpSync(KeyEvent.KEYCODE_BACK);
        await(() -> "true".equals(evaluate(web, "document.fullscreenElement === null"))
            && restored(window, activity), "Android Back did not restore the same player view");
    }

    private void verifyArtworkPolicy(WebView web) {
        AtomicInteger cacheMode = new AtomicInteger();
        runOnMainSync(() -> cacheMode.set(web.getSettings().getCacheMode()));
        require(cacheMode.get() == WebSettings.LOAD_DEFAULT, "standalone WebView bypassed the HTTP cache");
        WebResourceResponse page = new PackagedClient(getTargetContext().getAssets()).load("/home/");
        try (InputStream ignored = page.getData()) {
            require(page.getStatusCode() == 200, "the bundled home page was missing");
            require("no-store".equals(page.getResponseHeaders().get("Cache-Control")),
                "the bundled home page was cacheable");
            String csp = page.getResponseHeaders().get("Content-Security-Policy");
            require(csp != null && csp.contains("img-src 'self' data: blob: " + XboxRequestPolicy.artworkSources() + ";"),
                "the bundled page artwork policy differed from the native request policy");
        } catch (IOException error) {
            throw new AssertionError("the bundled home page could not be closed", error);
        }
    }

    private void verifyFileSave(WebView web) {
        verifyExport(web, SETTINGS_NAME, "application/json", SETTINGS_BYTES);
        await(() -> windowFocused(web), "Greenlight did not regain focus after saving");
        sendExport(web, SETTINGS_NAME, "application/json", SETTINGS_BYTES);
        UiAutomation automation = getUiAutomation();
        await(() -> {
            AccessibilityNodeInfo window = automation.getRootInActiveWindow();
            return window != null && window.getPackageName() != null
                && window.getPackageName().toString().endsWith("documentsui");
        }, "the Android file picker did not reopen");
        try (ParcelFileDescriptor ignored = automation.executeShellCommand("input keyevent 4")) {
            // Android Back dismisses the system picker.
        } catch (IOException error) {
            throw new AssertionError("the file picker could not be dismissed", error);
        }
        await(() -> "\"cancelled\"".equals(evaluate(web, "window.exportResult")), "cancelled save was not acknowledged");
    }

    private void verifyExport(WebView web, String name, String mime, String expected) {
        await(() -> windowFocused(web), "Greenlight did not regain focus before saving " + name);
        sendExport(web, name, mime, expected);
        UiAutomation automation = getUiAutomation();
        await(() -> {
            AccessibilityNodeInfo window = automation.getRootInActiveWindow();
            if (window == null || window.getPackageName() == null
                || !window.getPackageName().toString().endsWith("documentsui")) return false;
            String packageName = window.getPackageName().toString();
            for (AccessibilityNodeInfo candidate : window.findAccessibilityNodeInfosByViewId(packageName + ":id/action_menu_save")) {
                if (clickControl(candidate)) return true;
            }
            for (AccessibilityNodeInfo candidate : window.findAccessibilityNodeInfosByText("Save")) {
                if (candidate.getText() != null && "Save".equalsIgnoreCase(candidate.getText().toString())
                    && clickControl(candidate)) return true;
            }
            return false;
        }, "the Android file picker did not offer a Save action");
        await(() -> "\"saved\"".equals(evaluate(web, "window.exportResult")), "file save was not acknowledged");

        ParcelFileDescriptor file = automation.executeShellCommand("cat /sdcard/Download/" + name);
        try (InputStream stream = new ParcelFileDescriptor.AutoCloseInputStream(file)) {
            ByteArrayOutputStream bytes = new ByteArrayOutputStream();
            byte[] buffer = new byte[256];
            int count;
            while ((count = stream.read(buffer)) != -1) bytes.write(buffer, 0, count);
            require(expected.equals(bytes.toString(StandardCharsets.UTF_8.name())),
                "the exported file differed from the renderer bytes");
        } catch (IOException error) {
            throw new AssertionError("the exported file could not be read", error);
        }
    }

    private void verifyPreferencesReopen(Activity activity, WebView web) {
        String key = "'greenlight.v3.stream-preferences'";
        String previous = evaluate(web, "localStorage.getItem(" + key + ")");
        evaluate(web, "localStorage.setItem(" + key + ", JSON.stringify({"
            + " ...JSON.parse(localStorage.getItem(" + key + ")), theme: 'midnight', accent: 'violet'}))");
        runOnMainSync(activity::finish);
        waitForIdleSync();
        await(activity::isDestroyed, "the original standalone activity did not close");
        WebView reopened = loadedWebView(openStandalone());
        try {
            await(() -> "true".equals(evaluate(reopened, """
                document.querySelector('.v3-appearance[data-theme="midnight"][data-accent="violet"]') !== null
                """)), "the renderer did not restore the saved appearance after reopening");
            require("true".equals(evaluate(reopened, "location.pathname === '/app/'")), "the APK did not reopen at the startup route");
            installRemotePlayFixture(reopened);
            clickControl(reopened, "button", "Sign in with Microsoft");
            await(() -> "true".equals(evaluate(reopened, """
                location.pathname === '/consoles/' && document.querySelector('h1')?.textContent === 'My Consoles'
                """)), "the APK did not open My Consoles after signing in again");
        } finally {
            String restore = "null".equals(previous) ? "localStorage.removeItem(" + key + ")"
                : "localStorage.setItem(" + key + ", " + previous + ")";
            evaluate(reopened, restore);
        }
    }

    private void verifySettingsImport(WebView web) {
        await(() -> windowFocused(web), "Greenlight did not regain focus after cancelling the picker");
        require("true".equals(evaluate(web, """
            (() => {
                const input = document.createElement('input')
                input.type = 'file'
                input.accept = '.json,application/json'
                Object.assign(input.style, {position:'absolute', inset:0, width:'100%', height:'100%'})
                input.onchange = async () => {
                    window.importResult = await input.files[0].text()
                }
                document.getElementById('fullscreen-fixture').replaceChildren(input)
                return true
            })()
            """)), "JSON import fixture could not be installed");
        int[] point = new int[2];
        runOnMainSync(() -> {
            web.getLocationOnScreen(point);
            point[0] += web.getWidth() / 2;
            point[1] += web.getHeight() / 2;
        });
        tap(point[0], point[1]);
        UiAutomation automation = getUiAutomation();
        await(() -> {
            AccessibilityNodeInfo window = automation.getRootInActiveWindow();
            if (window == null || window.getPackageName() == null
                || !window.getPackageName().toString().endsWith("documentsui")) return false;
            for (AccessibilityNodeInfo candidate : window.findAccessibilityNodeInfosByText(SETTINGS_NAME)) {
                if (candidate.getText() == null || !SETTINGS_NAME.contentEquals(candidate.getText())) continue;
                if (clickControl(candidate)) return true;
            }
            return false;
        }, "the Android file picker did not show the saved JSON file");
        await(() -> "true".equals(evaluate(web, "window.importResult === '{\"fixture\":true}'")),
            "the renderer could not read the selected JSON bytes");
    }

    private boolean windowFocused(WebView web) {
        AtomicReference<Boolean> focused = new AtomicReference<>(false);
        runOnMainSync(() -> focused.set(web.hasWindowFocus()));
        return focused.get();
    }

    private static boolean clickControl(AccessibilityNodeInfo candidate) {
        for (AccessibilityNodeInfo node = candidate; node != null; node = node.getParent()) {
            if (node.isClickable() && node.isEnabled()) return node.performAction(AccessibilityNodeInfo.ACTION_CLICK);
        }
        return false;
    }

    private void sendExport(WebView web, String name, String mime, String contents) {
        byte[] bytes = contents.getBytes(StandardCharsets.UTF_8);
        require("true".equals(evaluate(web, """
            (() => {
                const bridge = window.greenlightExport
                if (!bridge) return false
                const id = '%s'
                const base64 = '%s'
                const post = (action, data) => bridge.postMessage(JSON.stringify({id, action, ...data}))
                let step = 0
                window.exportResult = 'pending'
                bridge.onmessage = event => {
                    const reply = JSON.parse(event.data)
                    if (reply.id !== id) return
                    if (reply.state !== 'ready') {
                        window.exportResult = reply.state
                    } else if (step++ === 0) {
                        post('chunk', {offset: 0, base64})
                    } else {
                        post('save', {})
                    }
                }
                post('begin', {name:'%s', mime:'%s', size:%d})
                return true
            })()
            """.formatted(UUID.randomUUID(), Base64.getEncoder().encodeToString(bytes), name, mime, bytes.length))),
            "the packaged renderer could not start a file export");
    }

    @android.annotation.TargetApi(30)
    private boolean fullscreenVisible(ViewGroup window) {
        AtomicReference<Boolean> visible = new AtomicReference<>(false);
        runOnMainSync(() -> {
            if (window.getChildCount() != 2) return;
            View nativeView = window.getChildAt(1);
            WindowInsets insets = nativeView.getRootWindowInsets();
            visible.set(nativeView.getWidth() == window.getWidth() && nativeView.getHeight() == window.getHeight()
                && insets != null && !insets.isVisible(WindowInsets.Type.statusBars())
                && !insets.isVisible(WindowInsets.Type.navigationBars()));
        });
        return visible.get();
    }

    private boolean restored(ViewGroup window, Activity activity) {
        AtomicReference<Boolean> ready = new AtomicReference<>(false);
        runOnMainSync(() -> ready.set(window.getChildCount() == 1 && !activity.isFinishing() && activity.hasWindowFocus()));
        return ready.get();
    }

    private void tap(int x, int y) {
        long now = SystemClock.uptimeMillis();
        for (int action : new int[]{MotionEvent.ACTION_DOWN, MotionEvent.ACTION_UP}) {
            sendTouch(now, action, x, y);
        }
    }

    private void sendTouch(long down, int action, int x, int y) {
        MotionEvent event = MotionEvent.obtain(down, SystemClock.uptimeMillis(), action, x, y, 0);
        try { sendPointerSync(event); } finally { event.recycle(); }
    }

    private String evaluate(WebView web, String script) {
        AtomicReference<String> result = new AtomicReference<>();
        CountDownLatch finished = new CountDownLatch(1);
        runOnMainSync(() -> web.evaluateJavascript(script, value -> {
            result.set(value);
            finished.countDown();
        }));
        try {
            require(finished.await(3, TimeUnit.SECONDS), "WebView did not answer JavaScript");
        } catch (InterruptedException error) {
            Thread.currentThread().interrupt();
            throw new AssertionError("WebView verification interrupted", error);
        }
        return result.get();
    }

    private static WebView findWebView(View view) {
        if (view instanceof WebView web) return web;
        if (view instanceof ViewGroup group) {
            for (int index = 0; index < group.getChildCount(); index++) {
                WebView candidate = findWebView(group.getChildAt(index));
                if (candidate != null) return candidate;
            }
        }
        return null;
    }

    private static void await(BooleanSupplier accepted, String failure) {
        long deadline = SystemClock.elapsedRealtime() + 10000;
        do {
            if (accepted.getAsBoolean()) return;
            SystemClock.sleep(100);
        } while (SystemClock.elapsedRealtime() < deadline);
        throw new AssertionError(failure);
    }

    private static void require(boolean condition, String failure) {
        if (!condition) throw new AssertionError(failure);
    }
}
