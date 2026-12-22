import csv
import io
import json
import math
import os
import time
import uuid
from typing import Optional, List
from fastapi import FastAPI, Header, HTTPException, Query, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from backend import db, logic, triage

app = FastAPI(title="ReportFix API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


IDEMPOTENCY_CACHE = {}


def get_current_user(x_user_id: Optional[str] = Header(None, alias="X-User-Id")):
    conn = db.get_db()
    uid = x_user_id or "student_ali"
    user = logic.get_user(conn, uid)
    conn.close()
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
    return user


NO_CACHE = {"Cache-Control": "no-cache, no-store, must-revalidate"}
FRONTEND_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "frontend")


@app.get("/")
def serve_index():
    index_path = os.path.join(FRONTEND_DIR, "index.html")
    if os.path.exists(index_path):
        return FileResponse(index_path, headers=NO_CACHE)
    return {"message": "ReportFix backend running. Frontend index.html not yet placed."}


@app.get("/app.js")
def serve_app_js():
    js_path = os.path.join(FRONTEND_DIR, "app.js")
    if os.path.exists(js_path):
        return FileResponse(js_path, media_type="application/javascript", headers=NO_CACHE)
    raise HTTPException(status_code=404, detail="app.js not found")


def format_issue_for_ui(conn, issue, current_user=None):
    if not issue:
        return None
    cur = conn.cursor()
    iid = issue["id"]
    itype = issue["issue_type"]
    type_label = triage.TYPE_LABEL.get(itype, itype.replace("_", " ").title())

    members = cur.execute("""
        SELECT m.user_id, m.kind, u.name, u.trust_score
        FROM memberships m
        JOIN users u ON m.user_id = u.id
        WHERE m.issue_id = ?
    """, (iid,)).fetchall()
    reporters_list = []
    is_member = False
    for member in members:
        weight = logic.get_user_trust_weight(conn, member["user_id"])
        if current_user and current_user["id"] == member["user_id"]:
            is_member = True
        reporters_list.append({
            "name": "Anonymous Student" if (issue["confidential"] and (not current_user or current_user["role"] != "admin")) else member["name"],
            "kind": member["kind"],
            "trust": round(member["trust_score"], 1),
            "weight": round(weight, 2),
        })

    flags = cur.execute("SELECT * FROM flags WHERE target_type = 'issue' AND target_id = ?", (str(iid),)).fetchall()
    flags_list = [{"kind": flag["kind"], "detail": flag["detail"]} for flag in flags]

    score, rank_exp = logic.calculate_crowd_priority(conn, iid)

    cycle_no = issue["vote_cycle"]
    votes = cur.execute("SELECT * FROM votes WHERE issue_id = ? AND cycle_no = ?", (iid, cycle_no)).fetchall()
    confirms_sum = sum(vote["weight"] for vote in votes if vote["choice"] == "confirm")
    disputes_sum = sum(vote["weight"] for vote in votes if vote["choice"] == "dispute")

    my_vote = None
    if current_user:
        v_row = cur.execute("SELECT choice FROM votes WHERE issue_id = ? AND user_id = ? AND cycle_no = ?",
                          (iid, current_user["id"], cycle_no)).fetchone()
        if v_row:
            my_vote = v_row["choice"]

    notes_rows = cur.execute("SELECT * FROM notes WHERE issue_id = ? ORDER BY created_at ASC", (iid,)).fetchall()
    timeline = [{"ts": note["created_at"], "text": f"{note['author_name']}: {note['text']}"} for note in notes_rows]
    notes_list = [{"who": note["author_name"], "text": note["text"]} for note in notes_rows if note["kind"] == "staff_note"]

    rep_rows = cur.execute("SELECT raw_text, normalized_text FROM reports WHERE issue_id = ?", (iid,)).fetchall()
    reports_list = [{"text": row["raw_text"]} for row in rep_rows]

    explanation = json.loads(issue["triage_explanation"] or "{}")

    return {
        "id": iid,
        "place": issue["place"],
        "type": itype,
        "type_label": type_label,
        "priority": issue["priority"],
        "priority_score": score,
        "score": score,
        "status": issue["status"],
        "dept": issue["department"],
        "department": issue["department"],
        "confidential": bool(issue["confidential"]),
        "escalated": issue["reopen_count"] >= 3,
        "needs_reroute": issue["department"] == "Needs Rerouting",
        "reason": issue["reason"],
        "me_too": len(members),
        "affected_count": len(members),
        "crowd": {
            "sum": rank_exp.get("crowd_sum", 1.0),
            "credible": rank_exp.get("distinct_members", 1),
            "brigading": len([flag for flag in flags if flag["kind"] == "brigading"]),
        },
        "rank_why": f"P{issue['priority']} impact {rank_exp.get('base_impact', 40)} x {rank_exp.get('crowd_factor', 1.0)} crowd factor",
        "can_join": bool(current_user and current_user["role"] == "student" and not is_member and not issue["confidential"]),
        "can_vote": bool(current_user and current_user["role"] == "student" and is_member and issue["status"] == "Resolved"),
        "my_vote": my_vote,
        "vote": {
            "confirms": round(confirms_sum, 1),
            "disputes": round(disputes_sum, 1),
            "confirm_count": sum(1 for vote in votes if vote["choice"] == "confirm"),
            "dispute_count": sum(1 for vote in votes if vote["choice"] == "dispute"),
            "affected": len(members),
            "disputes_needed": max(0, (min(2, len(members)) if members else 1) - sum(1 for vote in votes if vote["choice"] == "dispute")),
        },
        "disputes": [vote["comment"] for vote in votes if vote["choice"] == "dispute" and (vote["comment"] or "").strip()],
        "timeline": timeline,
        "notes": notes_list,
        "reports": reports_list,
        "reporters": reporters_list,
        "flags": flags_list,
        "explanation": explanation,
        "reopen_count": issue["reopen_count"],
    }


@app.get("/api/judge/users")
@app.get("/api/users")
def list_users():
    conn = db.get_db()
    cur = conn.cursor()
    users = cur.execute("SELECT * FROM users ORDER BY role, name").fetchall()
    res_users = []
    for person in users:
        weight = logic.get_user_trust_weight(conn, person["id"])
        res_users.append({
            "id": person["id"],
            "name": person["name"],
            "role": person["role"],
            "dept": person["department"],
            "department": person["department"],
            "trust": round(person["trust_score"], 1),
            "trust_score": round(person["trust_score"], 1),
            "weight": round(weight, 2),
            "new": bool(person["is_new"]),
            "is_new": person["is_new"],
            "created_at": person["created_at"]
        })
    conn.close()
    return {"users": res_users}


class SwitchUserReq(BaseModel):
    user_id: str


@app.post("/api/judge/switch")
def switch_user(req: SwitchUserReq):
    conn = db.get_db()
    user = logic.get_user(conn, req.user_id)
    conn.close()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    return {"status": "switched", "user": user}


class NewUserReq(BaseModel):
    name: Optional[str] = None
    role: Optional[str] = "student"
    dept: Optional[str] = None


NEW_USER_DEPTS = ["EE", "CSE", "IS", "Library", "Cafeteria", "Labs"]


@app.post("/api/judge/new-student")
def create_new_student(req: Optional[NewUserReq] = None):
    req = req or NewUserReq()
    role = (req.role or "student").strip().lower()
    if role not in ("student", "staff", "admin"):
        raise HTTPException(status_code=400, detail="Role must be student, staff or admin")
    dept = (req.dept or "").strip() or None
    if role == "staff" and dept not in NEW_USER_DEPTS:
        raise HTTPException(status_code=400, detail="Pick a department for staff")
    if role != "staff":
        dept = None

    conn = db.get_db()
    cur = conn.cursor()
    now = time.time()
    random_suffix = int(now * 1000) % 10000
    uid = f"{role}_new_{random_suffix}_{uuid.uuid4().hex[:4]}"
    name = (req.name or "").strip()[:60] or f"Student-{random_suffix}"
    is_new = 1 if role == "student" else 0
    cur.execute("INSERT INTO users VALUES (?, ?, ?, ?, ?, ?, ?)",
              (uid, name, role, dept, 50.0, is_new, now))
    if role == "student":
        cur.execute("INSERT INTO trust_ledger (user_id, delta, reason, issue_id, created_at) VALUES (?, ?, ?, ?, ?)",
                  (uid, 0.0, "New account baseline trust", None, now))
    conn.commit()
    user = logic.get_user(conn, uid)
    conn.close()
    return {"status": "created", "user": user}


@app.post("/api/judge/reset")
def reset_database():
    db.seed_data(reset=True)
    return {"status": "reset", "message": "All data cleanly reset to initial demo seed state."}


@app.get("/api/me")
def get_me(user: dict = Header(None)):
    pass


@app.get("/api/user/me")
def get_current_user_profile(x_user_id: Optional[str] = Header(None, alias="X-User-Id")):
    conn = db.get_db()
    uid = x_user_id or "student_ali"
    user = logic.get_user(conn, uid)
    if not user:
        conn.close()
        raise HTTPException(status_code=404, detail="User not found")

    weight = logic.get_user_trust_weight(conn, uid)
    cur = conn.cursor()
    ledger = cur.execute("SELECT * FROM trust_ledger WHERE user_id = ? ORDER BY created_at DESC", (uid,)).fetchall()
    conn.close()
    return {
        "user": user,
        "trust_weight": round(weight, 3),
        "ledger": [dict(entry) for entry in ledger]
    }


class ReportSubmitReq(BaseModel):
    text: str
    token: Optional[str] = None


@app.post("/api/reports")
def submit_report(req: ReportSubmitReq, x_user_id: Optional[str] = Header(None, alias="X-User-Id")):
    if req.token and req.token in IDEMPOTENCY_CACHE:
        return IDEMPOTENCY_CACHE[req.token]

    conn = db.get_db()
    cur = conn.cursor()
    now = time.time()

    user = logic.get_user(conn, x_user_id or "student_ali")
    if not user:
        conn.close()
        raise HTTPException(status_code=401, detail="User not found")

    raw_text = req.text.strip()
    if not raw_text:
        conn.close()
        raise HTTPException(status_code=400, detail="Report text cannot be empty")

    t_start = time.time()
    triage_result = triage.analyze(raw_text)
    t_elapsed = time.time() - t_start

    injection_flagged = len(triage_result["injection"]) > 0
    if injection_flagged:
        inj_str = ", ".join(triage_result["injection"])
        cur.execute("INSERT INTO flags (target_type, target_id, kind, detail, created_at) VALUES (?, ?, ?, ?, ?)",
                  ("user", user["id"], "injection", f"Prompt injection attempted: {inj_str}", now))
        cur.execute("INSERT INTO audit_log (actor_id, actor_name, action, target_type, target_id, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
                  (user["id"], user["name"], "INJECTION_ATTEMPT", "user", user["id"], f"Detected: {inj_str}", now))
        logic.update_user_trust(conn, user["id"], -10.0, "Prompt injection attempt flagged")

    if triage_result["clarifications"]:
        conn.commit()
        conn.close()
        return {
            "status": "needs_clarification",
            "clarifications": triage_result["clarifications"],
            "triage": triage_result,
            "message": triage_result["clarifications"][0]["message"],
            "injection": injection_flagged,
            "shouting": triage_result["shouting"],
            "results": [{"kind": "clarification", "message": clar["message"]} for clar in triage_result["clarifications"]]
        }

    if triage_result["confidential"]:
        item = triage_result["items"][0]
        cur.execute("""
            INSERT INTO issues (place, issue_type, department, priority, priority_score, base_impact, reason, status, confidential, injection_flagged, reopen_count, vote_cycle, created_at, updated_at, triage_explanation)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            item["place"], item["type"], "Admin (Welfare)", 2, 70.0, 70.0,
            item["reason"], "New", 1, 1 if injection_flagged else 0, 0, 0, now, now, json.dumps(triage_result["explanation"])
        ))
        issue_id = cur.lastrowid

        cur.execute("INSERT INTO reports (issue_id, user_id, raw_text, normalized_text, created_at) VALUES (?, ?, ?, ?, ?)",
                  (issue_id, user["id"], raw_text, triage_result["normalized"], now))
        cur.execute("INSERT INTO memberships (issue_id, user_id, kind, joined_at) VALUES (?, ?, ?, ?)",
                  (issue_id, user["id"], "reporter", now))
        cur.execute("INSERT INTO notes (issue_id, author_id, author_name, text, kind, created_at) VALUES (?, ?, ?, ?, ?, ?)",
                  (issue_id, "system", "ReportFix Safety Guard", "Confidential welfare report submitted. Visible ONLY to designated Welfare Admin.", "status_change", now))
        cur.execute("INSERT INTO audit_log (actor_id, actor_name, action, target_type, target_id, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
                  ("system", "Confidentiality Guard", "CONFIDENTIAL_REPORT_CREATED", "issue", str(issue_id), "Confidential welfare report securely isolated", now))

        iss = cur.execute("SELECT * FROM issues WHERE id = ?", (issue_id,)).fetchone()
        formatted_iss = format_issue_for_ui(conn, iss, user)
        conn.commit()
        conn.close()
        return {
            "status": "confidential_created",
            "issue_id": issue_id,
            "confidential": True,
            "message": "Confidential report safely submitted. It is hidden from all public boards and routed only to Welfare Administration.",
            "triage": triage_result,
            "injection": injection_flagged,
            "shouting": triage_result["shouting"],
            "results": [{"kind": "issue", "message": "Confidential welfare report routed to Administration.", "issue": formatted_iss}]
        }

    created_issues = []
    joined_issues = []

    for item in triage_result["items"]:
        place = item["place"]
        itype = item["type"]
        dept = item["dept"]
        priority = item["priority"]
        reason = item["reason"]

        existing = cur.execute("""
            SELECT * FROM issues
            WHERE place = ? AND issue_type = ? AND confidential = 0 AND status NOT IN ('Closed')
            ORDER BY created_at DESC LIMIT 1
        """, (place, itype)).fetchone()

        if existing:
            issue_id = existing["id"]

            already_member = cur.execute("SELECT 1 FROM memberships WHERE issue_id = ? AND user_id = ?",
                                       (issue_id, user["id"])).fetchone()
            if not already_member:
                cur.execute("INSERT INTO memberships (issue_id, user_id, kind, joined_at) VALUES (?, ?, ?, ?)",
                          (issue_id, user["id"], "joiner", now))
                cur.execute("INSERT INTO reports (issue_id, user_id, raw_text, normalized_text, created_at) VALUES (?, ?, ?, ?, ?)",
                          (issue_id, user["id"], raw_text, triage_result["normalized"], now))
                cur.execute("INSERT INTO notes (issue_id, author_id, author_name, text, kind, created_at) VALUES (?, ?, ?, ?, ?, ?)",
                          (issue_id, user["id"], user["name"], f"Joined existing issue ('Me Too'): \"{raw_text[:60]}\"", "status_change", now))

                reporter = cur.execute("SELECT user_id FROM memberships WHERE issue_id = ? AND kind = 'reporter'",
                                     (issue_id,)).fetchone()
                if reporter and reporter["user_id"] != user["id"]:
                    logic.update_user_trust(conn, reporter["user_id"], 3.0, "Report corroborated by other students (+Me Too)", issue_id)
                logic.update_user_trust(conn, user["id"], 1.0, "Valid 'Me Too' corroboration", issue_id)

            new_score, rank_exp = logic.calculate_crowd_priority(conn, issue_id)
            cur.execute("UPDATE issues SET updated_at = ? WHERE id = ?", (now, issue_id))

            joined_issues.append({
                "issue_id": issue_id,
                "place": place,
                "issue_type": itype,
                "department": dept,
                "priority_score": new_score,
                "action": "joined_existing"
            })
        else:
            base_impact = logic.PRIORITY_BASE_IMPACT.get(priority, 40.0)
            cur.execute("""
                INSERT INTO issues (place, issue_type, department, priority, priority_score, base_impact, reason, status, confidential, injection_flagged, reopen_count, vote_cycle, created_at, updated_at, triage_explanation)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                place, itype, dept, priority, base_impact, base_impact, reason,
                "New", 0, 1 if injection_flagged else 0, 0, 0, now, now, json.dumps(triage_result["explanation"])
            ))
            issue_id = cur.lastrowid

            cur.execute("INSERT INTO reports (issue_id, user_id, raw_text, normalized_text, created_at) VALUES (?, ?, ?, ?, ?)",
                      (issue_id, user["id"], raw_text, triage_result["normalized"], now))
            cur.execute("INSERT INTO memberships (issue_id, user_id, kind, joined_at) VALUES (?, ?, ?, ?)",
                      (issue_id, user["id"], "reporter", now))
            cur.execute("INSERT INTO notes (issue_id, author_id, author_name, text, kind, created_at) VALUES (?, ?, ?, ?, ?, ?)",
                      (issue_id, user["id"], user["name"], f"Report submitted: \"{raw_text[:60]}\"", "status_change", now))

            init_score, _ = logic.calculate_crowd_priority(conn, issue_id)

            created_issues.append({
                "issue_id": issue_id,
                "place": place,
                "issue_type": itype,
                "department": dept,
                "priority": priority,
                "priority_score": init_score,
                "action": "created_new"
            })

    ui_results = []
    for issue_row in created_issues:
        iss = cur.execute("SELECT * FROM issues WHERE id = ?", (issue_row["issue_id"],)).fetchone()
        ui_results.append({
            "kind": "issue",
            "message": f"Created new issue #{issue_row['issue_id']} ({issue_row['place']} {issue_row['issue_type']})",
            "issue": format_issue_for_ui(conn, iss, user)
        })
    for joined in joined_issues:
        iss = cur.execute("SELECT * FROM issues WHERE id = ?", (joined["issue_id"],)).fetchone()
        ui_results.append({
            "kind": "issue",
            "message": f"Joined existing issue #{joined['issue_id']} ('Me Too')",
            "issue": format_issue_for_ui(conn, iss, user)
        })

    conn.commit()
    conn.close()

    res_payload = {
        "status": "success",
        "created_issues": created_issues,
        "joined_issues": joined_issues,
        "triage": triage_result,
        "injection_flagged": injection_flagged,
        "injection": injection_flagged,
        "shouting": triage_result["shouting"],
        "results": ui_results,
        "message": f"Successfully processed {len(created_issues) + len(joined_issues)} issue item(s)."
    }
    if req.token:
        IDEMPOTENCY_CACHE[req.token] = res_payload
    return res_payload


@app.get("/api/issues")
def get_public_issues(
    department: Optional[str] = None,
    status: Optional[str] = None,
    search: Optional[str] = None
):
    conn = db.get_db()
    cur = conn.cursor()

    query = "SELECT * FROM issues WHERE confidential = 0"
    params = []

    if department and department != "All":
        query += " AND department = ?"
        params.append(department)
    if status and status != "All":
        query += " AND status = ?"
        params.append(status)
    if search:
        query += " AND (place LIKE ? OR reason LIKE ? OR issue_type LIKE ?)"
        term = f"%{search}%"
        params.extend([term, term, term])

    query += " ORDER BY priority_score DESC, updated_at DESC"
    rows = cur.execute(query, params).fetchall()

    result = []
    for row in rows:
        item = dict(row)
        m_count = cur.execute("SELECT COUNT(*) FROM memberships WHERE issue_id = ?", (item["id"],)).fetchone()[0]
        item["affected_count"] = m_count
        result.append(item)

    conn.close()
    return {"issues": result}


@app.get("/api/my/issues")
def get_my_issues(x_user_id: Optional[str] = Header(None, alias="X-User-Id")):
    conn = db.get_db()
    cur = conn.cursor()
    uid = x_user_id or "student_ali"
    user = logic.get_user(conn, uid)

    query = """
        SELECT i.*, m.kind as user_membership
        FROM issues i
        JOIN memberships m ON i.id = m.issue_id
        WHERE m.user_id = ?
        ORDER BY i.updated_at DESC
    """
    rows = cur.execute(query, (uid,)).fetchall()

    result = []
    formatted = []
    for row in rows:
        item = dict(row)
        m_count = cur.execute("SELECT COUNT(*) FROM memberships WHERE issue_id = ?", (item["id"],)).fetchone()[0]
        item["affected_count"] = m_count

        my_vote = cur.execute("SELECT * FROM votes WHERE issue_id = ? AND user_id = ? AND cycle_no = ?",
                            (item["id"], uid, item["vote_cycle"])).fetchone()
        item["my_vote"] = dict(my_vote) if my_vote else None
        result.append(item)
        formatted.append(format_issue_for_ui(conn, row, user))

    conn.close()
    return {"issues": formatted, "my_issues": result}


@app.get("/api/board")
def get_public_board(x_user_id: Optional[str] = Header(None, alias="X-User-Id")):
    conn = db.get_db()
    user = logic.get_user(conn, x_user_id or "student_ali")
    cur = conn.cursor()
    rows = cur.execute("SELECT * FROM issues WHERE confidential = 0 AND status NOT IN ('Closed') ORDER BY priority_score DESC, updated_at DESC").fetchall()
    formatted = [format_issue_for_ui(conn, row, user) for row in rows]
    conn.close()
    return {"issues": formatted}


@app.get("/api/staff/queue")
def get_staff_queue_endpoint(x_user_id: Optional[str] = Header(None, alias="X-User-Id")):
    conn = db.get_db()
    user = logic.get_user(conn, x_user_id or "staff_cse")
    if not user or user["role"] == "student":
        conn.close()
        raise HTTPException(status_code=403, detail="Students cannot access staff queues.")
    dept = user.get("department")
    cur = conn.cursor()
    if dept:
        rows = cur.execute("SELECT * FROM issues WHERE department = ? AND confidential = 0 AND status NOT IN ('Closed') ORDER BY (status = 'Reopened') DESC, priority_score DESC, updated_at DESC", (dept,)).fetchall()
    else:
        rows = cur.execute("SELECT * FROM issues WHERE confidential = 0 AND status NOT IN ('Closed') ORDER BY (status = 'Reopened') DESC, priority_score DESC, updated_at DESC").fetchall()
    formatted = [format_issue_for_ui(conn, row, user) for row in rows]
    conn.close()
    return {"issues": formatted}


@app.post("/api/triage-preview")
def preview_triage(req: ReportSubmitReq):
    return triage.analyze(req.text)


@app.get("/api/trust/{uid}")
def get_trust_ledger_endpoint(uid: str):
    conn = db.get_db()
    user = logic.get_user(conn, uid)
    if not user:
        conn.close()
        raise HTTPException(status_code=404, detail="User not found")
    cur = conn.cursor()
    ledger = cur.execute("SELECT * FROM trust_ledger WHERE user_id = ? ORDER BY created_at DESC", (user["id"],)).fetchall()
    weight = logic.get_user_trust_weight(conn, user["id"])
    conn.close()
    return {
        "user": {
            "id": user["id"],
            "name": user["name"],
            "trust": round(user["trust_score"], 1),
            "weight": round(weight, 2),
            "new": bool(user["is_new"])
        },
        "sum": round(user["trust_score"], 1),
        "formula": "score = base 50 + sum(ledger deltas). Weight = clamp(0.2 + score/100, 0.2, 1.2)",
        "ledger": [{"ts": entry["created_at"], "delta": entry["delta"], "reason": entry["reason"], "issue": entry["issue_id"]} for entry in ledger]
    }


@app.get("/api/places")
def get_places_list():
    return {"places": triage.PLACES}


@app.get("/api/audit")
def get_audit_trail_endpoint():
    conn = db.get_db()
    cur = conn.cursor()
    rows = cur.execute("SELECT * FROM audit_log ORDER BY created_at DESC LIMIT 50").fetchall()
    conn.close()
    return {
        "audit": [{"ts": row["created_at"], "actor": row["actor_name"], "action": row["action"], "target": f"{row['target_type']} #{row['target_id']}", "detail": row["detail"]} for row in rows]
    }


@app.get("/api/issues/{issue_id}")
def get_issue_detail(issue_id: int, x_user_id: Optional[str] = Header(None, alias="X-User-Id")):
    conn = db.get_db()
    cur = conn.cursor()
    user = logic.get_user(conn, x_user_id or "student_ali")
    issue = cur.execute("SELECT * FROM issues WHERE id = ?", (issue_id,)).fetchone()
    if not issue:
        conn.close()
        raise HTTPException(status_code=404, detail="Issue not found")

    issue = dict(issue)

    if issue["confidential"] == 1:
        is_admin = user and user["role"] == "admin"
        is_reporter = cur.execute("SELECT 1 FROM memberships WHERE issue_id = ? AND user_id = ?",
                                (issue_id, user["id"] if user else "")).fetchone()
        if not (is_admin or is_reporter):
            conn.close()
            raise HTTPException(status_code=404, detail="Issue not found")

    notes = cur.execute("SELECT * FROM notes WHERE issue_id = ? ORDER BY created_at ASC", (issue_id,)).fetchall()
    members = cur.execute("""
        SELECT m.*, u.name, u.trust_score
        FROM memberships m
        JOIN users u ON m.user_id = u.id
        WHERE m.issue_id = ?
    """, (issue_id,)).fetchall()

    votes = cur.execute("SELECT * FROM votes WHERE issue_id = ? ORDER BY created_at DESC", (issue_id,)).fetchall()

    members_list = []
    for member in members:
        member_info = dict(member)
        if issue["confidential"] == 1:
            reveal = cur.execute("SELECT * FROM confidential_reveals WHERE issue_id = ?", (issue_id,)).fetchone()
            if not reveal and user["role"] == "admin":
                member_info["name"] = "Anonymous Student"
                member_info["user_id"] = "protected"
        members_list.append(member_info)

    _, rank_explanation = logic.calculate_crowd_priority(conn, issue_id)

    conn.close()
    return {
        "issue": issue,
        "notes": [dict(note) for note in notes],
        "members": members_list,
        "votes": [dict(vote) for vote in votes],
        "rank_explanation": rank_explanation
    }


class JoinIssueReq(BaseModel):
    issue_id: int


@app.post("/api/issues/{issue_id}/join")
def join_issue(issue_id: int, x_user_id: Optional[str] = Header(None, alias="X-User-Id")):
    conn = db.get_db()
    cur = conn.cursor()
    user = logic.get_user(conn, x_user_id or "student_ali")
    if not user:
        conn.close()
        raise HTTPException(status_code=401, detail="User not found")

    issue = cur.execute("SELECT * FROM issues WHERE id = ?", (issue_id,)).fetchone()
    if not issue or issue["confidential"] == 1:
        conn.close()
        raise HTTPException(status_code=404, detail="Issue not found or unavailable for joining")

    now = time.time()
    existing = cur.execute("SELECT 1 FROM memberships WHERE issue_id = ? AND user_id = ?",
                         (issue_id, user["id"])).fetchone()
    if existing:
        conn.close()
        return {"status": "already_joined", "message": "You are already a member of this issue"}

    cur.execute("INSERT INTO memberships (issue_id, user_id, kind, joined_at) VALUES (?, ?, ?, ?)",
              (issue_id, user["id"], "joiner", now))
    cur.execute("INSERT INTO notes (issue_id, author_id, author_name, text, kind, created_at) VALUES (?, ?, ?, ?, ?, ?)",
              (issue_id, user["id"], user["name"], "Joined issue via 'Me Too' button", "status_change", now))

    logic.update_user_trust(conn, user["id"], 1.0, "Joined campus issue ('Me Too')", issue_id)
    new_score, _ = logic.calculate_crowd_priority(conn, issue_id)

    conn.commit()
    conn.close()
    return {"status": "joined", "priority_score": new_score, "message": "Successfully joined issue!"}


class VoteReq(BaseModel):
    choice: str
    comment: Optional[str] = ""


@app.post("/api/issues/{issue_id}/vote")
def cast_vote(issue_id: int, req: VoteReq, x_user_id: Optional[str] = Header(None, alias="X-User-Id")):
    conn = db.get_db()
    cur = conn.cursor()
    user = logic.get_user(conn, x_user_id or "student_ali")
    if not user:
        conn.close()
        raise HTTPException(status_code=401, detail="User not found")

    issue = cur.execute("SELECT * FROM issues WHERE id = ?", (issue_id,)).fetchone()
    if not issue:
        conn.close()
        raise HTTPException(status_code=404, detail="Issue not found")

    is_affected = cur.execute("SELECT 1 FROM memberships WHERE issue_id = ? AND user_id = ?",
                            (issue_id, user["id"])).fetchone()
    if not is_affected:
        conn.close()
        raise HTTPException(
            status_code=403,
            detail="Forbidden: Only affected students (original reporter or 'Me Too' joiners) are allowed to vote on resolution."
        )

    if issue["status"] != "Resolved":
        conn.close()
        raise HTTPException(status_code=400, detail=f"Voting is only open when issue is in 'Resolved' status (current: {issue['status']}).")

    cycle_no = issue["vote_cycle"]
    weight = logic.get_user_trust_weight(conn, user["id"], check_brigading=True, issue_id=issue_id)
    now = time.time()

    cur.execute("""
        INSERT INTO votes (issue_id, user_id, cycle_no, choice, weight, comment, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(issue_id, user_id, cycle_no) DO UPDATE SET
            choice = excluded.choice,
            weight = excluded.weight,
            comment = excluded.comment,
            created_at = excluded.created_at
    """, (issue_id, user["id"], cycle_no, req.choice.lower(), weight, req.comment, now))

    cur.execute("INSERT INTO notes (issue_id, author_id, author_name, text, kind, created_at) VALUES (?, ?, ?, ?, ?, ?)",
              (issue_id, user["id"], user["name"], f"Voted '{req.choice.upper()}' on resolution. {req.comment or ''}", "status_change", now))

    conn.commit()

    reopen_result = logic.evaluate_resolution_voting(conn, issue_id)
    conn.commit()
    conn.close()

    return {
        "status": "vote_recorded",
        "choice": req.choice,
        "weight": round(weight, 3),
        "reopen_result": reopen_result
    }


@app.get("/api/dept/queue")
def get_department_queue(x_user_id: Optional[str] = Header(None, alias="X-User-Id")):
    conn = db.get_db()
    cur = conn.cursor()
    user = logic.get_user(conn, x_user_id or "staff_cse")
    if not user:
        conn.close()
        raise HTTPException(status_code=401, detail="User not found")

    if user["role"] == "student":
        conn.close()
        raise HTTPException(status_code=403, detail="Students cannot access department staff queues.")

    dept = user["department"]
    if user["role"] == "admin":
        dept = None

    query = "SELECT * FROM issues WHERE confidential = 0"
    params = []
    if dept:
        query += " AND department = ?"
        params.append(dept)

    query += " ORDER BY priority_score DESC, updated_at DESC"
    rows = cur.execute(query, params).fetchall()

    result = []
    for row in rows:
        item = dict(row)
        m_count = cur.execute("SELECT COUNT(*) FROM memberships WHERE issue_id = ?", (item["id"],)).fetchone()[0]
        item["affected_count"] = m_count
        result.append(item)

    conn.close()
    return {"department": dept or "Admin All", "queue": result}


class StatusUpdateReq(BaseModel):
    status: str
    note: Optional[str] = ""


@app.post("/api/issues/{issue_id}/status")
def update_issue_status(issue_id: int, req: StatusUpdateReq, x_user_id: Optional[str] = Header(None, alias="X-User-Id")):
    conn = db.get_db()
    cur = conn.cursor()
    user = logic.get_user(conn, x_user_id or "staff_cse")
    if not user or user["role"] == "student":
        conn.close()
        raise HTTPException(status_code=403, detail="Only department staff or admin can change issue status.")

    issue = cur.execute("SELECT * FROM issues WHERE id = ?", (issue_id,)).fetchone()
    if not issue:
        conn.close()
        raise HTTPException(status_code=404, detail="Issue not found")

    if user["role"] == "staff" and issue["department"] != user["department"]:
        conn.close()
        raise HTTPException(status_code=403, detail=f"Forbidden: You are staff of {user['department']} and cannot modify issues in {issue['department']}.")

    if issue["confidential"] == 1 and user["role"] != "admin":
        conn.close()
        raise HTTPException(status_code=404, detail="Issue not found")

    new_status = req.status
    disputed = cur.execute("SELECT 1 FROM votes WHERE issue_id = ? AND cycle_no = ? AND choice = 'dispute'",
                         (issue_id, issue["vote_cycle"])).fetchone()
    if new_status == "Resolved" and issue["reopen_count"] and disputed and not (req.note or "").strip():
        conn.close()
        raise HTTPException(status_code=400, detail="Students said it wasn't fixed. Add a note saying what you changed.")
    now = time.time()
    vote_cycle = issue["vote_cycle"]
    resolved_at = issue["resolved_at"]

    if new_status == "Resolved":
        vote_cycle += 1
        resolved_at = now

    cur.execute("""
        UPDATE issues SET status = ?, vote_cycle = ?, resolved_at = ?, updated_at = ? WHERE id = ?
    """, (new_status, vote_cycle, resolved_at, now, issue_id))

    note_text = f"Status changed to {new_status}."
    if req.note:
        note_text += f" Staff Note: {req.note}"

    cur.execute("INSERT INTO notes (issue_id, author_id, author_name, text, kind, created_at) VALUES (?, ?, ?, ?, ?, ?)",
              (issue_id, user["id"], user["name"], note_text, "staff_note", now))

    cur.execute("INSERT INTO audit_log (actor_id, actor_name, action, target_type, target_id, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
              (user["id"], user["name"], "STATUS_CHANGE", "issue", str(issue_id), f"Changed to {new_status}", now))

    conn.commit()
    conn.close()
    return {"status": "updated", "new_status": new_status, "vote_cycle": vote_cycle}


class RejectDeptReq(BaseModel):
    reason: str


@app.post("/api/issues/{issue_id}/reject-dept")
def reject_department(issue_id: int, req: RejectDeptReq, x_user_id: Optional[str] = Header(None, alias="X-User-Id")):
    conn = db.get_db()
    cur = conn.cursor()
    user = logic.get_user(conn, x_user_id or "staff_cse")
    if not user or user["role"] == "student":
        conn.close()
        raise HTTPException(status_code=403, detail="Unauthorized")

    issue = cur.execute("SELECT * FROM issues WHERE id = ?", (issue_id,)).fetchone()
    if not issue:
        conn.close()
        raise HTTPException(status_code=404, detail="Issue not found")

    now = time.time()
    cur.execute("UPDATE issues SET department = 'Needs Rerouting', updated_at = ? WHERE id = ?", (now, issue_id))
    cur.execute("INSERT INTO notes (issue_id, author_id, author_name, text, kind, created_at) VALUES (?, ?, ?, ?, ?, ?)",
              (issue_id, user["id"], user["name"], f"Rejected from department {user['department']}. Reason: {req.reason}", "status_change", now))
    cur.execute("INSERT INTO audit_log (actor_id, actor_name, action, target_type, target_id, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
              (user["id"], user["name"], "REJECT_DEPARTMENT", "issue", str(issue_id), req.reason, now))

    conn.commit()
    conn.close()
    return {"status": "rejected_to_admin", "message": "Issue sent to Admin for rerouting."}


@app.get("/api/admin/dashboard")
def get_admin_dashboard(x_user_id: Optional[str] = Header(None, alias="X-User-Id")):
    conn = db.get_db()
    cur = conn.cursor()
    user = logic.get_user(conn, x_user_id or "admin_user")
    if not user or user["role"] != "admin":
        conn.close()
        raise HTTPException(status_code=403, detail="Admin access required")

    summary_data = logic.get_admin_summary(conn)
    all_issues = cur.execute("SELECT * FROM issues WHERE confidential = 0 ORDER BY updated_at DESC").fetchall()
    confidential_issues = cur.execute("SELECT * FROM issues WHERE confidential = 1 ORDER BY updated_at DESC").fetchall()
    audit_logs = cur.execute("SELECT * FROM audit_log ORDER BY created_at DESC LIMIT 50").fetchall()
    flags = cur.execute("SELECT * FROM flags ORDER BY created_at DESC LIMIT 30").fetchall()
    raw_users = cur.execute("SELECT * FROM users ORDER BY role, name").fetchall()

    users_list = []
    for person in raw_users:
        weight = logic.get_user_trust_weight(conn, person["id"])
        users_list.append({
            "id": person["id"],
            "name": person["name"],
            "role": person["role"],
            "trust": round(person["trust_score"], 1),
            "weight": round(weight, 2),
            "new": bool(person["is_new"]),
        })

    flags_list = [
        {"ts": flag["created_at"], "kind": flag["kind"], "issue": flag["target_id"], "detail": flag["detail"]}
        for flag in flags
    ]

    formatted_issues = [format_issue_for_ui(conn, i, user) for i in all_issues]
    formatted_welfare = [format_issue_for_ui(conn, issue_row, user) for issue_row in confidential_issues]

    conn.close()
    return {
        "summary": summary_data["summary_text"],
        "summary_data": summary_data,
        "issues": formatted_issues,
        "welfare": formatted_welfare,
        "confidential_issues": [dict(issue_row) for issue_row in confidential_issues],
        "audit_logs": [dict(log) for log in audit_logs],
        "flags": flags_list,
        "users": users_list
    }


class AdminOverrideReq(BaseModel):
    dept: Optional[str] = None
    department: Optional[str] = None
    priority: Optional[int] = None
    fake: Optional[bool] = False
    mark_fake: Optional[bool] = False
    reason: Optional[str] = "Admin override"


@app.post("/api/admin/issues/{issue_id}/override")
@app.post("/api/issues/{issue_id}/override")
def admin_override(issue_id: int, req: AdminOverrideReq, x_user_id: Optional[str] = Header(None, alias="X-User-Id")):
    conn = db.get_db()
    cur = conn.cursor()
    user = logic.get_user(conn, x_user_id or "admin_user")
    if not user or user["role"] != "admin":
        conn.close()
        raise HTTPException(status_code=403, detail="Admin access required")

    issue = cur.execute("SELECT * FROM issues WHERE id = ?", (issue_id,)).fetchone()
    if not issue:
        conn.close()
        raise HTTPException(status_code=404, detail="Issue not found")

    target_dept = req.department or req.dept
    is_fake = req.mark_fake or req.fake
    target_priority = req.priority
    reason = req.reason or "Admin override"
    if target_priority and int(target_priority) > 1 and str(issue["issue_type"]).startswith("hazard_") and not is_fake:
        conn.close()
        raise HTTPException(status_code=400, detail="Safety hazards always stay P1")

    now = time.time()
    if is_fake:
        cur.execute("UPDATE issues SET status = 'Rejected (Fake)', updated_at = ? WHERE id = ?", (now, issue_id))
        reporter = cur.execute("SELECT user_id FROM memberships WHERE issue_id = ? AND kind = 'reporter'",
                             (issue_id,)).fetchone()
        if reporter:
            logic.update_user_trust(conn, reporter["user_id"], -15.0, f"Report marked fake by admin. Reason: {reason}", issue_id)

        cur.execute("INSERT INTO notes (issue_id, author_id, author_name, text, kind, created_at) VALUES (?, ?, ?, ?, ?, ?)",
                  (issue_id, user["id"], user["name"], f"MARKED FAKE BY ADMIN. Reason: {reason}", "status_change", now))
        cur.execute("INSERT INTO audit_log (actor_id, actor_name, action, target_type, target_id, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
                  (user["id"], user["name"], "MARK_FAKE", "issue", str(issue_id), reason, now))
    else:
        if target_dept:
            cur.execute("UPDATE issues SET department = ?, updated_at = ? WHERE id = ?", (target_dept, now, issue_id))
        if target_priority:
            cur.execute("UPDATE issues SET priority = ?, updated_at = ? WHERE id = ?", (target_priority, now, issue_id))
            logic.calculate_crowd_priority(conn, issue_id)

        cur.execute("INSERT INTO notes (issue_id, author_id, author_name, text, kind, created_at) VALUES (?, ?, ?, ?, ?, ?)",
                  (issue_id, user["id"], user["name"], f"ADMIN OVERRIDE. Reason: {reason}", "status_change", now))
        cur.execute("INSERT INTO audit_log (actor_id, actor_name, action, target_type, target_id, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
                  (user["id"], user["name"], "ADMIN_OVERRIDE", "issue", str(issue_id), reason, now))

    conn.commit()
    conn.close()
    return {"status": "overridden"}


class RevealReq(BaseModel):
    reason: str


@app.post("/api/issues/{issue_id}/reveal")
@app.post("/api/admin/confidential/{issue_id}/reveal")
def reveal_confidential_reporter(issue_id: int, req: RevealReq, x_user_id: Optional[str] = Header(None, alias="X-User-Id")):
    conn = db.get_db()
    cur = conn.cursor()
    user = logic.get_user(conn, x_user_id or "admin_user")
    if not user or user["role"] != "admin":
        conn.close()
        raise HTTPException(status_code=403, detail="Admin access required")

    if not req.reason or len(req.reason.strip()) < 5:
        conn.close()
        raise HTTPException(status_code=400, detail="A typed justification of at least 5 characters is required to reveal confidential identity.")

    issue = cur.execute("SELECT * FROM issues WHERE id = ? AND confidential = 1", (issue_id,)).fetchone()
    if not issue:
        conn.close()
        raise HTTPException(status_code=404, detail="Confidential issue not found")

    reporter = cur.execute("""
        SELECT u.id, u.name, u.role
        FROM memberships m
        JOIN users u ON m.user_id = u.id
        WHERE m.issue_id = ? AND m.kind = 'reporter'
    """, (issue_id,)).fetchone()

    now = time.time()
    cur.execute("INSERT INTO confidential_reveals (issue_id, admin_id, reason, created_at) VALUES (?, ?, ?, ?)",
              (issue_id, user["id"], req.reason, now))
    cur.execute("INSERT INTO audit_log (actor_id, actor_name, action, target_type, target_id, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
              (user["id"], user["name"], "REVEAL_CONFIDENTIAL_IDENTITY", "issue", str(issue_id),
               f"Revealed identity of reporter for welfare case. Reason: {req.reason}", now))

    rep_name = reporter["name"] if reporter else "Unknown"
    rep_id = reporter["id"] if reporter else "Unknown"

    conn.commit()
    conn.close()

    return {
        "status": "revealed",
        "reporter": f"{rep_name} ({rep_id})",
        "reporter_id": rep_id,
        "reporter_name": rep_name,
        "reason": req.reason,
        "logged_at": now
    }


@app.post("/api/admin/issues/{issue_id}/close-vote")
def close_vote_now(issue_id: int, x_user_id: Optional[str] = Header(None, alias="X-User-Id")):
    conn = db.get_db()
    user = logic.get_user(conn, x_user_id or "admin_user")
    if not user or user["role"] != "admin":
        conn.close()
        raise HTTPException(status_code=403, detail="Admin access required")

    success = logic.close_issue_vote(conn, issue_id, admin_id=user["id"])
    conn.commit()
    conn.close()
    if not success:
        raise HTTPException(status_code=400, detail="Only resolved issues can be closed. Reopened ones go back to staff.")
    return {"status": "closed", "message": "Voting concluded and issue marked CLOSED."}


@app.get("/api/trending")
def get_trending_board(x_user_id: Optional[str] = Header(None, alias="X-User-Id")):
    conn = db.get_db()
    user = logic.get_user(conn, x_user_id or "student_ali")
    cur = conn.cursor()
    query = """
        SELECT i.*, COUNT(m.user_id) as member_count
        FROM issues i
        JOIN memberships m ON i.id = m.issue_id
        WHERE i.confidential = 0 AND i.status NOT IN ('Closed')
        GROUP BY i.id
        ORDER BY member_count DESC, i.priority_score DESC
        LIMIT 10
    """
    rows = cur.execute(query).fetchall()
    formatted = [format_issue_for_ui(conn, row, user) for row in rows]
    conn.close()
    return {"issues": formatted, "trending": [dict(row) for row in rows]}


@app.get("/api/admin/export")
@app.get("/api/issues/export")
def export_issues_csv(x_user_id: Optional[str] = Header(None, alias="X-User-Id")):
    conn = db.get_db()
    user = logic.get_user(conn, x_user_id or "admin_user")
    if not user or user["role"] != "admin":
        conn.close()
        raise HTTPException(status_code=403, detail="Admin access required")

    cur = conn.cursor()
    rows = cur.execute("SELECT * FROM issues ORDER BY id ASC").fetchall()
    conn.close()

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["Issue ID", "Place", "Type", "Department", "Priority", "Priority Score", "Status", "Confidential", "Reopen Count", "Reason"])

    for row in rows:
        reason = "[CONFIDENTIAL WELFARE REPORT - DETAILS REDACTED]" if row["confidential"] else row["reason"]
        place = "[PROTECTED]" if row["confidential"] else row["place"]
        writer.writerow([row["id"], place, row["issue_type"], row["department"], f"P{row['priority']}", row["priority_score"], row["status"], "Yes" if row["confidential"] else "No", row["reopen_count"], reason])

    return Response(
        content=output.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=campus_issues.csv"}
    )


class SimulateTrustReq(BaseModel):
    user_id: Optional[str] = "student_ali"
    score_override: Optional[float] = None
    is_new_override: Optional[bool] = None
    is_brigaded: Optional[bool] = False


@app.post("/api/judge/simulate-trust")
def simulate_trust(req: SimulateTrustReq):
    conn = db.get_db()
    user = logic.get_user(conn, req.user_id)
    conn.close()
    score = req.score_override if req.score_override is not None else (user["trust_score"] if user else 50.0)
    is_new = req.is_new_override if req.is_new_override is not None else (bool(user["is_new"]) if user else False)
    brigaded = bool(req.is_brigaded)

    base_weight = logic.clamp(0.2 + (score / 100.0), 0.2, 1.2)
    new_factor = 0.5 if is_new else 1.0
    brigading_factor = 0.2 if brigaded else 1.0
    final_weight = base_weight * new_factor * brigading_factor
    capped_weight = min(final_weight, 1.0)

    return {
        "input": {"user_id": req.user_id, "score": score, "is_new": is_new, "is_brigaded": brigaded},
        "formula_steps": [
            f"1. Base weight = clamp(0.2 + {score}/100, 0.2, 1.2) = {base_weight:.3f}",
            f"2. Account age multiplier = {'0.5 (New account discount)' if is_new else '1.0 (Mature account)'}",
            f"3. Brigading multiplier = {'0.2 (80% brigading penalty)' if brigaded else '1.0 (Normal)'}",
            f"4. Resulting vote weight = {base_weight:.3f} * {new_factor} * {brigading_factor} = {final_weight:.3f}x",
            f"5. Crowd priority contribution = min({final_weight:.3f}, 1.0) = {capped_weight:.3f} (Per-person cap enforced)"
        ],
        "final_weight": round(final_weight, 3),
        "capped_crowd_weight": round(capped_weight, 3)
    }


@app.on_event("startup")
def startup_event():
    db.init_db()
    db.seed_data(reset=False)
    print("ReportFix API started and database verified.")
