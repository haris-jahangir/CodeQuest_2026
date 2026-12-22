-- ReportFix: the main INSERT / UPDATE / DELETE / SELECT statements of the project.
-- The whole file is executed by test_db.py against a fresh database, so every statement is tested.
-- (Python wraps the same statements with parameters; this file shows them in plain SQL.)

-- =========================================================================================
-- 1. INSERT
-- =========================================================================================

-- 1a. A new student account (starts as a "new account" with baseline trust 50)
INSERT INTO users (id, name, role, department, trust_score, is_new, created_at)
VALUES ('student_demo', 'Demo Student', 'student', NULL, 50, 1, strftime('%s', 'now'));

INSERT INTO trust_ledger (user_id, delta, reason, created_at)
VALUES ('student_demo', 0, 'Initial baseline trust', strftime('%s', 'now'));

-- 1b. A student reports a problem: one issue + its report + the reporter's membership
INSERT INTO issues (place, issue_type, department, priority, priority_score, reason, status,
                    confidential, created_at, updated_at, triage_explanation)
VALUES ('Lab 1', 'projector', 'CSE', 3,
        (SELECT base_impact FROM priority_levels WHERE level = 3),
        'Projector not working in Lab 1', 'New', 0,
        strftime('%s', 'now'), strftime('%s', 'now'), '{}');

INSERT INTO reports (issue_id, user_id, raw_text, normalized_text, created_at)
VALUES ((SELECT MAX(id) FROM issues), 'student_demo', 'Lab 1 ka projector kharab hai',
        'lab 1 projector kharab', strftime('%s', 'now'));

INSERT INTO memberships (issue_id, user_id, kind, joined_at)
VALUES ((SELECT MAX(id) FROM issues), 'student_demo', 'reporter', strftime('%s', 'now'));

-- 1c. "Me Too": another student joins the SAME issue instead of creating a duplicate
INSERT INTO memberships (issue_id, user_id, kind, joined_at)
VALUES ((SELECT MAX(id) FROM issues), 's2', 'joiner', strftime('%s', 'now'));

-- 1d. Audit entry written by the application for every sensitive action
INSERT INTO audit_log (actor_id, action, target_type, target_id, detail, created_at)
VALUES ('system', 'DEMO_INSERT', 'issue', (SELECT MAX(id) FROM issues), 'Created by queries.sql', strftime('%s', 'now'));

-- =========================================================================================
-- 2. UPDATE
-- =========================================================================================

-- 2a. Staff move the issue along its lifecycle (the trigger validates every step)
UPDATE issues SET status = 'Acknowledged', updated_at = strftime('%s', 'now') WHERE id = (SELECT MAX(id) FROM issues);
UPDATE issues SET status = 'Resolved', vote_cycle = vote_cycle + 1, resolved_at = strftime('%s', 'now'),
                  updated_at = strftime('%s', 'now')
WHERE id = (SELECT MAX(id) FROM issues);

-- 2b. Affected students vote (upsert: a student may change their vote once per cycle)
INSERT INTO votes (issue_id, user_id, cycle_no, choice, weight, comment, created_at)
VALUES ((SELECT MAX(id) FROM issues), 'student_demo', 1, 'confirm', 0.35, 'Looks fixed', strftime('%s', 'now'))
ON CONFLICT (issue_id, user_id, cycle_no)
DO UPDATE SET choice = excluded.choice, weight = excluded.weight, comment = excluded.comment;

-- 2c. Trust is changed only by adding a ledger row; the trigger updates users.trust_score
INSERT INTO trust_ledger (user_id, delta, reason, issue_id, created_at)
VALUES ('student_demo', 2, 'Vote matched verified resolution', (SELECT MAX(id) FROM issues), strftime('%s', 'now'));

-- 2d. Admin raises the priority of an issue (score comes from the priority_levels lookup table)
UPDATE issues
   SET priority = 2,
       priority_score = (SELECT base_impact FROM priority_levels WHERE level = 2),
       updated_at = strftime('%s', 'now')
 WHERE id = (SELECT MAX(id) FROM issues);

-- 2e. Reopen after enough credible disputes
UPDATE issues SET status = 'Reopened', reopen_count = reopen_count + 1, updated_at = strftime('%s', 'now')
WHERE id = (SELECT MAX(id) FROM issues);

-- =========================================================================================
-- 3. DELETE
-- =========================================================================================

-- 3a. A joiner withdraws their "Me Too" (the original reporter cannot be removed this way)
DELETE FROM memberships
 WHERE kind = 'joiner' AND user_id = 's2' AND issue_id = (SELECT MAX(id) FROM issues);

-- 3b. Removing an issue removes everything that hangs off it (ON DELETE CASCADE)
INSERT INTO issues (place, issue_type, department, priority, priority_score, reason, status,
                    confidential, created_at, updated_at, triage_explanation)
VALUES ('Lab 2', 'fan', 'Labs', 4, 15, 'throw-away row', 'New', 0, strftime('%s', 'now'), strftime('%s', 'now'), '{}');
INSERT INTO reports (issue_id, user_id, raw_text, normalized_text, created_at)
VALUES ((SELECT MAX(id) FROM issues), 's1', 'fan slow', 'fan slow', strftime('%s', 'now'));
DELETE FROM issues WHERE id = (SELECT MAX(id) FROM issues);   -- its report disappears too

-- =========================================================================================
-- 4. SELECT (retrieval)
-- =========================================================================================

-- 4a. Public board ranked by crowd priority (view hides confidential and fake reports)
SELECT id, place, issue_type, department, priority, priority_score, status
  FROM v_public_issues
 WHERE status <> 'Closed'
 ORDER BY priority_score DESC, updated_at DESC;

-- 4b. Department queue (staff see only their own department)
SELECT i.id, i.place, t.label AS problem, i.priority, i.status
  FROM v_public_issues i
  JOIN issue_types t ON t.code = i.issue_type
 WHERE i.department = 'IS' AND i.status NOT IN ('Closed')
 ORDER BY i.priority_score DESC;

-- 4c. "My issues": every issue a student reported OR joined
SELECT i.id, i.place, i.status, m.kind
  FROM memberships m
  JOIN issues i ON i.id = m.issue_id
 WHERE m.user_id = 's1'
 ORDER BY i.updated_at DESC;

-- 4d. Why does this student have this trust score? (explainable ledger)
SELECT u.name, u.trust_score, t.delta, t.reason, t.created_at
  FROM users u
  JOIN trust_ledger t ON t.user_id = u.id
 WHERE u.id = 's1'
 ORDER BY t.created_at;

-- 4e. Resolution vote tally per issue (aggregate view)
SELECT * FROM v_vote_tally;

-- 4f. Department reliability dashboard
SELECT department, total_resolved, confirmed_closed, reopened, reliability_pct
  FROM v_dept_reliability
 ORDER BY reliability_pct DESC;

-- 4g. Hotspots: places with 2 or more issues (GROUP BY + HAVING lives in the view's consumer)
SELECT place, issue_count FROM v_hotspots WHERE issue_count >= 2;

-- 4h. Window function: top-ranked issue inside each department
SELECT department, id, place, priority_score
  FROM (SELECT i.*, RANK() OVER (PARTITION BY department ORDER BY priority_score DESC) AS rnk
          FROM v_public_issues i
         WHERE status <> 'Closed')
 WHERE rnk = 1;

-- 4i. Anti-join: students who have never reported anything
SELECT u.id, u.name
  FROM users u
 WHERE u.role = 'student'
   AND NOT EXISTS (SELECT 1 FROM memberships m WHERE m.user_id = u.id);

-- 4j. Confidential welfare queue (admin only; reporter stays anonymous: no join to users)
SELECT id, place, reason, status, created_at
  FROM issues
 WHERE confidential = 1
 ORDER BY created_at;

-- 4k. Security: new accounts voting together (brigading signal)
SELECT v.issue_id, COUNT(*) AS new_account_votes
  FROM votes v
  JOIN users u ON u.id = v.user_id
 WHERE u.is_new = 1
 GROUP BY v.issue_id
HAVING COUNT(*) >= 2;
