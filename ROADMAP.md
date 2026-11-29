# NyayaDoot (न्यायदूत) — Product & Engineering Roadmap (Round 2 → Round 3 Finale)

> **Team Vaak** · Scaler × Wispr Flow **"India Runs on Voice"** Hackathon  
> This document records the **verified current implementation** in the repository and clearly separates **Planned** deliverables for Round 2 and the Round 3 Finale.

---

## 1. Current Implemented Baseline (Verified in Repo)

All core pieces below are currently implemented and runnable out-of-the-box with **zero required API keys**:

- **Zero-Key Single-Command Runtime (`Dockerfile`, `docker-compose.yml`):**
  - Multi-stage build compiles `frontend/` (`vite build`) into `/app/static` and runs `uvicorn backend.app.main:app --host 0.0.0.0 --port 3000`.
  - Runs in `local-verified-kb` mode by default when `OPENAI_API_KEY`, `GEMINI_API_KEY`, and `SARVAM_API_KEY` are unset, and automatically switches to `cloud-ai-enhanced` mode when any key is supplied via environment variables.
- **Verified Civic & Legal Knowledge Base (`data/kb_departments.json`, `data/kb_statutes.json`):**
  - **12 Indian grievance departments** with weighted keywords, `required_fields` schemas, `addressee_title`, `pdf_template`, `portal_url`, `sla_days`, `escalation_authority`, `portal_description_limit`, `attachments`, and `urgent_banner` alerts:
    1. `dept_social_welfare` — Pension & Welfare (CPGRAMS / State e-District)
    2. `dept_municipal_water` — Municipal Water & Sanitation (Swachhata / Municipal / CPGRAMS)
    3. `dept_electricity` — Electricity & Billing (DISCOM CGRF / Electricity Ombudsman)
    4. `dept_consumer` — Consumer Disputes (NCH INGRAM / E-Daakhil)
    5. `dept_rti_general` — RTI Applications (RTI Online Form-A)
    6. `dept_rbi_banking` — Banking, UPI Failure & Loan/EMI Dispute (RBI CMS `cms.rbi.org.in`)
    7. `dept_cyber_crime` — Online Scam / UPI Fraud / Phishing (Cybercrime Portal `cybercrime.gov.in` + Helpline `1930`)
    8. `dept_pds_ration` — Ration Card Denial / PDS Dealer Overcharging (NFSA `nfsa.gov.in`)
    9. `dept_mgnrega_labour` — MGNREGA / Unpaid Wages (MGNREGA / SAMADHAN `samadhan.labour.gov.in`)
    10. `dept_police_fir` — Police Refusal to Register FIR (SP Office / State Police u/s 173(4) BNSS)
    11. `dept_health_pmjay` — Hospital Overcharging / Ayushman Bharat PM-JAY Denial (`cgrms.pmjay.gov.in` + Helpline `14555`)
    12. `dept_edistrict_rtps` — e-District / RTPS Certificate & Land Mutation Delay (State RTPS / CPGRAMS)
  - **11 verified statutory & policy records** (RTI Act 2005, State RTPS Act, CPA 2019, Electricity Act 2003, RBI Integrated Ombudsman Scheme 2021, IT Act 2000 Sec 66C/66D, NFSA 2013 Sec 14–16, MGNREGA Act 2005, BNSS 2023 Sec 173(1)/(4), PM-JAY Guidelines, CPGRAMS Charter).
- **Backend FastAPI Service (`backend/app/main.py`, `kb.py`, `extractor.py`, `pdf_gen.py`):**
  - Implemented endpoints: `GET /api/health`, `GET /api/languages`, `GET /api/departments`, `GET /api/presets`, `POST /api/analyze`, `POST /api/transcribe`, `POST /api/tts`, and `POST /api/generate-pdf`.
  - Weighted department ranking (`rank_departments()`), optional Gemini/OpenAI JSON extraction (`_try_llm_extract()`) with regex fallback, optional Sarvam/OpenAI/Gemini STT (`transcribe_audio_bytes()`), optional Sarvam/OpenAI TTS (`synthesize_speech_bytes()`), and 12 tailored ReportLab petition templates (`TEMPLATE_TITLES` in `pdf_gen.py`).
- **Zero-Login Autonomous Mobile Voice UI (`frontend/src/App.tsx`, `frontend/src/index.css`):**
  - Opening screen without login or manual language picker (initial detection locked to `"auto"`).
  - 4-state `.voice-orb` (`idle`, `speaking`, `listening`, `thinking`) with sequential EN + HI welcome, barge-in tap-to-interrupt, Web Audio `AnalyserNode` trailing-silence detection (`1850` ms) + non-conflicting browser `SpeechRecognition` local fallback, `"⌨️ Type instead"` bar, and sample presets.
  - Wired to `POST /api/agent/turn` with automatic `404` fallback to `/api/transcribe` → `/api/analyze`, live `"Understood So Far"` pill strip with `Draft Now →`, bilingual conversation stream, read-only `Detected:` language badge, and Dual Output (Short Summary + Formal Complaint / PDF / Portal Copy Kit).

---

## 2. Phase 1 — Round 2 Immediate (Due 30 Nov, 11:59 pm)

### Frontend (`frontend/src/App.tsx`, `frontend/src/index.css`)
- **Implemented Today (Ready for Backend Integration):**
  - Zero-language-picker bilingual opening (EN + HI sequential welcome + live feed).
  - Voice Orb loop (`Idle` → `Speaking` → `Listening` → `Thinking`) with barge-in support.
  - Web Audio API `AnalyserNode` silence detection (`VAD_RMS_THRESHOLD = 0.022`, `VAD_SILENCE_MS = 1850`) and non-conflicting `SpeechRecognition` local fallback.
  - Bilingual screen display (User Language + English) across chat bubbles, disambiguation cards, clarifying prompts, and final summary.
  - `POST /api/agent/turn` integration with automatic `404` fallback to `/api/transcribe` → `/api/analyze`.
- **Planned (Frontend Polish / QA):**
  - End-to-end live verification against the backend `POST /api/agent/turn` endpoint once implemented (testing audio `FormData` turns, `ready_to_draft` transitions, and `known_facts` updates in `cloud-ai-enhanced` mode).

### Backend (`backend/app/main.py`, `extractor.py`, `pdf_gen.py`)
- **Planned:**
  1. **`POST /api/agent/turn` Autonomous LLM Intake Endpoint (`main.py`, `extractor.py`):**
     - Accept `audio` (`UploadFile`, optional), `text`, `language`, `history`, `known_facts`, `selected_department_id`, and `force_draft`.
     - Detect pan-India languages (`detected_language`, `detected_language_label`), return `user_transcript_local` + `user_transcript_en`, extract `name`, `age`, `location`, and department-specific facts into `known_facts`, and generate **1 context-aware bilingual question at a time** (`reply_local` + `reply_en`) grounded strictly in `data/kb_departments.json` and `data/kb_statutes.json`.
     - When all required facts are collected (or `force_draft=true`), set `ready_to_draft: true` and return `spoken_summary`, `spoken_summary_en`, `formal_complaint`, `portal_kit`, and `verified_statutes`.
  2. **Local Fallback Improvements (`extractor.py`):**
     - Ensure `age` extraction/prompting and `field_values` merging in `analyze_grievance()` cleanly preserve and format all user-confirmed fields without triggering duplicate questions, and add `spoken_summary_en` + `prompt_en` fields directly in `/api/analyze` responses.
  3. **ReportLab Unicode Font & Transliteration Safety (`pdf_gen.py`):**
     - Currently `pdf_gen.py` uses ReportLab's built-in `Helvetica` font, which renders `□` glyphs for raw Devanagari, Telugu, Bengali, or `₹` Unicode characters if non-ASCII citizen text is passed directly into the PDF narrative or table.
     - Embed a lightweight Unicode font (e.g., Noto Sans / Noto Sans Devanagari) or apply safe ASCII/transliteration normalization (`₹` → `Rs.`, Indic script transliteration/translation to English) before ReportLab rendering so generated PDFs have zero missing-glyph boxes.
  4. **Automated `pytest` Suite (`backend/tests/`):**
     - Add a `pytest` suite verifying `/api/health`, `/api/languages`, `/api/departments`, `/api/presets`, `/api/analyze` (classification accuracy + disambiguation + `field_values` merging), `/api/agent/turn`, `/api/transcribe`, `/api/tts`, and `/api/generate-pdf` across all 12 templates.

---

## 3. Phase 2 — Round 3 Finale (Target: 13 Dec) — Planned

- **Planned — Pan-India 22-Language ASR + Native TTS:**
  - Integrate **Bhashini** ULCA pipelines alongside **Sarvam AI** (`saaras` / `bulbul`) and **Gemini Multimodal Live** streaming for all 22 Eighth Schedule Indian languages (including Tamil, Kannada, Malayalam, Gujarati, Punjabi, Odia, Assamese, Maithili, etc.).
- **Planned — True Realtime Voice Barge-In & Streaming Audio:**
  - Replace turn-based HTTP upload + TTS with WebSocket / WebRTC streaming audio so citizens can interrupt naturally mid-sentence with sub-second response latency.
- **Planned — Conversational Voice-Based Edits & Audio-Only Accessibility:**
  - Support natural spoken corrections on the review/output screen (e.g., *"change my age to 54"*, *"update bank name to PNB"*, *"read the legal basis again"*) and full hands-free audio-only navigation from greeting to confirmation.

---

## 4. Hackathon Submission & Judge Verification Checklist

- [ ] **Zero-Key Docker Startup:** Verify `docker compose up --build` starts cleanly with an empty `.env` and serves the full app at `http://localhost:3000`.
- [ ] **Automated Backend Tests:** Run `pytest` across all 12 department routes, disambiguation cases, and ReportLab PDF outputs.
- [ ] **Frontend Production Build:** Run `cd frontend && npm run build` (`tsc && vite build`) with zero errors and verify mobile viewport (`375px–430px`) with no horizontal overflow.
- [ ] **Text-Selectable Pitch Deck PDF:** Export final Pitch Deck as a text-selectable PDF (not flattened images) covering the Round 2 voice-first civic infrastructure flow, 12-department coverage, and grounded statute architecture.
- [ ] **Demo Video (<= 3 Minutes):** Record and upload an unlisted/public YouTube demo (<= 3 minutes) demonstrating zero-login bilingual voice intake, automatic language & department detection, 1-by-1 follow-up, urgent `1930` / department-specific PDF generation, and portal copy-paste kit.
