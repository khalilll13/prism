package tn.esprit.prism.admin;

import java.security.SecureRandom;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import jakarta.servlet.http.HttpServletRequest;
import tn.esprit.prism.auth.Current;
import tn.esprit.prism.auth.Passwords;
import tn.esprit.prism.auth.Users;
import tn.esprit.prism.common.ApiException;
import tn.esprit.prism.common.Db;
import tn.esprit.prism.common.Ids;
import tn.esprit.prism.common.Json;

/** Accounts, for the administrator. No medical data here. */
@RestController
@RequestMapping("/api/admin/users")
public class AdminController {

    private static final SecureRandom RANDOM = new SecureRandom();
    private static final String[] WORDS = {"Lavender", "Paper", "Coral", "Plum", "Cream", "Fold"};

    private final Db db;
    private final Users users;
    private final Json json;

    public AdminController(Db db, Users users, Json json) {
        this.db = db;
        this.users = users;
        this.json = json;
    }

    @GetMapping
    public List<Map<String, Object>> list(HttpServletRequest request) {
        Current.admin(request);
        return db.list("SELECT u.id, u.email, u.role, u.first_name, u.last_name, u.title, u.practice_name, u.active, u.must_change_password, "
                + "u.created_at, (SELECT MAX(e.ts) FROM login_events e WHERE e.user_id = u.id AND e.success = TRUE) AS last_sign_in_at "
                + "FROM users u ORDER BY u.created_at");
    }

    /** Creates a GP account with a temporary password, to change at first sign-in. */
    @PostMapping
    public Map<String, Object> create(@RequestBody Map<String, Object> body, HttpServletRequest request) {
        Current.admin(request);
        String email = Ids.text(body.get("email")).toLowerCase();
        String first = Ids.text(body.get("firstName"));
        String last = Ids.text(body.get("lastName"));
        if (email.isEmpty() || first.isEmpty() || last.isEmpty()) {
            throw ApiException.invalid("Email, first name and last name are required.");
        }
        if (!email.matches("[^@\\s]+@[^@\\s]+\\.[^@\\s]+")) {
            throw ApiException.invalid("Enter a valid email address.");
        }
        if (db.one("SELECT id FROM users WHERE LOWER(email) = ?", email) != null) {
            throw new ApiException(409, "email_taken", "An account with this email already exists.");
        }
        String temporary = temporaryPassword();
        String id = Ids.next("u");
        Map<String, Object> preferences = Map.of("theme", "light", "glucoseUnit", "mg/dL", "creatinineUnit", "mg/dL", "dateFormat", "dd MMM yyyy");
        db.update("INSERT INTO users (id, email, role, first_name, last_name, title, specialty, practice_name, active, must_change_password, "
                + "preferences_json, password_hash, created_at) VALUES (?,?,'gp',?,?,'Dr.','General practice',?,TRUE,TRUE,?,?,?)",
                id, email, first, last, Ids.text(body.get("practiceName")), json.write(preferences), Passwords.hash(temporary), Instant.now());
        return result(id, temporary);
    }

    /** Activate or deactivate an account, or reset its password. */
    @PutMapping("/{id}")
    public Map<String, Object> update(@PathVariable String id, @RequestBody Map<String, Object> body, HttpServletRequest request) {
        Current admin = Current.admin(request);
        if (users.byId(id) == null) {
            throw ApiException.notFound("Account");
        }
        if (id.equals(admin.id()) && Boolean.FALSE.equals(body.get("active"))) {
            throw new ApiException(400, "self", "You cannot deactivate your own account.");
        }
        Instant now = Instant.now();
        String temporary = null;
        if (body.get("active") instanceof Boolean active) {
            db.update("UPDATE users SET active = ? WHERE id = ?", active, id);
            if (!active) {
                signOutEverywhere(id, now);
            }
        }
        if (Boolean.TRUE.equals(body.get("resetPassword"))) {
            temporary = temporaryPassword();
            db.update("UPDATE users SET password_hash = ?, must_change_password = TRUE, failed_attempts = 0, locked_until = NULL WHERE id = ?",
                    Passwords.hash(temporary), id);
            signOutEverywhere(id, now);
        }
        return result(id, temporary);
    }

    private void signOutEverywhere(String userId, Instant now) {
        db.update("UPDATE sessions SET revoked_at = ?, refresh_hash = NULL WHERE user_id = ? AND revoked_at IS NULL", now, userId);
    }

    private Map<String, Object> result(String id, String temporaryPassword) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("user", users.byId(id));
        out.put("temporaryPassword", temporaryPassword);   // shown once to the admin, never stored in clear
        return out;
    }

    private static String temporaryPassword() {
        String letters = "abcdefghjkmnpqrstuvwxyz";
        return WORDS[RANDOM.nextInt(WORDS.length)] + "-" + (1000 + RANDOM.nextInt(9000)) + "-"
                + letters.charAt(RANDOM.nextInt(letters.length())) + letters.charAt(RANDOM.nextInt(letters.length()))
                + letters.charAt(RANDOM.nextInt(letters.length()));
    }
}
