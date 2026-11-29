"""Pan-India language detection and ReportLab PDF generation tests."""

from __future__ import annotations

from typing import Any

import pytest

from backend.app import pdf_gen
from backend.app.extractor import _infer_text_language, get_language_label
from backend.app.pdf_gen import TEMPLATE_TITLES, build_petition_pdf


@pytest.mark.parametrize(
    ("text", "expected_lang"),
    [
        ("मेरी विधवा पेंशन 5 महीने से बंद है", "hi-IN"),
        ("राउर अरजी खातिर कवन कागद बा", "bho-IN"),
        ("माझे वीज बिल खूप जास्त आले आहे सांगा", "mr-IN"),
        ("మా వీధిలో మంచి నీళ్ళు రావడం లేదు", "te-IN"),
        ("Naaku water supply problem undi", "te-IN"),
        ("எங்கள் தெருவில் குடிநீர் வரவில்லை", "ta-IN"),
        ("Enakku thanni problem irukku", "ta-IN"),
        ("ನಮ್ಮ ಬೀದಿಯಲ್ಲಿ ಕುಡಿಯುವ ನೀರು ಬರುತ್ತಿಲ್ಲ", "kn-IN"),
        ("ഞങ്ങളുടെ തെരുവിൽ വെള്ളം കിട്ടുന്നില്ല", "ml-IN"),
        ("আমাদের পাড়ায় পানীয় জলের সমস্যা", "bn-IN"),
        ("আমাৰ অঞ্চলত ৰেচন সমস্যা হৈছে", "as-IN"),
        ("અમારા વિસ્તારમાં પાણીની સમસ્યા છે", "gu-IN"),
        ("ਸਾਡੇ ਮੁਹੱਲੇ ਵਿੱਚ ਬਿਜਲੀ ਦੀ ਸਮੱਸਿਆ ਹੈ", "pa-IN"),
        ("ଆମ ଅଞ୍ଚଳରେ ପିଇବା ପାଣି ସମସ୍ୟା ଅଛି", "or-IN"),
        ("ہمارے محلے میں پانی کا مسئلہ ہے", "ur-IN"),
        ("My pension has not arrived for five months.", "en-IN"),
    ],
)
def test_pan_india_language_inference(text: str, expected_lang: str) -> None:
    detected = _infer_text_language(text)
    assert detected == expected_lang
    assert get_language_label(detected)


@pytest.mark.parametrize("template_name", list(TEMPLATE_TITLES.keys()))
def test_generate_pdf_all_12_templates_and_indic_safety(
    client: Any,
    monkeypatch: pytest.MonkeyPatch,
    template_name: str,
) -> None:
    # Simulate container environment without host Indic fonts
    monkeypatch.setattr(pdf_gen, "_HAS_UNICODE_FONT", False)
    monkeypatch.setattr(pdf_gen, "_FONT_CHAR_WIDTHS", None)

    safe_quote = pdf_gen._safe("कमला देवी | ₹18,500 | తెలుగు & தமிழ் | <urgent>")
    assert "&amp;" in safe_quote
    assert "Rs." in safe_quote
    assert "kamalaa devee" in safe_quote
    assert "telugu" in safe_quote
    assert "■" not in safe_quote

    payload = {
        "pdf_template": template_name,
        "addressee": "The Grievance Officer & Head",
        "department_name": f"Department ({template_name})",
        "portal": "CPGRAMS / Official Portal",
        "complainant_name": "कमला देवी (Kamla Devi)",
        "location": "Ward 14, Patna & Secunderabad",
        "duration": "45 days",
        "amount": "₹18,500",
        "subject": f"Urgent Petition <{template_name}> & Relief",
        "narrative": "कमला देवी ने बताया: నాకు నీళ్ళు రాలేదు. ₹18,500 disputed & pending.",
        "escalation_authority": "District Magistrate / Appellate Authority",
        "statutes": [
            {
                "id": "st_1",
                "act": "Right to Information Act, 2005",
                "section": "Section 6(1) & 7(1)",
                "summary": "Time-bound record supply within 30 days.",
                "verified_source": "India Code",
            }
        ],
        "details": {
            "age": "54",
            "utr_number": "429817263544",
            "bank_name": "State Bank of India",
            "consumer_no": "CA-104928371",
            "hospital_name": "City Care Hospital",
            "pmjay_id": "PMJAY-JH-9928",
            "certificate_type": "Caste Certificate",
            "application_no": "BRCCO/2026/1928374",
            "ration_card_no": "102938475612",
            "dealer_name": "Ramesh FPS #42",
            "job_card_no": "JH-05-003-021",
            "days_worked": "22 days",
            "employer_name": "Gram Panchayat Raghopur",
            "police_station": "Kotwali Thana",
            "refusal_date": "20 Nov 2026",
            "pension_id": "NSAP-BR-1029",
        },
        "attachments": ["Aadhaar Card & Bank Passbook", "Earlier Complaint Copy"],
        "urgent_banner": {"level": "critical", "title": "IMMEDIATE ACTION", "message": "Call 1930."},
    }

    raw_pdf = build_petition_pdf(payload)
    assert raw_pdf.startswith(b"%PDF-")
    assert len(raw_pdf) > 1200

    api_res = client.post("/api/generate-pdf", json=payload)
    assert api_res.status_code == 200
    assert api_res.headers["content-type"] == "application/pdf"
    assert api_res.content.startswith(b"%PDF-")
