"""Unstructured spoken narrative -> structured Indian grievance schema extractor."""

from __future__ import annotations

import base64
import json
import os
import re
import urllib.error
import urllib.request
import uuid
from typing import Any

from .kb import (
    DEPARTMENTS,
    get_department_by_id,
    get_verified_statutes,
    rank_departments,
)

LANGUAGE_PROMPTS: dict[str, dict[str, str]] = {
    "hi-IN": {
        "label": "हिन्दी (Hindi)",
        "welcome_voice": "नमस्ते! मैं न्यायदूत हूँ। बिना किसी डर के अपनी समस्या अपनी भाषा में बताइए। मैं आपकी शिकायत लिखने में मदद करूँगा।",
        "disambiguate_voice": "आपकी समस्या इनमें से किस विभाग से जुड़ी है? कृपया सही विकल्प चुनें।",
        "summary_prefix": "आपकी शिकायत का सारांश तैयार है:",
        "ask_default": "कृपया यह आवश्यक जानकारी बताएं:",
    },
    "bho-IN": {
        "label": "भोजपुरी (Bhojpuri)",
        "welcome_voice": "परनाम! हम न्यायदूत बानी। रउआ बिना कवनो डर के आपन समस्या आपन भाषा में बताईं। हम राउर अरजी तैयार कर देब।",
        "disambiguate_voice": "राउर दिक्कत इनमें से कवन विभाग से जुड़ल बा? कृपया सही विकल्प पर टैप करीं।",
        "summary_prefix": "राउर शिकायत के सार तैयार बा:",
        "ask_default": "कृपया ई जरूरी जानकारी बता दीं:",
    },
    "te-IN": {
        "label": "తెలుగు (Telugu)",
        "welcome_voice": "నమస్కారం! నేను న్యాయదూత్. దయచేసి మీ సమస్యను మీ భాషలో నిర్భయంగా చెప్పండి.",
        "disambiguate_voice": "మీ ఫిర్యాదు వీటిలో ఏ విభాగానికి సంబంధించినదో ఎంచుకోండి.",
        "summary_prefix": "మీ ఫిర్యాదు సారాంశం సిద్ధంగా ఉంది:",
        "ask_default": "దయచేసి ఈ ముఖ్యమైన వివరాన్ని చెప్పండి:",
    },
    "bn-IN": {
        "label": "বাংলা (Bengali)",
        "welcome_voice": "নমস্কার! আমি ন্যায়দূত। অনুগ্রহ করে আপনার সমস্যা আপনার নিজের ভাষায় বলুন।",
        "disambiguate_voice": "আপনার অভিযোগ নিচের কোন বিভাগের সাথে সম্পর্কিত? অনুগ্রহ করে সঠিক বিকল্পটি বেছে নিন।",
        "summary_prefix": "আপনার অভিযোগের সারসংক্ষেপ তৈরি হয়েছে:",
        "ask_default": "অনুগ্রহ করে এই প্রয়োজনীয় তথ্যটি দিন:",
    },
    "mr-IN": {
        "label": "मराठी (Marathi)",
        "welcome_voice": "नमस्कार! मी न्यायदूत आहे. कृपया तुमची तक्रार तुमच्या भाषेत निःसंकोच सांगा.",
        "disambiguate_voice": "तुमची तक्रार खालीलपैकी कोणत्या विभागाशी संबंधित आहे? कृपया योग्य पर्याय निवडा.",
        "summary_prefix": "तुमच्या तक्रारीचा सारांश तयार आहे:",
        "ask_default": "कृपया ही आवश्यक माहिती सांगा:",
    },
    "en-IN": {
        "label": "English (India)",
        "welcome_voice": "Namaste! I am NyayaDoot. Please speak your problem naturally in your own words, and I will prepare your formal complaint.",
        "disambiguate_voice": "Your issue could match more than one department. Please tap the correct option below.",
        "summary_prefix": "Here is your grievance summary for confirmation:",
        "ask_default": "Please share this required detail:",
    },
}

FIELD_VOICE_PROMPTS: dict[str, dict[str, str]] = {
    "complainant_name": {
        "hi-IN": "कृपया शिकायतकर्ता का पूरा नाम बताएं।",
        "bho-IN": "रउआ आपन पूरा नाम बता दीं।",
        "te-IN": "దయచేసి ఫిర్యాదుదారుడి పూర్తి పేరు చెప్పండి.",
        "bn-IN": "অনুগ্রহ করে অভিযোগকারীর পুরো নাম বলুন।",
        "mr-IN": "कृपया तक्रारदाराचे पूर्ण नाव सांगा.",
        "en-IN": "Please share the complainant's full name for the formal complaint.",
    },
    "location": {
        "hi-IN": "कृपया अपना जिला, ब्लॉक, वार्ड या पता बताएं।",
        "bho-IN": "रउआ आपन जिला, ब्लॉक भा वार्ड नंबर बता दीं।",
        "te-IN": "దయచేసి మీ జిల్లా, మండలం లేదా వార్డు నంబర్ చెప్పండి.",
        "bn-IN": "অনুগ্রহ করে আপনার জেলা, ব্লক বা ওয়ার্ড নম্বর বলুন।",
        "mr-IN": "कृपया तुमचा जिल्हा, तालुका किंवा प्रभाग क्रमांक सांगा.",
        "en-IN": "Please share your district, block, ward, or full address.",
    },
    "duration": {
        "hi-IN": "यह समस्या कितने दिनों या महीनों से लंबित है?",
        "bho-IN": "ई दिक्कत केतना दिन भा महीना से चल रहल बा?",
        "te-IN": "ఈ సమస్య ఎన్ని రోజులు లేదా నెలలుగా పెండింగ్‌లో ఉంది?",
        "bn-IN": "এই সমস্যাটি কত দিন বা মাস ধরে চলছে?",
        "mr-IN": "ही समस्या किती दिवस किंवा महिन्यांपासून प्रलंबित आहे?",
        "en-IN": "Since how many days or months has this issue been pending?",
    },
    "bank_name": {
        "hi-IN": "कृपया बैंक, NBFC या पेमेंट ऐप का नाम बताएं।",
        "en-IN": "Which Bank, NBFC, or UPI app is involved in this dispute?",
    },
    "utr_number": {
        "hi-IN": "कृपया लेनदेन की UTR या रेफरेंस संख्या बताएं (यदि उपलब्ध हो)।",
        "en-IN": "Please share the UTR or Transaction Reference Number.",
    },
    "incident_date": {
        "hi-IN": "यह घटना या लेनदेन किस तारीख को हुआ था?",
        "en-IN": "On what date did the incident or transaction happen?",
    },
    "first_complaint_date": {
        "hi-IN": "आपने बैंक में पहली शिकायत किस तारीख को की थी (30 दिन के नियम के लिए)?",
        "en-IN": "When did you first complain to the bank in writing (required for RBI's 30-day rule)?",
    },
    "fraud_type": {
        "hi-IN": "यह धोखाधड़ी किस तरह से हुई (जैसे नकली OTP, फर्जी लिंक या UPI स्कैम)?",
        "en-IN": "How did the cyber scam happen (e.g., OTP call, phishing link, QR scam)?",
    },
    "incident_datetime": {
        "hi-IN": "ठगी की तारीख और सही समय क्या था?",
        "en-IN": "What was the exact date and time of the scam transaction?",
    },
    "suspect_details": {
        "hi-IN": "धोखेबाज का फोन नंबर, UPI ID या खाता संख्या बताएं।",
        "en-IN": "Please share the fraudster's phone number, UPI ID, or bank account if known.",
    },
    "ration_card_no": {
        "hi-IN": "कृपया अपना राशन कार्ड नंबर और प्रकार (AAY या PHH) बताएं।",
        "en-IN": "Please share your Ration Card Number and card type (AAY / PHH).",
    },
    "dealer_name": {
        "hi-IN": "राशन डीलर (कोटेदार) का नाम या दुकान संख्या बताएं।",
        "en-IN": "Please share the Fair Price Shop (FPS) dealer's name or shop/ward number.",
    },
    "job_card_no": {
        "hi-IN": "कृपया अपना मनरेगा जॉब कार्ड नंबर या कार्यस्थल का नाम बताएं।",
        "en-IN": "Please share your MGNREGA Job Card Number or worksite name.",
    },
    "days_worked": {
        "hi-IN": "आपने कुल कितने दिन काम किया और किस अवधि में किया?",
        "en-IN": "How many days did you work, and during which dates?",
    },
    "employer_name": {
        "hi-IN": "ग्राम पंचायत, ठेकेदार या नियोक्ता का नाम बताएं।",
        "en-IN": "Please share the Gram Panchayat, employer, or contractor name.",
    },
    "police_station": {
        "hi-IN": "किस पुलिस थाने ने आपकी FIR लिखने से मना किया?",
        "en-IN": "Which Police Station (Thana) refused to register your FIR?",
    },
    "refusal_date": {
        "hi-IN": "थाने ने FIR लिखने से किस तारीख को मना किया?",
        "en-IN": "On what date did the police station refuse to register the FIR?",
    },
    "accused_details": {
        "hi-IN": "यदि आरोपी का नाम या विवरण पता हो तो बताएं।",
        "en-IN": "Please share the accused person's name or details, if known.",
    },
    "hospital_name": {
        "hi-IN": "अस्पताल का नाम और शहर बताएं जहाँ अधिक पैसे लिए गए या इलाज से मना किया गया।",
        "en-IN": "What is the name and city of the hospital?",
    },
    "pmjay_id": {
        "hi-IN": "कृपया अपना आयुष्मान भारत (PM-JAY) कार्ड नंबर बताएं।",
        "en-IN": "Please share your Ayushman Bharat / PM-JAY ID number.",
    },
    "certificate_type": {
        "hi-IN": "आप किस प्रमाण पत्र या सेवा (जाति, आय, निवास, दाखिल-खारिज) के लिए आवेदन कर चुके हैं?",
        "en-IN": "Which certificate or service is delayed (Caste, Income, Domicile, or Land Mutation)?",
    },
    "application_no": {
        "hi-IN": "कृपया आवेदन या पावती (Acknowledgement) संख्या बताएं।",
        "en-IN": "Please share your Application or Acknowledgement Number.",
    },
    "consumer_no": {
        "hi-IN": "कृपया बिजली बिल पर लिखा Consumer / CA नंबर बताएं।",
        "en-IN": "Please share your Electricity Consumer / CA Number.",
    },
    "company_name": {
        "hi-IN": "कृपया कंपनी, दुकान या वेबसाइट का नाम बताएं।",
        "en-IN": "Please share the seller, brand, or company name.",
    },
    "target_authority": {
        "hi-IN": "आप किस सरकारी कार्यालय या विभाग (PIO) से जानकारी चाहते हैं?",
        "en-IN": "Which public authority or office do you want to file the RTI with?",
    },
    "pension_id": {
        "hi-IN": "यदि पेंशन आईडी (Beneficiary ID) पता हो तो बताएं।",
        "en-IN": "Please share your Pension / Beneficiary ID if available.",
    },
}


def _get_field_prompt(field_key: str, language: str, fallback_label: str) -> str:
    prompts = FIELD_VOICE_PROMPTS.get(field_key, {})
    if language in prompts:
        return prompts[language]
    if "hi-IN" in prompts and language == "bho-IN":
        return prompts["hi-IN"]
    if "en-IN" in prompts:
        return prompts["en-IN"]
    lang_cfg = LANGUAGE_PROMPTS.get(language, LANGUAGE_PROMPTS["en-IN"])
    return f"{lang_cfg['ask_default']} {fallback_label}"


def _extract_amount(text: str) -> str | None:
    m = re.search(r"(?:₹|rs\.?|inr|rupees?)\s*([\d,]+)", text, re.IGNORECASE)
    if m:
        return f"₹{m.group(1)}"
    m2 = re.search(r"([\d,]+)\s*(?:rupees|rs|रुपये|रुपए|रुपया)", text, re.IGNORECASE)
    return f"₹{m2.group(1)}" if m2 else None


def _extract_duration(text: str) -> str | None:
    m = re.search(
        r"(\d+\s*(?:days?|weeks?|months?|years?|दिन|दिनों|हफ्ते|महीने|महीनों|साल|రోజులు|నెలలు|দিন|মাস|दिवस|महिन्यांपासून))",
        text,
        re.IGNORECASE,
    )
    return m.group(1).strip() if m else None


def _extract_location(text: str) -> str | None:
    m = re.search(
        r"(?:ward\s*\d+(?:\s*,\s*[A-Za-z]+)?|sector\s*\d+(?:\s*,\s*[A-Za-z]+)?|block\s*[A-Za-z0-9]+|district\s*[A-Za-z]+)",
        text,
        re.IGNORECASE,
    )
    if m:
        return m.group(0).strip()
    m2 = re.search(
        r"\b(?:from|in|at|se)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\b",
        text,
    )
    if m2:
        val = m2.group(1).strip()
        if val.lower() not in {
            "india",
            "sir",
            "madam",
            "please",
            "bank",
            "police",
            "upi",
            "monday",
            "tuesday",
            "wednesday",
            "thursday",
            "friday",
            "saturday",
            "sunday",
        }:
            return val
    return None


def _extract_name(text: str) -> str | None:
    patterns = [
        r"(?:my name is|i am|this is)\s+([A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z]+)?)",
        r"(?:mera naam|naam)\s+([A-Za-z]+(?:\s+[A-Za-z]+)?)\s+(?:hai|h\b)",
    ]
    for pat in patterns:
        m = re.search(pat, text, re.IGNORECASE)
        if m:
            candidate = m.group(1).strip()
            if candidate.lower() not in {"hai", "hoon", "hu", "from", "speaking"}:
                return candidate
    return None


def _extract_utr(text: str) -> str | None:
    m = re.search(
        r"(?:utr|ref(?:erence)?(?:\s*no\.?)?|txn(?:\s*id)?|transaction\s*id)[:\s#-]*([A-Za-z0-9]{8,24})",
        text,
        re.IGNORECASE,
    )
    if m:
        return m.group(1).strip()
    m2 = re.search(r"\b(\d{12,22})\b", text)
    return m2.group(1) if m2 else None


def _extract_date(text: str) -> str | None:
    m = re.search(
        r"\b(\d{1,2}[-/]\d{1,2}[-/]\d{2,4}|\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*(?:\s+\d{4})?)\b",
        text,
        re.IGNORECASE,
    )
    return m.group(1).strip() if m else None


def _extract_bank_name(text: str) -> str | None:
    banks = [
        "State Bank of India",
        "SBI",
        "HDFC",
        "ICICI",
        "PNB",
        "Punjab National Bank",
        "Axis Bank",
        "Bank of Baroda",
        "BOB",
        "Canara Bank",
        "Union Bank",
        "Kotak",
        "Paytm",
        "PhonePe",
        "Google Pay",
        "GPay",
        "Bajaj Finserv",
    ]
    lowered = text.lower()
    for b in banks:
        if b.lower() in lowered:
            return b
    return None


def _extract_police_station(text: str) -> str | None:
    m = re.search(
        r"([A-Za-z\s]{3,28}\s+(?:police station|thana|ps))\b",
        text,
        re.IGNORECASE,
    )
    return m.group(1).strip() if m else None


def _extract_hospital(text: str) -> str | None:
    m = re.search(r"([A-Za-z\s]{3,35}\s+hospital)\b", text, re.IGNORECASE)
    return m.group(1).strip() if m else None


def _extract_application_no(text: str) -> str | None:
    m = re.search(
        r"(?:application|ack(?:nowledgement)?|app|job card|ration card|consumer|ca|pmjay)\s*(?:no\.?|number|id)?[:\s#-]*([A-Z0-9/-]{6,25})",
        text,
        re.IGNORECASE,
    )
    return m.group(1).strip() if m else None


def _extract_certificate_type(text: str) -> str | None:
    certs = [
        ("Caste Certificate", ("caste", "jati", "जाति")),
        ("Income Certificate", ("income", "aay", "आय")),
        ("Domicile / Residence Certificate", ("domicile", "residence", "niwas", "निवास")),
        ("Land Mutation (Dakhil-Kharij)", ("mutation", "dakhil", "दाखिल")),
    ]
    lowered = text.lower()
    for label, terms in certs:
        if any(t in lowered for t in terms):
            return label
    return None


def _extract_local_fields(text: str) -> dict[str, str]:
    extracted: dict[str, str] = {}
    extractors = {
        "complainant_name": _extract_name,
        "location": _extract_location,
        "duration": _extract_duration,
        "amount": _extract_amount,
        "utr_number": _extract_utr,
        "incident_date": _extract_date,
        "bank_name": _extract_bank_name,
        "police_station": _extract_police_station,
        "hospital_name": _extract_hospital,
        "certificate_type": _extract_certificate_type,
    }
    for key, fn in extractors.items():
        val = fn(text)
        if val:
            extracted[key] = val

    app_id = _extract_application_no(text)
    if app_id:
        lowered = text.lower()
        if "ration" in lowered:
            extracted["ration_card_no"] = app_id
        elif "job card" in lowered or "mgnrega" in lowered or "nrega" in lowered:
            extracted["job_card_no"] = app_id
        elif "pmjay" in lowered or "ayushman" in lowered:
            extracted["pmjay_id"] = app_id
        elif "consumer" in lowered or "meter" in lowered or "bijli" in lowered:
            extracted["consumer_no"] = app_id
        else:
            extracted["application_no"] = app_id

    return extracted


def _try_llm_extract(
    text: str,
    language: str,
    selected_department_id: str | None = None,
) -> dict[str, Any] | None:
    """Optionally call Gemini or OpenAI REST API if keys exist; return None on any failure."""
    gemini_key = os.getenv("GEMINI_API_KEY", "").strip()
    openai_key = os.getenv("OPENAI_API_KEY", "").strip()

    if not gemini_key and not openai_key:
        return None

    dept_catalog = [
        {"id": d["id"], "name": d["name"], "category": d["category"]}
        for d in DEPARTMENTS
    ]
    prompt = (
        "You are NyayaDoot, an Indian civic & legal grievance classifier and structured extractor.\n"
        "Strictly classify the user's spoken grievance into ONE department_id from this verified list ONLY:\n"
        f"{json.dumps(dept_catalog, ensure_ascii=False)}\n"
        f"Language code: {language}\n"
        f"Forced department_id (if user already tapped): {selected_department_id or 'None'}\n"
        f"User narrative: {text}\n\n"
        "Return ONLY valid JSON with keys:\n"
        "- department_id (string from list)\n"
        "- confidence (float 0.0-1.0)\n"
        "- alternate_department_ids (array of up to 2 plausible IDs if ambiguous)\n"
        "- extracted_fields (object of string key-value facts found ONLY in user text; never invent values)\n"
        "- plain_summary (2 concise sentences in user's language summarizing what they reported)\n"
        "- formal_subject (concise formal subject line in English)\n"
        "- formal_narrative (clear, formal English statement of facts based strictly on user text)\n"
    )

    try:
        if gemini_key:
            url = (
                "https://generativelanguage.googleapis.com/v1beta/models/"
                f"gemini-2.5-flash:generateContent?key={gemini_key}"
            )
            body = json.dumps(
                {
                    "contents": [{"parts": [{"text": prompt}]}],
                    "generationConfig": {"responseMimeType": "application/json", "temperature": 0.1},
                }
            ).encode("utf-8")
            req = urllib.request.Request(url, data=body, headers={"Content-Type": "application/json"})
            with urllib.request.urlopen(req, timeout=8) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                raw = data["candidates"][0]["content"]["parts"][0]["text"]
                parsed = json.loads(raw)
                parsed["_engine"] = "gemini"
                return parsed

        if openai_key:
            url = "https://api.openai.com/v1/chat/completions"
            body = json.dumps(
                {
                    "model": "gpt-4o-mini",
                    "temperature": 0.1,
                    "response_format": {"type": "json_object"},
                    "messages": [{"role": "user", "content": prompt}],
                }
            ).encode("utf-8")
            req = urllib.request.Request(
                url,
                data=body,
                headers={
                    "Content-Type": "application/json",
                    "Authorization": f"Bearer {openai_key}",
                },
            )
            with urllib.request.urlopen(req, timeout=8) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                raw = data["choices"][0]["message"]["content"]
                parsed = json.loads(raw)
                parsed["_engine"] = "openai"
                return parsed
    except (urllib.error.URLError, TimeoutError, KeyError, IndexError, ValueError, json.JSONDecodeError):
        return None

    return None


def _build_department_subject(dept: dict[str, Any], facts: dict[str, str]) -> str:
    category = dept.get("category", "rti_transparency")
    amount = facts.get("amount")
    amt_suffix = f" involving {amount}" if amount else ""

    subjects = {
        "pension_welfare": f"Urgent Request for Release of Pending Social Security / Welfare Pension{amt_suffix} under RTPS & CPGRAMS",
        "civic_water_sanitation": "Urgent Civic Complaint Regarding Water Supply Disruption / Pipeline Leakage & Sanitation",
        "civic_electricity": "Complaint Regarding Electricity Supply / Transformer / Billing Fault under Electricity Act, 2003",
        "consumer_dispute": f"Consumer Complaint for Deficiency of Service / Refund{amt_suffix} under Consumer Protection Act, 2019",
        "rti_transparency": "Application for Information under Section 6(1) of the Right to Information Act, 2005 (Form-A)",
        "banking_upi_rbi": f"Complaint under RBI Integrated Ombudsman Scheme, 2021 Regarding Banking / UPI / Loan Dispute{amt_suffix}",
        "cyber_scam_1930": f"Urgent Cyber Crime Incident Report & Freeze Request (Helpline 1930){amt_suffix} u/s 66C/66D IT Act, 2000",
        "pds_ration_nfsa": "Complaint Regarding Ration Denial / PDS Fair Price Shop Irregularity under NFSA, 2013 (Sec 14–16)",
        "mgnrega_labour_wages": f"Claim for Unpaid MGNREGA / Labour Wages & Delay Compensation{amt_suffix} under MGNREGA Act, 2005",
        "police_fir_refusal": "Application u/s 173(4) BNSS, 2023 Regarding Refusal by Police Station to Register FIR",
        "health_pmjay_hospital": f"Grievance Regarding Hospital Overcharging / PM-JAY Cashless Denial{amt_suffix} (CGRMS & CPA 2019)",
        "edistrict_rtps_delay": f"First Appeal / Grievance for Time-Bound Issuance of {facts.get('certificate_type', 'e-District Certificate')} under State RTPS Act",
    }
    return subjects.get(category, f"Formal Grievance / Action Request — {dept.get('name', 'Public Authority')}")


def _build_relief_prayer(dept: dict[str, Any], facts: dict[str, str]) -> str:
    category = dept.get("category", "")
    sla = dept.get("sla_days", 30)
    prayers = {
        "banking_upi_rbi": (
            f"It is respectfully prayed that the Hon'ble RBI Ombudsman direct {facts.get('bank_name', 'the concerned Bank/NBFC')} "
            f"to immediately reverse/refund the disputed amount ({facts.get('amount', 'as per records')}) along with applicable compensation "
            "for delay under the RBI Integrated Ombudsman Scheme, 2021."
        ),
        "cyber_scam_1930": (
            "It is urgently requested that an immediate cyber complaint / FIR be registered u/s 66C & 66D of the IT Act, 2000, "
            "lien/debit-freeze be placed on the recipient bank/UPI account(s) via the 1930 NCRP system, and recovery proceedings be initiated."
        ),
        "police_fir_refusal": (
            f"In view of the refusal by {facts.get('police_station', 'the concerned Police Station')} to register an FIR u/s 173(1) BNSS, "
            "it is respectfully prayed u/s 173(4) BNSS, 2023 that the Hon'ble Superintendent of Police direct immediate registration of the FIR "
            "and lawful investigation into the cognizable offence."
        ),
        "pds_ration_nfsa": (
            "It is requested that the District Grievance Redressal Officer (DGRO) enquire into the ration denial/overcharging under "
            "Sections 14–16 of NFSA, 2013, ensure immediate release of my entitled foodgrain quota, and take disciplinary action against the FPS dealer."
        ),
        "mgnrega_labour_wages": (
            "It is prayed that unpaid wages be disbursed immediately via DBT along with statutory delay compensation / unemployment allowance "
            "mandated under the 15-day wage rule of MGNREGA Act, 2005."
        ),
        "health_pmjay_hospital": (
            f"It is prayed that {facts.get('hospital_name', 'the empanelled hospital')} be directed to immediately provide cashless treatment / "
            f"refund the unauthorized amount ({facts.get('amount', 'charged illegally')}) under PM-JAY Guidelines & CPA 2019."
        ),
        "edistrict_rtps_delay": (
            f"It is prayed that the pending {facts.get('certificate_type', 'certificate/service')} application "
            f"({facts.get('application_no', 'acknowledgement attached')}) be processed and issued immediately under the notified State RTPS SLA timelines."
        ),
        "rti_transparency": (
            "I request that the certified point-wise information / records sought above be supplied within the statutory 30-day period "
            "under Section 7(1) of the RTI Act, 2005."
        ),
    }
    return prayers.get(
        category,
        f"I respectfully request that this grievance be registered with an official docket number and resolved within the mandated {sla}-day SLA with written/SMS confirmation.",
    )


def _build_portal_copy_fields(
    dept: dict[str, Any],
    facts: dict[str, str],
    subject: str,
    safe_narrative: str,
) -> list[dict[str, str]]:
    """Build exact portal form copy-paste fields tailored to each department."""
    fields: list[dict[str, str]] = [
        {"label": "Target Portal", "value": dept.get("portal", "")},
        {"label": "Complainant Name", "value": facts.get("complainant_name") or "Citizen Applicant"},
    ]
    for req_field in dept.get("required_fields", []):
        k = req_field["key"]
        if k == "complainant_name":
            continue
        val = facts.get(k)
        if val:
            fields.append({"label": req_field["label"], "value": val})
    if facts.get("amount"):
        fields.append({"label": "Disputed / Claim Amount", "value": facts["amount"]})
    fields.append({"label": "Subject / Title", "value": subject})
    fields.append({"label": "Portal Description (Copy-Ready)", "value": safe_narrative})
    return fields


def _normalize_lang(raw: str | None) -> str | None:
    if not raw:
        return None
    val = raw.strip().lower()
    mapping = {
        "hi": "hi-IN",
        "hi-in": "hi-IN",
        "hindi": "hi-IN",
        "bho": "bho-IN",
        "bho-in": "bho-IN",
        "bhojpuri": "bho-IN",
        "te": "te-IN",
        "te-in": "te-IN",
        "telugu": "te-IN",
        "bn": "bn-IN",
        "bn-in": "bn-IN",
        "bengali": "bn-IN",
        "mr": "mr-IN",
        "mr-in": "mr-IN",
        "marathi": "mr-IN",
        "en": "en-IN",
        "en-in": "en-IN",
        "english": "en-IN",
    }
    return mapping.get(val)


def _infer_text_language(text: str) -> str:
    if re.search(r"[\u0C00-\u0C7F]", text):
        return "te-IN"
    if re.search(r"[\u0980-\u09FF]", text):
        return "bn-IN"
    if re.search(r"[\u0900-\u097F]", text):
        return "hi-IN"
    lowered = text.lower()
    if any(w in lowered for w in ("mera ", "meri ", "humara ", "hamara ", "nahi ", "paisa", "thana", "kotedar", "raua")):
        return "hi-IN"
    return "en-IN"


def _build_localized_summary(
    language: str,
    dept: dict[str, Any],
    facts: dict[str, str],
    statutes: list[dict[str, Any]],
) -> str:
    lang_cfg = LANGUAGE_PROMPTS.get(language, LANGUAGE_PROMPTS["en-IN"])
    dept_name = dept.get("short_title") or dept.get("name") or "Public Authority"
    portal = dept.get("portal") or "Official Portal"
    name = facts.get("complainant_name") or ("आवेदक" if language in ("hi-IN", "bho-IN", "mr-IN") else "Citizen")
    loc = facts.get("location") or ("अनिर्दिष्ट" if language in ("hi-IN", "bho-IN", "mr-IN") else "Not specified")
    law = ", ".join(s["act"] for s in statutes[:2]) or "Citizen Grievance Charter"

    if language == "hi-IN":
        return (
            f"{lang_cfg['summary_prefix']} आपकी शिकायत '{dept_name}' ({portal}) के लिए तैयार की गई है। "
            f"शिकायतकर्ता: {name}, स्थान: {loc}। लागू कानून: {law}।"
        )
    if language == "bho-IN":
        return (
            f"{lang_cfg['summary_prefix']} राउर अरजी '{dept_name}' ({portal}) खातिर तैयार बा। "
            f"नाम: {name}, जगह: {loc}। लागू नियम: {law}।"
        )
    if language == "te-IN":
        return (
            f"{lang_cfg['summary_prefix']} మీ ఫిర్యాదు '{dept_name}' ({portal}) కోసం సిద్ధమైంది. "
            f"పేరు: {name}, ప్రాంతం: {loc}. వర్తించే చట్టం: {law}."
        )
    if language == "bn-IN":
        return (
            f"{lang_cfg['summary_prefix']} আপনার অভিযোগ '{dept_name}' ({portal})-এর জন্য তৈরি হয়েছে। "
            f"নাম: {name}, স্থান: {loc}। প্রযোজ্য আইন: {law}।"
        )
    if language == "mr-IN":
        return (
            f"{lang_cfg['summary_prefix']} तुमची तक्रार '{dept_name}' ({portal}) साठी तयार आहे। "
            f"नाव: {name}, ठिकाण: {loc}। लागू कायदा: {law}।"
        )
    return (
        f"{lang_cfg['summary_prefix']} Your complaint is routed to {dept_name} ({portal}). "
        f"Complainant: {name}. Location: {loc}. Verified legal basis: {law}."
    )


def analyze_grievance(
    text: str,
    language: str = "en-IN",
    complainant_name: str | None = None,
    location: str | None = None,
    duration: str | None = None,
    selected_department_id: str | None = None,
    field_values: dict[str, str] | None = None,
) -> dict[str, Any]:
    """Convert raw spoken narrative into a verified, department-specific structured grievance."""
    cleaned = " ".join(text.strip().split())
    resolved_lang = _infer_text_language(cleaned) if language == "auto" else (_normalize_lang(language) or "en-IN")
    lang_cfg = LANGUAGE_PROMPTS.get(resolved_lang, LANGUAGE_PROMPTS["en-IN"])

    if len(cleaned) < 10:
        return {
            "needs_retry": True,
            "retry_reason": "Audio/text was too short or unclear. Please speak your problem in 1–2 clear sentences.",
            "language": resolved_lang,
        }

    # 1. Local weighted KB ranking (always computed for ground-truth candidates)
    ranked = rank_departments(cleaned, top_k=3)
    llm_result = _try_llm_extract(cleaned, resolved_lang, selected_department_id)
    analysis_engine = llm_result.get("_engine", "local-verified-kb") if llm_result else "local-verified-kb"

    # 2. Resolve department selection (user tap override > LLM valid ID > local top-1)
    forced_dept = get_department_by_id(selected_department_id)
    if forced_dept:
        dept = forced_dept
        confidence = 0.98
        needs_disambiguation = False
    elif llm_result and get_department_by_id(llm_result.get("department_id")):
        dept = get_department_by_id(llm_result["department_id"]) or ranked[0]["department"]
        confidence = float(llm_result.get("confidence", 0.8))
        needs_disambiguation = confidence < 0.62
    else:
        dept = ranked[0]["department"] if ranked else DEPARTMENTS[0]
        confidence = ranked[0]["confidence"] if ranked else 0.35
        top_score = ranked[0]["score"] if ranked else 0
        second_score = ranked[1]["score"] if len(ranked) > 1 else 0
        needs_disambiguation = (
            confidence < 0.62
            or top_score == 0
            or (second_score > 0 and (top_score - second_score) <= 2)
        )

    # Candidate tap cards for disambiguation
    candidate_departments: list[dict[str, Any]] = []
    seen_ids: set[str] = set()
    if llm_result and isinstance(llm_result.get("alternate_department_ids"), list):
        for cid in [dept.get("id"), *llm_result["alternate_department_ids"]]:
            cdept = get_department_by_id(cid)
            if cdept and cdept["id"] not in seen_ids:
                seen_ids.add(cdept["id"])
                candidate_departments.append(
                    {
                        "id": cdept["id"],
                        "short_title": cdept.get("short_title", cdept["name"]),
                        "name": cdept["name"],
                        "description": cdept.get("description", ""),
                        "portal": cdept["portal"],
                        "confidence": confidence if cdept["id"] == dept["id"] else round(max(0.35, confidence - 0.15), 2),
                    }
                )
    for item in ranked:
        cdept = item["department"]
        if cdept["id"] not in seen_ids:
            seen_ids.add(cdept["id"])
            candidate_departments.append(
                {
                    "id": cdept["id"],
                    "short_title": cdept.get("short_title", cdept["name"]),
                    "name": cdept["name"],
                    "description": cdept.get("description", ""),
                    "portal": cdept["portal"],
                    "confidence": item["confidence"],
                }
            )
    candidate_departments = candidate_departments[:3]

    category = dept.get("category", "rti_transparency")
    statutes = get_verified_statutes(category)

    # 3. Extract & merge department-specific facts (explicit overrides win)
    merged_facts = _extract_local_fields(cleaned)
    if llm_result and isinstance(llm_result.get("extracted_fields"), dict):
        for k, v in llm_result["extracted_fields"].items():
            if v and str(v).strip() and str(v).strip().lower() not in {"null", "none", "n/a", "unknown"}:
                merged_facts.setdefault(k, str(v).strip())

    if complainant_name:
        merged_facts["complainant_name"] = complainant_name.strip()
    if location:
        merged_facts["location"] = location.strip()
    if duration:
        merged_facts["duration"] = duration.strip()
    if field_values:
        for k, v in field_values.items():
            if v and v.strip():
                merged_facts[k] = v.strip()

    # 4. Identify ONLY missing mandatory fields for this specific department (max 3 short voice questions)
    clarifying_questions: list[dict[str, Any]] = []
    for req_field in sorted(dept.get("required_fields", []), key=lambda x: x.get("priority", 99)):
        key = req_field["key"]
        if not merged_facts.get(key) and not req_field.get("optional_for_prompt"):
            clarifying_questions.append(
                {
                    "field": key,
                    "label": req_field["label"],
                    "placeholder": req_field.get("placeholder", ""),
                    "prompt": _get_field_prompt(key, resolved_lang, req_field["label"]),
                }
            )
    clarifying_questions = clarifying_questions[:3]

    # 5. Formal Subject, Narrative & Dual Output (Summary + Department-Specific Formal Complaint)
    formal_subject = (
        (llm_result or {}).get("formal_subject")
        or _build_department_subject(dept, merged_facts)
    )
    formal_narrative = (llm_result or {}).get("formal_narrative") or cleaned
    relief_prayer = _build_relief_prayer(dept, merged_facts)

    limit = int(dept.get("portal_description_limit", 2000))
    safe_desc = formal_narrative[:limit]

    spoken_summary = (llm_result or {}).get("plain_summary") or _build_localized_summary(
        resolved_lang, dept, merged_facts, statutes
    )

    portal_kit = {
        "target_portal": dept.get("portal"),
        "portal_url": dept.get("portal_url"),
        "sla_days": dept.get("sla_days", 30),
        "escalation_authority": dept.get("escalation_authority"),
        "urgent_banner": dept.get("urgent_banner"),
        "character_limit": limit,
        "character_count": len(safe_desc),
        "character_safe_description": safe_desc,
        "copy_fields": _build_portal_copy_fields(dept, merged_facts, formal_subject, safe_desc),
        "attachments": dept.get("attachments", []),
    }

    formal_complaint = {
        "template": dept.get("pdf_template", "generic"),
        "addressee": dept.get("addressee_title", dept.get("name")),
        "department_name": dept.get("name"),
        "subject": formal_subject,
        "statement_of_facts": formal_narrative,
        "relief_sought": relief_prayer,
        "details": merged_facts,
        "verified_statutes": statutes,
        "attachments": dept.get("attachments", []),
    }

    portal_autofill = {
        "target_portal": dept.get("portal"),
        "portal_url": dept.get("portal_url"),
        "grievance_category": category,
        "ministry_or_department": dept.get("name"),
        "complainant_name": merged_facts.get("complainant_name") or "Citizen Applicant",
        "location_ward_district": merged_facts.get("location") or "To be confirmed",
        "pending_duration": merged_facts.get("duration") or "To be confirmed",
        "amount_involved": merged_facts.get("amount") or "N/A",
        "subject": formal_subject,
        "escalation_authority": dept.get("escalation_authority"),
        "expected_sla_days": dept.get("sla_days", 30),
    }

    return {
        "needs_retry": False,
        "analysis_engine": analysis_engine,
        "language": resolved_lang,
        "confidence": confidence,
        "low_confidence_warning": confidence < 0.62,
        "needs_disambiguation": needs_disambiguation,
        "disambiguate_prompt": lang_cfg["disambiguate_voice"],
        "candidate_departments": candidate_departments,
        "department": dept,
        "verified_statutes": statutes,
        "extracted_facts": {
            "complainant_name": merged_facts.get("complainant_name"),
            "location": merged_facts.get("location"),
            "duration": merged_facts.get("duration"),
            "amount": merged_facts.get("amount"),
            "raw_narrative": cleaned,
            "fields": merged_facts,
        },
        "clarifying_questions": clarifying_questions,
        "spoken_summary": spoken_summary,
        "formal_complaint": formal_complaint,
        "portal_kit": portal_kit,
        "portal_autofill": portal_autofill,
    }


def _encode_multipart(
    fields: dict[str, str],
    file_field: str,
    filename: str,
    content_type: str,
    file_bytes: bytes,
) -> tuple[bytes, str]:
    boundary = f"----NyayaDootBoundary{uuid.uuid4().hex}"
    parts: list[bytes] = []
    for key, val in fields.items():
        parts.append(
            f"--{boundary}\r\n"
            f'Content-Disposition: form-data; name="{key}"\r\n\r\n'
            f"{val}\r\n".encode("utf-8")
        )
    parts.append(
        f"--{boundary}\r\n"
        f'Content-Disposition: form-data; name="{file_field}"; filename="{filename}"\r\n'
        f"Content-Type: {content_type}\r\n\r\n".encode("utf-8")
        + file_bytes
        + b"\r\n"
    )
    parts.append(f"--{boundary}--\r\n".encode("utf-8"))
    return b"".join(parts), f"multipart/form-data; boundary={boundary}"


def transcribe_audio_bytes(
    audio_bytes: bytes,
    filename: str = "recording.webm",
    content_type: str = "audio/webm",
    language: str = "hi-IN",
) -> dict[str, Any]:
    """Transcribe recorded audio using Sarvam, OpenAI Whisper, or Gemini if configured."""
    if not audio_bytes:
        return {
            "ok": False,
            "transcript": "",
            "detected_language": None,
            "engine": "none",
            "message": "Recorded audio was empty. Please speak clearly or tap a Quick Demo Preset.",
        }

    sarvam_key = os.getenv("SARVAM_API_KEY", "").strip()
    openai_key = os.getenv("OPENAI_API_KEY", "").strip()
    gemini_key = os.getenv("GEMINI_API_KEY", "").strip()
    is_auto = language == "auto"

    try:
        if sarvam_key:
            fields: dict[str, str] = {}
            if not is_auto:
                fields["language_code"] = "hi-IN" if language == "bho-IN" else language
            body, ctype = _encode_multipart(
                fields,
                "file",
                filename,
                content_type,
                audio_bytes,
            )
            req = urllib.request.Request(
                "https://api.sarvam.ai/speech-to-text",
                data=body,
                headers={"Content-Type": ctype, "api-subscription-key": sarvam_key},
            )
            with urllib.request.urlopen(req, timeout=15) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                txt = (data.get("transcript") or "").strip()
                det = _normalize_lang(data.get("language_code"))
                if txt:
                    return {
                        "ok": True,
                        "transcript": txt,
                        "detected_language": det or _infer_text_language(txt),
                        "engine": "sarvam",
                    }

        if openai_key:
            fields = {"model": "whisper-1", "response_format": "verbose_json"}
            if not is_auto:
                iso_lang = language.split("-")[0]
                fields["language"] = "hi" if iso_lang == "bho" else iso_lang
            body, ctype = _encode_multipart(
                fields,
                "file",
                filename,
                content_type,
                audio_bytes,
            )
            req = urllib.request.Request(
                "https://api.openai.com/v1/audio/transcriptions",
                data=body,
                headers={"Content-Type": ctype, "Authorization": f"Bearer {openai_key}"},
            )
            with urllib.request.urlopen(req, timeout=15) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                txt = (data.get("text") or "").strip()
                det = _normalize_lang(data.get("language"))
                if txt:
                    return {
                        "ok": True,
                        "transcript": txt,
                        "detected_language": det or _infer_text_language(txt),
                        "engine": "openai-whisper",
                    }

        if gemini_key:
            b64_audio = base64.b64encode(audio_bytes).decode("ascii")
            clean_mime = content_type.split(";")[0].strip() or "audio/webm"
            url = (
                "https://generativelanguage.googleapis.com/v1beta/models/"
                f"gemini-2.5-flash:generateContent?key={gemini_key}"
            )
            lang_hint = "auto-detect (Hindi, Bhojpuri, Telugu, Bengali, Marathi, or Indian English)" if is_auto else language
            payload = {
                "contents": [
                    {
                        "parts": [
                            {
                                "text": (
                                    f"Transcribe this citizen voice complaint verbatim (expected language: {lang_hint}). "
                                    "Return ONLY JSON with keys: transcript (string) and detected_language "
                                    "(one of hi-IN, bho-IN, te-IN, bn-IN, mr-IN, en-IN)."
                                )
                            },
                            {"inlineData": {"mimeType": clean_mime, "data": b64_audio}},
                        ]
                    }
                ],
                "generationConfig": {"temperature": 0.0, "responseMimeType": "application/json"},
            }
            req = urllib.request.Request(
                url,
                data=json.dumps(payload).encode("utf-8"),
                headers={"Content-Type": "application/json"},
            )
            with urllib.request.urlopen(req, timeout=15) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                raw = (data["candidates"][0]["content"]["parts"][0].get("text") or "").strip()
                parsed = json.loads(raw)
                txt = (parsed.get("transcript") or "").strip()
                det = _normalize_lang(parsed.get("detected_language"))
                if txt:
                    return {
                        "ok": True,
                        "transcript": txt,
                        "detected_language": det or _infer_text_language(txt),
                        "engine": "gemini-stt",
                    }
    except (urllib.error.URLError, TimeoutError, KeyError, IndexError, ValueError, json.JSONDecodeError):
        return {
            "ok": False,
            "transcript": "",
            "detected_language": None,
            "engine": "stt-fallback-error",
            "message": "Server transcription could not reach cloud STT right now. Please type below or tap a Quick Demo Preset.",
        }

    return {
        "ok": False,
        "transcript": "",
        "detected_language": None,
        "engine": "local-fallback",
        "message": (
            "Audio captured, but browser speech recognition returned empty and no cloud STT key is configured. "
            "Please type your complaint or tap a Quick Demo Preset below."
        ),
    }


def synthesize_speech_bytes(text: str, language: str = "hi-IN") -> tuple[bytes, str] | None:
    """Optionally synthesize vernacular TTS via Sarvam Bulbul or OpenAI TTS; return None if unavailable."""
    cleaned = text.strip()
    if not cleaned:
        return None
    target_lang = _normalize_lang(language) or "hi-IN"
    sarvam_key = os.getenv("SARVAM_API_KEY", "").strip()
    openai_key = os.getenv("OPENAI_API_KEY", "").strip()

    try:
        if sarvam_key:
            sarvam_lang = "hi-IN" if target_lang == "bho-IN" else target_lang
            payload = {
                "inputs": [cleaned[:500]],
                "target_language_code": sarvam_lang,
                "speaker": "meera",
                "model": "bulbul:v1",
            }
            req = urllib.request.Request(
                "https://api.sarvam.ai/text-to-speech",
                data=json.dumps(payload).encode("utf-8"),
                headers={
                    "Content-Type": "application/json",
                    "api-subscription-key": sarvam_key,
                },
            )
            with urllib.request.urlopen(req, timeout=12) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                audios = data.get("audios") or []
                if audios:
                    return base64.b64decode(audios[0]), "audio/wav"

        if openai_key:
            payload = {
                "model": "gpt-4o-mini-tts",
                "voice": "alloy",
                "input": cleaned[:1000],
            }
            req = urllib.request.Request(
                "https://api.openai.com/v1/audio/speech",
                data=json.dumps(payload).encode("utf-8"),
                headers={
                    "Content-Type": "application/json",
                    "Authorization": f"Bearer {openai_key}",
                },
            )
            with urllib.request.urlopen(req, timeout=12) as resp:
                return resp.read(), "audio/mpeg"
    except (urllib.error.URLError, TimeoutError, KeyError, IndexError, ValueError, json.JSONDecodeError):
        return None

    return None
