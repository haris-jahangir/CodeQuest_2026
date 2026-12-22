"""Database-level tests: constraints, triggers, views, and every statement in sql/queries.sql."""
import os
import sys
import tempfile
import unittest

# Use a throw-away database file so the tests never touch reportfix.db
_tmp = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
_tmp.close()
os.environ["REPORTFIX_DB"] = _tmp.name
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from backend import db, dbcheck  # noqa: E402


class TestDatabaseLayer(unittest.TestCase):
    def setUp(self):
        db.seed_data(reset=True)

    def test_every_integrity_attack_is_stopped(self):
        results = dbcheck.run_all()
        failed = [r for r in results if not r["passed"]]
        self.assertEqual(failed, [], failed)
        self.assertGreaterEqual(len(results), 20)

    def test_rollback_leaves_no_trace(self):
        dbcheck.run_all()
        conn = db.get_db()
        for t in ("issues", "reports", "memberships", "votes", "notes", "audit_log", "trust_ledger"):
            n = conn.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0]
            expected = conn.execute("SELECT COUNT(*) FROM users WHERE role = 'student'").fetchone()[0] if t == "trust_ledger" else 0
            self.assertEqual(n, expected, t)
        conn.close()

    def test_queries_file_runs_end_to_end(self):
        conn = db.get_db()
        with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "sql", "queries.sql"), encoding="utf-8") as f:
            conn.executescript(f.read())
        # the throw-away issue from 3b is gone with its report; the demo issue remains
        self.assertEqual(conn.execute("SELECT COUNT(*) FROM issues").fetchone()[0], 1)
        self.assertEqual(conn.execute("SELECT COUNT(*) FROM reports").fetchone()[0], 1)
        self.assertEqual(conn.execute("SELECT status FROM issues").fetchone()[0], "Reopened")
        # trust trigger: +2 from the vote reward
        self.assertEqual(conn.execute("SELECT trust_score FROM users WHERE id = 'student_demo'").fetchone()[0], 52.0)
        self.assertEqual(conn.execute("SELECT COUNT(*) FROM v_trust_mismatch").fetchone()[0], 0)
        conn.close()

    def test_reference_data_matches_python_constants(self):
        from backend import logic
        conn = db.get_db()
        rows = dict(conn.execute("SELECT level, base_impact FROM priority_levels").fetchall())
        self.assertEqual(rows, {int(k): float(v) for k, v in logic.PRIORITY_BASE_IMPACT.items()})
        conn.close()


if __name__ == "__main__":
    unittest.main(verbosity=2)
