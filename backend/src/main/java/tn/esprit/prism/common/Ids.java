package tn.esprit.prism.common;

import java.security.SecureRandom;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Small helpers used everywhere. */
public final class Ids {

    private static final SecureRandom RANDOM = new SecureRandom();
    private static final String LETTERS = "abcdefghijklmnopqrstuvwxyz0123456789";

    private Ids() {
    }

    /** A new id with a readable prefix: "pat_k3x9w2q8m1". */
    public static String next(String prefix) {
        StringBuilder out = new StringBuilder(prefix).append('_');
        for (int i = 0; i < 12; i++) {
            out.append(LETTERS.charAt(RANDOM.nextInt(LETTERS.length())));
        }
        return out.toString();
    }

    /** A page of results: {items, page, size, total}. */
    public static Map<String, Object> page(List<Map<String, Object>> all, Integer page, Integer size, int defaultSize) {
        int s = Math.max(1, Math.min(100, size == null ? defaultSize : size));
        int p = Math.max(0, page == null ? 0 : page);
        int from = Math.min(all.size(), p * s);
        int to = Math.min(all.size(), from + s);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("items", all.subList(from, to));
        out.put("page", p);
        out.put("size", s);
        out.put("total", all.size());
        return out;
    }

    public static String text(Object value) {
        return value == null ? "" : value.toString().trim();
    }
}
