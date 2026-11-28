"""Generate a formal, portal-ready grievance / RTI petition PDF using ReportLab."""

from __future__ import annotations

from datetime import datetime
from io import BytesIO
from typing import Any

from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from reportlab.lib import colors


def build_petition_pdf(payload: dict[str, Any]) -> bytes:
    """Render a structured formal petition PDF and return raw bytes."""
    buffer = BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        leftMargin=20 * mm,
        rightMargin=20 * mm,
        topMargin=18 * mm,
        bottomMargin=18 * mm,
        title="NyayaDoot Formal Grievance Petition",
    )

    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "NyayaTitle",
        parent=styles["Heading1"],
        fontSize=15,
        spaceAfter=4,
        textColor=colors.HexColor("#111827"),
    )
    sub_style = ParagraphStyle(
        "NyayaSub",
        parent=styles["Normal"],
        fontSize=9,
        textColor=colors.HexColor("#4B5563"),
        spaceAfter=12,
    )
    heading_style = ParagraphStyle(
        "NyayaH2",
        parent=styles["Heading2"],
        fontSize=11,
        spaceBefore=10,
        spaceAfter=4,
        textColor=colors.HexColor("#1E3A8A"),
    )
    body_style = ParagraphStyle(
        "NyayaBody",
        parent=styles["Normal"],
        fontSize=10,
        leading=14,
        spaceAfter=6,
    )

    story: list[Any] = []
    today = datetime.now().strftime("%d %B %Y")

    story.append(Paragraph("FORMAL CITIZEN GRIEVANCE / ACTION PETITION", title_style))
    story.append(
        Paragraph(
            f"Generated via NyayaDoot Voice-First Civic Drafter · Date: {today} · Grounded in Verified Indian Statutes",
            sub_style,
        )
    )

    dept_name = payload.get("department_name", "Concerned Public Authority")
    portal = payload.get("portal", "CPGRAMS / State e-District")
    complainant = payload.get("complainant_name") or "Citizen Applicant"
    location = payload.get("location") or "Not specified"
    duration = payload.get("duration") or "Ongoing"
    amount = payload.get("amount") or "N/A"
    subject = payload.get("subject") or "Formal Grievance for Time-Bound Redressal"
    narrative = payload.get("narrative") or ""
    statutes = payload.get("statutes") or []
    escalation = payload.get("escalation_authority") or "Appellate Authority"

    story.append(Paragraph("To,", body_style))
    story.append(Paragraph(f"<b>The Grievance Redressal Officer / Public Information Officer</b><br/>{dept_name}<br/>Location / Jurisdiction: {location}", body_style))
    story.append(Spacer(1, 6))

    story.append(Paragraph(f"<b>Subject:</b> {subject}", body_style))
    story.append(Spacer(1, 6))

    table_data = [
        ["Complainant Name", complainant],
        ["Location / Ward / District", location],
        ["Pending Duration", duration],
        ["Financial / Relief Amount", amount],
        ["Recommended Portal", portal],
        ["Escalation Authority", escalation],
    ]
    tbl = Table(table_data, colWidths=[52 * mm, 115 * mm])
    tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (0, -1), colors.HexColor("#F3F4F6")),
                ("TEXTCOLOR", (0, 0), (-1, -1), colors.HexColor("#111827")),
                ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 9),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#D1D5DB")),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("PADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    story.append(tbl)

    story.append(Paragraph("1. Statement of Facts (Citizen Account)", heading_style))
    story.append(Paragraph(narrative, body_style))

    story.append(Paragraph("2. Verified Legal & Citizen Charter Provisions", heading_style))
    if statutes:
        for st in statutes:
            story.append(
                Paragraph(
                    f"• <b>{st.get('act')}</b> ({st.get('section')}): {st.get('summary')} "
                    f"<i>[Source: {st.get('verified_source')}]</i>",
                    body_style,
                )
            )
    else:
        story.append(Paragraph("• Standard CPGRAMS Citizen Grievance Redressal Guidelines.", body_style))

    story.append(Paragraph("3. Relief Sought", heading_style))
    story.append(
        Paragraph(
            "I respectfully request that this grievance be registered with an official docket number, "
            "inspected within the mandated service delivery timeline, and resolved with written/SMS confirmation.",
            body_style,
        )
    )

    story.append(Spacer(1, 12))
    story.append(Paragraph(f"Yours faithfully,<br/><b>{complainant}</b><br/>Date: {today}", body_style))

    doc.build(story)
    return buffer.getvalue()
