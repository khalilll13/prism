package tn.esprit.prism.auth;

import java.util.Map;

import org.springframework.stereotype.Component;

import tn.esprit.prism.common.Db;

/** Reads accounts in the shape the front end expects (never the password hash). */
@Component
public class Users {

    public static final String PUBLIC_COLUMNS = "id, email, role, first_name, last_name, title, specialty, practice_name, "
            + "practice_address, signature_data_url, active, must_change_password, preferences_json, created_at";

    private final Db db;

    public Users(Db db) {
        this.db = db;
    }

    public Map<String, Object> byId(String id) {
        return db.one("SELECT " + PUBLIC_COLUMNS + " FROM users WHERE id = ?", id);
    }

    public static String fullName(Map<String, Object> user) {
        String title = (String) user.getOrDefault("title", "");
        return ((title == null || title.isBlank() ? "" : title + " ") + user.get("firstName") + " " + user.get("lastName")).trim();
    }
}
