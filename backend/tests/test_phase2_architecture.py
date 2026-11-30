"""Comprehensive Phase 2 (Stages 2A-2F) tests: taxonomy, authority registry, resolver, AI integration, PDF, and sessions."""

from __future__ import annotations

from typing import Any

import pytest

from backend.app import extractor
from backend.app.authorities import get_authorities_for_category, get_authority_by_id, list_authorities
from backend.app.jurisdiction import extract_jurisdiction
from backend.app.pdf_gen import build_petition_pdf
from backend.app.pipeline import is_verified_portal_url
from backend.app.resolver import resolve_authority
from backend.app.taxonomy import CATEGORIES, DOMAINS, classify_taxonomy, get_category_by_id


# ---------------------------------------------------------------------------
# Stage 2F-A: Hierarchical Complaint Taxonomy Classification Tests
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("text", "expected_cat_id", "expected_domain_id"),
    [
        ("There is no water supply in my locality.", "cat_water_supply_shortage", "domain_water_supply"),
        ("Contaminated foul-smelling drinking water is coming in our taps.", "cat_water_quality_contamination", "domain_water_quality"),
        ("There is a leaking municipal water pipeline.", "cat_water_supply_shortage", "domain_water_supply"),
        ("The sewage drain is overflowing.", "cat_sewerage_overflow", "domain_sewerage_sanitation"),
        ("Garbage has not been collected for two weeks.", "cat_solid_waste_collection", "domain_solid_waste"),
        ("Our stormwater drainage channel near the main market is blocked with silt.", "cat_stormwater_drainage", "domain_drainage_stormwater"),
        ("The sanitary drain in our lane is blocked and choked.", "cat_sewerage_overflow", "domain_sewerage_sanitation"),
        ("There is stagnant rainwater outside my house.", "cat_stormwater_drainage", "domain_drainage_stormwater"),
        ("Our electricity has been unavailable since yesterday.", "cat_electricity_supply", "domain_electricity"),
        ("The transformer near my house is damaged.", "cat_electricity_supply", "domain_electricity"),
        ("There are exposed electrical wires on the road.", "cat_electricity_safety_infra", "domain_electricity"),
        ("An electrical pole damaged during a storm.", "cat_electricity_safety_infra", "domain_electricity"),
        ("Streetlights have not worked for several days.", "cat_public_street_lighting", "domain_public_infrastructure"),
        ("There are large potholes on our road.", "cat_road_maintenance", "domain_roads_transport"),
        ("The public hospital is refusing to provide basic services.", "cat_public_health_services", "domain_public_health"),
        ("Amazon delivered a defective product and company refused warranty refund.", "cat_consumer_dispute", "domain_consumer"),
    ],
)
def test_phase2_hierarchical_taxonomy_distinctions_zero_key(
    client: Any,
    text: str,
    expected_cat_id: str,
    expected_domain_id: str,
) -> None:
    res = client.post("/api/analyze", json={"text": text, "language": "auto"})
    assert res.status_code == 200
    body = res.json()
    cls = body["classification"]
    assert cls["category_id"] == expected_cat_id
    assert cls["domain_id"] == expected_domain_id
    assert cls["issue_type_id"]

    # Explicit Phase 2 domain boundary invariants
    if expected_cat_id == "cat_solid_waste_collection":
        assert cls["domain_id"] != "domain_water_supply"
    if expected_cat_id == "cat_stormwater_drainage":
        assert cls["domain_id"] != "domain_water_supply"
    if expected_cat_id == "cat_public_street_lighting":
        assert body["authority_resolution"]["selected_authority_id"] != "auth_state_discom_cgrf" or len(
            body["authority_resolution"]["candidate_authorities"]
        ) >= 2


# ---------------------------------------------------------------------------
# Stage 2F-B: Independent Authority Registry & Deterministic Resolution Tests
# ---------------------------------------------------------------------------


def test_authority_resolution_varies_by_jurisdiction_for_same_water_complaint() -> None:
    cls = classify_taxonomy("No drinking water supply for 4 days.")

    # 1. Metro jurisdiction -> Metropolitan Water Supply & Sewerage Board
    j_metro = extract_jurisdiction("Ward 14 Kukatpally Hyderabad Telangana", {"location": "Ward 14, Kukatpally, Hyderabad"})
    r_metro = resolve_authority(cls, j_metro)
    assert r_metro["selected_authority_id"] == "auth_metro_water_board"

    # 2. Urban Municipality -> Municipal Corporation / Nagar Palika Water Works
    j_urban = extract_jurisdiction("Ward 14 Patna Bihar", {"location": "Ward 14, Patna"})
    r_urban = resolve_authority(cls, j_urban)
    assert r_urban["selected_authority_id"] == "auth_ulb_water_supply"

    # 3. Rural Gram Panchayat -> Gram Panchayat / Block PHED
    j_rural = extract_jurisdiction("Raghopur Gram Panchayat village Vaishali Bihar", {"location": "Raghopur Gram Panchayat, Vaishali"})
    r_rural = resolve_authority(cls, j_rural)
    assert r_rural["selected_authority_id"] == "auth_gram_panchayat_phed"

    # 4. Unknown jurisdiction does not pick Gram Panchayat ahead of Urban Municipal Sewerage/Water
    j_none = extract_jurisdiction("The sewage drain is overflowing.", {})
    r_none = resolve_authority(classify_taxonomy("The sewage drain is overflowing."), j_none)
    assert r_none["selected_authority_id"] == "auth_ulb_sewerage_sanitation"
    assert r_none["resolution_status"] == "needs_jurisdiction_clarification"


def test_authority_resolution_road_ownership_multiple_candidates_and_unverified_portal() -> None:
    cls = classify_taxonomy("There are large potholes on our road.")

    # 1. Generic road without ownership hint -> preserves multiple candidates & asks ownership clarification
    j_unknown = extract_jurisdiction("There are large potholes on our road.", {})
    r_ambig = resolve_authority(cls, j_unknown, "There are large potholes on our road.")
    assert r_ambig["resolution_status"] in {"ambiguous_multiple", "needs_jurisdiction_clarification"}
    assert r_ambig["needs_jurisdiction_clarification"] is True
    assert r_ambig["authority_confidence"] < cls["classification_confidence"]
    cand_ids = {c["authority_id"] for c in r_ambig["candidate_authorities"]}
    assert {"auth_ulb_roads", "auth_state_pwd_roads", "auth_nhai_highways"}.issubset(cand_ids)

    # 2. Colony / municipal road -> ULB Roads
    j_col = extract_jurisdiction("Deep potholes in our colony lane in Sector 4", {"location": "Sector 4, Patna"})
    r_col = resolve_authority(cls, j_col)
    assert r_col["selected_authority_id"] == "auth_ulb_roads"

    # 3. State PWD highway -> State PWD (also verifies unverified direct portal handling!)
    j_pwd = extract_jurisdiction("Large potholes on the State Highway PWD road near Gaya", {"location": "Gaya, Bihar"})
    r_pwd = resolve_authority(cls, j_pwd)
    assert r_pwd["selected_authority_id"] == "auth_state_pwd_roads"
    assert r_pwd["verification_status"] == "unverified"
    assert r_pwd["selected_authority"]["official_portal_url"] is None

    # 4. National Highway -> NHAI
    j_nh = extract_jurisdiction("Damaged pavement on National Highway NH-44", {"location": "NH-44 near Hyderabad"})
    r_nh = resolve_authority(cls, j_nh)
    assert r_nh["selected_authority_id"] == "auth_nhai_highways"


def test_invalid_authority_id_rejected_and_conflicting_jurisdiction_flagged() -> None:
    cls = classify_taxonomy("No water supply in locality.")
    j_ok = extract_jurisdiction("Ward 14 Patna Bihar", {"location": "Ward 14, Patna"})

    # Invalid authority ID must be rejected cleanly
    assert get_authority_by_id("auth_nonexistent_fake_portal") is None
    r_inv = resolve_authority(cls, j_ok, explicit_authority_id="auth_nonexistent_fake_portal")
    assert r_inv["invalid_authority_rejected"] == "auth_nonexistent_fake_portal"
    assert r_inv["selected_authority_id"] == "auth_ulb_water_supply"

    # Conflicting jurisdiction (two states in one complaint) lowers authority confidence & requests clarification
    j_conflict = extract_jurisdiction(
        "I am reporting from Patna Bihar and Kukatpally Hyderabad Telangana.",
        {"location": "Patna, Bihar / Hyderabad, Telangana"},
    )
    assert len(j_conflict["conflicts"]) >= 1
    r_conflict = resolve_authority(cls, j_conflict)
    assert r_conflict["resolution_status"] == "needs_jurisdiction_clarification"
    assert r_conflict["needs_jurisdiction_clarification"] is True
    assert r_conflict["authority_confidence"] < 0.50


# ---------------------------------------------------------------------------
# Stage 2F-C & D: AI Output Validation, Multilingual & Session Continuity
# ---------------------------------------------------------------------------


def test_ai_pipeline_rejects_invalid_taxonomy_id_and_invented_urls(
    client: Any,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def _mock_rogue_llm(*_args: Any, **_kwargs: Any) -> dict[str, Any]:
        return {
            "detected_language": "en-IN",
            "user_transcript_local": "Exposed live electrical wires hanging near Ward 14 Patna.",
            "user_transcript_en": "Exposed live electrical wires hanging near Ward 14 Patna.",
            "category_id": "cat_invented_bogus_category",
            "department_id": "dept_general_legal",
            "confidence": 0.99,
            "classification_confidence": 0.99,
            "needs_disambiguation": False,
            "custom_routing": {
                "authority_name": "Fake Private Portal",
                "portal_name": "Fake Portal",
                "portal_url": "https://fake-scam-portal.example.com/",
                "applicable_laws": [],
            },
            "extracted_fields": {"location": "Ward 14, Patna"},
            "reply_local": "Help is on the way.",
            "reply_en": "Help is on the way.",
            "ready_to_draft": True,
        }

    monkeypatch.setattr(extractor, "_try_llm_agent_turn", _mock_rogue_llm)
    res = client.post(
        "/api/agent/turn",
        json={
            "text": "My name is Mukesh, aged 35. Exposed live electrical wires hanging near Ward 14 Patna for 2 days.",
            "language": "auto",
            "history": [],
            "known_facts": {},
            "force_draft": True,
        },
    )
    assert res.status_code == 200
    body = res.json()
    # Invalid category_id & fake URL rejected; reconciled to verified electrical safety + registry URL
    assert body["classification"]["category_id"] == "cat_electricity_safety_infra"
    assert get_category_by_id(body["classification"]["category_id"]) is not None
    assert "fake-scam-portal" not in str(body)
    assert is_verified_portal_url(body["portal_kit"]["portal_url"])


@pytest.mark.parametrize(
    ("text", "expected_lang", "expected_cat_prefix"),
    [
        ("Our electricity has been unavailable since yesterday.", "en-IN", "cat_electricity"),
        ("हमारे मोहल्ले में तीन दिन से पीने का पानी नहीं आ रहा है।", "hi-IN", "cat_water_supply_shortage"),
        ("మా కాలనీలో నిన్నటి నుండి కరెంట్ రావడం లేదు.", "te-IN", "cat_electricity_supply"),
        ("எங்கள் தெருவில் குடிநீர் வரவில்லை.", "ta-IN", "cat_water_supply_shortage"),
        ("Hamare ghar ke bahar kachra 2 hafte se nahi utha hai.", "hi-IN", "cat_solid_waste_collection"),
    ],
)
def test_multilingual_transcript_preservation_and_classification(
    client: Any,
    text: str,
    expected_lang: str,
    expected_cat_prefix: str,
) -> None:
    res = client.post("/api/agent/turn", json={"text": text, "language": "auto", "history": [], "known_facts": {}})
    assert res.status_code == 200
    body = res.json()
    assert body["user_transcript_local"] == text
    assert body["detected_language"] == expected_lang
    assert body["classification"]["category_id"].startswith(expected_cat_prefix)


def test_phase2_taxonomy_authorities_endpoints_and_pdf_verification_markers(client: Any) -> None:
    health = client.get("/api/health").json()
    assert health["departments_loaded"] == 12
    assert health["statutes_loaded"] == 11
    assert health["taxonomy_categories_loaded"] == len(CATEGORIES)
    assert health["taxonomy_domains_loaded"] == len(DOMAINS)
    assert health["authorities_loaded"] == len(list_authorities())

    tax_res = client.get("/api/taxonomy")
    assert tax_res.status_code == 200
    assert len(tax_res.json()["categories"]) == len(CATEGORIES)

    auth_res = client.get("/api/authorities", params={"category_id": "cat_road_maintenance"})
    assert auth_res.status_code == 200
    road_auth_ids = {a["authority_id"] for a in auth_res.json()}
    assert {"auth_ulb_roads", "auth_state_pwd_roads", "auth_nhai_highways"}.issubset(road_auth_ids)

    # Analyze an unverified-portal route (State PWD highway) and generate PDF
    ana = client.post(
        "/api/analyze",
        json={
            "text": "My name is Rajesh Kumar. Large potholes on the State Highway PWD road near Gaya for 20 days.",
            "language": "auto",
            "skipClarify": True,
        },
    )
    assert ana.status_code == 200
    a_body = ana.json()
    assert a_body["classification"]["category_id"] == "cat_road_maintenance"
    assert a_body["authority_resolution"]["selected_authority_id"] == "auth_state_pwd_roads"
    assert a_body["authority_resolution"]["verification_status"] == "unverified"
    assert a_body["portal_kit"]["portal_url"] is None
    assert "NOT submitted" in a_body["portal_kit"]["draft_disclaimer"] or "not lodged" in " ".join(
        a_body["portal_kit"]["submission_instructions"]
    ).lower()

    pdf_res = client.post(
        "/api/generate-pdf",
        json={
            "pdf_template": a_body["formal_complaint"]["template"],
            "addressee": a_body["formal_complaint"]["addressee"],
            "department_name": a_body["formal_complaint"]["department_name"],
            "portal": a_body["portal_kit"]["target_portal"],
            "complainant_name": "Rajesh Kumar",
            "location": "Gaya, Bihar",
            "duration": "20 days",
            "subject": a_body["formal_complaint"]["subject"],
            "narrative": a_body["formal_complaint"]["statement_of_facts"],
            "relief_sought": a_body["formal_complaint"]["relief_sought"],
            "escalation_authority": a_body["department"]["escalation_authority"],
            "statutes": a_body["verified_statutes"],
            "details": a_body["formal_complaint"]["details"],
            "attachments": a_body["formal_complaint"]["attachments"],
            "complaint_domain": a_body["classification"]["domain_name"],
            "complaint_category": a_body["classification"]["category_name"],
            "complaint_issue_type": a_body["classification"]["issue_type_name"],
            "jurisdiction": a_body["jurisdiction"],
            "authority_resolution": a_body["authority_resolution"],
            "verification_status": a_body["authority_resolution"]["verification_status"],
            "portal_url": a_body["portal_kit"]["portal_url"],
            "submission_instructions": a_body["portal_kit"]["submission_instructions"],
            "draft_disclaimer": a_body["portal_kit"]["draft_disclaimer"],
        },
    )
    assert pdf_res.status_code == 200
    assert pdf_res.content.startswith(b"%PDF-")
    assert len(pdf_res.content) > 1200
