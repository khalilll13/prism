package tn.esprit.prism.auth;

import java.io.IOException;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;

import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import tn.esprit.prism.common.ApiException;
import tn.esprit.prism.common.Db;
import tn.esprit.prism.common.Json;

/**
 * Checks the token on every /api call except sign-in and refresh.
 * The token must be valid, its session not signed out and its account active.
 * While a temporary password is not changed, only reading and the account pages work.
 */
@Component
public class AuthFilter extends OncePerRequestFilter {

    private final Tokens tokens;
    private final Users users;
    private final Db db;
    private final Json json;

    public AuthFilter(Tokens tokens, Users users, Db db, Json json) {
        this.tokens = tokens;
        this.users = users;
        this.db = db;
        this.json = json;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String path = request.getRequestURI();
        boolean open = !path.startsWith("/api/") || path.equals("/api/auth/login") || path.equals("/api/auth/refresh")
                || path.equals("/api/health") || "OPTIONS".equals(request.getMethod());
        if (!open) {
            try {
                request.setAttribute(Current.ATTRIBUTE, authenticate(request, path));
            } catch (ApiException error) {
                reject(response, error);
                return;
            }
        }
        chain.doFilter(request, response);
    }

    private Current authenticate(HttpServletRequest request, String path) {
        String header = request.getHeader("Authorization");
        if (header == null || !header.startsWith("Bearer ")) {
            throw new ApiException(401, "unauthenticated", "Please sign in.");
        }
        Tokens.Claims claims = tokens.check(header.substring(7));
        Map<String, Object> session = db.one("SELECT id, revoked_at FROM sessions WHERE id = ?", claims.sessionId());
        if (session == null || session.get("revokedAt") != null) {
            throw new ApiException(401, "session_revoked", "This session was signed out.");
        }
        Map<String, Object> user = users.byId(claims.userId());
        if (user == null || !Boolean.TRUE.equals(user.get("active"))) {
            throw new ApiException(401, "account_inactive", "This account is no longer active.");
        }
        boolean accountPage = path.startsWith("/api/auth/") || path.equals("/api/me");
        if (Boolean.TRUE.equals(user.get("mustChangePassword")) && !accountPage && !"GET".equals(request.getMethod())) {
            throw new ApiException(403, "password_change_required", "Please change your temporary password first.");
        }
        db.update("UPDATE sessions SET last_seen_at = ? WHERE id = ?", Instant.now(), claims.sessionId());
        return new Current(user, claims.sessionId());
    }

    private void reject(HttpServletResponse response, ApiException error) throws IOException {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("status", error.status());
        body.put("code", error.code());
        body.put("message", error.getMessage());
        response.setStatus(error.status());
        response.setContentType("application/json");
        response.setCharacterEncoding("UTF-8");
        response.getWriter().write(json.write(body));
    }
}
