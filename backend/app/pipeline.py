"""Modular Phase 2 orchestration connecting taxonomy, jurisdiction extraction, authority resolution, and legacy adapters."""

from __future__ import annotations

from typing import Any

from .authorities import get_authority_by_id
from .jurisdiction import extract_jurisdiction
from .kb import GENERAL_LEGAL_DEPT, get_department_by_id, get_verified_statutes
from .resolver import resolve_authority
from .taxonomy import (
    CATEGORIES,
    TAXONOMY_VERSION,
    classify_taxonomy,
    get_category_by_id,
    legacy_dept_for_category,
    rank_taxonomy,
)

# Verified portal hosts permitted in custom routing / PDF links (never fabricate external URLs)
VERIFIED_PORTAL_HOSTS: tuple[str, ...] = (
    "pgportal.gov.in",
    "nalsa.gov.in",
    "ecourts.gov.in",
    "digitalpolice.gov.in",
    "samadhan.labour.gov.in",
    "consumerhelpline.gov.in",
    "rtionline.gov.in",
    "cms.rbi.org.in",
    "cybercrime.gov.in",
    "nfsa.gov.in",
    "cgrms.pmjay.gov.in",
    "incometax.gov.in",
    "parivahan.gov.in",
    "railmadad.indianrailways.gov.in",
    "dot.gov.in",
    "sancharsaathi.gov.in",
)


def is_verified_portal_url(url: str | None) -> bool:
    """Return True only when url is HTTPS on a curated Indian official portal domain."""
    if not url or not isinstance(url, str):
        return False
    u = url.strip().lower()
    if not u.startswith("https://"):
        return False
    return any(host in u for host in VERIFIED_PORTAL_HOSTS)


def prompt_taxonomy_catalog() -> list[dict[str, Any]]:
    """Build compact taxonomy schema for LLM prompts so models classify via validated Phase 2 IDs."""
    items: list[dict[str, Any]] = []
    for cat in CATEGORIES:
        items.append(
            {
                "category_id": cat["id"],
                "domain_id": cat["domain_id"],
                "display_name": cat["display_name"],
                "description": cat.get("description", ""),
                "legacy_department_id": cat.get("legacy_department_id"),
                "issue_types": [
                    {"id": it["id"], "display_name": it["display_name"]}
                    for it in (cat.get("issue_types") or [])
                ],
                "required_fields": list(cat.get("required_fields") or []),
            }
        )
    return items


def build_submission_instructions(
    authority_resolution: dict[str, Any],
    portal_url: str | None,
    portal_name: str,
    helpline: dict[str, Any] | None = None,
) -> list[str]:
    """Generate transparent citizen submission instructions clearly stating NyayaDoot is draft-only."""
    steps: list[str] = [
        "Download the prepared NyayaDoot PDF draft and review all dates, location details, and amounts.",
    ]
    verif = authority_resolution.get("verification_status", "unverified")
    selected = authority_resolution.get("selected_authority") or {}
    sub_method = selected.get("submission_method") or "Submit via official grievance portal or designated office"

    if verif == "verified" and is_verified_portal_url(portal_url):
        steps.append(f"Open the verified official portal ({portal_name}: {portal_url}) and submit using the copy-ready fields.")
    elif verif == "verified_umbrella_only" and is_verified_portal_url(portal_url):
        steps.append(
            f"Direct municipal/state portal varies by locality. You can file via the verified umbrella portal "
            f"({portal_name}: {portal_url}) or submit directly at the local {selected.get('official_name', 'authority')} office."
        )
    else:
        steps.append(
            f"Official portal URL for {selected.get('official_name', 'this local authority')} is unverified. "
            f"Verify your state/municipal official portal before submitting, or submit a signed copy directly ({sub_method})."
        )

    if authority_resolution.get("resolution_status") in {"ambiguous_multiple", "needs_jurisdiction_clarification"}:
        cands = [c.get("official_name") for c in (authority_resolution.get("candidate_authorities") or [])[:3] if c.get("eligible", True)]
        if cands:
            steps.append(
                "Confirm exact local jurisdiction/ownership before filing; plausible bodies include: " + "; ".join(cands) + "."
            )

    if isinstance(helpline, dict) and helpline.get("number"):
        steps.append(f"For urgent assistance, contact verified helpline {helpline['number']} ({helpline.get('label', 'Helpline')}).")

    steps.append(
        "Important: NyayaDoot prepares this petition draft and guidance only; NyayaDoot has NOT lodged or submitted this complaint on your behalf."
    )
    return steps


def evaluate_phase2_pipeline(
    text: str,
    known_facts: dict[str, Any] | None = None,
    llm_payload: dict[str, Any] | None = None,
    selected_department_id: str | None = None,
    selected_category_id: str | None = None,
    selected_authority_id: str | None = None,
    has_concrete_topic: bool = False,
) -> dict[str, Any]:
    """Run decoupled Stage 2A (Taxonomy) -> Stage 2C (Jurisdiction) -> Stage 2C (Authority Resolution)."""
    payload = llm_payload if isinstance(llm_payload, dict) else {}

    # Accept either new taxonomy fields or legacy department_id from LLM output, validating strictly
    raw_llm_cat = payload.get("category_id")
    raw_llm_dept = payload.get("department_id")
    if not raw_llm_cat and isinstance(raw_llm_dept, str) and raw_llm_dept.strip():
        # Map legacy LLM department_id -> taxonomy category only as an initial hint to be validated/reconciled
        if raw_llm_dept == "dept_municipal_water":
            raw_llm_cat = "cat_water_supply_shortage"
        elif raw_llm_dept == "dept_electricity":
            raw_llm_cat = "cat_electricity_supply"
        elif raw_llm_dept == "dept_general_legal":
            raw_llm_cat = "cat_general_legal"
        else:
            for c in CATEGORIES:
                if c.get("legacy_department_id") == raw_llm_dept:
                    raw_llm_cat = c["id"]
                    break

    raw_alts: list[str] = []
    for alt in (payload.get("alternate_category_ids") or payload.get("alternate_department_ids") or []):
        if isinstance(alt, str) and get_category_by_id(alt):
            raw_alts.append(alt)

    ranked_tax = rank_taxonomy(text, top_k=4) if len((text or "").strip()) >= 8 else []
    classification = classify_taxonomy(
        text=text,
        ranked=ranked_tax,
        llm_category_id=raw_llm_cat,
        llm_issue_type_id=payload.get("issue_type_id"),
        llm_confidence=payload.get("classification_confidence") if payload.get("classification_confidence") is not None else payload.get("confidence"),
        llm_alternates=raw_alts,
        selected_category_id=selected_category_id,
        selected_legacy_dept_id=selected_department_id,
        has_concrete_topic=has_concrete_topic,
    )

    llm_jurisdiction = payload.get("location_details") if isinstance(payload.get("location_details"), dict) else None
    jurisdiction = extract_jurisdiction(
        text=text,
        known_facts=known_facts,
        llm_jurisdiction=llm_jurisdiction,
    )

    authority_resolution = resolve_authority(
        classification=classification,
        jurisdiction=jurisdiction,
        narrative_text=text,
        explicit_authority_id=selected_authority_id,
    )

    return {
        "taxonomy_version": TAXONOMY_VERSION,
        "classification": classification,
        "jurisdiction": jurisdiction,
        "authority_resolution": authority_resolution,
        "ranked_taxonomy": ranked_tax,
    }


def sync_legacy_department_with_phase2(
    base_dept: dict[str, Any],
    classification: dict[str, Any],
    authority_resolution: dict[str, Any],
    is_custom_routed: bool = False,
) -> dict[str, Any]:
    """Produce a backward-compatible department object reflecting Phase 2 authority & verification metadata."""
    merged = dict(base_dept)
    cat_id = classification.get("category_id")
    if cat_id and classification.get("pdf_template"):
        # Keep existing template if custom/specialized legacy templates are expected cleanly
        merged.setdefault("pdf_template", classification["pdf_template"])
        if cat_id in {"cat_solid_waste_collection", "cat_stormwater_drainage", "cat_public_street_lighting", "cat_road_maintenance"}:
            merged["pdf_template"] = classification["pdf_template"]

    merged["taxonomy_domain"] = classification.get("domain_name")
    merged["taxonomy_category"] = classification.get("category_name")
    merged["taxonomy_category_id"] = cat_id
    merged["taxonomy_issue_type"] = classification.get("issue_type_name")

    sel_auth = authority_resolution.get("selected_authority")
    if sel_auth and not is_custom_routed:
        verif_status = authority_resolution.get("verification_status", "unverified")
        # For clearly separated sub-domains (solid waste, stormwater, road categories, street lighting, CMO health),
        # reflect the exact resolved authority name & portal honestly instead of stale bundled Water Supply wording.
        if cat_id in {
            "cat_solid_waste_collection",
            "cat_sewerage_overflow",
            "cat_water_quality_contamination",
            "cat_stormwater_drainage",
            "cat_road_maintenance",
            "cat_public_street_lighting",
            "cat_electricity_safety_infra",
            "cat_public_health_services",
        } or authority_resolution.get("resolution_status") == "confirmed":
            merged["name"] = sel_auth.get("official_name") or merged.get("name")
            merged["addressee_title"] = sel_auth.get("addressee_title") or merged.get("addressee_title")
            merged["escalation_authority"] = sel_auth.get("escalation_authority") or merged.get("escalation_authority")
            merged["sla_days"] = sel_auth.get("sla_days") or merged.get("sla_days", 30)

        # Update portal strictly honoring verification status (never invent unverified URLs!)
        if verif_status == "unverified":
            merged["portal"] = sel_auth.get("official_portal") or "Unverified local portal"
            merged["portal_url"] = None
        else:
            portal_url = sel_auth.get("official_portal_url")
            merged["portal"] = sel_auth.get("official_portal") or merged.get("portal")
            merged["portal_url"] = portal_url if is_verified_portal_url(portal_url) else merged.get("portal_url")

        # Keep helpline non-empty & valid (never fabricate; preserve legacy verified fallback helpline when null)
        auth_helpline = sel_auth.get("helpline")
        if isinstance(auth_helpline, dict) and auth_helpline.get("number"):
            merged["helpline"] = dict(auth_helpline)

        merged["authority_id"] = sel_auth.get("authority_id")
        merged["verification_status"] = verif_status
        merged["verification_label"] = authority_resolution.get("verification_label")
    else:
        # Custom LLM routing on general legal: validate URL strictly
        raw_url = merged.get("portal_url")
        if raw_url and not is_verified_portal_url(raw_url):
            merged["portal_url"] = None
            merged["verification_status"] = "unverified"
        elif is_verified_portal_url(raw_url):
            merged["verification_status"] = "verified"
        else:
            merged["verification_status"] = "unverified"

    return merged
