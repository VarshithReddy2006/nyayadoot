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


def test_agent_turn_sarvam_audio_lid_llm_and_tts(
    client: Any,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("SARVAM_API_KEY", "fake-sarvam-key")
    # Even when GEMINI_API_KEY is also present, Sarvam handles STT + smart LLM by default
    monkeypatch.setenv("GEMINI_API_KEY", "fake-gemini-key")

    health = client.get("/api/health").json()
    assert health["sarvam_configured"] is True
    assert health["active_llm_provider"] == "sarvam"
    assert health["active_stt_provider"] == "sarvam"

    class _FakeResp:
        def __init__(self, body: dict[str, Any]) -> None:
            self._raw = json.dumps(body).encode("utf-8")

        def read(self) -> bytes:
            return self._raw

        def __enter__(self) -> "_FakeResp":
            return self

        def __exit__(self, *args: Any) -> None:
            return None

    called_urls: list[str] = []

    def _fake_urlopen(req: Any, timeout: int = 15) -> _FakeResp:
        url = req.full_url
        called_urls.append(url)
        assert req.get_header("Api-subscription-key") == "fake-sarvam-key"
        if url.endswith("/speech-to-text"):
            body_bytes = req.data or b""
            assert b"saaras:v4" in body_bytes
            assert b"unknown" in body_bytes
            return _FakeResp(
                {
                    "transcript": "எங்கள் தெருவில் குடிநீர் வரவில்லை 2 weeks ஆகிறது",
                    "language_code": "ta-IN",
                    "language_probability": 0.97,
                }
            )
        if url.endswith("/v1/chat/completions"):
            payload = json.loads((req.data or b"{}").decode("utf-8"))
            assert payload["model"] == "sarvam-105b"
            return _FakeResp(
                {
                    "choices": [
                        {
                            "message": {
                                "content": "<think>Detecting Tamil water grievance</think>\n"
                                + json.dumps(
                                    {
                                        "detected_language": "ta-IN",
                                        "user_transcript_local": "எங்கள் தெருவில் குடிநீர் வரவில்லை 2 weeks ஆகிறது",
                                        "user_transcript_en": "Drinking water has not come to our street for 2 weeks",
                                        "department_id": "dept_municipal_water",
                                        "confidence": 0.95,
                                        "needs_disambiguation": False,
                                        "alternate_department_ids": [],
                                        "extracted_fields": {"duration": "2 weeks"},
                                        "reply_local": "உங்கள் குடிநீர் பிரச்சனை புரிகிறது. உங்கள் முழுப் பெயர் என்ன?",
                                        "reply_en": "I understand your drinking water issue. What is your full name?",
                                        "ready_to_draft": False,
                                    }
                                )
                            }
                        }
                    ]
                }
            )
        if url.endswith("/text-to-speech"):
            payload = json.loads((req.data or b"{}").decode("utf-8"))
            assert payload["target_language_code"] == "ta-IN"
            assert payload["model"] == "bulbul:v4-flash"
            return _FakeResp({"audios": ["UklGRiQAAABXQVZF"]})
        raise AssertionError(f"Unexpected URL called: {url}")

    monkeypatch.setattr(extractor.urllib.request, "urlopen", _fake_urlopen)

    audio_bytes = b"RIFF" + (b"\x00" * 600)
    res = client.post(
        "/api/agent/turn",
        data={"language": "auto", "history": "[]", "known_facts": "{}"},
        files={"audio": ("voice.webm", io.BytesIO(audio_bytes), "audio/webm")},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["analysis_engine"] == "sarvam"
    assert data["stt_engine"] == "sarvam"
    assert data["detected_language"] == "ta-IN"
    assert data["department"]["id"] == "dept_municipal_water"
    assert any(x["key"] == "duration" for x in data["newly_extracted"])
    assert "பெயர்" in data["reply_local"]
    assert any(u.endswith("/speech-to-text") for u in called_urls)
    assert any(u.endswith("/v1/chat/completions") for u in called_urls)

    tts_res = client.post("/api/tts", json={"text": data["reply_local"], "language": "ta-IN"})
    assert tts_res.status_code == 200
    assert tts_res.headers["content-type"] == "audio/wav"
    assert tts_res.content.startswith(b"RIFF")


def test_agent_turn_sarvam_text_lid_recognizes_language_and_replies_smartly(
    client: Any,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("SARVAM_API_KEY", "fake-sarvam-key")

    class _FakeResp:
        def __init__(self, body: dict[str, Any]) -> None:
            self._raw = json.dumps(body).encode("utf-8")

        def read(self) -> bytes:
            return self._raw

        def __enter__(self) -> "_FakeResp":
            return self

        def __exit__(self, *args: Any) -> None:
            return None

    seen_endpoints: list[str] = []

    def _fake_urlopen(req: Any, timeout: int = 15) -> _FakeResp:
        url = req.full_url
        seen_endpoints.append(url)
        if url.endswith("/text-lid"):
            return _FakeResp({"request_id": "req-1", "language_code": "mr-IN", "script_code": "Latn"})
        if url.endswith("/v1/chat/completions"):
            return _FakeResp(
                {
                    "choices": [
                        {
                            "message": {
                                "content": json.dumps(
                                    {
                                        "detected_language": "mr-IN",
                                        "user_transcript_local": "Majhi vidhwa pension 4 mahine pasun band aahe",
                                        "user_transcript_en": "My widow pension has been stopped for 4 months",
                                        "department_id": "dept_social_welfare",
                                        "confidence": 0.93,
                                        "needs_disambiguation": False,
                                        "alternate_department_ids": [],
                                        "extracted_fields": {"duration": "4 months"},
                                        "reply_local": "तुमची पेन्शन अडचण मला समजली आहे. तुमचे पूर्ण नाव सांगाल का?",
                                        "reply_en": "I understand your pension issue. Could you share your full name?",
                                        "ready_to_draft": False,
                                    }
                                )
                            }
                        }
                    ]
                }
            )
        raise AssertionError(f"Unexpected URL called: {url}")

    monkeypatch.setattr(extractor.urllib.request, "urlopen", _fake_urlopen)

    res = client.post(
        "/api/agent/turn",
        json={
            "text": "Majhi vidhwa pension 4 mahine pasun band aahe",
            "language": "auto",
            "history": [],
            "known_facts": {},
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["analysis_engine"] == "sarvam"
    assert data["detected_language"] == "mr-IN"
    assert data["department"]["id"] == "dept_social_welfare"
    assert "तुमचे पूर्ण नाव" in data["reply_local"]
    assert any(u.endswith("/text-lid") for u in seen_endpoints)
    assert any(u.endswith("/v1/chat/completions") for u in seen_endpoints)


def test_welcome_history_never_corrupts_age_and_vod_duration_regressions(client: Any) -> None:
    # 1. Welcome message containing the word "language" must NOT match "age" in slot extraction,
    #    "3 days" duration must NOT fabricate a random transaction date, and "VOD No. 14" -> "Ward No. 14".
    res = client.post(
        "/api/agent/turn",
        json={
            "text": "Mere locality mein paani nahi aa raha hai 3 days se, VOD No. 14 mein complaint lodge karna hai",
            "language": "auto",
            "history": [
                {
                    "role": "agent",
                    "text_local": "नमस्ते! मैं न्यायदूत हूँ।",
                    "text_en": "Hello! I am NyayaDoot. Tell me what problem you're facing in any Indian language.",
                }
            ],
            "known_facts": {},
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["department"]["id"] == "dept_municipal_water"
    assert "age" not in data["known_facts"]
    assert "incident_date" not in data["known_facts"]
    assert data["known_facts"]["duration"] == "3 days"
    assert data["known_facts"]["location"] == "Ward No. 14"
    assert extractor._strip_field_filler_local("age", "mere locality mein paani nahi aa raha hai") == ""


def test_name_filler_stripping_and_ward_name_extraction(
    client: Any,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    assert extractor._strip_field_filler_local("complainant_name", "my name is Mukesh") == "Mukesh"
    assert extractor._strip_field_filler_local("complainant_name", "Yes, my name is mukesh") == "Mukesh"
    assert extractor._strip_field_filler_local("complainant_name", "माई नेम इज़ मुकेश") == "मुकेश"
    assert extractor._strip_field_filler_local("location", "Ward 14") == "Ward 14"
    assert extractor._strip_field_filler_local("location", "My ward is Kukatpally Ward 14") == "Kukatpally Ward 14"
    assert extractor._extract_location("Water problem in Ward No. 14, Kukatpally") == "Ward No. 14, Kukatpally"
    assert extractor._extract_location("Banjara Hills ward mein paani nahi aa raha") == "Banjara Hills Ward"
    assert extractor._extract_location("word number 14") == "Ward No. 14"

    # Even if an LLM echoes "my name is Mukesh" in extracted_fields, run_agent_turn sanitizes it to "Mukesh"
    monkeypatch.setenv("SARVAM_API_KEY", "fake-sarvam-key")

    class _FakeResp:
        def __init__(self, body: dict[str, Any]) -> None:
            self._raw = json.dumps(body).encode("utf-8")

        def read(self) -> bytes:
            return self._raw

        def __enter__(self) -> "_FakeResp":
            return self

        def __exit__(self, *args: Any) -> None:
            return None

    def _fake_urlopen(req: Any, timeout: int = 15) -> _FakeResp:
        if req.full_url.endswith("/text-lid"):
            return _FakeResp({"language_code": "en-IN", "script_code": "Latn"})
        if req.full_url.endswith("/v1/chat/completions"):
            return _FakeResp(
                {
                    "choices": [
                        {
                            "message": {
                                "content": json.dumps(
                                    {
                                        "detected_language": "hi-IN",
                                        "user_transcript_local": "My name is Mukesh",
                                        "user_transcript_en": "My name is Mukesh",
                                        "department_id": "dept_municipal_water",
                                        "confidence": 0.9,
                                        "needs_disambiguation": False,
                                        "alternate_department_ids": [],
                                        "extracted_fields": {"complainant_name": "my name is mukesh"},
                                        "reply_local": "धन्यवाद मुकेश जी। कृपया अपनी उम्र बताएं।",
                                        "reply_en": "Thank you Mukesh. Please share your age.",
                                        "ready_to_draft": False,
                                    }
                                )
                            }
                        }
                    ]
                }
            )
        raise AssertionError(f"Unexpected URL: {req.full_url}")

    monkeypatch.setattr(extractor.urllib.request, "urlopen", _fake_urlopen)

    res = client.post(
        "/api/agent/turn",
        json={
            "text": "My name is Mukesh",
            "language": "auto",
            "history": [
                {"role": "user", "text_local": "Mere ghar paani nahi aa raha"},
                {"role": "agent", "text_local": "What is your name?", "text_en": "What is your name?"},
            ],
            "known_facts": {},
            "selected_department_id": "dept_municipal_water",
        },
    )
    assert res.status_code == 200
    assert res.json()["known_facts"]["complainant_name"] == "Mukesh"
