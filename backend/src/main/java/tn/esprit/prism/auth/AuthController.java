package tn.esprit.prism.auth;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import jakarta.servlet.http.HttpServletRequest;
import tn.esprit.prism.common.ApiException;
import tn.esprit.prism.common.Db;
import tn.esprit.prism.common.Ids;

/**
 * Sign in, sign out, refresh and change password.
 * Every sign-in attempt is written to the login history, including failures.
 * Five wrong passwords in a row lock the account for five minutes.
 */
@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private static final int MAX_FAILED = 5;
    private static final int LOCK_MINUTES = 5;

    private final Db db;
    private final Users users;
    private final Tokens tokens;

    public AuthController(Db db, Users users, Tokens tokens) {
        this.db = db;
        this.users = users;
        this.tokens = tokens;
    }

    @PostMapping("/login")
    public Map<String, Object> login(@RequestBody Map<String, Object> body, HttpServletRequest request) {
        String email = Ids.text(body.get("email")).toLowerCase();
        String password = body.get("password") == null ? "" : body.get("password").toString();
        if (email.isEmpty() || password.isEmpty()) {
            throw ApiException.invalid("Enter your email and password.");
        }
        Client client = Client.of(request);
        Map<String, Object> account = db.one("SELECT id, active, password_hash, failed_attempts, locked_until FROM users WHERE LOWER(email) = ?", email);
        if (account == null) {
            // the same message as a wrong password: the answer must not reveal which emails exist
            throw new ApiException(401, "invalid_credentials", "Email or password is incorrect.");
        }
        String userId = (String) account.get("id");
        Instant now = Instant.now();

        Object lockedUntil = account.get("lockedUntil");
        if (lockedUntil != null && Instant.parse((String) lockedUntil).isAfter(now)) {
            recordAttempt(userId, false, "locked", null, client);
            throw new ApiException(423, "account_locked", "Too many failed attempts. Sign-in is locked for a few minutes.",
                    Map.of("retryAt", lockedUntil));
        }
        if (!Boolean.TRUE.equals(account.get("active"))) {
            recordAttempt(userId, false, "deactivated", null, client);
            throw new ApiException(403, "account_deactivated", "This account is deactivated. Contact your administrator.");
        }
        if (!Passwords.matches(password, (String) account.get("passwordHash"))) {
            int failed = ((Number) account.get("failedAttempts")).intValue() + 1;
            recordAttempt(userId, false, "bad_password", null, client);
            if (failed >= MAX_FAILED) {
                Instant until = now.plusSeconds(LOCK_MINUTES * 60L);
                db.update("UPDATE users SET failed_attempts = 0, locked_until = ? WHERE id = ?", until, userId);
                throw new ApiException(423, "account_locked", "Too many failed attempts. Sign-in is locked for " + LOCK_MINUTES + " minutes.",
                        Map.of("retryAt", until.toString()));
            }
            db.update("UPDATE users SET failed_attempts = ?, locked_until = NULL WHERE id = ?", failed, userId);
            throw new ApiException(401, "invalid_credentials", "Email or password is incorrect.", Map.of("attemptsLeft", MAX_FAILED - failed));
        }

        // Success: the attempt before this one, to warn the user if it failed
        Map<String, Object> previous = db.one(LOGIN_EVENT_SELECT + " WHERE user_id = ? ORDER BY ts DESC LIMIT 1", userId);
        db.update("UPDATE users SET failed_attempts = 0, locked_until = NULL WHERE id = ?", userId);
        String sessionId = Ids.next("ses");
        String refresh = Tokens.newRefreshToken();
        db.update("INSERT INTO sessions (id, user_id, created_at, last_seen_at, ip, browser, device, location, refresh_hash) VALUES (?,?,?,?,?,?,?,?,?)",
                sessionId, userId, now, now, client.ip(), client.browser(), client.device(), client.location(), Tokens.sha256(refresh));
        recordAttempt(userId, true, null, sessionId, client);

        Map<String, Object> user = users.byId(userId);
        Map<String, Object> out = tokenResponse(user, sessionId, refresh);
        out.put("lastFailedAttempt", previous != null && !Boolean.TRUE.equals(previous.get("success")) ? event(previous) : null);
        return out;
    }

    @PostMapping("/refresh")
    public Map<String, Object> refresh(@RequestBody Map<String, Object> body) {
        String token = Ids.text(body.get("refreshToken"));
        Map<String, Object> session = token.isEmpty() ? null
                : db.one("SELECT id, user_id FROM sessions WHERE refresh_hash = ? AND revoked_at IS NULL", Tokens.sha256(token));
        Map<String, Object> user = session == null ? null : users.byId((String) session.get("userId"));
        if (user == null || !Boolean.TRUE.equals(user.get("active"))) {
            throw new ApiException(401, "session_revoked", "This session was signed out.");
        }
        String refresh = Tokens.newRefreshToken();   // a new refresh token each time
        db.update("UPDATE sessions SET refresh_hash = ?, last_seen_at = ? WHERE id = ?", Tokens.sha256(refresh), Instant.now(), session.get("id"));
        return tokenResponse(user, (String) session.get("id"), refresh);
    }

    @PostMapping("/logout")
    public ResponseEntity<Void> logout(HttpServletRequest request) {
        Current current = Current.any(request);
        db.update("UPDATE sessions SET revoked_at = ?, refresh_hash = NULL WHERE id = ?", Instant.now(), current.sessionId());
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/change-password")
    public Map<String, Object> changePassword(@RequestBody Map<String, Object> body, HttpServletRequest request) {
        Current current = Current.any(request);
        String oldPassword = body.get("currentPassword") == null ? "" : body.get("currentPassword").toString();
        String newPassword = body.get("newPassword") == null ? "" : body.get("newPassword").toString();
        Map<String, Object> account = db.one("SELECT password_hash FROM users WHERE id = ?", current.id());
        if (!Passwords.matches(oldPassword, (String) account.get("passwordHash"))) {
            throw new ApiException(400, "wrong_password", "Your current password is incorrect.");
        }
        if (newPassword.equals(oldPassword)) {
            throw new ApiException(400, "same_password", "Choose a password different from the current one.");
        }
        if (!Passwords.strongEnough(newPassword)) {
            throw new ApiException(400, "weak_password", "Use at least 10 characters, with letters and numbers.");
        }
        Instant now = Instant.now();
        db.inTransaction(() -> {
            db.update("UPDATE users SET password_hash = ?, must_change_password = FALSE WHERE id = ?", Passwords.hash(newPassword), current.id());
            // changing the password signs out every other session
            db.update("UPDATE sessions SET revoked_at = ?, refresh_hash = NULL WHERE user_id = ? AND id <> ? AND revoked_at IS NULL",
                    now, current.id(), current.sessionId());
            return null;
        });
        return users.byId(current.id());
    }

    // ---------- helpers ----------

    static final String LOGIN_EVENT_SELECT = "SELECT id, user_id, ts, success, failure_reason, ip, user_agent, browser, device, "
            + "location, session_id FROM login_events";

    /** A login_events row as the front end names it: ts -> timestamp. */
    static Map<String, Object> event(Map<String, Object> row) {
        row.put("timestamp", row.remove("ts"));
        return row;
    }

    private void recordAttempt(String userId, boolean success, String reason, String sessionId, Client client) {
        db.update("INSERT INTO login_events (id, user_id, ts, success, failure_reason, ip, user_agent, browser, device, location, session_id) "
                + "VALUES (?,?,?,?,?,?,?,?,?,?,?)", Ids.next("le"), userId, Instant.now(), success, reason, client.ip(),
                client.userAgent(), client.browser(), client.device(), client.location(), sessionId);
    }

    private Map<String, Object> tokenResponse(Map<String, Object> user, String sessionId, String refresh) {
        Tokens.Access access = tokens.access((String) user.get("id"), sessionId, (String) user.get("role"));
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("accessToken", access.token());
        out.put("refreshToken", refresh);
        out.put("expiresAt", access.expiresAt().toString());
        out.put("user", user);
        return out;
    }
}
