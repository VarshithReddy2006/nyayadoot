import { useEffect, useRef, useState } from "react";

type FlowStep = "speak" | "disambiguate" | "clarify" | "output";

interface LanguageOption {
  code: string;
  label: string;
  shortLabel?: string;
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

const DEFAULT_LANGUAGES: LanguageOption[] = [
  {
    code: "hi-IN",
    label: "हिन्दी (Hindi)",
    shortLabel: "हिन्दी",
    welcome_voice: "नमस्ते! मैं न्यायदूत हूँ। कृपया अपनी समस्या अपनी भाषा में बताइए।",
  },
  {
    code: "bho-IN",
    label: "भोजपुरी (Bhojpuri)",
    shortLabel: "भोजपुरी",
    welcome_voice: "परनाम! हम न्यायदूत बानी। रउआ आपन समस्या आपन भाषा में बताईं।",
  },
  {
    code: "te-IN",
    label: "తెలుగు (Telugu)",
    shortLabel: "తెలుగు",
    welcome_voice: "నమస్కారం! నేను న్యాయదూత్. దయచేసి మీ సమస్యను మీ భాషలో చెప్పండి.",
  },
  {
    code: "bn-IN",
    label: "বাংলা (Bengali)",
    shortLabel: "বাংলা",
    welcome_voice: "নমস্কার! আমি ন্যায়দূত। অনুগ্রহ করে আপনার সমস্যা আপনার নিজের ভাষায় বলুন।",
  },
  {
    code: "mr-IN",
    label: "मराठी (Marathi)",
    shortLabel: "मराठी",
    welcome_voice: "नमस्कार! मी न्यायदूत आहे. कृपया तुमची तक्रार तुमच्या भाषेत सांगा.",
  },
  {
    code: "en-IN",
    label: "English (India)",
    shortLabel: "English",
    welcome_voice: "Namaste! I am NyayaDoot. Please speak your problem in your own words.",
  },
];

const SHORT_LANG_LABELS: Record<string, string> = {
  "hi-IN": "हिन्दी",
  "bho-IN": "भोजपुरी",
  "te-IN": "తెలుగు",
  "bn-IN": "বাংলা",
  "mr-IN": "मराठी",
  "en-IN": "English",
};

const PROGRESS_STEPS = [
  { id: "speak", label: "1. Speak" },
  { id: "clarify", label: "2. Details" },
  { id: "output", label: "3. Draft & PDF" },
] as const;

export default function App() {
  const [step, setStep] = useState<FlowStep>("speak");
  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [languages, setLanguages] = useState<LanguageOption[]>(DEFAULT_LANGUAGES);
  const [presets, setPresets] = useState<PresetOption[]>([]);
  const [showAllPresets, setShowAllPresets] = useState(false);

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
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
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
      .then((data) => {
        if (Array.isArray(data) && data.length > 0) setLanguages(data);
      })
      .catch(() => null);
    fetch("/api/presets")
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data)) setPresets(data);
      })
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
    utteranceRef.current = null;
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      const synth = window.speechSynthesis;
      if (synth.speaking || synth.pending) {
        synth.cancel();
      }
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

  const speakWithBrowserSynthesis = (
    text: string,
    effectiveLang: string,
    onDone?: () => void,
    spokenFallbackText?: string
  ) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      onDone?.();
      return;
    }
    const synth = window.speechSynthesis;
    if (synth.speaking || synth.pending) {
      synth.cancel();
    }

    const bestVoice = pickBestVoice(effectiveLang);
    // If OS lacks a regional TTS voice for non-Latin scripts, speak a clear English/Hinglish fallback
    // so the user actually hears audio instead of Windows/Chrome silently skipping Devanagari/Telugu.
    const hasNonAscii = /[^\x00-\x7F]/.test(text);
    const shouldUseFallbackSpeech = !bestVoice && hasNonAscii && Boolean(spokenFallbackText);
    const textToSpeak = shouldUseFallbackSpeech ? (spokenFallbackText as string) : text;

    const utter = new SpeechSynthesisUtterance(textToSpeak);
    utter.lang = shouldUseFallbackSpeech ? "en-IN" : effectiveLang;
    if (bestVoice) {
      utter.voice = bestVoice;
    } else if (shouldUseFallbackSpeech) {
      const enVoice = pickBestVoice("en-IN") || pickBestVoice("en-US");
      if (enVoice) utter.voice = enVoice;
    }
    utter.rate = 0.98;
    utteranceRef.current = utter;

    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      if (welcomeTimerRef.current) {
        window.clearTimeout(welcomeTimerRef.current);
        welcomeTimerRef.current = null;
      }
      if (utteranceRef.current === utter) {
        utteranceRef.current = null;
      }
      onDone?.();
    };

    utter.onend = finish;
    utter.onerror = finish;
    const fallbackMs = Math.min(20000, Math.max(6000, textToSpeak.length * 95));
    welcomeTimerRef.current = window.setTimeout(finish, fallbackMs);

    synth.speak(utter);
    if (synth.paused) {
      synth.resume();
    }
  };

  const speakText = (
    text: string,
    lang: string,
    onDone?: () => void,
    spokenFallbackText?: string
  ) => {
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

    // Only hit /api/tts asynchronously when cloud AI keys are configured;
    // otherwise call browser speechSynthesis synchronously to preserve user-gesture activation.
    const shouldTryServerTts =
      Boolean(health?.key_configured) && ttsServerAvailableRef.current !== false;

    if (!shouldTryServerTts) {
      speakWithBrowserSynthesis(cleanText, effectiveLang, onDone, spokenFallbackText);
      return;
    }

    void (async () => {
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
      speakWithBrowserSynthesis(cleanText, effectiveLang, onDone, spokenFallbackText);
    })();
  };

  const applyDetectedLanguage = (detected: string | null | undefined) => {
    if (!detected) return;
    const isSupported = languages.some((l) => l.code === detected);
    if (isSupported && detected !== selectedLang) {
      setSelectedLang(detected);
      const matched = languages.find((l) => l.code === detected);
      setVoiceStatus(`Detected language: ${SHORT_LANG_LABELS[detected] || matched?.label || detected}`);
    }
  };

  const transcribeViaBackend = async (
    audioBlob: Blob,
    mimeType: string,
    targetField: string | null,
    existingLiveText: string
  ) => {
    setIsTranscribing(true);
    setVoiceStatus("Transcribing audio...");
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
            "Voice recognition needs Chrome/Edge or an AI key. You can type below or try a sample."
        );
      } else {
        setVoiceStatus(null);
      }
    } catch {
      if (!existingLiveText) {
        setVoiceStatus("Transcription unavailable. Please type your complaint or try a sample.");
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

  const startMediaFallbackRecorder = async (
    targetField: string | null,
    existingLiveText = ""
  ): Promise<boolean> => {
    const canRecordMedia =
      typeof navigator !== "undefined" &&
      Boolean(navigator.mediaDevices?.getUserMedia) &&
      typeof window.MediaRecorder !== "undefined";

    if (!canRecordMedia) return false;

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
        releaseMediaStream();
        mediaRecorderRef.current = null;
        const liveText = speechTranscriptRef.current.trim() || existingLiveText;
        if (blob.size > 0) {
          void transcribeViaBackend(blob, mime, targetField, liveText);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      return true;
    } catch {
      return false;
    }
  };

  const startSpeechCapture = async (targetField: string | null = null) => {
    setVoiceStatus(null);
    speechTranscriptRef.current = "";
    speechErroredRef.current = false;
    activeTargetFieldRef.current = targetField;

    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    // If cloud keys are configured OR browser SpeechRecognition is missing, record via MediaRecorder
    const preferBackendRecorder = !SpeechRecognition || Boolean(health?.key_configured);

    if (preferBackendRecorder && health?.key_configured) {
      const started = await startMediaFallbackRecorder(targetField);
      if (started) {
        setIsListening(true);
        setListeningField(targetField);
        return;
      }
    }

    // Use browser SpeechRecognition cleanly WITHOUT opening a conflicting getUserMedia stream simultaneously
    if (SpeechRecognition) {
      try {
        const rec = new SpeechRecognition();
        rec.lang = resolveSpeechLang(selectedLang);
        rec.interimResults = true;
        rec.continuous = targetField === null;

        let finalText = "";

        rec.onresult = (event: any) => {
          let interimText = "";
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const piece = event.results[i][0].transcript;
            if (event.results[i].isFinal) {
              finalText += piece + " ";
            } else {
              interimText += piece;
            }
          }
          const cleaned = `${finalText}${interimText}`.trim();
          speechTranscriptRef.current = cleaned;
          if (targetField) {
            setFieldValues((prev) => ({ ...prev, [targetField]: cleaned }));
          } else {
            setTranscript(cleaned);
          }
        };

        rec.onerror = (ev: any) => {
          speechErroredRef.current = true;
          const errCode = ev?.error || "";
          if (errCode === "not-allowed" || errCode === "service-not-allowed") {
            setVoiceStatus("Microphone permission denied. Please allow mic access or type below.");
          } else if (errCode === "no-speech") {
            setVoiceStatus("Didn't catch speech. Tap the mic and speak clearly, or type below.");
          } else if (errCode === "network") {
            setVoiceStatus(
              "Browser speech service unreachable here. Please type below or try a sample."
            );
          } else {
            setVoiceStatus("Could not capture speech clearly. Try again or type below.");
          }
          setIsListening(false);
          setListeningField(null);
        };

        rec.onend = () => {
          setIsListening(false);
          setListeningField(null);
          recognitionRef.current = null;
        };

        recognitionRef.current = rec;
        rec.start();
        setIsListening(true);
        setListeningField(targetField);
        return;
      } catch {
        speechErroredRef.current = true;
      }
    }

    // Fallback to MediaRecorder if SpeechRecognition is unsupported or failed to start
    const startedFallback = await startMediaFallbackRecorder(targetField);
    if (startedFallback) {
      setIsListening(true);
      setListeningField(targetField);
    } else {
      setVoiceStatus(
        "Voice capture isn't supported in this browser. Please type your problem or pick a sample below."
      );
    }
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
      "Namaste! I am NyayaDoot. Please speak your problem in your own words.";
    const fallbackWelcome =
      "Namaste! I am NyayaDoot. Please speak your problem in your own language.";

    setIsWelcoming(true);
    speakText(
      welcomeMsg,
      selectedLang,
      () => {
        setIsWelcoming(false);
        void startSpeechCapture(null);
      },
      fallbackWelcome
    );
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
    void startSpeechCapture(fieldKey);
  };

  const readSingleClarifyQuestion = (q: ClarifyingQuestion, lang: string) => {
    readingAllCancelRef.current = true;
    setIsReadingAll(false);
    setActiveSpokenField(q.field);
    speakText(
      q.prompt,
      lang,
      () => {
        setActiveSpokenField((prev) => (prev === q.field ? null : prev));
      },
      `Please share: ${q.label}`
    );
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
      const q = queue[index];
      setActiveSpokenField(q.field);
      speakText(
        q.prompt,
        analysis.language,
        () => {
          if (readingAllCancelRef.current) {
            setIsReadingAll(false);
            setActiveSpokenField(null);
            return;
          }
          speakNext(index + 1);
        },
        `Please share: ${q.label}`
      );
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
      setVoiceStatus("Tap the mic and speak your complaint, or pick a sample below.");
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
      if (!res.ok) {
        setVoiceStatus("Could not analyze right now. Please try again.");
        return;
      }
      const data: AnalysisResult = await res.json();
      if (data.needs_retry) {
        setVoiceStatus(data.retry_reason || "Please share a little more detail.");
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
        speakText(
          `${data.disambiguate_prompt} ${optionsSpeech}`,
          data.language,
          undefined,
          `Please tap the matching department: ${optionsSpeech}`
        );
        return;
      }

      if (data.clarifying_questions.length > 0 && !opts?.skipClarify) {
        setStep("clarify");
        const firstQ = data.clarifying_questions[0];
        setActiveSpokenField(firstQ.field);
        speakText(
          firstQ.prompt,
          data.language,
          () => {
            setActiveSpokenField((prev) => (prev === firstQ.field ? null : prev));
          },
          `Please share: ${firstQ.label}`
        );
        return;
      }

      setStep("output");
      speakText(
        data.spoken_summary,
        data.language,
        undefined,
        `Summary ready for ${data.department.short_title || data.department.name}.`
      );
    } catch {
      setVoiceStatus("Cannot reach NyayaDoot backend. Make sure the server is running.");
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
        setVoiceStatus(`PDF generation failed (HTTP ${res.status}). Please try again.`);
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
      setVoiceStatus("Could not download PDF. Please check server connection.");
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

  const visiblePresets = showAllPresets ? presets : presets.slice(0, 3);

  return (
    <div className="container">
      <header className="header">
        <div className="brand">
          <h1>
            NyayaDoot <span>न्यायदूत</span>
          </h1>
          <p>Speak your problem. Get a ready complaint.</p>
        </div>
        <button
          type="button"
          className={`btn-mute ${isMuted ? "muted" : ""}`}
          onClick={() => {
            const nextMuted = !isMuted;
            setIsMuted(nextMuted);
            if (nextMuted) {
              readingAllCancelRef.current = true;
              setIsReadingAll(false);
              setActiveSpokenField(null);
              stopAllAudio();
            }
          }}
          aria-label={isMuted ? "Unmute voice agent" : "Mute voice agent"}
        >
          {isMuted ? "🔇 Muted" : "🔊 Voice"}
        </button>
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
        <div className="caption-card" role="region" aria-live="polite" aria-label="Voice Caption">
          <div className="caption-head">
            <span>NyayaDoot</span>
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
            {languages.map((lang) => (
              <button
                key={lang.code}
                type="button"
                className={`lang-pill ${selectedLang === lang.code ? "selected" : ""}`}
                onClick={() => setSelectedLang(lang.code)}
              >
                {SHORT_LANG_LABELS[lang.code] || lang.shortLabel || lang.label}
              </button>
            ))}
            <button
              type="button"
              className={`lang-pill ${selectedLang === "auto" ? "selected" : ""}`}
              onClick={() => setSelectedLang("auto")}
            >
              Auto
            </button>
          </div>

          <div className="hero-mic-wrap">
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
                  ? "Speaking..."
                  : micVisualState === "recording"
                  ? "Listening — Tap to Stop"
                  : "Tap to Speak"}
              </span>
            </button>
            <p className="hero-hint">
              No login needed. Speak naturally — we find the right department for you.
            </p>
          </div>

          <textarea
            rows={3}
            placeholder="Your spoken words appear here (or type directly)..."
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
              {loading ? "Drafting Complaint..." : "Continue →"}
            </button>
          </div>

          {presets.length > 0 && (
            <div className="preset-section">
              <div className="preset-top-row">
                <span className="preset-heading">Try a sample</span>
                {presets.length > 3 && (
                  <button
                    type="button"
                    className="btn-link"
                    onClick={() => setShowAllPresets((prev) => !prev)}
                  >
                    {showAllPresets ? "Show less" : `All ${presets.length}`}
                  </button>
                )}
              </div>
              <div className="preset-row">
                {visiblePresets.map((p) => (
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
          )}
        </section>
      )}

      {step === "disambiguate" && analysis && (
        <section className="card">
          <h2>Which issue matches best?</h2>
          <p className="subtext">{analysis.disambiguate_prompt}</p>

          <button
            type="button"
            className="btn-secondary btn-sm"
            style={{ marginBottom: "12px" }}
            onClick={() => {
              const optionsSpeech = analysis.candidate_departments
                .map((c, idx) => `${idx + 1}: ${c.short_title}`)
                .join(". ");
              speakText(
                `${analysis.disambiguate_prompt} ${optionsSpeech}`,
                analysis.language,
                undefined,
                `Choose one: ${optionsSpeech}`
              );
            }}
          >
            🔊 Read Options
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
              ← Back
            </button>
          </div>
        </section>
      )}

      {step === "clarify" && analysis && (
        <section className="card">
          <div className="dept-badge">
            {analysis.department.short_title || analysis.department.name}
          </div>
          <div className="clarify-header-row">
            <h2>Quick Missing Details</h2>
            <button
              type="button"
              className={`btn-secondary btn-sm ${isReadingAll ? "active-read-all" : ""}`}
              onClick={readAllClarifyQuestions}
            >
              {isReadingAll ? "⏹ Stop" : "🔊 Read All"}
            </button>
          </div>
          <p className="subtext">
            Needed so <strong>{analysis.department.portal}</strong> accepts your complaint:
          </p>

          {analysis.clarifying_questions.map((q) => {
            const isActiveField =
              (isListening && listeningField === q.field) || activeSpokenField === q.field;
            return (
              <div
                key={q.field}
                className={`clarify-item ${isActiveField ? "active-clarify" : ""}`}
              >
                <div className="clarify-label-row">
                  <label htmlFor={`field-${q.field}`}>
                    <strong>{q.prompt}</strong>
                    <span className="field-sub">{q.label}</span>
                  </label>
                  <div className="mini-voice-btns">
                    <button
                      type="button"
                      className={`btn-icon ${activeSpokenField === q.field ? "speaking" : ""}`}
                      aria-label={`Read question for ${q.label}`}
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
                stopAllAudio();
                setStep("speak");
              }}
            >
              ← Back
            </button>
            <button
              type="button"
              className="btn-primary"
              disabled={loading || isTranscribing}
              onClick={() => {
                readingAllCancelRef.current = true;
                setIsReadingAll(false);
                setActiveSpokenField(null);
                stopAllAudio();
                runAnalyze({
                  deptId: analysis.department.id,
                  skipClarify: true,
                });
              }}
            >
              {loading ? "Drafting..." : "Confirm & Draft →"}
            </button>
          </div>
        </section>
      )}

      {step === "output" && analysis && (
        <>
          {analysis.portal_kit.urgent_banner && (
            <div className={`urgent-banner ${analysis.portal_kit.urgent_banner.level}`}>
              <div className="urgent-title">{analysis.portal_kit.urgent_banner.title}</div>
              <p>{analysis.portal_kit.urgent_banner.message}</p>
              {analysis.portal_kit.urgent_banner.helpline && (
                <a
                  className="btn-helpline"
                  href={`tel:${analysis.portal_kit.urgent_banner.helpline}`}
                >
                  📞 Call {analysis.portal_kit.urgent_banner.helpline}
                </a>
              )}
            </div>
          )}

          <section className="card summary-card">
            <div className="summary-header">
              <h2>1. Short Summary</h2>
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
                <strong>Timeline:</strong> {analysis.portal_kit.sla_days} days
              </span>
            </div>
          </section>

          <section className="card">
            <div className="summary-header">
              <h2>2. Formal Complaint</h2>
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
                Formal Draft
              </button>
              <button
                type="button"
                className={`tab-btn ${outputTab === "portal" ? "active" : ""}`}
                onClick={() => setOutputTab("portal")}
              >
                Portal Copy Kit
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

                <h3>Legal Basis</h3>
                <ul className="statute-list">
                  {analysis.verified_statutes.map((s) => (
                    <li key={s.id}>
                      <strong>{s.act}</strong> ({s.section}) — {s.verified_source}
                    </li>
                  ))}
                </ul>

                <h3>Attachments Checklist</h3>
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
                    <strong>Portal:</strong> {analysis.portal_kit.target_portal}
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
                  {analysis.portal_kit.character_count} / {analysis.portal_kit.character_limit}{" "}
                  characters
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
                New Complaint
              </button>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
