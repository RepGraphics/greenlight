package uk.repgraphics.greenlight.companion;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.provider.DocumentsContract;
import android.util.Base64;
import android.webkit.WebView;

import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebMessageCompat;
import androidx.webkit.WebViewCompat;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.util.Collections;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Saves only renderer-created files from the installed standalone client. */
final class FileExport implements AutoCloseable {
    static final int CREATE_DOCUMENT = 411;
    private static final String BRIDGE = "greenlightExport";
    private static final String TEMP_PREFIX = "greenlight-export-";
    private final Activity activity;
    private final WebView web;
    private final OriginPolicy origin;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private Job job;
    private boolean closed;

    private static final class Job {
        final String id;
        final String name;
        final String mime;
        final int size;
        final File file;
        final JavaScriptReplyProxy reply;
        volatile boolean cancelled;
        int written;
        boolean busy;
        boolean choosing;

        Job(String id, String name, String mime, int size, File file, JavaScriptReplyProxy reply) {
            this.id = id;
            this.name = name;
            this.mime = mime;
            this.size = size;
            this.file = file;
            this.reply = reply;
        }
    }

    FileExport(Activity activity, WebView web, OriginPolicy origin) {
        this.activity = activity;
        this.web = web;
        this.origin = origin;
        WebViewCompat.addWebMessageListener(web, BRIDGE, Collections.singleton(XboxTransport.ORIGIN),
            (view, message, source, isMainFrame, reply) -> {
                if (!closed && view == web && isMainFrame && "https".equals(source.getScheme())
                    && "appassets.androidplatform.net".equals(source.getAuthority())
                    && origin.allows(web.getUrl()) && message.getType() == WebMessageCompat.TYPE_STRING) {
                    receive(message.getData(), reply);
                }
            });
    }

    private void receive(String raw, JavaScriptReplyProxy reply) {
        if (raw == null || raw.length() > ExportPolicy.MAX_MESSAGE) return;
        try {
            JSONObject data = new JSONObject(raw);
            String id = data.getString("id");
            if (!id.matches("[a-f0-9-]{36}")) return;
            String action = data.getString("action");
            if ("begin".equals(action)) {
                begin(data, id, reply);
                return;
            }
            Job current = job;
            if (current == null || !id.equals(current.id)) {
                send(reply, id, "failed");
                return;
            }
            if ("cancel".equals(action)) {
                // Hold the request slot until the picker returns its result.
                if (current.choosing) current.cancelled = true;
                else finish(current, "cancelled");
                return;
            }
            if (current.busy || current.choosing) return;
            switch (action) {
                case "chunk" -> append(current, data.getInt("offset"), data.getString("base64"));
                case "save" -> chooseFile(current);
                default -> finish(current, "failed");
            }
        } catch (JSONException ignored) {
            // A malformed message is never written to disk.
        }
    }

    private void begin(JSONObject data, String id, JavaScriptReplyProxy reply) throws JSONException {
        String name = data.getString("name");
        String mime = data.getString("mime");
        long size = data.getLong("size");
        if (job != null || !activity.hasWindowFocus() || !ExportPolicy.permits(name, mime, size)) {
            send(reply, id, "failed");
            return;
        }
        File cache = activity.getCacheDir();
        job = new Job(id, name, mime, (int) size, new File(cache, TEMP_PREFIX + UUID.randomUUID()), reply);
        io.execute(() -> {
            long expired = System.currentTimeMillis() - 24L * 60 * 60 * 1000;
            File[] stale = cache.listFiles((dir, filename) -> filename.startsWith(TEMP_PREFIX));
            if (stale != null) for (File file : stale) {
                if (file.lastModified() < expired) file.delete();
            }
        });
        send(reply, id, "ready");
    }

    private void append(Job current, int offset, String data) {
        int remaining = current.size - current.written;
        if (offset != current.written || remaining <= 0 || data.isEmpty()) {
            finish(current, "failed");
            return;
        }
        current.busy = true;
        io.execute(() -> {
            int count = 0;
            try {
                byte[] bytes = Base64.decode(data, Base64.DEFAULT);
                if (!current.cancelled && bytes.length > 0
                    && bytes.length <= Math.min(remaining, ExportPolicy.CHUNK_BYTES)) {
                    try (FileOutputStream stream = new FileOutputStream(current.file, true)) {
                        stream.write(bytes);
                    }
                    count = bytes.length;
                }
            } catch (IOException | RuntimeException ignored) { }
            int appended = count;
            main.post(() -> {
                if (job != current) return;
                current.busy = false;
                if (appended == 0) finish(current, "failed");
                else {
                    current.written += appended;
                    send(current.reply, current.id, "ready");
                }
            });
        });
    }

    private void chooseFile(Job current) {
        if (current.written != current.size || !activity.hasWindowFocus()) {
            finish(current, "failed");
            return;
        }
        Intent save = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
            .setType(current.mime).putExtra(Intent.EXTRA_TITLE, current.name);
        current.choosing = true;
        try { activity.startActivityForResult(save, CREATE_DOCUMENT); }
        catch (RuntimeException error) { finish(current, "failed"); }
    }

    void documentSelected(int result, Intent data) {
        Uri selected = result == Activity.RESULT_OK && data != null ? data.getData() : null;
        Job current = job;
        if (current == null || !current.choosing || current.cancelled) {
            discardDocument(activity, selected);
            if (current != null && current.choosing) finish(current, "cancelled");
            return;
        }
        current.choosing = false;
        if (selected == null || !"content".equals(selected.getScheme())) {
            finish(current, result == Activity.RESULT_CANCELED ? "cancelled" : "failed");
            return;
        }
        current.busy = true;
        io.execute(() -> {
            boolean complete = copy(current, selected);
            if (!complete) deleteDocument(activity, selected);
            main.post(() -> {
                if (job == current) finish(current, complete ? "saved" : "failed");
            });
        });
    }

    private boolean copy(Job current, Uri selected) {
        int written = 0;
        try (FileInputStream source = new FileInputStream(current.file);
            OutputStream destination = activity.getContentResolver().openOutputStream(selected, "wt")) {
            if (destination == null) return false;
            byte[] buffer = new byte[32 * 1024];
            int count;
            while (!current.cancelled && (count = source.read(buffer)) != -1) {
                destination.write(buffer, 0, count);
                written += count;
            }
        } catch (IOException | RuntimeException error) {
            return false;
        }
        return !current.cancelled && written == current.size;
    }

    static void discardDocument(Activity activity, Uri uri) {
        if (uri != null && "content".equals(uri.getScheme())) {
            new Thread(() -> deleteDocument(activity, uri), "greenlight-export-cleanup").start();
        }
    }

    private static void deleteDocument(Activity activity, Uri uri) {
        try { DocumentsContract.deleteDocument(activity.getContentResolver(), uri); }
        catch (IOException | RuntimeException ignored) { }
    }

    private void finish(Job current, String state) {
        job = null;
        current.cancelled = true;
        io.execute(current.file::delete);
        send(current.reply, current.id, state);
    }

    private static void send(JavaScriptReplyProxy reply, String id, String state) {
        try { reply.postMessage(new JSONObject().put("id", id).put("state", state).toString()); }
        catch (JSONException | IllegalStateException ignored) { }
    }

    @Override public void close() {
        closed = true;
        try { WebViewCompat.removeWebMessageListener(web, BRIDGE); }
        catch (IllegalStateException ignored) { }
        if (job != null) finish(job, "cancelled");
        io.shutdown();
    }
}
