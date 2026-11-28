# NyayaDoot (न्यायदूत) — Voice-First Grievance, RTI & Consumer Complaint Drafter

> **Team Vaak** · Scaler × Wispr Flow **"India Runs on Voice"** Hackathon (Round 2)  
> **Theme:** Public Infrastructure & Civic Services (Extension of Round 1 Idea)

NyayaDoot helps non-literate, semi-literate, and vernacular-speaking Indian citizens turn natural spoken grievances (in Hindi, Bhojpuri, Telugu, Bengali, Marathi, or Indian English) into **verified, structured formal petitions, RTI applications, and consumer complaints**—ready for CPGRAMS, RTI Online, and state e-District portals.

---

## Quick Start (One Command — No API Keys Required)

```bash
docker compose up --build
```

Then open **[http://localhost:3000](http://localhost:3000)** in your browser.

- **Zero secret keys required:** The app starts and runs end-to-end out of the box using our curated local verified statute & department knowledge base (`data/kb_statutes.json` and `data/kb_departments.json`) plus browser Web Speech API (`SpeechRecognition` & `speechSynthesis`).
- **Optional AI keys:** If you want to plug in cloud LLM/ASR keys later, copy `.env.example` to `.env` and fill in your keys. Without `.env`, the UI cleanly indicates local verified mode.

---

## Architecture & 5-State Voice Flow

1. **Language Pick** — Select Hindi, Bhojpuri, Telugu, Bengali, Marathi, or Indian English.
2. **Listen** — Speak naturally via microphone (with 2-second pause buffer and noisy-audio re-prompts) or test with one-tap demo presets (*Widow Pension Delay*, *Civic Water Leak*).
3. **Clarify Missing Facts** — Short, guided voice/tap follow-ups for missing details (location/ward, duration, department, or relief sought).
4. **Spoken Review** — Plain-language summary read back aloud in the user's chosen language for confirmation.
5. **PDF Export & Portal Fields** — Downloads a formal petition PDF (`reportlab`) and provides copy-ready structured fields for CPGRAMS / RTI Online / e-District, grounded strictly in verified statutes (never inventing legal citations).

---

## Repository Structure

```text
├── docker-compose.yml        # Single-command startup on port 3000
├── Dockerfile                # Multi-stage build (Vite/React + FastAPI)
├── .env.example              # Optional environment variable placeholders
├── data/
│   ├── kb_departments.json   # Verified Indian grievance portals & departments
│   └── kb_statutes.json      # Verified legal acts & sections (RTI 2005, CPA 2019, RTPS)
├── backend/
│   ├── requirements.txt
│   └── app/
│       ├── main.py           # FastAPI server + static frontend serving
│       ├── kb.py             # Local verified KB loader & matcher
│       ├── extractor.py      # Unstructured speech -> structured grievance extractor
│       └── pdf_gen.py        # Formal petition PDF generator (ReportLab)
└── frontend/
    ├── package.json
    ├── vite.config.ts
    └── src/
        ├── App.tsx           # 5-state voice-first NyayaDoot UI
        └── index.css         # Mobile-first accessible styling
```

---

## Local Development (Without Docker)

### Backend
```bash
cd backend
python -m venv .venv
.venv\Scripts\activate   # or source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

### Frontend
```bash
cd frontend
npm install
npm run dev
```
