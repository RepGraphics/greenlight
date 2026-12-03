package uk.repgraphics.greenlight.companion;

public final class XboxRequestPolicyTest {
    private static int example;

    private static void check(boolean value) {
        example++;
        if (!value) throw new AssertionError("Xbox request policy example " + example);
    }

    public static void main(String[] args) {
        check(XboxRequestPolicy.allows("https://login.microsoftonline.com/consumers/oauth2/v2.0/devicecode", "POST"));
        check(XboxRequestPolicy.allows("https://xhome.gssv-play-prod.xboxlive.com/v2/login/user", "POST"));
        check(XboxRequestPolicy.allows("https://eastus.core.gssv-play-prod.xboxlive.com/v5/sessions/cloud/id-1/ice", "GET"));
        check(XboxRequestPolicy.allows("https://uks.gssv-play-prodxhome.xboxlive.com/v5/sessions/home/id-1", "DELETE"));
        check(XboxRequestPolicy.allows("https://catalog.gamepass.com/v3/products?market=GB", "POST"));
        check(XboxRequestPolicy.allows("https://achievements.xboxlive.com/users/xuid(1234)/history/titles?maxItems=50", "GET"));
        check(XboxRequestPolicy.allows("https://achievements.xboxlive.com/users/xuid(1234)/achievements?titleid=123", "GET"));
        check(!XboxRequestPolicy.allows("https://achievements.xboxlive.com/users/xuid(1234)/achievements", "POST"));
        check(!XboxRequestPolicy.allows("https://achievements.xboxlive.com/users/xuid(invalid)/history/titles", "GET"));
        String titleArt = "https://titlehub.xboxlive.com/users/xuid(1234)/titles/titlehistory/decoration/image";
        check(XboxRequestPolicy.allows(titleArt, "GET"));
        check(!XboxRequestPolicy.allows(titleArt, "POST"));
        check(!XboxRequestPolicy.allows(titleArt + "?unknown=1", "GET"));
        check(XboxRequestPolicy.allows("https://xccs.xboxlive.com/commands", "POST"));
        check(!XboxRequestPolicy.allows("https://xccs.xboxlive.com/commands", "GET"));
        check(!XboxRequestPolicy.allows("https://xccs.xboxlive.com/commands?mode=all", "POST"));
        check(!XboxRequestPolicy.allows("https://xccs.xboxlive.com:/commands", "POST"));
        check(!XboxRequestPolicy.allows("https://xccs.xboxlive.com/commands/power", "POST"));
        check(!XboxRequestPolicy.allows("https://xsts.auth.xboxlive.com.evil.test/xsts/authorize", "POST"));
        check(!XboxRequestPolicy.allows("https://user@xsts.auth.xboxlive.com/xsts/authorize", "POST"));
        check(!XboxRequestPolicy.allows("https://xsts.auth.xboxlive.com:444/xsts/authorize", "POST"));
        check(!XboxRequestPolicy.allows("https://xsts.auth.xboxlive.com/xsts/authorize", "GET"));
        check(!XboxRequestPolicy.allows("https://eastus.gssv-play-prod.xboxlive.com/v5/sessions/cloud/id%2fother/ice", "POST"));
        check(!XboxRequestPolicy.allows("https://eastus.gssv-play-prod.xboxlive.com/v5/sessions/cloud/active", "DELETE"));
        check(!XboxRequestPolicy.allows("https://appassets.androidplatform.net/trpc", "POST"));
        check(XboxRequestPolicy.allowsHeader("Authorization", "Bearer token"));
        check(!XboxRequestPolicy.allowsHeader("Authorization", "Bearer token\r\nHost: evil.test"));
        check(!XboxRequestPolicy.allowsHeader("Cookie", "private=value"));
        check(XboxRequestPolicy.allowsArtwork("https://store-images.s-microsoft.com/example.jpg"));
        check(XboxRequestPolicy.allowsArtwork("https://store-images.microsoft.com/image/example?width=200"));
        check(XboxRequestPolicy.allowsArtwork("https://STORE-IMAGES.MICROSOFT.COM/image/example"));
        check(!XboxRequestPolicy.allowsArtwork("http://store-images.microsoft.com/image/example"));
        check(!XboxRequestPolicy.allowsArtwork("https://store-images.microsoft.com:444/image/example"));
        check(!XboxRequestPolicy.allowsArtwork("https://user@store-images.microsoft.com/image/example"));
        check(!XboxRequestPolicy.allowsArtwork(null));
        check(!XboxRequestPolicy.allowsArtwork("https://store-images.s-microsoft.com.evil.test/example.jpg"));
        for (String source : XboxRequestPolicy.artworkSources().split(" ")) {
            check(XboxRequestPolicy.allowsArtwork(source + "/image/example"));
        }
        check(XboxRequestPolicy.artworkSources().contains("https://store-images.microsoft.com "));
    }
}
