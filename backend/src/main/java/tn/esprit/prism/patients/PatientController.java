package tn.esprit.prism.patients;

import java.time.Instant;
import java.time.LocalDate;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.stream.Collectors;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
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
import tn.esprit.prism.visits.VisitValues;

/** A GP's patients. Each GP sees only their own. Deleting a patient hides the file (soft delete). */
@RestController
@RequestMapping("/api/patients")
public class PatientController {

    private static final String[][] EDITABLE = {{"firstName", "first_name"}, {"lastName", "last_name"}, {"sex", "sex"},
        {"phone", "phone"}, {"email", "email"}, {"address", "address"}, {"allergies", "allergies"},
        {"familyHistory", "family_history"}, {"notes", "notes"}};

    private final Db db;
    private final Patients patients;
    private final VisitValues values;

    public PatientController(Db db, Patients patients, VisitValues values) {
        this.db = db;
        this.patients = patients;
        this.values = values;
    }

    @GetMapping
    public Map<String, Object> list(HttpServletRequest request,
                                    @RequestParam(required = false) String q,
                                    @RequestParam(required = false) String sex,
                                    @RequestParam(required = false) Integer ageMin,
                                    @RequestParam(required = false) Integer ageMax,
                                    @RequestParam(required = false) Boolean highRisk,
                                    @RequestParam(required = false, defaultValue = "name") String sort,
                                    @RequestParam(required = false) Integer page,
                                    @RequestParam(required = false) Integer size) {
        Current gp = Current.gp(request);
        List<Map<String, Object>> all = patients.withMeta(gp.id(),
                db.list("SELECT " + Patients.COLUMNS + " FROM patients WHERE gp_id = ? AND deleted = FALSE", gp.id()));
        String search = q == null ? "" : q.trim().toLowerCase(Locale.ROOT);
        List<Map<String, Object>> found = all.stream()
                .filter(p -> search.isEmpty() || matches(p, search))
                .filter(p -> sex == null || sex.isBlank() || sex.equals(p.get("sex")))
                .filter(p -> ageMin == null || (int) p.get("age") >= ageMin)
                .filter(p -> ageMax == null || (int) p.get("age") <= ageMax)
                .filter(p -> !Boolean.TRUE.equals(highRisk) || Boolean.TRUE.equals(p.get("hasHighRisk")))
                .sorted(order(sort))
                .collect(Collectors.toList());
        return Ids.page(found, page, size, 10);
    }

    @PostMapping
    public Map<String, Object> create(@RequestBody Map<String, Object> body, HttpServletRequest request) {
        Current gp = Current.gp(request);
        String first = Ids.text(body.get("firstName"));
        String last = Ids.text(body.get("lastName"));
        String born = Ids.text(body.get("dateOfBirth"));
        String sex = Ids.text(body.get("sex"));
        if (first.isEmpty() || last.isEmpty() || born.isEmpty() || sex.isEmpty()) {
            throw ApiException.invalid("First name, last name, date of birth and sex are required.");
        }
        if (!sex.equals("female") && !sex.equals("male")) {
            throw ApiException.invalid("Sex must be female or male.");
        }
        if (LocalDate.parse(born.substring(0, 10)).isAfter(LocalDate.now())) {
            throw ApiException.invalid("The date of birth is in the future.");
        }
        String id = Ids.next("pat");
        Instant now = Instant.now();
        db.inTransaction(() -> {
            String fileNumber = "F-" + nextFileNumber();
            db.update("INSERT INTO patients (id, gp_id, file_number, first_name, last_name, date_of_birth, sex, phone, email, address, "
                    + "allergies, family_history, notes, created_at, updated_at, last_opened_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                    id, gp.id(), fileNumber, first, last, Db.date(born), sex, Ids.text(body.get("phone")), Ids.text(body.get("email")),
                    Ids.text(body.get("address")), Ids.text(body.get("allergies")), Ids.text(body.get("familyHistory")),
                    Ids.text(body.get("notes")), now, now, now);
            return null;
        });
        return patients.withMeta(gp.id(), patients.own(gp.id(), id));
    }

    @GetMapping("/{id}")
    public Map<String, Object> get(@PathVariable String id, HttpServletRequest request) {
        Current gp = Current.gp(request);
        patients.own(gp.id(), id);
        db.update("UPDATE patients SET last_opened_at = ? WHERE id = ?", Instant.now(), id);
        return patients.withMeta(gp.id(), patients.own(gp.id(), id));
    }

    @PutMapping("/{id}")
    public Map<String, Object> update(@PathVariable String id, @RequestBody Map<String, Object> body, HttpServletRequest request) {
        Current gp = Current.gp(request);
        patients.own(gp.id(), id);
        for (String[] field : EDITABLE) {
            if (body.containsKey(field[0])) {
                db.update("UPDATE patients SET " + field[1] + " = ? WHERE id = ?", Ids.text(body.get(field[0])), id);
            }
        }
        if (body.containsKey("dateOfBirth")) {
            db.update("UPDATE patients SET date_of_birth = ? WHERE id = ?", Db.date(Ids.text(body.get("dateOfBirth"))), id);
        }
        db.update("UPDATE patients SET updated_at = ? WHERE id = ?", Instant.now(), id);
        return patients.withMeta(gp.id(), patients.own(gp.id(), id));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@PathVariable String id, HttpServletRequest request) {
        Current gp = Current.gp(request);
        patients.own(gp.id(), id);
        db.update("UPDATE patients SET deleted = TRUE, updated_at = ? WHERE id = ?", Instant.now(), id);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/{id}/latest-values")
    public Map<String, Object> latestValues(@PathVariable String id, HttpServletRequest request) {
        Current gp = Current.gp(request);
        patients.own(gp.id(), id);
        return values.latest(id);
    }

    /** Documents imported into and exported from this file: who, when, which document. */
    @GetMapping("/{id}/documents")
    public List<Map<String, Object>> documents(@PathVariable String id, HttpServletRequest request) {
        Current gp = Current.gp(request);
        patients.own(gp.id(), id);
        return db.list("SELECT e.id, e.patient_id, e.visit_id, e.user_id, e.ts AS created_at, e.kind, e.document_name, e.detail, "
                + "u.title, u.first_name, u.last_name FROM document_events e JOIN users u ON u.id = e.user_id "
                + "WHERE e.patient_id = ? ORDER BY e.ts DESC", id).stream().map(row -> {
                    row.put("userName", (Ids.text(row.remove("title")) + " " + row.remove("firstName") + " " + row.remove("lastName")).trim());
                    return row;
                }).collect(Collectors.toList());
    }

    // ---------- helpers ----------

    private long nextFileNumber() {
        long next = db.count("SELECT current_value FROM counters WHERE name = 'file_number'") + 1;
        if (db.update("UPDATE counters SET current_value = ? WHERE name = 'file_number'", next) == 0) {
            db.update("INSERT INTO counters (name, current_value) VALUES ('file_number', ?)", next);
        }
        return next;
    }

    private static boolean matches(Map<String, Object> p, String search) {
        String first = Ids.text(p.get("firstName")).toLowerCase(Locale.ROOT);
        String last = Ids.text(p.get("lastName")).toLowerCase(Locale.ROOT);
        return (first + " " + last).contains(search) || (last + " " + first).contains(search)
                || Ids.text(p.get("fileNumber")).toLowerCase(Locale.ROOT).contains(search);
    }

    private static Comparator<Map<String, Object>> order(String sort) {
        Comparator<Map<String, Object>> byName = Comparator.comparing(p -> (Ids.text(p.get("lastName")) + " " + Ids.text(p.get("firstName"))).toLowerCase(Locale.ROOT));
        return switch (sort) {
            case "lastVisit" -> Comparator.comparing((Map<String, Object> p) -> Ids.text(p.get("lastVisitAt"))).reversed();
            case "recent" -> Comparator.comparing((Map<String, Object> p) -> Ids.text(p.get("lastOpenedAt"))).reversed();
            default -> byName;
        };
    }
}
