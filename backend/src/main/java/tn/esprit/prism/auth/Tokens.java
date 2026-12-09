package tn.esprit.prism.auth;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.Map;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import tn.esprit.prism.common.ApiException;
import tn.esprit.prism.common.Json;

/**
 * JSON Web Tokens signed with HMAC-SHA256.
 *
 * Access token: {sub: user id, sid: session id, role, iat, exp}, valid 15 minutes.
 * Refresh token: a random value; only its SHA-256 is stored with the session, and it changes at each refresh.
 */
@Component
public class Tokens {

    public static final long ACCESS_MINUTES = 15;
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final Base64.Encoder URL = Base64.getUrlEncoder().withoutPadding();

    private final byte[] secret;
    private final Json json;

    public Tokens(@Value("${prism.jwt.secret}") String secret, Json json) {
        if (secret.length() < 32) {
            throw new IllegalStateException("prism.jwt.secret must be at least 32 characters");
        }
        this.secret = secret.getBytes(StandardCharsets.UTF_8);
        this.json = json;
    }

    public record Access(String token, Instant expiresAt) {
    }

    public record Claims(String userId, String sessionId, String role) {
    }

    public Access access(String userId, String sessionId, String role) {
        Instant now = Instant.now();
        Instant expires = now.plusSeconds(ACCESS_MINUTES * 60);
        Map<String, Object> claims = new LinkedHashMap<>();
        claims.put("sub", userId);
        claims.put("sid", sessionId);
        claims.put("role", role);
        claims.put("iat", now.getEpochSecond());
        claims.put("exp", expires.getEpochSecond());
        String header = URL.encodeToString("{\"alg\":\"HS256\",\"typ\":\"JWT\"}".getBytes(StandardCharsets.UTF_8));
        String body = URL.encodeToString(json.write(claims).getBytes(StandardCharsets.UTF_8));
        return new Access(header + "." + body + "." + sign(header + "." + body), expires);
    }

    /** The claims of a valid token; an error with code token_expired or unauthenticated otherwise. */
    public Claims check(String token) {
        String[] parts = token.split("\\.");
        if (parts.length != 3 || !MessageDigest.isEqual(
                sign(parts[0] + "." + parts[1]).getBytes(StandardCharsets.UTF_8), parts[2].getBytes(StandardCharsets.UTF_8))) {
            throw new ApiException(401, "unauthenticated", "Please sign in.");
        }
        Map<String, Object> claims = json.parseObject(new String(Base64.getUrlDecoder().decode(parts[1]), StandardCharsets.UTF_8));
        long expires = ((Number) claims.get("exp")).longValue();
        if (Instant.now().getEpochSecond() >= expires) {
            throw new ApiException(401, "token_expired", "Your session token has expired.");
        }
        return new Claims((String) claims.get("sub"), (String) claims.get("sid"), (String) claims.get("role"));
    }

    public static String newRefreshToken() {
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        return URL.encodeToString(bytes);
    }

    public static String sha256(String text) {
        try {
            return URL.encodeToString(MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception error) {
            throw new IllegalStateException(error);
        }
    }

    private String sign(String data) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret, "HmacSHA256"));
            return URL.encodeToString(mac.doFinal(data.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception error) {
            throw new IllegalStateException(error);
        }
    }
}
