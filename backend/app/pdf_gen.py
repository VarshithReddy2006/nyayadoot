"""Generate department-specific, portal-ready legal & civic petition PDFs using ReportLab."""

from __future__ import annotations

from datetime import datetime
from io import BytesIO
from pathlib import Path
from typing import Any
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle


def _init_fonts() -> tuple[str, str, bool]:
    """Register a Unicode TTF font if available on the host OS; else fall back to Helvetica."""
    candidates = [
        Path("C:/Windows/Fonts/Nirmala.ttf"),
        Path("C:/Windows/Fonts/arialuni.ttf"),
        Path("/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf"),
        Path("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),
    ]
    for path in candidates:
        if path.exists():
            try:
                if "NyayaUnicode" not in pdfmetrics.getRegisteredFontNames():
                    pdfmetrics.registerFont(TTFont("NyayaUnicode", str(path)))
                return "NyayaUnicode", "NyayaUnicode", True
            except Exception:
                continue
    return "Helvetica", "Helvetica-Bold", False


_FONT_REG, _FONT_BOLD, _HAS_UNICODE_FONT = _init_fonts()


TEMPLATE_TITLES: dict[str, tuple[str, str]] = {
    "pension_welfare": (
        "SOCIAL SECURITY / PENSION GRIEVANCE PETITION",
        "State Social Welfare / e-District / CPGRAMS Portal Format",
    ),
    "municipal_water": (
        "CIVIC WATER SUPPLY & SANITATION COMPLAINT",
        "Municipal Corporation / Swachhata / PHED Redressal Format",
    ),
    "electricity_cgrf": (
        "ELECTRICITY CONSUMER GRIEVANCE (CGRF)",
        "Under Section 42(5) of the Electricity Act, 2003",
    ),
    "consumer_edaakhil": (
        "CONSUMER COMPLAINT MEMORANDUM (E-DAAKHIL / NCH)",
        "Under Section 35 of the Consumer Protection Act, 2019",
    ),
    "rti_form_a": (
        "FORM-A: APPLICATION FOR INFORMATION (RTI ACT, 2005)",
        "Under Section 6(1) & Section 7(1) of the Right to Information Act, 2005",
    ),
    "rbi_ombudsman": (
        "FORMAL COMPLAINT TO THE RBI INTEGRATED OMBUDSMAN",
        "Under Reserve Bank - Integrated Ombudsman Scheme, 2021 (CMS Portal)",
    ),
    "cyber_1930": (
        "CYBER CRIME INCIDENT REPORT & FREEZE REQUEST (1930)",
        "Under Sections 66C & 66D of the Information Technology Act, 2000",
    ),
    "nfsa_pds": (
        "RATION / PDS GRIEVANCE PETITION TO DGRO",
        "Under Sections 14, 15 & 16 of the National Food Security Act, 2013",
    ),
    "mgnrega_labour": (
        "UNPAID WAGES & DELAY COMPENSATION CLAIM",
        "Under MGNREGA Act, 2005 (15-Day Wage Payment Mandate) / SAMADHAN",
    ),
    "police_bnss_173": (
        "APPLICATION U/S 173(4) BNSS, 2023 TO SUPERINTENDENT OF POLICE",
        "Seeking Direction for Registration of FIR upon Police Station Refusal",
    ),
    "pmjay_cgrms": (
        "AYUSHMAN BHARAT (PM-JAY) BENEFICIARY GRIEVANCE",
        "National Health Authority CGRMS & Consumer Protection Act, 2019",
    ),
    "rtps_appeal": (
        "FIRST APPEAL UNDER STATE RIGHT TO PUBLIC SERVICES (RTPS) ACT",
        "For Time-Bound Issuance of Notified Citizen Certificate / Service",
    ),
}

FIELD_DISPLAY_LABELS: dict[str, str] = {
    "complainant_name": "Complainant / Applicant Name",
    "location": "Location / Ward / District",
    "duration": "Pending Duration",
    "amount": "Disputed / Claim Amount",
    "bank_name": "Bank / NBFC / Payment App",
    "utr_number": "UTR / Transaction Ref. No.",
    "incident_date": "Incident / Transaction Date",
    "first_complaint_date": "First Complaint to Bank (30-Day Rule)",
    "fraud_type": "Type of Cyber Fraud",
    "incident_datetime": "Incident Date & Exact Time",
    "suspect_details": "Suspect Phone / UPI / Account",
    "ration_card_no": "Ration Card No. & Category",
    "dealer_name": "FPS Dealer / Shop / Ward",
    "job_card_no": "MGNREGA Job Card / Worksite",
    "days_worked": "Days Worked & Period",
    "employer_name": "Panchayat / Employer / Contractor",
    "police_station": "Refusing Police Station (Thana)",
    "refusal_date": "Date of FIR Refusal",
    "accused_details": "Accused Person Details",
    "hospital_name": "Hospital Name & City",
    "pmjay_id": "Ayushman / PM-JAY Card ID",
    "certificate_type": "Certificate / Service Type",
    "application_no": "Application / Acknowledgement No.",
    "consumer_no": "Electricity Consumer / CA No.",
    "company_name": "Opposite Party / Company / Brand",
    "target_authority": "Concerned Public Authority (PIO)",
    "pension_id": "Pension / Beneficiary ID",
}


def _safe(value: Any) -> str:
    text = str(value or "")
    if not _HAS_UNICODE_FONT:
        text = text.replace("₹", "Rs. ").replace("☐", "[ ]").replace("•", "-")
        text = text.encode("latin-1", errors="ignore").decode("latin-1")
    return escape(text)


def build_petition_pdf(payload: dict[str, Any]) -> bytes:
    """Render a department-specific formal legal petition PDF and return raw bytes."""
    buffer = BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        leftMargin=18 * mm,
        rightMargin=18 * mm,
        topMargin=16 * mm,
        bottomMargin=16 * mm,
        title="NyayaDoot Formal Department Petition",
    )

    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "NyayaTitle",
        parent=styles["Heading1"],
        fontName=_FONT_BOLD,
        fontSize=14,
        leading=17,
        spaceAfter=3,
        textColor=colors.HexColor("#0F172A"),
    )
    sub_style = ParagraphStyle(
        "NyayaSub",
        parent=styles["Normal"],
        fontName=_FONT_REG,
        fontSize=9,
        textColor=colors.HexColor("#475569"),
        spaceAfter=10,
    )
    heading_style = ParagraphStyle(
        "NyayaH2",
        parent=styles["Heading2"],
        fontName=_FONT_BOLD,
        fontSize=10.5,
        spaceBefore=9,
        spaceAfter=4,
        textColor=colors.HexColor("#1E3A8A"),
    )
    body_style = ParagraphStyle(
        "NyayaBody",
        parent=styles["Normal"],
        fontName=_FONT_REG,
        fontSize=9.5,
        leading=13.5,
        spaceAfter=5,
    )
    urgent_style = ParagraphStyle(
        "NyayaUrgent",
        parent=styles["Normal"],
        fontName=_FONT_REG,
        fontSize=9.5,
        leading=13,
        textColor=colors.HexColor("#991B1B"),
    )

    template = payload.get("pdf_template") or "generic"
    doc_title, doc_subtitle = TEMPLATE_TITLES.get(
        template,
        ("FORMAL CITIZEN GRIEVANCE / ACTION PETITION", "Grounded in Verified Indian Statutes"),
    )

    today = datetime.now().strftime("%d %B %Y")
    dept_name = payload.get("department_name") or "Concerned Public Authority"
    addressee = payload.get("addressee") or f"The Grievance Redressal Officer, {dept_name}"
    portal = payload.get("portal") or "CPGRAMS / Official Portal"
    complainant = payload.get("complainant_name") or "Citizen Applicant"
    location = payload.get("location") or "Not specified"
    duration = payload.get("duration") or "Not specified"
    amount = payload.get("amount") or "N/A"
    subject = payload.get("subject") or "Formal Grievance for Time-Bound Redressal"
    narrative = payload.get("narrative") or ""
    relief_sought = payload.get("relief_sought") or (
        "I respectfully request that this grievance be registered with an official docket number, "
        "enquired into within the mandated service delivery timeline, and resolved with written/SMS confirmation."
    )
    escalation = payload.get("escalation_authority") or "Appellate Authority"
    statutes = payload.get("statutes") or []
    details: dict[str, Any] = dict(payload.get("details") or {})
    attachments: list[str] = list(payload.get("attachments") or [])
    urgent_banner = payload.get("urgent_banner")

    story: list[Any] = []
    story.append(Paragraph(_safe(doc_title), title_style))
    story.append(
        Paragraph(
            f"{_safe(doc_subtitle)} · Date: {today} · Drafted via NyayaDoot",
            sub_style,
        )
    )

    if urgent_banner and urgent_banner.get("title"):
        urgent_tbl = Table(
            [
                [
                    Paragraph(
                        f"<b>URGENT ACTION: {_safe(urgent_banner.get('title'))}</b><br/>"
                        f"{_safe(urgent_banner.get('message', ''))}",
                        urgent_style,
                    )
                ]
            ],
            colWidths=[174 * mm],
        )
        urgent_tbl.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#FEF2F2")),
                    ("BOX", (0, 0), (-1, -1), 1.0, colors.HexColor("#DC2626")),
                    ("PADDING", (0, 0), (-1, -1), 7),
                ]
            )
        )
        story.append(urgent_tbl)
        story.append(Spacer(1, 7))

    # Addressee block tailored to template
    story.append(Paragraph("<b>To,</b>", body_style))
    if template == "consumer_edaakhil":
        opposite = details.get("company_name") or "The Opposite Party (Seller / Service Provider)"
        story.append(
            Paragraph(
                f"<b>{_safe(addressee)}</b><br/>"
                f"Jurisdiction: {_safe(location)}<br/><br/>"
                f"<b>Complainant:</b> {_safe(complainant)} ({_safe(location)})<br/>"
                f"<b>Versus / Opposite Party:</b> {_safe(opposite)}",
                body_style,
            )
        )
    else:
        story.append(
            Paragraph(
                f"<b>{_safe(addressee)}</b><br/>"
                f"{_safe(dept_name)}<br/>"
                f"Jurisdiction / Location: {_safe(location)}",
                body_style,
            )
        )
    story.append(Spacer(1, 5))

    story.append(Paragraph(f"<b>Subject:</b> {_safe(subject)}", body_style))
    story.append(Spacer(1, 5))

    # Particulars table combining core & department-specific extracted facts
    table_rows: list[list[str]] = [
        ["Complainant / Applicant", str(complainant)],
        ["Location / Jurisdiction", str(location)],
    ]
    if duration and duration != "Not specified":
        table_rows.append(["Pending Duration", str(duration)])
    if amount and amount != "N/A":
        table_rows.append(["Financial / Claim Amount", str(amount)])

    skip_keys = {"complainant_name", "location", "duration", "amount"}
    for key, val in details.items():
        if key in skip_keys or not val:
            continue
        label = FIELD_DISPLAY_LABELS.get(key, key.replace("_", " ").title())
        table_rows.append([label, str(val)])

    table_rows.append(["Target Official Portal", str(portal)])
    table_rows.append(["Escalation / Appellate Authority", str(escalation)])

    tbl = Table([[_safe(c) for c in row] for row in table_rows], colWidths=[58 * mm, 116 * mm])
    tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (0, -1), colors.HexColor("#F1F5F9")),
                ("TEXTCOLOR", (0, 0), (-1, -1), colors.HexColor("#0F172A")),
                ("FONTNAME", (0, 0), (0, -1), _FONT_BOLD),
                ("FONTNAME", (1, 0), (1, -1), _FONT_REG),
                ("FONTSIZE", (0, 0), (-1, -1), 8.8),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("PADDING", (0, 0), (-1, -1), 4.5),
            ]
        )
    )
    story.append(tbl)

    if template == "rti_form_a":
        story.append(Paragraph("1. Particulars of Information Sought (Section 6(1) RTI Act, 2005)", heading_style))
        story.append(
            Paragraph(
                f"<b>Concerned Public Authority:</b> {_safe(details.get('target_authority') or dept_name)}<br/>"
                f"<b>Details / Records Requested:</b> {_safe(narrative)}",
                body_style,
            )
        )
        story.append(
            Paragraph(
                "<b>Fee Declaration:</b> Statutory application fee of Rs. 10/- enclosed via IPO/Online RTI Portal "
                "(or exempt under Section 7(5) proviso if BPL cardholder).",
                body_style,
            )
        )
    elif template == "police_bnss_173":
        story.append(Paragraph("1. Statement of Cognizable Offence & Refusal by Police Station", heading_style))
        story.append(
            Paragraph(
                f"That on <b>{_safe(details.get('refusal_date') or 'the date mentioned')}</b>, the undersigned approached "
                f"<b>{_safe(details.get('police_station') or 'the concerned Police Station')}</b> to lodge an FIR under Section 173(1) BNSS, 2023, "
                "which was refused. Therefore, this application is submitted to your good office u/s 173(4) BNSS, 2023:<br/><br/>"
                f"{_safe(narrative)}",
                body_style,
            )
        )
    elif template == "consumer_edaakhil":
        story.append(Paragraph("1. Facts of the Case, Cause of Action & Limitation", heading_style))
        story.append(Paragraph(_safe(narrative), body_style))
        story.append(
            Paragraph(
                f"<b>Cause of Action & Jurisdiction:</b> Deficiency in service / defective goods u/s 2(11) of the Consumer Protection Act, 2019 "
                f"against <b>{_safe(details.get('company_name') or 'Opposite Party')}</b>. "
                f"Complaint is within the 2-year limitation period under Section 69 (Incident/Purchase Date: {_safe(details.get('incident_date') or 'as stated')}).",
                body_style,
            )
        )
    elif template == "rbi_ombudsman":
        story.append(Paragraph("1. Statement of Facts & 30-Day Bank Escalation Proof", heading_style))
        story.append(Paragraph(_safe(narrative), body_style))
        story.append(
            Paragraph(
                f"<b>RB-IOS 2021 Clause 10 Compliance:</b> Transaction Date: <b>{_safe(details.get('incident_date') or 'Not specified')}</b> · "
                f"UTR/Ref: <b>{_safe(details.get('utr_number') or 'Not specified')}</b> · "
                f"First Written Complaint to Bank: <b>{_safe(details.get('first_complaint_date') or 'Pending confirmation')}</b>.",
                body_style,
            )
        )
    else:
        story.append(Paragraph("1. Statement of Facts", heading_style))
        story.append(Paragraph(_safe(narrative), body_style))

    story.append(Paragraph("2. Verified Legal & Statutory Provisions", heading_style))
    if statutes:
        for st in statutes:
            story.append(
                Paragraph(
                    f"• <b>{_safe(st.get('act'))}</b> ({_safe(st.get('section'))}): {_safe(st.get('summary'))} "
                    f"<i>[Source: {_safe(st.get('verified_source'))}]</i>",
                    body_style,
                )
            )
    else:
        story.append(Paragraph("• Standard CPGRAMS Citizen Grievance Redressal Guidelines.", body_style))

    story.append(Paragraph("3. Relief / Action Prayed", heading_style))
    story.append(Paragraph(_safe(relief_sought), body_style))

    if attachments:
        story.append(Paragraph("4. Recommended Supporting Attachments Checklist", heading_style))
        for item in attachments:
            story.append(Paragraph(f"☐  {_safe(item)}", body_style))

    story.append(Spacer(1, 10))
    story.append(
        Paragraph(
            f"<b>Verification:</b> I declare that the facts stated above are true to the best of my knowledge and belief.<br/><br/>"
            f"Yours faithfully,<br/><b>{_safe(complainant)}</b><br/>Date: {today} · Place: {_safe(location)}",
            body_style,
        )
    )

    doc.build(story)
    return buffer.getvalue()
