package uk.repgraphics.greenlight.companion;

import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.webkit.WebView;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebMessageCompat;
import androidx.webkit.WebViewFeature;
import org.json.JSONException;
import org.json.JSONObject;

import javax.net.ssl.HttpsURLConnection;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.HashMap;
import java.util.Iterator;
import java.util.Map;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.FutureTask;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

/** A process-local message transport. No socket is opened for inbound requests. */
final class XboxTransport implements AutoCloseable {
    static final String ORIGIN = "https://appassets.androidplatform.net";
    private static final String NAME = "greenlightXbox";
    private static final int MAX_REQUEST = 2 * 1024 * 1024;
    private static final int MAX_RESPONSE = 16 * 1024 * 1024;
    private static final int MAX_PENDING = 12;
    private final WebView web;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ThreadPoolExecutor worker = new ThreadPoolExecutor(4, 4, 0, TimeUnit.SECONDS,
        new ArrayBlockingQueue<>(MAX_PENDING));
    private final Map<Long, FutureTask<Void>> pending = new HashMap<>();
    private boolean closed;

    static boolean supported() {
        return WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER);
    }

    XboxTransport(WebView web) {
        this.web = web;
        WebViewCompat.addWebMessageListener(web, NAME, Collections.singleton(ORIGIN),
            (view, message, source, mainFrame, reply) -> {
                if (view == web && mainFrame && trustedOrigin(source) && message.getType() == WebMessageCompat.TYPE_STRING) {
                    receive(message.getData(), reply);
                }
            });
    }

    private static boolean trustedOrigin(Uri source) {
        return "https".equals(source.getScheme()) && "appassets.androidplatform.net".equals(source.getAuthority());
    }

    private void receive(String raw, JavaScriptReplyProxy reply) {
        if (closed || raw == null || raw.length() > MAX_REQUEST) return;
        try {
            JSONObject data = new JSONObject(raw);
            if (data.has("cancel")) {
                FutureTask<Void> task = pending.remove(data.getLong("cancel"));
                if (task != null) {
                    task.cancel(true);
                    worker.remove(task);
                }
                return;
            }
            long id = data.getLong("id");
            if (id < 1 || pending.containsKey(id)) return;
            String url = data.getString("url");
            String method = data.getString("method");
            if (pending.size() >= MAX_PENDING || !XboxRequestPolicy.allows(url, method)) {
                respond(reply, id, 0, "");
                return;
            }
            JSONObject headers = data.getJSONObject("headers");
            String body = data.isNull("body") ? null : data.getString("body");
            FutureTask<Void> task = new FutureTask<>(() -> {
                Response response;
                try {
                    response = request(url, method, headers, body);
                } catch (IOException | JSONException | RuntimeException error) {
                    response = new Response(0, "");
                }
                Response result = response;
                main.post(() -> {
                    if (!closed && pending.remove(id) != null) respond(reply, id, result.status, result.body);
                });
                return null;
            });
            pending.put(id, task);
            try {
                worker.execute(task);
            } catch (RejectedExecutionException error) {
                pending.remove(id);
                respond(reply, id, 0, "");
            }
        } catch (JSONException ignored) {
            // Invalid messages have no reliable reply identifier.
        }
    }

    private static Response request(String url, String method, JSONObject headers, String body)
        throws IOException, JSONException {
        if (body != null && !"POST".equals(method)) throw new IOException();
        if ("https://xccs.xboxlive.com/commands".equals(url) && !allowsWake(body)) throw new IOException();
        HttpsURLConnection connection = (HttpsURLConnection) new URL(url).openConnection();
        try {
            connection.setRequestMethod(method);
            connection.setInstanceFollowRedirects(false);
            connection.setUseCaches(false);
            connection.setConnectTimeout(10000);
            connection.setReadTimeout(15000);
            if (headers.length() > 16) throw new IOException();
            Iterator<String> names = headers.keys();
            while (names.hasNext()) {
                String name = names.next();
                String value = headers.getString(name);
                if (!XboxRequestPolicy.allowsHeader(name, value)) throw new IOException();
                connection.setRequestProperty(name, value);
            }
            if (body != null) {
                byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
                if (bytes.length > MAX_REQUEST) throw new IOException();
                connection.setDoOutput(true);
                connection.setFixedLengthStreamingMode(bytes.length);
                try (OutputStream stream = connection.getOutputStream()) {
                    stream.write(bytes);
                }
            }
            int status = connection.getResponseCode();
            if (status < 200 || (status >= 300 && status < 400) || status > 599) throw new IOException();
            if (status == 204 || status == 205) return new Response(status, "");
            try (InputStream stream = status < 300 ? connection.getInputStream() : connection.getErrorStream()) {
                if (stream == null) return new Response(status, "");
                ByteArrayOutputStream bytes = new ByteArrayOutputStream();
                byte[] buffer = new byte[8192];
                long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(15);
                int count;
                while ((count = stream.read(buffer)) != -1) {
                    if (Thread.currentThread().isInterrupted() || System.nanoTime() > deadline ||
                        bytes.size() + count > MAX_RESPONSE) throw new IOException();
                    bytes.write(buffer, 0, count);
                }
                return new Response(status, bytes.toString(StandardCharsets.UTF_8.name()));
            }
        } finally {
            connection.disconnect();
        }
    }

    private static boolean allowsWake(String body) throws JSONException {
        if (body == null || body.length() > 512) return false;
        JSONObject command = new JSONObject(body);
        var parameters = command.optJSONArray("parameters");
        return command.length() == 7 && "Xbox".equals(command.optString("destination"))
            && "Power".equals(command.optString("type")) && "WakeUp".equals(command.optString("command"))
            && "com.microsoft.smartglass".equals(command.optString("sourceId"))
            && command.opt("linkedXboxId") instanceof String id && id.matches("[A-Za-z0-9._:-]{1,128}")
            && command.optString("sessionId").matches("[0-9a-fA-F]{8}-(?:[0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}")
            && parameters != null && parameters.length() == 0;
    }

    private static void respond(JavaScriptReplyProxy reply, long id, int status, String body) {
        try {
            reply.postMessage(new JSONObject().put("id", id).put("status", status).put("body", body).toString());
        } catch (JSONException | IllegalStateException ignored) {
            // The renderer may have been replaced before the request finished.
        }
    }

    @Override public void close() {
        closed = true;
        try { WebViewCompat.removeWebMessageListener(web, NAME); }
        catch (IllegalStateException ignored) { /* The renderer may already be gone. */ }
        for (FutureTask<Void> task : pending.values()) task.cancel(true);
        pending.clear();
        worker.shutdownNow();
        main.removeCallbacksAndMessages(null);
    }

    private static final class Response {
        final int status;
        final String body;
        Response(int status, String body) { this.status = status; this.body = body; }
    }
}
