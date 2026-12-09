package tn.esprit.prism.auth;

import java.util.Map;

import jakarta.servlet.http.HttpServletRequest;
import tn.esprit.prism.common.ApiException;

/**
 * Who is calling: the signed-in user and their session, set by {@link AuthFilter}.
 * Controllers call Current.gp(request), Current.admin(request) or Current.any(request).
 */
public record Current(Map<String, Object> user, String sessionId) {

    static final String ATTRIBUTE = "prism.current";

    public String id() {
        return (String) user.get("id");
    }

    public String role() {
        return (String) user.get("role");
    }

    public static Current any(HttpServletRequest request) {
        Object current = request.getAttribute(ATTRIBUTE);
        if (current == null) {
            throw new ApiException(401, "unauthenticated", "Please sign in.");
        }
        return (Current) current;
    }

    public static Current gp(HttpServletRequest request) {
        Current current = any(request);
        if (!"gp".equals(current.role())) {
            throw new ApiException(403, "forbidden", "Only GP accounts can do this.");
        }
        return current;
    }

    public static Current admin(HttpServletRequest request) {
        Current current = any(request);
        if (!"admin".equals(current.role())) {
            throw new ApiException(403, "forbidden", "Only administrators can do this.");
        }
        return current;
    }
}
