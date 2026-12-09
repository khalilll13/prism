package tn.esprit.prism.documents;

import java.io.IOException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import jakarta.servlet.http.HttpServletRequest;
import tn.esprit.prism.auth.Current;
import tn.esprit.prism.auth.Users;
import tn.esprit.prism.common.ApiException;
import tn.esprit.prism.common.Db;
import tn.esprit.prism.common.Ids;
import tn.esprit.prism.patients.Patients;
import tn.esprit.prism.visits.MlClient;
import tn.esprit.prism.visits.VisitController;
import tn.esprit.prism.visits.VisitValues;

/**
 * Documents in and out of a patient's file.
 *
 * Import: the document is read by the ML service and the values come back for the GP to review.
 * Nothing is saved here; the reviewed values are saved by PUT /api/visits/{id}, which writes the import
 * into the patient's history. The uploaded file is never stored: it is passed on and dropped.
 *
 * Export: the visit summary as a PDF, with its data inside so it can be imported back exactly.
 */
@RestController
@RequestMapping("/api")
public class DocumentController {

    private static final List<String> ACCEPTED = List.of("application/pdf", "image/jpeg", "image/png", "image/webp", "image/tiff");

    private final Db db;
    private final Patients patients;
    private final VisitValues values;
    private final MlClient ml;

    public DocumentController(Db db, Patients patients, VisitValues values, MlClient ml) {
        this.db = db;
        this.patients = patients;
        this.values = values;
        this.ml = ml;
    }

    /** "Import document" from the patient list: read a document to create a patient and a first visit. */
    @PostMapping("/patients/import")
    public Map<String, Object> importForNewPatient(@RequestParam("file") MultipartFile file, HttpServletRequest request) {
        Current gp = Current.gp(request);
        Map<String, Object> found = read(file);
        found.put("match", findPatient(gp.id(), found.get("patient")));
        return found;
    }

    /** "Import" in a visit: read a document to add its values to this visit. */
    @PostMapping("/visits/{id}/import")
    @SuppressWarnings("unchecked")
    public Map<String, Object> importIntoVisit(@PathVariable String id, @RequestParam("file") MultipartFile file, HttpServletRequest request) {
        Current gp = Current.gp(request);
        Map<String, Object> visit = ownVisit(gp, id);
        Map<String, Object> patient = patients.own(gp.id(), (String) visit.get("patientId"));
        Map<String, Object> found = read(file);
        // warn when the document seems to be about someone else
        if (found.get("patient") instanceof Map<?, ?> onDocument) {
            String mismatch = mismatch(patient, (Map<String, Object>) onDocument);
            if (mismatch != null) {
                ((List<Object>) found.get("warnings")).add(0, mismatch);
                found.put("otherPatient", true);
            }
        }
        return found;
    }

    @GetMapping("/visits/{id}/export")
    public ResponseEntity<byte[]> export(@PathVariable String id, HttpServletRequest request) {
        Current gp = Current.gp(request);
        Map<String, Object> visit = ownVisit(gp, id);
        Map<String, Object> patient = patients.own(gp.id(), (String) visit.get("patientId"));
        Instant now = Instant.now();
        String eventId = Ids.next("doc");
        String documentId = "PRISM-" + DateTimeFormatter.ofPattern("yyyyMMdd").format(now.atOffset(ZoneOffset.UTC))
                + "-" + eventId.substring(eventId.length() - 6).toUpperCase(Locale.ROOT);

        Map<String, Object> document = new LinkedHashMap<>();
        document.put("patient", patient);
        document.put("visit", Map.of("date", visit.get("startedAt"), "gpName", Users.fullName(gp.user())));
        document.put("values", values.of(id));
        document.put("screenings", db.list("SELECT " + VisitController.SCREENING_COLUMNS + " FROM screenings WHERE visit_id = ? ORDER BY created_at", id));
        document.put("documentId", documentId);
        document.put("exportedBy", Users.fullName(gp.user()));
        byte[] pdf = ml.exportPdf(document);

        String name = "Prism-" + Ids.text(patient.get("lastName")).replaceAll("[^A-Za-z0-9-]", "") + "-"
                + LocalDate.ofInstant(Instant.parse((String) visit.get("startedAt")), ZoneOffset.UTC) + ".pdf";
        db.update("INSERT INTO document_events (id, patient_id, visit_id, user_id, ts, kind, document_name, detail) VALUES (?,?,?,?,?,'export',?,?)",
                eventId, patient.get("id"), id, gp.id(), now, name, "Visit summary " + documentId);

        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_PDF);
        headers.setContentDisposition(ContentDisposition.attachment().filename(name).build());
        headers.add("Access-Control-Expose-Headers", "Content-Disposition");
        return ResponseEntity.ok().headers(headers).body(pdf);
    }

    // ---------- helpers ----------

    private Map<String, Object> read(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw ApiException.invalid("Choose a file to import.");
        }
        String type = file.getContentType() == null ? "" : file.getContentType().toLowerCase(Locale.ROOT);
        if (!ACCEPTED.contains(type)) {
            throw new ApiException(415, "unsupported_file", "Prism reads PDF files and photos (JPEG, PNG, WebP or TIFF).");
        }
        Map<String, Object> found;
        try {
            found = ml.extract(file.getOriginalFilename() == null ? "document" : file.getOriginalFilename(), type, file.getBytes());
        } catch (IOException error) {
            throw ApiException.invalid("The file could not be read.");
        }
        found.put("documentName", file.getOriginalFilename());
        if (!(found.get("warnings") instanceof List<?>)) {
            found.put("warnings", new java.util.ArrayList<>());
        } else {
            found.put("warnings", new java.util.ArrayList<>((List<?>) found.get("warnings")));
        }
        return found;
    }

    /** An existing patient of this GP that the document is about: same file number, or same name and date of birth. */
    @SuppressWarnings("unchecked")
    private Map<String, Object> findPatient(String gpId, Object onDocument) {
        if (!(onDocument instanceof Map<?, ?> raw)) {
            return null;
        }
        Map<String, Object> p = (Map<String, Object>) raw;
        Map<String, Object> match = null;
        if (p.get("fileNumber") != null) {
            match = db.one("SELECT id, first_name, last_name, file_number, date_of_birth, sex FROM patients WHERE gp_id = ? AND deleted = FALSE AND file_number = ?",
                    gpId, p.get("fileNumber"));
        }
        if (match == null && p.get("lastName") != null && p.get("dateOfBirth") != null) {
            match = db.one("SELECT id, first_name, last_name, file_number, date_of_birth, sex FROM patients WHERE gp_id = ? AND deleted = FALSE "
                    + "AND LOWER(last_name) = ? AND date_of_birth = ?", gpId, p.get("lastName").toString().toLowerCase(Locale.ROOT), Db.date(p.get("dateOfBirth").toString()));
        }
        return match;
    }

    private static String mismatch(Map<String, Object> patient, Map<String, Object> onDocument) {
        Object born = onDocument.get("dateOfBirth");
        Object last = onDocument.get("lastName");
        boolean otherBirth = born != null && !born.toString().equals(patient.get("dateOfBirth"));
        boolean otherName = last != null && !last.toString().equalsIgnoreCase(Ids.text(patient.get("lastName")));
        if (otherBirth || otherName) {
            return "This document may be about another patient (" + Ids.text(onDocument.get("firstName")) + " " + Ids.text(last)
                    + (born != null ? ", born " + born : "") + "). Check before accepting any value.";
        }
        return null;
    }

    private Map<String, Object> ownVisit(Current gp, String id) {
        Map<String, Object> visit = db.one("SELECT id, patient_id, gp_id, started_at, status FROM visits WHERE id = ?", id);
        if (visit == null || !gp.id().equals(visit.get("gpId"))) {
            throw ApiException.notFound("Visit");
        }
        return visit;
    }
}
