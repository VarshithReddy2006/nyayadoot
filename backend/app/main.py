"""NyayaDoot FastAPI entrypoint — serves API endpoints and built frontend on port 3000."""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from .extractor import LANGUAGE_PROMPTS, analyze_grievance
from .kb import DEPARTMENTS, STATUTES
from .pdf_gen import build_petition_pdf

app = FastAPI(title="NyayaDoot API", version="0.2.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

DEMO_PRESETS = [
    {
        "id": "widow_pension",
        "title": "Widow Pension Delay (Hindi/Hinglish)",
        "language": "hi-IN",
        "text": (
            "Mera naam Kamla Devi hai. Main Ward 14, Patna se bol rahi hoon. "
            "Meri vidhwa pension 5 months se band hai, e-KYC bhi karwaya tha lekin "
            "bank mein paisa nahi aaya. ₹3000 pending hai, please madad karein."
        ),
    },
    {
        "id": "civic_water",
        "title": "Civic Water Leak (English/Indian)",
        "language": "en-IN",
        "text": (
            "My name is Ramesh Kumar from Ward 8, Secunderabad. The main drinking water pipe "
            "has been leaking for 3 weeks and dirty drain water is mixing into our tap supply."
        ),
    },
]


class AnalyzeRequest(BaseModel):
    text: str = Field(..., min_length=1)
    language: str = Field(default="en-IN")
    complainant_name: str | None = None
    location: str | None = None
    duration: str | None = None


class PdfRequest(BaseModel):
    department_name: str
    portal: str
    complainant_name: str = "Citizen Applicant"
    location: str = "Not specified"
    duration: str = "Ongoing"
    amount: str = "N/A"
    subject: str
    narrative: str
    escalation_authority: str = "Appellate Authority"
    statutes: list[dict[str, Any]] = Field(default_factory=list)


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
            else "API key not set — running in local verified KB mode (no key required)"
        ),
        "departments_loaded": len(DEPARTMENTS),
        "statutes_loaded": len(STATUTES),
    }


@app.get("/api/languages")
def languages() -> list[dict[str, str]]:
    return [{"code": code, "label": cfg["label"]} for code, cfg in LANGUAGE_PROMPTS.items()]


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
    )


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
