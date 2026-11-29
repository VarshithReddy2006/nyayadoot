import { useEffect, useRef, useState } from "react";

type OrbState = "idle" | "speaking" | "listening" | "thinking";
type ViewMode = "session" | "output";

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
  prompt_en?: string;
}

interface UrgentBanner {
  level: "critical" | "warning" | "info";
  title: string;
  message: string;
  helpline?: string;
}

interface ChatTurn {
  id: string;
  role: "agent" | "user";
  textLocal: string;
  textEn?: string;
  lang?: string;
}

interface DepartmentInfo {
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
}

interface AnalysisResult {
  needs_retry: boolean;
  retry_reason?: string;
  analysis_engine: string;
  language: string;
  detected_language?: string;
  detected_language_label?: string;
  confidence: number;
  low_confidence_warning: boolean;
  needs_disambiguation: boolean;
  disambiguate_prompt: string;
  disambiguate_prompt_en?: string;
  candidate_departments: CandidateDepartment[];
  department: DepartmentInfo;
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
  spoken_summary_en?: string;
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

interface AgentTurnResponse {
  detected_language?: string;
  detected_language_label?: string;
  user_transcript_local?: string;
  user_transcript_en?: string;
  reply_local?: string;
  reply_en?: string;
  department?: DepartmentInfo;
  known_facts?: Record<string, string>;
  ready_to_draft?: boolean;
  needs_disambiguation?: boolean;
  candidate_departments?: CandidateDepartment[];
  // Full draft fields when ready_to_draft === true
  spoken_summary?: string;
  spoken_summary_en?: string;
  formal_complaint?: AnalysisResult["formal_complaint"];
  portal_kit?: AnalysisResult["portal_kit"];
  verified_statutes?: AnalysisResult["verified_statutes"];
  extracted_facts?: AnalysisResult["extracted_facts"];
  analysis_engine?: string;
  confidence?: number;
  low_confidence_warning?: boolean;
  disambiguate_prompt?: string;
  disambiguate_prompt_en?: string;
  clarifying_questions?: ClarifyingQuestion[];
  language?: string;
  needs_retry?: boolean;
  retry_reason?: string;
}

const WELCOME_EN =
  "Namaste! I am NyayaDoot. Tell me your problem in any Indian language you speak.";
const WELCOME_HI =
  "नमस्ते! मैं न्यायदूत हूँ। आप अपनी समस्या अपनी किसी भी भाषा में बोलकर बताइए।";

const LANG_BADGE_LABELS: Record<string, string> = {
  "hi-IN": "हिन्दी · Hindi",
  "bho-IN": "भोजपुरी · Bhojpuri",
  "te-IN": "తెలుగు · Telugu",
  "bn-IN": "বাংলা · Bengali",
  "mr-IN": "मराठी · Marathi",
  "en-IN": "English · Indian English",
};

const FIELD_LOCALIZED_PROMPTS: Record<string, Record<string, string>> = {
  complainant_name: {
    "hi-IN": "कृपया शिकायतकर्ता का पूरा नाम बताएं।",
    "bho-IN": "रउआ आपन पूरा नाम बता दीं।",
    "te-IN": "దయచేసి ఫిర్యాదుదారుడి పూర్తి పేరు చెప్పండి.",
    "bn-IN": "অনুগ্রহ করে অভিযোগকারীর পুরো নাম বলুন।",
    "mr-IN": "कृपया तक्रारदाराचे पूर्ण नाव सांगा.",
    "en-IN": "Please share the complainant's full name.",
  },
  age: {
    "hi-IN": "कृपया शिकायतकर्ता की उम्र (वर्षों में) बताएं।",
    "bho-IN": "रउआ आपन उमर (साल में) बता दीं।",
    "te-IN": "దయచేసి ఫిర్యాదుదారుడి వయస్సు (సంవత్సరాలలో) చెప్పండి.",
    "bn-IN": "অনুগ্রহ করে অভিযোগকারীর বয়স (বছরে) বলুন।",
    "mr-IN": "कृपया तक्रारदाराचे वय (वर्षांत) सांगा.",
    "en-IN": "Please share the complainant's age (in years).",
  },
  location: {
    "hi-IN": "कृपया अपना जिला, ब्लॉक, वार्ड या पूरा पता बताएं।",
    "bho-IN": "रउआ आपन जिला, ब्लॉक भा वार्ड नंबर बता दीं।",
    "te-IN": "దయచేసి మీ జిల్లా, మండలం లేదా వార్డు నంబర్ చెప్పండి.",
    "bn-IN": "অনুগ্রহ করে আপনার জেলা, ব্লক বা ওয়ার্ড নম্বর বলুন।",
    "mr-IN": "कृपया तुमचा जिल्हा, तालुका किंवा प्रभाग क्रमांक सांगा.",
    "en-IN": "Please share your district, block, ward, or full address.",
  },
};

const FIELD_EN_PROMPTS: Record<string, string> = {
  complainant_name: "Please share the complainant's full name.",
  age: "Please share the complainant's age (in years).",
  location: "Please share your district, block, ward, or full address.",
  duration: "Since how many days or months has this issue been pending?",
  bank_name: "Which Bank, NBFC, or UPI app is involved in this dispute?",
  utr_number: "Please share the UTR or Transaction Reference Number.",
  incident_date: "On what date did the incident or transaction happen?",
  first_complaint_date:
    "When did you first complain to the bank in writing (for RBI's 30-day rule)?",
  fraud_type: "How did the cyber scam happen (e.g., OTP call, phishing link, QR scam)?",
  incident_datetime: "What was the exact date and time of the scam transaction?",
  suspect_details: "Share the fraudster's phone number, UPI ID, or account if known.",
  ration_card_no: "Please share your Ration Card Number and card type (AAY / PHH).",
  dealer_name: "Please share the Fair Price Shop (FPS) dealer's name or ward number.",
  job_card_no: "Please share your MGNREGA Job Card Number or worksite name.",
  days_worked: "How many days did you work, and during which dates?",
  employer_name: "Please share the Gram Panchayat, employer, or contractor name.",
  police_station: "Which Police Station (Thana) refused to register your FIR?",
  refusal_date: "On what date did the police station refuse to register the FIR?",
  accused_details: "Please share the accused person's name or details, if known.",
  hospital_name: "What is the name and city of the hospital?",
  pmjay_id: "Please share your Ayushman Bharat / PM-JAY ID number.",
  certificate_type:
    "Which certificate or service is delayed (Caste, Income, Domicile, or Land Mutation)?",
  application_no: "Please share your Application or Acknowledgement Number.",
  consumer_no: "Please share your Electricity Consumer / CA Number.",
  company_name: "Please share the seller, brand, or company name.",
  target_authority: "Which public authority or office should receive this RTI?",
  pension_id: "Please share your Pension / Beneficiary ID if available.",
};

const FIELD_CHIP_LABELS: Record<string, string> = {
  complainant_name: "Name",
  name: "Name",
  age: "Age",
  location: "Location",
  duration: "Duration",
  amount: "Amount",
  bank_name: "Bank/App",
  utr_number: "UTR/Ref",
  incident_date: "Date",
  first_complaint_date: "Bank Complaint Date",
  fraud_type: "Fraud Type",
  incident_datetime: "Incident Time",
  suspect_details: "Suspect",
  ration_card_no: "Ration Card",
  dealer_name: "Dealer",
  job_card_no: "Job Card",
  days_worked: "Days Worked",
  employer_name: "Employer",
  police_station: "Police Station",
  refusal_date: "Refusal Date",
  hospital_name: "Hospital",
  pmjay_id: "PM-JAY ID",
  certificate_type: "Certificate",
  application_no: "Application No.",
  consumer_no: "Consumer No.",
  company_name: "Company",
  target_authority: "Authority",
};

const VAD_SILENCE_MS = 1850;
const VAD_RMS_THRESHOLD = 0.022;

export default function App() {
  const [viewMode, setViewMode] = useState<ViewMode>("session");
  const [orbState, setOrbState] = useState<OrbState>("idle");
  const [micLevel, setMicLevel] = useState(0);
  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [presets, setPresets] = useState<PresetOption[]>([]);
  const [showAllPresets, setShowAllPresets] = useState(false);

  const [detectedLang, setDetectedLang] = useState<string | null>(null);
  const [detectedLangLabel, setDetectedLangLabel] = useState<string | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const [hasWelcomed, setHasWelcomed] = useState(false);
  const [conversationFeed, setConversationFeed] = useState<ChatTurn[]>([]);
  const [typedInput, setTypedInput] = useState("");
  const [liveSpeechCaption, setLiveSpeechCaption] = useState("");
  const [showTypeBar, setShowTypeBar] = useState(false);

  const [knownFacts, setKnownFacts] = useState<Record<string, string>>({});
  const [activeDepartment, setActiveDepartment] = useState<DepartmentInfo | null>(null);
  const [pendingDisambiguation, setPendingDisambiguation] =
    useState<CandidateDepartment[] | null>(null);
  const [activeQuestion, setActiveQuestion] = useState<ClarifyingQuestion | null>(null);
  const [skippedFields, setSkippedFields] = useState<string[]>([]);
  const [analysis, setAnalysis] = useState<AnalysisResult | null>(null);

  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const [outputTab, setOutputTab] = useState<"complaint" | "portal">("complaint");

  // Mutable refs for asynchronous audio/VAD/turn callbacks
  const knownFactsRef = useRef<Record<string, string>>({});
  const activeDeptRef = useRef<DepartmentInfo | null>(null);
  const narrativeRef = useRef<string>("");
  const activeQuestionRef = useRef<ClarifyingQuestion | null>(null);
  const skippedFieldsRef = useRef<string[]>([]);
  const detectedLangRef = useRef<string | null>(null);
  const conversationFeedRef = useRef<ChatTurn[]>([]);
  const agentTurnSupportedRef = useRef<boolean | null>(null);
  const isMutedRef = useRef<boolean>(false);

  const recognitionRef = useRef<any>(null);
  const speechTranscriptRef = useRef<string>("");
  const speechSilenceTimerRef = useRef<number | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const mediaChunksRef = useRef<BlobPart[]>([]);
  const audioContextRef = useRef<AudioContext | null>(null);
  const vadRafRef = useRef<number | null>(null);
  const captureCancelledRef = useRef<boolean>(false);

  const welcomeTimerRef = useRef<number | null>(null);
  const welcomeCancelledRef = useRef<boolean>(false);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);
  const ttsServerAvailableRef = useRef<boolean | null>(null);
  const voicesRef = useRef<SpeechSynthesisVoice[]>([]);
  const feedEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    knownFactsRef.current = knownFacts;
  }, [knownFacts]);

  useEffect(() => {
    activeDeptRef.current = activeDepartment;
  }, [activeDepartment]);

  useEffect(() => {
    activeQuestionRef.current = activeQuestion;
  }, [activeQuestion]);

  useEffect(() => {
    skippedFieldsRef.current = skippedFields;
  }, [skippedFields]);

  useEffect(() => {
    detectedLangRef.current = detectedLang;
  }, [detectedLang]);

  useEffect(() => {
    conversationFeedRef.current = conversationFeed;
    feedEndRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [conversationFeed]);

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  useEffect(() => {
    fetch("/api/health")
      .then((r) => r.json())
      .then(setHealth)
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
      welcomeCancelledRef.current = true;
      captureCancelledRef.current = true;
      stopAllAudio();
      cleanupCaptureResources();
    };
  }, []);

  const appendFeedTurn = (turn: Omit<ChatTurn, "id">) => {
    setConversationFeed((prev) => [
      ...prev,
      { ...turn, id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}` },
    ]);
  };

  const cleanupCaptureResources = () => {
    if (speechSilenceTimerRef.current) {
      window.clearTimeout(speechSilenceTimerRef.current);
      speechSilenceTimerRef.current = null;
    }
    if (vadRafRef.current !== null) {
      window.cancelAnimationFrame(vadRafRef.current);
      vadRafRef.current = null;
    }
    if (audioContextRef.current) {
      void audioContextRef.current.close().catch(() => null);
      audioContextRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    setMicLevel(0);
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
    const fallbackMs = Math.min(20000, Math.max(7500, textToSpeak.length * 100));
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
    stopAllAudio();

    if (isMutedRef.current) {
      onDone?.();
      return;
    }

    const effectiveLang = resolveSpeechLang(lang);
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

  const applyDetectedLanguage = (langCode: string | null | undefined, label?: string) => {
    if (!langCode || langCode === "auto") return;
    detectedLangRef.current = langCode;
    setDetectedLang(langCode);
    if (label) {
      setDetectedLangLabel(label);
    } else if (LANG_BADGE_LABELS[langCode]) {
      setDetectedLangLabel(LANG_BADGE_LABELS[langCode]);
    } else {
      setDetectedLangLabel(langCode);
    }
  };

  const getQuestionPromptPair = (
    q: ClarifyingQuestion,
    lang: string
  ): { primary: string; english: string } => {
    const localized =
      q.prompt ||
      FIELD_LOCALIZED_PROMPTS[q.field]?.[lang] ||
      FIELD_LOCALIZED_PROMPTS[q.field]?.["en-IN"] ||
      `Please share: ${q.label}`;
    const english =
      q.prompt_en ||
      FIELD_EN_PROMPTS[q.field] ||
      FIELD_LOCALIZED_PROMPTS[q.field]?.["en-IN"] ||
      `Please share your ${q.label}.`;
    return { primary: localized, english };
  };

  const buildQuestionsQueue = (
    data: AnalysisResult,
    currentValues: Record<string, string>
  ): ClarifyingQuestion[] => {
    const lang = data.language || detectedLangRef.current || "en-IN";
    const skipped = new Set(skippedFieldsRef.current);
    const merged: Record<string, string> = {
      ...data.extracted_facts.fields,
      ...currentValues,
    };
    if (data.extracted_facts.complainant_name && !merged.complainant_name) {
      merged.complainant_name = data.extracted_facts.complainant_name;
    }
    if (data.extracted_facts.location && !merged.location) {
      merged.location = data.extracted_facts.location;
    }

    const queue: ClarifyingQuestion[] = [];
    const seen = new Set<string>();

    const addFieldIfMissing = (
      field: string,
      label: string,
      placeholder: string,
      existing?: ClarifyingQuestion
    ) => {
      if (seen.has(field) || skipped.has(field)) return;
      if ((merged[field] || "").trim()) return;
      seen.add(field);
      const localPrompt =
        existing?.prompt ||
        FIELD_LOCALIZED_PROMPTS[field]?.[lang] ||
        FIELD_LOCALIZED_PROMPTS[field]?.["en-IN"] ||
        `Please share ${label}.`;
      const enPrompt =
        existing?.prompt_en || FIELD_EN_PROMPTS[field] || `Please share ${label}.`;
      queue.push({
        field,
        label: existing?.label || label,
        placeholder: existing?.placeholder || placeholder,
        prompt: localPrompt,
        prompt_en: enPrompt,
      });
    };

    const backendByField = new Map(data.clarifying_questions.map((q) => [q.field, q]));

    addFieldIfMissing(
      "complainant_name",
      "Complainant Name",
      "e.g. Kamla Devi",
      backendByField.get("complainant_name")
    );
    addFieldIfMissing("age", "Age (Years)", "e.g. 54", backendByField.get("age"));
    addFieldIfMissing(
      "location",
      "Location / Ward / District",
      "e.g. Ward 14, Patna",
      backendByField.get("location")
    );

    for (const q of data.clarifying_questions) {
      addFieldIfMissing(q.field, q.label, q.placeholder, q);
    }

    return queue;
  };

  const buildEnglishSummaryFallback = (
    data: AnalysisResult,
    factsOverride?: Record<string, string>
  ): string => {
    if (data.spoken_summary_en) return data.spoken_summary_en;
    const facts = factsOverride || knownFactsRef.current;
    const deptName = data.department.short_title || data.department.name;
    const name =
      facts.complainant_name ||
      facts.name ||
      data.extracted_facts?.complainant_name ||
      "Citizen Applicant";
    const loc =
      facts.location || data.extracted_facts?.location || "Not specified";
    const laws =
      data.verified_statutes
        ?.slice(0, 2)
        .map((s) => s.act)
        .join(", ") || "Citizen Grievance Charter";
    return `Prepared for ${deptName} (${data.department.portal}). Complainant: ${name}. Location: ${loc}. Applicable law: ${laws}.`;
  };

  const enterFinalOutput = (data: AnalysisResult, factsForSummary: Record<string, string>) => {
    setAnalysis(data);
    setActiveQuestion(null);
    setPendingDisambiguation(null);
    setViewMode("output");

    const resolvedLang = data.detected_language || data.language || detectedLangRef.current || "en-IN";
    applyDetectedLanguage(resolvedLang, data.detected_language_label);
    const summaryEn =
      resolvedLang !== "en-IN" ? buildEnglishSummaryFallback(data, factsForSummary) : undefined;

    setOrbState("speaking");
    speakText(
      data.spoken_summary,
      resolvedLang,
      () => setOrbState("idle"),
      summaryEn
    );
  };

  const callLegacyAnalyzeFlow = async (opts: {
    userText: string;
    overrideLang?: string;
    deptOverride?: DepartmentInfo | null;
    forceDraftNow?: boolean;
    skipUserEcho?: boolean;
  }) => {
    const trimmed = opts.userText.trim();
    const langHint = opts.overrideLang || detectedLangRef.current || "auto";

    let updatedFacts = { ...knownFactsRef.current };
    const currentQ = activeQuestionRef.current;
    const chosenDept =
      opts.deptOverride !== undefined ? opts.deptOverride : activeDeptRef.current;

    if (!opts.skipUserEcho && trimmed) {
      appendFeedTurn({
        role: "user",
        textLocal: trimmed,
        lang: langHint,
      });
    }

    if (currentQ && trimmed && !opts.forceDraftNow) {
      updatedFacts = { ...updatedFacts, [currentQ.field]: trimmed };
      knownFactsRef.current = updatedFacts;
      setKnownFacts(updatedFacts);
      setActiveQuestion(null);
    } else if (trimmed && !narrativeRef.current) {
      narrativeRef.current = trimmed;
    }

    const analyzeText = narrativeRef.current || trimmed;
    if (!analyzeText) {
      setOrbState("idle");
      setStatusNote("Please tell us your complaint first.");
      return;
    }

    const res = await fetch("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text: analyzeText,
        language: langHint,
        selected_department_id: chosenDept?.id || null,
        field_values: updatedFacts,
        skipClarify: Boolean(opts.forceDraftNow),
      }),
    });

    if (!res.ok) {
      setStatusNote("Could not analyze right now. Please try again.");
      setOrbState("idle");
      return;
    }

    const data: AnalysisResult = await res.json();
    if (data.needs_retry) {
      narrativeRef.current = "";
      const retryEn = data.retry_reason || "Please describe your problem in 1–2 clear sentences.";
      appendFeedTurn({
        role: "agent",
        textLocal: retryEn,
        lang: "en-IN",
      });
      setOrbState("speaking");
      speakText(retryEn, "en-IN", () => {
        setOrbState("idle");
        void startListeningTurn();
      });
      return;
    }

    setAnalysis(data);
    setActiveDepartment(data.department);
    activeDeptRef.current = data.department;

    const resolvedLang = data.detected_language || data.language || "en-IN";
    applyDetectedLanguage(resolvedLang, data.detected_language_label);

    const mergedFacts: Record<string, string> = {
      ...data.extracted_facts.fields,
      ...updatedFacts,
    };
    if (data.extracted_facts.complainant_name && !mergedFacts.complainant_name) {
      mergedFacts.complainant_name = data.extracted_facts.complainant_name;
    }
    if (data.extracted_facts.location && !mergedFacts.location) {
      mergedFacts.location = data.extracted_facts.location;
    }
    if (data.extracted_facts.duration && !mergedFacts.duration) {
      mergedFacts.duration = data.extracted_facts.duration;
    }
    if (data.extracted_facts.amount && !mergedFacts.amount) {
      mergedFacts.amount = data.extracted_facts.amount;
    }
    knownFactsRef.current = mergedFacts;
    setKnownFacts(mergedFacts);

    if (data.needs_disambiguation && !chosenDept) {
      setPendingDisambiguation(data.candidate_departments);
      const enDisambig =
        data.disambiguate_prompt_en ||
        "Your complaint matches more than one department. Please tap the right card below.";
      appendFeedTurn({
        role: "agent",
        textLocal: data.disambiguate_prompt,
        textEn: data.disambiguate_prompt !== enDisambig ? enDisambig : undefined,
        lang: resolvedLang,
      });
      const optionsSpeech = data.candidate_departments
        .map((c, i) => `${i + 1}: ${c.short_title}`)
        .join(". ");
      setOrbState("speaking");
      speakText(
        `${data.disambiguate_prompt} ${optionsSpeech}`,
        resolvedLang,
        () => setOrbState("idle"),
        `${enDisambig} ${optionsSpeech}`
      );
      return;
    }

    const queue = buildQuestionsQueue(data, mergedFacts);
    if (!opts.forceDraftNow && queue.length > 0) {
      const nextQ = queue[0];
      setActiveQuestion(nextQ);
      activeQuestionRef.current = nextQ;
      const pair = getQuestionPromptPair(nextQ, resolvedLang);
      appendFeedTurn({
        role: "agent",
        textLocal: pair.primary,
        textEn: pair.primary !== pair.english ? pair.english : undefined,
        lang: resolvedLang,
      });
      setOrbState("speaking");
      speakText(
        pair.primary,
        resolvedLang,
        () => {
          void startListeningTurn();
        },
        pair.english
      );
      return;
    }

    enterFinalOutput(data, mergedFacts);
  };

  const submitUserTurn = async (opts: {
    audioBlob?: Blob;
    audioMime?: string;
    text?: string;
    overrideLang?: string;
    forceDraftNow?: boolean;
  }) => {
    const rawText = (opts.text || "").trim();
    if (!opts.audioBlob && !rawText && !opts.forceDraftNow) {
      setOrbState("idle");
      return;
    }

    setStatusNote(null);
    setLiveSpeechCaption("");
    setOrbState("thinking");

    const historyPayload = conversationFeedRef.current.map((t) => ({
      role: t.role,
      text_local: t.textLocal,
      text_en: t.textEn,
    }));

    // 1. Try unified conversational endpoint POST /api/agent/turn first (unless known 404)
    if (agentTurnSupportedRef.current !== false) {
      try {
        const formData = new FormData();
        if (opts.audioBlob && opts.audioBlob.size > 0) {
          const mime = opts.audioMime || "audio/webm";
          const ext = mime.includes("mp4") ? "mp4" : mime.includes("wav") ? "wav" : "webm";
          formData.append("audio", opts.audioBlob, `turn.${ext}`);
        }
        if (rawText) formData.append("text", rawText);
        formData.append("language", opts.overrideLang || detectedLangRef.current || "auto");
        formData.append("history", JSON.stringify(historyPayload));
        formData.append("known_facts", JSON.stringify(knownFactsRef.current));
        if (activeDeptRef.current?.id) {
          formData.append("selected_department_id", activeDeptRef.current.id);
        }
        if (opts.forceDraftNow) {
          formData.append("force_draft", "true");
        }

        let res = await fetch("/api/agent/turn", {
          method: "POST",
          body: formData,
        });

        // If backend expects JSON for text-only turns, retry with JSON cleanly
        if ((res.status === 415 || res.status === 422) && !opts.audioBlob) {
          res = await fetch("/api/agent/turn", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              text: rawText,
              language: opts.overrideLang || detectedLangRef.current || "auto",
              history: historyPayload,
              known_facts: knownFactsRef.current,
              selected_department_id: activeDeptRef.current?.id || null,
              force_draft: Boolean(opts.forceDraftNow),
            }),
          });
        }

        if (res.status === 404) {
          agentTurnSupportedRef.current = false;
        } else if (res.ok) {
          agentTurnSupportedRef.current = true;
          const turnData: AgentTurnResponse = await res.json();

          const resolvedLang =
            turnData.detected_language || turnData.language || detectedLangRef.current || "en-IN";
          applyDetectedLanguage(resolvedLang, turnData.detected_language_label);

          const userLocal = turnData.user_transcript_local || rawText;
          if (userLocal) {
            appendFeedTurn({
              role: "user",
              textLocal: userLocal,
              textEn:
                turnData.user_transcript_en && turnData.user_transcript_en !== userLocal
                  ? turnData.user_transcript_en
                  : undefined,
              lang: resolvedLang,
            });
          }

          if (turnData.department) {
            setActiveDepartment(turnData.department);
            activeDeptRef.current = turnData.department;
          }
          const updatedFacts = {
            ...knownFactsRef.current,
            ...(turnData.known_facts || {}),
          };
          knownFactsRef.current = updatedFacts;
          setKnownFacts(updatedFacts);

          if (turnData.needs_disambiguation && turnData.candidate_departments?.length) {
            setPendingDisambiguation(turnData.candidate_departments);
          }

          if (
            turnData.ready_to_draft &&
            turnData.formal_complaint &&
            turnData.portal_kit &&
            turnData.department
          ) {
            const fullResult: AnalysisResult = {
              needs_retry: false,
              analysis_engine: turnData.analysis_engine || "agent-turn",
              language: resolvedLang,
              detected_language: turnData.detected_language,
              detected_language_label: turnData.detected_language_label,
              confidence: turnData.confidence ?? 0.9,
              low_confidence_warning: Boolean(turnData.low_confidence_warning),
              needs_disambiguation: false,
              disambiguate_prompt: turnData.disambiguate_prompt || "",
              disambiguate_prompt_en: turnData.disambiguate_prompt_en,
              candidate_departments: turnData.candidate_departments || [],
              department: turnData.department,
              verified_statutes: turnData.verified_statutes || [],
              extracted_facts: turnData.extracted_facts || {
                complainant_name: updatedFacts.complainant_name || updatedFacts.name || null,
                location: updatedFacts.location || null,
                duration: updatedFacts.duration || null,
                amount: updatedFacts.amount || null,
                raw_narrative: userLocal,
                fields: updatedFacts,
              },
              clarifying_questions: [],
              spoken_summary: turnData.spoken_summary || turnData.reply_local || "",
              spoken_summary_en: turnData.spoken_summary_en || turnData.reply_en,
              formal_complaint: turnData.formal_complaint,
              portal_kit: turnData.portal_kit,
            };
            enterFinalOutput(fullResult, updatedFacts);
            return;
          }

          if (turnData.reply_local || turnData.reply_en) {
            const replyLocal = turnData.reply_local || turnData.reply_en || "";
            const replyEn =
              turnData.reply_en && turnData.reply_en !== replyLocal
                ? turnData.reply_en
                : undefined;
            appendFeedTurn({
              role: "agent",
              textLocal: replyLocal,
              textEn: replyEn,
              lang: resolvedLang,
            });
            setOrbState("speaking");
            speakText(
              replyLocal,
              resolvedLang,
              () => {
                if (turnData.needs_disambiguation) {
                  setOrbState("idle");
                } else {
                  void startListeningTurn();
                }
              },
              replyEn
            );
            return;
          }
        }
      } catch {
        // Network or unavailable /api/agent/turn -> fall back cleanly below
      }
    }

    // 2. Backwards-compatible fallback: /api/transcribe -> /api/analyze (1-by-1)
    try {
      let resolvedText = rawText;
      let resolvedLang = opts.overrideLang || detectedLangRef.current || undefined;

      if (!resolvedText && opts.audioBlob && opts.audioBlob.size > 0) {
        const mime = opts.audioMime || "audio/webm";
        const ext = mime.includes("mp4") ? "mp4" : mime.includes("wav") ? "wav" : "webm";
        const sttForm = new FormData();
        sttForm.append("audio", opts.audioBlob, `recording.${ext}`);
        sttForm.append("language", resolvedLang || "auto");

        const sttRes = await fetch("/api/transcribe", {
          method: "POST",
          body: sttForm,
        });
        const sttData = await sttRes.json();
        if (sttData.detected_language) {
          applyDetectedLanguage(String(sttData.detected_language));
          resolvedLang = String(sttData.detected_language);
        }
        resolvedText = sttData.transcript ? String(sttData.transcript).trim() : "";

        if (!resolvedText && !opts.forceDraftNow) {
          setStatusNote(
            sttData.message ||
              "Could not catch clear speech. Tap the Voice Orb again, or tap 'Type instead'."
          );
          setOrbState("idle");
          return;
        }
      }

      await callLegacyAnalyzeFlow({
        userText: resolvedText,
        overrideLang: resolvedLang,
        forceDraftNow: opts.forceDraftNow,
      });
    } catch {
      setStatusNote("Cannot reach NyayaDoot backend. Make sure the server is running.");
      setOrbState("idle");
    }
  };

  const stopListeningAndSubmit = (cancelSubmission = false) => {
    captureCancelledRef.current = cancelSubmission;

    if (recognitionRef.current) {
      const rec = recognitionRef.current;
      recognitionRef.current = null;
      try {
        rec.stop();
      } catch {
        // ignore
      }
      if (!mediaRecorderRef.current) {
        cleanupCaptureResources();
        const captured = speechTranscriptRef.current.trim();
        speechTranscriptRef.current = "";
        if (cancelSubmission) {
          setOrbState("idle");
          setLiveSpeechCaption("");
          return;
        }
        if (captured) {
          void submitUserTurn({ text: captured });
        } else {
          setOrbState("idle");
          setLiveSpeechCaption("");
          setStatusNote("Didn't hear anything — tap the Voice Orb to speak or use Type instead.");
        }
        return;
      }
    }

    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        cleanupCaptureResources();
        setOrbState("idle");
      }
    } else {
      cleanupCaptureResources();
      setOrbState("idle");
    }
  };

  const startVadMediaRecorder = async (): Promise<boolean> => {
    const canRecord =
      typeof navigator !== "undefined" &&
      Boolean(navigator.mediaDevices?.getUserMedia) &&
      typeof window.MediaRecorder !== "undefined";

    if (!canRecord) return false;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      mediaChunksRef.current = [];
      captureCancelledRef.current = false;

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
        const wasCancelled = captureCancelledRef.current;
        cleanupCaptureResources();
        mediaRecorderRef.current = null;

        if (wasCancelled) {
          setOrbState("idle");
          return;
        }
        if (blob.size > 0) {
          void submitUserTurn({ audioBlob: blob, audioMime: mime });
        } else {
          setOrbState("idle");
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);

      // Web Audio API AnalyserNode for hands-free speech start + ~1.85s trailing silence detection
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        audioContextRef.current = ctx;
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 512;
        source.connect(analyser);

        const dataArray = new Uint8Array(analyser.fftSize);
        let speechStarted = false;
        let speechStartMs = 0;
        let lastSpeechMs = performance.now();

        const monitorVolume = () => {
          if (
            !mediaRecorderRef.current ||
            mediaRecorderRef.current.state === "inactive" ||
            captureCancelledRef.current
          ) {
            return;
          }

          analyser.getByteTimeDomainData(dataArray);
          let sumSq = 0;
          for (let i = 0; i < dataArray.length; i++) {
            const norm = (dataArray[i] - 128) / 128;
            sumSq += norm * norm;
          }
          const rms = Math.sqrt(sumSq / dataArray.length);
          setMicLevel(Math.min(1, rms * 5));

          const now = performance.now();
          if (rms > VAD_RMS_THRESHOLD) {
            if (!speechStarted) {
              if (speechStartMs === 0) speechStartMs = now;
              if (now - speechStartMs >= 120) {
                speechStarted = true;
              }
            }
            lastSpeechMs = now;
          } else {
            speechStartMs = 0;
            if (speechStarted && now - lastSpeechMs >= VAD_SILENCE_MS) {
              stopListeningAndSubmit(false);
              return;
            }
          }

          vadRafRef.current = window.requestAnimationFrame(monitorVolume);
        };

        vadRafRef.current = window.requestAnimationFrame(monitorVolume);
      }

      setOrbState("listening");
      return true;
    } catch {
      cleanupCaptureResources();
      return false;
    }
  };

  const startListeningTurn = async () => {
    setStatusNote(null);
    setLiveSpeechCaption("");
    speechTranscriptRef.current = "";
    captureCancelledRef.current = false;

    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    // Prefer MediaRecorder + AnalyserNode VAD when backend STT/agent-turn is active OR SpeechRecognition is missing.
    // In zero-key local fallback mode with SpeechRecognition available, avoid opening conflicting mic streams.
    const shouldUseVadMediaRecorder =
      !SpeechRecognition ||
      Boolean(health?.key_configured) ||
      agentTurnSupportedRef.current === true;

    if (shouldUseVadMediaRecorder) {
      const started = await startVadMediaRecorder();
      if (started) return;
    }

    if (SpeechRecognition) {
      try {
        const rec = new SpeechRecognition();
        rec.lang = resolveSpeechLang(detectedLangRef.current || "auto");
        rec.interimResults = true;
        rec.continuous = true;

        let finalText = "";

        const scheduleSilenceAutoSubmit = () => {
          if (speechSilenceTimerRef.current) {
            window.clearTimeout(speechSilenceTimerRef.current);
          }
          speechSilenceTimerRef.current = window.setTimeout(() => {
            if (recognitionRef.current === rec && speechTranscriptRef.current.trim()) {
              stopListeningAndSubmit(false);
            }
          }, VAD_SILENCE_MS);
        };

        rec.onresult = (event: any) => {
          let interim = "";
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const piece = event.results[i][0].transcript;
            if (event.results[i].isFinal) {
              finalText += piece + " ";
            } else {
              interim += piece;
            }
          }
          const combined = `${finalText}${interim}`.trim();
          speechTranscriptRef.current = combined;
          setLiveSpeechCaption(combined);
          if (combined) {
            scheduleSilenceAutoSubmit();
          }
        };

        rec.onerror = async (ev: any) => {
          const code = ev?.error || "";
          recognitionRef.current = null;
          if (speechSilenceTimerRef.current) {
            window.clearTimeout(speechSilenceTimerRef.current);
            speechSilenceTimerRef.current = null;
          }
          // If browser SpeechRecognition fails (e.g. network/unsupported), fall back to MediaRecorder + VAD
          if (code === "network" || code === "service-not-allowed") {
            const startedFallback = await startVadMediaRecorder();
            if (startedFallback) return;
          }
          setOrbState("idle");
          setLiveSpeechCaption("");
          setStatusNote(
            code === "not-allowed"
              ? "Microphone permission denied. Allow mic access or tap 'Type instead'."
              : "Could not catch speech clearly. Tap the Voice Orb again or tap 'Type instead'."
          );
        };

        rec.onend = () => {
          if (recognitionRef.current === rec) {
            recognitionRef.current = null;
            if (speechSilenceTimerRef.current) {
              window.clearTimeout(speechSilenceTimerRef.current);
              speechSilenceTimerRef.current = null;
            }
            const captured = speechTranscriptRef.current.trim();
            speechTranscriptRef.current = "";
            if (!captureCancelledRef.current && captured) {
              void submitUserTurn({ text: captured });
            } else {
              setOrbState("idle");
            }
          }
        };

        recognitionRef.current = rec;
        rec.start();
        setOrbState("listening");
        return;
      } catch {
        // fall through to VAD MediaRecorder
      }
    }

    const startedFallback = await startVadMediaRecorder();
    if (!startedFallback) {
      setOrbState("idle");
      setShowTypeBar(true);
      setStatusNote(
        "Voice capture is unavailable in this browser. Type your message or pick a sample below."
      );
    }
  };

  const playBilingualWelcomeThenListen = () => {
    welcomeCancelledRef.current = false;
    setHasWelcomed(true);
    appendFeedTurn({
      role: "agent",
      textLocal: WELCOME_HI,
      textEn: WELCOME_EN,
      lang: "hi-IN",
    });

    setOrbState("speaking");
    speakText(
      WELCOME_EN,
      "en-IN",
      () => {
        if (welcomeCancelledRef.current) return;
        speakText(
          WELCOME_HI,
          "hi-IN",
          () => {
            if (welcomeCancelledRef.current) return;
            void startListeningTurn();
          },
          WELCOME_EN
        );
      },
      WELCOME_EN
    );
  };

  const handleOrbTap = () => {
    setStatusNote(null);
    if (orbState === "thinking") return;

    // Barge-in: tapping orb while speaking immediately cancels TTS and starts listening
    if (orbState === "speaking") {
      welcomeCancelledRef.current = true;
      stopAllAudio();
      void startListeningTurn();
      return;
    }

    // Manual Tap-to-Stop while listening
    if (orbState === "listening") {
      stopListeningAndSubmit(false);
      return;
    }

    // Idle: first tap plays bilingual welcome, subsequent taps go straight to listening
    if (!hasWelcomed && conversationFeed.length === 0) {
      playBilingualWelcomeThenListen();
    } else {
      void startListeningTurn();
    }
  };

  const handleSelectDisambiguation = (cand: CandidateDepartment) => {
    stopAllAudio();
    const deptStub: DepartmentInfo = {
      id: cand.id,
      name: cand.name,
      short_title: cand.short_title,
      portal: cand.portal,
      portal_url: "",
      escalation_authority: "",
      sla_days: 30,
    };
    setPendingDisambiguation(null);
    setActiveDepartment(deptStub);
    activeDeptRef.current = deptStub;

    appendFeedTurn({
      role: "user",
      textLocal: cand.short_title,
      lang: detectedLangRef.current || "en-IN",
    });

    setOrbState("thinking");
    void callLegacyAnalyzeFlow({
      userText: "",
      deptOverride: deptStub,
      skipUserEcho: true,
    });
  };

  const handleSkipActiveQuestion = () => {
    if (!activeQuestion) return;
    stopAllAudio();
    if (orbState === "listening") stopListeningAndSubmit(true);

    const nextSkipped = [...skippedFieldsRef.current, activeQuestion.field];
    skippedFieldsRef.current = nextSkipped;
    setSkippedFields(nextSkipped);
    setActiveQuestion(null);
    activeQuestionRef.current = null;

    setOrbState("thinking");
    void callLegacyAnalyzeFlow({
      userText: "",
      skipUserEcho: true,
    });
  };

  const handleDraftNow = () => {
    welcomeCancelledRef.current = true;
    stopAllAudio();
    if (orbState === "listening") stopListeningAndSubmit(true);
    void submitUserTurn({ text: narrativeRef.current, forceDraftNow: true });
  };

  const handleTypedSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const val = typedInput.trim();
    if (!val || orbState === "thinking") return;
    welcomeCancelledRef.current = true;
    stopAllAudio();
    if (orbState === "listening") stopListeningAndSubmit(true);
    setTypedInput("");
    void submitUserTurn({ text: val });
  };

  const downloadPdf = async () => {
    if (!analysis || downloadingPdf) return;
    setDownloadingPdf(true);
    setStatusNote(null);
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
            knownFacts.complainant_name ||
            knownFacts.name ||
            analysis.extracted_facts?.complainant_name ||
            "Citizen Applicant",
          location:
            knownFacts.location || analysis.extracted_facts?.location || "Not specified",
          duration:
            knownFacts.duration || analysis.extracted_facts?.duration || "Not specified",
          amount: knownFacts.amount || analysis.extracted_facts?.amount || "N/A",
          subject: fc.subject,
          narrative: fc.statement_of_facts,
          relief_sought: fc.relief_sought,
          escalation_authority: analysis.department.escalation_authority,
          statutes: analysis.verified_statutes,
          details: { ...fc.details, ...knownFacts },
          attachments: fc.attachments,
          urgent_banner: analysis.portal_kit.urgent_banner || null,
        }),
      });
      if (!res.ok) {
        setStatusNote(`PDF generation failed (HTTP ${res.status}). Please try again.`);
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
      setStatusNote("Could not download PDF. Please check server connection.");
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
      setStatusNote("Copy failed — please select and copy the text manually.");
    }
  };

  const resetSession = () => {
    welcomeCancelledRef.current = true;
    stopAllAudio();
    if (orbState === "listening") stopListeningAndSubmit(true);
    cleanupCaptureResources();

    setViewMode("session");
    setOrbState("idle");
    setHasWelcomed(false);
    setDetectedLang(null);
    setDetectedLangLabel(null);
    detectedLangRef.current = null;
    setConversationFeed([]);
    setKnownFacts({});
    knownFactsRef.current = {};
    setActiveDepartment(null);
    activeDeptRef.current = null;
    narrativeRef.current = "";
    setPendingDisambiguation(null);
    setActiveQuestion(null);
    activeQuestionRef.current = null;
    setSkippedFields([]);
    skippedFieldsRef.current = [];
    setAnalysis(null);
    setStatusNote(null);
    setLiveSpeechCaption("");
    setTypedInput("");
  };

  const visiblePresets = showAllPresets ? presets : presets.slice(0, 3);

  const detectedBadgeText = detectedLang
    ? detectedLangLabel || LANG_BADGE_LABELS[detectedLang] || detectedLang
    : null;

  const understoodChips: Array<{ label: string; value: string }> = [];
  if (activeDepartment) {
    understoodChips.push({
      label: "Department",
      value: activeDepartment.short_title || activeDepartment.name,
    });
  }
  for (const [k, v] of Object.entries(knownFacts)) {
    if (typeof v === "string" && v.trim()) {
      understoodChips.push({
        label: FIELD_CHIP_LABELS[k] || k.replace(/_/g, " "),
        value: v.trim(),
      });
    }
  }

  const orbLabel =
    orbState === "speaking"
      ? "Speaking — Tap to Interrupt"
      : orbState === "listening"
      ? "Listening — Tap to Send"
      : orbState === "thinking"
      ? "Understanding..."
      : hasWelcomed || conversationFeed.length > 0
      ? "Tap to Reply"
      : "Tap & Speak";

  const orbSubHint =
    orbState === "speaking"
      ? "Listening starts automatically after NyayaDoot finishes speaking."
      : orbState === "listening"
      ? "Speak naturally — automatically submits after ~2s pause."
      : orbState === "thinking"
      ? "Extracting facts & matching verified Indian legal procedures..."
      : "No login. Speak in Hindi, Bhojpuri, Telugu, Bengali, Marathi, or English.";

  const summaryEnText =
    analysis && (analysis.language !== "en-IN" || analysis.spoken_summary_en)
      ? buildEnglishSummaryFallback(analysis, knownFacts)
      : null;

  return (
    <div className="container">
      <header className="header">
        <div className="brand">
          <h1>
            NyayaDoot <span>न्यायदूत</span>
          </h1>
          <p>Autonomous Voice Civic &amp; Legal Assistant</p>
        </div>
        <div className="header-actions">
          <button
            type="button"
            className={`btn-mute ${isMuted ? "muted" : ""}`}
            onClick={() => {
              const nextMuted = !isMuted;
              setIsMuted(nextMuted);
              if (nextMuted) {
                welcomeCancelledRef.current = true;
                stopAllAudio();
                if (orbState === "speaking") setOrbState("idle");
              }
            }}
            aria-label={isMuted ? "Unmute voice" : "Mute voice"}
          >
            {isMuted ? "🔇 Muted" : "🔊 Voice"}
          </button>
        </div>
      </header>

      {detectedBadgeText && (
        <div className="detected-lang-row">
          <span className="detected-lang-badge" aria-live="polite">
            Detected: {detectedBadgeText}
          </span>
        </div>
      )}

      {statusNote && (
        <div className="banner-warn" role="status" aria-live="polite">
          {statusNote}
        </div>
      )}

      {viewMode === "session" && (
        <>
          <section className="card orb-stage">
            <div className="orb-wrap">
              <button
                type="button"
                className={`voice-orb ${orbState}`}
                style={
                  orbState === "listening" && micLevel > 0.05
                    ? {
                        boxShadow: `0 0 0 ${Math.round(8 + micLevel * 18)}px rgba(220, 38, 38, 0.22)`,
                      }
                    : undefined
                }
                disabled={orbState === "thinking"}
                onClick={handleOrbTap}
                aria-label={orbLabel}
              >
                <span className="voice-orb-icon">
                  {orbState === "thinking"
                    ? "⏳"
                    : orbState === "speaking"
                    ? "🔊"
                    : orbState === "listening"
                    ? "⏹"
                    : "🎙️"}
                </span>
                <span className="voice-orb-label">{orbLabel}</span>
              </button>
              <p className="orb-hint">{orbSubHint}</p>
            </div>

            {liveSpeechCaption && (
              <div className="live-interim-pill" aria-live="polite">
                <span>Live:</span> {liveSpeechCaption}
              </div>
            )}

            {understoodChips.length > 0 && (
              <div className="understood-strip">
                <div className="understood-head">
                  <span>Understood So Far</span>
                  {activeDepartment && (
                    <button
                      type="button"
                      className="btn-draft-now"
                      disabled={orbState === "thinking"}
                      onClick={handleDraftNow}
                    >
                      Draft Now →
                    </button>
                  )}
                </div>
                <div className="understood-chips">
                  {understoodChips.map((chip, idx) => (
                    <span key={idx} className="understood-chip">
                      <strong>{chip.label}:</strong> {chip.value}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {conversationFeed.length > 0 && (
              <div className="chat-feed" role="log" aria-live="polite">
                {conversationFeed.map((turn) => (
                  <div key={turn.id} className={`chat-turn ${turn.role}`}>
                    <div className="chat-role">
                      {turn.role === "agent" ? "NyayaDoot" : "You"}
                    </div>
                    <div className="chat-bubble">
                      <p className="bilingual-primary">{turn.textLocal}</p>
                      {turn.textEn && <p className="bilingual-en">{turn.textEn}</p>}
                    </div>
                  </div>
                ))}
                <div ref={feedEndRef} />
              </div>
            )}

            {pendingDisambiguation && (
              <div className="disambig-box">
                <div className="disambig-label">Tap the matching department:</div>
                <div className="tap-cards">
                  {pendingDisambiguation.map((cand) => (
                    <button
                      key={cand.id}
                      type="button"
                      className="tap-card"
                      disabled={orbState === "thinking"}
                      onClick={() => handleSelectDisambiguation(cand)}
                    >
                      <div className="tap-card-title">{cand.short_title}</div>
                      <div className="tap-card-desc">{cand.description}</div>
                      <div className="tap-card-portal">{cand.portal}</div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="session-controls">
              <button
                type="button"
                className="btn-link"
                onClick={() => setShowTypeBar((prev) => !prev)}
              >
                {showTypeBar ? "Hide keyboard" : "⌨️ Type instead"}
              </button>
              {activeQuestion && (
                <button
                  type="button"
                  className="btn-link"
                  onClick={handleSkipActiveQuestion}
                >
                  Skip this detail →
                </button>
              )}
            </div>

            {showTypeBar && (
              <form className="type-bar" onSubmit={handleTypedSubmit}>
                <input
                  value={typedInput}
                  onChange={(e) => setTypedInput(e.target.value)}
                  placeholder="Type your complaint or answer..."
                />
                <button
                  type="submit"
                  className="btn-primary btn-sm"
                  disabled={!typedInput.trim() || orbState === "thinking"}
                >
                  Send
                </button>
              </form>
            )}

            {presets.length > 0 && conversationFeed.length === 0 && (
              <div className="preset-section">
                <div className="preset-top-row">
                  <span className="preset-heading">Or try a sample</span>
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
                      disabled={orbState === "thinking"}
                      onClick={() => {
                        welcomeCancelledRef.current = true;
                        stopAllAudio();
                        applyDetectedLanguage(p.language);
                        void submitUserTurn({
                          text: p.text,
                          overrideLang: p.language,
                        });
                      }}
                    >
                      {p.title}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>
        </>
      )}

      {viewMode === "output" && analysis && (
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
                onClick={() =>
                  speakText(
                    analysis.spoken_summary,
                    analysis.language,
                    undefined,
                    summaryEnText || undefined
                  )
                }
              >
                🔊 Listen
              </button>
            </div>
            <div className="summary-text">
              <p className="bilingual-primary">{analysis.spoken_summary}</p>
              {summaryEnText && summaryEnText !== analysis.spoken_summary && (
                <p className="bilingual-en summary-en">{summaryEnText}</p>
              )}
            </div>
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
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  stopAllAudio();
                  setViewMode("session");
                  setOrbState("idle");
                }}
              >
                ← Back to Session
              </button>
              <button type="button" className="btn-primary" onClick={resetSession}>
                🎙️ New Voice Session
              </button>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
