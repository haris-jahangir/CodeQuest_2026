"""Read-only SQL lab: the main retrieval queries of the project, plus a safe runner.

The runner opens a separate connection with query_only=ON and an SQLite *authorizer* that only
lets a query read non-sensitive tables/views. Reporter identities of confidential issues are
therefore unreachable from here (they stay behind the logged "Reveal identity" action).
"""
import re
import sqlite3

from backend import db

SAFE_TABLES = {"departments", "places", "issue_types", "priority_levels", "issue_statuses",
               "status_transitions", "flags", "sqlite_master", "sqlite_schema"}
SAFE_VIEWS = {"v_public_issues", "v_hotspots", "v_dept_reliability", "v_vote_tally", "v_issue_crowd", "v_trust_mismatch"}

CANNED = [
    ("Public board, ranked by priority score",
     "SELECT id, place, issue_type, department, priority, priority_score, status\n"
     "FROM v_public_issues\nWHERE status NOT IN ('Closed')\nORDER BY priority_score DESC, updated_at DESC\nLIMIT 20;"),
    ("Campus hotspots (places with the most issues)",
     "SELECT place, issue_count FROM v_hotspots LIMIT 10;"),
    ("Resolution reliability per department",
     "SELECT department, total_resolved, confirmed_closed, reopened, reliability_pct\nFROM v_dept_reliability\nORDER BY reliability_pct DESC;"),
    ("Open issues per department and priority (JOIN + GROUP BY)",
     "SELECT d.code AS department, p.label AS priority, COUNT(*) AS open_issues\n"
     "FROM v_public_issues i\nJOIN departments d ON d.code = i.department\nJOIN priority_levels p ON p.level = i.priority\n"
     "WHERE i.status NOT IN ('Closed')\nGROUP BY d.code, p.label\nORDER BY d.code, p.level;"),
    ("Crowd size per issue (VIEW + JOIN)",
     "SELECT i.id, i.place, i.issue_type, c.affected_count AS students_affected\n"
     "FROM v_public_issues i\nJOIN v_issue_crowd c ON c.issue_id = i.id\nORDER BY c.affected_count DESC\nLIMIT 10;"),
    ("Vote tally for every resolution vote",
     "SELECT issue_id, cycle_no, confirms, disputes, confirm_weight, dispute_weight FROM v_vote_tally;"),
    ("Issues reopened at least once (reliability red flags)",
     "SELECT id, place, issue_type, department, reopen_count, status\nFROM v_public_issues\nWHERE reopen_count > 0\nORDER BY reopen_count DESC;"),
    ("Places that currently have NO open issue (NOT EXISTS)",
     "SELECT p.id FROM places p\nWHERE NOT EXISTS (SELECT 1 FROM v_public_issues i\n"
     "                  WHERE i.place = p.id AND i.status NOT IN ('Closed'))\nORDER BY p.id;"),
    ("Security flags raised (brigading, injection, escalation)",
     "SELECT kind, COUNT(*) AS times FROM flags GROUP BY kind ORDER BY times DESC;"),
    ("Legal status lifecycle (the data behind the trigger)",
     "SELECT from_status, GROUP_CONCAT(to_status, ', ') AS can_move_to\nFROM status_transitions\nGROUP BY from_status;"),
    ("Integrity check: cached trust vs ledger (must be empty)",
     "SELECT * FROM v_trust_mismatch;"),
]


def _authorizer(action, arg1, arg2, dbname, source):
    if action == sqlite3.SQLITE_READ:
        if arg1 in SAFE_TABLES or arg1 in SAFE_VIEWS or source in SAFE_VIEWS:
            return sqlite3.SQLITE_OK
        return sqlite3.SQLITE_DENY
    if action in (sqlite3.SQLITE_SELECT, sqlite3.SQLITE_FUNCTION, sqlite3.SQLITE_RECURSIVE):
        return sqlite3.SQLITE_OK
    return sqlite3.SQLITE_DENY


def run_select(sql, limit=200):
    sql = (sql or "").strip().rstrip(";").strip()
    if not sql:
        raise ValueError("Type a query first.")
    if ";" in sql:
        raise ValueError("One statement at a time.")
    if not re.match(r"(?is)^(select|with)\b", sql):
        raise ValueError("Only SELECT queries are allowed in the lab.")
    conn = db.get_db()
    try:
        conn.execute("PRAGMA query_only = ON")
        conn.set_authorizer(_authorizer)
        cur = conn.execute(sql)
        cols = [d[0] for d in cur.description] if cur.description else []
        rows = [list(r) for r in cur.fetchmany(limit)]
        return {"columns": cols, "rows": rows, "truncated": len(rows) == limit}
    except sqlite3.DatabaseError as e:
        raise ValueError(f"SQLite says: {e} (the lab can only read non-confidential tables and views)")
    finally:
        conn.close()
