package tn.esprit.prism.visits;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import jakarta.servlet.http.HttpServletRequest;
import tn.esprit.prism.auth.Current;
import tn.esprit.prism.common.ApiException;
import tn.esprit.prism.common.Db;
import tn.esprit.prism.common.Ids;
import tn.esprit.prism.common.Json;
import tn.esprit.prism.patients.Patients;

/** Visits, their values, readiness and screening results. */
@RestController
@RequestMapping("/api")
public class VisitController {

    static final String VISIT_COLUMNS = "id, patient_id, gp_id, started_at, closed_at, status, updated_at";
    public static final String SCREENING_COLUMNS = "id, visit_id, patient_id, disease, kind, probability, level, reasons_json, detail, "
            + "top_conditions_json, suggestion, suggest_refer, filled_with_typical_json, note, model_version, created_at, action, action_note";

    private final Db db;
    private final Json json;
    private final Patients patients;
    private final VisitValues values;
    private final MlClient ml;
    private final ZoneId clinicZone;

    public VisitController(Db db, Json json, Patients patients, VisitValues values, MlClient ml,
                           @Value("${prism.clinic-time-zone}") String clinicZone) {
        this.db = db;
        this.json = json;
        this.patients = patients;
        this.values = values;
        this.ml = ml;
        this.clinicZone = ZoneId.of(clinicZone);
    }

    // ---------- visits ----------

    @GetMapping("/patients/{id}/visits")
    public List<Map<String, Object>> patientVisits(@PathVariable String id, HttpServletRequest request) {
        Current gp = Current.gp(request);
        patients.own(gp.id(), id);
        List<Map<String, Object>> visits = db.list("SELECT " + VISIT_COLUMNS + " FROM visits WHERE patient_id = ? ORDER BY started_at DESC", id);
        visits.forEach(v -> v.put("values", values.of((String) v.get("id"))));
        return visits;
    }

    /** Starts a visit, filled with the patient's latest values. A patient has at most one open visit. */
    @PostMapping("/patients/{id}/visits")
    public Map<String, Object> startVisit(@PathVariable String id, HttpServletRequest request) {
        Current gp = Current.gp(request);
        patients.own(gp.id(), id);
        Map<String, Object> open = db.one("SELECT id FROM visits WHERE patient_id = ? AND status = 'open'", id);
        if (open != null) {
            return visit((String) open.get("id"));
        }
        String visitId = Ids.next("vis");
        Instant now = Instant.now();
        db.inTransaction(() -> {
            Map<String, Object> latest = values.latest(id);
            db.update("INSERT INTO visits (id, patient_id, gp_id, started_at, status, updated_at) VALUES (?,?,?,?,'open',?)",
                    visitId, id, gp.id(), now, now);
            values.save(visitId, latest);
            db.update("UPDATE patients SET last_visit_at = ? WHERE id = ?", now, id);
            return null;
        });
        return visit(visitId);
    }

    @GetMapping("/visits/{id}")
    public Map<String, Object> get(@PathVariable String id, HttpServletRequest request) {
        return ownVisit(Current.gp(request), id);
    }

    /**
     * Saves the visit's values. With "import": {documentName, source, accepted, discarded}, the values came from a
     * document the GP reviewed, and the import is written to the patient's history.
     */
    @PutMapping("/visits/{id}")
    @SuppressWarnings("unchecked")
    public Map<String, Object> update(@PathVariable String id, @RequestBody Map<String, Object> body, HttpServletRequest request) {
        Current gp = Current.gp(request);
        Map<String, Object> visit = ownVisit(gp, id);
        if ("closed".equals(visit.get("status"))) {
            throw new ApiException(409, "visit_closed", "This visit is closed and read-only.");
        }
        Instant now = Instant.now();
        db.inTransaction(() -> {
            if (body.get("values") instanceof Map<?, ?> newValues) {
                values.save(id, (Map<String, Object>) newValues);
            }
            db.update("UPDATE visits SET updated_at = ? WHERE id = ?", now, id);
            if (body.get("import") instanceof Map<?, ?> imported) {
                Map<String, Object> info = (Map<String, Object>) imported;
                String detail = "Values reviewed and accepted: " + Ids.text(info.get("accepted"))
                        + (info.get("discarded") != null ? ", discarded: " + Ids.text(info.get("discarded")) : "")
                        + " (" + readSource(Ids.text(info.get("source"))) + ")";
                db.update("INSERT INTO document_events (id, patient_id, visit_id, user_id, ts, kind, document_name, detail) VALUES (?,?,?,?,?,'import',?,?)",
                        Ids.next("doc"), visit.get("patientId"), id, gp.id(), now, cut(Ids.text(info.get("documentName")), 200), cut(detail, 300));
            }
            completeTests((String) visit.get("patientId"), values.of(id));
            return null;
        });
        return visit(id);
    }

    @PostMapping("/visits/{id}/close")
    public Map<String, Object> close(@PathVariable String id, HttpServletRequest request) {
        Map<String, Object> visit = ownVisit(Current.gp(request), id);
        if (!"closed".equals(visit.get("status"))) {
            Instant now = Instant.now();
            db.update("UPDATE visits SET status = 'closed', closed_at = ?, updated_at = ? WHERE id = ?", now, now, id);
        }
        return visit(id);
    }

    @GetMapping("/visits/{id}/readiness")
    public List<Map<String, Object>> readiness(@PathVariable String id, HttpServletRequest request) {
        Current gp = Current.gp(request);
        Map<String, Object> visit = ownVisit(gp, id);
        String sex = (String) patients.own(gp.id(), (String) visit.get("patientId")).get("sex");
        Map<String, Object> visitValues = (Map<String, Object>) visit.get("values");
        return Readiness.DISEASES.stream().map(d -> Readiness.of(d, visitValues, sex)).collect(Collectors.toList());
    }

    @GetMapping("/visits/today")
    public List<Map<String, Object>> today(HttpServletRequest request) {
        Current gp = Current.gp(request);
        LocalDate day = LocalDate.now(clinicZone);
        Instant from = day.atStartOfDay(clinicZone).toInstant();
        Instant to = day.plusDays(1).atStartOfDay(clinicZone).toInstant();
        List<Map<String, Object>> visits = db.list("SELECT v.id, v.patient_id, v.gp_id, v.started_at, v.closed_at, v.status, v.updated_at, "
                + "p.first_name, p.last_name, p.file_number AS patient_file_number FROM visits v JOIN patients p ON p.id = v.patient_id "
                + "WHERE v.gp_id = ? AND p.deleted = FALSE AND v.started_at >= ? AND v.started_at < ? ORDER BY v.started_at", gp.id(), from, to);
        for (Map<String, Object> v : visits) {
            v.put("patientName", v.remove("firstName") + " " + v.remove("lastName"));
            v.put("values", values.of((String) v.get("id")));
        }
        return visits;
    }

    // ---------- screenings ----------

    @GetMapping("/visits/{id}/screenings")
    public List<Map<String, Object>> visitScreenings(@PathVariable String id, HttpServletRequest request) {
        ownVisit(Current.gp(request), id);
        return db.list("SELECT " + SCREENING_COLUMNS + " FROM screenings WHERE visit_id = ? ORDER BY created_at", id);
    }

    @GetMapping("/patients/{id}/screenings")
    public List<Map<String, Object>> patientScreenings(@PathVariable String id, HttpServletRequest request) {
        Current gp = Current.gp(request);
        patients.own(gp.id(), id);
        return db.list("SELECT " + SCREENING_COLUMNS + " FROM screenings WHERE patient_id = ? ORDER BY created_at DESC", id);
    }

    /** Runs the models for the diseases asked. Running again replaces this visit's result for that disease. */
    @PostMapping("/visits/{id}/screenings")
    @SuppressWarnings("unchecked")
    public List<Map<String, Object>> run(@PathVariable String id, @RequestBody Map<String, Object> body, HttpServletRequest request) {
        Current gp = Current.gp(request);
        Map<String, Object> visit = ownVisit(gp, id);
        if ("closed".equals(visit.get("status"))) {
            throw new ApiException(409, "visit_closed", "This visit is closed and read-only.");
        }
        Map<String, Object> patient = patients.own(gp.id(), (String) visit.get("patientId"));
        String sex = (String) patient.get("sex");
        Map<String, Object> visitValues = (Map<String, Object>) visit.get("values");
        List<String> wanted = body.get("diseases") instanceof List<?> list
                ? list.stream().map(String::valueOf).filter(Readiness.DISEASES::contains).collect(Collectors.toList()) : List.of();
        List<String> notReady = wanted.stream().filter(d -> !Readiness.ready(d, visitValues, sex)).collect(Collectors.toList());
        if (!notReady.isEmpty()) {
            throw new ApiException(422, "not_ready", "Missing values for: " + String.join(", ", notReady) + ".", Map.of("diseases", notReady));
        }

        // the models get the plain values and the age on the day of the visit
        Map<String, Object> inputs = VisitValues.plain(visitValues);
        LocalDate visitDay = Instant.parse((String) visit.get("startedAt")).atZone(clinicZone).toLocalDate();
        inputs.put("age", Patients.age((String) patient.get("dateOfBirth"), visitDay));

        List<Map<String, Object>> results = new ArrayList<>();
        for (String disease : wanted) {
            results.add(ml.predict(disease, inputs, sex));   // all models first: nothing is saved if one fails
        }
        List<String> ids = new ArrayList<>();
        db.inTransaction(() -> {
            for (Map<String, Object> result : results) {
                String disease = (String) result.get("disease");
                db.update("DELETE FROM screenings WHERE visit_id = ? AND disease = ?", id, disease);
                String screeningId = Ids.next("scr");
                insertScreening(screeningId, id, (String) patient.get("id"), result, Instant.now());
                ids.add(screeningId);
            }
            return null;
        });
        return ids.stream().map(this::screening).collect(Collectors.toList());
    }

    /** The GP's action on a result: referred, noted, test_ordered or dismissed. */
    @PutMapping("/screenings/{id}")
    public Map<String, Object> setAction(@PathVariable String id, @RequestBody Map<String, Object> body, HttpServletRequest request) {
        Current gp = Current.gp(request);
        Map<String, Object> s = db.one("SELECT patient_id FROM screenings WHERE id = ?", id);
        if (s == null) {
            throw ApiException.notFound("Result");
        }
        patients.own(gp.id(), (String) s.get("patientId"));
        if (body.containsKey("action")) {
            Object action = body.get("action");
            if (action != null && !List.of("referred", "noted", "test_ordered", "dismissed").contains(action.toString())) {
                throw ApiException.invalid("Unknown action.");
            }
            db.update("UPDATE screenings SET action = ? WHERE id = ?", action == null ? null : action.toString(), id);
        }
        if (body.containsKey("actionNote")) {
            Object note = body.get("actionNote");
            db.update("UPDATE screenings SET action_note = ? WHERE id = ?", note == null ? null : cut(note.toString(), 500), id);
        }
        return screening(id);
    }

    /** High results, the latest for each patient and disease, with no action yet. */
    @GetMapping("/screenings/unactioned")
    public List<Map<String, Object>> unactioned(HttpServletRequest request) {
        Current gp = Current.gp(request);
        List<Map<String, Object>> rows = db.list("SELECT " + prefixed("s") + ", p.first_name, p.last_name FROM screenings s "
                + "JOIN patients p ON p.id = s.patient_id WHERE p.gp_id = ? AND p.deleted = FALSE AND s.level = 'high' AND s.action IS NULL "
                + "AND s.created_at = (SELECT MAX(s2.created_at) FROM screenings s2 WHERE s2.patient_id = s.patient_id AND s2.disease = s.disease) "
                + "ORDER BY s.created_at DESC", gp.id());
        rows.forEach(r -> r.put("patientName", r.remove("firstName") + " " + r.remove("lastName")));
        return rows;
    }

    // ---------- helpers ----------

    public void insertScreening(String id, String visitId, String patientId, Map<String, Object> r, Instant createdAt) {
        db.update("INSERT INTO screenings (" + SCREENING_COLUMNS.replace("action, action_note", "action, action_note")
                + ") VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                id, visitId, patientId, r.get("disease"), r.getOrDefault("kind", "model"),
                r.get("probability") == null ? null : ((Number) r.get("probability")).doubleValue(), r.get("level"),
                json.write(r.getOrDefault("reasons", List.of())), r.get("detail"), json.write(r.get("topConditions")),
                r.get("suggestion"), r.get("suggestRefer"), json.write(r.get("filledWithTypical")), r.get("note"),
                Ids.text(r.get("modelVersion")), createdAt, r.get("action"), r.get("actionNote"));
    }

    private Map<String, Object> screening(String id) {
        return db.one("SELECT " + SCREENING_COLUMNS + " FROM screenings WHERE id = ?", id);
    }

    private Map<String, Object> visit(String id) {
        Map<String, Object> visit = db.one("SELECT " + VISIT_COLUMNS + " FROM visits WHERE id = ?", id);
        if (visit == null) {
            throw ApiException.notFound("Visit");
        }
        visit.put("values", values.of(id));
        return visit;
    }

    private Map<String, Object> ownVisit(Current gp, String id) {
        Map<String, Object> visit = visit(id);
        if (!gp.id().equals(visit.get("gpId"))) {
            throw ApiException.notFound("Visit");
        }
        return visit;
    }

    /** A test is "entered" once every value it fills in was measured after it was ordered. */
    @SuppressWarnings("unchecked")
    private void completeTests(String patientId, Map<String, Object> visitValues) {
        List<Map<String, Object>> open = db.list("SELECT id, fields_json, created_at FROM follow_ups WHERE patient_id = ? AND done = FALSE AND type = 'test'", patientId);
        for (Map<String, Object> test : open) {
            List<Object> fields = (List<Object>) test.get("fields");
            if (fields == null || fields.isEmpty()) {
                continue;
            }
            Instant ordered = Instant.parse((String) test.get("createdAt"));
            boolean entered = fields.stream().allMatch(f -> visitValues.get(f.toString()) instanceof Map<?, ?> m
                    && m.get("measuredAt") != null && !Instant.parse(m.get("measuredAt").toString()).isBefore(ordered));
            if (entered) {
                db.update("UPDATE follow_ups SET done = TRUE WHERE id = ?", test.get("id"));
            }
        }
    }

    private static String prefixed(String alias) {
        return java.util.Arrays.stream(SCREENING_COLUMNS.split(",\\s*")).map(c -> alias + "." + c).collect(Collectors.joining(", "));
    }

    private static String readSource(String source) {
        return switch (source) {
            case "prism", "prism-qr" -> "exact Prism data";
            case "pdf-text" -> "text of the PDF";
            case "ocr" -> "read with OCR";
            default -> "document";
        };
    }

    private static String cut(String text, int max) {
        return text.length() <= max ? text : text.substring(0, max);
    }
}
