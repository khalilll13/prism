package tn.esprit.prism.common;

import java.util.Map;

/** An error the front end shows to the user: {status, code, message, details}. */
public class ApiException extends RuntimeException {

    private final int status;
    private final String code;
    private final Map<String, Object> details;

    public ApiException(int status, String code, String message) {
        this(status, code, message, null);
    }

    public ApiException(int status, String code, String message, Map<String, Object> details) {
        super(message);
        this.status = status;
        this.code = code;
        this.details = details;
    }

    public int status() {
        return status;
    }

    public String code() {
        return code;
    }

    public Map<String, Object> details() {
        return details;
    }

    public static ApiException notFound(String what) {
        return new ApiException(404, "not_found", what + " not found.");
    }

    public static ApiException invalid(String message) {
        return new ApiException(400, "validation", message);
    }
}
