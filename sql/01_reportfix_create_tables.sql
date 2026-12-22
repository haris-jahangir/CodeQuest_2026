SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
SET NOCOUNT ON;
GO
IF DB_ID('ReportFix') IS NULL
    CREATE DATABASE ReportFix;
GO
USE ReportFix;
GO
IF OBJECT_ID('dbo.departments') IS NOT NULL
BEGIN
    PRINT 'ReportFix tables already exist. Nothing was changed.';
    SET NOEXEC ON;
END
GO

CREATE TABLE departments (
    code        NVARCHAR(30)  NOT NULL PRIMARY KEY,
    full_name   NVARCHAR(100) NOT NULL UNIQUE,
    is_routable BIT           NOT NULL DEFAULT 1
);

CREATE TABLE priority_levels (
    level       INT          NOT NULL PRIMARY KEY CHECK (level BETWEEN 1 AND 4),
    label       NVARCHAR(30) NOT NULL UNIQUE,
    base_impact FLOAT        NOT NULL CHECK (base_impact > 0)
);

CREATE TABLE issue_types (
    code  NVARCHAR(40)  NOT NULL PRIMARY KEY,
    label NVARCHAR(100) NOT NULL
);

CREATE TABLE issue_statuses (
    status  NVARCHAR(30) NOT NULL PRIMARY KEY,
    is_open BIT          NOT NULL
);

CREATE TABLE status_transitions (
    from_status NVARCHAR(30) NOT NULL REFERENCES issue_statuses(status),
    to_status   NVARCHAR(30) NOT NULL REFERENCES issue_statuses(status),
    PRIMARY KEY (from_status, to_status),
    CHECK (from_status <> to_status)
);

CREATE TABLE users (
    id          NVARCHAR(50)  NOT NULL PRIMARY KEY,
    name        NVARCHAR(100) NOT NULL,
    role        NVARCHAR(10)  NOT NULL CHECK (role IN ('student', 'staff', 'admin', 'system')),
    department  NVARCHAR(30)  NULL REFERENCES departments(code),
    trust_score FLOAT         NOT NULL DEFAULT 50 CHECK (trust_score BETWEEN 0 AND 100),
    is_new      BIT           NOT NULL DEFAULT 0,
    created_at  DATETIME2(0)  NOT NULL DEFAULT SYSDATETIME(),
    CONSTRAINT ck_only_staff_have_department CHECK (
        (role = 'staff' AND department IS NOT NULL) OR (role <> 'staff' AND department IS NULL))
);

CREATE TABLE places (
    id             NVARCHAR(50)  NOT NULL PRIMARY KEY,
    canonical_name NVARCHAR(100) NOT NULL UNIQUE,
    owner_dept     NVARCHAR(30)  NOT NULL REFERENCES departments(code)
);

CREATE TABLE issues (
    id                 INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
    place              NVARCHAR(50)  NOT NULL REFERENCES places(id),
    issue_type         NVARCHAR(40)  NOT NULL REFERENCES issue_types(code),
    department         NVARCHAR(30)  NOT NULL REFERENCES departments(code),
    priority           INT           NOT NULL REFERENCES priority_levels(level),
    priority_score     FLOAT         NOT NULL CHECK (priority_score >= 0),
    reason             NVARCHAR(400) NOT NULL,
    status             NVARCHAR(30)  NOT NULL DEFAULT 'New' REFERENCES issue_statuses(status),
    confidential       BIT           NOT NULL DEFAULT 0,
    injection_flagged  BIT           NOT NULL DEFAULT 0,
    reopen_count       INT           NOT NULL DEFAULT 0 CHECK (reopen_count >= 0),
    vote_cycle         INT           NOT NULL DEFAULT 0 CHECK (vote_cycle >= 0),
    created_at         DATETIME2(0)  NOT NULL DEFAULT SYSDATETIME(),
    updated_at         DATETIME2(0)  NOT NULL DEFAULT SYSDATETIME(),
    resolved_at        DATETIME2(0)  NULL,
    closed_at          DATETIME2(0)  NULL,
    triage_explanation NVARCHAR(MAX) NOT NULL DEFAULT '{}',
    recurrence_id      INT           NULL REFERENCES issues(id),
    CHECK (updated_at >= created_at),
    CHECK (closed_at IS NULL OR closed_at >= created_at)
);

CREATE TABLE reports (
    id              INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
    issue_id        INT            NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
    user_id         NVARCHAR(50)   NOT NULL REFERENCES users(id),
    raw_text        NVARCHAR(1000) NOT NULL CHECK (LEN(LTRIM(raw_text)) > 0),
    normalized_text NVARCHAR(1000) NOT NULL,
    created_at      DATETIME2(0)   NOT NULL DEFAULT SYSDATETIME()
);

CREATE TABLE memberships (
    issue_id  INT          NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
    user_id   NVARCHAR(50) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind      NVARCHAR(10) NOT NULL CHECK (kind IN ('reporter', 'joiner')),
    joined_at DATETIME2(0) NOT NULL DEFAULT SYSDATETIME(),
    PRIMARY KEY (issue_id, user_id)
);

CREATE TABLE votes (
    id         INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
    issue_id   INT           NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
    user_id    NVARCHAR(50)  NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    cycle_no   INT           NOT NULL CHECK (cycle_no >= 1),
    choice     NVARCHAR(10)  NOT NULL CHECK (choice IN ('confirm', 'dispute')),
    weight     FLOAT         NOT NULL CHECK (weight >= 0),
    comment    NVARCHAR(500) NULL,
    created_at DATETIME2(0)  NOT NULL DEFAULT SYSDATETIME(),
    UNIQUE (issue_id, user_id, cycle_no)
);

CREATE TABLE notes (
    id         INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
    issue_id   INT            NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
    author_id  NVARCHAR(50)   NOT NULL REFERENCES users(id),
    [text]     NVARCHAR(1000) NOT NULL,
    kind       NVARCHAR(20)   NOT NULL CHECK (kind IN ('staff_note', 'status_change', 'reopen')),
    created_at DATETIME2(0)   NOT NULL DEFAULT SYSDATETIME()
);

CREATE TABLE trust_ledger (
    id         INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
    user_id    NVARCHAR(50)  NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    delta      FLOAT         NOT NULL,
    reason     NVARCHAR(300) NOT NULL,
    issue_id   INT           NULL REFERENCES issues(id) ON DELETE SET NULL,
    created_at DATETIME2(0)  NOT NULL DEFAULT SYSDATETIME()
);

CREATE TABLE audit_log (
    id          INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
    actor_id    NVARCHAR(50)   NOT NULL REFERENCES users(id),
    action      NVARCHAR(60)   NOT NULL,
    target_type NVARCHAR(10)   NOT NULL CHECK (target_type IN ('issue', 'user', 'system')),
    target_id   NVARCHAR(50)   NOT NULL,
    detail      NVARCHAR(1000) NOT NULL,
    created_at  DATETIME2(0)   NOT NULL DEFAULT SYSDATETIME()
);

CREATE TABLE flags (
    id          INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
    target_type NVARCHAR(10)   NOT NULL CHECK (target_type IN ('issue', 'user')),
    target_id   NVARCHAR(50)   NOT NULL,
    kind        NVARCHAR(40)   NOT NULL,
    detail      NVARCHAR(1000) NOT NULL,
    created_at  DATETIME2(0)   NOT NULL DEFAULT SYSDATETIME()
);

CREATE TABLE confidential_reveals (
    id         INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
    issue_id   INT           NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
    admin_id   NVARCHAR(50)  NOT NULL REFERENCES users(id),
    reason     NVARCHAR(500) NOT NULL CHECK (LEN(LTRIM(reason)) > 0),
    created_at DATETIME2(0)  NOT NULL DEFAULT SYSDATETIME()
);
GO

CREATE UNIQUE INDEX uq_one_open_issue ON issues(place, issue_type)
    WHERE confidential = 0 AND status IN ('New', 'Acknowledged', 'In Progress', 'Resolved', 'Reopened');

CREATE UNIQUE INDEX uq_one_reporter ON memberships(issue_id) WHERE kind = 'reporter';

CREATE INDEX idx_issues_dept       ON issues(department);
CREATE INDEX idx_issues_status     ON issues(status);
CREATE INDEX idx_issues_place_type ON issues(place, issue_type, status);
CREATE INDEX idx_issues_rank       ON issues(priority_score DESC);
CREATE INDEX idx_reports_issue     ON reports(issue_id);
CREATE INDEX idx_memberships_user  ON memberships(user_id);
CREATE INDEX idx_votes_issue       ON votes(issue_id, cycle_no);
CREATE INDEX idx_ledger_user       ON trust_ledger(user_id);
CREATE INDEX idx_notes_issue       ON notes(issue_id, created_at);
CREATE INDEX idx_audit_time        ON audit_log(created_at DESC);
CREATE INDEX idx_flags_target      ON flags(target_type, target_id);
GO

CREATE TRIGGER trg_vote_only_members ON votes AFTER INSERT AS
BEGIN
    SET NOCOUNT ON;
    IF EXISTS (SELECT 1 FROM inserted v
               WHERE NOT EXISTS (SELECT 1 FROM memberships m
                                 WHERE m.issue_id = v.issue_id AND m.user_id = v.user_id))
        THROW 50001, 'Only affected students (reporter or Me Too joiners) may vote', 1;
END;
GO
CREATE TRIGGER trg_vote_only_when_resolved ON votes AFTER INSERT AS
BEGIN
    SET NOCOUNT ON;
    IF EXISTS (SELECT 1 FROM inserted v JOIN issues i ON i.id = v.issue_id WHERE i.status <> 'Resolved')
        THROW 50002, 'Voting is open only while the issue is Resolved', 1;
END;
GO
CREATE TRIGGER trg_status_lifecycle ON issues AFTER UPDATE AS
BEGIN
    SET NOCOUNT ON;
    IF EXISTS (SELECT 1 FROM inserted n JOIN deleted o ON o.id = n.id
               WHERE o.status <> n.status
                 AND NOT EXISTS (SELECT 1 FROM status_transitions t
                                 WHERE t.from_status = o.status AND t.to_status = n.status))
        THROW 50003, 'Illegal status transition', 1;
END;
GO
CREATE TRIGGER trg_confidential_stays_admin ON issues AFTER INSERT, UPDATE AS
BEGIN
    SET NOCOUNT ON;
    IF EXISTS (SELECT 1 FROM inserted WHERE confidential = 1 AND department <> 'Admin (Welfare)')
        THROW 50004, 'Confidential issues must stay with Admin (Welfare)', 1;
END;
GO
CREATE TRIGGER trg_no_join_confidential ON memberships AFTER INSERT AS
BEGIN
    SET NOCOUNT ON;
    IF EXISTS (SELECT 1 FROM inserted m JOIN issues i ON i.id = m.issue_id
               WHERE m.kind = 'joiner' AND i.confidential = 1)
        THROW 50005, 'Nobody can join a confidential issue', 1;
END;
GO
CREATE TRIGGER trg_audit_append_only ON audit_log INSTEAD OF UPDATE, DELETE AS
BEGIN
    SET NOCOUNT ON;
    THROW 50006, 'audit_log is append-only', 1;
END;
GO
CREATE TRIGGER trg_trust_sync ON trust_ledger AFTER INSERT AS
BEGIN
    SET NOCOUNT ON;
    UPDATE u
       SET trust_score = CASE WHEN 50 + s.total > 100 THEN 100
                              WHEN 50 + s.total < 0   THEN 0
                              ELSE 50 + s.total END
      FROM users u
      JOIN (SELECT user_id, SUM(delta) AS total FROM trust_ledger GROUP BY user_id) s ON s.user_id = u.id
     WHERE u.id IN (SELECT user_id FROM inserted);
END;
GO

CREATE VIEW v_public_issues AS
SELECT id, place, issue_type, department, priority, priority_score, reason, status,
       reopen_count, vote_cycle, created_at, updated_at, resolved_at, closed_at
  FROM issues
 WHERE confidential = 0 AND status <> 'Rejected (Fake)';
GO
CREATE VIEW v_issue_crowd AS
SELECT i.id AS issue_id, COUNT(m.user_id) AS affected_count
  FROM issues i LEFT JOIN memberships m ON m.issue_id = i.id
 GROUP BY i.id;
GO
CREATE VIEW v_vote_tally AS
SELECT issue_id, cycle_no,
       SUM(CASE WHEN choice = 'confirm' THEN 1 ELSE 0 END) AS confirms,
       SUM(CASE WHEN choice = 'dispute' THEN 1 ELSE 0 END) AS disputes,
       ROUND(SUM(CASE WHEN choice = 'confirm' THEN weight ELSE 0 END), 3) AS confirm_weight,
       ROUND(SUM(CASE WHEN choice = 'dispute' THEN weight ELSE 0 END), 3) AS dispute_weight
  FROM votes
 GROUP BY issue_id, cycle_no;
GO
CREATE VIEW v_dept_reliability AS
SELECT department, total_resolved, confirmed_closed, reopened,
       CASE WHEN total_resolved = 0 THEN 100.0
            ELSE CAST(100.0 * confirmed_closed / total_resolved AS DECIMAL(5,1)) END AS reliability_pct
  FROM (SELECT d.code AS department,
               SUM(CASE WHEN i.status IN ('Resolved', 'Closed', 'Reopened') THEN 1 ELSE 0 END) AS total_resolved,
               SUM(CASE WHEN i.status = 'Closed' THEN 1 ELSE 0 END) AS confirmed_closed,
               SUM(CASE WHEN i.reopen_count > 0 THEN 1 ELSE 0 END) AS reopened
          FROM departments d
          LEFT JOIN issues i ON i.department = d.code AND i.confidential = 0
         WHERE d.is_routable = 1
         GROUP BY d.code) x;
GO
CREATE VIEW v_hotspots AS
SELECT place, COUNT(*) AS issue_count FROM v_public_issues GROUP BY place;
GO
CREATE VIEW v_timeline AS
SELECT n.issue_id, n.created_at, n.kind, u.name AS author_name, n.[text]
  FROM notes n JOIN users u ON u.id = n.author_id;
GO
CREATE VIEW v_audit_readable AS
SELECT a.id, a.created_at, u.name AS actor_name, a.action, a.target_type, a.target_id, a.detail
  FROM audit_log a JOIN users u ON u.id = a.actor_id;
GO

CREATE VIEW v_trust_mismatch AS
SELECT id, cached_score, ledger_score
  FROM (SELECT u.id, u.trust_score AS cached_score,
               CASE WHEN 50 + SUM(t.delta) > 100 THEN 100
                    WHEN 50 + SUM(t.delta) < 0   THEN 0
                    ELSE 50 + SUM(t.delta) END AS ledger_score
          FROM users u JOIN trust_ledger t ON t.user_id = u.id
         GROUP BY u.id, u.trust_score) x
 WHERE ABS(cached_score - ledger_score) > 0.0001;
GO

INSERT INTO departments (code, full_name, is_routable) VALUES
('EE', 'Electrical Engineering', 1), ('CSE', 'Computer Science & Engineering', 1),
('IS', 'Information Systems', 1), ('Library', 'Library', 1), ('Cafeteria', 'Cafeteria', 1),
('Labs', 'Laboratories', 1), ('Admin (Welfare)', 'Administration - Welfare Desk', 0),
('Needs Rerouting', 'Awaiting Admin Rerouting', 0);

INSERT INTO priority_levels (level, label, base_impact) VALUES
(1, 'P1 Critical', 100), (2, 'P2 High', 70), (3, 'P3 Normal', 40), (4, 'P4 Low', 15);

INSERT INTO issue_types (code, label) VALUES
('wifi', 'WiFi / internet'), ('ac', 'AC / cooling'), ('projector', 'Projector'), ('fan', 'Fan'),
('light', 'Lights'), ('power', 'Power / electrical fault'), ('water', 'Water supply'),
('leak', 'Leak / flooding'), ('washroom', 'Washroom'), ('furniture', 'Furniture'),
('computer', 'Computer'), ('cleanliness', 'Cleanliness'), ('food_hygiene', 'Food / hygiene'),
('pest', 'Pests'), ('appliance', 'Appliance'), ('noise', 'Noise'), ('door_window', 'Door / window'),
('books', 'Books / seating'), ('theft', 'Theft'), ('lift', 'Lift'), ('lab_equipment', 'Lab equipment'),
('general', 'General problem'), ('hazard_electrical_fire', 'SAFETY: fire / smoke / sparks'),
('hazard_gas', 'SAFETY: gas leak'), ('hazard_medical', 'SAFETY: medical'),
('hazard_structural', 'SAFETY: structural'), ('confidential_welfare', 'Confidential welfare report');

INSERT INTO issue_statuses (status, is_open) VALUES
('New', 1), ('Acknowledged', 1), ('In Progress', 1), ('Resolved', 1), ('Reopened', 1),
('Closed', 0), ('Rejected (Fake)', 0);

INSERT INTO status_transitions (from_status, to_status) VALUES
('New', 'Acknowledged'), ('New', 'In Progress'), ('New', 'Resolved'), ('New', 'Rejected (Fake)'),
('Acknowledged', 'In Progress'), ('Acknowledged', 'Resolved'), ('Acknowledged', 'Rejected (Fake)'),
('In Progress', 'Acknowledged'), ('In Progress', 'Resolved'), ('In Progress', 'Rejected (Fake)'),
('Resolved', 'Closed'), ('Resolved', 'Reopened'), ('Resolved', 'In Progress'), ('Resolved', 'Rejected (Fake)'),
('Reopened', 'Acknowledged'), ('Reopened', 'In Progress'), ('Reopened', 'Resolved'),
('Reopened', 'Closed'), ('Reopened', 'Rejected (Fake)');

INSERT INTO places (id, canonical_name, owner_dept) VALUES
('Lab 1', 'Lab 1', 'Labs'), ('Lab 2', 'Lab 2', 'Labs'), ('Lab 3', 'Lab 3', 'Labs'),
('Lab 4', 'Lab 4', 'Labs'), ('Lab 5', 'Lab 5', 'Labs'), ('CSE', 'CSE', 'CSE'), ('EE', 'EE', 'EE'),
('IS', 'IS', 'IS'), ('Library', 'Library', 'Library'), ('Cafeteria', 'Cafeteria', 'Cafeteria'),
('Admin Block', 'Admin Block', 'IS'), ('Main Gate', 'Main Gate', 'EE'), ('Hostel', 'Hostel', 'EE');
GO

INSERT INTO users (id, name, role, department, is_new) VALUES
('system', 'ReportFix System', 'system', NULL, 0),
('student_ali', 'Ali Khan', 'student', NULL, 0),
('student_bilal', 'Bilal Ahmed', 'student', NULL, 0),
('student_zainab', 'Zainab Fatima', 'student', NULL, 0),
('student_hamza', 'Hamza Tariq', 'student', NULL, 0),
('student_sara', 'Sara Noor', 'student', NULL, 1),
('staff_labs', 'Labs Staff', 'staff', 'Labs', 0),
('staff_library', 'Library Staff', 'staff', 'Library', 0),
('staff_cafeteria', 'Cafeteria Staff', 'staff', 'Cafeteria', 0),
('admin', 'Campus Administrator', 'admin', NULL, 0);

INSERT INTO trust_ledger (user_id, delta, reason) VALUES
('student_ali', 0, 'Initial baseline trust'), ('student_bilal', 0, 'Initial baseline trust'),
('student_zainab', 35, 'Initial baseline trust'), ('student_hamza', -25, 'Initial baseline trust'),
('student_sara', 0, 'Initial baseline trust');

INSERT INTO issues (place, issue_type, department, priority, priority_score, reason, confidential) VALUES
('Lab 3', 'wifi', 'Labs', 2, 70, 'WiFi not working in Lab 3', 0),
('Library', 'hazard_electrical_fire', 'Library', 1, 100, 'Sparks from a socket in the Library', 0),
('Cafeteria', 'appliance', 'Cafeteria', 3, 40, 'Fridge not cooling', 0),
('Lab 1', 'projector', 'Labs', 3, 40, 'Projector not working in Lab 1', 0),
('Hostel', 'confidential_welfare', 'Admin (Welfare)', 1, 100, 'Confidential welfare report', 1);

INSERT INTO reports (issue_id, user_id, raw_text, normalized_text) VALUES
(1, 'student_ali', 'Lab 3 mein wifi nahi chal raha', 'lab 3 mein wifi nahi chal raha'),
(1, 'student_bilal', 'LAB 3 WIFI NOT WORKING URGENT!!!', 'lab 3 wifi not working urgent'),
(2, 'student_zainab', 'Library socket se chingari nikli thi', 'library socket se chingari nikli thi'),
(3, 'student_hamza', 'Cafeteria fridge is not cooling', 'cafeteria fridge is not cooling'),
(4, 'student_sara', 'Lab 1 ka projector kharab hai', 'lab 1 ka projector kharab hai'),
(5, 'student_sara', 'Seniors are ragging juniors in the hostel', 'seniors are ragging juniors in the hostel');

INSERT INTO memberships (issue_id, user_id, kind) VALUES
(1, 'student_ali', 'reporter'), (1, 'student_bilal', 'joiner'), (1, 'student_zainab', 'joiner'),
(2, 'student_zainab', 'reporter'), (2, 'student_ali', 'joiner'),
(3, 'student_hamza', 'reporter'), (3, 'student_ali', 'joiner'),
(4, 'student_sara', 'reporter'), (5, 'student_sara', 'reporter');

UPDATE issues SET status = 'Resolved', vote_cycle = 1, resolved_at = SYSDATETIME(), updated_at = SYSDATETIME() WHERE id = 1;
INSERT INTO votes (issue_id, user_id, cycle_no, choice, weight, comment) VALUES
(1, 'student_ali', 1, 'dispute', 0.7, 'Still not working'),
(1, 'student_bilal', 1, 'dispute', 0.7, 'No signal'),
(1, 'student_zainab', 1, 'confirm', 1.05, NULL);
UPDATE issues SET status = 'Reopened', reopen_count = 1, updated_at = SYSDATETIME() WHERE id = 1;

UPDATE issues SET status = 'Resolved', vote_cycle = 1, resolved_at = SYSDATETIME(), updated_at = SYSDATETIME() WHERE id = 3;
INSERT INTO votes (issue_id, user_id, cycle_no, choice, weight, comment) VALUES
(3, 'student_hamza', 1, 'confirm', 0.45, 'Working now'), (3, 'student_ali', 1, 'confirm', 0.7, NULL);
UPDATE issues SET status = 'Closed', closed_at = SYSDATETIME(), updated_at = SYSDATETIME() WHERE id = 3;

INSERT INTO trust_ledger (user_id, delta, reason, issue_id) VALUES
('student_hamza', 2, 'Vote matched verified resolution', 3), ('student_ali', 2, 'Vote matched verified resolution', 3);

UPDATE i
   SET priority_score = ROUND(p.base_impact * (1 + LOG(1 + w.total, 2)), 1), updated_at = SYSDATETIME()
  FROM issues i
  JOIN priority_levels p ON p.level = i.priority
  JOIN (SELECT m.issue_id,
               SUM(CASE WHEN (0.2 + u.trust_score / 100) * f.factor > 1 THEN 1
                        ELSE (0.2 + u.trust_score / 100) * f.factor END) AS total
          FROM memberships m
          JOIN users u ON u.id = m.user_id
          CROSS APPLY (SELECT CASE WHEN u.is_new = 1 THEN 0.5 ELSE 1.0 END AS factor) f
         GROUP BY m.issue_id) w ON w.issue_id = i.id;

INSERT INTO notes (issue_id, author_id, [text], kind) VALUES
(1, 'staff_labs', 'Router restarted, marked as resolved', 'status_change'),
(1, 'system', 'Reopened after student disputes', 'reopen'),
(2, 'staff_library', 'Socket isolated, electrician called', 'staff_note'),
(3, 'staff_cafeteria', 'Compressor replaced', 'status_change');

INSERT INTO confidential_reveals (issue_id, admin_id, reason) VALUES
(5, 'admin', 'Reporter requested a follow-up meeting');

INSERT INTO audit_log (actor_id, action, target_type, target_id, detail) VALUES
('staff_labs', 'STATUS_CHANGE', 'issue', '1', 'New -> Resolved'),
('system', 'AUTO_REOPEN', 'issue', '1', 'Disputes outweighed confirmations'),
('admin', 'REVEAL_IDENTITY', 'issue', '5', 'Reporter requested a follow-up meeting');

INSERT INTO flags (target_type, target_id, kind, detail) VALUES
('user', 'student_sara', 'new_account', 'New account: vote weight is halved');
GO
SET NOEXEC OFF;
GO
PRINT 'ReportFix is ready. Now run 02_reportfix_show_tables.sql';
GO
