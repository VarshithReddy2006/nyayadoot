# NyayaDoot (न्यायदूत) — Zero-Login Voice Civic & Legal Grievance Drafter

> **Team Vaak** · Scaler × Wispr Flow **"India Runs on Voice"** Hackathon (Round 2)  
> **Theme:** Public Infrastructure & Civic Services (Extension of Round 1 Idea)

NyayaDoot helps non-literate, semi-literate, and vernacular-speaking Indian citizens turn natural spoken problems (in Hindi, Bhojpuri, Telugu, Bengali, Marathi, or Indian English) into **department-specific formal legal complaints, RTI Form-A applications, and portal copy-paste kits**—grounded strictly in verified Indian statutes with zero login barriers.

- See [**ROADMAP.md**](ROADMAP.md) for the verified baseline and what is **Planned** for Round 2 completion and the Round 3 Finale.
- See [**frontend/README.md**](frontend/README.md) for the Voice Orb UI, VAD silence loop, Speech/TTS fallback behavior, and Vite dev setup.

---

## Quick Start (One Command — Zero API Keys Required)

```bash
docker compose up --build
```

Then open **[http://localhost:3000](http://localhost:3000)** in your browser.

- **Zero secret keys required:** Starts and runs end-to-end out of the box in `local-verified-kb` mode using `data/kb_departments.json`, `data/kb_statutes.json`, ReportLab PDF templates, and browser Web Speech APIs (`SpeechRecognition` & `speechSynthesis`).
- **Optional Cloud AI keys:** Copy `.env.example` to `.env` and set `GEMINI_API_KEY`, `OPENAI_API_KEY`, and/or `SARVAM_API_KEY` to unlock `cloud-ai-enhanced` extraction, server-side `/api/transcribe` STT, and `/api/tts` vernacular voices.

---

## 12 Covered Civic & Legal Departments

| # | Department / Situation | Official Portal | Verified Legal Basis |
|---|---|---|---|
| 1 | **Pension & Welfare Schemes** (`dept_social_welfare`) | CPGRAMS / State e-District (NSAP) | State RTPS Act, RTI Act 2005, CPGRAMS |
| 2 | **Municipal Water & Sanitation** (`dept_municipal_water`) | State Municipal / Swachhata / CPGRAMS | State RTPS Act, RTI Act 2005, CPGRAMS |
| 3 | **Electricity & Billing** (`dept_electricity`) | State DISCOM CGRF / CPGRAMS | Electricity Act, 2003 (Sec 42(5)–(6)) |
| 4 | **Consumer Disputes** (`dept_consumer`) | NCH INGRAM / E-Daakhil | Consumer Protection Act, 2019 (Sec 2(11), 35) |
| 5 | **RTI Applications (Form-A)** (`dept_rti_general`) | RTI Online Portal | Right to Information Act, 2005 (Sec 6(1), 7(1)) |
| 6 | **Banking, UPI Failure & EMI/Loan** (`dept_rbi_banking`) | RBI CMS (`cms.rbi.org.in`) | RBI Integrated Ombudsman Scheme, 2021 |
| 7 | **Online Scam / UPI Fraud / Phishing** (`dept_cyber_crime`) | Cybercrime Portal + **Helpline 1930** | Information Technology Act, 2000 (Sec 66C, 66D) |
| 8 | **Ration Card Denial / PDS Overcharging** (`dept_pds_ration`) | NFSA / State PDS (`nfsa.gov.in`) | National Food Security Act, 2013 (Sec 14–16) |
| 9 | **MGNREGA / Unpaid Wages** (`dept_mgnrega_labour`) | MGNREGA / SAMADHAN Labour Portal | MGNREGA Act, 2005 (15-Day Wage Rule) |
| 10 | **Police Refusal to Register FIR** (`dept_police_fir`) | SP Office / State Police Citizen Portal | BNSS, 2023 (**Sec 173(1) & 173(4)**) |
| 11 | **Hospital Overcharging / PM-JAY Denial** (`dept_health_pmjay`) | PM-JAY CGRMS + **Helpline 14555** | PM-JAY Guidelines & CPA, 2019 |
| 12 | **e-District / RTPS Certificate Delay** (`dept_edistrict_rtps`) | State RTPS / e-District / CPGRAMS | State RTPS Act, RTI Act 2005, CPGRAMS |

---

## Architecture & Voice-First Flow

1. **Zero-Login Voice Orb Opening:** No sign-up and no upfront language selector (`"auto"` detection by default). Tapping the central Voice Orb plays a sequential bilingual welcome (**English + Hindi**) and starts listening automatically (with tap-to-interrupt barge-in).
2. **Hands-Free Voice Capture:** Uses Web Audio API `AnalyserNode` silence detection (`~1.85s` trailing silence) with `MediaRecorder` for cloud STT, or non-conflicting browser `SpeechRecognition` in zero-key local fallback mode, plus an accessible `"⌨️ Type instead"` bar and sample presets.
3. **Auto-Detection & 1-by-1 Clarification:** Detects the user's language (`Detected:` badge), routes to one of the 12 departments (showing 2–3 large tap cards if ambiguous), tracks extracted facts in a live `"Understood So Far"` pill strip (with `Draft Now →`), and asks missing fields 1-by-1 in both the user's language and English.
4. **Dual Output (Summary + Portal-Ready Legal Kit):**
   - **1. Short Summary:** Plain-language recap in both the user's detected language and English with `🔊 Listen` playback.
   - **2. Formal Complaint & Portal Kit:** Urgent helpline banners (`tel:1930` / `tel:14555`), tailored ReportLab PDF (`POST /api/generate-pdf`) with department addressee, verified statutes, and attachment checklist, plus copy-ready portal fields with character limits.

---

## Backend API Endpoints (`backend/app/main.py`)

### Implemented
| Method & Path | Purpose |
|---|---|
| `GET /api/health` | Returns service status, active mode (`local-verified-kb` or `cloud-ai-enhanced`), and loaded KB counts (`12` departments, `11` statutes). |
| `GET /api/languages` | Lists supported languages (`hi-IN`, `bho-IN`, `te-IN`, `bn-IN`, `mr-IN`, `en-IN`) and welcome prompts. |
| `GET /api/departments` | Returns all 12 department schemas from `data/kb_departments.json`. |
| `GET /api/presets` | Returns the 6 built-in demo grievance presets (`DEMO_PRESETS`). |
| `POST /api/analyze` | Classifies grievance text (via Gemini/OpenAI if keys exist, else weighted local KB), extracts facts, identifies missing fields, and builds `spoken_summary`, `formal_complaint`, and `portal_kit`. |
| `POST /api/transcribe` | Accepts multipart `audio` + `language` and transcribes via Sarvam AI, OpenAI Whisper, or Gemini STT if configured, returning `{ ok, transcript, detected_language, engine }`. |
| `POST /api/tts` | Accepts `{ text, language }` and synthesizes speech via Sarvam Bulbul or OpenAI TTS when configured, or returns `{"available": false}` so the frontend uses browser `speechSynthesis`. |
| `POST /api/generate-pdf` | Generates and streams a department-specific ReportLab PDF (`NyayaDoot_Petition.pdf`). |

### Planned (Phase 1)
| Method & Path | Status | Purpose |
|---|---|---|
| `POST /api/agent/turn` | **Planned** | Single-endpoint autonomous conversational intake accepting `audio`/`text`, `history`, and `known_facts` to return bilingual turns and `ready_to_draft`. *(Frontend already calls this endpoint and falls back to `/api/transcribe` → `/api/analyze` on `404`.)* |

---

## Repository Structure

```text
├── docker-compose.yml        # Single-command startup on port 3000
├── Dockerfile                # Multi-stage build (Vite/React + FastAPI)
├── .env.example              # Optional API key placeholders (OPENAI/GEMINI/SARVAM)
├── ROADMAP.md                # Implemented baseline & Round 2 -> Round 3 roadmap
├── data/
│   ├── kb_departments.json   # 12 verified grievance departments, schemas & portals
│   └── kb_statutes.json      # 11 verified Indian legal acts & charters
├── backend/
│   ├── requirements.txt
│   └── app/
│       ├── main.py           # FastAPI endpoints + static frontend serving
│       ├── kb.py             # Weighted KB ranker & statute lookup
│       ├── extractor.py      # LLM/regex extraction, /api/transcribe & /api/tts helpers
│       └── pdf_gen.py        # 12 department-specific ReportLab PDF layouts
└── frontend/
    ├── README.md             # Frontend architecture, Voice Orb & VAD docs
    ├── package.json
    ├── vite.config.ts        # Proxies /api -> http://localhost:8000
    └── src/
        ├── App.tsx           # Autonomous Voice Orb UI + /api/agent/turn fallback
        └── index.css         # Calm ivory/charcoal/teal mobile-first styling
```

---

## Local Development (Without Docker)

### Backend (port `8000`)
```bash
cd backend
python -m venv .venv
.venv\Scripts\activate   # or source .venv/bin/activate
pip install -r requirements.txt
cd ..
uvicorn backend.app.main:app --reload --port 8000
```

### Frontend (port `5173`, proxying `/api` → `http://localhost:8000`)
```bash
cd frontend
npm install
npm run dev
```
