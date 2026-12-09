package tn.esprit.prism.common;

import java.util.LinkedHashMap;
import java.util.Map;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

/** Every error leaves the backend in the same shape: {status, code, message, details}. */
@RestControllerAdvice
public class Errors {

    private static final Logger log = LoggerFactory.getLogger(Errors.class);

    @ExceptionHandler(ApiException.class)
    public ResponseEntity<Map<String, Object>> api(ApiException error) {
        return body(error.status(), error.code(), error.getMessage(), error.details());
    }

    @ExceptionHandler({NoResourceFoundException.class, HttpRequestMethodNotSupportedException.class})
    public ResponseEntity<Map<String, Object>> notFound(Exception error) {
        return body(404, "not_found", "This address does not exist.", null);
    }

    @ExceptionHandler(MaxUploadSizeExceededException.class)
    public ResponseEntity<Map<String, Object>> tooLarge(Exception error) {
        return body(413, "file_too_large", "The file is larger than 15 MB.", null);
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<Map<String, Object>> unexpected(Exception error) {
        log.error("Unexpected error", error);
        return body(500, "server_error", "Something went wrong on our side. Please try again.", null);
    }

    private static ResponseEntity<Map<String, Object>> body(int status, String code, String message, Map<String, Object> details) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("status", status);
        out.put("code", code);
        out.put("message", message);
        if (details != null) {
            out.put("details", details);
        }
        return ResponseEntity.status(status).body(out);
    }
}
