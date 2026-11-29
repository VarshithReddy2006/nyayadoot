# NyayaDoot (न्यायदूत) — Product & Engineering Roadmap (Round 2 → Round 3 Finale)

> **Team Vaak** · Scaler × Wispr Flow **"India Runs on Voice"** Hackathon  
> This document reflects the **verified implementation in `main`** alongside planned Round 3 Finale enhancements.

---

## 1. Verified Implemented Architecture (Round 2 Complete)

All capabilities below are implemented in the repository and run out-of-the-box with **zero required API keys**:

- **Zero-Key Single-Command Runtime (`Dockerfile`, `docker-compose.yml`):**
  - Multi-stage Docker build compiles `frontend/` (`tsc && vite build`) into `/app/static` and serves FastAPI + SPA via `uvicorn backend.app.main:app --host 0.0.0.0 --port 3000`.
  - Defaults cleanly to `local-verified-kb` mode with no `.env`, and upgrades automatically to `cloud-ai-enhanced` when any of `GROQ_API_KEY`, `GEMINI_API_KEY`, `OPENAI_API_KEY`, or `SARVAM_API_KEY` is provided.
- **Verified Civic & Legal Knowledge Base (`data/kb_departments.json`, `data/kb_statutes.json`):**
  - **12 Indian grievance departments** (`dept_social_welfare`, `dept_municipal_water`, `dept_electricity`, `dept_consumer`, `dept_rti_general`, `dept_rbi_banking`, `dept_cyber_crime`, `dept_pds_ration`, `dept_mgnrega_labour`, `dept_police_fir`, `dept_health_pmjay`, `dept_edistrict_rtps`), each with weighted English/Hindi/regional keywords, `required_fields`, `portal_url`, `sla_days`, `escalation_authority`, `pdf_template`, `attachments`, and `helpline` (`number` + `label`).
  - **11 verified statutory & policy records** (RTI Act 2005, State RTPS Act, CPA 2019, Electricity Act 2003, RB-IOS 2021, IT Act 2000 Sec 66C/66D, NFSA 2013 Sec 14–16, MGNREGA Act 2005, BNSS 2023 Sec 173(1)/(4), PM-JAY Guidelines, CPGRAMS Charter).
- **3-Screen ChatGPT Mobile Voice Mode UX (`frontend/src/App.tsx`, `frontend/src/index.css`):**
  - **Screen 1 (`chat`):** Zero-login opening screen without a manual language-picker barrier, minimal `52px` top bar, bilingual EN + HI welcome on first tap, 4-state Aurora Voice Orb (`idle`, `speaking`, `listening`, `thinking`) with Web Audio `AnalyserNode` VAD + browser `SpeechRecognition` zero-key capture, live saved-fact chips, bilingual turns (`Both | Local | EN`), clickable disambiguation cards, Wispr Flow Dictation Mode toggle, and 8 Demo Presets.
  - **Screen 2 (`form`):** Auto-filled citizen & case fields (including `age`), per-field mic edit (`POST /api/extract-field`), quick edit command bar (`POST /api/voice-edit`), department switcher, formal petition preview, statutes, and attachments checklist.
  - **Screen 3 (`actions`):** Department-specific PDF Download (`POST /api/generate-pdf`), Official Website portal link + copy-ready form kit, and direct `tel:` Helpline CTA.
- **Autonomous Multi-Turn Backend & Script-Safe PDFs (`backend/app/`):**
  - `POST /api/agent/turn` (multipart audio/text & JSON): Gemini multimodal single-call transcription + reasoning (when `GEMINI_API_KEY` exists), Groq/OpenAI/Sarvam failover, pan-India language inference across 14 language codes (`hi-IN`, `bho-IN`, `te-IN`, `ta-IN`, `kn-IN`, `ml-IN`, `bn-IN`, `mr-IN`, `gu-IN`, `pa-IN`, `or-IN`, `as-IN`, `ur-IN`, `en-IN` + Romanized code-mix), and zero-key multi-turn slot filling.
  - `POST /api/analyze` (`skipClarify`, `field_values`, `wispr_flow_mode`), `POST /api/voice-edit`, `POST /api/extract-field`, `POST /api/transcribe`, `POST /api/tts`, and `POST /api/generate-pdf`.
  - ReportLab generator (`pdf_gen.py`) with 12 tailored templates, structured Section 1 legal blocks across templates, `Applicant Age` table support, and Brahmic-to-Latin transliteration fallback (`_safe()`) so Linux Docker builds without Indic TTF fonts never emit missing-glyph boxes (`■`).
- **Automated Verification (`backend/tests/`):**
  - `pytest` suite (**46 tests**) validating zero-key mode, all 12 departments, `/api/agent/turn` multi-turn slot filling, `/api/extract-field`, `/api/voice-edit`, mocked Gemini multimodal turns, pan-India language detection, and all 12 ReportLab PDF templates.

---

## 2. Phase 2 — Round 3 Finale (Target: 13 Dec) — Planned

- **Planned — Pan-India 22-Language Neural ASR & Native TTS:**
  - Integrate **Bhashini** ULCA pipelines alongside **Sarvam AI** (`saaras` / `bulbul`) and **Gemini Multimodal Live** for native speech across all 22 Eighth Schedule Indian languages.
- **Planned — Realtime Streaming Audio & True Voice Barge-In:**
  - Replace turn-based HTTP uploads with WebSocket / WebRTC bi-directional audio streaming for sub-second interruption and continuous voice editing.
- **Planned — End-to-End Hands-Free Portal Confirmation:**
  - Add voice-guided walkthrough of downloaded petition details, grievance tracking reminders, and regional helpline IVR assistance.

---

## 3. Hackathon Submission & Judge Verification Checklist

- [x] **Automated Backend Tests:** `python -m pytest backend/tests -v` passing (**46 passed**).
- [x] **Frontend Production Build:** `cd frontend && npm run build` (`tsc && vite build`) passing with zero errors.
- [ ] **Zero-Key Docker Startup:** Verify `docker compose up --build` with no `.env` file serves `http://localhost:3000` end-to-end (Voice welcome -> Multi-turn intake -> Form View -> PDF Download -> Website & Helpline actions).
- [ ] **Text-Selectable Pitch Deck PDF:** Export final Pitch Deck as a text-selectable PDF.
- [ ] **Demo Video (<= 3 Minutes):** Record and upload unlisted/public demo video showcasing zero-login bilingual voice intake, multi-turn clarification, 12-department routing, PDF export, and portal/helpline actions.
