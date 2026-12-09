package tn.esprit.prism;

import java.util.Map;
import java.util.TimeZone;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import tn.esprit.prism.visits.MlClient;

/** Prism backend: accounts, patients, visits and history, in MySQL. Predictions come from the ML service. */
@SpringBootApplication
@RestController
public class PrismApplication {

    private final MlClient ml;

    public PrismApplication(MlClient ml) {
        this.ml = ml;
    }

    public static void main(String[] args) {
        TimeZone.setDefault(TimeZone.getTimeZone("UTC"));   // the database keeps UTC times
        SpringApplication.run(PrismApplication.class, args);
    }

    @GetMapping("/api/health")
    public Map<String, Object> health() {
        return Map.of("status", "ok", "mlService", ml.healthy() ? "ok" : "not responding");
    }
}
