-- Prism database (MySQL 8). Created at start-up if the tables don't exist yet.
-- Times are stored in UTC.

CREATE TABLE IF NOT EXISTS users (
    id                    VARCHAR(40)  PRIMARY KEY,
    email                 VARCHAR(190) NOT NULL UNIQUE,
    role                  VARCHAR(10)  NOT NULL,              -- gp | admin
    first_name            VARCHAR(100) NOT NULL,
    last_name             VARCHAR(100) NOT NULL,
    title                 VARCHAR(20)  NOT NULL DEFAULT '',
    specialty             VARCHAR(100) NOT NULL DEFAULT '',
    practice_name         VARCHAR(200) NOT NULL DEFAULT '',
    practice_address      VARCHAR(300) NOT NULL DEFAULT '',
    signature_data_url    LONGTEXT,
    active                BOOLEAN      NOT NULL DEFAULT TRUE,
    must_change_password  BOOLEAN      NOT NULL DEFAULT FALSE,
    preferences_json      TEXT         NOT NULL,
    password_hash         VARCHAR(200) NOT NULL,
    failed_attempts       INT          NOT NULL DEFAULT 0,
    locked_until          DATETIME(3),
    created_at            DATETIME(3)  NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
    id            VARCHAR(40)  PRIMARY KEY,
    user_id       VARCHAR(40)  NOT NULL,
    created_at    DATETIME(3)  NOT NULL,
    last_seen_at  DATETIME(3)  NOT NULL,
    ip            VARCHAR(60)  NOT NULL DEFAULT '',
    browser       VARCHAR(60)  NOT NULL DEFAULT '',
    device        VARCHAR(60)  NOT NULL DEFAULT '',
    location      VARCHAR(100),
    refresh_hash  VARCHAR(100),
    revoked_at    DATETIME(3),
    FOREIGN KEY (user_id) REFERENCES users(id)
);

-- The login history: every sign-in attempt, successful or not.
CREATE TABLE IF NOT EXISTS login_events (
    id              VARCHAR(40)  PRIMARY KEY,
    user_id         VARCHAR(40)  NOT NULL,
    ts              DATETIME(3)  NOT NULL,
    success         BOOLEAN      NOT NULL,
    failure_reason  VARCHAR(20),
    ip              VARCHAR(60)  NOT NULL DEFAULT '',
    user_agent      VARCHAR(400) NOT NULL DEFAULT '',
    browser         VARCHAR(60)  NOT NULL DEFAULT '',
    device          VARCHAR(60)  NOT NULL DEFAULT '',
    location        VARCHAR(100),
    session_id      VARCHAR(40),
    FOREIGN KEY (user_id) REFERENCES users(id),
    INDEX login_events_user (user_id, ts)
);

CREATE TABLE IF NOT EXISTS patients (
    id              VARCHAR(40)  PRIMARY KEY,
    gp_id           VARCHAR(40)  NOT NULL,
    file_number     VARCHAR(20)  NOT NULL,
    first_name      VARCHAR(100) NOT NULL,
    last_name       VARCHAR(100) NOT NULL,
    date_of_birth   DATE         NOT NULL,
    sex             VARCHAR(10)  NOT NULL,                    -- female | male
    phone           VARCHAR(40)  NOT NULL DEFAULT '',
    email           VARCHAR(190) NOT NULL DEFAULT '',
    address         VARCHAR(300) NOT NULL DEFAULT '',
    allergies       TEXT,
    family_history  TEXT,
    notes           TEXT,
    deleted         BOOLEAN      NOT NULL DEFAULT FALSE,
    created_at      DATETIME(3)  NOT NULL,
    updated_at      DATETIME(3)  NOT NULL,
    last_opened_at  DATETIME(3),
    last_visit_at   DATETIME(3),
    FOREIGN KEY (gp_id) REFERENCES users(id),
    INDEX patients_gp (gp_id)
);

CREATE TABLE IF NOT EXISTS visits (
    id          VARCHAR(40)  PRIMARY KEY,
    patient_id  VARCHAR(40)  NOT NULL,
    gp_id       VARCHAR(40)  NOT NULL,
    started_at  DATETIME(3)  NOT NULL,
    closed_at   DATETIME(3),
    status      VARCHAR(10)  NOT NULL,                        -- open | closed
    updated_at  DATETIME(3)  NOT NULL,
    FOREIGN KEY (patient_id) REFERENCES patients(id),
    INDEX visits_patient (patient_id)
);

-- One row per value entered in a visit, with the date it was measured.
-- value_json keeps the value's type: 12.3, true or "flat".
CREATE TABLE IF NOT EXISTS visit_values (
    visit_id     VARCHAR(40)  NOT NULL,
    field        VARCHAR(40)  NOT NULL,
    value_json   VARCHAR(200) NOT NULL,
    measured_at  DATETIME(3)  NOT NULL,
    PRIMARY KEY (visit_id, field),
    FOREIGN KEY (visit_id) REFERENCES visits(id)
);

CREATE TABLE IF NOT EXISTS screenings (
    id                        VARCHAR(40)  PRIMARY KEY,
    visit_id                  VARCHAR(40)  NOT NULL,
    patient_id                VARCHAR(40)  NOT NULL,
    disease                   VARCHAR(20)  NOT NULL,
    kind                      VARCHAR(20)  NOT NULL,          -- model | guideline
    probability               DOUBLE,
    level                     VARCHAR(10),                    -- low | moderate | high (null for skin)
    reasons_json              TEXT         NOT NULL,
    detail                    VARCHAR(200),
    top_conditions_json       TEXT,
    suggestion                VARCHAR(300),
    suggest_refer             BOOLEAN,
    filled_with_typical_json  TEXT,
    note                      VARCHAR(300),
    model_version             VARCHAR(40)  NOT NULL,          -- kept for history; never shown
    created_at                DATETIME(3)  NOT NULL,
    action                    VARCHAR(20),
    action_note               VARCHAR(500),
    FOREIGN KEY (visit_id) REFERENCES visits(id),
    INDEX screenings_patient (patient_id, created_at)
);

CREATE TABLE IF NOT EXISTS referrals (
    id            VARCHAR(40)  PRIMARY KEY,
    patient_id    VARCHAR(40)  NOT NULL,
    gp_id         VARCHAR(40)  NOT NULL,
    screening_id  VARCHAR(40),
    specialty     VARCHAR(30)  NOT NULL,
    letter_text   TEXT,
    status        VARCHAR(10)  NOT NULL,                      -- draft | sent | answered
    created_at    DATETIME(3)  NOT NULL,
    updated_at    DATETIME(3)  NOT NULL,
    sent_at       DATETIME(3),
    answered_at   DATETIME(3),
    FOREIGN KEY (patient_id) REFERENCES patients(id)
);

CREATE TABLE IF NOT EXISTS notes (
    id          VARCHAR(40)  PRIMARY KEY,
    patient_id  VARCHAR(40)  NOT NULL,
    author_id   VARCHAR(40)  NOT NULL,
    text        TEXT         NOT NULL,
    created_at  DATETIME(3)  NOT NULL,
    updated_at  DATETIME(3)  NOT NULL,
    FOREIGN KEY (patient_id) REFERENCES patients(id)
);

CREATE TABLE IF NOT EXISTS follow_ups (
    id            VARCHAR(40)  PRIMARY KEY,
    patient_id    VARCHAR(40)  NOT NULL,
    type          VARCHAR(10)  NOT NULL,                      -- test | recall
    label         VARCHAR(300) NOT NULL,
    fields_json   TEXT         NOT NULL,
    due_date      DATE,
    done          BOOLEAN      NOT NULL DEFAULT FALSE,
    created_at    DATETIME(3)  NOT NULL,
    screening_id  VARCHAR(40),
    FOREIGN KEY (patient_id) REFERENCES patients(id)
);

-- Documents imported into or exported from a patient's file: who, when, which document.
CREATE TABLE IF NOT EXISTS document_events (
    id             VARCHAR(40)  PRIMARY KEY,
    patient_id     VARCHAR(40)  NOT NULL,
    visit_id       VARCHAR(40),
    user_id        VARCHAR(40)  NOT NULL,
    ts             DATETIME(3)  NOT NULL,
    kind           VARCHAR(10)  NOT NULL,                     -- import | export
    document_name  VARCHAR(200) NOT NULL,
    detail         VARCHAR(300),
    FOREIGN KEY (patient_id) REFERENCES patients(id)
);

CREATE TABLE IF NOT EXISTS counters (
    name           VARCHAR(40) PRIMARY KEY,
    current_value  BIGINT  NOT NULL
);
