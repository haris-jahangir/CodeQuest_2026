# ReportFix: Final Database Project Report

## Contents

- 1. Introduction
- 2. Problem Description
- 3. Proposed Solution
- 4. System Architecture
- 5. Database Design and Entity Relationship Diagram
- 6. Normalization
- 7. Constraints, Indexes, Triggers and Views
- 8. Implementation of the Core Functions
- 9. Supporting Mechanisms: Trust, Audit and Abuse Detection
- 10. SQL Operations
- 11. Web Front End
- 12. Testing and Verification
- 13. Challenges Encountered and Resolutions
- 14. Deviations from the Proposal, Limitations and Future Work
- 15. Conclusion

## 1. Introduction

### 1.1 Background

Educational institutions handle a continuous stream of maintenance complaints: faulty lab equipment, wireless network outages, electrical faults and water problems. At the MCS campus these complaints are still carried by manual registers, telephone calls and informal messages. A complaint made through such channels has no unique identity, no recorded owner, no measurable priority and no verifiable outcome. ReportFix is a relational database system developed for the course Database Systems (CS-220), BESE 31 B, Fall 2026, under Lecturer Sehrish Ferdous. It replaces these informal channels with a single, constrained and auditable store of campus issues.

### 1.2 Objectives

The project set out to achieve the following objectives, taken from the approved proposal of 25 November 2026:

- to register every campus place under a unique identifier mapped to the department responsible for it;
- to prevent duplicate records by grouping repeated complaints about the same place and problem type into one issue;
- to compute an issue priority from its impact level and the number of affected students, so that safety hazards always remain at the top of every queue;
- to let the affected students verify or dispute a claimed resolution, and to reopen the issue automatically when the dispute is justified;
- to isolate confidential complaints (ragging, harassment, bullying) so that they are visible only to the designated administrator;
- to provide an administrative dashboard with department counts, resolution reliability, hotspots and pending tickets.

### 1.3 Scope and Technology

The deliverable is a complete database application: an entity relationship design, a relational schema in Third Normal Form, an SQL database with the full set of constraint types, a set of tested queries, a web interface, and this report. The database engine is SQLite in write-ahead logging mode with foreign key enforcement enabled; the proposal permits MySQL or SQLite. The application layer is written in Python with the FastAPI framework, and the interface is a single-page application written in plain JavaScript. The database design is the central part of the work. The application code is deliberately thin: wherever a rule can be enforced by the database, it is enforced there.

## 2. Problem Description

Campus maintenance complaints at MCS, such as broken laboratory equipment, wireless outages, power faults or water problems, are handled through manual registers, telephone calls or informal messages. Four consequences follow from the absence of a central database.

**Duplicate records.** When a fault occurs in a shared place such as Laboratory 3, dozens of students report the same fault independently. Each report becomes a separate record, so the staff queue is cluttered with copies of one problem.

**No visible urgency.** Because duplicates are not grouped and no priority is recorded, it is impossible to see which issues are genuinely urgent. A single spark from an electrical socket and a dozen requests for a replacement marker look identical in a register.

**Unverified closure.** Maintenance staff may mark a complaint as resolved in the records without repairing the fault, and the students who raised it have no means of verifying or disputing the closure.

**Unsafe reporting of sensitive matters.** Complaints of ragging, harassment or bullying cannot be reported safely, because the existing channels provide neither privacy protection nor role-based data isolation.

The table below shows how each problem was converted into a database design decision.

| Problem | Missing capability | Database mechanism adopted |
|---|---|---|
| Repeated reports of one fault | A rule permitting one open issue per place and problem type | Partial UNIQUE index on `issues(place, issue_type)` |
| Urgency not visible | Recorded priority and crowd size | `priority_levels` table and a stored, recalculated `priority_score` |
| False resolution | Verification by those affected | `votes` table with eligibility triggers and an automatic reopen rule |
| Unsafe sensitive reports | Isolation by role | `confidential` flag, administrator-pinning triggers and public views that exclude such issues |
| No central record | A single trustworthy store | Sixteen related tables with keys, constraints and an append-only audit log |

## 3. Proposed Solution

ReportFix organises, de-duplicates and verifies campus issue reports inside a relational database. Every campus place (Laboratories 1 to 5, the Library, the Cafeteria and the academic blocks) is stored under a unique identifier and mapped to its responsible department (EE, CSE, IS, Library, Cafeteria or Labs). When a student submits a complaint, the system checks whether an open issue already exists for that location and problem type. If one exists, the student is linked to it as an affected member (the "Me Too" action) instead of a new record being created, and the crowd priority of the issue increases. When staff mark an issue as resolved, only the affected students receive a ballot to confirm or dispute the repair; if the disputes outweigh the confirmations, the issue is reopened automatically. Sensitive complaints are flagged as confidential and isolated so that only the administrator can see them.

The solution differs from a conventional record-keeping application in one respect. The rules above are not left to the application program alone. They are declared inside the database as keys, constraints, partial unique indexes, triggers and views, so that the database rejects an invalid state even if the application contains an error or if another program writes to the same file. Section 12 demonstrates this with twenty-two deliberate attacks on the database, all of which are refused.

## 4. System Architecture

### 4.1 Layers

The system has four layers.

1. **Presentation layer.** A single-page application in JavaScript. It renders the screens appropriate to the role of the signed-in user (student, staff or administrator) and communicates with the server only through HTTP requests.
2. **Application layer.** A FastAPI service. It validates requests, interprets the text of a complaint, calls the logic functions that compute priority and trust, and issues SQL statements. It performs authorisation checks on every endpoint, using the identity of the acting user supplied with each request.
3. **Domain logic.** A triage module that classifies a complaint and resolves its place, a logic module that computes crowd priority, trust weights and the reopen decision, and a database module that opens connections, seeds reference data and writes the standard note and audit rows.
4. **Data layer.** The SQLite database defined by `backend/schema.sql`. This layer holds the keys, constraints, triggers and views that guarantee consistency whatever the layers above do.

### 4.2 Life of a Complaint

The path of a single complaint shows how the layers cooperate.

1. A student enters free text, for example "Lab 3 mein wifi nahi chal raha", which mixes English and Roman Urdu.
2. The triage module normalises the text (case, punctuation, common spelling variants), recognises the place (Laboratory 3) and the problem type (network), assigns a priority level from P1 to P4, and decides whether the complaint is confidential. Text that attempts to manipulate the classifier is recognised and flagged rather than obeyed. A place that cannot be resolved is not guessed: the issue is routed to the pseudo-department "Needs Rerouting" for the administrator.
3. The application looks for an open, non-confidential issue with the same place and problem type. If one exists, the student is inserted into `memberships` as a joiner and the report text is stored in `reports`. If none exists, one row is inserted into `issues`, one into `reports` and one into `memberships` with the kind "reporter".
4. Crowd priority is recalculated and stored in `issues.priority_score`.
5. A note and an audit entry are written through the shared helpers `add_note` and `add_audit`.
6. The whole request runs inside one transaction. If the database refuses any statement, the transaction is rolled back and the client receives the database's own explanation with the HTTP status 409.

### 4.3 Transactions and Concurrency

SQLite provides serialisable isolation with a single writer at a time. Write-ahead logging allows readers to continue while a write is in progress, which is sufficient for the load of one campus. Every connection executes `PRAGMA foreign_keys = ON`, because SQLite leaves foreign key enforcement disabled by default. Each API request commits as one unit or rolls back as one unit. The integrity checks described in Section 12 use explicit `BEGIN` and `ROLLBACK` so that they leave no trace.

## 5. Database Design and Entity Relationship Diagram

### 5.1 Entity Relationship Diagram

{{ERD}}

The diagram above was generated from the live database by the script `docs/make_erd.py`, which reads `PRAGMA table_info` and `PRAGMA foreign_key_list`. It therefore cannot disagree with the schema. A bar marks the one side of a relationship and a crow's foot marks the many side. Solid lines are structural relationships; dashed lines link records to the user who performed an action. Colours distinguish lookup tables, core entity tables, event tables and log tables.

### 5.2 Entities

The proposal named nine entities: User, Place, Department, Issue, Report, Membership, Vote, Note and AuditLog. All nine are implemented. Normalization (Section 6) added four lookup tables and three support tables, giving sixteen tables in all.

| Table | Purpose | Principal attributes |
|---|---|---|
| `departments` | The responsible bodies, as rows rather than free text | `code` (PK), `full_name` (UNIQUE), `is_routable` |
| `places` | Campus registry of labs, blocks and rooms | `id` (PK), `canonical_name` (UNIQUE), `owner_dept` (FK) |
| `users` | Students, staff, administrators and the system actor | `id` (PK), `name`, `role`, `department` (FK), `trust_score`, `is_new`, `created_at` |
| `priority_levels` | The four impact levels and their base weight | `level` (PK), `label`, `base_impact` |
| `issue_types` | Problem categories with display labels | `code` (PK), `label` |
| `issue_statuses` | The permitted lifecycle states | `status` (PK), `is_open` |
| `status_transitions` | The legal moves between states | `from_status`, `to_status` (composite PK) |
| `issues` | One row per distinct problem | `id` (PK), `place`, `issue_type`, `department`, `priority`, `priority_score`, `status`, `confidential`, `injection_flagged`, `reopen_count`, `vote_cycle`, timestamps, `recurrence_id` |
| `reports` | Every individual complaint text | `id` (PK), `issue_id` (FK), `user_id` (FK), `raw_text`, `normalized_text`, `created_at` |
| `memberships` | Students affected by an issue | `issue_id`, `user_id` (composite PK), `kind`, `joined_at` |
| `votes` | Confirm or dispute ballots | `issue_id`, `user_id`, `cycle_no` (composite key), `choice`, `weight`, `comment` |
| `trust_ledger` | Every change to a student's trust score | `id` (PK), `user_id` (FK), `delta`, `reason`, `issue_id` (FK), `created_at` |
| `notes` | The visible timeline of an issue | `id` (PK), `issue_id` (FK), `author_id` (FK), `text`, `kind`, `created_at` |
| `audit_log` | Append-only record of sensitive actions | `id` (PK), `actor_id` (FK), `action`, `target_type`, `target_id`, `detail`, `created_at` |
| `flags` | Abuse signals such as brigading | `id` (PK), `target_type`, `target_id`, `kind`, `detail`, `created_at` |
| `confidential_reveals` | Record of each identity reveal | `id` (PK), `issue_id` (FK), `admin_id` (FK), `reason`, `created_at` |

### 5.3 Relationships and Cardinalities

| Relationship | Cardinality | Implemented by |
|---|---|---|
| Department owns Place | 1 : N | `places.owner_dept` |
| Department employs Staff User | 1 : N | `users.department` (CHECK permits a department only for staff) |
| Department receives Issue | 1 : N | `issues.department` |
| Place is the location of Issue | 1 : N | `issues.place` |
| Issue Type, Priority Level and Status classify Issue | 1 : N each | `issues.issue_type`, `issues.priority`, `issues.status` |
| Issue is described by Report | 1 : N | `reports.issue_id` |
| User writes Report | 1 : N | `reports.user_id` |
| User is affected by Issue | M : N | associative table `memberships` |
| User votes on Issue | M : N | associative table `votes` |
| Issue has Note; User writes Note | 1 : N; 1 : N | `notes.issue_id`, `notes.author_id` |
| User earns Trust Ledger entries | 1 : N | `trust_ledger.user_id` |
| User performs Audit entry | 1 : N | `audit_log.actor_id` |
| Status leads to Status | M : N | `status_transitions` |
| Issue has Reveal record | 1 : N | `confidential_reveals.issue_id` |
| Issue recurs from earlier Issue | 1 : N (self) | `issues.recurrence_id` |

The two many-to-many relationships, user to issue (affected) and user to issue (votes), are resolved by associative tables whose composite keys prevent a student from being recorded twice for the same issue. The status relationship is also many-to-many and is resolved by `status_transitions`, which holds the lifecycle as data.

## 6. Normalization

The first working version of the database stored most facts as free text and repeated several of them in many rows. It was analysed using functional dependencies and normalised step by step. This section records each step and the evidence for it.

### 6.1 Unnormalized Form to First Normal Form

A relation is in First Normal Form when every attribute holds a single atomic value and there are no repeating groups. The earliest design recorded the affected students of an issue as a list inside the issue ("reporters: ali, bilal, sara"). That is a repeating group: it cannot be searched by student, it cannot enforce that a student appears once, and it makes the "Me Too" action an in-place edit of text. The list was moved to its own relation, `memberships(issue_id, user_id, kind, joined_at)`, with one row per student per issue. The same principle governs the other event data: each vote, note, ledger entry and report is its own row and never an entry in a list.

One attribute is deliberately kept as a structured value. `issues.triage_explanation` holds a JSON snapshot of the reasons the triage engine gave for its decision. It is written once, kept only for audit, and is never searched, filtered or joined, so it is treated as one opaque value and does not violate the intent of the normal form.

### 6.2 First to Second Normal Form

A relation is in Second Normal Form when it is in First Normal Form and no non-key attribute depends on only part of a composite key. Only relations with composite keys can violate this, so those were examined.

- In `memberships(issue_id, user_id)`, the attributes `kind` and `joined_at` describe a particular student on a particular issue. They depend on the whole key.
- In `votes(issue_id, user_id, cycle_no)`, the attributes `choice`, `weight`, `comment` and `created_at` depend on all three components. A student may vote again after an issue is reopened, which starts a new cycle. This analysis is the reason `cycle_no` is part of the key and is not a column of `issues`.
- In `status_transitions(from_status, to_status)` there are no other attributes.

No relation required splitting, but the examination determined the shape of the vote key.

### 6.3 Second to Third Normal Form

A relation is in Third Normal Form when it is in Second Normal Form and no non-key attribute depends on another non-key attribute (no transitive dependency A to B to C). The following violations were found in the first version and removed.

| No. | Dependency found | Anomaly it caused | Resolution |
|---|---|---|---|
| 1 | `issues.priority` determines `base_impact`; the value (100, 70, 40 or 15) was stored in every issue row | The value could disagree with the priority; changing the weighting meant updating every row | New table `priority_levels(level, label, base_impact)`; `issues` keeps only `priority` as a foreign key |
| 2 | `notes.author_id` determines `author_name`; the name was copied into every note | Renaming a user left old notes showing the former name | Column removed; the name is obtained by joining `users` in view `v_timeline` |
| 3 | `audit_log.actor_id` determines `actor_name` | The same update anomaly in the audit trail | Column removed; view `v_audit_readable` joins `users`; automatic actions use a real `system` user row |
| 4 | `issues.department` and `places.owner_dept` were free text | A misspelling silently created a new department | New table `departments`; three columns became real foreign keys |
| 5 | `issues.issue_type` determines its display label, which lived in program code and in the interface | The label was repeated in several places | New table `issue_types(code, label)` |
| 6 | The set of statuses and the legal moves between them existed only in `if` statements | The database could not check a status change | Tables `issue_statuses` and `status_transitions`, read by a trigger |

### 6.4 Boyce-Codd Normal Form

Every determinant in every table is a candidate key. The table `places` has two candidate keys, `id` and `canonical_name`, both declared UNIQUE, and no other non-trivial dependency exists. The schema is therefore also in Boyce-Codd Normal Form.

### 6.5 Deliberate Denormalization

Redundancy was retained in five places for stated reasons, and each has a mechanism that prevents it from becoming inconsistent.

| Attribute | Reason for storing it | Mechanism that keeps it correct |
|---|---|---|
| `users.trust_score` | The ledger sum is needed on every vote and page; recomputing it each time is wasteful | Trigger `trg_trust_sync` recomputes it after every ledger insertion; view `v_trust_mismatch` must always be empty |
| `issues.priority_score` | Every queue is ordered by it | Recalculated on each join and vote by the crowd priority function |
| `reports.normalized_text` | Kept so that grouping does not repeat normalisation | Derived from `raw_text` and never edited by hand |
| `issues.triage_explanation` | Audit snapshot of the classification | Written once at creation |
| `flags.target_id` | One table records signals about either an issue or a user, so it cannot be a true foreign key | A CHECK limits `target_type`; recorded as a known compromise |

## 7. Constraints, Indexes, Triggers and Views

The schema file `backend/schema.sql` defines sixteen tables, thirteen indexes, nine triggers and eight views.

### 7.1 Constraints

| Constraint | Count | Representative examples |
|---|---|---|
| PRIMARY KEY | 16 | `users.id`; `memberships(issue_id, user_id)`; `status_transitions(from_status, to_status)` |
| FOREIGN KEY | 23 | `issues.place` to `places`; `votes.user_id` to `users` with ON DELETE CASCADE; `issues.recurrence_id` to `issues` with ON DELETE SET NULL |
| NOT NULL | 69 | Every attribute that must always hold a value |
| UNIQUE (including partial indexes) | 6 | `departments.full_name`; `votes(issue_id, user_id, cycle_no)`; one open issue per place and type; one reporter per issue |
| CHECK | 25 | `role IN ('student','staff','admin','system')`; `trust_score BETWEEN 0 AND 100`; `choice IN ('confirm','dispute')`; `(role = 'staff') = (department IS NOT NULL)`; `length(trim(raw_text)) > 0` |
| DEFAULT | 8 | `status` 'New'; `trust_score` 50; `reopen_count` 0; `confidential` 0 |

Two of the CHECK constraints deserve comment. The expression `(role = 'staff') = (department IS NOT NULL)` states in one line that staff, and only staff, belong to a department. The expression `length(trim(raw_text)) > 0` prevents a complaint consisting only of spaces from being stored.

The foreign keys use three referential actions. ON DELETE CASCADE is used for rows that have no meaning without their parent: reports, notes, memberships, votes and reveal records belong to an issue and are removed with it. ON DELETE SET NULL is used where history should survive: a ledger entry remains after the issue that caused it is removed, and a recurrence link is cleared. Where neither is appropriate the default restriction applies, so a department that still owns places cannot be deleted.

### 7.2 Indexes

Thirteen indexes cover every foreign key used in joins and every column used for ranking or lookup, for example the priority score used to order queues, the status used to filter open issues, and the user column used for "my issues". Two are partial unique indexes that express business rules (Section 8.2).

### 7.3 Triggers

A CHECK constraint sees only the row being written. Rules that must consult another table are therefore implemented as triggers.

| Trigger | Rule enforced |
|---|---|
| `trg_status_lifecycle` | A status change must exist as a row in `status_transitions` |
| `trg_vote_only_members` | Only a student recorded in `memberships` for the issue may vote |
| `trg_vote_only_when_resolved` | A vote is accepted only while the issue is in the Resolved state |
| `trg_confidential_stays_admin_ins` and `trg_confidential_stays_admin_upd` | A confidential issue must remain with the administrator desk and cannot be inserted or rerouted elsewhere |
| `trg_no_join_confidential` | No one may join a confidential issue |
| `trg_audit_no_update` and `trg_audit_no_delete` | The audit log is append-only |
| `trg_trust_sync` | After each ledger insertion, `users.trust_score` becomes 50 plus the sum of that user's ledger, limited to the range 0 to 100 |

### 7.4 Views

| View | Content |
|---|---|
| `v_public_issues` | Issues that may appear on public boards: non-confidential and not rejected as fake. All public queries read this view |
| `v_issue_crowd` | Number of affected students per issue |
| `v_vote_tally` | Confirmations and disputes per issue and cycle |
| `v_dept_reliability` | Per department: resolved issues, confirmed closures, reopenings and reliability percentage |
| `v_hotspots` | Number of issues per place |
| `v_timeline` | Notes joined to author names |
| `v_audit_readable` | Audit entries joined to actor names |
| `v_trust_mismatch` | Users whose cached trust score differs from their ledger; correct operation means this view is empty |

Views remove repeated logic from the application. Before they were introduced, the reliability figure was computed by a program loop that issued a query for each department. It is now a single query.

## 8. Implementation of the Core Functions

### 8.1 Campus Registry

The registry consists of `departments` and `places`. The six routable departments are Electrical Engineering (EE), Computer Science and Engineering (CSE), Information Systems (IS), the Library, the Cafeteria and the Laboratories. Two further rows, "Admin (Welfare)" and "Needs Rerouting", have `is_routable = 0`; they exist so that confidential issues and issues with an unrecognised place can be assigned to a legitimate department row rather than to a null or an invented value.

Each place has a unique identifier and a unique canonical name, and its `owner_dept` is a foreign key. A place therefore cannot refer to a department that does not exist, and an issue takes its department from the place at creation. Spelling variants of a place name are resolved by the triage module to the canonical name before any database access.

```
SELECT p.id, p.canonical_name, d.full_name
FROM places p JOIN departments d ON d.code = p.owner_dept;
```

### 8.2 Duplicate Grouping

An issue represents one problem and is stored once. Every complaint about it is stored as a row of `reports`, and every affected student is a row of `memberships`. The kind of a membership is `reporter` for the student whose report created the issue and `joiner` for each later student.

The rule that prevents duplicates is declared in the database as a partial unique index:

```
CREATE UNIQUE INDEX uq_one_open_issue ON issues(place, issue_type)
WHERE confidential = 0
  AND status IN ('New','Acknowledged','In Progress','Resolved','Reopened');
```

The index applies only to rows that are open and non-confidential. Once an issue is closed, a new issue about the same place and type is allowed, because the fault has genuinely recurred. A second partial unique index allows only one membership of kind `reporter` per issue. The application normally resolves a repeated report by joining the existing issue; the index is the guarantee that holds even if the application fails to do so. A student who joined may withdraw, but the original reporter cannot be removed this way.

### 8.3 Priority Calculation

Priority has two components: the impact level and the crowd.

The impact level is one of four values held in `priority_levels`: P1 Critical (base 100), P2 High (70), P3 Normal (40) and P4 Low (15). The triage module assigns the level by recognising what the complaint describes; hazards such as sparks, smoke or exposed wiring are P1 regardless of the tone of the message.

The crowd component is a logarithmic factor of the trust-weighted number of affected students:

`priority_score = base_impact x (1 + log2(1 + S))`, where S is the sum over affected students of min(w, 1.0)

and where `w` is the trust weight of each student (Section 9.1). Capping each weight at 1.0 means that no single person dominates, and the logarithm means that the benefit of each further student diminishes. A large crowd can therefore raise a minor issue within its own band, but cannot lift it above a genuine safety hazard. The score is stored in `issues.priority_score` and recalculated after every join and vote. Queues are ordered by this column, so the ordering is a single indexed sort.

```
UPDATE issues
   SET priority = 2,
       priority_score = (SELECT base_impact FROM priority_levels WHERE level = 2),
       updated_at = strftime('%s','now')
 WHERE id = 7;
```

### 8.4 Resolution Voting

When staff mark an issue Resolved, the cycle counter `vote_cycle` is incremented and the affected students may cast a ballot. The database enforces who may vote and when:

- the column `choice` accepts only `confirm` or `dispute` (CHECK);
- trigger `trg_vote_only_members` rejects a ballot from a student who is not recorded as affected;
- trigger `trg_vote_only_when_resolved` rejects a ballot while the issue is in any other state;
- the composite key (`issue_id`, `user_id`, `cycle_no`) allows one ballot per student per cycle, and an upsert lets the student change it.

```
INSERT INTO votes (issue_id, user_id, cycle_no, choice, weight, comment, created_at)
VALUES (7, 'student_demo', 1, 'dispute', 0.35, 'Still not working', strftime('%s','now'))
ON CONFLICT (issue_id, user_id, cycle_no)
DO UPDATE SET choice = excluded.choice, weight = excluded.weight, comment = excluded.comment;
```

After every ballot the application evaluates the outcome from the votes of the current cycle. The weight of a ballot is the trust weight of the student, so a credible student counts for more than a newly created account. If the weighted disputes exceed the weighted confirmations and at least two students have disputed (or all affected students if fewer than two exist), the issue moves to Reopened, `reopen_count` is increased and a timeline note is written. The requirement for at least two disputers prevents a single dissatisfied student from reopening an issue alone, and the reduced weight of new accounts together with brigading detection (Section 9.3) prevents a group of freshly created accounts from doing so.

The trigger `trg_status_lifecycle` ensures that the lifecycle is respected throughout. The legal moves are held as rows in `status_transitions`: from New to Acknowledged, In Progress, Resolved or Rejected (Fake); from Acknowledged and In Progress onward to Resolved or Rejected (Fake); from Resolved to Closed, Reopened, In Progress or Rejected (Fake); and from Reopened to Acknowledged, In Progress, Resolved, Closed or Rejected (Fake). Closed and Rejected (Fake) are terminal. Because the lifecycle is data, changing it is an INSERT or DELETE and requires no code change.

### 8.5 Confidential Reports

A complaint recognised as ragging, harassment or bullying is stored with `confidential = 1` and is protected in several independent layers, so that no single failure exposes a report.

1. Triggers `trg_confidential_stays_admin_ins` and `trg_confidential_stays_admin_upd` require every confidential issue to belong to the department "Admin (Welfare)". It cannot be inserted with, or rerouted to, any other department.
2. Trigger `trg_no_join_confidential` forbids the "Me Too" action, so the existence of a confidential report cannot be inferred from a rising crowd count.
3. The partial unique index for duplicates excludes confidential issues, so a second student reporting similar conduct cannot discover an existing report through a rejection message.
4. View `v_public_issues` excludes confidential rows, and every public query is written against that view.
5. The read-only SQL console uses an SQLite authoriser that permits only a whitelist of non-sensitive tables and views. A hand-written query cannot read `memberships`, `users` or `reports`, which would otherwise allow a reporter to be identified by a join.
6. The administrator's welfare queue deliberately does not join to `users`: the reporter remains anonymous. Revealing an identity requires a typed justification, which is stored in `confidential_reveals` and written to the audit log.

```
SELECT id, place, reason, status, created_at
FROM issues WHERE confidential = 1 ORDER BY created_at;
```

### 8.6 Administrator Dashboard

The dashboard presents four measures, each backed by a view or a direct query.

| Measure | Source | Meaning |
|---|---|---|
| Issues by department | `issues` grouped by `department` | Workload per responsible body |
| Resolution reliability | `v_dept_reliability` | The share of a department's resolved issues that students confirmed and that were not reopened |
| Hotspots | `v_hotspots` | Places with repeated issues, indicating failing infrastructure |
| Pending tickets | `issues` where the status is open | Work that remains |

```
SELECT department, total_resolved, confirmed_closed, reopened, reliability_pct
FROM v_dept_reliability ORDER BY reliability_pct DESC;

SELECT place, issue_count FROM v_hotspots WHERE issue_count >= 2;
```

The reliability percentage is the quantity that makes false resolutions visible: a department that marks work resolved without repairing it accumulates reopenings and its percentage falls.

## 9. Supporting Mechanisms: Trust, Audit and Abuse Detection

### 9.1 The Trust Ledger

Votes and priority both depend on how much a student's word should count, so each student has a trust score between 0 and 100, starting at 50. The score is never edited directly. A change is made by inserting a row into `trust_ledger` (user, signed amount, reason, issue), and the trigger `trg_trust_sync` then sets `users.trust_score` to 50 plus the sum of the ledger, limited to the range 0 to 100. Every point of a score can therefore be explained by listing the ledger rows, and the cached score cannot drift from them.

The trust weight used in priority and voting is `clamp(0.2 + score / 100, 0.2, 1.2)`, halved while the account is new (`users.is_new`), and multiplied by 0.2 for ballots and joins on an issue marked as brigaded. The `is_new` flag is cleared after the student has accumulated three ledger entries.

```
SELECT u.name, u.trust_score, t.delta, t.reason, t.created_at
FROM users u JOIN trust_ledger t ON t.user_id = u.id
WHERE u.id = 's1' ORDER BY t.created_at;
```

### 9.2 Notes and the Audit Log

Two separate records are kept, because they serve different readers. `notes` is the visible timeline of an issue: status changes, staff comments and reopenings, shown to those entitled to see the issue. `audit_log` records sensitive actions by every actor, including the system, with the target and a detail string. Triggers make the audit log append-only: an UPDATE or DELETE on it is refused. The identity of the actor is stored as a foreign key and displayed through a view, so the name is never duplicated (Section 6.3).

### 9.3 Brigading and Injection Detection

Voting systems can be abused by many freshly created accounts acting together. The system records a signal in `flags` when several new accounts act on an issue within a short interval, for instance six new accounts disputing a resolution within ten seconds. A flagged issue discounts the weight of its ballots by eighty per cent, and the pattern can be queried directly:

```
SELECT v.issue_id, COUNT(*) AS new_account_votes
FROM votes v JOIN users u ON u.id = v.user_id
WHERE u.is_new = 1
GROUP BY v.issue_id HAVING COUNT(*) >= 2;
```

A complaint whose text attempts to give instructions to the classifier is marked `injection_flagged` on its issue and is classified by its content only. This keeps the free-text input from becoming a route around the priority rules.

## 10. SQL Operations

The statements below are those of the project. The complete file is `sql/queries.sql`, which the automated database test executes against a freshly built database, so each statement is known to run.

### 10.1 INSERT

A student account starts as a new account with a baseline ledger entry.

```
INSERT INTO users (id, name, role, department, trust_score, is_new, created_at)
VALUES ('student_demo', 'Demo Student', 'student', NULL, 50, 1, strftime('%s','now'));

INSERT INTO trust_ledger (user_id, delta, reason, created_at)
VALUES ('student_demo', 0, 'Initial baseline trust', strftime('%s','now'));
```

A new report is recorded as three linked rows: the issue, the report text and the reporter's membership.

```
INSERT INTO issues (place, issue_type, department, priority, priority_score, reason, status,
                    confidential, created_at, updated_at, triage_explanation)
VALUES ('Lab 1', 'projector', 'CSE', 3,
        (SELECT base_impact FROM priority_levels WHERE level = 3),
        'Projector not working in Lab 1', 'New', 0,
        strftime('%s','now'), strftime('%s','now'), '{}');

INSERT INTO memberships (issue_id, user_id, kind, joined_at)
VALUES ((SELECT MAX(id) FROM issues), 'student_demo', 'reporter', strftime('%s','now'));
```

The "Me Too" action is a single insertion, with no new issue created.

```
INSERT INTO memberships (issue_id, user_id, kind, joined_at)
VALUES ((SELECT MAX(id) FROM issues), 's2', 'joiner', strftime('%s','now'));
```

### 10.2 UPDATE

Staff advance an issue through its lifecycle; the trigger validates each step.

```
UPDATE issues SET status = 'Acknowledged', updated_at = strftime('%s','now') WHERE id = 7;
UPDATE issues SET status = 'Resolved', vote_cycle = vote_cycle + 1,
       resolved_at = strftime('%s','now'), updated_at = strftime('%s','now') WHERE id = 7;
```

Trust changes only through the ledger:

```
INSERT INTO trust_ledger (user_id, delta, reason, issue_id, created_at)
VALUES ('student_demo', 2, 'Vote matched verified resolution', 7, strftime('%s','now'));
```

Reopening after credible disputes:

```
UPDATE issues SET status = 'Reopened', reopen_count = reopen_count + 1,
       updated_at = strftime('%s','now') WHERE id = 7;
```

### 10.3 DELETE

A joiner withdraws from an issue. The reporter row is protected.

```
DELETE FROM memberships
WHERE kind = 'joiner' AND user_id = 's2' AND issue_id = 7;
```

Deleting an issue removes everything that depends on it through ON DELETE CASCADE.

```
DELETE FROM issues WHERE id = 9;   -- its reports, notes, memberships, votes are removed
```

### 10.4 SELECT

The public board, ranked by priority and read through the safe view:

```
SELECT id, place, issue_type, department, priority, priority_score, status
FROM v_public_issues WHERE status <> 'Closed'
ORDER BY priority_score DESC, updated_at DESC;
```

A department queue, joined to the problem labels:

```
SELECT i.id, i.place, t.label AS problem, i.priority, i.status
FROM v_public_issues i JOIN issue_types t ON t.code = i.issue_type
WHERE i.department = 'IS' AND i.status NOT IN ('Closed')
ORDER BY i.priority_score DESC;
```

The issues a student reported or joined:

```
SELECT i.id, i.place, i.status, m.kind
FROM memberships m JOIN issues i ON i.id = m.issue_id
WHERE m.user_id = 's1' ORDER BY i.updated_at DESC;
```

The leading issue within each department, using a window function:

```
SELECT department, id, place, priority_score
FROM (SELECT i.*, RANK() OVER (PARTITION BY department ORDER BY priority_score DESC) AS rnk
      FROM v_public_issues i WHERE status <> 'Closed')
WHERE rnk = 1;
```

Students who have never reported or joined anything, using an anti-join:

```
SELECT u.id, u.name FROM users u
WHERE u.role = 'student'
  AND NOT EXISTS (SELECT 1 FROM memberships m WHERE m.user_id = u.id);
```

These examples use joins, aggregation with GROUP BY and HAVING, subqueries, a correlated NOT EXISTS, a window function, views, upserts and cascading deletes.

## 11. Web Front End

The front end is a single-page application served by the same FastAPI process. It reads and writes the database only through the API. The interface changes with the role of the user.

| Role | Screens | Database content shown |
|---|---|---|
| Student | Report; My issues; Board; Trending; My trust; How it works | The report form, the issues the student reported or joined, the ranked public board, the trust ledger explaining the student's score, and the voting ballot (Confirm fixed or Dispute) on resolved issues |
| Staff | Queue; How it works | The issues of the staff member's own department, ordered by priority, with controls to advance an issue and mark it resolved |
| Administrator | Dashboard; Welfare (confidential); Students and trust; Audit log; Database; How it works | Department counts, reliability, hotspots and pending tickets; the confidential queue; student trust records; the append-only audit trail; and the database tools |

The reporting portal accepts free text. The response shows the student how the system understood it (place, type, priority and the reason), which makes the classification transparent. The voting ballot appears only to affected students and only while an issue is in the Resolved state; if a student attempts to bypass the interface, the database triggers reject the ballot.

The Database tab of the administrator contains four tools that expose the design:

- **Schema browser**, which lists the live tables, columns, triggers and views read from the database catalogue;
- **Integrity Lab**, which runs the twenty-two checks of Section 12 on demand;
- **Query Lab**, a read-only SQL console with eleven prepared retrieval queries; it opens a read-only connection and applies an authoriser that denies sensitive tables, rejects data-modifying statements and refuses multiple statements;
- **Demo loader**, which resets the database and replays a scripted history through the real API.

Whenever the database rejects a statement, the API converts the integrity error into HTTP 409 and returns the database's message, which the interface displays. The user therefore sees the reason from the database itself.

## 12. Testing and Verification

### 12.1 Automated Tests

| Suite | Content | Result |
|---|---|---|
| `test_app.py` | 11 end-to-end API tests covering triage, grouping, priority, voting, reopening, confidentiality and permissions | All pass |
| `test_db.py` | 4 database tests, including the 22 integrity checks and the execution of the whole of `sql/queries.sql` | All pass |
| `loadtest.py` | 1,000 reports submitted by many users, then 8 database invariants verified | All 8 pass at about 1,900 to 2,000 reports per second |

The database tests run against a temporary database selected by the environment variable `REPORTFIX_DB`, so they never alter the working data.

### 12.2 Integrity Checks

The Integrity Lab attacks the database with twenty-two operations that violate its rules. Each attack is executed inside a transaction which is rolled back, and the exact message returned by the database is recorded. A check passes when the database refuses the invalid operation (or, for the positive checks, when a trigger performs the required action without application code). The results on the final database are reproduced below.

{{INTEGRITY}}

The checks cover each category of mechanism: foreign keys, CHECK constraints, partial unique indexes, triggers, cascade deletion and views.

## 13. Challenges Encountered and Resolutions

1. **Two backends in one repository.** The inherited code contained an in-memory server (`backend/server.py`) and a SQLite server (`backend/app.py`). A database project cannot keep its state in memory, so `app.py` was adopted as the system. `server.py` remains as the original prototype and is not used by the launcher.
2. **Rules existed only in program code.** The first schema had almost no constraints, so a single defect could write invalid data permanently. When constraints were added, two real defects surfaced: the status endpoint accepted any text as a status, and the vote endpoint accepted any word as a vote. Both are now rejected by the database, and the API reports the database's message with HTTP 409.
3. **Normalization changed the code that used the old columns.** Removing `base_impact`, `author_name` and `actor_name` affected about twenty INSERT statements. Two shared helpers, `add_note` and `add_audit`, were introduced so that every write has one form, and the full test suites were re-run afterwards.
4. **Rules that need another table cannot be CHECK constraints.** SQLite evaluates a CHECK on the row alone. The voting rules require a look at `memberships` and `issues`, so they were written as triggers. The rule for one open issue per place and type was written as a partial unique index.
5. **Two sources of truth for trust.** A cached score and a ledger can disagree. The ledger was made the only source of truth, with a trigger maintaining the cache and a view that exposes any mismatch.
6. **An append-only audit log against a reset function.** The audit log may not be deleted, yet the demonstration needs to restore a clean state. The reset operation drops and recreates the tables in dependency order instead of deleting rows.
7. **Confidentiality had to survive the project's own SQL console.** A free query tool would allow a join from `memberships` to `users` and reveal a reporter. An SQLite authoriser restricts the console to a whitelist of tables and views.
8. **Engine specifics.** SQLite does not enforce foreign keys unless enabled for each connection, which is done on every connection opened. Its ALTER TABLE support is limited, so the schema is applied with CREATE ... IF NOT EXISTS. Partial indexes are not available in MySQL; a port would use a generated column with a UNIQUE index or a trigger.
9. **A polymorphic reference.** The table `flags` points at either an issue or a user, which a single foreign key cannot express. It was retained, with a CHECK on the target type, because two tables would add joins for little benefit. This is recorded as a known compromise.
10. **Duplicate demonstration identities.** Two earlier versions of the project each created their own demonstration students, so some people exist under two identifiers. They were kept so that the existing tests continue to apply.
11. **Naming of a state.** The requirements document calls the state "Resolved (Pending Confirmation)" while the code uses "Resolved". The database follows the code, and `issue_statuses` is the single list of states.
12. **The load test depended on the old columns.** It contained hand-written SQL that referred to dropped columns and miscounted placeholders after the change. It was corrected and passes again.

## 14. Deviations from the Proposal, Limitations and Future Work

### 14.1 Deviations

- **Reopen rule.** The proposal states that the issue reopens if disputes exceed confirmations. The implemented rule weights ballots by trust and additionally requires at least two disputers (or all affected students if fewer than two). This protects against single-person and new-account abuse; a genuine weighted majority of disputes still reopens the issue.
- **Confidential reports and staff.** Confidential reports are hidden from public boards and from every department queue and are visible only to the administrator, as specified. The administrator may reveal the reporter only with a recorded justification.
- **Additional departments.** Two non-routable department rows, "Admin (Welfare)" and "Needs Rerouting", were added to the six routable ones.
- **Additional status.** The lifecycle includes the terminal status "Rejected (Fake)", used when an issue is judged to be false.

### 14.2 Limitations

SQLite allows a single writer at a time. Write-ahead logging lets readers continue, which suffices for one campus but not for a multi-site deployment. The application does not implement passwords; users are selected in the interface so that roles can be demonstrated, and the permission checks therefore show the design without providing security against a hostile client. The trust weights and thresholds are design decisions and would need tuning on real data. The triage module is rule-based with tolerance for spelling variants, so unusual phrasings may be misclassified, in which case the administrator can reroute the issue. Unknown places are never guessed.

### 14.3 Future Work

Authentication with institutional credentials; a separate flag table for each target type so that every reference becomes a true foreign key; migration to a server database such as PostgreSQL for concurrent writers; notification of ballots to affected students; and removal of the duplicate demonstration identities.

## 15. Conclusion

ReportFix converts campus complaints from untracked messages into governed records. Places and departments are registered with keys. Duplicates are prevented by the database itself, and each repeated report strengthens the existing issue. Priority combines impact with the size of the affected group and cannot be dominated by either alone. Closure is verified by the people affected, and disputes reopen the issue. Confidential complaints are isolated by layers that begin in the database. The schema is in Third Normal Form and Boyce-Codd Normal Form, with five documented and guarded exceptions. It uses every constraint type required, nine triggers and eight views, and the twenty-two integrity checks, eleven API tests, four database tests and the one-thousand-report load test all pass. The central result is that the consistency of ReportFix does not rest on the application behaving correctly: the database refuses invalid states on its own.
