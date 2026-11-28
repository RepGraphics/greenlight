package uk.repgraphics.greenlight.companion;

final class ExportPolicy {
    static final int CHUNK_BYTES = 256 * 1024;
    static final int MAX_MESSAGE = ((CHUNK_BYTES + 2) / 3) * 4 + 1024;

    private ExportPolicy() {}

    static boolean permits(String name, String mime, long bytes) {
        if (name == null || mime == null || bytes < 1) return false;
        return switch (mime) {
            case "image/png" -> bytes <= 32L * 1024 * 1024
                && name.matches("greenlight-[A-Za-z0-9-]{1,60}\\.png");
            case "video/webm" -> bytes <= 128L * 1024 * 1024
                && name.matches("greenlight-clip-[A-Za-z0-9-]{1,60}\\.webm");
            case "application/json" -> bytes <= 2L * 1024 * 1024
                && ("greenlight-v3-settings.json".equals(name) || "greenlight-web-diagnostics.json".equals(name));
            default -> false;
        };
    }
}
