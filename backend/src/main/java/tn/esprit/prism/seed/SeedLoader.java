package tn.esprit.prism.seed;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;

import tn.esprit.prism.auth.Passwords;
import tn.esprit.prism.common.Db;
import tn.esprit.prism.common.Ids;
import tn.esprit.prism.common.Json;
import tn.esprit.prism.visits.VisitController;
import tn.esprit.prism.visits.VisitValues;

/**
 * At start-up: creates the tables, and on an empty database loads the demo data (seed/seed.json).
 *
 * The demo data was made on one day (seededOn). All its dates are moved forward so that the demo
 * always looks current: the "today" visits are today. Dates of birth are not moved.
 * The screening results in it come from the real models (see tools/make_seed.py).
 * Every demo account's password is prism.demo-password.
 */
@Component
public class SeedLoader implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(SeedLoader.class);
    private static final Pattern DATE_TIME = Pattern.compile("\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(\\.\\d+)?Z");
    private static final Pattern DATE = Pattern.compile("\\d{4}-\\d{2}-\\d{2}");

    private final Db db;
    private final Json json;
    private final VisitValues values;
    private final VisitController visits;
    private final String demoPassword;
    private final ZoneId clinicZone;

    public SeedLoader(Db db, Json json, VisitValues values, VisitController visits,
                      @Value("${prism.demo-password}") String demoPassword,
                      @Value("${prism.clinic-time-zone}") String clinicZone) {
        this.db = db;
        this.json = json;
        this.values = values;
        this.visits = visits;
        this.demoPassword = demoPassword;
        this.clinicZone = ZoneId.of(clinicZone);
    }

    @Override
    public void run(ApplicationArguments args) throws IOException {
        db.runScript(read("schema.sql"));
        if (db.count("SELECT COUNT(*) FROM users") > 0) {
            log.info("Database already has data: demo data not loaded.");
            return;
        }
        Map<String, Object> seed = json.parseObject(read("seed/seed.json"));
        long days = ChronoUnit.DAYS.between(LocalDate.parse((String) seed.get("seededOn")), LocalDate.now(clinicZone));
        shift(seed, days);
        db.inTransaction(() -> {
            load(seed);
            return null;
        });
        log.info("Demo data loaded (dates moved forward by {} days).", days);
    }

    @SuppressWarnings("unchecked")
    private void load(Map<String, Object> seed) {
        String hash = Passwords.hash(demoPassword);
        for (Map<String, Object> u : list(seed, "users")) {
            db.update("INSERT INTO users (id, email, role, first_name, last_name, title, specialty, practice_name, practice_address, "
                    + "signature_data_url, active, must_change_password, preferences_json, password_hash, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                    u.get("id"), u.get("email"), u.get("role"), u.get("firstName"), u.get("lastName"), Ids.text(u.get("title")),
                    Ids.text(u.get("specialty")), Ids.text(u.get("practiceName")), Ids.text(u.get("practiceAddress")), u.get("signatureDataUrl"),
                    u.get("active"), u.get("mustChangePassword"), json.write(u.get("preferences")), hash, Db.time((String) u.get("createdAt")));
        }
        for (Map<String, Object> s : list(seed, "sessions")) {
            db.update("INSERT INTO sessions (id, user_id, created_at, last_seen_at, ip, browser, device, location, revoked_at) VALUES (?,?,?,?,?,?,?,?,?)",
                    s.get("id"), s.get("userId"), t(s, "createdAt"), t(s, "lastSeenAt"), Ids.text(s.get("ip")), Ids.text(s.get("browser")),
                    Ids.text(s.get("device")), s.get("location"), t(s, "revokedAt"));
        }
        for (Map<String, Object> e : list(seed, "loginEvents")) {
            db.update("INSERT INTO login_events (id, user_id, ts, success, failure_reason, ip, user_agent, browser, device, location, session_id) "
                    + "VALUES (?,?,?,?,?,?,?,?,?,?,?)", e.get("id"), e.get("userId"), t(e, "timestamp"), e.get("success"), e.get("failureReason"),
                    Ids.text(e.get("ip")), Ids.text(e.get("userAgent")), Ids.text(e.get("browser")), Ids.text(e.get("device")),
                    e.get("location"), e.get("sessionId"));
        }
        for (Map<String, Object> p : list(seed, "patients")) {
            db.update("INSERT INTO patients (id, gp_id, file_number, first_name, last_name, date_of_birth, sex, phone, email, address, allergies, "
                    + "family_history, notes, deleted, created_at, updated_at, last_opened_at, last_visit_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                    p.get("id"), p.get("gpId"), p.get("fileNumber"), p.get("firstName"), p.get("lastName"), Db.date((String) p.get("dateOfBirth")),
                    p.get("sex"), Ids.text(p.get("phone")), Ids.text(p.get("email")), Ids.text(p.get("address")), Ids.text(p.get("allergies")),
                    Ids.text(p.get("familyHistory")), Ids.text(p.get("notes")), Boolean.TRUE.equals(p.get("deleted")), t(p, "createdAt"),
                    t(p, "updatedAt"), t(p, "lastOpenedAt"), t(p, "lastVisitAt"));
        }
        for (Map<String, Object> v : list(seed, "visits")) {
            db.update("INSERT INTO visits (id, patient_id, gp_id, started_at, closed_at, status, updated_at) VALUES (?,?,?,?,?,?,?)",
                    v.get("id"), v.get("patientId"), v.get("gpId"), t(v, "startedAt"), t(v, "closedAt"), v.get("status"), t(v, "updatedAt"));
            values.save((String) v.get("id"), (Map<String, Object>) v.get("values"));
        }
        for (Map<String, Object> s : list(seed, "screenings")) {
            visits.insertScreening((String) s.get("id"), (String) s.get("visitId"), (String) s.get("patientId"), s, Instant.parse((String) s.get("createdAt")));
        }
        for (Map<String, Object> r : list(seed, "referrals")) {
            db.update("INSERT INTO referrals (id, patient_id, gp_id, screening_id, specialty, letter_text, status, created_at, updated_at, sent_at, answered_at) "
                    + "VALUES (?,?,?,?,?,?,?,?,?,?,?)", r.get("id"), r.get("patientId"), r.get("gpId"), r.get("screeningId"), r.get("specialty"),
                    r.get("letterText"), r.get("status"), t(r, "createdAt"), t(r, "updatedAt"), t(r, "sentAt"), t(r, "answeredAt"));
        }
        for (Map<String, Object> n : list(seed, "notes")) {
            db.update("INSERT INTO notes (id, patient_id, author_id, text, created_at, updated_at) VALUES (?,?,?,?,?,?)",
                    n.get("id"), n.get("patientId"), n.get("authorId"), n.get("text"), t(n, "createdAt"), t(n, "updatedAt"));
        }
        for (Map<String, Object> f : list(seed, "followUps")) {
            db.update("INSERT INTO follow_ups (id, patient_id, type, label, fields_json, due_date, done, created_at, screening_id) VALUES (?,?,?,?,?,?,?,?,?)",
                    f.get("id"), f.get("patientId"), f.get("type"), f.get("label"), json.write(f.get("fields")), Db.date((String) f.get("dueDate")),
                    Boolean.TRUE.equals(f.get("done")), t(f, "createdAt"), f.get("screeningId"));
        }
        Map<String, Object> counters = (Map<String, Object>) seed.get("counters");
        db.update("INSERT INTO counters (name, current_value) VALUES ('file_number', ?)", ((Number) counters.get("fileNumber")).longValue());
    }

    // ---------- helpers ----------

    /** Moves every date in the data forward by a number of days, except dates of birth. */
    @SuppressWarnings("unchecked")
    private static Object shift(Object node, long days) {
        if (node instanceof Map<?, ?> map) {
            Map<String, Object> m = (Map<String, Object>) map;
            for (Map.Entry<String, Object> entry : m.entrySet()) {
                if (!entry.getKey().equals("dateOfBirth") && !entry.getKey().equals("seededOn")) {
                    entry.setValue(shift(entry.getValue(), days));
                }
            }
            return m;
        }
        if (node instanceof List<?> list) {
            List<Object> l = (List<Object>) list;
            l.replaceAll(item -> shift(item, days));
            return l;
        }
        if (node instanceof String text) {
            if (DATE_TIME.matcher(text).matches()) {
                return Instant.parse(text).plus(days, ChronoUnit.DAYS).toString();
            }
            if (DATE.matcher(text).matches()) {
                return LocalDate.parse(text).plusDays(days).toString();
            }
        }
        return node;
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> list(Map<String, Object> seed, String key) {
        return (List<Map<String, Object>>) seed.getOrDefault(key, List.of());
    }

    private static java.sql.Timestamp t(Map<String, Object> row, String key) {
        return Db.time((String) row.get(key));
    }

    private static String read(String path) throws IOException {
        try (InputStream in = new ClassPathResource(path).getInputStream()) {
            return new String(in.readAllBytes(), StandardCharsets.UTF_8);
        }
    }
}
