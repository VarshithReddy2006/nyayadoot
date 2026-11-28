"""Unstructured spoken narrative -> structured Indian grievance schema extractor."""

from __future__ import annotations

import re
from typing import Any

from .kb import get_verified_statutes, match_department

LANGUAGE_PROMPTS: dict[str, dict[str, str]] = {
    "hi-IN": {
        "label": "हिन्दी (Hindi)",
        "ask_location": "कृपया अपना जिला, ब्लॉक या वार्ड नंबर बताएं ताकि सही कार्यालय में शिकायत भेजी जा सके।",
        "ask_duration": "यह समस्या कितने दिनों या महीनों से चल रही है?",
        "ask_name": "कृपया शिकायतकर्ता का पूरा नाम बताएं।",
        "summary_prefix": "आपकी शिकायत का सारांश तैयार है:",
    },
    "bho-IN": {
        "label": "भोजपुरी (Bhojpuri)",
        "ask_location": "रउआ आपन जिला, ब्लॉक भा वार्ड नंबर बता दीं ताकि सही ऑफिस में अरजी भेजल जा सके।",
        "ask_duration": "ई दिक्कत केतना दिन भा महीना से बा?",
        "ask_name": "रउआ आपन पूरा नाम बता दीं।",
        "summary_prefix": "राउर शिकायत के सार तैयार बा:",
    },
    "te-IN": {
        "label": "తెలుగు (Telugu)",
        "ask_location": "దయచేసి మీ జిల్లా, మండలం లేదా వార్డు నంబర్ చెప్పండి.",
        "ask_duration": "ఈ సమస్య ఎన్ని రోజులు లేదా నెలలుగా ఉంది?",
        "ask_name": "దయచేసి ఫిర్యాదుదారుడి పూర్తి పేరు చెప్పండి.",
        "summary_prefix": "మీ ఫిర్యాదు సారాంశం సిద్ధంగా ఉంది:",
    },
    "bn-IN": {
        "label": "বাংলা (Bengali)",
        "ask_location": "অনুগ্রহ করে আপনার জেলা, ব্লক বা ওয়ার্ড নম্বর বলুন।",
        "ask_duration": "এই সমস্যাটি কত দিন বা মাস ধরে চলছে?",
        "ask_name": "অনুগ্রহ করে অভিযোগকারীর পুরো নাম বলুন।",
        "summary_prefix": "আপনার অভিযোগের সারসংক্ষেপ তৈরি হয়েছে:",
    },
    "mr-IN": {
        "label": "मराठी (Marathi)",
        "ask_location": "कृपया तुमचा जिल्हा, तालुका किंवा प्रभाग क्रमांक सांगा.",
        "ask_duration": "ही समस्या किती दिवस किंवा महिन्यांपासून आहे?",
        "ask_name": "कृपया तक्रारदाराचे पूर्ण नाव सांगा.",
        "summary_prefix": "तुमच्या तक्रारीचा सारांश तयार आहे:",
    },
    "en-IN": {
        "label": "English (India)",
        "ask_location": "Please share your district, block, or ward number so we can route this to the right office.",
        "ask_duration": "Since how many days or months has this issue been pending?",
        "ask_name": "Please share the complainant's full name for the petition.",
        "summary_prefix": "Here is your grievance summary for confirmation:",
    },
}


def _extract_amount(text: str) -> str | None:
    m = re.search(r"(?:₹|rs\.?|rupees?)\s*([\d,]+)", text, re.IGNORECASE)
    if m:
        return f"₹{m.group(1)}"
    m2 = re.search(r"([\d,]+)\s*(?:rupees|rs|रुपये)", text, re.IGNORECASE)
    return f"₹{m2.group(1)}" if m2 else None


def _extract_duration(text: str) -> str | None:
    m = re.search(
        r"(\d+\s*(?:days?|weeks?|months?|years?|दिन|हफ्ते|महीने|महीनों|साल|రోజులు|నెలలు|দিন|মাস|दिवस|महिन्यांपासून))",
        text,
        re.IGNORECASE,
    )
    return m.group(1).strip() if m else None


def _extract_location(text: str) -> str | None:
    m = re.search(
        r"(?:ward\s*\d+|sector\s*\d+|block\s*[a-zA-Z0-9]+|district\s*[a-zA-Z]+|[A-Z][a-z]+(?:\s+(?:nagar|pur|bad|garh|colony|ward))?)",
        text,
    )
    if m and len(m.group(0)) > 2:
        val = m.group(0).strip()
        if val.lower() not in {"india", "sir", "madam", "please", "pension", "water", "widow"}:
            return val
    return None


def _extract_name(text: str) -> str | None:
    m = re.search(r"(?:my name is|i am|naam|name[:\s]+)\s*([A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z]+)?)", text, re.IGNORECASE)
    return m.group(1).strip() if m else None


def analyze_grievance(
    text: str,
    language: str = "en-IN",
    complainant_name: str | None = None,
    location: str | None = None,
    duration: str | None = None,
) -> dict[str, Any]:
    """Convert raw spoken narrative into a verified structured grievance record."""
    cleaned = " ".join(text.strip().split())
    lang_cfg = LANGUAGE_PROMPTS.get(language, LANGUAGE_PROMPTS["en-IN"])

    if len(cleaned) < 12:
        return {
            "needs_retry": True,
            "retry_reason": "Audio/text was too short or unclear. Please speak your problem in 1–2 clear sentences.",
            "language": language,
        }

    dept, confidence = match_department(cleaned)
    category = dept.get("category", "rti_transparency")
    statutes = get_verified_statutes(category)

    detected_name = complainant_name or _extract_name(cleaned)
    detected_location = location or _extract_location(cleaned)
    detected_duration = duration or _extract_duration(cleaned)
    detected_amount = _extract_amount(cleaned)

    clarifying_questions: list[dict[str, str]] = []
    if not detected_name:
        clarifying_questions.append({"field": "complainant_name", "prompt": lang_cfg["ask_name"]})
    if not detected_location:
        clarifying_questions.append({"field": "location", "prompt": lang_cfg["ask_location"]})
    if not detected_duration:
        clarifying_questions.append({"field": "duration", "prompt": lang_cfg["ask_duration"]})

    formal_subject = f"Formal Grievance / Action Request — {dept.get('name', 'Public Authority')}"
    if category == "pension_welfare":
        formal_subject = "Urgent Request for Release of Pending Social Security / Widow Pension under RTPS & CPGRAMS"
    elif category == "civic_water_sanitation":
        formal_subject = "Urgent Civic Complaint Regarding Water Supply Disruption / Pipeline Leakage"
    elif category == "civic_electricity":
        formal_subject = "Complaint Regarding Electricity Supply / Transformer Fault under Electricity Act, 2003"
    elif category == "consumer_dispute":
        formal_subject = "Consumer Grievance for Deficiency of Service / Refund under Consumer Protection Act, 2019"

    spoken_summary = (
        f"{lang_cfg['summary_prefix']} "
        f"Department: {dept.get('name')}. "
        f"Portal: {dept.get('portal')}. "
        f"Location: {detected_location or 'Not yet specified'}. "
        f"Pending since: {detected_duration or 'Not yet specified'}. "
        f"Verified legal basis: {', '.join(s['act'] for s in statutes[:2]) or 'Standard Citizen Grievance Charter'}."
    )

    portal_autofill = {
        "target_portal": dept.get("portal"),
        "portal_url": dept.get("portal_url"),
        "grievance_category": category,
        "ministry_or_department": dept.get("name"),
        "complainant_name": detected_name or "Citizen Applicant",
        "location_ward_district": detected_location or "To be confirmed",
        "pending_duration": detected_duration or "To be confirmed",
        "amount_involved": detected_amount or "N/A",
        "subject": formal_subject,
        "escalation_authority": dept.get("escalation_authority"),
        "expected_sla_days": dept.get("sla_days", 30),
    }

    return {
        "needs_retry": False,
        "language": language,
        "confidence": confidence,
        "low_confidence_warning": confidence < 0.55,
        "department": dept,
        "verified_statutes": statutes,
        "extracted_facts": {
            "complainant_name": detected_name,
            "location": detected_location,
            "duration": detected_duration,
            "amount": detected_amount,
            "raw_narrative": cleaned,
        },
        "clarifying_questions": clarifying_questions,
        "spoken_summary": spoken_summary,
        "portal_autofill": portal_autofill,
    }
