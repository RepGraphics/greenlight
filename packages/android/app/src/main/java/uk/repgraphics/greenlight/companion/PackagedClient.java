package uk.repgraphics.greenlight.companion;

import android.content.res.AssetManager;
import android.webkit.WebResourceResponse;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.Collections;
import java.util.HashMap;
import java.util.Map;
import java.util.regex.Pattern;

final class PackagedClient {
    private static final Pattern PATH = Pattern.compile("/(?:[A-Za-z0-9_.~-]+/)*[A-Za-z0-9_.~-]*");
    private static final Pattern DOT_SEGMENT = Pattern.compile("/\\.\\.?(?:/|$)");
    private static final String CSP =
        "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; " +
        "img-src 'self' data: blob: https://store-images.s-microsoft.com https://images-eds-ssl.xboxlive.com " +
        "https://images-eds.xboxlive.com https://avatar-ssl.xboxlive.com; " +
        "font-src 'self'; media-src 'self' blob:; worker-src 'self' blob:; connect-src 'self' blob:; " +
        "base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
    private final AssetManager assets;

    PackagedClient(AssetManager assets) { this.assets = assets; }

    WebResourceResponse load(String path) {
        if (path == null || !PATH.matcher(path).matches() || DOT_SEGMENT.matcher(path).find()) {
            return blocked();
        }
        String name = path.substring(1);
        if (name.isEmpty() || name.endsWith("/")) name += "index.html";
        try {
            InputStream stream = assets.open(name);
            String type = mime(name);
            Map<String, String> headers = new HashMap<>();
            headers.put("Content-Security-Policy", CSP);
            headers.put("X-Content-Type-Options", "nosniff");
            headers.put("Referrer-Policy", "no-referrer");
            String encoding = type.startsWith("text/") || type.equals("application/javascript")
                || type.equals("application/json") ? "UTF-8" : null;
            return new WebResourceResponse(type, encoding, 200, "OK", headers, stream);
        } catch (IOException error) {
            return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
                Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
        }
    }

    static WebResourceResponse blocked() {
        return new WebResourceResponse("text/plain", "UTF-8", 403, "Blocked",
            Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
    }

    private static String mime(String name) {
        int dot = name.lastIndexOf('.');
        return switch (dot == -1 ? "" : name.substring(dot + 1)) {
            case "html" -> "text/html";
            case "css" -> "text/css";
            case "js" -> "application/javascript";
            case "json", "map" -> "application/json";
            case "txt" -> "text/plain";
            case "svg" -> "image/svg+xml";
            case "png" -> "image/png";
            case "ico" -> "image/x-icon";
            case "webp" -> "image/webp";
            case "woff2" -> "font/woff2";
            default -> "application/octet-stream";
        };
    }
}
