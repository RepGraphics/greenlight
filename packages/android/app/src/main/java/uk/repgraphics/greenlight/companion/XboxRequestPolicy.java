package uk.repgraphics.greenlight.companion;

import java.net.URI;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/** Only the upstream routes used by the bundled sign-in, catalog and player. */
final class XboxRequestPolicy {
    private static final Set<String> OFFERINGS = entries("xhome", "xgpuweb", "xgpuwebf2p");
    private static final Pattern STREAM_HOST = Pattern.compile(
        "[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\\.core)?\\.gssv-play-prod(?:xhome|z)?\\.xboxlive\\.com");
    private static final Pattern ACHIEVEMENTS = Pattern.compile(
        "/users/xuid\\([0-9]{1,20}\\)/(?:history/titles|achievements)");
    private static final Pattern TITLE_ART = Pattern.compile(
        "/users/xuid\\([0-9]{1,20}\\)/titles/titlehistory/decoration/image");
    private static final Pattern SESSION = Pattern.compile(
        "/v5/sessions/(home|cloud)/([A-Za-z0-9][A-Za-z0-9_-]{0,159})(?:/(state|sdp|ice|connect|keepalive))?");
    private static final Set<String> HEADERS = entries(
        "accept", "accept-language", "authorization", "content-type", "origin", "referer",
        "x-xbl-contract-version", "skillplatform", "x-gssv-client", "x-ms-device-info",
        "ms-cv", "calling-app-name", "calling-app-version");
    private static final Set<String> IMAGE_HOSTS = entries(
        "store-images.s-microsoft.com", "store-images.microsoft.com", "images-eds-ssl.xboxlive.com",
        "images-eds.xboxlive.com", "avatar-ssl.xboxlive.com");

    private XboxRequestPolicy() {}

    private static Set<String> entries(String... values) {
        return new HashSet<>(Arrays.asList(values));
    }

    static boolean allowsHeader(String name, String value) {
        return HEADERS.contains(name.toLowerCase(Locale.ROOT)) && value.length() <= 32768
            && value.chars().noneMatch(character -> character < 32 || character == 127);
    }

    private static URI https(String url) {
        try {
            URI uri = URI.create(url);
            return "https".equals(uri.getScheme()) && uri.getHost() != null && uri.getPort() == -1
                && uri.getRawUserInfo() == null && uri.getRawFragment() == null ? uri : null;
        } catch (IllegalArgumentException error) {
            return null;
        }
    }

    static boolean allowsArtwork(String url) {
        if (url == null || url.length() > 2048) return false;
        URI uri = https(url);
        return uri != null && IMAGE_HOSTS.contains(uri.getHost().toLowerCase(Locale.ROOT));
    }

    static String artworkSources() {
        return IMAGE_HOSTS.stream().sorted().map(host -> "https://" + host).collect(Collectors.joining(" "));
    }

    static boolean allows(String url, String method) {
        // A pagination cursor can expand when encoded into the query string.
        if (url == null || url.length() > 16384) return false;
        URI uri = https(url);
        if (uri == null) return false;
        String host = uri.getHost();
        String path = uri.getRawPath();
        boolean get = "GET".equals(method);
        boolean post = "POST".equals(method);
        String query = uri.getRawQuery();
        switch (host) {
            case "login.microsoftonline.com":
                return post && query == null && (path.equals("/consumers/oauth2/v2.0/devicecode")
                    || path.equals("/consumers/oauth2/v2.0/token"));
            case "login.live.com":
                return post && query == null && path.equals("/oauth20_token.srf");
            case "user.auth.xboxlive.com":
                return post && query == null && path.equals("/user/authenticate");
            case "xsts.auth.xboxlive.com":
                return post && query == null && path.equals("/xsts/authorize");
            case "profile.xboxlive.com":
                return get && path.equals("/users/me/profile/settings");
            case "peoplehub.xboxlive.com":
                return get && query == null && path.equals("/users/me/people/social/decoration/preferredcolor,detail,multiplayersummary,presencedetail");
            case "xccs.xboxlive.com":
                return get && path.equals("/lists/devices") || post && "https://xccs.xboxlive.com/commands".equals(url);
            case "achievements.xboxlive.com":
                return get && ACHIEVEMENTS.matcher(path).matches();
            case "titlehub.xboxlive.com":
                return get && query == null && TITLE_ART.matcher(path).matches();
            case "catalog.gamepass.com":
                return (get && path.equals("/sigls/v2")) || (post && path.equals("/v3/products"));
            default:
                break;
        }

        if (host.equals("weu.core.gssv-play-prod.xboxlive.com") && get
            && (path.equals("/v2/titles") || path.equals("/v2/titles/mru"))) return true;
        if (query != null || !STREAM_HOST.matcher(host).matches()) return false;
        if (path.equals("/v2/login/user")) {
            return post && OFFERINGS.stream().anyMatch(offering -> host.equals(offering + ".gssv-play-prod.xboxlive.com"));
        }
        if (path.equals("/v5/sessions/home/play") || path.equals("/v5/sessions/cloud/play")) return post;
        var session = SESSION.matcher(path);
        if (!session.matches() || session.group(2).equalsIgnoreCase("play") || session.group(2).equalsIgnoreCase("active")) return false;
        String operation = session.group(3);
        if (operation == null) return "DELETE".equals(method);
        return switch (operation) {
            case "state" -> get;
            case "sdp", "ice" -> get || post;
            case "connect", "keepalive" -> post;
            default -> false;
        };
    }
}
