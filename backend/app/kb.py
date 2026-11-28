"""Curated local verified knowledge base for Indian grievance departments and statutes."""

from __future__ import annotations

import json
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


def match_department(text: str) -> tuple[dict[str, Any], float]:
    """Match spoken grievance text against verified local departments.

    Returns (department_dict, confidence_score_0_to_1).
    Never invents external departments or unverified IDs.
    """
    lowered = text.lower()
    best_dept = DEPARTMENTS[-1] if DEPARTMENTS else {}
    best_hits = 0

    for dept in DEPARTMENTS:
        hits = sum(1 for kw in dept.get("keywords", []) if kw in lowered)
        if hits > best_hits:
            best_hits = hits
            best_dept = dept

    confidence = min(0.96, 0.45 + best_hits * 0.14) if best_hits > 0 else 0.35
    return best_dept, round(confidence, 2)


def get_verified_statutes(category: str) -> list[dict[str, Any]]:
    """Return only verified statutes applicable to the matched category."""
    return [s for s in STATUTES if category in s.get("applicable_categories", [])]
