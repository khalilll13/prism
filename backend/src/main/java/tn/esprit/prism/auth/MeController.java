package tn.esprit.prism.auth;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import jakarta.servlet.http.HttpServletRequest;
import tn.esprit.prism.common.Db;
import tn.esprit.prism.common.Ids;
import tn.esprit.prism.common.Json;

/** The signed-in user's own account: profile, preferences, login history and sessions. */
@RestController
@RequestMapping("/api/me")
public class MeController {

    private final Db db;
    private final Users users;
    private final Json json;

    public MeController(Db db, Users users, Json json) {
        this.db = db;
        this.users = users;
        this.json = json;
    }

    @GetMapping
    public Map<String, Object> me(HttpServletRequest request) {
        return Current.any(request).user();
    }

    @PutMapping
    @SuppressWarnings("unchecked")
    public Map<String, Object> update(@RequestBody Map<String, Object> body, HttpServletRequest request) {
        Current current = Current.any(request);
        String[][] editable = {{"firstName", "first_name"}, {"lastName", "last_name"}, {"specialty", "specialty"},
            {"practiceName", "practice_name"}, {"practiceAddress", "practice_address"}, {"signatureDataUrl", "signature_data_url"}};
        for (String[] field : editable) {
            if (body.containsKey(field[0])) {
                Object value = body.get(field[0]);
                db.update("UPDATE users SET " + field[1] + " = ? WHERE id = ?", value == null ? null : value.toString(), current.id());
            }
        }
        if (body.get("preferences") instanceof Map<?, ?> changes) {
            Map<String, Object> preferences = (Map<String, Object>) current.user().get("preferences");
            preferences.putAll((Map<String, Object>) changes);
            db.update("UPDATE users SET preferences_json = ? WHERE id = ?", json.write(preferences), current.id());
        }
        return users.byId(current.id());
    }

    @GetMapping("/login-history")
    public Map<String, Object> loginHistory(HttpServletRequest request,
                                            @RequestParam(required = false) String result,
                                            @RequestParam(required = false) String from,
                                            @RequestParam(required = false) String to,
                                            @RequestParam(required = false) Integer page,
                                            @RequestParam(required = false) Integer size) {
        Current current = Current.any(request);
        StringBuilder sql = new StringBuilder(AuthController.LOGIN_EVENT_SELECT + " WHERE user_id = ?");
        List<Object> args = new ArrayList<>(List.of(current.id()));
        if ("success".equals(result) || "failure".equals(result)) {
            sql.append(" AND success = ?");
            args.add("success".equals(result));
        }
        if (from != null && !from.isBlank()) {
            sql.append(" AND ts >= ?");
            args.add(Db.time(from));
        }
        if (to != null && !to.isBlank()) {
            sql.append(" AND ts < ?");
            args.add(Db.time(java.time.LocalDate.parse(to).plusDays(1).toString()));
        }
        sql.append(" ORDER BY ts DESC");
        List<Map<String, Object>> events = db.list(sql.toString(), args.toArray());
        for (Map<String, Object> event : events) {
            AuthController.event(event);
            event.put("current", current.sessionId().equals(event.get("sessionId")));
        }
        return Ids.page(events, page, size, 10);
    }

    @GetMapping("/sessions")
    public List<Map<String, Object>> sessions(HttpServletRequest request) {
        Current current = Current.any(request);
        List<Map<String, Object>> sessions = db.list("SELECT id, user_id, created_at, last_seen_at, ip, browser, device, location, revoked_at "
                + "FROM sessions WHERE user_id = ? AND revoked_at IS NULL ORDER BY last_seen_at DESC", current.id());
        sessions.forEach(s -> s.put("current", current.sessionId().equals(s.get("id"))));
        return sessions;
    }

    @DeleteMapping("/sessions/others")
    public Map<String, Object> signOutOthers(HttpServletRequest request) {
        Current current = Current.any(request);
        int count = db.update("UPDATE sessions SET revoked_at = ?, refresh_hash = NULL WHERE user_id = ? AND id <> ? AND revoked_at IS NULL",
                Instant.now(), current.id(), current.sessionId());
        return Map.of("signedOut", count);
    }
}
