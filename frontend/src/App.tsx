import { useEffect, useRef, useState } from "react";

type FlowStep = "speak" | "disambiguate" | "clarify" | "output";

interface LanguageOption {
  code: string;
  label: string;
  welcome_voice: string;
}

interface PresetOption {
  id: string;
  title: string;
  language: string;
  text: string;
}

interface HealthInfo {
  status: string;
  mode: string;
  key_configured: boolean;
  key_message: string;
  departments_loaded: number;
  statutes_loaded: number;
}

interface CandidateDepartment {
  id: string;
  short_title: string;
  name: string;
  description: string;
  portal: string;
  confidence: number;
}

interface ClarifyingQuestion {
  field: string;
  label: string;
  placeholder: string;
  prompt: string;
}

interface UrgentBanner {
  level: "critical" | "warning" | "info";
  title: string;
  message: string;
  helpline?: string;
}

interface AnalysisResult {
  needs_retry: boolean;
  retry_reason?: string;
  analysis_engine: string;
  language: string;
  confidence: number;
  low_confidence_warning: boolean;
  needs_disambiguation: boolean;
  disambiguate_prompt: string;
  candidate_departments: CandidateDepartment[];
  department: {
    id: string;
    name: string;
    short_title?: string;
    portal: string;
    portal_url: string;
    escalation_authority: string;
    addressee_title?: string;
    pdf_template?: string;
    sla_days: number;
    urgent_banner?: UrgentBanner;
    attachments?: string[];
  };
  verified_statutes: Array<{
    id: string;
    act: string;
    section: string;
    summary: string;
    verified_source: string;
  }>;
  extracted_facts: {
    complainant_name: string | null;
    location: string | null;
    duration: string | null;
    amount: string | null;
    raw_narrative: string;
    fields: Record<string, string>;
  };
  clarifying_questions: ClarifyingQuestion[];
  spoken_summary: string;
  formal_complaint: {
    template: string;
    addressee: string;
    department_name: string;
    subject: string;
    statement_of_facts: string;
    relief_sought: string;
    details: Record<string, string>;
    verified_statutes: Array<{
      id: string;
      act: string;
      section: string;
      summary: string;
      verified_source: string;
    }>;
    attachments: string[];
  };
  portal_kit: {
    target_portal: string;
    portal_url: string;
    sla_days: number;
    escalation_authority: string;
    urgent_banner?: UrgentBanner;
    character_limit: number;
    character_count: number;
    character_safe_description: string;
    copy_fields: Array<{ label: string; value: string }>;
    attachments: string[];
  };
}

const PROGRESS_STEPS = [
  { id: "speak", label: "1. Speak" },
  { id: "clarify", label: "2. Clarify" },
  { id: "output", label: "3. Summary & Kit" },
] as const;

export default function App() {
  const [step, setStep] = useState<FlowStep>("speak");
  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [languages, setLanguages] = useState<LanguageOption[]>([]);
  const [presets, setPresets] = useState<PresetOption[]>([]);

  const [selectedLang, setSelectedLang] = useState("hi-IN");
  const [transcript, setTranscript] = useState("");
  const [isWelcoming, setIsWelcoming] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [listeningField, setListeningField] = useState<string | null>(null);
  const [activeSpokenField, setActiveSpokenField] = useState<string | null>(null);
  const [isReadingAll, setIsReadingAll] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState<string | null>(null);
  const [activeCaption, setActiveCaption] = useState<string | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const [analysis, setAnalysis] = useState<AnalysisResult | null>(null);
  const [selectedDeptId, setSelectedDeptId] = useState<string | null>(null);
  const [fieldValues, setFieldValues] = useState<Record<string, string>>({});
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const [outputTab, setOutputTab] = useState<"complaint" | "portal">("complaint");

  const recognitionRef = useRef<any>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const mediaChunksRef = useRef<BlobPart[]>([]);
  const speechTranscriptRef = useRef<string>("");
  const speechErroredRef = useRef<boolean>(false);
  const activeTargetFieldRef = useRef<string | null>(null);
  const welcomeTimerRef = useRef<number | null>(null);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);
  const ttsServerAvailableRef = useRef<boolean | null>(null);
  const voicesRef = useRef<SpeechSynthesisVoice[]>([]);
  const readingAllCancelRef = useRef<boolean>(false);

  useEffect(() => {
    fetch("/api/health")
      .then((r) => r.json())
      .then(setHealth)
      .catch(() => null);
    fetch("/api/languages")
      .then((r) => r.json())
      .then(setLanguages)
      .catch(() => null);
    fetch("/api/presets")
      .then((r) => r.json())
      .then(setPresets)
      .catch(() => null);

    const synth = typeof window !== "undefined" ? window.speechSynthesis : null;
    const loadVoices = () => {
      if (!synth) return;
      voicesRef.current = synth.getVoices();
    };
    if (synth) {
      loadVoices();
      synth.addEventListener("voiceschanged", loadVoices);
    }

    return () => {
      if (synth) {
        synth.removeEventListener("voiceschanged", loadVoices);
      }
      readingAllCancelRef.current = true;
      stopAllAudio();
      releaseMediaStream();
    };
  }, []);

  const releaseMediaStream = () => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
  };

  const stopAllAudio = () => {
    if (welcomeTimerRef.current) {
      window.clearTimeout(welcomeTimerRef.current);
      welcomeTimerRef.current = null;
    }
    if (audioPlayerRef.current) {
      audioPlayerRef.current.pause();
      audioPlayerRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  };

  const resolveSpeechLang = (lang: string): string => {
    if (lang === "bho-IN" || lang === "auto") return "hi-IN";
    return lang;
  };

  const pickBestVoice = (targetLang: string): SpeechSynthesisVoice | null => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
    const voices =
      voicesRef.current.length > 0 ? voicesRef.current : window.speechSynthesis.getVoices();
    if (!voices.length) return null;

    const normalized = targetLang.toLowerCase();
    const prefix = normalized.split("-")[0];
    return (
      voices.find((v) => v.lang.toLowerCase() === normalized) ||
      voices.find((v) => v.lang.toLowerCase().startsWith(`${prefix}-`)) ||
      voices.find((v) => v.lang.toLowerCase().startsWith(prefix)) ||
      null
    );
  };

  const speakWithBrowserSynthesis = (text: string, effectiveLang: string, onDone?: () => void) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      onDone?.();
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = effectiveLang;
    const bestVoice = pickBestVoice(effectiveLang);
    if (bestVoice) {
      utter.voice = bestVoice;
    }

    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      if (welcomeTimerRef.current) {
        window.clearTimeout(welcomeTimerRef.current);
        welcomeTimerRef.current = null;
      }
      onDone?.();
    };
    utter.onend = finish;
    utter.onerror = finish;
    const fallbackMs = Math.min(20000, Math.max(7500, text.length * 100));
    welcomeTimerRef.current = window.setTimeout(finish, fallbackMs);
    window.speechSynthesis.speak(utter);
  };

  const speakText = async (text: string, lang: string, onDone?: () => void) => {
    const cleanText = text.trim();
    if (!cleanText) {
      onDone?.();
      return;
    }
    setActiveCaption(cleanText);
    stopAllAudio();

    if (isMuted) {
      onDone?.();
      return;
    }

    const effectiveLang = resolveSpeechLang(lang);

    // Try backend /api/tts first for crisp vernacular voices when server TTS is enabled
    if (ttsServerAvailableRef.current !== false) {
      try {
        const res = await fetch("/api/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: cleanText, language: effectiveLang }),
        });
        const contentType = res.headers.get("content-type") || "";
        if (res.ok && contentType.startsWith("audio/")) {
          ttsServerAvailableRef.current = true;
          const audioBlob = await res.blob();
          const audioUrl = URL.createObjectURL(audioBlob);
          const audio = new Audio(audioUrl);
          audioPlayerRef.current = audio;
          let finished = false;
          const finishAudio = () => {
            if (finished) return;
            finished = true;
            URL.revokeObjectURL(audioUrl);
            if (audioPlayerRef.current === audio) audioPlayerRef.current = null;
            onDone?.();
          };
          audio.onended = finishAudio;
          audio.onerror = () => {
            finishAudio();
          };
          await audio.play();
          return;
        }
        ttsServerAvailableRef.current = false;
      } catch {
        ttsServerAvailableRef.current = false;
      }
    }

    speakWithBrowserSynthesis(cleanText, effectiveLang, onDone);
  };

  const applyDetectedLanguage = (detected: string | null | undefined) => {
    if (!detected) return;
    const isSupported = languages.some((l) => l.code === detected);
    if (isSupported && detected !== selectedLang) {
      setSelectedLang(detected);
      const matched = languages.find((l) => l.code === detected);
      setVoiceStatus(`Detected spoken language: ${matched?.label || detected}`);
    }
  };

  const transcribeViaBackend = async (
    audioBlob: Blob,
    mimeType: string,
    targetField: string | null,
    existingLiveText: string
  ) => {
    setIsTranscribing(true);
    setVoiceStatus("Transcribing recorded audio...");
    try {
      const ext = mimeType.includes("mp4") ? "mp4" : mimeType.includes("wav") ? "wav" : "webm";
      const formData = new FormData();
      formData.append("audio", audioBlob, `recording.${ext}`);
      formData.append("language", selectedLang);

      const res = await fetch("/api/transcribe", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      const serverText = data.transcript ? String(data.transcript).trim() : "";

      if (data.detected_language) {
        applyDetectedLanguage(String(data.detected_language));
      }

      if (serverText) {
        if (targetField) {
          setFieldValues((prev) => ({ ...prev, [targetField]: serverText }));
        } else {
          setTranscript(serverText);
        }
        if (!data.detected_language) setVoiceStatus(null);
      } else if (!existingLiveText) {
        setVoiceStatus(
          data.message ||
            "Could not transcribe speech automatically. Please type or tap a Quick Demo Preset below."
        );
      } else {
        setVoiceStatus(null);
      }
    } catch {
      if (!existingLiveText) {
        setVoiceStatus(
          "Server transcription is unavailable right now. Please type below or tap a Quick Demo Preset."
        );
      }
    } finally {
      setIsTranscribing(false);
    }
  };

  const stopActiveCapture = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // ignore
      }
    } else {
      releaseMediaStream();
    }
    setIsListening(false);
    setListeningField(null);
  };

  const startSpeechCapture = async (targetField: string | null = null) => {
    setVoiceStatus(null);
    speechTranscriptRef.current = "";
    speechErroredRef.current = false;
    activeTargetFieldRef.current = targetField;

    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    const canRecordMedia =
      typeof navigator !== "undefined" &&
      Boolean(navigator.mediaDevices?.getUserMedia) &&
      typeof window.MediaRecorder !== "undefined";

    if (!SpeechRecognition && !canRecordMedia) {
      setVoiceStatus(
        "Microphone capture is unavailable in this browser. Please type your grievance or tap a Quick Demo Preset below."
      );
      return;
    }

    // 1. Start parallel MediaRecorder capture (webm/mp4) for reliable backend STT fallback & auto-detect
    if (canRecordMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        mediaStreamRef.current = stream;
        mediaChunksRef.current = [];

        const preferredTypes = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"];
        const supportedMime =
          preferredTypes.find((t) => MediaRecorder.isTypeSupported(t)) || "";

        const recorder = supportedMime
          ? new MediaRecorder(stream, { mimeType: supportedMime })
          : new MediaRecorder(stream);

        recorder.ondataavailable = (ev: BlobEvent) => {
          if (ev.data && ev.data.size > 0) {
            mediaChunksRef.current.push(ev.data);
          }
        };

        recorder.onstop = () => {
          const mime = recorder.mimeType || supportedMime || "audio/webm";
          const blob = new Blob(mediaChunksRef.current, { type: mime });
          const capturedField = activeTargetFieldRef.current;
          releaseMediaStream();
          mediaRecorderRef.current = null;

          window.setTimeout(() => {
            const liveText = speechTranscriptRef.current.trim();
            const needsBackendStt =
              !SpeechRecognition ||
              speechErroredRef.current ||
              liveText.length === 0 ||
              selectedLang === "auto" ||
              Boolean(health?.key_configured);

            if (needsBackendStt && blob.size > 0) {
              transcribeViaBackend(blob, mime, capturedField, liveText);
            }
          }, 150);
        };

        mediaRecorderRef.current = recorder;
        recorder.start(250);
      } catch {
        if (!SpeechRecognition) {
          setVoiceStatus(
            "Microphone permission was denied or unavailable. You can type below or tap a Quick Demo Preset."
          );
          return;
        }
      }
    }

    // 2. Start browser SpeechRecognition for instant live captions when supported
    if (SpeechRecognition) {
      try {
        const rec = new SpeechRecognition();
        rec.lang = resolveSpeechLang(selectedLang);
        rec.interimResults = true;
        rec.continuous = targetField === null;

        rec.onresult = (event: any) => {
          let combined = "";
          for (let i = 0; i < event.results.length; i++) {
            combined += event.results[i][0].transcript + " ";
          }
          const cleaned = combined.trim();
          speechTranscriptRef.current = cleaned;
          if (targetField) {
            setFieldValues((prev) => ({ ...prev, [targetField]: cleaned }));
          } else {
            setTranscript(cleaned);
          }
        };

        rec.onerror = () => {
          speechErroredRef.current = true;
          if (!mediaRecorderRef.current) {
            setVoiceStatus(
              "Could not capture clear speech. Please try again, type below, or use a Quick Demo Preset."
            );
            setIsListening(false);
            setListeningField(null);
          }
        };

        rec.onend = () => {
          setIsListening(false);
          setListeningField(null);
          if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
            try {
              mediaRecorderRef.current.stop();
            } catch {
              // ignore
            }
          }
        };

        recognitionRef.current = rec;
        rec.start();
      } catch {
        speechErroredRef.current = true;
      }
    }

    setIsListening(true);
    setListeningField(targetField);
  };

  const handleMainMicTap = () => {
    setVoiceStatus(null);
    if (isTranscribing) return;

    if (isListening || isWelcoming) {
      stopAllAudio();
      setIsWelcoming(false);
      stopActiveCapture();
      return;
    }

    const langObj = languages.find((l) => l.code === selectedLang);
    const welcomeMsg =
      langObj?.welcome_voice ||
      "नमस्ते! मैं न्यायदूत हूँ। कृपया अपनी समस्या अपनी भाषा में बताइए।";

    setIsWelcoming(true);
    speakText(welcomeMsg, selectedLang, () => {
      setIsWelcoming(false);
      startSpeechCapture(null);
    });
  };

  const handleFieldMicTap = (fieldKey: string) => {
    readingAllCancelRef.current = true;
    setIsReadingAll(false);
    setActiveSpokenField(null);
    stopAllAudio();
    if (isListening && listeningField === fieldKey) {
      stopActiveCapture();
      return;
    }
    if (isListening) {
      stopActiveCapture();
    }
    startSpeechCapture(fieldKey);
  };

  const readSingleClarifyQuestion = (q: ClarifyingQuestion, lang: string) => {
    readingAllCancelRef.current = true;
    setIsReadingAll(false);
    setActiveSpokenField(q.field);
    speakText(q.prompt, lang, () => {
      setActiveSpokenField((prev) => (prev === q.field ? null : prev));
    });
  };

  const readAllClarifyQuestions = () => {
    if (!analysis || analysis.clarifying_questions.length === 0) return;

    if (isReadingAll) {
      readingAllCancelRef.current = true;
      setIsReadingAll(false);
      setActiveSpokenField(null);
      stopAllAudio();
      return;
    }

    const unanswered = analysis.clarifying_questions.filter(
      (q) => !(fieldValues[q.field] || "").trim()
    );
    const queue = unanswered.length > 0 ? unanswered : analysis.clarifying_questions;

    readingAllCancelRef.current = false;
    setIsReadingAll(true);

    const speakNext = (index: number) => {
      if (readingAllCancelRef.current || index >= queue.length) {
        setIsReadingAll(false);
        setActiveSpokenField(null);
        return;
      }
      const current = queue[index];
      setActiveSpokenField(current.field);
      speakText(current.prompt, analysis.language, () => {
        if (readingAllCancelRef.current) {
          setIsReadingAll(false);
          setActiveSpokenField(null);
          return;
        }
        speakNext(index + 1);
      });
    };

    speakNext(0);
  };

  const runAnalyze = async (opts?: {
    overrideText?: string;
    overrideLang?: string;
    deptId?: string | null;
    skipClarify?: boolean;
  }) => {
    const textToSend = (opts?.overrideText ?? transcript).trim();
    if (!textToSend) {
      setVoiceStatus("Tap the mic and speak your complaint, or pick a Quick Demo Preset below.");
      return;
    }

    setLoading(true);
    setVoiceStatus(null);
    const deptChoice = opts?.deptId !== undefined ? opts.deptId : selectedDeptId;

    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: textToSend,
          language: opts?.overrideLang ?? selectedLang,
          selected_department_id: deptChoice,
          field_values: fieldValues,
          skipClarify: Boolean(opts?.skipClarify),
        }),
      });
      const data: AnalysisResult = await res.json();
      if (data.needs_retry) {
        setVoiceStatus(data.retry_reason || "Please speak a little more detail.");
        return;
      }

      setAnalysis(data);
      if (selectedLang === "auto" && data.language) {
        applyDetectedLanguage(data.language);
      }

      setFieldValues((prev) => ({
        ...data.extracted_facts.fields,
        ...prev,
      }));

      if (data.needs_disambiguation && !deptChoice) {
        setStep("disambiguate");
        const optionsSpeech = data.candidate_departments
          .map((c, idx) => `${idx + 1}: ${c.short_title}`)
          .join(". ");
        speakText(`${data.disambiguate_prompt} ${optionsSpeech}`, data.language);
        return;
      }

      if (data.clarifying_questions.length > 0 && !opts?.skipClarify) {
        setStep("clarify");
        const firstQ = data.clarifying_questions[0];
        setActiveSpokenField(firstQ.field);
        speakText(firstQ.prompt, data.language, () => {
          setActiveSpokenField((prev) => (prev === firstQ.field ? null : prev));
        });
        return;
      }

      setActiveSpokenField(null);
      setIsReadingAll(false);
      setStep("output");
      speakText(data.spoken_summary, data.language);
    } catch {
      setVoiceStatus("Failed to reach NyayaDoot backend. Please check server connection.");
    } finally {
      setLoading(false);
    }
  };

  const downloadPdf = async () => {
    if (!analysis || downloadingPdf) return;
    setDownloadingPdf(true);
    setVoiceStatus(null);
    const fc = analysis.formal_complaint;
    try {
      const res = await fetch("/api/generate-pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pdf_template: fc.template,
          addressee: fc.addressee,
          department_name: analysis.department.name,
          portal: analysis.department.portal,
          complainant_name:
            fieldValues.complainant_name ||
            analysis.extracted_facts.complainant_name ||
            "Citizen Applicant",
          location:
            fieldValues.location || analysis.extracted_facts.location || "Not specified",
          duration:
            fieldValues.duration || analysis.extracted_facts.duration || "Not specified",
          amount: fieldValues.amount || analysis.extracted_facts.amount || "N/A",
          subject: fc.subject,
          narrative: fc.statement_of_facts,
          relief_sought: fc.relief_sought,
          escalation_authority: analysis.department.escalation_authority,
          statutes: analysis.verified_statutes,
          details: { ...fc.details, ...fieldValues },
          attachments: fc.attachments,
          urgent_banner: analysis.portal_kit.urgent_banner || null,
        }),
      });
      if (!res.ok) {
        setVoiceStatus(
          `Could not generate PDF (server returned HTTP ${res.status}). Please try again.`
        );
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `NyayaDoot_${analysis.department.id}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setVoiceStatus("Failed to download PDF. Please check your connection and try again.");
    } finally {
      setDownloadingPdf(false);
    }
  };

  const copyToClipboard = async (text: string, idx: number) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIdx(idx);
      window.setTimeout(() => setCopiedIdx(null), 1800);
    } catch {
      setVoiceStatus("Copy failed — please select and copy the text manually.");
    }
  };

  const resetAll = () => {
    readingAllCancelRef.current = true;
    setIsReadingAll(false);
    setActiveSpokenField(null);
    stopAllAudio();
    stopActiveCapture();
    setStep("speak");
    setTranscript("");
    setAnalysis(null);
    setSelectedDeptId(null);
    setFieldValues({});
    setVoiceStatus(null);
    setActiveCaption(null);
  };

  const activeProgressIndex =
    step === "speak" ? 0 : step === "disambiguate" || step === "clarify" ? 1 : 2;

  const micVisualState = isTranscribing
    ? "transcribing"
    : isListening
    ? "recording"
    : isWelcoming
    ? "welcoming"
    : "idle";

  const micStateBadge =
    micVisualState === "transcribing"
      ? "Transcribing Audio..."
      : micVisualState === "recording"
      ? "Listening Now"
      : micVisualState === "welcoming"
      ? "Voice Agent Welcoming"
      : "Ready — No Login Required";

  return (
    <div className="container">
      <header className="header">
        <div className="brand">
          <h1>NyayaDoot (न्यायदूत)</h1>
          <p>Zero-Login Voice Grievance &amp; Legal Drafter</p>
        </div>
        <div className="header-controls">
          {health && (
            <span className="status-pill">
              {health.departments_loaded} Depts ·{" "}
              {health.key_configured ? "AI Enhanced" : "Local KB"}
            </span>
          )}
          <button
            type="button"
            className={`btn-mute ${isMuted ? "muted" : ""}`}
            onClick={() => {
              const nextMuted = !isMuted;
              setIsMuted(nextMuted);
              if (nextMuted) stopAllAudio();
            }}
            aria-label={isMuted ? "Unmute voice agent" : "Mute voice agent"}
          >
            {isMuted ? "🔇 Muted" : "🔊 Voice On"}
          </button>
        </div>
      </header>

      <div className="steps" aria-label="Progress">
        {PROGRESS_STEPS.map((s, idx) => (
          <div
            key={s.id}
            className={`step ${
              activeProgressIndex === idx ? "active" : activeProgressIndex > idx ? "done" : ""
            }`}
          >
            {s.label}
          </div>
        ))}
      </div>

      {activeCaption && (
        <div className="caption-card" role="region" aria-live="polite" aria-label="Voice Agent Caption">
          <div className="caption-head">
            <span>🗣️ NyayaDoot Voice</span>
            <button
              type="button"
              className="btn-caption-replay"
              onClick={() => speakText(activeCaption, analysis?.language || selectedLang)}
            >
              ↻ Replay
            </button>
          </div>
          <p>{activeCaption}</p>
        </div>
      )}

      {voiceStatus && (
        <div className="banner-warn" role="status" aria-live="polite">
          {voiceStatus}
        </div>
      )}

      {step === "speak" && (
        <section className="card opening-card">
          <div className="lang-pills" role="group" aria-label="Select speaking language">
            <button
              type="button"
              className={`lang-pill ${selectedLang === "auto" ? "selected" : ""}`}
              onClick={() => setSelectedLang("auto")}
            >
              🌐 Auto-Detect
            </button>
            {languages.map((lang) => (
              <button
                key={lang.code}
                type="button"
                className={`lang-pill ${selectedLang === lang.code ? "selected" : ""}`}
                onClick={() => setSelectedLang(lang.code)}
              >
                {lang.label}
              </button>
            ))}
          </div>

          <div className="hero-mic-wrap">
            <span className={`mic-state-chip ${micVisualState}`} aria-live="polite">
              {micStateBadge}
            </span>
            <button
              type="button"
              className={`hero-mic-btn ${micVisualState}`}
              disabled={isTranscribing}
              onClick={handleMainMicTap}
              aria-label="Tap to speak your complaint"
            >
              <span className="hero-mic-icon">
                {micVisualState === "transcribing"
                  ? "⏳"
                  : micVisualState === "welcoming"
                  ? "🔊"
                  : micVisualState === "recording"
                  ? "⏹"
                  : "🎙️"}
              </span>
              <span className="hero-mic-label">
                {micVisualState === "transcribing"
                  ? "Transcribing..."
                  : micVisualState === "welcoming"
                  ? "Agent Welcoming..."
                  : micVisualState === "recording"
                  ? "Listening — Tap to Stop"
                  : "Tap & Speak Your Problem"}
              </span>
            </button>
            <p className="hero-hint">
              Speak first in your own language — NyayaDoot detects the right department
              automatically.
            </p>
          </div>

          <textarea
            rows={3}
            placeholder="Your spoken complaint appears here (or type to test)..."
            value={transcript}
            onChange={(e) => setTranscript(e.target.value)}
          />

          <div className="actions">
            <button
              type="button"
              className="btn-primary btn-full"
              disabled={loading || isTranscribing}
              onClick={() => {
                setSelectedDeptId(null);
                setFieldValues({});
                runAnalyze({ deptId: null });
              }}
            >
              {loading ? "Understanding & Classifying..." : "Analyze & Draft Complaint →"}
            </button>
          </div>

          <div className="preset-section">
            <span className="preset-heading">Quick Demo Presets:</span>
            <div className="preset-row">
              {presets.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className="btn-chip"
                  onClick={() => {
                    setSelectedLang(p.language);
                    setTranscript(p.text);
                    setSelectedDeptId(null);
                    setFieldValues({});
                    setVoiceStatus(null);
                  }}
                >
                  {p.title}
                </button>
              ))}
            </div>
          </div>
        </section>
      )}

      {step === "disambiguate" && analysis && (
        <section className="card">
          <h2>Which issue fits your problem best?</h2>
          <p>{analysis.disambiguate_prompt}</p>

          <button
            type="button"
            className="btn-secondary"
            style={{ marginBottom: "12px" }}
            onClick={() => {
              const optionsSpeech = analysis.candidate_departments
                .map((c, idx) => `${idx + 1}: ${c.short_title}`)
                .join(". ");
              speakText(`${analysis.disambiguate_prompt} ${optionsSpeech}`, analysis.language);
            }}
          >
            🔊 Read Options Aloud
          </button>

          <div className="tap-cards">
            {analysis.candidate_departments.map((cand) => (
              <button
                key={cand.id}
                type="button"
                className="tap-card"
                disabled={loading}
                onClick={() => {
                  setSelectedDeptId(cand.id);
                  runAnalyze({ deptId: cand.id });
                }}
              >
                <div className="tap-card-title">{cand.short_title}</div>
                <div className="tap-card-desc">{cand.description}</div>
                <div className="tap-card-portal">{cand.portal}</div>
              </button>
            ))}
          </div>

          <div className="actions">
            <button type="button" className="btn-secondary" onClick={() => setStep("speak")}>
              ← Re-record
            </button>
          </div>
        </section>
      )}

      {step === "clarify" && analysis && (
        <section className="card">
          <div className="clarify-header-row">
            <div className="dept-badge">
              {analysis.department.short_title || analysis.department.name}
            </div>
            {analysis.clarifying_questions.length > 0 && (
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={readAllClarifyQuestions}
              >
                {isReadingAll ? "⏹ Stop Reading" : "🔊 Read All Questions"}
              </button>
            )}
          </div>
          <h2>Quick Missing Details</h2>
          <p>
            To make sure your complaint isn&apos;t rejected by{" "}
            <strong>{analysis.department.portal}</strong>, please confirm these details:
          </p>

          {analysis.clarifying_questions.map((q) => {
            const isHighlighted =
              listeningField === q.field || activeSpokenField === q.field;
            return (
              <div
                key={q.field}
                className={`clarify-item ${isHighlighted ? "active-clarify" : ""}`}
              >
                <div className="clarify-label-row">
                  <label htmlFor={`field-${q.field}`}>
                    <strong>{q.prompt}</strong>
                    <span className="field-sub">({q.label})</span>
                  </label>
                  <div className="mini-voice-btns">
                    <button
                      type="button"
                      className={`btn-icon ${
                        activeSpokenField === q.field ? "speaking" : ""
                      }`}
                      aria-label={`Read question for ${q.label}`}
                      title="Read question aloud"
                      onClick={() => readSingleClarifyQuestion(q, analysis.language)}
                    >
                      🔊
                    </button>
                    <button
                      type="button"
                      className={`btn-icon ${
                        isListening && listeningField === q.field ? "recording" : ""
                      }`}
                      aria-label={`Speak answer for ${q.label}`}
                      title="Answer with voice"
                      disabled={isTranscribing}
                      onClick={() => handleFieldMicTap(q.field)}
                    >
                      {isListening && listeningField === q.field ? "⏹" : "🎙️"}
                    </button>
                  </div>
                </div>
                <input
                  id={`field-${q.field}`}
                  value={fieldValues[q.field] || ""}
                  onChange={(e) =>
                    setFieldValues((prev) => ({ ...prev, [q.field]: e.target.value }))
                  }
                  placeholder={q.placeholder}
                />
              </div>
            );
          })}

          <div className="actions">
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                readingAllCancelRef.current = true;
                setIsReadingAll(false);
                setActiveSpokenField(null);
                setStep("speak");
              }}
            >
              ← Edit Voice Text
            </button>
            <button
              type="button"
              className="btn-primary"
              disabled={loading || isTranscribing}
              onClick={() => {
                readingAllCancelRef.current = true;
                setIsReadingAll(false);
                setActiveSpokenField(null);
                runAnalyze({
                  deptId: analysis.department.id,
                  skipClarify: true,
                });
              }}
            >
              {loading ? "Generating..." : "Confirm & Draft Complaint →"}
            </button>
          </div>
        </section>
      )}

      {step === "output" && analysis && (
        <>
          {analysis.portal_kit.urgent_banner && (
            <div className={`urgent-banner ${analysis.portal_kit.urgent_banner.level}`}>
              <div className="urgent-title">
                🚨 {analysis.portal_kit.urgent_banner.title}
              </div>
              <p>{analysis.portal_kit.urgent_banner.message}</p>
              {analysis.portal_kit.urgent_banner.helpline && (
                <a
                  className="btn-helpline"
                  href={`tel:${analysis.portal_kit.urgent_banner.helpline}`}
                >
                  📞 Call {analysis.portal_kit.urgent_banner.helpline} Now
                </a>
              )}
            </div>
          )}

          <section className="card summary-card">
            <div className="summary-header">
              <h2>1. Short Summary (In Your Language)</h2>
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={() => speakText(analysis.spoken_summary, analysis.language)}
              >
                🔊 Listen
              </button>
            </div>
            <p className="summary-text">{analysis.spoken_summary}</p>
            <div className="meta-row">
              <span>
                <strong>Department:</strong>{" "}
                {analysis.department.short_title || analysis.department.name}
              </span>
              <span>
                <strong>Expected SLA:</strong> {analysis.portal_kit.sla_days} days
              </span>
            </div>
          </section>

          <section className="card">
            <div className="summary-header">
              <h2>2. Formal Complaint &amp; Portal Kit</h2>
              <button
                type="button"
                className="btn-primary btn-sm"
                disabled={downloadingPdf}
                onClick={downloadPdf}
              >
                {downloadingPdf ? "Generating PDF..." : "📄 Download PDF"}
              </button>
            </div>

            <div className="tab-bar">
              <button
                type="button"
                className={`tab-btn ${outputTab === "complaint" ? "active" : ""}`}
                onClick={() => setOutputTab("complaint")}
              >
                Formal Draft &amp; Law
              </button>
              <button
                type="button"
                className={`tab-btn ${outputTab === "portal" ? "active" : ""}`}
                onClick={() => setOutputTab("portal")}
              >
                Portal Copy-Paste Kit
              </button>
            </div>

            {outputTab === "complaint" && (
              <div className="complaint-preview">
                <div className="draft-block">
                  <strong>To:</strong> {analysis.formal_complaint.addressee}
                </div>
                <div className="draft-block">
                  <strong>Subject:</strong> {analysis.formal_complaint.subject}
                </div>
                <div className="draft-block">
                  <strong>Statement of Facts:</strong>
                  <p>{analysis.formal_complaint.statement_of_facts}</p>
                </div>
                <div className="draft-block">
                  <strong>Relief Sought:</strong>
                  <p>{analysis.formal_complaint.relief_sought}</p>
                </div>

                <h3>Verified Legal Basis</h3>
                <ul className="statute-list">
                  {analysis.verified_statutes.map((s) => (
                    <li key={s.id}>
                      <strong>{s.act}</strong> ({s.section}) — {s.verified_source}
                    </li>
                  ))}
                </ul>

                <h3>Supporting Attachments Checklist</h3>
                <ul className="attachment-list">
                  {analysis.formal_complaint.attachments.map((att, i) => (
                    <li key={i}>☐ {att}</li>
                  ))}
                </ul>
              </div>
            )}

            {outputTab === "portal" && (
              <div className="portal-kit">
                <div className="portal-top">
                  <div>
                    <strong>Official Portal:</strong> {analysis.portal_kit.target_portal}
                  </div>
                  <a
                    href={analysis.portal_kit.portal_url}
                    target="_blank"
                    rel="noreferrer"
                    className="btn-portal-link"
                  >
                    Open Portal ↗
                  </a>
                </div>

                <div className="char-badge">
                  Portal-safe description length: {analysis.portal_kit.character_count} /{" "}
                  {analysis.portal_kit.character_limit} chars
                </div>

                {analysis.portal_kit.copy_fields.map((f, idx) => (
                  <div key={idx} className="copy-field">
                    <div className="copy-field-head">
                      <strong>{f.label}</strong>
                      <button
                        type="button"
                        className="btn-copy"
                        onClick={() => copyToClipboard(f.value, idx)}
                      >
                        {copiedIdx === idx ? "✓ Copied" : "Copy"}
                      </button>
                    </div>
                    <div className="copy-field-val">{f.value}</div>
                  </div>
                ))}
              </div>
            )}

            <div className="actions">
              <button type="button" className="btn-secondary" onClick={() => setStep("clarify")}>
                ← Edit Details
              </button>
              <button type="button" className="btn-secondary" onClick={resetAll}>
                🎙️ New Complaint
              </button>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
