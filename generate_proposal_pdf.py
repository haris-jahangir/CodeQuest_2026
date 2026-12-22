import os
from reportlab.lib.pagesizes import letter
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle
)
from reportlab.pdfgen import canvas

PDF_PATH = os.path.join(r"c:\Projects\CodeQuest_2026", "ReportFix_CS220_Project_Proposal.pdf")

class SimpleNumberedCanvas(canvas.Canvas):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self._saved_page_states = []

    def showPage(self):
        self._saved_page_states.append(dict(self.__dict__))
        self._startPage()

    def save(self):
        num_pages = len(self._saved_page_states)
        for state in self._saved_page_states:
            self.__dict__.update(state)
            self.draw_page_decorations(num_pages)
            super().showPage()
        super().save()

    def draw_page_decorations(self, total_pages):
        self.saveState()
        self.setFont("Helvetica", 8)
        self.setFillColor(colors.HexColor("#64748B"))
        
        # Footer
        footer_text = f"Page {self._pageNumber} of {total_pages}"
        self.drawString(36, 25, "National University of Sciences & Technology (NUST) · MCS")
        self.drawRightString(576, 25, footer_text)
        self.setStrokeColor(colors.HexColor("#CBD5E1"))
        self.setLineWidth(0.5)
        self.line(36, 35, 576, 35)
        self.restoreState()


def build_pdf():
    # 0.5 in margins = 36 pt, printable width = 540 pt
    doc = SimpleDocTemplate(
        PDF_PATH,
        pagesize=letter,
        leftMargin=36,
        rightMargin=36,
        topMargin=36,
        bottomMargin=45
    )

    styles = getSampleStyleSheet()

    c_primary = colors.HexColor("#0F2C59")
    c_secondary = colors.HexColor("#1E3A8A")
    c_dark = colors.HexColor("#1E293B")
    c_border = colors.HexColor("#CBD5E1")
    c_bg_light = colors.HexColor("#F8FAFC")

    title_style = ParagraphStyle(
        'DocTitle',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=12,
        leading=15,
        textColor=colors.white,
        alignment=1
    )
    
    subtitle_style = ParagraphStyle(
        'DocSubTitle',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=9,
        leading=12,
        textColor=colors.HexColor("#E2E8F0"),
        alignment=1
    )

    meta_label = ParagraphStyle(
        'MetaLabel',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=8.5,
        leading=11,
        textColor=c_secondary
    )

    meta_val = ParagraphStyle(
        'MetaVal',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=8.5,
        leading=11,
        textColor=c_dark
    )

    sec_num = ParagraphStyle(
        'SecNum',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=10,
        leading=13,
        textColor=c_primary,
        spaceBefore=10,
        spaceAfter=4
    )

    body_text = ParagraphStyle(
        'BodyDark',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=8.5,
        leading=12,
        textColor=c_dark,
        alignment=4
    )

    th_style = ParagraphStyle(
        'TH',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=8.5,
        leading=11,
        textColor=colors.white
    )

    td_name = ParagraphStyle(
        'TDName',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=8.2,
        leading=11,
        textColor=c_primary
    )

    td_desc = ParagraphStyle(
        'TDDesc',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=8.2,
        leading=11,
        textColor=c_dark
    )

    deliv_text = ParagraphStyle(
        'DelivText',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=8.5,
        leading=12,
        textColor=c_dark,
        leftIndent=12,
        spaceBefore=3
    )

    story = []

    # 1. Header Banner Block
    banner_data = [
        [
            Paragraph("DATABASE SYSTEMS (CS-220) &nbsp;·&nbsp; SEMESTER PROJECT PROPOSAL", title_style)
        ],
        [
            Paragraph("<b>ReportFix</b> &nbsp;—&nbsp; Campus Issue Reporting, Triage &amp; Resolution Verification System", subtitle_style)
        ]
    ]
    banner_table = Table(banner_data, colWidths=[540])
    banner_table.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,-1), c_primary),
        ('ALIGN', (0,0), (-1,-1), 'CENTER'),
        ('VALIGN', (0,0), (-1,-1), 'MIDDLE'),
        ('TOPPADDING', (0,0), (-1,0), 6),
        ('BOTTOMPADDING', (0,0), (-1,0), 2),
        ('TOPPADDING', (0,1), (-1,1), 1),
        ('BOTTOMPADDING', (0,1), (-1,1), 6),
    ]))
    story.append(banner_table)

    # 2. Meta Table
    meta_data = [
        [
            Paragraph("Course", meta_label),
            Paragraph("Database Systems (CS-220)", meta_val),
            Paragraph("Class", meta_label),
            Paragraph("BESE 31 B , Fall 2026", meta_val),
        ],
        [
            Paragraph("Instructor", meta_label),
            Paragraph("Lecturer Sehrish Ferdous", meta_val),
            Paragraph("Submitted", meta_label),
            Paragraph("25 Nov 2026", meta_val),
        ],
        [
            Paragraph("Group Members", meta_label),
            Paragraph("<b>Haris Jahangir</b> (Team Lead) &nbsp;&nbsp;|&nbsp;&nbsp; <b>Mohib Ul Rehman</b> &nbsp;&nbsp;|&nbsp;&nbsp; <b>Huzaifa Shehbaz</b> &nbsp;&nbsp;|&nbsp;&nbsp; <b>Baaz Saghir</b>", meta_val),
            "", ""
        ]
    ]
    meta_table = Table(meta_data, colWidths=[85, 185, 80, 190])
    meta_table.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,-1), c_bg_light),
        ('BOX', (0,0), (-1,-1), 0.5, c_border),
        ('INNERGRID', (0,0), (-1,-1), 0.5, colors.HexColor("#E2E8F0")),
        ('SPAN', (1, 2), (3, 2)),
        ('VALIGN', (0,0), (-1,-1), 'MIDDLE'),
        ('TOPPADDING', (0,0), (-1,-1), 3.5),
        ('BOTTOMPADDING', (0,0), (-1,-1), 3.5),
        ('LEFTPADDING', (0,0), (-1,-1), 6),
        ('RIGHTPADDING', (0,0), (-1,-1), 6),
    ]))
    story.append(meta_table)
    story.append(Spacer(1, 6))

    # 3. Section 01: Problem Description
    story.append(Paragraph("<b>01 &nbsp; PROBLEM DESCRIPTION</b>", sec_num))
    prob = (
        "Campus maintenance complaints at MCS (such as broken lab equipment, WiFi outages, power faults, or water issues) "
        "are currently handled through manual registers, phone calls, or informal messages. Because there is no central database, "
        "when an issue happens in a shared place like Lab 3, dozens of students report the exact same problem separately. "
        "This creates extreme duplicate records, clutters staff queues, and makes it impossible to see which issues are genuinely urgent. "
        "Furthermore, maintenance staff frequently mark complaints as 'resolved' in records without actually fixing them, and students "
        "have no way to verify or dispute the closure. Finally, sensitive complaints (such as ragging, harassment, or bullying) cannot be "
        "reported safely because current channels lack privacy protection and role-based data isolation."
    )
    story.append(Paragraph(prob, body_text))
    story.append(Spacer(1, 6))

    # 4. Section 02: Proposed Solution
    story.append(Paragraph("<b>02 &nbsp; PROPOSED SOLUTION</b>", sec_num))
    sol = (
        "We will build a relational database system called <b>ReportFix</b> to organize, deduplicate, and verify campus issue reports. "
        "Every campus place (Lab 1–5, Library, Cafeteria, Blocks) is stored under a unique ID and mapped to its responsible department "
        "(EE, CSE, IS, Library, Cafeteria, Labs). When a student submits a complaint, the database automatically checks if an open issue "
        "already exists for that location and problem type. If a match exists, it links the student to the existing issue ('Me Too') instead "
        "of creating a duplicate record, while increasing its crowd priority. When staff mark an issue as resolved, the affected students "
        "receive a voting prompt to confirm or dispute the fix; if students dispute it, the database automatically reopens the issue. "
        "Sensitive complaints are flagged as confidential and isolated so they are visible only to the designated administrator."
    )
    story.append(Paragraph(sol, body_text))
    story.append(Spacer(1, 8))

    # 5. Section 03: Core Functions
    story.append(Paragraph("<b>03 &nbsp; CORE FUNCTIONS</b>", sec_num))

    func_data = [
        [Paragraph("FUNCTION", th_style), Paragraph("DESCRIPTION", th_style)],
        [
            Paragraph("Campus Registry", td_name),
            Paragraph("Store all campus blocks, rooms, and labs with unique IDs, mapped to their responsible departments with foreign keys.", td_desc)
        ],
        [
            Paragraph("Duplicate Grouping", td_name),
            Paragraph("Match incoming reports with existing open issues by place and problem type; link the student to the issue instead of creating duplicate records.", td_desc)
        ],
        [
            Paragraph("Priority Calculation", td_name),
            Paragraph("Compute priority from impact level (P1 safety hazards down to P4 minor issues) and crowd count, ensuring critical hazards always stay on top.", td_desc)
        ],
        [
            Paragraph("Resolution Voting", td_name),
            Paragraph("When staff mark an issue resolved, allow affected students to vote 'Confirm' or 'Dispute'. If disputes exceed confirms, automatically reopen the ticket.", td_desc)
        ],
        [
            Paragraph("Confidential Reports", td_name),
            Paragraph("Quarantine harassment and ragging reports with privacy flags so they are hidden from public boards and staff, and routed only to Admin.", td_desc)
        ],
        [
            Paragraph("Admin Dashboard", td_name),
            Paragraph("Visual summary charts showing issue counts by department, resolution reliability percentages, campus problem hotspots, and pending tickets.", td_desc)
        ]
    ]

    func_table = Table(func_data, colWidths=[130, 410])
    func_table.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,0), c_primary),
        ('BOX', (0,0), (-1,-1), 0.5, c_border),
        ('INNERGRID', (0,0), (-1,-1), 0.5, colors.HexColor("#E2E8F0")),
        ('ROWBACKGROUNDS', (0,1), (-1,-1), [colors.white, c_bg_light]),
        ('VALIGN', (0,0), (-1,-1), 'MIDDLE'),
        ('TOPPADDING', (0,0), (-1,-1), 3.5),
        ('BOTTOMPADDING', (0,0), (-1,-1), 3.5),
        ('LEFTPADDING', (0,0), (-1,-1), 6),
        ('RIGHTPADDING', (0,0), (-1,-1), 6),
    ]))
    story.append(func_table)
    story.append(Spacer(1, 8))

    # 6. Section 04: Expected Deliverables
    story.append(Paragraph("<b>04 &nbsp; EXPECTED DELIVERABLES</b>", sec_num))
    d1 = "• <b>ERD</b> showing entities (User, Place, Department, Issue, Report, Membership, Vote, Note, AuditLog), attributes, relationships, and cardinalities."
    d2 = "• <b>Relational schema</b> with primary and foreign keys, normalized to 3NF, with the normalization steps documented."
    d3 = "• <b>MySQL / SQLite database</b> with tables, constraints (PK, FK, NOT NULL, UNIQUE, CHECK, DEFAULT), and the main insert, update, delete, and retrieval queries."
    d4 = "• <b>A web front end</b> connected to the database with a student reporting portal, department queues, voting ballots, and an analytics dashboard."
    d5 = "• <b>Final project report</b>, plus a live demonstration and viva."

    story.append(Paragraph(d1, deliv_text))
    story.append(Paragraph(d2, deliv_text))
    story.append(Paragraph(d3, deliv_text))
    story.append(Paragraph(d4, deliv_text))
    story.append(Paragraph(d5, deliv_text))

    # Build PDF
    doc.build(story, canvasmaker=SimpleNumberedCanvas)
    print(f"PDF successfully generated at: {PDF_PATH}")

if __name__ == "__main__":
    build_pdf()
