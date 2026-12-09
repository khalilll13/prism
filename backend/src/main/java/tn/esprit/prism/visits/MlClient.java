package tn.esprit.prism.visits;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import tn.esprit.prism.common.ApiException;
import tn.esprit.prism.common.Json;

/**
 * Calls the Python ML service: predictions, the PDF export and document reading.
 * The ML service never sees who the user is, and keeps nothing.
 */
@Component
public class MlClient {

    private final String baseUrl;
    private final Json json;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();

    public MlClient(@Value("${prism.ml.url}") String baseUrl, Json json) {
        this.baseUrl = baseUrl.endsWith("/") ? baseUrl.substring(0, baseUrl.length() - 1) : baseUrl;
        this.json = json;
    }

    /** The model's result for one disease. values: {field: value} plus "age". */
    public Map<String, Object> predict(String disease, Map<String, Object> values, String sex) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("values", values);
        body.put("sex", sex);
        HttpResponse<String> response = send(HttpRequest.newBuilder(URI.create(baseUrl + "/predict/" + disease))
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(json.write(body))), HttpResponse.BodyHandlers.ofString());
        if (response.statusCode() == 422) {
            throw new ApiException(422, "invalid_values", detailMessage(response.body()), detail(response.body()));
        }
        if (response.statusCode() != 200) {
            throw serviceDown();
        }
        return json.parseObject(response.body());
    }

    public byte[] exportPdf(Map<String, Object> document) {
        HttpResponse<byte[]> response = send(HttpRequest.newBuilder(URI.create(baseUrl + "/documents/export"))
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(json.write(document))), HttpResponse.BodyHandlers.ofByteArray());
        if (response.statusCode() != 200) {
            throw serviceDown();
        }
        return response.body();
    }

    /** Sends an uploaded document to be read. The bytes stay in memory only for this call. */
    public Map<String, Object> extract(String filename, String contentType, byte[] content) {
        String boundary = "prism" + UUID.randomUUID().toString().replace("-", "");
        ByteArrayOutputStream body = new ByteArrayOutputStream();
        String safeName = filename.replaceAll("[\"\\r\\n]", "_");
        String head = "--" + boundary + "\r\nContent-Disposition: form-data; name=\"file\"; filename=\"" + safeName + "\"\r\n"
                + "Content-Type: " + contentType + "\r\n\r\n";
        body.writeBytes(head.getBytes(StandardCharsets.UTF_8));
        body.writeBytes(content);
        body.writeBytes(("\r\n--" + boundary + "--\r\n").getBytes(StandardCharsets.UTF_8));
        HttpResponse<String> response = send(HttpRequest.newBuilder(URI.create(baseUrl + "/ocr/extract"))
                .header("Content-Type", "multipart/form-data; boundary=" + boundary)
                .timeout(Duration.ofSeconds(90))
                .POST(HttpRequest.BodyPublishers.ofByteArray(body.toByteArray())), HttpResponse.BodyHandlers.ofString());
        if (response.statusCode() == 422 || response.statusCode() == 413) {
            throw new ApiException(response.statusCode(), "unreadable_document", detailMessage(response.body()));
        }
        if (response.statusCode() != 200) {
            throw serviceDown();
        }
        return json.parseObject(response.body());
    }

    public boolean healthy() {
        try {
            return send(HttpRequest.newBuilder(URI.create(baseUrl + "/health")).GET(), HttpResponse.BodyHandlers.ofString()).statusCode() == 200;
        } catch (ApiException error) {
            return false;
        }
    }

    // ---------- helpers ----------

    private <T> HttpResponse<T> send(HttpRequest.Builder request, HttpResponse.BodyHandler<T> handler) {
        try {
            return http.send(request.timeout(Duration.ofSeconds(90)).build(), handler);
        } catch (IOException error) {
            throw serviceDown();
        } catch (InterruptedException error) {
            Thread.currentThread().interrupt();
            throw serviceDown();
        }
    }

    private static ApiException serviceDown() {
        return new ApiException(503, "ml_unavailable", "The screening service is not responding. Please try again in a moment.");
    }

    /** FastAPI errors look like {"detail": {"message": ..., "fields": [...]}}. */
    @SuppressWarnings("unchecked")
    private Map<String, Object> detail(String body) {
        try {
            Object detail = json.parseObject(body).get("detail");
            return detail instanceof Map<?, ?> map ? (Map<String, Object>) map : Map.of("message", String.valueOf(detail));
        } catch (RuntimeException error) {
            return Map.of();
        }
    }

    private String detailMessage(String body) {
        Object message = detail(body).get("message");
        return message == null ? "Some values could not be used." : message.toString();
    }
}
