"""API endpoint and multi-turn conversational agent tests for NyayaDoot."""

from __future__ import annotations

import io
import json
from typing import Any

import pytest

from backend.app import extractor


def test_health_and_metadata_zero_key(client: Any) -> None:
    health = client.get("/api/health")
    assert health.status_code == 200
    data = health.json()
    assert data["status"] == "ok"
    assert data["mode"] == "local-verified-kb"
    assert data["key_configured"] is False
    assert data["departments_loaded"] == 12
    assert data["statutes_loaded"] == 11

    langs = client.get("/api/languages")
    assert langs.status_code == 200
    assert len(langs.json()) >= 12

    presets = client.get("/api/presets")
    assert presets.status_code == 200
    assert len(presets.json()) >= 6

    depts = client.get("/api/departments")
    assert depts.status_code == 200
    dept_list = depts.json()
    assert len(dept_list) == 12
    for dept in dept_list:
        assert isinstance(dept.get("helpline"), dict)
        assert dept["helpline"].get("number")
        assert dept["helpline"].get("label")


@pytest.mark.parametrize(
    ("expected_dept", "sample_text"),
    [
        ("dept_social_welfare", "Meri vidhwa pension 5 months se band hai Ward 14 Patna se."),
        ("dept_municipal_water", "Our street drinking water pipeline is leaking and drain sewer is blocked."),
        ("dept_electricity", "Hamara bijli meter aur transformer jal gaya hai DISCOM bill bhi galat hai."),
        ("dept_consumer", "Amazon delivered a defective product and company refused warranty refund."),
        ("dept_rti_general", "I want to file an RTI right to information application to the PIO for official record."),
        ("dept_rbi_banking", "Failed UPI transaction at SBI UTR 429817263544 and 35 days passed without RBI Ombudsman resolution."),
        ("dept_cyber_crime", "Fake KYC agent called me, sent phishing OTP link and stole ₹18,500 cyber fraud scam 1930."),
        ("dept_pds_ration", "Hamara ration card dealer kotedar 2 months se anaj nahi de raha NFSA PHH."),
        ("dept_mgnrega_labour", "MGNREGA job card unpaid wages for 22 days work under Gram Panchayat."),
        ("dept_police_fir", "Kotwali police station thana SHO refused to register my FIR under BNSS 173."),
        ("dept_health_pmjay", "Empanelled hospital denied cashless Ayushman Bharat PM-JAY treatment and overcharged me."),
        ("dept_edistrict_rtps", "My caste certificate application under State RTPS e-District is pending past 45 days."),
    ],
)
def test_analyze_classifies_all_12_departments(client: Any, expected_dept: str, sample_text: str) -> None:
    res = client.post(
        "/api/analyze",
        json={"text": sample_text, "language": "auto"},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["needs_retry"] is False
    assert body["department"]["id"] == expected_dept
    assert body["portal_kit"]["helpline"]["number"] == body["department"]["helpline"]["number"]
    assert body["detected_language"]
    assert body["spoken_summary_en"]


def test_analyze_age_clarification_skip_and_disambiguation(client: Any) -> None:
    amb = client.post(
        "/api/analyze",
        json={
            "text": "My money ₹8,000 got deducted through UPI yesterday and nobody is helping.",
            "language": "auto",
        },
    )
    assert amb.status_code == 200
    amb_data = amb.json()
    assert amb_data["needs_disambiguation"] is True
    assert len(amb_data["candidate_departments"]) >= 2

    res = client.post(
        "/api/analyze",
        json={
            "text": "Mera naam Kamla Devi hai, age 54 years, Ward 14 Patna. Widow pension 5 months se band hai.",
            "language": "auto",
            "field_values": {"age": "54", "pension_id": "NSAP-BR-8821"},
            "skipClarify": True,
            "wispr_flow_mode": True,
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["clarifying_questions"] == []
    assert data["extracted_facts"]["age"] == "54"
    assert "aged 54 years" in data["formal_complaint"]["statement_of_facts"]
    assert "NSAP-BR-8821" in data["formal_complaint"]["statement_of_facts"]
    assert data["wispr_flow_mode"] is True
    assert data["stt_source"] == "wispr_flow_dictation"


def test_extract_field_and_voice_edit_including_age(client: Any) -> None:
    ext = client.post(
        "/api/extract-field",
        json={"field_key": "age", "spoken_answer": "मेरी उम्र 62 साल है", "language": "hi-IN"},
    )
    assert ext.status_code == 200
    assert ext.json()["value"] == "62"

    edit_res = client.post(
        "/api/voice-edit",
        json={
            "command": "Change age to 58",
            "text": "Mera naam Kamla Devi hai, Ward 14 Patna, widow pension 5 months se band hai.",
            "language": "hi-IN",
            "field_values": {"complainant_name": "Kamla Devi", "age": "54"},
        },
    )
    assert edit_res.status_code == 200
    payload = edit_res.json()
    assert payload["voice_edit"] == {"matched": True, "updated_field": "age", "updated_value": "58"}
    assert payload["extracted_facts"]["age"] == "58"


def test_agent_turn_multiturn_tenglish_slot_filling_and_force_draft(client: Any) -> None:
    # Turn 1: Code-mixed Tenglish triggers auto te-IN + asks first missing field (complainant_name)
    t1 = client.post(
        "/api/agent/turn",
        json={"text": "Naaku water supply problem undi.", "language": "auto", "history": [], "known_facts": {}},
    )
    assert t1.status_code == 200
    d1 = t1.json()
    assert d1["detected_language"] == "te-IN"
    assert "Telugu" in d1["detected_language_label"]
    assert d1["department"]["id"] == "dept_municipal_water"
    assert d1["department"]["helpline"]["number"] == "155304"
    assert d1["ready_to_draft"] is False
    assert d1["reply_local"]
    assert d1["reply_en"]

    history = [
        {"role": "user", "text_local": "Naaku water supply problem undi."},
        {"role": "agent", "text_local": d1["reply_local"], "text_en": d1["reply_en"]},
    ]

    # Turn 2: Short name reply preserves Telugu language + extracts complainant_name
    t2 = client.post(
        "/api/agent/turn",
        json={
            "text": "Ramesh Kumar",
            "language": "auto",
            "history": history,
            "known_facts": d1["known_facts"],
            "selected_department_id": d1["department"]["id"],
        },
    )
    assert t2.status_code == 200
    d2 = t2.json()
    assert d2["detected_language"] == "te-IN"
    assert d2["known_facts"]["complainant_name"] == "Ramesh Kumar"
    assert any(item["key"] == "complainant_name" for item in d2["newly_extracted"])
    assert d2["ready_to_draft"] is False

    history.extend(
        [
            {"role": "user", "text_local": "Ramesh Kumar"},
            {"role": "agent", "text_local": d2["reply_local"], "text_en": d2["reply_en"]},
        ]
    )

    # Turn 3: Multipart form upload with force_draft=true finishes drafting immediately
    t3 = client.post(
        "/api/agent/turn",
        data={
            "text": "Age 48, Ward 8 Secunderabad, 3 weeks",
            "language": "te-IN",
            "history": json.dumps(history),
            "known_facts": json.dumps(d2["known_facts"]),
            "selected_department_id": d2["department"]["id"],
            "force_draft": "true",
        },
    )
    assert t3.status_code == 200
    d3 = t3.json()
    assert d3["ready_to_draft"] is True
    assert d3["known_facts"]["age"] == "48"
    assert d3["spoken_summary"]
    assert d3["spoken_summary_en"]
    assert d3["formal_complaint"]["statement_of_facts"]
    assert d3["portal_kit"]["helpline"]["number"] == "155304"
    assert len(d3["verified_statutes"]) >= 1


def test_agent_turn_empty_audio_zero_key_graceful_and_tts_fallback(client: Any) -> None:
    empty_audio = client.post(
        "/api/agent/turn",
        data={"language": "auto", "history": "[]", "known_facts": "{}"},
        files={"audio": ("turn.webm", io.BytesIO(b"tiny"), "audio/webm")},
    )
    assert empty_audio.status_code == 200
    assert empty_audio.json()["needs_retry"] is True
    assert empty_audio.json()["ready_to_draft"] is False

    tts_res = client.post("/api/tts", json={"text": "నమస్కారం", "language": "te-IN"})
    assert tts_res.status_code == 200
    assert tts_res.json()["available"] is False


def test_agent_turn_gemini_multimodal_audio_single_call(
    client: Any,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("GEMINI_API_KEY", "fake-gemini-key")

    class _FakeResp:
        def __init__(self, body: dict[str, Any]) -> None:
            self._raw = json.dumps(body).encode("utf-8")

        def read(self) -> bytes:
            return self._raw

        def __enter__(self) -> "_FakeResp":
            return self

        def __exit__(self, *args: Any) -> None:
            return None

    fake_gemini_payload = {
        "candidates": [
            {
                "content": {
                    "parts": [
                        {
                            "text": json.dumps(
                                {
                                    "detected_language": "te-IN",
                                    "user_transcript_local": "మా వీధిలో తాగునీరు రావడం లేదు",
                                    "user_transcript_en": "Drinking water is not coming in our street",
                                    "department_id": "dept_municipal_water",
                                    "confidence": 0.92,
                                    "needs_disambiguation": False,
                                    "alternate_department_ids": [],
                                    "extracted_fields": {"duration": "2 weeks"},
                                    "reply_local": "మీ సమస్య అర్థమైంది. మీ పూర్తి పేరు చెప్పగలరా?",
                                    "reply_en": "I understand your water issue. Could you share your full name?",
                                    "ready_to_draft": False,
                                }
                            )
                        }
                    ]
                }
            }
        ]
    }
    monkeypatch.setattr(
        extractor.urllib.request,
        "urlopen",
        lambda req, timeout=18: _FakeResp(fake_gemini_payload),
    )

    audio_bytes = b"RIFF" + (b"\x00" * 600)
    res = client.post(
        "/api/agent/turn",
        data={"language": "auto", "history": "[]", "known_facts": "{}"},
        files={"audio": ("voice.webm", io.BytesIO(audio_bytes), "audio/webm")},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["analysis_engine"] == "gemini-multimodal"
    assert data["detected_language"] == "te-IN"
    assert data["user_transcript_local"] == "మా వీధిలో తాగునీరు రావడం లేదు"
    assert data["department"]["id"] == "dept_municipal_water"
    assert any(x["key"] == "duration" for x in data["newly_extracted"])
