# NyayaDoot (न्यायदूत) — Voice-First Grievance, RTI & Legal Action Drafter

> **Team Vaak** · Scaler × Wispr Flow **"India Runs on Voice"** Hackathon (Round 2)  
> **Theme:** Public Infrastructure & Civic Services (Extension of Round 1 Idea)

NyayaDoot transforms natural spoken grievances across pan-India languages and code-mixed speech (Hindi, Bhojpuri, Telugu, Tamil, Kannada, Malayalam, Bengali, Marathi, Gujarati, Punjabi, Odia, Assamese, Urdu, and Indian English) into **structured, statute-grounded formal petitions, portal submission kits, downloadable PDFs, and one-tap helpline actions**.

---

## Quick Start (Zero API Keys Required)

```bash
docker compose up --build
```

Then open **[http://localhost:3000](http://localhost:3000)** in your browser.

- **Zero-Key Judge Mode (`local-verified-kb`):** Starts cleanly without `.env` or any API keys using our verified local KB (`data/kb_departments.json` & `data/kb_statutes.json`), deterministic pan-India language/entity extraction, multi-turn slot filling via `POST /api/agent/turn`, ReportLab PDF generation, and browser Web Speech API (`SpeechRecognition` & `speechSynthesis`).
- **Optional Cloud AI Mode (`cloud-ai-enhanced`):** Copy `.env.example` to `.env` and add any of `GROQ_API_KEY` (with optional `LLM_PROVIDER=groq` / `GROQ_MODEL`), `GEMINI_API_KEY`, `OPENAI_API_KEY`, or `SARVAM_API_KEY` to enable Gemini multimodal audio turns, LLM reasoning/voice-edits, Groq/OpenAI Whisper or Sarvam `saarika:v2.5` STT, and Sarvam `bulbul:v1` / OpenAI TTS.

---

## 3-Screen ChatGPT Voice Mode UX (`frontend/src/App.tsx`)

1. **Screen 1 — Voice Chat (`chat`):**
   - Zero-login mobile-first `100dvh` canvas with a minimal `52px` top bar (`=` New Session, auto-detected language badge pill, pulsing `📄 Form` counter pill, `🔊/🔇` mute toggle, and `⋯` Bottom Sheet).
   - Sequential EN + HI voice welcome on first tap of the 4-state Aurora Voice Orb (`idle` · `speaking` · `listening` · `thinking`) with barge-in interrupt, Web Audio `AnalyserNode` VAD (`1800` ms trailing silence), and browser `SpeechRecognition` zero-key capture.
   - Autonomous `POST /api/agent/turn` multi-turn slot filling with live saved fact chips, bilingual turn bubbles (`Both | Local | EN`), clickable disambiguation cards, **Wispr Flow Dictation Mode** toggle, and **8 Demo Presets**.
2. **Screen 2 — Auto-Filled Form (`form`):**
   - Bilingual spoken summary with audio replay, matched department route with `Change Department` override, natural-language quick edit bar (`POST /api/voice-edit`, e.g., `"Change age to 54"`), editable citizen/case fields with per-field mic capture (`POST /api/extract-field`), full legal petition preview, verified statutes, and attachments checklist.
3. **Screen 3 — Final Action Hub (`actions`):**
   - **Download Form (PDF):** Department-specific ReportLab A4 petition (`POST /api/generate-pdf`) with Indic script transliteration and glyph safety so Linux containers never render missing boxes.
   - **Open Official Website:** Direct portal link plus copy-ready fields formatted within each portal's character limit.
   - **Call Helpline (`tel:`):** One-tap direct call button wired to each department's verified helpline number.

---

## 12 Verified Grievance Departments & Official Helplines

| Department ID | Redressal Area | Official Helpline | PDF Template | Expected SLA |
| :--- | :--- | :--- | :--- | :--- |
| `dept_social_welfare` | Pension & Welfare (NSAP / e-District) | `1800-11-4000` | `pension_welfare` | 30 days |
| `dept_municipal_water` | Water Supply & Sanitation (Swachhata) | `155304` | `municipal_water` | 15 days |
| `dept_electricity` | Electricity & Billing (DISCOM CGRF) | `1912` | `electricity_cgrf` | 15 days |
| `dept_consumer` | Consumer Disputes (NCH INGRAM / E-Daakhil) | `1915` | `consumer_edaakhil` | 30 days |
| `dept_rti_general` | RTI Applications (Form-A / PIO) | `1800-11-4000` | `rti_form_a` | 30 days |
| `dept_rbi_banking` | Banking, UPI Failure & Loan/EMI Dispute (RBI CMS) | `14448` | `rbi_ombudsman` | 30 days |
| `dept_cyber_crime` | Online Scam / UPI Fraud (NCRP) | `1930` | `cyber_1930` | 7 days |
| `dept_pds_ration` | Ration Card & PDS Dealer Dispute (NFSA) | `1967` | `nfsa_pds` | 15 days |
| `dept_mgnrega_labour` | MGNREGA & Unpaid Wages (SAMADHAN) | `1800-11-2063` | `mgnrega_labour` | 15 days |
| `dept_police_fir` | Police Refusal to Register FIR (u/s 173(4) BNSS) | `112` | `police_bnss_173` | 7 days |
| `dept_health_pmjay` | Hospital Overcharging / Ayushman PM-JAY Denial | `14555` | `pmjay_cgrms` | 15 days |
| `dept_edistrict_rtps` | Certificate / Land Mutation Delay (State RTPS) | `1800-11-4000` | `rtps_appeal` | 15 days |

Grounded strictly in 11 verified legal & policy records in `data/kb_statutes.json` (RTI Act 2005, State RTPS Act, CPA 2019, Electricity Act 2003, RB-IOS 2021, IT Act 2000 Sec 66C/66D, NFSA 2013 Sec 14–16, MGNREGA Act 2005, BNSS 2023 Sec 173(1)/(4), PM-JAY Guidelines, CPGRAMS Charter).

### 8 Built-In Demo Presets (`GET /api/presets`)
1. `widow_pension` — Widow Pension Delay (Hindi)
2. `cyber_scam` — UPI Fraud / Scam 1930 (English)
3. `rbi_bank` — RBI Bank / UPI Failure (English)
4. `police_fir` — Police Refused FIR (Hindi/Hinglish)
5. `pds_ration` — Ration Card / Dealer Issue (Hindi)
6. `ambiguous_upi` — Ambiguous UPI Deduction (Tests Disambiguation Cards)
7. `mgnrega_wages` — MGNREGA Unpaid Wages (Hindi)
8. `civic_water` — Civic Water Leak & Drain Block (Hindi/English)

---

## Backend API Endpoints (`backend/app/main.py`)

- `GET /api/health` — Runtime mode (`local-verified-kb` or `cloud-ai-enhanced`), loaded KB counts, Wispr Flow capability flag.
- `GET /api/languages` — Supported Indian language metadata & voice prompts.
- `GET /api/departments` — All 12 verified departments, fields, and helplines.
- `GET /api/presets` — 8 sample grievance cases.
- `POST /api/agent/turn` — Unified multi-turn conversational intake (`multipart/form-data` audio/text or JSON; single-call Gemini multimodal audio when `GEMINI_API_KEY` is configured, else Whisper/Sarvam STT + LLM or deterministic zero-key slot filling).
- `POST /api/analyze` — Direct analysis & drafting (`skipClarify`, `field_values`, `wispr_flow_mode`).
- `POST /api/voice-edit` — Apply natural-language single-field edits (e.g. `"Change age to 54"`).
- `POST /api/extract-field` — Strip conversational fillers from single-field spoken answers.
- `POST /api/transcribe` · `POST /api/tts` · `POST /api/generate-pdf`

---

## Repository Structure

```text
├── docker-compose.yml            # Single-command zero-key startup on port 3000
├── Dockerfile                    # Multi-stage Vite build + FastAPI static serving
├── .env.example                  # Optional GROQ / OPENAI / GEMINI / SARVAM keys
├── ROADMAP.md                    # Verified implementation status & Round 3 plan
├── data/
│   ├── kb_departments.json       # 12 departments, helplines & pan-India keywords
│   └── kb_statutes.json          # 11 verified Indian statutory/policy records
├── backend/
│   ├── requirements.txt          # Runtime Python dependencies
│   ├── requirements-dev.txt      # Dev/test dependencies (pytest, httpx)
│   ├── app/
│   │   ├── main.py               # FastAPI server + static SPA serving
│   │   ├── kb.py                 # Local weighted KB ranker & statute lookup
│   │   ├── extractor.py          # Multi-turn agent, entity extractors, STT/TTS
│   │   └── pdf_gen.py            # 12 ReportLab templates + Indic safe transliterator
│   └── tests/
│       ├── conftest.py           # Zero-key isolation fixtures
│       ├── test_api.py           # API, 12-dept routing, /api/agent/turn & mock LLM tests
│       └── test_language_and_pdf.py # Pan-India language & 12-template PDF safety tests
└── frontend/
    ├── package.json
    ├── vite.config.ts
    └── src/
        ├── App.tsx               # 3-Screen ChatGPT Voice Mode UI
        └── index.css             # Mobile-first 100dvh styling
```

---

## Local Development & Automated Tests

### Backend + `pytest`
```bash
cd backend
python -m venv .venv
.venv\Scripts\activate   # or: source .venv/bin/activate
pip install -r requirements-dev.txt
cd ..
python -m pytest backend/tests -v
uvicorn backend.app.main:app --reload --port 8000
```

### Frontend
```bash
cd frontend
npm install
npm run dev       # Dev server on :5173 (proxies /api -> :8000)
npm run build     # Type-check & production Vite bundle
```
