"""Deterministic, auditable authority-resolution engine (Stage 2C)."""

from __future__ import annotations

from typing import Any

from backend.app.authorities import get_authorities_for_category, get_authority_by_id

# Categories that operate nationally/statutorily via a single primary portal even before full district details
_NATIONAL_OR_CENTRAL_CATEGORIES = {
    "cat_cyber_fraud",
    "cat_banking_upi",
    "cat_consumer_dispute",
    "cat_rti_transparency",
}

_LOCAL_SETTLEMENT_DEPENDENT_CATEGORIES = {
    "cat_water_supply_shortage",
    "cat_water_quality_contamination",
    "cat_sewerage_overflow",
    "cat_solid_waste_collection",
    "cat_stormwater_drainage",
    "cat_social_welfare_pension",
}


def resolve_authority(
    classification: dict[str, Any],
    jurisdiction: dict[str, Any],
    narrative_text: str = "",
    explicit_authority_id: str | None = None,
) -> dict[str, Any]:
    """Deterministically rank and select verified/suggested authorities with audit trail.

    Never equates classification confidence with authority-resolution confidence.
    Rejects invalid explicit authority IDs instead of inventing portals or bodies.
    """
    cat_id = classification.get("category_id") or "cat_general_legal"
    settlement = jurisdiction.get("settlement_type") or "unknown"
    hints = set(jurisdiction.get("infrastructure_ownership_hints") or [])
    conflicts = list(jurisdiction.get("conflicts") or [])
    city_lower = (jurisdiction.get("municipality") or "").lower()
    state_lower = (jurisdiction.get("state") or "").lower()

    candidates_raw = get_authorities_for_category(cat_id)
    if not candidates_raw:
        candidates_raw = get_authorities_for_category("cat_general_legal")

    audit_notes: list[str] = []
    explicit_valid: dict[str, Any] | None = None
    invalid_explicit_id: str | None = None
    if explicit_authority_id:
        candidate = get_authority_by_id(explicit_authority_id)
        if candidate is None:
            invalid_explicit_id = explicit_authority_id
            audit_notes.append(
                f"Rejected invalid or unregistered authority_id '{explicit_authority_id}'; resolved deterministically from registry."
            )
        else:
            explicit_valid = candidate
            audit_notes.append(f"Citizen/session explicitly selected verified authority '{candidate['authority_id']}'.")

    evaluations: list[dict[str, Any]] = []
    for auth in candidates_raw:
        aid = auth["authority_id"]
        score = 50
        reasons: list[str] = [f"Supports category '{cat_id}'."]
        rejections: list[str] = []
        eligible = True

        geo = auth.get("geographic_jurisdiction") or {}
        allowed_settlements = set(geo.get("settlement_types") or [])
        allowed_cities = {c.lower() for c in (geo.get("cities") or [])}
        allowed_states = {s.lower() for s in (geo.get("states") or [])}

        # Settlement compatibility checks
        if settlement != "unknown" and allowed_settlements and settlement not in allowed_settlements:
            eligible = False
            score -= 40
            rejections.append(
                f"Jurisdiction settlement '{settlement}' does not match authority scope {sorted(allowed_settlements)}."
            )

        # Metropolitan board check
        if aid == "auth_metro_water_board":
            matched_metro = any(c in city_lower or c in (jurisdiction.get("raw_location") or "").lower() for c in allowed_cities) or any(
                s == state_lower and settlement == "urban_metro" for s in allowed_states
            )
            if settlement == "rural_panchayat":
                eligible = False
                score -= 45
                rejections.append("Rural Gram Panchayat location is outside metropolitan water board jurisdiction.")
            elif matched_metro:
                score += 35
                reasons.append("Jurisdiction matches major metro water & sewerage board city.")
            elif settlement == "urban_municipal":
                eligible = False
                score -= 25
                rejections.append("Non-metropolitan urban municipality is normally handled by ULB Water Works / PHED.")
            else:
                score -= 5
                reasons.append("Possible metro water board if city falls under metropolitan board jurisdiction.")

        elif aid == "auth_ulb_water_supply":
            if settlement == "urban_municipal":
                score += 30
                reasons.append("Urban municipality/ward matches ULB Water Works / PHED jurisdiction.")
            elif settlement == "urban_metro":
                score += 10
                reasons.append("Municipal Water Wing fallback where no dedicated Metro Water Board handles the zone.")

        elif aid == "auth_gram_panchayat_phed":
            if settlement == "rural_panchayat":
                score += 35
                reasons.append("Rural / Gram Panchayat location cues match Block PHED / GP Water Committee.")
            elif settlement == "unknown":
                score -= 5
                reasons.append("Possible rural authority if location clarifies to a Gram Panchayat/village.")

        # Road ownership rules
        if cat_id == "cat_road_maintenance":
            if aid == "auth_nhai_highways":
                if "national_highway" in hints:
                    score += 40
                    reasons.append("National Highway / expressway ownership hint detected.")
                else:
                    score -= 15
                    rejections.append("No National Highway (NH/expressway) indicator found.")
            elif aid == "auth_state_pwd_roads":
                if "state_highway_pwd" in hints:
                    score += 40
                    reasons.append("State Highway / PWD road hint detected.")
                elif settlement == "rural_panchayat":
                    score += 20
                    reasons.append("Rural connecting roads outside urban municipalities commonly fall under State PWD.")
                elif "municipal_street" in hints or "national_highway" in hints:
                    score -= 10
                    rejections.append("Hints point toward municipal street or national highway rather than PWD road.")
            elif aid == "auth_ulb_roads":
                if "municipal_street" in hints:
                    score += 40
                    reasons.append("Colony/ward street hint matches Municipal Engineering Department.")
                elif settlement in {"urban_municipal", "urban_metro"} and not (hints & {"national_highway", "state_highway_pwd"}):
                    score += 25
                    reasons.append("Urban location suggests municipal road engineering wing, unless main PWD/NH road.")
                elif settlement == "rural_panchayat":
                    eligible = False
                    score -= 35
                    rejections.append("Rural location is outside urban municipal road wing.")

        # Streetlight ownership rules
        if cat_id == "cat_public_street_lighting":
            if aid == "auth_ulb_street_lighting":
                if settlement in {"urban_municipal", "urban_metro"}:
                    score += 25
                    reasons.append("Urban ward/municipal lighting typically falls under ULB Electrical / Street Lighting Wing.")
                elif settlement == "rural_panchayat":
                    score -= 15
                    rejections.append("Rural area lacks urban municipal lighting wing; DISCOM or Gram Panchayat may apply.")
            elif aid == "auth_state_discom_cgrf":
                if "discom_line" in hints:
                    score += 35
                    reasons.append("DISCOM feeder/pole fault hint detected.")
                else:
                    score += 10
                    reasons.append("DISCOM may handle distribution feeder/pole lighting in non-ULB or feeder-fed areas.")

        # Electrical safety vs distribution utility
        if cat_id == "cat_electricity_safety_infra":
            if aid == "auth_state_discom_cgrf":
                score += 30
                reasons.append("DISCOM handles live distribution line repairs & pole replacement urgently (1912).")
            elif aid == "auth_electrical_inspectorate":
                score += 10
                reasons.append("Statutory Electrical Safety Inspectorate covers high-voltage/inspection oversight (direct state portal unverified).")

        # Public health: PM-JAY vs General Government Hospital
        if cat_id == "cat_public_health_services":
            if aid == "auth_nha_pmjay_cgrms":
                if "pmjay" in hints:
                    score += 40
                    reasons.append("PM-JAY / Ayushman Bharat cashless indicator present.")
                else:
                    score += 5
                    reasons.append("Applicable if treatment involves PM-JAY Ayushman Bharat scheme.")
            elif aid == "auth_state_cmo_health":
                if "public_hospital_general" in hints and "pmjay" not in hints:
                    score += 35
                    reasons.append("Government/public hospital service denial routes to CMO / Medical Superintendent.")
                elif "pmjay" in hints:
                    score += 5

        if explicit_valid and aid == explicit_valid["authority_id"]:
            score += 50
            eligible = True
            reasons.append("Explicitly chosen authority.")

        evaluations.append(
            {
                "authority_id": aid,
                "official_name": auth["official_name"],
                "authority_type": auth["authority_type"],
                "official_portal": auth.get("official_portal"),
                "official_portal_url": auth.get("official_portal_url"),
                "official_website": auth.get("official_website"),
                "submission_method": auth.get("submission_method"),
                "escalation_authority": auth.get("escalation_authority"),
                "addressee_title": auth.get("addressee_title"),
                "sla_days": auth.get("sla_days", 30),
                "helpline": auth.get("helpline"),
                "verification_status": auth.get("verification_status", "unverified"),
                "source_of_verification": auth.get("source_of_verification", ""),
                "last_verified_date": auth.get("last_verified_date"),
                "score": score,
                "eligible": eligible,
                "selection_reasons": reasons,
                "rejection_reasons": rejections,
            }
        )

    evaluations.sort(key=lambda item: (item["eligible"], item["score"]), reverse=True)
    eligible_evals = [e for e in evaluations if e["eligible"]]
    top_eval = eligible_evals[0] if eligible_evals else evaluations[0]
    second_eval = eligible_evals[1] if len(eligible_evals) > 1 else None

    # Compute independent authority_confidence & resolution_status
    missing_jurisdiction_fields = list(jurisdiction.get("missing_fields") or [])
    clarification_questions: list[str] = []
    needs_jurisdiction_clarification = False

    if explicit_valid:
        authority_confidence = 0.96
        resolution_status = (
            "confirmed"
            if explicit_valid.get("verification_status") in {"verified", "verified_umbrella_only"}
            else "suggested_unverified"
        )
    elif conflicts:
        authority_confidence = 0.38
        resolution_status = "needs_jurisdiction_clarification"
        needs_jurisdiction_clarification = True
        clarification_questions.extend(conflicts)
    elif cat_id in _NATIONAL_OR_CENTRAL_CATEGORIES:
        authority_confidence = 0.92 if top_eval["verification_status"] == "verified" else 0.78
        resolution_status = "confirmed"
    elif cat_id == "cat_road_maintenance" and not (hints & {"national_highway", "state_highway_pwd", "municipal_street"}):
        # Road ownership cannot be uniquely confirmed from generic "road" without municipal vs highway context
        authority_confidence = 0.48 if missing_jurisdiction_fields else 0.56
        resolution_status = "ambiguous_multiple"
        needs_jurisdiction_clarification = True
        clarification_questions.append(
            "Is this damaged road an internal municipal/colony street, a rural district road, a State PWD highway, or a National Highway?"
        )
    elif cat_id == "cat_public_street_lighting" and not (hints & {"discom_line"}) and len(eligible_evals) > 1:
        authority_confidence = 0.55 if not missing_jurisdiction_fields else 0.44
        resolution_status = "ambiguous_multiple"
        if missing_jurisdiction_fields:
            needs_jurisdiction_clarification = True
            clarification_questions.append(
                "Please confirm your municipality/ward or Gram Panchayat and whether the streetlight is a municipal fixture or on a DISCOM feeder."
            )
    elif cat_id in _LOCAL_SETTLEMENT_DEPENDENT_CATEGORIES and settlement == "unknown":
        authority_confidence = 0.42
        resolution_status = "needs_jurisdiction_clarification"
        needs_jurisdiction_clarification = True
        clarification_questions.append(
            "Please share your city/municipality, ward, or Gram Panchayat & district so we can route to the exact local authority."
        )
    elif second_eval and (top_eval["score"] - second_eval["score"]) <= 10 and top_eval["authority_id"] != second_eval["authority_id"]:
        authority_confidence = 0.58
        resolution_status = "ambiguous_multiple"
    elif top_eval["verification_status"] == "unverified":
        authority_confidence = 0.65
        resolution_status = "suggested_unverified"
    else:
        j_conf = float(jurisdiction.get("jurisdiction_confidence") or 0.5)
        authority_confidence = min(0.94, max(0.68, j_conf))
        resolution_status = (
            "confirmed"
            if top_eval["verification_status"] == "verified"
            else "suggested_umbrella_verified"
        )

    verif_status = top_eval.get("verification_status", "unverified")
    if verif_status == "verified":
        verification_label = "Verified Official Portal"
    elif verif_status == "verified_umbrella_only":
        verification_label = "Suggested Local Authority (Verified Umbrella Portal: CPGRAMS)"
    else:
        verification_label = "Unverified Local Portal (Verify Official Directory Before Filing)"

    selected_record = get_authority_by_id(top_eval["authority_id"])
    explanation_parts = list(audit_notes)
    explanation_parts.append(
        f"Selected '{top_eval['official_name']}' (score={top_eval['score']}, verification={verif_status}): "
        + "; ".join(top_eval["selection_reasons"])
    )
    if invalid_explicit_id:
        explanation_parts.append(f"Invalid authority request '{invalid_explicit_id}' was rejected.")

    return {
        "selected_authority": selected_record,
        "selected_authority_id": top_eval["authority_id"],
        "candidate_authorities": evaluations,
        "resolution_status": resolution_status,
        "verification_status": verif_status,
        "verification_label": verification_label,
        "authority_confidence": round(float(authority_confidence), 2),
        "needs_jurisdiction_clarification": needs_jurisdiction_clarification,
        "clarification_questions": clarification_questions,
        "jurisdiction_missing": missing_jurisdiction_fields,
        "invalid_authority_rejected": invalid_explicit_id,
        "explanation": " ".join(explanation_parts),
    }
