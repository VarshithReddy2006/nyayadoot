"""Curated local verified knowledge base for Indian grievance departments and statutes."""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

DATA_DIR = Path(__file__).resolve().parents[2] / "data"


def _load_json(filename: str) -> list[dict[str, Any]]:
    path = DATA_DIR / filename
    if not path.exists():
        return []
    return json.loads(path.read_text(encoding="utf-8"))


DEPARTMENTS: list[dict[str, Any]] = _load_json("kb_departments.json")
STATUTES: list[dict[str, Any]] = _load_json("kb_statutes.json")

GENERAL_LEGAL_DEPT: dict[str, Any] = {
    "id": "dept_general_legal",
    "category": "general_legal_grievance",
    "name": "Appropriate Statutory Authority / Legal Redressal Forum",
    "short_title": "General Legal & Civic Petition",
    "description": (
        "Any legal, civil, criminal, tenancy, private employment, property, "
        "municipal infrastructure, family, traffic, tax, or public authority grievance"
    ),
    "portal": "CPGRAMS / NALSA Legal Aid / Appropriate Statutory Portal",
    "portal_url": "https://pgportal.gov.in/",
    "sla_days": 30,
    "escalation_authority": "Appellate Authority / District Legal Services Authority (DLSA) / Competent Court",
    "addressee_title": "The Concerned Statutory Authority / Grievance Redressal Officer",
    "pdf_template": "generic",
    "portal_description_limit": 3000,
    "required_fields": [
        {
            "key": "complainant_name",
            "label": "Complainant / Applicant Name",
            "placeholder": "e.g. Mukesh Kumar",
            "priority": 1,
        },
        {
            "key": "location",
            "label": "Location / Ward / City / District",
            "placeholder": "e.g. Ward No. 14, Kukatpally, Hyderabad",
            "priority": 2,
        },
        {
            "key": "duration",
            "label": "Pending Duration / Timeline",
            "placeholder": "e.g. 2 months",
            "priority": 3,
        },
    ],
    "attachments": [
        "Copy of Complainant's Identity / Address Proof (Aadhaar / Voter ID)",
        "Supporting contracts, notices, receipts, photos, or written correspondence",
        "Chronological timeline and prior complaint / docket references (if any)",
    ],
    "helpline": {
        "number": "15100",
        "label": "NALSA Free Legal Aid Helpline (15100)",
    },
}


def get_department_by_id(dept_id: str | None) -> dict[str, Any] | None:
    """Return a verified department record by its exact ID (including general legal fallback)."""
    if not dept_id:
        return None
    if dept_id == GENERAL_LEGAL_DEPT["id"]:
        return dict(GENERAL_LEGAL_DEPT)
    for dept in DEPARTMENTS:
        if dept.get("id") == dept_id:
            return dept
    return None


def _term_matches(term: str, lowered_text: str) -> bool:
    """Match ASCII words/phrases with token boundaries and Unicode terms safely."""
    t = re.sub(r"\s+", " ", term.lower().strip())
    if not t:
        return False
    if t.isascii():
        # Token-aware boundary matching for all ASCII single words and multi-word phrases
        # so e.g. 'water' never matches 'rainwater' or 'waterlogging'.
        parts = [re.escape(part) for part in t.split(" ")]
        pattern = r"\b" + r"\s+".join(parts) + r"\b"
        return bool(re.search(pattern, lowered_text))
    return t in re.sub(r"\s+", " ", lowered_text)


def rank_departments(text: str, top_k: int = 3) -> list[dict[str, Any]]:
    """Score and rank verified departments against spoken grievance text."""
    lowered = text.lower()
    scored: list[tuple[int, int, dict[str, Any]]] = []

    for dept in DEPARTMENTS:
        weighted = dept.get("weighted_keywords")
        score = 0
        hits = 0
        if isinstance(weighted, dict):
            for term, weight in weighted.items():
                if _term_matches(term, lowered):
                    score += int(weight)
                    hits += 1
        else:
            for kw in dept.get("keywords", []):
                if _term_matches(kw, lowered):
                    score += 2
                    hits += 1

        # Contextual disambiguation boosts for overlapping digital-money queries
        dept_id = dept.get("id")
        has_cyber_signal = any(
            _term_matches(w, lowered)
            for w in ("scam", "otp", "phishing", "fake link", "apk", "thagi", "1930", "cheated", "stolen")
        )
        if dept_id == "dept_cyber_crime" and has_cyber_signal:
            score += 5
        elif dept_id == "dept_rbi_banking" and not has_cyber_signal and any(
            _term_matches(w, lowered) for w in ("failed transaction", "emi", "loan", "nbfc", "account freeze", "30 days")
        ):
            score += 4

        scored.append((score, hits, dept))

    scored.sort(key=lambda item: (item[0], item[1]), reverse=True)
    if not scored:
        return []

    top_score = scored[0][0]
    second_score = scored[1][0] if len(scored) > 1 else 0

    results: list[dict[str, Any]] = []
    top_conf = 0.30 if top_score == 0 else min(0.96, 0.44 + top_score * 0.055)
    if top_score > 0 and second_score > 0 and (top_score - second_score) <= 2:
        top_conf = min(top_conf, 0.58)

    for idx, (score, hits, dept) in enumerate(scored[:top_k]):
        if score == 0:
            conf = 0.30 if idx == 0 else 0.15
        elif idx == 0:
            conf = top_conf
        else:
            ratio = score / top_score if top_score > 0 else 0.5
            conf = min(top_conf - 0.04, max(0.20, top_conf * ratio))

        results.append(
            {
                "department": dept,
                "score": score,
                "hits": hits,
                "confidence": round(conf, 2),
            }
        )

    return results


def match_department(text: str) -> tuple[dict[str, Any], float]:
    """Match spoken grievance text against verified local departments.

    Returns (department_dict, confidence_score_0_to_1).
    Never invents external departments or unverified IDs.
    """
    ranked = rank_departments(text, top_k=1)
    if not ranked:
        return {}, 0.35
    return ranked[0]["department"], ranked[0]["confidence"]


def get_verified_statutes(category: str) -> list[dict[str, Any]]:
    """Return only verified statutes applicable to the matched category."""
    matched = [s for s in STATUTES if category in s.get("applicable_categories", [])]
    if matched:
        return matched
    if category == GENERAL_LEGAL_DEPT["category"]:
        return [s for s in STATUTES if s.get("id") == "statute_cpgrams_charter"]
    return []
