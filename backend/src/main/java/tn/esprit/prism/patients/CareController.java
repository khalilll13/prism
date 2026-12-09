package tn.esprit.prism.patients;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import jakarta.servlet.http.HttpServletRequest;
import tn.esprit.prism.auth.Current;
import tn.esprit.prism.common.ApiException;
import tn.esprit.prism.common.Db;
import tn.esprit.prism.common.Ids;
import tn.esprit.prism.common.Json;

/** What the GP does after a result: referral letters, notes in the file, tests and recalls to follow up. */
@RestController
@RequestMapping("/api")
public class CareController {

    private static final List<String> SPECIALTIES = List.of("cardiology", "endocrinology", "nephrology", "hepatology", "dermatology");
    private static final String REFERRAL_COLUMNS = "r.id, r.patient_id, r.gp_id, r.screening_id, r.specialty, r.letter_text, r.status, "
            + "r.created_at, r.updated_at, r.sent_at, r.answered_at, p.first_name, p.last_name, p.file_number AS patient_file_number";
    private static final String NOTE_COLUMNS = "id, patient_id, author_id, text, created_at, updated_at";
    private static final String FOLLOW_UP_COLUMNS = "id, patient_id, type, label, fields_json, due_date, done, created_at, screening_id";

    private final Db db;
    private final Json json;
    private final Patients patients;

    public CareController(Db db, Json json, Patients patients) {
        this.db = db;
        this.json = json;
        this.patients = patients;
    }

    // ---------- referrals ----------

    @GetMapping("/referrals")
    public Map<String, Object> referrals(HttpServletRequest request,
                                         @RequestParam(required = false) String status,
                                         @RequestParam(required = false) String q,
                                         @RequestParam(required = false) String patientId,
                                         @RequestParam(required = false) Integer page,
                                         @RequestParam(required = false) Integer size) {
        Current gp = Current.gp(request);
        StringBuilder sql = new StringBuilder("SELECT " + REFERRAL_COLUMNS + " FROM referrals r JOIN patients p ON p.id = r.patient_id WHERE r.gp_id = ?");
        List<Object> args = new ArrayList<>(List.of(gp.id()));
        if (status != null && !status.isBlank()) {
            sql.append(" AND r.status = ?");
            args.add(status);
        }
        if (patientId != null && !patientId.isBlank()) {
            sql.append(" AND r.patient_id = ?");
            args.add(patientId);
        }
        if (q != null && !q.isBlank()) {
            String like = "%" + q.trim().toLowerCase() + "%";
            sql.append(" AND (LOWER(CONCAT(p.first_name, ' ', p.last_name)) LIKE ? OR LOWER(p.file_number) LIKE ? OR r.specialty LIKE ?)");
            args.add(like);
            args.add(like);
            args.add(like);
        }
        sql.append(" ORDER BY r.created_at DESC");
        List<Map<String, Object>> rows = db.list(sql.toString(), args.toArray());
        rows.forEach(CareController::name);
        return Ids.page(rows, page, size, 10);
    }

    @PostMapping("/referrals")
    public Map<String, Object> createReferral(@RequestBody Map<String, Object> body, HttpServletRequest request) {
        Current gp = Current.gp(request);
        String patientId = Ids.text(body.get("patientId"));
        patients.own(gp.id(), patientId);
        String specialty = Ids.text(body.get("specialty"));
        if (!SPECIALTIES.contains(specialty)) {
            throw ApiException.invalid("Choose a specialty.");
        }
        String id = Ids.next("ref");
        Instant now = Instant.now();
        db.update("INSERT INTO referrals (id, patient_id, gp_id, screening_id, specialty, letter_text, status, created_at, updated_at) "
                + "VALUES (?,?,?,?,?,?,'draft',?,?)", id, patientId, gp.id(), body.get("screeningId"), specialty,
                Ids.text(body.get("letterText")), now, now);
        return referral(gp, id);
    }

    @GetMapping("/referrals/{id}")
    public Map<String, Object> getReferral(@PathVariable String id, HttpServletRequest request) {
        return referral(Current.gp(request), id);
    }

    @PutMapping("/referrals/{id}")
    public Map<String, Object> updateReferral(@PathVariable String id, @RequestBody Map<String, Object> body, HttpServletRequest request) {
        Current gp = Current.gp(request);
        Map<String, Object> referral = referral(gp, id);
        boolean editsLetter = body.containsKey("letterText") || body.containsKey("specialty");
        if (editsLetter && !"draft".equals(referral.get("status"))) {
            throw new ApiException(409, "not_draft", "Only draft referrals can be edited.");
        }
        Instant now = Instant.now();
        if (body.containsKey("letterText")) {
            db.update("UPDATE referrals SET letter_text = ? WHERE id = ?", Ids.text(body.get("letterText")), id);
        }
        if (body.containsKey("specialty") && SPECIALTIES.contains(Ids.text(body.get("specialty")))) {
            db.update("UPDATE referrals SET specialty = ? WHERE id = ?", Ids.text(body.get("specialty")), id);
        }
        String status = Ids.text(body.get("status"));
        if (!status.isEmpty() && !status.equals(referral.get("status"))) {
            if (!List.of("draft", "sent", "answered").contains(status)) {
                throw ApiException.invalid("Unknown status.");
            }
            db.update("UPDATE referrals SET status = ? WHERE id = ?", status, id);
            if (status.equals("sent")) {
                db.update("UPDATE referrals SET sent_at = ? WHERE id = ?", now, id);
            }
            if (status.equals("answered")) {
                db.update("UPDATE referrals SET answered_at = ? WHERE id = ?", now, id);
            }
        }
        db.update("UPDATE referrals SET updated_at = ? WHERE id = ?", now, id);
        return referral(gp, id);
    }

    // ---------- notes ----------

    @GetMapping("/patients/{id}/notes")
    public List<Map<String, Object>> notes(@PathVariable String id, HttpServletRequest request) {
        patients.own(Current.gp(request).id(), id);
        return db.list("SELECT " + NOTE_COLUMNS + " FROM notes WHERE patient_id = ? ORDER BY created_at DESC", id);
    }

    @PostMapping("/patients/{id}/notes")
    public Map<String, Object> addNote(@PathVariable String id, @RequestBody Map<String, Object> body, HttpServletRequest request) {
        Current gp = Current.gp(request);
        patients.own(gp.id(), id);
        String text = Ids.text(body.get("text"));
        if (text.isEmpty()) {
            throw ApiException.invalid("The note is empty.");
        }
        String noteId = Ids.next("note");
        Instant now = Instant.now();
        db.update("INSERT INTO notes (id, patient_id, author_id, text, created_at, updated_at) VALUES (?,?,?,?,?,?)", noteId, id, gp.id(), text, now, now);
        return db.one("SELECT " + NOTE_COLUMNS + " FROM notes WHERE id = ?", noteId);
    }

    @PutMapping("/notes/{id}")
    public Map<String, Object> editNote(@PathVariable String id, @RequestBody Map<String, Object> body, HttpServletRequest request) {
        Current gp = Current.gp(request);
        Map<String, Object> note = db.one("SELECT " + NOTE_COLUMNS + " FROM notes WHERE id = ?", id);
        if (note == null || !gp.id().equals(note.get("authorId"))) {
            throw ApiException.notFound("Note");
        }
        if (body.containsKey("text")) {
            db.update("UPDATE notes SET text = ?, updated_at = ? WHERE id = ?", Ids.text(body.get("text")), Instant.now(), id);
        }
        return db.one("SELECT " + NOTE_COLUMNS + " FROM notes WHERE id = ?", id);
    }

    // ---------- follow-ups ----------

    @GetMapping("/follow-ups")
    public List<Map<String, Object>> followUps(HttpServletRequest request, @RequestParam(required = false) Boolean done) {
        Current gp = Current.gp(request);
        String sql = "SELECT " + prefixed() + ", p.first_name, p.last_name FROM follow_ups f JOIN patients p ON p.id = f.patient_id "
                + "WHERE p.gp_id = ? AND p.deleted = FALSE" + (done == null ? "" : " AND f.done = ?") + " ORDER BY f.due_date";
        List<Map<String, Object>> rows = done == null ? db.list(sql, gp.id()) : db.list(sql, gp.id(), done);
        rows.forEach(r -> r.put("patientName", r.remove("firstName") + " " + r.remove("lastName")));
        return rows;
    }

    @GetMapping("/patients/{id}/follow-ups")
    public List<Map<String, Object>> patientFollowUps(@PathVariable String id, HttpServletRequest request) {
        patients.own(Current.gp(request).id(), id);
        return db.list("SELECT " + FOLLOW_UP_COLUMNS + " FROM follow_ups WHERE patient_id = ? ORDER BY created_at", id);
    }

    @PostMapping("/patients/{id}/follow-ups")
    public Map<String, Object> addFollowUp(@PathVariable String id, @RequestBody Map<String, Object> body, HttpServletRequest request) {
        Current gp = Current.gp(request);
        patients.own(gp.id(), id);
        String label = Ids.text(body.get("label"));
        if (label.isEmpty()) {
            throw ApiException.invalid("Describe the follow-up.");
        }
        String type = "recall".equals(body.get("type")) ? "recall" : "test";
        String followUpId = Ids.next("fu");
        db.update("INSERT INTO follow_ups (id, patient_id, type, label, fields_json, due_date, done, created_at, screening_id) VALUES (?,?,?,?,?,?,FALSE,?,?)",
                followUpId, id, type, label, json.write(body.get("fields") instanceof List<?> fields ? fields : List.of()),
                Db.date(Ids.text(body.get("dueDate"))), Instant.now(), body.get("screeningId"));
        return db.one("SELECT " + FOLLOW_UP_COLUMNS + " FROM follow_ups WHERE id = ?", followUpId);
    }

    @PutMapping("/follow-ups/{id}")
    public Map<String, Object> updateFollowUp(@PathVariable String id, @RequestBody Map<String, Object> body, HttpServletRequest request) {
        Current gp = Current.gp(request);
        Map<String, Object> followUp = db.one("SELECT patient_id FROM follow_ups WHERE id = ?", id);
        if (followUp == null) {
            throw ApiException.notFound("Follow-up");
        }
        patients.own(gp.id(), (String) followUp.get("patientId"));
        if (body.containsKey("label")) {
            db.update("UPDATE follow_ups SET label = ? WHERE id = ?", Ids.text(body.get("label")), id);
        }
        if (body.containsKey("dueDate")) {
            db.update("UPDATE follow_ups SET due_date = ? WHERE id = ?", Db.date(Ids.text(body.get("dueDate"))), id);
        }
        if (body.containsKey("done")) {
            db.update("UPDATE follow_ups SET done = ? WHERE id = ?", Boolean.TRUE.equals(body.get("done")), id);
        }
        return db.one("SELECT " + FOLLOW_UP_COLUMNS + " FROM follow_ups WHERE id = ?", id);
    }

    // ---------- helpers ----------

    private Map<String, Object> referral(Current gp, String id) {
        Map<String, Object> row = db.one("SELECT " + REFERRAL_COLUMNS + " FROM referrals r JOIN patients p ON p.id = r.patient_id WHERE r.id = ? AND r.gp_id = ?", id, gp.id());
        if (row == null) {
            throw ApiException.notFound("Referral");
        }
        return name(row);
    }

    private static Map<String, Object> name(Map<String, Object> row) {
        row.put("patientName", row.remove("firstName") + " " + row.remove("lastName"));
        if (row.get("letterText") == null) {
            row.put("letterText", "");
        }
        return row;
    }

    private static String prefixed() {
        return "f.id, f.patient_id, f.type, f.label, f.fields_json, f.due_date, f.done, f.created_at, f.screening_id";
    }
}
