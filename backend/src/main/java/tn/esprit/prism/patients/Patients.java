package tn.esprit.prism.patients;

import java.time.LocalDate;
import java.time.Period;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.springframework.stereotype.Component;

import tn.esprit.prism.common.ApiException;
import tn.esprit.prism.common.Db;

/** Reading patients: ownership checks and the extra fields the list shows (age, high-risk flag). */
@Component
public class Patients {

    public static final String COLUMNS = "id, gp_id, file_number, first_name, last_name, date_of_birth, sex, phone, email, address, "
            + "allergies, family_history, notes, deleted, created_at, updated_at, last_opened_at, last_visit_at";

    private final Db db;

    public Patients(Db db) {
        this.db = db;
    }

    /** The GP's own patient, or a 404 (another GP's patient looks exactly like a missing one). */
    public Map<String, Object> own(String gpId, String patientId) {
        Map<String, Object> patient = db.one("SELECT " + COLUMNS + " FROM patients WHERE id = ? AND deleted = FALSE", patientId);
        if (patient == null || !gpId.equals(patient.get("gpId"))) {
            throw ApiException.notFound("Patient");
        }
        return clean(patient);
    }

    /** Adds age and hasHighRisk to each patient. */
    public List<Map<String, Object>> withMeta(String gpId, List<Map<String, Object>> patients) {
        Set<String> highRisk = new HashSet<>();
        // the latest result for each patient and disease; a patient is "high risk" if one of them is high
        List<Map<String, Object>> latest = db.list("SELECT s.patient_id, s.level FROM screenings s JOIN patients p ON p.id = s.patient_id "
                + "WHERE p.gp_id = ? AND s.created_at = (SELECT MAX(s2.created_at) FROM screenings s2 "
                + "WHERE s2.patient_id = s.patient_id AND s2.disease = s.disease)", gpId);
        for (Map<String, Object> row : latest) {
            if ("high".equals(row.get("level"))) {
                highRisk.add((String) row.get("patientId"));
            }
        }
        for (Map<String, Object> patient : patients) {
            clean(patient);
            patient.put("age", age((String) patient.get("dateOfBirth"), LocalDate.now()));
            patient.put("hasHighRisk", highRisk.contains(patient.get("id")));
        }
        return patients;
    }

    public Map<String, Object> withMeta(String gpId, Map<String, Object> patient) {
        return withMeta(gpId, new java.util.ArrayList<>(List.of(patient))).get(0);
    }

    public static int age(String dateOfBirth, LocalDate on) {
        return Period.between(LocalDate.parse(dateOfBirth), on).getYears();
    }

    /** Text columns that can be NULL are sent as "". */
    private static Map<String, Object> clean(Map<String, Object> patient) {
        for (String key : List.of("allergies", "familyHistory", "notes", "phone", "email", "address")) {
            patient.putIfAbsent(key, "");
            if (patient.get(key) == null) {
                patient.put(key, "");
            }
        }
        return patient;
    }
}
