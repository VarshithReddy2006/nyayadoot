"""Hierarchical complaint taxonomy (Stage 2A): Domain -> Category -> Issue Type -> Sub-Issue."""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

from backend.app.kb import GENERAL_LEGAL_DEPT, _term_matches, get_department_by_id

DATA_DIR = Path(__file__).resolve().parents[2] / "data"

_SPECIFIC_WATER_SUPPLY_RE = re.compile(
    r"\b(?:water\s+supply|drinking\s+water|drinking|tap|pipe|pipeline|leak|leaking|paani\s+nahi|pani\s+nahi|jal|neellu|tanni|thanni)\b"
    r"|पानी|पेयजल|जल|पाइप|पाणी|త్రాగునీరు|మంచి\s*నీరు|కుళాయి|தண்ணீர்|குடிநீர்|ಕುಡಿಯುವ\s*ನೀರು|পানীয়\s*জল",
    re.IGNORECASE,
)
_SPECIFIC_WATER_CONTAMINATION_RE = re.compile(
    r"\b(?:contaminated|polluted|foul\s+smell|dirty\s+drinking\s+water|ganda\s+paani|peene\s+ke\s+paani|sewage\s+mix)\b"
    r"|दूषित\s+पानी|गंदा\s+पानी|दूषित\s+पाणी",
    re.IGNORECASE,
)
_SPECIFIC_SANITATION_DRAIN_RE = re.compile(
    r"\b(?:sewage|sewer|sewerage|drain|nala|nali|manhole|sanitation|garbage|solid\s+waste|kachra|trash|dustbin)\b"
    r"|नाली|मोरी|कचरा|कचड़ा|చెత్త|కాలువ|சாக்கடை|तुंबलेली\s*गटार|নর্দমা|ময়লা",
    re.IGNORECASE,
)
_STORMWATER_ONLY_RE = re.compile(
    r"\b(?:rainwater|rain\s*water|stormwater|storm\s*water|waterlogging|water\s*logging|floodwater|jal\s*bharav)\b"
    r"|जलभराव",
    re.IGNORECASE,
)


def _load_taxonomy() -> dict[str, Any]:
    path = DATA_DIR / "kb_taxonomy.json"
    if not path.exists():
        return {"version": "2.0.0", "domains": [], "categories": []}
    return json.loads(path.read_text(encoding="utf-8"))


_TAXONOMY_DATA: dict[str, Any] = _load_taxonomy()
TAXONOMY_VERSION: str = str(_TAXONOMY_DATA.get("version") or "2.0.0")
DOMAINS: list[dict[str, Any]] = list(_TAXONOMY_DATA.get("domains") or [])
CATEGORIES: list[dict[str, Any]] = list(_TAXONOMY_DATA.get("categories") or [])

_DOMAINS_BY_ID: dict[str, dict[str, Any]] = {d["id"]: d for d in DOMAINS}
_CATEGORIES_BY_ID: dict[str, dict[str, Any]] = {c["id"]: c for c in CATEGORIES}


def get_domain_by_id(domain_id: str | None) -> dict[str, Any] | None:
    if not domain_id:
        return None
    dom = _DOMAINS_BY_ID.get(domain_id)
    return dict(dom) if dom else None


def get_category_by_id(category_id: str | None) -> dict[str, Any] | None:
    if not category_id:
        return None
    cat = _CATEGORIES_BY_ID.get(category_id)
    return dict(cat) if cat else None


def get_category_for_legacy_department(dept_id: str | None) -> dict[str, Any] | None:
    """Resolve a representative taxonomy category matching a legacy department ID."""
    if not dept_id:
        return None
    if dept_id == "dept_municipal_water":
        return get_category_by_id("cat_water_supply_shortage")
    if dept_id == "dept_electricity":
        return get_category_by_id("cat_electricity_supply")
    if dept_id == "dept_general_legal":
        return get_category_by_id("cat_general_legal")
    for cat in CATEGORIES:
        if cat.get("legacy_department_id") == dept_id:
            return dict(cat)
    return None


def infer_issue_type(cat: dict[str, Any], text: str, requested_issue_id: str | None = None) -> tuple[str | None, str | None, str | None]:
    """Select best matching issue_type (id, display_name) and optional sub_issue inside a category."""
    issue_types = cat.get("issue_types") or []
    if not issue_types:
        return None, None, None

    if requested_issue_id:
        for it in issue_types:
            if it.get("id") == requested_issue_id:
                sub = _infer_sub_issue(it, text)
                return it["id"], it["display_name"], sub

    lowered = text.lower()
    best_it = issue_types[0]
    best_score = -1
    for it in issue_types:
        score = 0
        for term, w in (it.get("weighted_keywords") or {}).items():
            if _term_matches(term, lowered):
                score += int(w)
        if score > best_score:
            best_score = score
            best_it = it

    return best_it["id"], best_it["display_name"], _infer_sub_issue(best_it, text)


def _infer_sub_issue(issue_type: dict[str, Any], text: str) -> str | None:
    subs = issue_type.get("sub_issues") or []
    if not subs:
        return None
    lowered = text.lower()
    for s in subs:
        tokens = s.replace("_", " ").split()
        if any(_term_matches(tok, lowered) for tok in tokens if len(tok) >= 4):
            return s
    return None


def _is_ambiguous_bare_water(text: str, score: int, hits: int) -> bool:
    """Detect outdoor generic 'water' phrases lacking clear supply/pipe/contamination/sewer clues."""
    if not text:
        return False
    if _SPECIFIC_WATER_CONTAMINATION_RE.search(text) or _SPECIFIC_SANITATION_DRAIN_RE.search(text):
        return False
    if _SPECIFIC_WATER_SUPPLY_RE.search(text):
        return False
    return _term_matches("water", text.lower()) and score <= 3 and hits <= 1


def _score_category(cat: dict[str, Any], lowered: str) -> tuple[int, int]:
    score = 0
    hits = 0
    for term, weight in (cat.get("weighted_keywords") or {}).items():
        if _term_matches(term, lowered):
            score += int(weight)
            hits += 1
    cat_id = cat.get("id")
    has_cyber_signal = any(
        _term_matches(w, lowered)
        for w in ("scam", "otp", "phishing", "fake link", "apk", "thagi", "1930", "cheated", "stolen")
    )
    if cat_id == "cat_cyber_fraud" and has_cyber_signal:
        score += 5
    elif cat_id == "cat_banking_upi" and not has_cyber_signal and any(
        _term_matches(w, lowered) for w in ("failed transaction", "emi", "loan", "nbfc", "account freeze", "30 days")
    ):
        score += 4

    # Ensure contaminated drinking water explicitly outranks plain water supply when contamination is stated
    if cat_id == "cat_water_quality_contamination" and _SPECIFIC_WATER_CONTAMINATION_RE.search(lowered):
        score += 4
    # Ensure sewage + drinking water pipe contamination keeps pipeline context clear
    if cat_id == "cat_water_supply_shortage" and _term_matches("drinking water", lowered) and _term_matches("pipeline", lowered):
        score += 2
    # Prevent bare water from boosting stormwater category unless stormwater keywords appear,
    # and keep garbage drain clearly under solid waste / sewerage rather than water supply.
    if cat_id == "cat_solid_waste_collection" and _term_matches("garbage", lowered):
        score += 2
    if cat_id == "cat_public_street_lighting" and any(
        _term_matches(w, lowered) for w in ("streetlight", "streetlights", "street light", "street lights")
    ):
        score += 3
    if cat_id == "cat_electricity_safety_infra" and any(
        _term_matches(w, lowered) for w in ("exposed electrical wires", "exposed wires", "electrical pole", "electric pole")
    ):
        score += 3
    return score, hits


def rank_taxonomy(text: str, top_k: int = 3) -> list[dict[str, Any]]:
    """Score and rank hierarchical taxonomy categories against grievance text."""
    lowered = (text or "").lower()
    scored: list[tuple[int, int, dict[str, Any]]] = []
    for cat in CATEGORIES:
        if cat["id"] == "cat_general_legal":
            continue
        score, hits = _score_category(cat, lowered)
        scored.append((score, hits, cat))

    scored.sort(key=lambda item: (item[0], item[1]), reverse=True)
    if not scored:
        return []

    top_score = scored[0][0]
    second_score = scored[1][0] if len(scored) > 1 else 0
    top_conf = 0.30 if top_score == 0 else min(0.96, 0.44 + top_score * 0.055)
    # Suppress confidence for near-ties across categories mapping to distinct authorities/legacy depts
    top_legacy = scored[0][2].get("legacy_department_id")
    second_legacy = scored[1][2].get("legacy_department_id") if len(scored) > 1 else None
    if top_score > 0 and second_score > 0 and (top_score - second_score) <= 2 and top_legacy != second_legacy:
        top_conf = min(top_conf, 0.58)

    results: list[dict[str, Any]] = []
    for idx, (score, hits, cat) in enumerate(scored[:top_k]):
        if score == 0:
            conf = 0.30 if idx == 0 else 0.15
        elif idx == 0:
            conf = top_conf
        else:
            ratio = score / top_score if top_score > 0 else 0.5
            conf = min(top_conf - 0.04, max(0.20, top_conf * ratio))
        domain = get_domain_by_id(cat.get("domain_id")) or {"id": cat.get("domain_id"), "display_name": cat.get("domain_id")}
        issue_id, issue_name, sub_issue = infer_issue_type(cat, text)
        results.append(
            {
                "category": cat,
                "domain": domain,
                "issue_type_id": issue_id,
                "issue_type_name": issue_name,
                "sub_issue": sub_issue,
                "score": score,
                "hits": hits,
                "confidence": round(conf, 2),
            }
        )
    return results


def classify_taxonomy(
    text: str,
    ranked: list[dict[str, Any]] | None = None,
    llm_category_id: str | None = None,
    llm_issue_type_id: str | None = None,
    llm_confidence: float | None = None,
    llm_alternates: list[str] | None = None,
    selected_category_id: str | None = None,
    selected_legacy_dept_id: str | None = None,
    has_concrete_topic: bool = False,
) -> dict[str, Any]:
    """Deterministic taxonomy classification & LLM validation/reconciliation.

    Strictly validates all category IDs against kb_taxonomy.json and enforces
    clarification when outdoor water/drainage signals are genuinely ambiguous.
    """
    ranked_list = ranked if ranked is not None else (rank_taxonomy(text, top_k=4) if len((text or "").strip()) >= 8 else [])
    score_by_cat = {r["category"]["id"]: int(r.get("score", 0)) for r in ranked_list}
    top_entry = ranked_list[0] if ranked_list else None
    top_score = int(top_entry["score"]) if top_entry else 0
    second_score = int(ranked_list[1]["score"]) if len(ranked_list) > 1 else 0

    forced_cat = get_category_by_id(selected_category_id)
    if not forced_cat and selected_legacy_dept_id:
        # Respect explicit legacy lock only if it doesn't point to a bundled bucket unless user picked a specific dept
        if selected_legacy_dept_id == "dept_municipal_water" and top_entry and top_entry["category"].get("legacy_department_id") == "dept_municipal_water":
            forced_cat = dict(top_entry["category"])
        else:
            forced_cat = get_category_for_legacy_department(selected_legacy_dept_id)

    ambiguous_bare_water = bool(
        top_entry
        and top_entry["category"]["id"] == "cat_water_supply_shortage"
        and _is_ambiguous_bare_water(text, top_score, int(top_entry.get("hits", 0)))
    )
    stormwater_only = bool(
        text
        and _STORMWATER_ONLY_RE.search(text)
        and not _SPECIFIC_WATER_SUPPLY_RE.search(text)
        and not _SPECIFIC_SANITATION_DRAIN_RE.search(text)
        and not _SPECIFIC_WATER_CONTAMINATION_RE.search(text)
    )

    valid_llm_cat = get_category_by_id(llm_category_id)
    reconciled_from_llm = False
    needs_clarification = False

    if forced_cat:
        chosen = forced_cat
        confidence = 0.98
        needs_clarification = False
        source = "user_selected"
    elif ambiguous_bare_water:
        chosen = get_category_by_id("cat_water_supply_shortage") or dict(CATEGORIES[0])
        confidence = min(float(llm_confidence if llm_confidence is not None else 0.54), 0.54)
        needs_clarification = True
        source = "ambiguity_guard"
        if valid_llm_cat and valid_llm_cat["id"] != chosen["id"]:
            reconciled_from_llm = True
    elif stormwater_only and (not valid_llm_cat or valid_llm_cat["id"] in {"cat_water_supply_shortage", "cat_water_quality_contamination", "cat_general_legal"}):
        chosen = get_category_by_id("cat_stormwater_drainage") or top_entry["category"]
        confidence = max(0.74, float(top_entry["confidence"]) if top_entry and top_entry["category"]["id"] == "cat_stormwater_drainage" else 0.74)
        needs_clarification = False
        source = "stormwater_reconciled"
        if valid_llm_cat and valid_llm_cat["id"] != "cat_stormwater_drainage":
            reconciled_from_llm = True
    elif valid_llm_cat:
        llm_id = valid_llm_cat["id"]
        # Reconcile if LLM guessed a specialized category with 0 KB matches while a clear KB winner exists
        # OR when LLM lumped garbage/sewerage/rainwater/wires/streetlights into wrong water category.
        if (
            llm_id != "cat_general_legal"
            and score_by_cat.get(llm_id, 0) == 0
            and top_entry is not None
            and top_score >= 3
        ):
            chosen = dict(top_entry["category"])
            confidence = max(0.68, float(top_entry["confidence"]))
            needs_clarification = top_score > 0 and second_score > 0 and (top_score - second_score) <= 2 and top_entry["category"].get("domain_id") != ranked_list[1]["category"].get("domain_id")
            reconciled_from_llm = True
            source = "kb_reconciled_llm"
        else:
            chosen = valid_llm_cat
            confidence = float(llm_confidence if llm_confidence is not None else 0.84)
            needs_clarification = confidence < 0.62
            source = "llm_validated"
    else:
        if top_score == 0 and has_concrete_topic:
            chosen = get_category_by_id("cat_general_legal") or dict(CATEGORIES[-1])
            confidence = 0.72
            needs_clarification = False
            source = "general_legal_fallback"
        elif top_entry is not None:
            chosen = dict(top_entry["category"])
            confidence = float(top_entry["confidence"])
            diff_legacy_tie = (
                len(ranked_list) > 1
                and second_score > 0
                and (top_score - second_score) <= 2
                and ranked_list[0]["category"].get("legacy_department_id")
                != ranked_list[1]["category"].get("legacy_department_id")
            )
            needs_clarification = top_score == 0 or diff_legacy_tie or confidence < 0.58
            source = "deterministic_kb"
        else:
            chosen = get_category_by_id("cat_general_legal") or dict(CATEGORIES[-1])
            confidence = 0.35
            needs_clarification = True
            source = "insufficient_evidence"

    domain = get_domain_by_id(chosen.get("domain_id")) or {"id": chosen.get("domain_id"), "display_name": chosen.get("domain_id")}
    issue_id, issue_name, sub_issue = infer_issue_type(
        chosen,
        text,
        requested_issue_id=llm_issue_type_id if not reconciled_from_llm else None,
    )

    candidate_categories: list[dict[str, Any]] = []
    seen_cat_ids: set[str] = set()
    if ambiguous_bare_water:
        for cid, conf_v in (
            ("cat_water_supply_shortage", 0.54),
            ("cat_sewerage_overflow", 0.50),
            ("cat_stormwater_drainage", 0.48),
        ):
            c = get_category_by_id(cid)
            if c and cid not in seen_cat_ids:
                seen_cat_ids.add(cid)
                candidate_categories.append(
                    {
                        "category_id": cid,
                        "domain_id": c["domain_id"],
                        "display_name": c["display_name"],
                        "description": c["description"],
                        "legacy_department_id": c.get("legacy_department_id", "dept_general_legal"),
                        "confidence": conf_v,
                    }
                )
    for alt_id in (llm_alternates or []):
        c = get_category_by_id(alt_id)
        if c and alt_id not in seen_cat_ids:
            seen_cat_ids.add(alt_id)
            candidate_categories.append(
                {
                    "category_id": alt_id,
                    "domain_id": c["domain_id"],
                    "display_name": c["display_name"],
                    "description": c["description"],
                    "legacy_department_id": c.get("legacy_department_id", "dept_general_legal"),
                    "confidence": round(max(0.35, confidence - 0.12), 2),
                }
            )
    for item in ranked_list:
        c = item["category"]
        cid = c["id"]
        if cid not in seen_cat_ids:
            seen_cat_ids.add(cid)
            candidate_categories.append(
                {
                    "category_id": cid,
                    "domain_id": c["domain_id"],
                    "display_name": c["display_name"],
                    "description": c["description"],
                    "legacy_department_id": c.get("legacy_department_id", "dept_general_legal"),
                    "confidence": item["confidence"],
                }
            )

    clarification_question: str | None = None
    if ambiguous_bare_water:
        clarification_question = (
            "Is this dirty water coming from a leaking drinking-water pipe, an overflowing municipal sewer/drain, "
            "or outdoor rainwater/stormwater accumulation?"
        )
    elif needs_clarification and top_score == 0:
        clarification_question = "Could you share a brief sentence explaining what civic or legal problem you are facing?"

    return {
        "taxonomy_version": TAXONOMY_VERSION,
        "domain_id": domain["id"],
        "domain_name": domain["display_name"],
        "category_id": chosen["id"],
        "category_name": chosen["display_name"],
        "description": chosen.get("description", ""),
        "parent_category_id": chosen.get("parent_category_id"),
        "issue_type_id": issue_id,
        "issue_type_name": issue_name,
        "sub_issue": sub_issue,
        "legacy_department_id": chosen.get("legacy_department_id", "dept_general_legal"),
        "pdf_template": chosen.get("pdf_template", "generic"),
        "statute_categories": list(chosen.get("statute_categories") or ["general_legal_grievance"]),
        "required_fields": list(chosen.get("required_fields") or []),
        "optional_fields": list(chosen.get("optional_fields") or []),
        "classification_confidence": round(float(confidence), 2),
        "needs_clarification": bool(needs_clarification),
        "clarification_question": clarification_question,
        "classification_source": source,
        "reconciled_from_llm": reconciled_from_llm,
        "candidate_categories": candidate_categories[:4],
    }


def legacy_dept_for_category(category_id: str | None) -> dict[str, Any]:
    """Return the legacy department dict matching a taxonomy category without mutating globals."""
    cat = get_category_by_id(category_id)
    if cat:
        dept = get_department_by_id(cat.get("legacy_department_id"))
        if dept:
            return dict(dept)
    return dict(GENERAL_LEGAL_DEPT)
