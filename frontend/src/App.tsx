import { useEffect, useRef, useState } from "react";

type FlowStep =
  | "language_pick"
  | "listen"
  | "disambiguate"
  | "clarify"
  | "review"
  | "export";

interface LanguageOption {
  code: string;
  label: string;
  welcome_voice: string;
  confirm_ask?: string;
  next_step_voice?: string;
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
  wispr_flow_compatible?: boolean;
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
  prompt_source?: string;
}

interface LowConfidenceField {
  field: string;
  label: string;
  value: string;
  confidence: string;
}

interface UrgentBanner {
  level: "critical" | "warning" | "info";
  title: string;
  message: string;
  helpline?: string;
}

interface AnalysisResult {
  needs_retry: boolean;
  retry_type?: "short" | "noise" | "vent";
  retry_reason?: string;
  analysis_engine: string;
  language: string;
  category?: string;
  confidence: number;
  low_confidence_warning: boolean;
  needs_disambiguation: boolean;
  disambiguate_prompt: string;
  confirm_prompt?: string;
  next_step_voice?: string;
  candidate_departments: CandidateDepartment[];
  low_confidence_fields?: LowConfidenceField[];
  incident_dates?: string[];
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
    incident_date?: string | null;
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
  { id: "language_pick", label: "1. Language" },
  { id: "listen", label: "2. Listen" },
  { id: "clarify", label: "3. Clarify" },
  { id: "review", label: "4. Review" },
  { id: "export", label: "5. PDF Export" },
] as const;

const SKIP_PHRASES = [
  "skip",
  "i don't know",
  "dont know",
  "do not know",
  "pata nahi",
  "nahi pata",
  "malum nahi",
  "chhodo",
  "पता नहीं",
  "छोड़ो",
  "मालूम नहीं",
  "తెలియదు",
  "వద్దు",
  "জানি না",
  "বাদ দিন",
  "माहित नाही",
  "सोडा",
];

const CONFIRM_YES_PHRASES = [
  "yes",
  "yeah",
  "yep",
  "confirm",
  "haan",
  "ha",
  "han",
  "ji",
  "theek hai",
  "banao",
  "banaiye",
  "ok",
  "okay",
  "हाँ",
  "हां",
  "जी",
  "बना दो",
  "अवुनु",
  "అవును",
  "হ্যাঁ",
  "हो",
];

const DEFAULT_WAVEFORM = [10, 14, 18, 22, 16, 26, 20, 14, 24, 18, 12, 16, 12, 10];

export default function App() {
  const [step, setStep] = useState<FlowStep>("language_pick");
  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [languages, setLanguages] = useState<LanguageOption[]>([]);
  const [presets, setPresets] = useState<PresetOption[]>([]);

  const [selectedLang, setSelectedLang] = useState("auto");
  const [transcript, setTranscript] = useState("");
  const [wisprFlowMode, setWisprFlowMode] = useState(false);
  const [handsFreeVoice, setHandsFreeVoice] = useState(true);
  const [isWelcoming, setIsWelcoming] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [pauseBufferActive, setPauseBufferActive] = useState(false);
  const [waveformBars, setWaveformBars] = useState<number[]>(DEFAULT_WAVEFORM);

  const [clarifyIndex, setClarifyIndex] = useState(0);
  const [listeningField, setListeningField] = useState<string | null>(null);
  const [activeSpokenField, setActiveSpokenField] = useState<string | null>(null);
  const [isReadingAll, setIsReadingAll] = useState(false);
  const [isListeningReview, setIsListeningReview] = useState(false);
  const [voiceEditInput, setVoiceEditInput] = useState("");

  const [voiceStatus, setVoiceStatus] = useState<string | null>(null);
  const [activeCaption, setActiveCaption] = useState<string | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const [analysis, setAnalysis] = useState<AnalysisResult | null>(null);
  const [selectedDeptId, setSelectedDeptId] = useState<string | null>(null);
  const [fieldValues, setFieldValues] = useState<Record<string, string>>({});
  const [skippedFields, setSkippedFields] = useState<Record<string, boolean>>({});
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const [outputTab, setOutputTab] = useState<"complaint" | "portal">("portal");

  // Refs to prevent stale closures inside async SpeechRecognition / MediaRecorder / TTS callbacks
  const handsFreeRef = useRef(handsFreeVoice);
  handsFreeRef.current = handsFreeVoice;
  const fieldValuesRef = useRef(fieldValues);
  fieldValuesRef.current = fieldValues;
  const skippedFieldsRef = useRef(skippedFields);
  skippedFieldsRef.current = skippedFields;
  const analysisRef = useRef(analysis);
  analysisRef.current = analysis;
  const clarifyIndexRef = useRef(clarifyIndex);
  clarifyIndexRef.current = clarifyIndex;
  const selectedLangRef = useRef(selectedLang);
  selectedLangRef.current = selectedLang;
  const selectedDeptIdRef = useRef(selectedDeptId);
  selectedDeptIdRef.current = selectedDeptId;
  const transcriptRef = useRef(transcript);
  transcriptRef.current = transcript;
  const healthRef = useRef(health);
  healthRef.current = health;

  const recognitionRef = useRef<any>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const mediaChunksRef = useRef<BlobPart[]>([]);
  const speechTranscriptRef = useRef<string>("");
  const speechErroredRef = useRef<boolean>(false);
  const activeTargetFieldRef = useRef<string | null>(null);
  const welcomeTimerRef = useRef<number | null>(null);
  const pauseBufferTimerRef = useRef<number | null>(null);
  const manualStopRef = useRef<boolean>(false);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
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
      clearPauseBuffer();
      stopWaveform();
      stopAllAudio();
      releaseMediaStream();
    };
  }, []);

  const clearPauseBuffer = () => {
    if (pauseBufferTimerRef.current) {
      window.clearTimeout(pauseBufferTimerRef.current);
      pauseBufferTimerRef.current = null;
    }
    setPauseBufferActive(false);
  };

  const stopWaveform = () => {
    if (rafRef.current) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => null);
      audioCtxRef.current = null;
    }
    setWaveformBars(DEFAULT_WAVEFORM);
  };

  const startWaveform = (stream: MediaStream) => {
    stopWaveform();
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      source.connect(analyser);
      audioCtxRef.current = ctx;

      const data = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        analyser.getByteFrequencyData(data);
        const bars: number[] = [];
        for (let i = 0; i < 14; i++) {
          const val = data[i * 2] || 0;
          bars.push(Math.max(8, Math.min(38, Math.round(8 + (val / 255) * 30))));
        }
        setWaveformBars(bars);
        rafRef.current = window.requestAnimationFrame(tick);
      };
      rafRef.current = window.requestAnimationFrame(tick);
    } catch {
      // ignore if Web Audio API blocked
    }
  };

  const releaseMediaStream = () => {
    stopWaveform();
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
    if (lang === "bho-IN") return "hi-IN";
    if (lang === "auto") return "en-IN";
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
    const fallbackMs = Math.min(22000, Math.max(7500, text.length * 100));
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
          audio.onerror = finishAudio;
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
    if (isSupported) {
      const matched = languages.find((l) => l.code === detected);
      setVoiceStatus(`Detected language: ${matched?.label || detected}`);
    }
  };

  const isSkipPhrase = (spoken: string) => {
    const norm = spoken.trim().toLowerCase();
    return SKIP_PHRASES.some((p) => norm === p || norm.includes(p));
  };

  const isYesPhrase = (spoken: string) => {
    const norm = spoken.trim().toLowerCase();
    return CONFIRM_YES_PHRASES.some((p) => norm === p || norm.startsWith(p + " ") || norm.includes("yes"));
  };

  const advanceClarifyQuestion = (
    fieldKey: string,
    markSkipped: boolean,
    overrideFields?: Record<string, string>
  ) => {
    const curAnalysis = analysisRef.current;
    const questions = curAnalysis?.clarifying_questions || [];
    const curIdx = clarifyIndexRef.current;

    let nextSkipped = skippedFieldsRef.current;
    if (markSkipped) {
      nextSkipped = { ...nextSkipped, [fieldKey]: true };
      skippedFieldsRef.current = nextSkipped;
      setSkippedFields(nextSkipped);
    }

    const nextIdx = curIdx + 1;
    if (nextIdx < questions.length) {
      clarifyIndexRef.current = nextIdx;
      setClarifyIndex(nextIdx);
      const nextQ = questions[nextIdx];
      setActiveSpokenField(nextQ.field);
      const lang = curAnalysis?.language || selectedLangRef.current;
      speakText(nextQ.prompt, lang, () => {
        setActiveSpokenField((prev) => (prev === nextQ.field ? null : prev));
        if (handsFreeRef.current) {
          startSpeechCapture(nextQ.field);
        }
      });
    } else {
      setActiveSpokenField(null);
      runAnalyze({
        deptId: curAnalysis?.department.id || selectedDeptIdRef.current,
        skipClarify: true,
        overrideFieldValues: overrideFields ?? fieldValuesRef.current,
      });
    }
  };

  const handleVoiceDisambiguate = (spoken: string) => {
    const curAnalysis = analysisRef.current;
    if (!curAnalysis) return;
    const cands = curAnalysis.candidate_departments || [];
    const norm = spoken.trim().toLowerCase();
    let chosen: CandidateDepartment | undefined;

    if (/\b(1|one|first|pehla|ek|पहला|एक)\b/.test(norm)) chosen = cands[0];
    else if (/\b(2|two|second|dusra|do|दूसरा|दो)\b/.test(norm)) chosen = cands[1];
    else if (/\b(3|three|third|teesra|teen|तीसरा|तीन)\b/.test(norm)) chosen = cands[2];
    else {
      chosen = cands.find((c) =>
        c.short_title
          .toLowerCase()
          .split(/\s+/)
          .some((w) => w.length > 3 && norm.includes(w))
      );
    }

    if (chosen) {
      setSelectedDeptId(chosen.id);
      selectedDeptIdRef.current = chosen.id;
      runAnalyze({ deptId: chosen.id });
    } else {
      setVoiceStatus("Please say 1, 2, or tap the matching option below.");
    }
  };

  const handleVoiceReviewResult = (spoken: string) => {
    setIsListeningReview(false);
    const cleaned = spoken.trim();
    if (!cleaned) return;
    if (isYesPhrase(cleaned)) {
      enterPdfExport(true);
      return;
    }
    applyVoiceEdit(cleaned);
  };

  const handleCapturedSpeech = async (targetField: string | null, text: string) => {
    const cleaned = text.trim();
    if (!cleaned) return;

    if (targetField === "__review__") {
      handleVoiceReviewResult(cleaned);
      return;
    }
    if (targetField === "__disambiguate__") {
      handleVoiceDisambiguate(cleaned);
      return;
    }
    if (targetField) {
      if (isSkipPhrase(cleaned)) {
        advanceClarifyQuestion(targetField, true);
        return;
      }
      let extractedValue = cleaned;
      try {
        const qMeta = analysisRef.current?.clarifying_questions.find((q) => q.field === targetField);
        const res = await fetch("/api/extract-field", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            field_key: targetField,
            field_label: qMeta?.label || targetField,
            spoken_answer: cleaned,
            language: analysisRef.current?.language || selectedLangRef.current,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data?.value && String(data.value).trim()) {
            extractedValue = String(data.value).trim();
          }
        }
      } catch {
        // keep raw cleaned text if network call fails
      }

      const nextFields = { ...fieldValuesRef.current, [targetField]: extractedValue };
      fieldValuesRef.current = nextFields;
      setFieldValues(nextFields);
      if (handsFreeRef.current) {
        advanceClarifyQuestion(targetField, false, nextFields);
      }
      return;
    }

    transcriptRef.current = cleaned;
    setTranscript(cleaned);
    if (handsFreeRef.current) {
      setSelectedDeptId(null);
      selectedDeptIdRef.current = null;
      fieldValuesRef.current = {};
      setFieldValues({});
      skippedFieldsRef.current = {};
      setSkippedFields({});
      runAnalyze({ overrideText: cleaned, deptId: null, overrideFieldValues: {} });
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
      formData.append("language", selectedLangRef.current);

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
        if (!data.detected_language) setVoiceStatus(null);
        handleCapturedSpeech(targetField, serverText);
      } else if (existingLiveText) {
        setVoiceStatus(null);
        handleCapturedSpeech(targetField, existingLiveText);
      } else {
        setVoiceStatus(
          data.message ||
            "There is noise around you and I missed that. Please speak closer to the mic or tap a Quick Demo Preset."
        );
      }
    } catch {
      if (existingLiveText) {
        handleCapturedSpeech(targetField, existingLiveText);
      } else {
        setVoiceStatus(
          "Server transcription is unavailable right now. Please type below or tap a Quick Demo Preset."
        );
      }
    } finally {
      setIsTranscribing(false);
    }
  };

  const stopActiveCapture = (immediate = true) => {
    if (immediate) {
      manualStopRef.current = true;
      clearPauseBuffer();
    }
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
    setIsListeningReview(false);
  };

  const startSpeechCapture = async (targetField: string | null = null) => {
    setVoiceStatus(null);
    clearPauseBuffer();
    manualStopRef.current = false;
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

    if (canRecordMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        mediaStreamRef.current = stream;
        if (targetField === null) {
          startWaveform(stream);
        }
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
            const isSpecialCommand =
              capturedField === "__review__" || capturedField === "__disambiguate__";
            if (isSpecialCommand && liveText) {
              handleCapturedSpeech(capturedField, liveText);
              return;
            }
            const needsBackendStt =
              !SpeechRecognition ||
              speechErroredRef.current ||
              liveText.length === 0 ||
              selectedLangRef.current === "auto" ||
              Boolean(healthRef.current?.key_configured);

            if (needsBackendStt && blob.size > 0) {
              transcribeViaBackend(blob, mime, capturedField, liveText);
            } else if (liveText) {
              handleCapturedSpeech(capturedField, liveText);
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

    if (SpeechRecognition) {
      try {
        const rec = new SpeechRecognition();
        const langForRec =
          targetField && analysisRef.current?.language
            ? analysisRef.current.language
            : selectedLangRef.current;
        rec.lang = resolveSpeechLang(langForRec);
        rec.interimResults = true;
        rec.continuous = targetField === null;

        rec.onresult = (event: any) => {
          let combined = "";
          let hasFinal = false;
          for (let i = 0; i < event.results.length; i++) {
            combined += event.results[i][0].transcript + " ";
            if (event.results[i].isFinal) hasFinal = true;
          }
          const cleaned = combined.trim();
          speechTranscriptRef.current = cleaned;

          if (targetField === "__review__") {
            setVoiceEditInput(cleaned);
          } else if (targetField === "__disambiguate__") {
            // handled on stop
          } else if (targetField) {
            setFieldValues((prev) => ({ ...prev, [targetField]: cleaned }));
          } else {
            setTranscript(cleaned);
            // 2-second pause buffer on main story capture: auto-completes turn when user finishes speaking
            clearPauseBuffer();
            if (hasFinal && cleaned.length > 0 && handsFreeRef.current) {
              setPauseBufferActive(true);
              pauseBufferTimerRef.current = window.setTimeout(() => {
                setPauseBufferActive(false);
                stopActiveCapture(false);
              }, 2000);
            }
          }
        };

        rec.onerror = () => {
          speechErroredRef.current = true;
          if (!mediaRecorderRef.current) {
            setVoiceStatus(
              "There is noise around you and speech wasn't clear. Please try again closer to the mic or use a Quick Demo Preset."
            );
            setIsListening(false);
            setListeningField(null);
            setIsListeningReview(false);
          }
        };

        rec.onend = () => {
          if (targetField === null && !manualStopRef.current && speechTranscriptRef.current.trim()) {
            setPauseBufferActive(true);
            pauseBufferTimerRef.current = window.setTimeout(() => {
              setPauseBufferActive(false);
              setIsListening(false);
              setListeningField(null);
              if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
                try {
                  mediaRecorderRef.current.stop();
                } catch {
                  // ignore
                }
              }
            }, 2000);
            return;
          }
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
    if (targetField === "__review__") {
      setIsListeningReview(true);
    }
  };

  const handleMainMicTap = () => {
    setVoiceStatus(null);
    if (isTranscribing) return;

    if (isListening || isWelcoming) {
      stopAllAudio();
      setIsWelcoming(false);
      stopActiveCapture(true);
      return;
    }

    setStep("listen");
    const langObj = languages.find((l) => l.code === selectedLang);
    const welcomeMsg =
      langObj?.welcome_voice ||
      "Namaste, tell me what problem you are facing, just speak in your own language.";

    setIsWelcoming(true);
    speakText(welcomeMsg, selectedLang, () => {
      setIsWelcoming(false);
      startSpeechCapture(null);
    });
  };

  const handleLanguageAudioLabel = (lang: LanguageOption) => {
    setSelectedLang(lang.code);
    selectedLangRef.current = lang.code;
    speakText(lang.welcome_voice, lang.code);
  };

  const handleFieldMicTap = (fieldKey: string) => {
    readingAllCancelRef.current = true;
    setIsReadingAll(false);
    setActiveSpokenField(null);
    stopAllAudio();
    if (isListening && listeningField === fieldKey) {
      stopActiveCapture(true);
      return;
    }
    if (isListening) {
      stopActiveCapture(true);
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
      (q) => !(fieldValues[q.field] || "").trim() && !skippedFields[q.field]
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

  const speakReviewPrompt = (data: AnalysisResult) => {
    const confirmLine =
      data.confirm_prompt ||
      "Should I create your PDF and portal fields? Say Yes to confirm, or tell me what to change.";
    speakText(`${data.spoken_summary} ${confirmLine}`, data.language, () => {
      if (handsFreeRef.current) {
        startSpeechCapture("__review__");
      }
    });
  };

  const enterPdfExport = (autoDownload = false) => {
    const curAnalysis = analysisRef.current;
    if (!curAnalysis) return;
    stopAllAudio();
    stopActiveCapture(true);
    setStep("export");
    const nextMsg =
      curAnalysis.next_step_voice ||
      "Your petition PDF is ready. Next, tap Download PDF and paste the copy-ready fields into the portal.";
    speakText(nextMsg, curAnalysis.language);
    if (autoDownload) {
      downloadPdf(curAnalysis);
    }
  };

  const applyVoiceEdit = async (commandText: string) => {
    const curAnalysis = analysisRef.current;
    if (!curAnalysis || !commandText.trim()) return;
    setLoading(true);
    setVoiceStatus(null);
    try {
      const res = await fetch("/api/voice-edit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          command: commandText.trim(),
          text: transcriptRef.current || curAnalysis.extracted_facts.raw_narrative,
          language: curAnalysis.language,
          selected_department_id: curAnalysis.department.id,
          field_values: { ...curAnalysis.extracted_facts.fields, ...fieldValuesRef.current },
        }),
      });
      const data = await res.json();
      if (data.voice_edit?.matched) {
        const nextFields = {
          ...fieldValuesRef.current,
          [data.voice_edit.updated_field]: data.voice_edit.updated_value,
        };
        fieldValuesRef.current = nextFields;
        setFieldValues(nextFields);
        analysisRef.current = data;
        setAnalysis(data);
        setVoiceEditInput("");
        setVoiceStatus(
          `Updated ${data.voice_edit.updated_field.replace(/_/g, " ")} to "${data.voice_edit.updated_value}".`
        );
        speakReviewPrompt(data);
      } else {
        setVoiceStatus(
          'Could not detect which detail to change. Try saying: "Change the district to Gaya" or "Name is Kamla Devi".'
        );
      }
    } catch {
      setVoiceStatus("Could not update detail right now. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const runAnalyze = async (opts?: {
    overrideText?: string;
    overrideLang?: string;
    deptId?: string | null;
    skipClarify?: boolean;
    overrideFieldValues?: Record<string, string>;
  }) => {
    const textToSend = (opts?.overrideText ?? transcriptRef.current).trim();
    if (!textToSend) {
      setVoiceStatus("Tap the mic and speak your complaint, or pick a Quick Demo Preset below.");
      return;
    }

    setLoading(true);
    setVoiceStatus(null);
    const deptChoice = opts?.deptId !== undefined ? opts.deptId : selectedDeptIdRef.current;
    const fieldsToSend = opts?.overrideFieldValues ?? fieldValuesRef.current;

    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: textToSend,
          language: opts?.overrideLang ?? selectedLangRef.current,
          selected_department_id: deptChoice,
          field_values: fieldsToSend,
          skipClarify: Boolean(opts?.skipClarify),
          wispr_flow_mode: wisprFlowMode,
        }),
      });
      const data: AnalysisResult = await res.json();
      if (data.needs_retry) {
        setVoiceStatus(data.retry_reason || "Please speak a little more detail.");
        speakText(data.retry_reason || "Please speak a little more clearly.", data.language, () => {
          if (handsFreeRef.current) {
            startSpeechCapture(null);
          }
        });
        return;
      }

      analysisRef.current = data;
      setAnalysis(data);
      if (selectedLangRef.current === "auto" && data.language) {
        applyDetectedLanguage(data.language);
      }

      const mergedFieldValues = {
        ...data.extracted_facts.fields,
        ...fieldsToSend,
      };
      fieldValuesRef.current = mergedFieldValues;
      setFieldValues(mergedFieldValues);

      if (data.needs_disambiguation && !deptChoice) {
        setStep("disambiguate");
        const optionsSpeech = data.candidate_departments
          .map((c, idx) => `${idx + 1}: ${c.short_title}`)
          .join(". ");
        speakText(`${data.disambiguate_prompt} ${optionsSpeech}`, data.language, () => {
          if (handsFreeRef.current) {
            startSpeechCapture("__disambiguate__");
          }
        });
        return;
      }

      const activeQuestions = data.clarifying_questions.filter(
        (q) => !skippedFieldsRef.current[q.field]
      );
      if (activeQuestions.length > 0 && !opts?.skipClarify) {
        clarifyIndexRef.current = 0;
        setClarifyIndex(0);
        setStep("clarify");
        const firstQ = activeQuestions[0];
        setActiveSpokenField(firstQ.field);
        speakText(firstQ.prompt, data.language, () => {
          setActiveSpokenField((prev) => (prev === firstQ.field ? null : prev));
          if (handsFreeRef.current) {
            startSpeechCapture(firstQ.field);
          }
        });
        return;
      }

      setActiveSpokenField(null);
      setIsReadingAll(false);
      setStep("review");
      speakReviewPrompt(data);
    } catch {
      setVoiceStatus("Failed to reach NyayaDoot backend. Please check server connection.");
    } finally {
      setLoading(false);
    }
  };

  const downloadPdf = async (overrideAnalysis?: AnalysisResult) => {
    const target = overrideAnalysis || analysisRef.current;
    if (!target || downloadingPdf) return;
    setDownloadingPdf(true);
    setVoiceStatus(null);
    const fc = target.formal_complaint;
    const latestFields = fieldValuesRef.current;
    try {
      const res = await fetch("/api/generate-pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pdf_template: fc.template,
          addressee: fc.addressee,
          department_name: target.department.name,
          portal: target.department.portal,
          complainant_name:
            latestFields.complainant_name ||
            target.extracted_facts.complainant_name ||
            "Citizen Applicant",
          location:
            latestFields.location || target.extracted_facts.location || "Not specified",
          duration:
            latestFields.duration || target.extracted_facts.duration || "Not specified",
          amount: latestFields.amount || target.extracted_facts.amount || "N/A",
          subject: fc.subject,
          narrative: fc.statement_of_facts,
          relief_sought: fc.relief_sought,
          escalation_authority: target.department.escalation_authority,
          statutes: target.verified_statutes,
          details: { ...fc.details, ...latestFields },
          attachments: fc.attachments,
          urgent_banner: target.portal_kit.urgent_banner || null,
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
      a.download = `NyayaDoot_${target.department.id}.pdf`;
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
    stopActiveCapture(true);
    setStep("language_pick");
    setTranscript("");
    transcriptRef.current = "";
    setAnalysis(null);
    analysisRef.current = null;
    setSelectedDeptId(null);
    selectedDeptIdRef.current = null;
    setFieldValues({});
    fieldValuesRef.current = {};
    setSkippedFields({});
    skippedFieldsRef.current = {};
    setClarifyIndex(0);
    clarifyIndexRef.current = 0;
    setVoiceEditInput("");
    setVoiceStatus(null);
    setActiveCaption(null);
  };

  const activeProgressIndex =
    step === "language_pick"
      ? 0
      : step === "listen"
      ? 1
      : step === "disambiguate" || step === "clarify"
      ? 2
      : step === "review"
      ? 3
      : 4;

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
      ? pauseBufferActive
        ? "2s Pause Buffer Active..."
        : "Listening Now"
      : micVisualState === "welcoming"
      ? "Voice Agent Greeting..."
      : handsFreeVoice
      ? "Hands-Free Voice Mode Ready"
      : "Ready — Zero Login Required";

  const isHomeOrListen = step === "language_pick" || step === "listen";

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
            className={`btn-mute ${handsFreeVoice ? "" : "muted"}`}
            onClick={() => setHandsFreeVoice((prev) => !prev)}
            title="Toggle automatic voice-driven progression"
          >
            {handsFreeVoice ? "🎙️ Hands-Free On" : "🖐️ Manual Mode"}
          </button>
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

      {isHomeOrListen && (
        <section className="card opening-card">
          <div className="lang-pills" role="group" aria-label="Select speaking language">
            <button
              type="button"
              className={`lang-pill ${selectedLang === "auto" ? "selected" : ""}`}
              onClick={() => {
                setSelectedLang("auto");
                selectedLangRef.current = "auto";
              }}
            >
              🌐 Auto-Detect
            </button>
            {languages.map((lang) => (
              <div
                key={lang.code}
                className={`lang-pill-wrap ${selectedLang === lang.code ? "selected" : ""}`}
              >
                <button
                  type="button"
                  className="lang-pill"
                  onClick={() => handleLanguageAudioLabel(lang)}
                >
                  {lang.label}
                </button>
                <button
                  type="button"
                  className="btn-lang-audio"
                  aria-label={`Hear ${lang.label} greeting`}
                  title="Hear greeting in this language"
                  onClick={() => handleLanguageAudioLabel(lang)}
                >
                  🔊
                </button>
              </div>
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
                  ? "Namaste..."
                  : micVisualState === "recording"
                  ? "Listening — Tap to Stop"
                  : "Tap Once & Speak"}
              </span>
            </button>

            {micVisualState === "recording" && (
              <>
                <div className="waveform-wrap" aria-label="Live voice waveform">
                  {waveformBars.map((h, i) => (
                    <span
                      key={i}
                      className="waveform-bar"
                      style={{ height: `${h}px` }}
                    />
                  ))}
                </div>
                {pauseBufferActive && (
                  <span className="pause-buffer-chip">
                    2-sec pause buffer — finishing turn...
                  </span>
                )}
              </>
            )}

            <p className="hero-hint">
              Tap once, tell your problem, and NyayaDoot will ask your name, place, and duration by voice automatically.
            </p>
          </div>

          <div className="wispr-row">
            <button
              type="button"
              className={`wispr-toggle ${wisprFlowMode ? "active" : ""}`}
              onClick={() => setWisprFlowMode((prev) => !prev)}
            >
              ⚡ {wisprFlowMode ? "Wispr Flow Dictation Mode: ON" : "Using Wispr Flow Dictation?"}
            </button>
          </div>

          <textarea
            rows={3}
            placeholder="Your spoken complaint appears here (or dictate directly with Wispr Flow / type to test)..."
            value={transcript}
            onChange={(e) => {
              setTranscript(e.target.value);
              transcriptRef.current = e.target.value;
              if (step === "language_pick" && e.target.value.trim().length > 0) {
                setStep("listen");
              }
            }}
          />

          <div className="actions">
            <button
              type="button"
              className="btn-primary btn-full"
              disabled={loading || isTranscribing}
              onClick={() => {
                setSelectedDeptId(null);
                selectedDeptIdRef.current = null;
                setFieldValues({});
                fieldValuesRef.current = {};
                setSkippedFields({});
                skippedFieldsRef.current = {};
                runAnalyze({ deptId: null, overrideFieldValues: {} });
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
                    selectedLangRef.current = p.language;
                    setTranscript(p.text);
                    transcriptRef.current = p.text;
                    setSelectedDeptId(null);
                    selectedDeptIdRef.current = null;
                    setFieldValues({});
                    fieldValuesRef.current = {};
                    setSkippedFields({});
                    skippedFieldsRef.current = {};
                    setVoiceStatus(null);
                    setStep("listen");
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
          <p>
            {analysis.disambiguate_prompt}{" "}
            {isListening && listeningField === "__disambiguate__" && (
              <strong>(Listening for option 1, 2, or 3...)</strong>
            )}
          </p>

          <button
            type="button"
            className="btn-secondary"
            style={{ marginBottom: "12px" }}
            onClick={() => {
              const optionsSpeech = analysis.candidate_departments
                .map((c, idx) => `${idx + 1}: ${c.short_title}`)
                .join(". ");
              speakText(`${analysis.disambiguate_prompt} ${optionsSpeech}`, analysis.language, () => {
                if (handsFreeRef.current) startSpeechCapture("__disambiguate__");
              });
            }}
          >
            🔊 Read Options Aloud
          </button>

          <div className="tap-cards">
            {analysis.candidate_departments.map((cand, idx) => (
              <button
                key={cand.id}
                type="button"
                className="tap-card"
                disabled={loading}
                onClick={() => {
                  stopActiveCapture(true);
                  setSelectedDeptId(cand.id);
                  selectedDeptIdRef.current = cand.id;
                  runAnalyze({ deptId: cand.id });
                }}
              >
                <div className="tap-card-title">
                  {idx + 1}. {cand.short_title}
                </div>
                <div className="tap-card-desc">{cand.description}</div>
                <div className="tap-card-portal">{cand.portal}</div>
              </button>
            ))}
          </div>

          <div className="actions">
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                stopActiveCapture(true);
                setStep("listen");
              }}
            >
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
                {isReadingAll ? "⏹ Stop Reading" : "🔊 Read All"}
              </button>
            )}
          </div>
          <h2>Clarify Missing Facts</h2>
          <div className="clarify-progress">
            Question {Math.min(clarifyIndex + 1, analysis.clarifying_questions.length)} of{" "}
            {analysis.clarifying_questions.length} ·{" "}
            {isListening && listeningField
              ? "🎙️ Listening for your answer (or say Skip)..."
              : 'Say "Skip" or "I don\'t know" anytime'}
          </div>

          {analysis.clarifying_questions.map((q, idx) => {
            const isActive = idx === clarifyIndex;
            const isHighlighted =
              isActive || listeningField === q.field || activeSpokenField === q.field;
            if (!isActive && !(fieldValues[q.field] || "").trim()) {
              return null;
            }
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
                      className={`btn-icon ${activeSpokenField === q.field ? "speaking" : ""}`}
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
                  onChange={(e) => {
                    const next = { ...fieldValuesRef.current, [q.field]: e.target.value };
                    fieldValuesRef.current = next;
                    setFieldValues(next);
                  }}
                  placeholder={q.placeholder}
                />
                {isActive && (
                  <div className="actions" style={{ marginTop: "8px" }}>
                    <button
                      type="button"
                      className="btn-skip"
                      onClick={() => {
                        stopActiveCapture(true);
                        advanceClarifyQuestion(q.field, true);
                      }}
                    >
                      Skip / I don&apos;t know →
                    </button>
                    {idx < analysis.clarifying_questions.length - 1 && (
                      <button
                        type="button"
                        className="btn-primary"
                        onClick={() => {
                          stopActiveCapture(true);
                          advanceClarifyQuestion(q.field, false);
                        }}
                      >
                        Next Question →
                      </button>
                    )}
                  </div>
                )}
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
                stopActiveCapture(true);
                setStep("listen");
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
                stopActiveCapture(true);
                runAnalyze({
                  deptId: analysis.department.id,
                  skipClarify: true,
                });
              }}
            >
              {loading ? "Generating..." : "Go to Spoken Review →"}
            </button>
          </div>
        </section>
      )}

      {step === "review" && analysis && (
        <>
          <section className="card summary-card">
            <div className="summary-header">
              <h2>1. Plain Summary (Your Language)</h2>
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={() => speakReviewPrompt(analysis)}
              >
                🔊 Read Aloud
              </button>
            </div>
            <p className="summary-text">{analysis.spoken_summary}</p>
            <div className="meta-row">
              <span>
                <strong>Verified Dept:</strong>{" "}
                {analysis.department.short_title || analysis.department.name}
              </span>
              <span>
                <strong>Expected SLA:</strong> {analysis.portal_kit.sla_days} days
              </span>
            </div>

            {analysis.low_confidence_fields && analysis.low_confidence_fields.length > 0 && (
              <div className="low-conf-box">
                <strong>Please double-check these details before PDF export:</strong>
                <ul>
                  {analysis.low_confidence_fields.map((f) => (
                    <li key={f.field}>
                      <strong>{f.label}:</strong> {f.value}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="confirm-voice-card">
              <p>
                {analysis.confirm_prompt ||
                  "Should I create your PDF and portal fields? Say Yes to confirm, or tell me what to change."}
              </p>
              <div className="actions">
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => enterPdfExport(true)}
                >
                  ✓ Yes, Create PDF &amp; Portal Kit →
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={isTranscribing}
                  onClick={() => {
                    if (isListeningReview) {
                      stopActiveCapture(true);
                    } else {
                      startSpeechCapture("__review__");
                    }
                  }}
                >
                  {isListeningReview ? "⏹ Listening... (Tap to Stop)" : "🎙️ Say Yes or Change a Detail"}
                </button>
              </div>
              <div className="voice-edit-row">
                <input
                  value={voiceEditInput}
                  onChange={(e) => setVoiceEditInput(e.target.value)}
                  placeholder='e.g. "Change the district to Gaya" or "Name is Kamla Devi"'
                />
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  disabled={loading || !voiceEditInput.trim()}
                  onClick={() => applyVoiceEdit(voiceEditInput)}
                >
                  Apply Fix
                </button>
              </div>
            </div>
          </section>

          <section className="card">
            <div className="summary-header">
              <h2>2. Formal English Petition (Verified KB)</h2>
            </div>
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
              <h3>Verified Statutes Cited</h3>
              <ul className="statute-list">
                {analysis.verified_statutes.map((s) => (
                  <li key={s.id}>
                    <strong>{s.act}</strong> ({s.section}) — {s.verified_source}
                  </li>
                ))}
              </ul>
            </div>
            <div className="actions">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  stopActiveCapture(true);
                  setClarifyIndex(0);
                  clarifyIndexRef.current = 0;
                  setStep("clarify");
                }}
              >
                ← Back to Details
              </button>
            </div>
          </section>
        </>
      )}

      {step === "export" && analysis && (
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

          <section className="card">
            <div className="summary-header">
              <h2>5. PDF Export &amp; Portal Kit</h2>
              <button
                type="button"
                className="btn-primary btn-sm"
                disabled={downloadingPdf}
                onClick={() => downloadPdf()}
              >
                {downloadingPdf ? "Generating PDF..." : "📄 Download PDF"}
              </button>
            </div>

            <div className="tab-bar">
              <button
                type="button"
                className={`tab-btn ${outputTab === "portal" ? "active" : ""}`}
                onClick={() => setOutputTab("portal")}
              >
                Portal Copy-Paste Kit
              </button>
              <button
                type="button"
                className={`tab-btn ${outputTab === "complaint" ? "active" : ""}`}
                onClick={() => setOutputTab("complaint")}
              >
                Formal Draft &amp; Attachments
              </button>
            </div>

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

            <div className="actions">
              <button type="button" className="btn-secondary" onClick={() => setStep("review")}>
                ← Back to Review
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
