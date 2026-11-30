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
        Path("/usr/share/fonts/truetype/noto/NotoSansDevanagari-Regular.ttf"),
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


def _active_char_widths() -> dict[int, float] | None:
    if not _HAS_UNICODE_FONT:
        return None
    try:
        font = pdfmetrics.getFont(_FONT_REG)
        return getattr(getattr(font, "face", None), "charWidths", None)
    except Exception:
        return None


_FONT_CHAR_WIDTHS = _active_char_widths()


_INDIC_BLOCKS: tuple[int, ...] = (
    0x0900,  # Devanagari
    0x0980,  # Bengali / Assamese
    0x0A00,  # Gurmukhi
    0x0A80,  # Gujarati
    0x0B00,  # Odia
    0x0B80,  # Tamil
    0x0C00,  # Telugu
    0x0C80,  # Kannada
    0x0D00,  # Malayalam
)

_BRAHMIC_OFFSETS: dict[int, str] = {
    0x02: "n", 0x03: "h",
    0x05: "a", 0x06: "aa", 0x07: "i", 0x08: "ee", 0x09: "u", 0x0A: "oo",
    0x0B: "ri", 0x0F: "e", 0x10: "ai", 0x13: "o", 0x14: "au",
    0x15: "k", 0x16: "kh", 0x17: "g", 0x18: "gh", 0x19: "ng",
    0x1A: "ch", 0x1B: "chh", 0x1C: "j", 0x1D: "jh", 0x1E: "ny",
    0x1F: "t", 0x20: "th", 0x21: "d", 0x22: "dh", 0x23: "n",
    0x24: "t", 0x25: "th", 0x26: "d", 0x27: "dh", 0x28: "n", 0x29: "n",
    0x2A: "p", 0x2B: "ph", 0x2C: "b", 0x2D: "bh", 0x2E: "m",
    0x2F: "y", 0x30: "r", 0x31: "r", 0x32: "l", 0x33: "l", 0x34: "zh", 0x35: "v",
    0x36: "sh", 0x37: "sh", 0x38: "s", 0x39: "h",
    0x3E: "aa", 0x3F: "i", 0x40: "ee", 0x41: "u", 0x42: "oo",
    0x43: "ri", 0x46: "e", 0x47: "e", 0x48: "ai", 0x4A: "o", 0x4B: "o", 0x4C: "au",
    0x4D: "", 0x5C: "r", 0x5D: "rh", 0x64: ".", 0x65: ".",
    0x66: "0", 0x67: "1", 0x68: "2", 0x69: "3", 0x6A: "4",
    0x6B: "5", 0x6C: "6", 0x6D: "7", 0x6E: "8", 0x6F: "9",
}


def _indic_offset(ch: str) -> int | None:
    cp = ord(ch)
    for base in _INDIC_BLOCKS:
        if base <= cp <= base + 0x7F:
            return cp - base
    return None


def _font_supports(ch: str) -> bool:
    cp = ord(ch)
    if cp < 128:
        return True
    if not _HAS_UNICODE_FONT or not _FONT_CHAR_WIDTHS:
        return False
    return cp in _FONT_CHAR_WIDTHS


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
    "age": "Applicant Age",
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
    """Normalize unsupported glyphs & transliterate Indic text cleanly so zero missing boxes appear."""
    text = (
        str(value or "")
        .replace("₹", "Rs. ")
        .replace("☐", "[ ]")
        .replace("•", "-")
        .replace("–", "-")
        .replace("—", "-")
        .replace("·", "|")
    )
    out: list[str] = []
    prev_was_consonant = False
    for ch in text:
        if ord(ch) < 128 or _font_supports(ch):
            out.append(ch)
            prev_was_consonant = False
            continue
        off = _indic_offset(ch)
        if off is not None:
            mapped = _BRAHMIC_OFFSETS.get(off, "")
            is_matra_or_virama = 0x3E <= off <= 0x4D
            if is_matra_or_virama and prev_was_consonant and out and out[-1].endswith("a"):
                out[-1] = out[-1][:-1]
            if 0x15 <= off <= 0x39:
                out.append(mapped + "a")
                prev_was_consonant = True
            else:
                if mapped:
                    out.append(mapped)
                prev_was_consonant = False
        else:
            prev_was_consonant = False
            try:
                ch.encode("latin-1")
                if not _HAS_UNICODE_FONT:
                    out.append(ch)
            except UnicodeEncodeError:
                pass
    return escape("".join(out))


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
        ("FORMAL CITIZEN GRIEVANCE / LEGAL PETITION", "Grounded in Applicable Indian Legal & Statutory Provisions"),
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

    complaint_domain = payload.get("complaint_domain")
    complaint_category = payload.get("complaint_category")
    complaint_issue_type = payload.get("complaint_issue_type")
    jurisdiction_info = payload.get("jurisdiction") if isinstance(payload.get("jurisdiction"), dict) else {}
    auth_res = payload.get("authority_resolution") if isinstance(payload.get("authority_resolution"), dict) else {}
    verif_status = str(
        payload.get("verification_status")
        or auth_res.get("verification_status")
        or "verified_umbrella_only"
    )
    if verif_status == "verified":
        auth_status_label = "Confirmed Authority (Verified Official Portal)"
    elif verif_status == "verified_umbrella_only":
        auth_status_label = "Suggested Authority (Verified Umbrella Portal: CPGRAMS / State Portal)"
    else:
        auth_status_label = "Unverified Authority / Portal (Verify Local Office Before Filing)"

    portal_url = str(payload.get("portal_url") or auth_res.get("portal_url") or "").strip() or None
    submission_instructions: list[str] = list(payload.get("submission_instructions") or [])
    draft_disclaimer = str(
        payload.get("draft_disclaimer")
        or "Prepared with NyayaDoot as a citizen reference draft only. NyayaDoot has NOT submitted this complaint to any government portal or authority."
    )

    story: list[Any] = []
    story.append(Paragraph(_safe(doc_title), title_style))
    story.append(
        Paragraph(
            f"{_safe(doc_subtitle)} | Date: {today} | Drafted via NyayaDoot",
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

    # Particulars table combining core, taxonomy, jurisdiction & department-specific extracted facts
    age = details.get("age") or payload.get("age")
    table_rows: list[list[str]] = []
    if complaint_domain or complaint_category:
        cat_text = " > ".join(p for p in (complaint_domain, complaint_category, complaint_issue_type) if p)
        table_rows.append(["Complaint Classification", cat_text])
    table_rows.append(["Complainant / Applicant", str(complainant)])
    if age:
        age_str = str(age).strip()
        table_rows.append(["Applicant Age", f"{age_str} years" if age_str.isdigit() else age_str])
    table_rows.append(["Location / Jurisdiction", str(location)])
    if jurisdiction_info.get("state") or jurisdiction_info.get("district") or jurisdiction_info.get("municipality"):
        j_parts = [
            f"State: {jurisdiction_info['state']}" if jurisdiction_info.get("state") else None,
            f"District: {jurisdiction_info['district']}" if jurisdiction_info.get("district") else None,
            f"Body: {jurisdiction_info['municipality']}" if jurisdiction_info.get("municipality") else None,
            f"Settlement: {jurisdiction_info['settlement_type']}" if jurisdiction_info.get("settlement_type") and jurisdiction_info["settlement_type"] != "unknown" else None,
        ]
        if any(j_parts):
            table_rows.append(["Resolved Jurisdiction", " | ".join(p for p in j_parts if p)])
    if duration and duration != "Not specified":
        table_rows.append(["Pending Duration", str(duration)])
    if amount and amount != "N/A":
        table_rows.append(["Financial / Claim Amount", str(amount)])

    skip_keys = {"complainant_name", "age", "location", "duration", "amount"}
    for key, val in details.items():
        if key in skip_keys or not val:
            continue
        if key == "incident_date":
            label = (
                "Incident / Transaction Date"
                if template in {"rbi_ombudsman", "cyber_1930", "consumer_edaakhil"}
                else (
                    "Incident / Cause of Action Date"
                    if template == "generic"
                    else "Issue Start / Incident Date"
                )
            )
        else:
            label = FIELD_DISPLAY_LABELS.get(key, key.replace("_", " ").title())
        table_rows.append([label, str(val)])

    table_rows.append(["Recommended Authority Status", auth_status_label])
    if verif_status == "unverified" or not portal_url:
        table_rows.append(["Target Official Portal", f"{portal} (Direct URL unverified)"])
    else:
        table_rows.append(["Target Official Portal", f"{portal} ({portal_url})"])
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
                f"<b>Concerned Public Authority (PIO):</b> {_safe(details.get('target_authority') or dept_name)}<br/>"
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
                f"<b>RB-IOS 2021 Clause 10 Compliance:</b> Bank/Entity: <b>{_safe(details.get('bank_name') or 'Concerned Bank/NBFC')}</b> | "
                f"Transaction Date: <b>{_safe(details.get('incident_date') or 'Not specified')}</b> | "
                f"UTR/Ref: <b>{_safe(details.get('utr_number') or 'Not specified')}</b> | "
                f"First Written Complaint to Bank: <b>{_safe(details.get('first_complaint_date') or 'Pending confirmation')}</b>.",
                body_style,
            )
        )
    elif template == "cyber_1930":
        story.append(Paragraph("1. Cyber Crime Incident Particulars & Immediate Lien/Freeze Request (1930)", heading_style))
        story.append(Paragraph(_safe(narrative), body_style))
        story.append(
            Paragraph(
                f"<b>IT Act 2000 u/s 66C & 66D Record:</b> Fraud Type: <b>{_safe(details.get('fraud_type') or 'Online Financial Fraud')}</b> | "
                f"Date & Time: <b>{_safe(details.get('incident_datetime') or details.get('incident_date') or 'As stated')}</b> | "
                f"UTR/Txn ID: <b>{_safe(details.get('utr_number') or 'To be provided')}</b> | "
                f"Suspect Identifier: <b>{_safe(details.get('suspect_details') or 'As available')}</b>.",
                body_style,
            )
        )
    elif template == "nfsa_pds":
        story.append(Paragraph("1. PDS Ration Entitlement Denial / FPS Dealer Irregularity (NFSA 2013)", heading_style))
        story.append(Paragraph(_safe(narrative), body_style))
        story.append(
            Paragraph(
                f"<b>DGRO Enquiry Particulars u/s 14-16 NFSA, 2013:</b> Ration Card: <b>{_safe(details.get('ration_card_no') or 'Beneficiary Card Attached')}</b> | "
                f"FPS Dealer / Shop: <b>{_safe(details.get('dealer_name') or 'Concerned Fair Price Shop')}</b> | "
                f"Locality: <b>{_safe(location)}</b>.",
                body_style,
            )
        )
    elif template == "mgnrega_labour":
        story.append(Paragraph("1. MGNREGA Work Record & 15-Day Wage Payment Mandate Claim", heading_style))
        story.append(Paragraph(_safe(narrative), body_style))
        story.append(
            Paragraph(
                f"<b>Statutory Wage Particulars u/s 3(3) & Schedule II, MGNREGA Act 2005:</b> Job Card / Worksite: <b>{_safe(details.get('job_card_no') or 'As attached')}</b> | "
                f"Days Worked: <b>{_safe(details.get('days_worked') or duration)}</b> | "
                f"Panchayat / Contractor: <b>{_safe(details.get('employer_name') or 'Concerned Gram Panchayat')}</b>.",
                body_style,
            )
        )
    elif template == "electricity_cgrf":
        story.append(Paragraph("1. Electricity Supply / Billing Grievance u/s 42(5) Electricity Act, 2003", heading_style))
        story.append(Paragraph(_safe(narrative), body_style))
        story.append(
            Paragraph(
                f"<b>CGRF Consumer Filing Record:</b> Electricity Consumer / CA No.: <b>{_safe(details.get('consumer_no') or 'Attached on Latest Bill')}</b> | "
                f"Feeder / Address: <b>{_safe(location)}</b> | "
                f"Pending Duration: <b>{_safe(duration)}</b>.",
                body_style,
            )
        )
    elif template == "pmjay_cgrms":
        story.append(Paragraph("1. Ayushman Bharat (PM-JAY) Cashless Denial / Hospital Overcharging Details", heading_style))
        story.append(Paragraph(_safe(narrative), body_style))
        story.append(
            Paragraph(
                f"<b>NHA CGRMS Beneficiary Verification:</b> Empanelled Hospital: <b>{_safe(details.get('hospital_name') or 'Concerned Hospital')}</b> | "
                f"PM-JAY ID: <b>{_safe(details.get('pmjay_id') or 'Card Attached')}</b> | "
                f"Unauthorized Demand / Claim: <b>{_safe(amount)}</b> (Helpline 14555).",
                body_style,
            )
        )
    elif template == "rtps_appeal":
        story.append(Paragraph("1. Time-Bound Citizen Service First Appeal under State RTPS Act", heading_style))
        story.append(Paragraph(_safe(narrative), body_style))
        story.append(
            Paragraph(
                f"<b>RTPS Application Reference:</b> Requested Service / Certificate: <b>{_safe(details.get('certificate_type') or 'Notified Citizen Certificate')}</b> | "
                f"Application / Acknowledgement No.: <b>{_safe(details.get('application_no') or 'Receipt Attached')}</b> | "
                f"Pending Duration: <b>{_safe(duration)}</b>.",
                body_style,
            )
        )
    elif template == "pension_welfare":
        story.append(Paragraph("1. Social Security Pension Arrears & DBT Verification Statement", heading_style))
        story.append(Paragraph(_safe(narrative), body_style))
        story.append(
            Paragraph(
                f"<b>Beneficiary Pension Particulars:</b> Pension / NSAP ID: <b>{_safe(details.get('pension_id') or 'As per Aadhaar/Bank Passbook')}</b> | "
                f"Pending Duration: <b>{_safe(duration)}</b> | Arrears Claimed: <b>{_safe(amount)}</b>.",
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
                    f"- <b>{_safe(st.get('act'))}</b> ({_safe(st.get('section'))}): {_safe(st.get('summary'))} "
                    f"<i>[Source: {_safe(st.get('verified_source'))}]</i>",
                    body_style,
                )
            )
    else:
        story.append(Paragraph("- Standard CPGRAMS Citizen Grievance Redressal Guidelines.", body_style))

    story.append(Paragraph("3. Relief / Action Prayed", heading_style))
    story.append(Paragraph(_safe(relief_sought), body_style))

    if attachments:
        story.append(Paragraph("4. Recommended Supporting Attachments Checklist", heading_style))
        for item in attachments:
            story.append(Paragraph(f"[ ]  {_safe(item)}", body_style))

    story.append(Paragraph("5. Submission Guidance & Verification Notice", heading_style))
    if submission_instructions:
        for idx, step in enumerate(submission_instructions, start=1):
            story.append(Paragraph(f"{idx}. {_safe(step)}", body_style))
    else:
        if verif_status == "unverified" or not portal_url:
            story.append(
                Paragraph(
                    f"Please submit this petition directly with {_safe(dept_name)}. Note: Direct official portal URL is currently unverified — confirm your local authority portal before submitting.",
                    body_style,
                )
            )
        else:
            story.append(
                Paragraph(
                    f"Submit this draft via {_safe(portal)} ({_safe(portal_url)}) or directly with {_safe(dept_name)}.",
                    body_style,
                )
            )

    story.append(Spacer(1, 8))
    story.append(
        Paragraph(
            f"<b>Verification:</b> I declare that the facts stated above are true to the best of my knowledge and belief.<br/><br/>"
            f"Yours faithfully,<br/><b>{_safe(complainant)}</b><br/>Date: {today} | Place: {_safe(location)}<br/><br/>"
            f"<i>{_safe(draft_disclaimer)}</i>",
            body_style,
        )
    )

    doc.build(story)
    return buffer.getvalue()
