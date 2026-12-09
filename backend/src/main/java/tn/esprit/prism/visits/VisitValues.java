package tn.esprit.prism.visits;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.stereotype.Component;

import tn.esprit.prism.common.ApiException;
import tn.esprit.prism.common.Db;
import tn.esprit.prism.common.Json;

/**
 * The values of a visit: {field: {value, measuredAt}}, one row each in visit_values.
 * A new visit starts with the patient's latest value for every field, each keeping its own date.
 */
@Component
public class VisitValues {

    private final Db db;
    private final Json json;

    public VisitValues(Db db, Json json) {
        this.db = db;
        this.json = json;
    }

    public Map<String, Object> of(String visitId) {
        return toValues(db.list("SELECT field, value_json, measured_at FROM visit_values WHERE visit_id = ? ORDER BY field", visitId));
    }

    /** The most recent value of each field across all the patient's visits. */
    public Map<String, Object> latest(String patientId) {
        List<Map<String, Object>> rows = db.list("SELECT vv.field, vv.value_json, vv.measured_at FROM visit_values vv "
                + "JOIN visits v ON v.id = vv.visit_id WHERE v.patient_id = ? ORDER BY vv.measured_at", patientId);
        return toValues(rows);   // later rows overwrite earlier ones
    }

    /** Replaces all the values of a visit. */
    @SuppressWarnings("unchecked")
    public void save(String visitId, Map<String, Object> values) {
        db.inTransaction(() -> {
            db.update("DELETE FROM visit_values WHERE visit_id = ?", visitId);
            for (Map.Entry<String, Object> entry : values.entrySet()) {
                if (!(entry.getValue() instanceof Map<?, ?> measured)) {
                    continue;   // a field cleared in the form
                }
                Object value = ((Map<String, Object>) measured).get("value");
                if (value == null || "".equals(value)) {
                    continue;
                }
                if (!(value instanceof Number || value instanceof Boolean || value instanceof String)) {
                    throw ApiException.invalid("The value of " + entry.getKey() + " is not a number, yes/no or a choice.");
                }
                Object when = ((Map<String, Object>) measured).get("measuredAt");
                db.update("INSERT INTO visit_values (visit_id, field, value_json, measured_at) VALUES (?,?,?,?)",
                        visitId, entry.getKey(), json.write(value), when == null ? Instant.now() : Db.time(when.toString()));
            }
            return null;
        });
    }

    /** Only the values, for the models: {field: value}. */
    @SuppressWarnings("unchecked")
    public static Map<String, Object> plain(Map<String, Object> values) {
        Map<String, Object> out = new LinkedHashMap<>();
        values.forEach((field, measured) -> out.put(field, ((Map<String, Object>) measured).get("value")));
        return out;
    }

    private static Map<String, Object> toValues(List<Map<String, Object>> rows) {
        Map<String, Object> out = new LinkedHashMap<>();
        for (Map<String, Object> row : rows) {
            Map<String, Object> measured = new LinkedHashMap<>();
            measured.put("value", row.get("value"));
            measured.put("measuredAt", row.get("measuredAt"));
            out.put((String) row.get("field"), measured);
        }
        return out;
    }
}
