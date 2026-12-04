package uk.repgraphics.greenlight.companion;

/** Never send desktop credentials in the independent V3 web mode. */
public enum ConnectionMode {
    DESKTOP_COMPANION, PRIVATE_V3, STANDALONE;

    public static final String MICROSOFT_DEVICE_LOGIN = "https://microsoft.com/devicelogin";

    public boolean acceptsCredential(String credential) {
        return this == DESKTOP_COMPANION
            ? credential != null && credential.matches("[a-fA-F0-9]{64}")
            : credential == null || credential.isEmpty();
    }

    public boolean allowsChallenge(OriginPolicy origin, String host, String realm) {
        return this == DESKTOP_COMPANION && origin != null && origin.allowsChallenge(host, realm);
    }

    public String landingPage(OriginPolicy origin) {
        return origin.home() + switch (this) {
            case DESKTOP_COMPANION -> "";
            case PRIVATE_V3 -> "home/";
            case STANDALONE -> "app/";
        };
    }
}
