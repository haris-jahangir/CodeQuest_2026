"""Generates docs/erd.svg from the live schema (so the diagram can never drift from the database)."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from backend import db

# (x, y) of each table box; relationships are read from PRAGMA foreign_key_list
POS = {
    "departments": (40, 40), "places": (330, 40), "issue_types": (640, 40), "priority_levels": (900, 40),
    "issue_statuses": (1160, 40), "status_transitions": (1160, 190),
    "users": (40, 330), "issues": (560, 300),
    "reports": (40, 690), "memberships": (330, 690), "votes": (610, 690), "notes": (890, 690),
    "trust_ledger": (1160, 560), "audit_log": (1160, 800), "flags": (330, 960), "confidential_reveals": (640, 960),
}
W, ROW, HEAD = 250, 19, 28
CAT = {"departments": "ref", "priority_levels": "ref", "issue_types": "ref", "issue_statuses": "ref", "status_transitions": "ref"}
COL = {"ref": ("#e8eef7", "#2b4a7a"), "core": ("#fff4e0", "#a15c00"), "child": ("#eaf6ee", "#1f6b3a"), "log": ("#f3ebf8", "#5b2a86")}
def cat(t):
    if t in CAT: return "ref"
    if t in ("users", "places", "issues"): return "core"
    if t in ("audit_log", "trust_ledger", "flags", "confidential_reveals"): return "log"
    return "child"

def main(out):
    db.seed_data(reset=False)
    conn = db.get_db()
    tabs = {}
    for t in POS:
        cols = conn.execute(f"PRAGMA table_info({t})").fetchall()
        fks = {r["from"] for r in conn.execute(f"PRAGMA foreign_key_list({t})")}
        tabs[t] = [(c["name"], c["type"], bool(c["pk"]), c["name"] in fks) for c in cols]
    rels = []
    for t in POS:
        for r in conn.execute(f"PRAGMA foreign_key_list({t})"):
            if r["table"] in POS: rels.append((t, r["table"], r["from"]))
    box = {}
    for t, (x, y) in POS.items():
        box[t] = (x, y, W, HEAD + ROW * len(tabs[t]) + 8)
    def edge(a, b):
        ax, ay, aw, ah = box[a]; bx, by, bw, bh = box[b]
        acx, acy, bcx, bcy = ax + aw / 2, ay + ah / 2, bx + bw / 2, by + bh / 2
        def clip(x, y, w, h, tx, ty):
            cx, cy = x + w / 2, y + h / 2; dx, dy = tx - cx, ty - cy
            if dx == 0 and dy == 0: return cx, cy
            s = min((w / 2) / abs(dx) if dx else 1e9, (h / 2) / abs(dy) if dy else 1e9)
            return cx + dx * s, cy + dy * s
        return clip(ax, ay, aw, ah, bcx, bcy), clip(bx, by, bw, bh, acx, acy)
    H = max(b[1] + b[3] for b in box.values()) + 40
    o = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1480 {H}" width="1480" height="{H}" font-family="Segoe UI, Arial, sans-serif">',
         f'<rect width="1480" height="{H}" fill="#ffffff"/>',
         '<text x="40" y="24" font-size="20" font-weight="700" fill="#14213d">ReportFix - Entity Relationship Diagram (generated from the live schema)</text>']
    seen = {}
    for a, b, col in rels:
        (x1, y1), (x2, y2) = edge(a, b)
        dash = ' stroke-dasharray="5 4"' if b == "users" and a not in ("reports",) else ''
        o.append(f'<line x1="{x1:.0f}" y1="{y1:.0f}" x2="{x2:.0f}" y2="{y2:.0f}" stroke="{"#9aa" if dash else "#667"}" stroke-width="1.4"{dash}/>')
        # crow's foot at the child (many) end, a bar at the parent (one) end
        import math
        ang = math.atan2(y2 - y1, x2 - x1)
        px, py = x1 + 16 * math.cos(ang), y1 + 16 * math.sin(ang)
        for da in (-0.45, 0.45):
            o.append(f'<line x1="{px:.0f}" y1="{py:.0f}" x2="{x1:.0f}" y2="{y1:.0f}" stroke="#667" stroke-width="1.4" transform="rotate({math.degrees(da):.0f} {x1:.0f} {y1:.0f})"/>')
        qx, qy = x2 - 12 * math.cos(ang), y2 - 12 * math.sin(ang)
        o.append(f'<line x1="{qx - 6 * math.sin(ang):.0f}" y1="{qy + 6 * math.cos(ang):.0f}" x2="{qx + 6 * math.sin(ang):.0f}" y2="{qy - 6 * math.cos(ang):.0f}" stroke="#667" stroke-width="2"/>')
        mx, my = (x1 + x2) / 2, (y1 + y2) / 2
        k = seen.get((round(mx / 40), round(my / 40)), 0); seen[(round(mx / 40), round(my / 40))] = k + 1
        o.append(f'<text x="{mx:.0f}" y="{my - 3 + k * 12:.0f}" font-size="10" fill="#445" text-anchor="middle" paint-order="stroke" stroke="#fff" stroke-width="3">{col}</text>')
    for t, (x, y, w, h) in box.items():
        bg, fg = COL[cat(t)]
        o.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="6" fill="{bg}" stroke="{fg}" stroke-width="1.6"/>')
        o.append(f'<rect x="{x}" y="{y}" width="{w}" height="{HEAD}" rx="6" fill="{fg}"/>')
        o.append(f'<text x="{x + 10}" y="{y + 19}" font-size="14" font-weight="700" fill="#fff">{t}</text>')
        for i, (n, ty, pk, fk) in enumerate(tabs[t]):
            yy = y + HEAD + 15 + i * ROW
            tag = ("PK " if pk else "") + ("FK" if fk else "")
            o.append(f'<text x="{x + 8}" y="{yy}" font-size="11.5" fill="#222" {"font-weight=\"700\"" if pk else ""}>{n}</text>')
            o.append(f'<text x="{x + w - 8}" y="{yy}" font-size="10.5" fill="#667" text-anchor="end">{(tag + " " + ty).strip()}</text>')
    lx = 40; ly = H - 22
    for name, key in (("lookup tables", "ref"), ("core entities", "core"), ("child / event tables", "child"), ("logs", "log")):
        bg, fg = COL[key]
        o.append(f'<rect x="{lx}" y="{ly - 11}" width="14" height="14" fill="{bg}" stroke="{fg}"/><text x="{lx + 20}" y="{ly}" font-size="12" fill="#333">{name}</text>')
        lx += 190
    o.append(f'<text x="{lx + 20}" y="{ly}" font-size="12" fill="#333">line: crow-foot = many side, bar = one side (label = FK column; dashed = who-did-it links to users)</text>')
    o.append('</svg>')
    open(out, "w", encoding="utf-8").write("\n".join(o))
    print("wrote", out)

if __name__ == "__main__":
    main(os.path.join(os.path.dirname(os.path.abspath(__file__)), "erd.svg"))
