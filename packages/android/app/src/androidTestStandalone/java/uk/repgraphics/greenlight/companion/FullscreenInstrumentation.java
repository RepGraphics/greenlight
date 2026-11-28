package uk.repgraphics.greenlight.companion;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.Intent;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.webkit.WebView;

import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.BooleanSupplier;

public final class FullscreenInstrumentation extends Instrumentation {
    @Override public void onCreate(Bundle arguments) {
        super.onCreate(arguments);
        start();
    }

    @Override public void onStart() {
        Bundle output = new Bundle();
        try {
            verifyFullscreen();
            output.putString("stream", "Fullscreen playback surface passed");
            finish(Activity.RESULT_OK, output);
        } catch (AssertionError | RuntimeException error) {
            output.putString("stream", "Fullscreen playback surface failed: " + error.getMessage());
            finish(Activity.RESULT_CANCELED, output);
        }
    }

    private void verifyFullscreen() {
        Intent intent = new Intent(getTargetContext(), MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        Activity activity = startActivitySync(intent);
        waitForIdleSync();
        AtomicReference<WebView> browser = new AtomicReference<>();
        runOnMainSync(() -> browser.set(findWebView(activity.findViewById(android.R.id.content))));
        WebView web = browser.get();
        require(web != null, "standalone WebView did not open");
        await(() -> "\"complete\"".equals(evaluate(web, "document.readyState"))
            && "true".equals(evaluate(web, "location.origin === 'https://appassets.androidplatform.net'")),
            "packaged renderer did not load");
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
        runOnMainSync(() -> ready.set(window.getChildCount() == 1 && !activity.isFinishing()));
        return ready.get();
    }

    private void tap(int x, int y) {
        long now = SystemClock.uptimeMillis();
        for (int action : new int[]{MotionEvent.ACTION_DOWN, MotionEvent.ACTION_UP}) {
            MotionEvent event = MotionEvent.obtain(now, SystemClock.uptimeMillis(), action, x, y, 0);
            try { sendPointerSync(event); } finally { event.recycle(); }
        }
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
