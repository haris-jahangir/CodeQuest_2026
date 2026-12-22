PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS departments (
    code        TEXT PRIMARY KEY,
    full_name   TEXT NOT NULL UNIQUE,
    is_routable INTEGER NOT NULL DEFAULT 1 CHECK (is_routable IN (0, 1))
);

CREATE TABLE IF NOT EXISTS priority_levels (
    level       INTEGER PRIMARY KEY CHECK (level BETWEEN 1 AND 4),
    label       TEXT NOT NULL UNIQUE,
    base_impact REAL NOT NULL CHECK (base_impact > 0)
);

CREATE TABLE IF NOT EXISTS issue_types (
    code  TEXT PRIMARY KEY,
    label TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS issue_statuses (
    status  TEXT PRIMARY KEY,
    is_open INTEGER NOT NULL CHECK (is_open IN (0, 1))
);

CREATE TABLE IF NOT EXISTS status_transitions (
    from_status TEXT NOT NULL REFERENCES issue_statuses(status),
    to_status   TEXT NOT NULL REFERENCES issue_statuses(status),
    PRIMARY KEY (from_status, to_status),
    CHECK (from_status <> to_status)
);

CREATE TABLE IF NOT EXISTS users (
    id          TEXT PRIMARY KEY,
    name        TEXT NOT NULL,
    role        TEXT NOT NULL CHECK (role IN ('student', 'staff', 'admin', 'system')),
    department  TEXT REFERENCES departments(code) ON UPDATE CASCADE,
    trust_score REAL NOT NULL DEFAULT 50.0 CHECK (trust_score BETWEEN 0 AND 100),
    is_new      INTEGER NOT NULL DEFAULT 0 CHECK (is_new IN (0, 1)),
    created_at  REAL NOT NULL,

    CHECK ((role = 'staff') = (department IS NOT NULL))
);

CREATE TABLE IF NOT EXISTS places (
    id             TEXT PRIMARY KEY,
    canonical_name TEXT NOT NULL UNIQUE,
    owner_dept     TEXT NOT NULL REFERENCES departments(code) ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS issues (
    id                 INTEGER PRIMARY KEY AUTOINCREMENT,
    place              TEXT NOT NULL REFERENCES places(id),
    issue_type         TEXT NOT NULL REFERENCES issue_types(code),
    department         TEXT NOT NULL REFERENCES departments(code) ON UPDATE CASCADE,
    priority           INTEGER NOT NULL REFERENCES priority_levels(level),

    priority_score     REAL NOT NULL CHECK (priority_score >= 0),
    reason             TEXT NOT NULL,
    status             TEXT NOT NULL DEFAULT 'New' REFERENCES issue_statuses(status),
    confidential       INTEGER NOT NULL DEFAULT 0 CHECK (confidential IN (0, 1)),
    injection_flagged  INTEGER NOT NULL DEFAULT 0 CHECK (injection_flagged IN (0, 1)),
    reopen_count       INTEGER NOT NULL DEFAULT 0 CHECK (reopen_count >= 0),
    vote_cycle         INTEGER NOT NULL DEFAULT 0 CHECK (vote_cycle >= 0),
    created_at         REAL NOT NULL,
    updated_at         REAL NOT NULL,
    resolved_at        REAL,
    closed_at          REAL,
    triage_explanation TEXT NOT NULL,
    recurrence_id      INTEGER REFERENCES issues(id) ON DELETE SET NULL,
    CHECK (updated_at >= created_at),
    CHECK (closed_at IS NULL OR closed_at >= created_at)
);

CREATE INDEX IF NOT EXISTS idx_issues_dept       ON issues(department);
CREATE INDEX IF NOT EXISTS idx_issues_status     ON issues(status);
CREATE INDEX IF NOT EXISTS idx_issues_place_type ON issues(place, issue_type, status);
CREATE INDEX IF NOT EXISTS idx_issues_rank       ON issues(priority_score DESC);

CREATE UNIQUE INDEX IF NOT EXISTS uq_one_open_issue
    ON issues(place, issue_type)
    WHERE confidential = 0 AND status IN ('New', 'Acknowledged', 'In Progress', 'Resolved', 'Reopened');

CREATE TABLE IF NOT EXISTS reports (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    issue_id        INTEGER NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
    user_id         TEXT NOT NULL REFERENCES users(id),
    raw_text        TEXT NOT NULL CHECK (length(trim(raw_text)) > 0),
    normalized_text TEXT NOT NULL,
    created_at      REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_reports_issue ON reports(issue_id);

CREATE TABLE IF NOT EXISTS memberships (
    issue_id  INTEGER NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
    user_id   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind      TEXT NOT NULL CHECK (kind IN ('reporter', 'joiner')),
    joined_at REAL NOT NULL,
    PRIMARY KEY (issue_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_memberships_user ON memberships(user_id);

CREATE UNIQUE INDEX IF NOT EXISTS uq_one_reporter ON memberships(issue_id) WHERE kind = 'reporter';

CREATE TABLE IF NOT EXISTS votes (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    issue_id   INTEGER NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
    user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    cycle_no   INTEGER NOT NULL CHECK (cycle_no >= 1),
    choice     TEXT NOT NULL CHECK (choice IN ('confirm', 'dispute')),
    weight     REAL NOT NULL CHECK (weight >= 0),
    comment    TEXT,
    created_at REAL NOT NULL,
    UNIQUE (issue_id, user_id, cycle_no)
);
CREATE INDEX IF NOT EXISTS idx_votes_issue ON votes(issue_id, cycle_no);

CREATE TABLE IF NOT EXISTS trust_ledger (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    delta      REAL NOT NULL,
    reason     TEXT NOT NULL,
    issue_id   INTEGER REFERENCES issues(id) ON DELETE SET NULL,
    created_at REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ledger_user ON trust_ledger(user_id);

CREATE TABLE IF NOT EXISTS notes (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    issue_id   INTEGER NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
    author_id  TEXT NOT NULL REFERENCES users(id),
    text       TEXT NOT NULL,
    kind       TEXT NOT NULL CHECK (kind IN ('staff_note', 'status_change', 'reopen')),
    created_at REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notes_issue ON notes(issue_id, created_at);

CREATE TABLE IF NOT EXISTS audit_log (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    actor_id    TEXT NOT NULL REFERENCES users(id),
    action      TEXT NOT NULL,
    target_type TEXT NOT NULL CHECK (target_type IN ('issue', 'user', 'system')),
    target_id   TEXT NOT NULL,
    detail      TEXT NOT NULL,
    created_at  REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_time ON audit_log(created_at DESC);

CREATE TABLE IF NOT EXISTS flags (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    target_type TEXT NOT NULL CHECK (target_type IN ('issue', 'user')),
    target_id   TEXT NOT NULL,
    kind        TEXT NOT NULL,
    detail      TEXT NOT NULL,
    created_at  REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_flags_target ON flags(target_type, target_id);

CREATE TABLE IF NOT EXISTS confidential_reveals (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    issue_id   INTEGER NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
    admin_id   TEXT NOT NULL REFERENCES users(id),
    reason     TEXT NOT NULL CHECK (length(trim(reason)) > 0),
    created_at REAL NOT NULL
);

CREATE TRIGGER IF NOT EXISTS trg_vote_only_members
BEFORE INSERT ON votes
WHEN NOT EXISTS (SELECT 1 FROM memberships WHERE issue_id = NEW.issue_id AND user_id = NEW.user_id)
BEGIN
    SELECT RAISE(ABORT, 'Only affected students (reporter or Me Too joiners) may vote');
END;

CREATE TRIGGER IF NOT EXISTS trg_vote_only_when_resolved
BEFORE INSERT ON votes
WHEN (SELECT status FROM issues WHERE id = NEW.issue_id) <> 'Resolved'
BEGIN
    SELECT RAISE(ABORT, 'Voting is open only while the issue is Resolved');
END;

CREATE TRIGGER IF NOT EXISTS trg_status_lifecycle
BEFORE UPDATE OF status ON issues
WHEN OLD.status <> NEW.status
 AND NOT EXISTS (SELECT 1 FROM status_transitions
                 WHERE from_status = OLD.status AND to_status = NEW.status)
BEGIN
    SELECT RAISE(ABORT, 'Illegal status transition');
END;

CREATE TRIGGER IF NOT EXISTS trg_confidential_stays_admin_ins
BEFORE INSERT ON issues
WHEN NEW.confidential = 1 AND NEW.department <> 'Admin (Welfare)'
BEGIN
    SELECT RAISE(ABORT, 'Confidential issues must stay with Admin (Welfare)');
END;

CREATE TRIGGER IF NOT EXISTS trg_confidential_stays_admin_upd
BEFORE UPDATE OF department, confidential ON issues
WHEN NEW.confidential = 1 AND NEW.department <> 'Admin (Welfare)'
BEGIN
    SELECT RAISE(ABORT, 'Confidential issues must stay with Admin (Welfare)');
END;

CREATE TRIGGER IF NOT EXISTS trg_audit_no_update
BEFORE UPDATE ON audit_log
BEGIN
    SELECT RAISE(ABORT, 'audit_log is append-only');
END;

CREATE TRIGGER IF NOT EXISTS trg_audit_no_delete
BEFORE DELETE ON audit_log
BEGIN
    SELECT RAISE(ABORT, 'audit_log is append-only');
END;

CREATE TRIGGER IF NOT EXISTS trg_trust_sync
AFTER INSERT ON trust_ledger
BEGIN
    UPDATE users
       SET trust_score = MIN(100.0, MAX(0.0,
           50.0 + (SELECT COALESCE(SUM(delta), 0) FROM trust_ledger WHERE user_id = NEW.user_id)))
     WHERE id = NEW.user_id;
END;

CREATE TRIGGER IF NOT EXISTS trg_no_join_confidential
BEFORE INSERT ON memberships
WHEN NEW.kind = 'joiner'
 AND (SELECT confidential FROM issues WHERE id = NEW.issue_id) = 1
BEGIN
    SELECT RAISE(ABORT, 'Nobody can join a confidential issue');
END;

CREATE VIEW IF NOT EXISTS v_public_issues AS
SELECT i.*
  FROM issues i
 WHERE i.confidential = 0
   AND i.status <> 'Rejected (Fake)';

CREATE VIEW IF NOT EXISTS v_issue_crowd AS
SELECT i.id AS issue_id,
       COUNT(m.user_id) AS affected_count
  FROM issues i
  LEFT JOIN memberships m ON m.issue_id = i.id
 GROUP BY i.id;

CREATE VIEW IF NOT EXISTS v_vote_tally AS
SELECT v.issue_id, v.cycle_no,
       SUM(CASE WHEN v.choice = 'confirm' THEN 1 ELSE 0 END)        AS confirms,
       SUM(CASE WHEN v.choice = 'dispute' THEN 1 ELSE 0 END)        AS disputes,
       ROUND(SUM(CASE WHEN v.choice = 'confirm' THEN v.weight ELSE 0 END), 3) AS confirm_weight,
       ROUND(SUM(CASE WHEN v.choice = 'dispute' THEN v.weight ELSE 0 END), 3) AS dispute_weight
  FROM votes v
 GROUP BY v.issue_id, v.cycle_no;

CREATE VIEW IF NOT EXISTS v_dept_reliability AS
SELECT d.code AS department,
       COUNT(CASE WHEN i.status IN ('Resolved', 'Closed', 'Reopened') THEN 1 END) AS total_resolved,
       COUNT(CASE WHEN i.status = 'Closed' THEN 1 END)                            AS confirmed_closed,
       COUNT(CASE WHEN i.reopen_count > 0 THEN 1 END)                             AS reopened,
       CASE WHEN COUNT(CASE WHEN i.status IN ('Resolved', 'Closed', 'Reopened') THEN 1 END) = 0
            THEN 100.0
            ELSE ROUND(100.0 * COUNT(CASE WHEN i.status = 'Closed' THEN 1 END)
                 / COUNT(CASE WHEN i.status IN ('Resolved', 'Closed', 'Reopened') THEN 1 END), 1)
       END AS reliability_pct
  FROM departments d
  LEFT JOIN issues i ON i.department = d.code AND i.confidential = 0
 WHERE d.is_routable = 1
 GROUP BY d.code;

CREATE VIEW IF NOT EXISTS v_hotspots AS
SELECT place, COUNT(*) AS issue_count
  FROM v_public_issues
 GROUP BY place
 ORDER BY issue_count DESC;

CREATE VIEW IF NOT EXISTS v_timeline AS
SELECT n.issue_id, n.created_at, n.kind, u.name AS author_name, n.text
  FROM notes n
  JOIN users u ON u.id = n.author_id;

CREATE VIEW IF NOT EXISTS v_audit_readable AS
SELECT a.id, a.created_at, u.name AS actor_name, a.action, a.target_type, a.target_id, a.detail
  FROM audit_log a
  JOIN users u ON u.id = a.actor_id;

CREATE VIEW IF NOT EXISTS v_trust_mismatch AS
SELECT u.id, u.trust_score AS cached_score,
       MIN(100.0, MAX(0.0, 50.0 + SUM(t.delta))) AS ledger_score
  FROM users u
  JOIN trust_ledger t ON t.user_id = u.id
 GROUP BY u.id
HAVING ABS(u.trust_score - MIN(100.0, MAX(0.0, 50.0 + SUM(t.delta)))) > 0.0001;
