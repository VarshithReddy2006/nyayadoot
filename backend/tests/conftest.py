"""Shared pytest fixtures for NyayaDoot backend tests."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from backend.app import extractor
from backend.app.main import app


@pytest.fixture(autouse=True)
def zero_key_env(monkeypatch: pytest.MonkeyPatch) -> None:
    """Guarantee deterministic zero-key test isolation even if a developer .env exists."""
    for key in (
        "GROQ_API_KEY",
        "GEMINI_API_KEY",
        "OPENAI_API_KEY",
        "SARVAM_API_KEY",
        "SARVAM_MODEL",
        "SARVAM_STT_MODEL",
        "SARVAM_STT_MODE",
        "SARVAM_TTS_MODEL",
        "SARVAM_TTS_SPEAKER",
        "LLM_PROVIDER",
    ):
        monkeypatch.delenv(key, raising=False)
    extractor._GEMINI_COOLDOWN_UNTIL = 0.0


@pytest.fixture()
def client() -> TestClient:
    return TestClient(app)
