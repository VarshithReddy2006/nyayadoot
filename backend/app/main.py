"""NyayaDoot FastAPI entrypoint — serves API endpoints and built frontend on port 3000."""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any

from fastapi import FastAPI, File, Form, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from .extractor import (
    LANGUAGE_PROMPTS,
    analyze_grievance,
    synthesize_speech_bytes,
    transcribe_audio_bytes,
)
from .kb import DEPARTMENTS, STATUTES
from .pdf_gen import build_petition_pdf

app = FastAPI(title="NyayaDoot API", version="0.3.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

DEMO_PRESETS = [
    {
        "id": "widow_pension",
        "title": "Widow Pension Delay (Hindi)",
        "language": "hi-IN",
        "text": (
            "Mera naam Kamla Devi hai. Main Ward 14, Patna se bol rahi hoon. "
            "Meri vidhwa pension 5 months se band hai, e-KYC bhi karwaya tha lekin "
            "bank mein paisa nahi aaya. ₹3000 pending hai, please madad karein."
        ),
    },
    {
        "id": "cyber_scam",
        "title": "UPI Fraud / Scam 1930 (English)",
        "language": "en-IN",
        "text": (
            "My name is Rohit Verma from Lucknow. Today at 2:15 PM someone called pretending "
            "to be bank KYC agent, sent a phishing OTP link, and ₹18,500 was stolen from my UPI. "
            "UTR number is 531209871234."
        ),
    },
    {
        "id": "rbi_bank",
        "title": "RBI Bank / UPI Failure (English)",
        "language": "en-IN",
        "text": (
            "My name is Neha Gupta from Pune. ₹12,000 was deducted from my SBI account during a "
            "failed UPI transaction on 10 October 2026, UTR 429817263544. I complained to SBI "
            "on 12 October 2026 and 35 days have passed with no refund."
        ),
    },
    {
        "id": "police_fir",
        "title": "Police Refused FIR (Hindi/Hinglish)",
        "language": "hi-IN",
        "text": (
            "Mera naam Rajesh Yadav hai, Gorakhpur se. 20 November ko meri bike chori hui thi, "
            "lekin Kotwali police station thana ne meri FIR likhne se mana kar diya."
        ),
    },
    {
        "id": "pds_ration",
        "title": "Ration Card / Dealer Issue (Hindi)",
        "language": "hi-IN",
        "text": (
            "Main Sunita Devi, Gaya se bol rahi hoon. Hamara ration dealer kotedar 2 months se "
            "PHH ration card par anaj nahi de raha aur jyada paise maang raha hai."
        ),
    },
    {
        "id": "ambiguous_upi",
        "title": "Ambiguous UPI Deduction (Tests Tap Cards)",
        "language": "en-IN",
        "text": "My money ₹8,000 got deducted through UPI yesterday and nobody is helping me get it back.",
    },
]


class AnalyzeRequest(BaseModel):
    text: str = Field(..., min_length=1)
    language: str = Field(default="en-IN")
    complainant_name: str | None = None
    location: str | None = None
    duration: str | None = None
    selected_department_id: str | None = None
    field_values: dict[str, str] | None = None
    skipClarify: bool = False


class TtsRequest(BaseModel):
    text: str = Field(..., min_length=1)
    language: str = Field(default="hi-IN")


class PdfRequest(BaseModel):
    pdf_template: str = "generic"
    addressee: str = "The Grievance Redressal Officer"
    department_name: str
    portal: str
    complainant_name: str = "Citizen Applicant"
    location: str = "Not specified"
    duration: str = "Not specified"
    amount: str = "N/A"
    subject: str
    narrative: str
    relief_sought: str | None = None
    escalation_authority: str = "Appellate Authority"
    statutes: list[dict[str, Any]] = Field(default_factory=list)
    details: dict[str, Any] = Field(default_factory=dict)
    attachments: list[str] = Field(default_factory=list)
    urgent_banner: dict[str, Any] | None = None


@app.get("/api/health")
def health() -> dict[str, Any]:
    has_key = any(bool(os.getenv(k)) for k in ("OPENAI_API_KEY", "GEMINI_API_KEY", "SARVAM_API_KEY"))
    return {
        "status": "ok",
        "app": "NyayaDoot",
        "mode": "cloud-ai-enhanced" if has_key else "local-verified-kb",
        "key_configured": has_key,
        "key_message": (
            "Cloud AI key detected"
            if has_key
            else "Local verified KB mode (zero keys required)"
        ),
        "departments_loaded": len(DEPARTMENTS),
        "statutes_loaded": len(STATUTES),
    }


@app.get("/api/languages")
def languages() -> list[dict[str, str]]:
    return [
        {
            "code": code,
            "label": cfg["label"],
            "welcome_voice": cfg["welcome_voice"],
        }
        for code, cfg in LANGUAGE_PROMPTS.items()
    ]


@app.get("/api/departments")
def departments() -> list[dict[str, Any]]:
    return DEPARTMENTS


@app.get("/api/presets")
def presets() -> list[dict[str, str]]:
    return DEMO_PRESETS


@app.post("/api/analyze")
def analyze(req: AnalyzeRequest) -> dict[str, Any]:
    return analyze_grievance(
        text=req.text,
        language=req.language,
        complainant_name=req.complainant_name,
        location=req.location,
        duration=req.duration,
        selected_department_id=req.selected_department_id,
        field_values=req.field_values,
    )


@app.post("/api/transcribe")
async def transcribe(
    audio: UploadFile = File(...),
    language: str = Form("hi-IN"),
) -> dict[str, Any]:
    audio_bytes = await audio.read()
    return transcribe_audio_bytes(
        audio_bytes=audio_bytes,
        filename=audio.filename or "recording.webm",
        content_type=audio.content_type or "audio/webm",
        language=language,
    )


@app.post("/api/tts")
def tts(req: TtsRequest) -> Response:
    result = synthesize_speech_bytes(text=req.text, language=req.language)
    if result is None:
        return JSONResponse(
            content={"available": False, "message": "Using browser speechSynthesis fallback"},
            status_code=200,
        )
    audio_bytes, media_type = result
    return Response(content=audio_bytes, media_type=media_type)


@app.post("/api/generate-pdf")
def generate_pdf(req: PdfRequest) -> Response:
    pdf_bytes = build_petition_pdf(req.model_dump())
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": 'attachment; filename="NyayaDoot_Petition.pdf"'},
    )


STATIC_DIR = Path(__file__).resolve().parents[2] / "static"
if STATIC_DIR.exists():
    assets_dir = STATIC_DIR / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")

    @app.get("/{full_path:path}")
    def serve_spa(full_path: str) -> FileResponse:
        candidate = STATIC_DIR / full_path
        if full_path and candidate.exists() and candidate.is_file():
            return FileResponse(candidate)
        return FileResponse(STATIC_DIR / "index.html")
