# NyayaDoot Frontend (`frontend/`)

Mobile-first, zero-login React + TypeScript + Vite interface for NyayaDoot (न्यायदूत), built as an autonomous Voice Orb conversational intake experience with bilingual (User's Language + English) display.

---

## Architecture & Key Files

- **`src/App.tsx`:** Single-page conversational voice intake & dual-output controller:
  - Manages `viewMode` (`"session" | "output"`), `orbState` (`"idle" | "speaking" | "listening" | "thinking"`), `conversationFeed`, `knownFacts`, `activeDepartment`, `pendingDisambiguation`, `activeQuestion`, and final `analysis`.
  - Fetches `/api/health` and `/api/presets` on mount and subscribes to `window.speechSynthesis` `voiceschanged` so regional voices load before playback.
- **`src/index.css`:** Calm warm-ivory (`#f7f6f2`), charcoal (`#18181b`), and civic-teal (`#0f766e`) mobile-first layout (`max-width: 600px`, responsive adjustments at `<= 400px`) with CSS `@keyframes` pulse animations for `.voice-orb.speaking`, `.voice-orb.listening`, and `.voice-orb.thinking`.
- **`vite.config.ts`:** Runs the dev server on port `5173` and proxies all `/api` requests to `http://localhost:8000`.
- **`package.json`:** React `^18.3.1`, TypeScript `^5.6.3`, Vite `^6.0.1` (`strict: true` in `tsconfig.json`).

---

## Voice Flow & Orb States (`OrbState`)

1. **`idle`:** Clean Voice Orb (`Tap & Speak` initially, `Tap to Reply` after conversation starts). No login or manual language picker is shown; language detection defaults to `"auto"`.
2. **`speaking`:**
   - First orb tap (`playBilingualWelcomeThenListen()`) displays both welcome lines in `.chat-feed` and speaks English followed by Hindi, then automatically transitions into `listening`.
   - Tapping the Voice Orb while `speaking` triggers **barge-in**: cancels active TTS (`stopAllAudio()`) and immediately enters `listening`.
3. **`listening`:**
   - **Cloud / VAD Mode (`startVadMediaRecorder()`):** Used when cloud keys are active, `/api/agent/turn` is supported, or browser `SpeechRecognition` is unavailable. Captures audio via `MediaRecorder` (`audio/webm;codecs=opus`, `audio/webm`, or `audio/mp4`) while a Web Audio API `AnalyserNode` monitors RMS volume (`VAD_RMS_THRESHOLD = 0.022`) and auto-submits after `1850` ms of trailing silence (`VAD_SILENCE_MS`). Also updates `micLevel` for real-time orb feedback.
   - **Zero-Key Local Fallback Mode (`SpeechRecognition`):** When no cloud key is configured and `SpeechRecognition` / `webkitSpeechRecognition` is available, captures live captions without opening a conflicting `getUserMedia` stream, auto-submitting after `1850` ms of trailing silence via `speechSilenceTimerRef`.
   - Manual **Tap-to-Send** on the orb, **🔇 Muted / 🔊 Voice** toggle, **"⌨️ Type instead"** input bar, and sample presets remain available at all times.
4. **`thinking`:**
   - Calls `POST /api/agent/turn` with `audio` (if recorded), `text`, `language`, `history`, `known_facts`, `selected_department_id`, and `force_draft`.
   - **Graceful `404` Fallback:** If `POST /api/agent/turn` returns `404` (Planned Phase 1 backend endpoint), caches `agentTurnSupportedRef.current = false` and falls back seamlessly to `POST /api/transcribe` (for audio) → `POST /api/analyze` (for 1-by-1 missing-field slot filling across `complainant_name`, `age`, `location`, and department-specific fields).

---

## Zero-Key Browser Speech vs. Cloud STT/TTS Behavior

| Capability | Zero-Key Local Mode (`key_configured: false`) | Cloud AI Enhanced (`key_configured: true`) |
|---|---|---|
| **Speech-to-Text (STT)** | Browser `SpeechRecognition` / `webkitSpeechRecognition` with `1850` ms trailing-silence auto-submit (falls back to `MediaRecorder` → `/api/transcribe` if browser ASR fails/unavailable). | `MediaRecorder` + Web Audio `AnalyserNode` VAD (`1850` ms silence) → `POST /api/agent/turn` or `POST /api/transcribe` (Sarvam / Whisper / Gemini). |
| **Text-to-Speech (TTS)** | Synchronous `window.speechSynthesis` using `pickBestVoice()`, with English/Hinglish fallback (`spokenFallbackText`) if the OS lacks a regional TTS voice pack. | Tries `POST /api/tts` (Sarvam Bulbul / OpenAI TTS) via `HTMLAudioElement` first; caches unavailability and falls back to `window.speechSynthesis`. |
| **Language Detection** | Backend `_infer_text_language()` / `/api/analyze` resolves script/keywords and displays the read-only `Detected:` badge. | `/api/transcribe` or `/api/agent/turn` returns `detected_language` + `detected_language_label`. |

---

## Bilingual Screens & Dual Output

- **Session Screen (`viewMode === "session"`):**
  - Displays the read-only `Detected:` language pill once resolved.
  - Shows a live `"Understood So Far"` pill strip (`Department`, `Name`, `Age`, `Location`, case fields) with an early **`Draft Now →`** button.
  - Renders bilingual `.chat-feed` bubbles (detected language on top + English below) and inline `.tap-card`s when disambiguation is needed.
- **Dual Output Screen (`viewMode === "output"`):**
  - Urgent Helpline Banner (`tel:1930` for Cyber Fraud, `tel:14555` for PM-JAY, postal notice for BNSS `173(4)`).
  - **1. Short Summary:** User's detected-language summary + English summary + `🔊 Listen` button.
  - **2. Formal Complaint:** `📄 Download PDF` (`POST /api/generate-pdf` with loading state and HTTP/network error feedback), **Formal Draft** tab (Addressee, Subject, Facts, Relief, Legal Basis, Attachments Checklist), and **Portal Copy Kit** tab (character count + 1-click Copy buttons + `Open Portal ↗`).

---

## Development & Production Build

### Local Dev Server (port `5173`)
Make sure the FastAPI backend is running on port `8000`, then run:
```bash
cd frontend
npm install
npm run dev
```
Open **[http://localhost:5173](http://localhost:5173)**.

### Production Build (`tsc && vite build`)
```bash
cd frontend
npm run build
```
Outputs production assets into `frontend/dist/` (copied into `/app/static` by the root `Dockerfile`).
