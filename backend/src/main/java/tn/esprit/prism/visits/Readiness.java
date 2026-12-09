package tn.esprit.prism.visits;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Whether each disease card can run, and which values are missing.
 * The same rules as the front end (frontend/src/app/core/clinical/derived.ts).
 */
public final class Readiness {

    public static final List<String> DISEASES = List.of("heart", "diabetes", "kidney", "liver", "skin");

    static final Map<String, List<String>> REQUIRED = Map.of(
            "heart", List.of("chest_pain_type", "systolic_bp", "max_heart_rate", "exercise_angina", "oldpeak", "st_slope"),
            "diabetes", List.of("ogtt_glucose", "weight", "height", "diastolic_bp", "pregnancies", "diabetes_family"),
            "kidney", List.of("haemoglobin", "urine_sg", "urine_albumin", "serum_creatinine", "hypertension", "diabetes_known"),
            "liver", List.of("total_bilirubin", "direct_bilirubin", "alk_phos", "alt", "ast", "total_proteins", "albumin"),
            "skin", List.of("erythema", "scaling", "definite_borders", "itching", "koebner", "polygonal_papules",
                    "follicular_papules", "oral_mucosal", "knee_elbow", "scalp", "skin_family_history"));

    /** Men are checked against the ADA thresholds: any one of these values is enough. */
    static final List<String> DIABETES_GUIDELINE = List.of("hba1c", "fasting_glucose", "ogtt_glucose");
    private static final int MAX_MISSING_FOR_HINT = 2;

    private Readiness() {
    }

    public static Map<String, Object> of(String disease, Map<String, Object> values, String sex) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("disease", disease);
        if (disease.equals("diabetes") && "male".equals(sex)) {
            boolean any = DIABETES_GUIDELINE.stream().anyMatch(field -> has(values, field));
            out.put("state", any ? "ready" : "missing");
            out.put("missing", any ? List.of() : DIABETES_GUIDELINE);
            out.put("anyOf", !any);
            return out;
        }
        List<String> missing = new ArrayList<>();
        for (String field : REQUIRED.get(disease)) {
            if (!has(values, field)) {
                missing.add(field);
            }
        }
        out.put("state", missing.isEmpty() ? "ready" : missing.size() <= MAX_MISSING_FOR_HINT ? "missing" : "not_started");
        out.put("missing", missing);
        return out;
    }

    public static boolean ready(String disease, Map<String, Object> values, String sex) {
        return "ready".equals(of(disease, values, sex).get("state"));
    }

    @SuppressWarnings("unchecked")
    private static boolean has(Map<String, Object> values, String field) {
        if (!(values.get(field) instanceof Map<?, ?> measured)) {
            return false;
        }
        Object value = ((Map<String, Object>) measured).get("value");
        return value != null && !"".equals(value);
    }
}
