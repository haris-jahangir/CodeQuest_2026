"""Live "attack the database" checks.

Each scenario tries to do something the schema must forbid (or proves a trigger/view works).
Everything runs inside a transaction that is ROLLED BACK, so the real data is never touched.
Used by test_db.py and by the Database tab in the web UI (GET /api/db/integrity).
"""
import sqlite3
import time

from backend import db

PROBE_TYPE = "__probe__"


def _fixture(c, status="New", confidential=0, place="Lab 5", dept="Labs", reporter="s1"):
    """Creates a throw-away issue (+ reporter membership) inside the open transaction."""
    now = time.time()
    c.execute("INSERT OR IGNORE INTO issue_types VALUES (?, ?)", (PROBE_TYPE, "Probe"))
    c.execute(
        "INSERT INTO issues (place, issue_type, department, priority, priority_score, reason, status, confidential,"
        " created_at, updated_at, triage_explanation) VALUES (?, ?, ?, 3, 40, 'probe', ?, ?, ?, ?, '{}')",
        (place, PROBE_TYPE, "Admin (Welfare)" if confidential else dept, status, confidential, now, now))
    iid = c.lastrowid
    c.execute("INSERT INTO memberships VALUES (?, ?, 'reporter', ?)", (iid, reporter, now))
    return iid


def _expect_error(sql, params_fn, must_contain):
    """Scenario that must be REJECTED by the database."""
    def run(c):
        params = params_fn(c) if callable(params_fn) else params_fn
        try:
            c.execute(sql, params)
        except sqlite3.IntegrityError as e:
            ok = must_contain.lower() in str(e).lower()
            return ok, f"REJECTED: {e}"
        return False, "NOT rejected (the database accepted it!)"
    return run


def _scenario_status_jump(c):
    iid = _fixture(c)
    try:
        c.execute("UPDATE issues SET status = 'Closed' WHERE id = ?", (iid,))
    except sqlite3.IntegrityError as e:
        c.execute("UPDATE issues SET status = 'Resolved' WHERE id = ?", (iid,))  # legal move still works
        return "Illegal status transition" in str(e), f"REJECTED: {e} (New -> Resolved is still allowed)"
    return False, "NOT rejected"


def _scenario_vote_non_member(c):
    iid = _fixture(c, status="Resolved")
    try:
        c.execute("INSERT INTO votes (issue_id, user_id, cycle_no, choice, weight, created_at) VALUES (?, 's2', 1, 'dispute', 1, 0)", (iid,))
    except sqlite3.IntegrityError as e:
        return "only affected students" in str(e).lower(), f"REJECTED: {e}"
    return False, "NOT rejected"


def _scenario_vote_wrong_status(c):
    iid = _fixture(c, status="New")
    try:
        c.execute("INSERT INTO votes (issue_id, user_id, cycle_no, choice, weight, created_at) VALUES (?, 's1', 1, 'confirm', 1, 0)", (iid,))
    except sqlite3.IntegrityError as e:
        return "only while the issue is resolved" in str(e).lower(), f"REJECTED: {e}"
    return False, "NOT rejected"


def _scenario_bad_choice(c):
    iid = _fixture(c, status="Resolved")
    try:
        c.execute("INSERT INTO votes (issue_id, user_id, cycle_no, choice, weight, created_at) VALUES (?, 's1', 1, 'maybe', 1, 0)", (iid,))
    except sqlite3.IntegrityError as e:
        return "check constraint" in str(e).lower(), f"REJECTED: {e}"
    return False, "NOT rejected"


def _scenario_duplicate_open(c):
    _fixture(c)
    now = time.time()
    try:
        c.execute(
            "INSERT INTO issues (place, issue_type, department, priority, priority_score, reason, status, confidential,"
            " created_at, updated_at, triage_explanation) VALUES ('Lab 5', ?, 'Labs', 3, 40, 'dup', 'New', 0, ?, ?, '{}')",
            (PROBE_TYPE, now, now))
    except sqlite3.IntegrityError as e:
        return "unique" in str(e).lower(), f"REJECTED: {e}"
    return False, "NOT rejected"


def _scenario_audit(sql):
    def run(c):
        db.add_audit(c, "system", "PROBE", "system", "0", "probe")
        try:
            c.execute(sql)
        except sqlite3.IntegrityError as e:
            return "append-only" in str(e), f"REJECTED: {e}"
        return False, "NOT rejected"
    return run


def _scenario_trust_clamp(c):
    c.execute("INSERT INTO trust_ledger (user_id, delta, reason, created_at) VALUES ('s2', -500, 'probe', 0)")
    score = c.execute("SELECT trust_score FROM users WHERE id = 's2'").fetchone()[0]
    return score == 0.0, f"users.trust_score recomputed by trigger = {score} (50 + ledger, clamped to 0..100)"


def _scenario_trust_sync(c):
    before = c.execute("SELECT trust_score FROM users WHERE id = 's1'").fetchone()[0]
    c.execute("INSERT INTO trust_ledger (user_id, delta, reason, created_at) VALUES ('s1', -10, 'probe', 0)")
    after = c.execute("SELECT trust_score FROM users WHERE id = 's1'").fetchone()[0]
    return abs((before - 10) - after) < 1e-9, f"ledger -10 moved the cached score {before} -> {after} with no application code"


def _scenario_confidential_reroute(c):
    iid = _fixture(c, confidential=1, place="Hostel")
    try:
        c.execute("UPDATE issues SET department = 'EE' WHERE id = ?", (iid,))
    except sqlite3.IntegrityError as e:
        return "must stay with admin" in str(e).lower(), f"REJECTED: {e}"
    return False, "NOT rejected"


def _scenario_join_confidential(c):
    iid = _fixture(c, confidential=1, place="Hostel")
    try:
        c.execute("INSERT INTO memberships VALUES (?, 's2', 'joiner', 0)", (iid,))
    except sqlite3.IntegrityError as e:
        return "can join a confidential" in str(e).lower(), f"REJECTED: {e}"
    return False, "NOT rejected"


def _scenario_two_reporters(c):
    iid = _fixture(c)
    try:
        c.execute("INSERT INTO memberships VALUES (?, 's2', 'reporter', 0)", (iid,))
    except sqlite3.IntegrityError as e:
        return "unique" in str(e).lower(), f"REJECTED: {e}"
    return False, "NOT rejected"


def _scenario_cascade(c):
    iid = _fixture(c)
    c.execute("INSERT INTO reports (issue_id, user_id, raw_text, normalized_text, created_at) VALUES (?, 's1', 'x', 'x', 0)", (iid,))
    c.execute("INSERT INTO notes (issue_id, author_id, text, kind, created_at) VALUES (?, 's1', 'x', 'staff_note', 0)", (iid,))
    c.execute("DELETE FROM issues WHERE id = ?", (iid,))
    left = c.execute("SELECT (SELECT COUNT(*) FROM reports WHERE issue_id=?) + (SELECT COUNT(*) FROM notes WHERE issue_id=?)"
                     " + (SELECT COUNT(*) FROM memberships WHERE issue_id=?)", (iid, iid, iid)).fetchone()[0]
    return left == 0, f"DELETE of the issue removed its reports, notes and memberships too ({left} orphans left)"


def _scenario_public_view(c):
    _fixture(c, confidential=1, place="Hostel")
    leaked = c.execute("SELECT COUNT(*) FROM v_public_issues WHERE confidential = 1").fetchone()[0]
    return leaked == 0, f"v_public_issues returned {leaked} confidential rows"


def _scenario_trust_view(c):
    rows = c.execute("SELECT COUNT(*) FROM v_trust_mismatch").fetchone()[0]
    return rows == 0, f"v_trust_mismatch (cached score vs ledger) has {rows} rows"


SCENARIOS = [
    ("Unknown department", "Foreign key", "issues.department must exist in departments",
     _expect_error("INSERT INTO issues (place, issue_type, department, priority, priority_score, reason, status, confidential, created_at, updated_at, triage_explanation)"
                   " VALUES ('Lab 1', 'wifi', 'Wizards', 3, 40, 'x', 'New', 0, 1, 1, '{}')", (), "foreign key")),
    ("Priority P9", "Foreign key", "issues.priority must exist in priority_levels (1 to 4)",
     _expect_error("INSERT INTO issues (place, issue_type, department, priority, priority_score, reason, status, confidential, created_at, updated_at, triage_explanation)"
                   " VALUES ('Lab 1', 'wifi', 'IS', 9, 40, 'x', 'New', 0, 1, 1, '{}')", (), "foreign key")),
    ("Place not on campus", "Foreign key", "issues.place must exist in places (no guessing)",
     _expect_error("INSERT INTO issues (place, issue_type, department, priority, priority_score, reason, status, confidential, created_at, updated_at, triage_explanation)"
                   " VALUES ('Lab 9', 'wifi', 'IS', 3, 40, 'x', 'New', 0, 1, 1, '{}')", (), "foreign key")),
    ("Staff with no department", "CHECK", "a staff user must have a department",
     _expect_error("INSERT INTO users (id, name, role, department, trust_score, is_new, created_at) VALUES ('t1', 'T', 'staff', NULL, 50, 0, 0)", (), "check constraint")),
    ("Trust score 500", "CHECK", "users.trust_score must be between 0 and 100",
     _expect_error("INSERT INTO users (id, name, role, department, trust_score, is_new, created_at) VALUES ('t2', 'T', 'student', NULL, 500, 0, 0)", (), "check constraint")),
    ("Empty complaint text", "CHECK", "reports.raw_text cannot be blank",
     _expect_error("INSERT INTO reports (issue_id, user_id, raw_text, normalized_text, created_at) VALUES (1, 's1', '   ', '', 0)", (), "check constraint")),
    ("Reveal identity without a reason", "CHECK", "confidential_reveals.reason cannot be blank",
     lambda c: _expect_error("INSERT INTO confidential_reveals (issue_id, admin_id, reason, created_at) VALUES (?, 'admin', '  ', 0)",
                             lambda cc: (_fixture(cc),), "check constraint")(c)),
    ("Same problem reported twice while open", "Partial UNIQUE index", "one open issue per (place, problem type)", _scenario_duplicate_open),
    ("Two original reporters on one issue", "Partial UNIQUE index", "an issue has exactly one reporter", _scenario_two_reporters),
    ("Skip the lifecycle (New -> Closed)", "Trigger", "status changes must follow status_transitions", _scenario_status_jump),
    ("Vote by a student who is not affected", "Trigger", "only members of an issue may vote", _scenario_vote_non_member),
    ("Vote before the fix is claimed", "Trigger", "voting opens only when status is Resolved", _scenario_vote_wrong_status),
    ("Vote 'maybe'", "CHECK", "choice is confirm or dispute", _scenario_bad_choice),
    ("Edit an audit entry", "Trigger", "audit_log is append-only", _scenario_audit("UPDATE audit_log SET detail = 'hacked'")),
    ("Delete the audit trail", "Trigger", "audit_log is append-only", _scenario_audit("DELETE FROM audit_log")),
    ("Reroute a confidential report to a department", "Trigger", "confidential issues stay with Admin (Welfare)", _scenario_confidential_reroute),
    ("Join a confidential report with Me Too", "Trigger", "nobody can join a confidential issue", _scenario_join_confidential),
    ("Ledger entry updates the cached trust score", "Trigger (positive)", "users.trust_score = 50 + SUM(ledger)", _scenario_trust_sync),
    ("Trust cannot go below 0", "Trigger (positive)", "score is clamped to 0..100", _scenario_trust_clamp),
    ("Delete an issue", "ON DELETE CASCADE", "children rows disappear with the parent", _scenario_cascade),
    ("Public board view hides confidential", "View", "v_public_issues never shows confidential rows", _scenario_public_view),
    ("Cached trust equals ledger everywhere", "View", "v_trust_mismatch must be empty", _scenario_trust_view),
]


def run_all():
    """Runs every scenario in its own rolled-back transaction. Returns a list of result dicts."""
    results = []
    for title, mechanism, rule, fn in SCENARIOS:
        conn = db.get_db()
        conn.isolation_level = None  # manual transaction control
        conn.execute("BEGIN")
        try:
            ok, response = fn(conn.cursor())
        except Exception as e:  # a scenario crashing is a failed scenario, not a crashed server
            ok, response = False, f"ERROR in check: {type(e).__name__}: {e}"
        finally:
            conn.execute("ROLLBACK")
            conn.close()
        results.append({"title": title, "mechanism": mechanism, "rule": rule, "passed": bool(ok), "response": response})
    return results


if __name__ == "__main__":
    db.init_db()
    out = run_all()
    for r in out:
        print(("PASS " if r["passed"] else "FAIL ") + f"[{r['mechanism']}] {r['title']}: {r['response']}")
    print(f"{sum(r['passed'] for r in out)}/{len(out)} passed")
