package uk.repgraphics.greenlight.companion;

import java.util.regex.Pattern;

final class ExportPolicy {
    static final int CHUNK_BYTES = 256 * 1024;
    static final int MAX_MESSAGE = ((CHUNK_BYTES + 2) / 3) * 4 + 1024;
    private static final Pattern INVALID_NAME = Pattern.compile("[\\\\/:*?\"<>|\\p{Cntrl}]|^\\.+$");
    private static final Pattern DEVICE_NAME = Pattern.compile("(?i)^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\\.|$)");

    private ExportPolicy() {}

    static boolean permits(String name, String mime, long bytes) {
        if (name == null || mime == null || bytes < 1) return false;
        return switch (mime) {
            case "image/png" -> bytes <= 32L * 1024 * 1024
                && captureName(name, ".png");
            case "video/webm" -> bytes <= 128L * 1024 * 1024
                && captureName(name, ".webm");
            case "application/json" -> bytes <= 2L * 1024 * 1024
                && ("streamcloud-v3-settings.json".equals(name) || "streamcloud-v3-diagnostics.json".equals(name)
                    || "greenlight-v3-settings.json".equals(name) || "greenlight-web-diagnostics.json".equals(name));
            case "text/plain" -> bytes <= 65536 && "streamcloud-remote-play-check.txt".equals(name);
            case "text/csv" -> bytes <= 65536
                && ("streamcloud-session-history.csv".equals(name) || "greenlight-session-history.csv".equals(name));
            default -> false;
        };
    }

    private static boolean captureName(String name, String extension) {
        if (!name.endsWith(extension)) return false;
        String base = name.substring(0, name.length() - extension.length());
        return !base.trim().isEmpty() && base.length() <= 80
            && !INVALID_NAME.matcher(base).find() && !DEVICE_NAME.matcher(base).find();
    }
}
