"""SQLite database manager for ReportFix.

The schema lives in schema.sql (3NF, constraints, triggers, views). This module loads it,
seeds the reference data, and offers small helpers so every caller writes notes and audit
rows the same way.
"""
import os
import sqlite3
import time

DB_PATH = os.environ.get("REPORTFIX_DB") or os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "reportfix.db")
SCHEMA_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "schema.sql")

# --- reference data (these become rows in the lookup tables) -----------------------------
DEPARTMENTS = [
    ("EE", "Electrical Engineering", 1),
    ("CSE", "Computer Science & Engineering", 1),
    ("IS", "Information Systems", 1),
    ("Library", "Library", 1),
    ("Cafeteria", "Cafeteria", 1),
    ("Labs", "Laboratories", 1),
    ("Admin (Welfare)", "Administration - Welfare Desk", 0),
    ("Needs Rerouting", "Awaiting Admin Rerouting", 0),
]
PRIORITY_LEVELS = [(1, "P1 Critical", 100.0), (2, "P2 High", 70.0), (3, "P3 Normal", 40.0), (4, "P4 Low", 15.0)]
STATUSES = [("New", 1), ("Acknowledged", 1), ("In Progress", 1), ("Resolved", 1),
            ("Reopened", 1), ("Closed", 0), ("Rejected (Fake)", 0)]
TRANSITIONS = [
    ("New", "Acknowledged"), ("New", "In Progress"), ("New", "Resolved"), ("New", "Rejected (Fake)"),
    ("Acknowledged", "In Progress"), ("Acknowledged", "Resolved"), ("Acknowledged", "Rejected (Fake)"),
    ("In Progress", "Acknowledged"), ("In Progress", "Resolved"), ("In Progress", "Rejected (Fake)"),
    ("Resolved", "Closed"), ("Resolved", "Reopened"), ("Resolved", "In Progress"), ("Resolved", "Rejected (Fake)"),
    ("Reopened", "Acknowledged"), ("Reopened", "In Progress"), ("Reopened", "Resolved"),
    ("Reopened", "Closed"), ("Reopened", "Rejected (Fake)"),
]
TABLES_IN_DROP_ORDER = [
    "confidential_reveals", "flags", "audit_log", "notes", "trust_ledger", "votes", "memberships",
    "reports", "issues", "places", "users", "status_transitions", "issue_statuses", "issue_types",
    "priority_levels", "departments",
]
VIEWS = ["v_public_issues", "v_issue_crowd", "v_vote_tally", "v_dept_reliability", "v_hotspots",
         "v_timeline", "v_audit_readable", "v_trust_mismatch"]


def get_db():
    conn = sqlite3.connect(DB_PATH, timeout=10.0, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode = WAL;")
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


def add_note(c, issue_id, author_id, text, kind, now=None):
    c.execute("INSERT INTO notes (issue_id, author_id, text, kind, created_at) VALUES (?, ?, ?, ?, ?)",
              (issue_id, author_id, text, kind, now or time.time()))


def add_audit(c, actor_id, action, target_type, target_id, detail, now=None):
    c.execute("INSERT INTO audit_log (actor_id, action, target_type, target_id, detail, created_at) "
              "VALUES (?, ?, ?, ?, ?, ?)",
              (actor_id, action, target_type, str(target_id), detail, now or time.time()))


def base_impact(c, level):
    row = c.execute("SELECT base_impact FROM priority_levels WHERE level = ?", (level,)).fetchone()
    return row[0] if row else 40.0


def init_db():
    conn = get_db()
    with open(SCHEMA_PATH, encoding="utf-8") as f:
        conn.executescript(f.read())
    c = conn.cursor()
    c.executemany("INSERT OR IGNORE INTO departments VALUES (?, ?, ?)", DEPARTMENTS)
    c.executemany("INSERT OR IGNORE INTO priority_levels VALUES (?, ?, ?)", PRIORITY_LEVELS)
    c.executemany("INSERT OR IGNORE INTO issue_statuses VALUES (?, ?)", STATUSES)
    c.executemany("INSERT OR IGNORE INTO status_transitions VALUES (?, ?)", TRANSITIONS)
    from backend import triage
    c.executemany("INSERT OR IGNORE INTO issue_types VALUES (?, ?)", list(triage.TYPE_LABEL.items()))
    conn.commit()
    conn.close()


def drop_everything():
    conn = get_db()
    conn.execute("PRAGMA foreign_keys = OFF;")
    for v in VIEWS:
        conn.execute(f"DROP VIEW IF EXISTS {v}")
    for t in TABLES_IN_DROP_ORDER:
        conn.execute(f"DROP TABLE IF EXISTS {t}")
    conn.commit()
    conn.close()


def seed_data(reset=False):
    if reset:
        drop_everything()
    init_db()
    conn = get_db()
    c = conn.cursor()
    existing = c.execute("SELECT COUNT(*) FROM users").fetchone()[0]
    now = time.time()
    if existing == 0:
        users = [
            ("system", "ReportFix System", "system", None, 50.0, 0),
            ("s1", "Ali (Student, 50)", "student", None, 50.0, 0),
            ("s2", "Bilal (Student, 50)", "student", None, 50.0, 0),
            ("s3", "Zainab (High Trust, 85)", "student", None, 85.0, 0),
            ("s4", "Hamza (Low Trust, 25)", "student", None, 25.0, 0),
            ("s5", "Sara (New, 50)", "student", None, 50.0, 1),
            ("student_ali", "Ali Khan (Student)", "student", None, 50.0, 0),
            ("student_bilal", "Bilal Ahmed (Student)", "student", None, 50.0, 0),
            ("student_zainab", "Zainab Fatima (High Trust)", "student", None, 85.0, 0),
            ("student_hamza", "Hamza Tariq (Low Trust)", "student", None, 25.0, 0),
            ("student_sara", "Sara Noor (New Account)", "student", None, 50.0, 1),
            ("staff_cse", "Engr. Asad (CSE Staff)", "staff", "CSE", 75.0, 0),
            ("staff_ee", "Engr. Bilal (EE Staff)", "staff", "EE", 75.0, 0),
            ("staff_is", "Engr. Fahad (IS Staff)", "staff", "IS", 75.0, 0),
            ("staff_lib", "Ms. Nabila (Library Staff)", "staff", "Library", 75.0, 0),
            ("staff_cafe", "Chef Rasheed (Cafeteria Staff)", "staff", "Cafeteria", 75.0, 0),
            ("staff_labs", "Tariq Sahab (Labs Staff)", "staff", "Labs", 75.0, 0),
            ("admin_user", "Campus Administrator", "admin", None, 99.0, 0),
            ("admin", "Campus Administrator", "admin", None, 99.0, 0),
        ]
        for uid, name, role, dept, trust, is_new in users:
            c.execute("INSERT INTO users VALUES (?, ?, ?, ?, ?, ?, ?)",
                      (uid, name, role, dept, trust, is_new, now))

        # Seed initial trust ledgers
        for uid, name, role, dept, trust, is_new in users:
            if role == "student":
                c.execute("INSERT INTO trust_ledger (user_id, delta, reason, issue_id, created_at) VALUES (?, ?, ?, ?, ?)",
                          (uid, trust - 50.0 if trust != 50.0 else 0.0, "Initial baseline trust", None, now))

        # Seed places
        places = [
            ("Lab 1", "Lab 1", "Labs"),
            ("Lab 2", "Lab 2", "Labs"),
            ("Lab 3", "Lab 3", "Labs"),
            ("Lab 4", "Lab 4", "Labs"),
            ("Lab 5", "Lab 5", "Labs"),
            ("CSE Block", "CSE Block", "CSE"),
            ("EE Block", "EE Block", "EE"),
            ("IS Block", "IS Block", "IS"),
            ("Library", "Library", "Library"),
            ("Cafeteria", "Cafeteria", "Cafeteria"),
            ("Admin Block", "Admin Block", "IS"),
            ("Main Gate", "Main Gate", "EE"),
            ("Hostel", "Hostel", "EE"),
        ]
        for pid, name, odept in places:
            c.execute("INSERT INTO places VALUES (?, ?, ?)", (pid, name, odept))

        # Places seeded, zero dummy issues
    conn.commit()
    conn.close()



if __name__ == "__main__":
    seed_data(reset=True)
    print("Database initialized and seeded successfully.")
