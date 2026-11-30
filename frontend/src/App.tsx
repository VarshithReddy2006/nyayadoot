import { useEffect, useRef, useState } from "react";
import {
  appendNarrativeTurn,
  type ComplaintLifecycle,
  resolveSelectedDepartmentId,
  type ScreenMode,
  shouldStartNewComplaintOnAudioTurn,
  shouldStartNewComplaintOnTextTurn,
} from "./sessionState.ts";

type OrbState = "idle" | "speaking" | "listening" | "thinking";
type TurnLangView = "both" | "local" | "en";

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

interface RequiredFieldDef {
  key: string;
  label: string;
  placeholder?: string;
  priority?: number;
}

interface DepartmentInfo {
  id: string;
  category?: string;
  name: string;
  short_title?: string;
  description?: string;
  portal: string;
  portal_url: string;
  escalation_authority: string;
  addressee_title?: string;
  pdf_template?: string;
  sla_days: number;
  urgent_banner?: UrgentBanner;
  helpline?: { number?: string; label?: string };
  required_fields?: RequiredFieldDef[];
  attachments?: string[];
}

interface ChatTurn {
  id: string;
  role: "agent" | "user";
  textLocal: string;
  textEn?: string;
  langLabel?: string;
  langCode?: string;
  savedChips?: Array<{ label: string; value: string }>;
  nextQuestion?: string;
  nextQuestionEn?: string;
  isWelcome?: boolean;
}

interface ClassificationInfo {
  taxonomy_version?: string;
  domain_id?: string;
  domain_name?: string;
  category_id?: string;
  category_name?: string;
  issue_type_id?: string | null;
  issue_type_name?: string | null;
  sub_issue?: string | null;
  classification_confidence?: number;
  needs_clarification?: boolean;
}

interface JurisdictionInfo {
  raw_location?: string | null;
  state?: string | null;
  district?: string | null;
  municipality?: string | null;
  ward?: string | null;
  settlement_type?: string;
  conflicts?: string[];
  jurisdiction_confidence?: number;
}

interface AuthorityCandidate {
  authority_id: string;
  official_name: string;
  official_portal?: string | null;
  official_portal_url?: string | null;
  verification_status?: string;
  score?: number;
  eligible?: boolean;
  selection_reasons?: string[];
}

interface AuthorityResolutionInfo {
  selected_authority_id?: string;
  resolution_status?: string;
  verification_status?: string;
  verification_label?: string;
  authority_confidence?: number;
  needs_jurisdiction_clarification?: boolean;
  clarification_questions?: string[];
  explanation?: string;
  candidate_authorities?: AuthorityCandidate[];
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
  classification?: ClassificationInfo;
  jurisdiction?: JurisdictionInfo;
  authority_resolution?: AuthorityResolutionInfo;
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
    complaint_title?: string;
    complaint_domain?: string | null;
    complaint_category?: string | null;
    complaint_issue_type?: string | null;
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
    portal_url?: string | null;
    submission_instructions?: string[];
    draft_disclaimer?: string;
  };
  portal_kit: {
    target_portal: string;
    portal_url: string | null;
    portal_verification_status?: string;
    verification_label?: string;
    submission_instructions?: string[];
    draft_disclaimer?: string;
    authority_confidence?: number;
    resolution_status?: string;
    candidate_authorities?: AuthorityCandidate[];
    sla_days: number;
    escalation_authority: string;
    urgent_banner?: UrgentBanner;
    character_limit: number;
    character_count: number;
    character_safe_description: string;
    copy_fields: Array<{ label: string; value: string }>;
    attachments: string[];
  };
  voice_edit?: {
    matched: boolean;
    updated_field: string | null;
    updated_value: string | null;
  };
  wispr_flow_mode?: boolean;
  stt_source?: string;
}

interface AgentTurnResponse {
  detected_language?: string;
  detected_language_label?: string;
  user_transcript_local?: string;
  user_transcript_en?: string;
  reply_local?: string;
  reply_en?: string;
  next_question_local?: string;
  next_question_en?: string;
  classification?: ClassificationInfo;
  jurisdiction?: JurisdictionInfo;
  authority_resolution?: AuthorityResolutionInfo;
  department?: DepartmentInfo;
  known_facts?: Record<string, string>;
  ready_to_draft?: boolean;
  needs_disambiguation?: boolean;
  candidate_departments?: CandidateDepartment[];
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
  "Hello! I am NyayaDoot. Tell me what problem you're facing in any Indian language.";
const WELCOME_HI =
  "नमस्ते! मैं न्यायदूत हूँ। आप अपनी समस्या अपनी किसी भी भाषा में बोलकर बताइए।";

const LANG_BADGE_LABELS: Record<string, string> = {
  "hi-IN": "हिन्दी · Hindi",
  "bho-IN": "भोजपुरी · Bhojpuri",
  "te-IN": "తెలుగు · Telugu",
  "bn-IN": "বাংলা · Bengali",
  "mr-IN": "मराठी · Marathi",
  "en-IN": "English · India",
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
  amount: "What is the disputed or claim amount (in ₹)?",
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
  pension_id: "Pension ID",
  opposite_party: "Opposite Party",
  reference_no: "Ref / Case No.",
};

const HELPLINE_BY_CATEGORY: Record<string, { number: string; label: string }> = {
  cyber_scam_1930: { number: "1930", label: "National Cyber Crime Helpline" },
  consumer_dispute: { number: "1915", label: "National Consumer Helpline (NCH)" },
  civic_electricity: { number: "1912", label: "DISCOM / Electricity Fault Helpline" },
  health_pmjay_hospital: { number: "14555", label: "Ayushman Bharat PM-JAY Helpline" },
  pds_ration_nfsa: { number: "1967", label: "NFSA / Ration PDS Toll-Free Helpline" },
  police_fir_refusal: { number: "112", label: "Emergency Police Assistance" },
  banking_upi_rbi: { number: "14448", label: "RBI Integrated Ombudsman Enquiry" },
  mgnrega_labour_wages: { number: "1800-11-2063", label: "Labour / MGNREGA Helpline" },
  civic_water_sanitation: { number: "1916", label: "Municipal Water & Civic Helpline" },
  pension_welfare: { number: "1800-11-4000", label: "CPGRAMS / Public Grievance Helpline" },
  edistrict_rtps_delay: { number: "1800-11-4000", label: "CPGRAMS / State RTPS Helpline" },
  rti_transparency: { number: "1800-11-4000", label: "CPGRAMS / RTI Guidance Helpline" },
  general_legal_grievance: { number: "15100", label: "NALSA Free Legal Aid Helpline" },
};

const BASE_FORM_FIELDS: RequiredFieldDef[] = [
  { key: "complainant_name", label: "Complainant Name", placeholder: "e.g. Kamla Devi" },
  { key: "age", label: "Age (Years)", placeholder: "e.g. 54" },
  { key: "location", label: "Location / Ward / District", placeholder: "e.g. Ward 14, Patna" },
  { key: "duration", label: "Pending Duration / Date", placeholder: "e.g. 5 months" },
  { key: "amount", label: "Disputed / Relief Amount", placeholder: "e.g. ₹5,000" },
];

const VAD_SILENCE_MS = 1800;
const VAD_RMS_THRESHOLD = 0.022;

export default function App() {
  const [screen, setScreen] = useState<ScreenMode>("chat");
  const [orbState, setOrbState] = useState<OrbState>("idle");
  const [micLevel, setMicLevel] = useState(0);
  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [presets, setPresets] = useState<PresetOption[]>([]);
  const [allDepartments, setAllDepartments] = useState<DepartmentInfo[]>([]);

  const [detectedLang, setDetectedLang] = useState<string | null>(null);
  const [detectedLangLabel, setDetectedLangLabel] = useState<string | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);

  const [hasWelcomed, setHasWelcomed] = useState(false);
  const [conversationFeed, setConversationFeed] = useState<ChatTurn[]>([]);
  const [streamingTurnId, setStreamingTurnId] = useState<string | null>(null);
  const [streamingWordCount, setStreamingWordCount] = useState<number>(0);
  const [turnLangView, setTurnLangView] = useState<Record<string, TurnLangView>>({});
  const [copiedTurnId, setCopiedTurnId] = useState<string | null>(null);

  const [typedInput, setTypedInput] = useState("");
  const [liveSpeechCaption, setLiveSpeechCaption] = useState("");

  const [knownFacts, setKnownFacts] = useState<Record<string, string>>({});
  const [formPulse, setFormPulse] = useState(false);
  const [activeDepartment, setActiveDepartment] = useState<DepartmentInfo | null>(null);
  const [pendingDisambiguation, setPendingDisambiguation] =
    useState<CandidateDepartment[] | null>(null);
  const [activeQuestion, setActiveQuestion] = useState<ClarifyingQuestion | null>(null);
  const [skippedFields, setSkippedFields] = useState<string[]>([]);
  const [analysis, setAnalysis] = useState<AnalysisResult | null>(null);

  // Screen 2 controls
  const [showDeptPicker, setShowDeptPicker] = useState(false);
  const [formFieldListening, setFormFieldListening] = useState<string | null>(null);
  const [syncingForm, setSyncingForm] = useState(false);
  const [voiceEditInput, setVoiceEditInput] = useState("");
  const [applyingVoiceEdit, setApplyingVoiceEdit] = useState(false);
  const [voiceEditFeedback, setVoiceEditFeedback] = useState<string | null>(null);
  const [wisprFlowMode, setWisprFlowMode] = useState(false);

  // Screen 3 controls
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [pdfDownloaded, setPdfDownloaded] = useState(false);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);

  // Refs for async audio / VAD / callbacks
  const knownFactsRef = useRef<Record<string, string>>({});
  const activeDeptRef = useRef<DepartmentInfo | null>(null);
  const userLockedDeptRef = useRef<boolean>(false);
  const narrativeRef = useRef<string>("");
  const activeQuestionRef = useRef<ClarifyingQuestion | null>(null);
  const skippedFieldsRef = useRef<string[]>([]);
  const detectedLangRef = useRef<string | null>(null);
  const conversationFeedRef = useRef<ChatTurn[]>([]);
  const agentTurnSupportedRef = useRef<boolean | null>(null);
  const isMutedRef = useRef<boolean>(false);
  const prevSavedCountRef = useRef<number>(0);
  const screenRef = useRef<ScreenMode>("chat");
  const complaintSessionIdRef = useRef<number>(1);
  const complaintLifecycleRef = useRef<ComplaintLifecycle>("idle");
  const returnedFromFormRef = useRef<boolean>(false);
  const awaitingAnswerRef = useRef<boolean>(false);
  const captureSessionIdRef = useRef<number>(0);

  const recognitionRef = useRef<any>(null);
  const speechTranscriptRef = useRef<string>("");
  const speechSilenceTimerRef = useRef<number | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const mediaChunksRef = useRef<BlobPart[]>([]);
  const audioContextRef = useRef<AudioContext | null>(null);
  const vadRafRef = useRef<number | null>(null);
  const captureCancelledRef = useRef<boolean>(false);
  const fieldTargetRef = useRef<string | null>(null);

  const welcomeTimerRef = useRef<number | null>(null);
  const welcomeCancelledRef = useRef<boolean>(false);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);
  const speechSeqRef = useRef<number>(0);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const consecutiveRetriesRef = useRef<number>(0);
  const ttsServerAvailableRef = useRef<boolean | null>(null);
  const voicesRef = useRef<SpeechSynthesisVoice[]>([]);
  const streamIntervalRef = useRef<number | null>(null);
  const feedEndRef = useRef<HTMLDivElement | null>(null);

  const savedFactsCount = Object.values(knownFacts).filter(
    (v) => typeof v === "string" && v.trim().length > 0
  ).length;

  useEffect(() => {
    knownFactsRef.current = knownFacts;
    const count = Object.values(knownFacts).filter(
      (v) => typeof v === "string" && v.trim().length > 0
    ).length;
    if (count > prevSavedCountRef.current) {
      setFormPulse(true);
      const timer = window.setTimeout(() => setFormPulse(false), 700);
      prevSavedCountRef.current = count;
      return () => window.clearTimeout(timer);
    }
    prevSavedCountRef.current = count;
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
    feedEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [conversationFeed, streamingWordCount, orbState]);

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  useEffect(() => {
    screenRef.current = screen;
  }, [screen]);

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
    fetch("/api/departments")
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data)) setAllDepartments(data);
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
      if (streamIntervalRef.current) {
        window.clearInterval(streamIntervalRef.current);
      }
      welcomeCancelledRef.current = true;
      captureCancelledRef.current = true;
      stopAllAudio();
      cleanupCaptureResources();
    };
  }, []);

  const appendFeedTurn = (turn: Omit<ChatTurn, "id">) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setConversationFeed((prev) => {
      const next = [...prev, { ...turn, id }];
      conversationFeedRef.current = next;
      return next;
    });

    if (turn.role === "agent") {
      if (streamIntervalRef.current) {
        window.clearInterval(streamIntervalRef.current);
      }
      const totalWords = turn.textLocal.trim().split(/\s+/).filter(Boolean).length;
      setStreamingTurnId(id);
      setStreamingWordCount(Math.min(2, totalWords));

      streamIntervalRef.current = window.setInterval(() => {
        setStreamingWordCount((prev) => {
          if (prev >= totalWords) {
            if (streamIntervalRef.current) {
              window.clearInterval(streamIntervalRef.current);
              streamIntervalRef.current = null;
            }
            setStreamingTurnId(null);
            return totalWords;
          }
          return prev + 1;
        });
      }, 34);
    }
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
    setFormFieldListening(null);
  };

  const stopAllAudio = () => {
    speechSeqRef.current += 1;
    if (ttsAbortRef.current) {
      ttsAbortRef.current.abort();
      ttsAbortRef.current = null;
    }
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
    const mySeq = speechSeqRef.current;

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

    const controller = new AbortController();
    ttsAbortRef.current = controller;

    void (async () => {
      let audioPlayedOrFinished = false;
      try {
        const res = await fetch("/api/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: cleanText, language: effectiveLang }),
          signal: controller.signal,
        });
        if (speechSeqRef.current !== mySeq) return;
        const contentType = res.headers.get("content-type") || "";
        if (res.ok && contentType.startsWith("audio/")) {
          ttsServerAvailableRef.current = true;
          const audioBlob = await res.blob();
          if (speechSeqRef.current !== mySeq) return;
          const audioUrl = URL.createObjectURL(audioBlob);
          const audio = new Audio(audioUrl);
          audioPlayerRef.current = audio;
          let finished = false;
          const finishAudio = () => {
            if (finished) return;
            finished = true;
            audioPlayedOrFinished = true;
            URL.revokeObjectURL(audioUrl);
            if (audioPlayerRef.current === audio) audioPlayerRef.current = null;
            if (speechSeqRef.current === mySeq) {
              onDone?.();
            }
          };
          audio.onended = finishAudio;
          audio.onerror = finishAudio;
          await audio.play();
          return;
        }
        ttsServerAvailableRef.current = false;
      } catch (err: unknown) {
        if (speechSeqRef.current !== mySeq || (err instanceof DOMException && err.name === "AbortError")) {
          return;
        }
        if (audioPlayedOrFinished) return;
      } finally {
        if (ttsAbortRef.current === controller) {
          ttsAbortRef.current = null;
        }
      }
      if (speechSeqRef.current !== mySeq || audioPlayedOrFinished) return;
      speakWithBrowserSynthesis(cleanText, effectiveLang, onDone, spokenFallbackText);
    })();
  };

  const applyDetectedLanguage = (langCode: string | null | undefined, label?: string) => {
    if (!langCode || langCode === "auto") return;
    detectedLangRef.current = langCode;
    setDetectedLang(langCode);
    setDetectedLangLabel(label || LANG_BADGE_LABELS[langCode] || langCode);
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
    return `Routed to ${deptName} (${data.department.portal}). Complainant: ${name}. Location: ${loc}. Legal basis: ${laws}.`;
  };

  const buildSavedChipsDiff = (
    beforeFacts: Record<string, string>,
    afterFacts: Record<string, string>,
    dept?: DepartmentInfo | null,
    hadDeptBefore?: boolean
  ): Array<{ label: string; value: string }> => {
    const chips: Array<{ label: string; value: string }> = [];
    if (dept && !hadDeptBefore) {
      chips.push({ label: "Dept", value: dept.short_title || dept.name });
    }
    for (const [k, v] of Object.entries(afterFacts)) {
      const clean = typeof v === "string" ? v.trim() : "";
      if (clean && clean !== (beforeFacts[k] || "").trim()) {
        chips.push({ label: FIELD_CHIP_LABELS[k] || k.replace(/_/g, " "), value: clean });
      }
    }
    return chips.slice(0, 4);
  };

  const resolveFieldLabel = (fieldKey: string): string => {
    const deptMatch = activeDeptRef.current?.required_fields?.find((f) => f.key === fieldKey);
    if (deptMatch?.label) return deptMatch.label;
    const baseMatch = BASE_FORM_FIELDS.find((f) => f.key === fieldKey);
    if (baseMatch?.label) return baseMatch.label;
    return FIELD_CHIP_LABELS[fieldKey] || fieldKey.replace(/_/g, " ");
  };

  const extractCleanFieldValue = async (
    fieldKey: string,
    fieldLabel: string,
    spokenAnswer: string,
    language?: string
  ): Promise<string> => {
    const raw = spokenAnswer.trim();
    if (!raw) return "";
    try {
      const res = await fetch("/api/extract-field", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          field_key: fieldKey,
          spoken_answer: raw,
          field_label: fieldLabel,
          language: language || detectedLangRef.current || "auto",
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.value && String(data.value).trim()) {
          return String(data.value).trim();
        }
      }
    } catch {
      // fallback to raw spoken answer
    }
    return raw;
  };

  const callAnalyzeApi = async (opts: {
    userText: string;
    overrideLang?: string;
    deptOverride?: DepartmentInfo | null;
    forceDraftNow?: boolean;
    skipUserEcho?: boolean;
    openScreenAfter?: ScreenMode;
  }) => {
    const turnSessionId = complaintSessionIdRef.current;
    const trimmed = opts.userText.trim();
    const langHint = opts.overrideLang || detectedLangRef.current || "auto";

    const beforeFacts = { ...knownFactsRef.current };
    const hadDeptBefore = Boolean(activeDeptRef.current);
    let updatedFacts = { ...beforeFacts };
    const currentQ = activeQuestionRef.current;
    const chosenDeptId = resolveSelectedDepartmentId({
      deptOverrideId: opts.deptOverride !== undefined ? opts.deptOverride?.id || null : undefined,
      activeDeptId: activeDeptRef.current?.id || null,
      userLockedDepartment: userLockedDeptRef.current,
    });
    const prevNarrative = narrativeRef.current;

    if (!opts.skipUserEcho && trimmed) {
      appendFeedTurn({
        role: "user",
        textLocal: trimmed,
        langLabel: detectedLangRef.current
          ? LANG_BADGE_LABELS[detectedLangRef.current] || detectedLangRef.current
          : undefined,
        langCode: detectedLangRef.current || undefined,
      });
    }

    if (currentQ && trimmed && !opts.forceDraftNow) {
      const cleanVal = await extractCleanFieldValue(
        currentQ.field,
        currentQ.label,
        trimmed,
        langHint === "auto" ? undefined : langHint
      );
      if (turnSessionId !== complaintSessionIdRef.current) return;
      updatedFacts = { ...updatedFacts, [currentQ.field]: cleanVal || trimmed };
      knownFactsRef.current = updatedFacts;
      setKnownFacts(updatedFacts);
      setActiveQuestion(null);
      activeQuestionRef.current = null;
      awaitingAnswerRef.current = false;
    }

    if (!opts.skipUserEcho && trimmed) {
      narrativeRef.current = appendNarrativeTurn(narrativeRef.current, trimmed);
    }

    const analyzeText = narrativeRef.current || trimmed;
    if (!analyzeText) {
      setOrbState("idle");
      if (opts.openScreenAfter === "form") {
        navigateToScreen("form");
      } else {
        setStatusNote("Tell us your problem by voice or type via + first.");
      }
      return;
    }

    const res = await fetch("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text: analyzeText,
        language: langHint,
        selected_department_id: chosenDeptId,
        field_values: updatedFacts,
        skipClarify: Boolean(opts.forceDraftNow),
        wispr_flow_mode: wisprFlowMode,
      }),
    });
    if (turnSessionId !== complaintSessionIdRef.current) return;

    if (!res.ok) {
      setStatusNote("Could not analyze right now. Please try again.");
      setOrbState("idle");
      return;
    }

    const data: AnalysisResult = await res.json();
    if (turnSessionId !== complaintSessionIdRef.current) return;
    if (data.needs_retry) {
      narrativeRef.current = prevNarrative;
      const retryMsg = data.retry_reason || "Please describe your problem in 1–2 clear sentences.";
      appendFeedTurn({
        role: "agent",
        textLocal: retryMsg,
        langCode: "en-IN",
      });
      setOrbState("speaking");
      speakText(retryMsg, "en-IN", () => {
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

    const savedChips = buildSavedChipsDiff(
      beforeFacts,
      mergedFacts,
      data.department,
      hadDeptBefore
    );

    if (opts.openScreenAfter) {
      complaintLifecycleRef.current = "drafted";
      awaitingAnswerRef.current = false;
      setOrbState("idle");
      navigateToScreen(opts.openScreenAfter);
      return;
    }

    if (data.needs_disambiguation && !chosenDeptId) {
      complaintLifecycleRef.current = "gathering";
      awaitingAnswerRef.current = false;
      setPendingDisambiguation(data.candidate_departments);
      const enDisambig =
        data.disambiguate_prompt_en ||
        "Your complaint matches more than one department. Please tap the right option below.";
      appendFeedTurn({
        role: "agent",
        textLocal: data.disambiguate_prompt,
        textEn: data.disambiguate_prompt !== enDisambig ? enDisambig : undefined,
        langCode: resolvedLang,
        savedChips,
        nextQuestion: "Tap one of the department cards below to continue.",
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
      complaintLifecycleRef.current = "gathering";
      awaitingAnswerRef.current = true;
      setActiveQuestion(nextQ);
      activeQuestionRef.current = nextQ;
      const pair = getQuestionPromptPair(nextQ, resolvedLang);
      const deptTitle = data.department.short_title || data.department.name;
      const guidanceLocal =
        resolvedLang === "en-IN"
          ? `Got it — I've matched this to ${deptTitle} (${data.department.portal}) and saved your details to the form.`
          : `समझ गया — आपकी शिकायत "${deptTitle}" के लिए दर्ज कर ली गई है और विवरण फॉर्म में सेव हो गए हैं।`;
      const guidanceEn = `Matched to ${deptTitle} (${data.department.portal}). Let's fill the next required field.`;

      appendFeedTurn({
        role: "agent",
        textLocal: guidanceLocal,
        textEn: resolvedLang !== "en-IN" ? guidanceEn : undefined,
        langCode: resolvedLang,
        savedChips,
        nextQuestion: pair.primary,
        nextQuestionEn: pair.primary !== pair.english ? pair.english : undefined,
      });

      setOrbState("speaking");
      speakText(
        pair.primary,
        resolvedLang,
        () => {
          if (screenRef.current === "chat") {
            void startListeningTurn();
          } else {
            setOrbState("idle");
          }
        },
        pair.english
      );
      return;
    }

    // All required fields gathered or forceDraftNow -> reveal summary turn & smoothly transition to Screen 2 (Form)
    const summaryEn =
      resolvedLang !== "en-IN" ? buildEnglishSummaryFallback(data, mergedFacts) : undefined;

    appendFeedTurn({
      role: "agent",
      textLocal: data.spoken_summary,
      textEn: summaryEn && summaryEn !== data.spoken_summary ? summaryEn : undefined,
      langCode: resolvedLang,
      savedChips,
      nextQuestion: "All key details are saved in your form. Reviewing form now.",
    });

    complaintLifecycleRef.current = "drafted";
    awaitingAnswerRef.current = false;
    setActiveQuestion(null);
    activeQuestionRef.current = null;
    setPendingDisambiguation(null);
    setOrbState("speaking");
    navigateToScreen("form");
    speakText(
      data.spoken_summary,
      resolvedLang,
      () => setOrbState("idle"),
      summaryEn
    );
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

    const hasActiveQuestion = Boolean(activeQuestionRef.current || awaitingAnswerRef.current);
    const shouldIsolateTextTurn = Boolean(
      rawText &&
        shouldStartNewComplaintOnTextTurn({
          lifecycle: complaintLifecycleRef.current,
          hasActiveQuestion,
          forceDraftNow: opts.forceDraftNow,
          rawText,
        })
    );
    const shouldIsolateAudioTurn = Boolean(
      !rawText &&
        opts.audioBlob &&
        shouldStartNewComplaintOnAudioTurn({
          lifecycle: complaintLifecycleRef.current,
          returnedFromForm: returnedFromFormRef.current,
          hasActiveQuestion,
          forceDraftNow: opts.forceDraftNow,
        })
    );

    if (shouldIsolateTextTurn || shouldIsolateAudioTurn) {
      startNewComplaintSession({
        preserveScreen: true,
        preserveCapture: true,
        overrideLang: opts.overrideLang ?? null,
      });
    }

    const turnSessionId = complaintSessionIdRef.current;
    if (complaintLifecycleRef.current === "idle") {
      complaintLifecycleRef.current = "gathering";
    }

    setStatusNote(null);
    setLiveSpeechCaption("");
    setOrbState("thinking");

    const beforeFacts = { ...knownFactsRef.current };
    const hadDeptBefore = Boolean(activeDeptRef.current);
    const historyPayload = conversationFeedRef.current
      .filter((t) => !t.isWelcome)
      .map((t) => ({
        role: t.role,
        text_local: t.textLocal,
        text_en: t.textEn,
        lang_code: t.langCode,
      }));

    // 1. Try unified autonomous endpoint POST /api/agent/turn first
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
        const lockedDeptId = resolveSelectedDepartmentId({
          activeDeptId: activeDeptRef.current?.id || null,
          userLockedDepartment: userLockedDeptRef.current,
        });
        if (lockedDeptId) {
          formData.append("selected_department_id", lockedDeptId);
        }
        if (opts.forceDraftNow) {
          formData.append("force_draft", "true");
        }

        let res = await fetch("/api/agent/turn", {
          method: "POST",
          body: formData,
        });

        if ((res.status === 415 || res.status === 422) && !opts.audioBlob) {
          res = await fetch("/api/agent/turn", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              text: rawText,
              language: opts.overrideLang || detectedLangRef.current || "auto",
              history: historyPayload,
              known_facts: knownFactsRef.current,
              selected_department_id: lockedDeptId,
              force_draft: Boolean(opts.forceDraftNow),
            }),
          });
        }
        if (turnSessionId !== complaintSessionIdRef.current) return;

        if (res.status === 404) {
          agentTurnSupportedRef.current = false;
        } else if (res.ok) {
          agentTurnSupportedRef.current = true;
          const turnData: AgentTurnResponse = await res.json();
          if (turnSessionId !== complaintSessionIdRef.current) return;

          const resolvedLang =
            turnData.detected_language || turnData.language || detectedLangRef.current || "en-IN";
          applyDetectedLanguage(resolvedLang, turnData.detected_language_label);

          const userLocal = turnData.user_transcript_local || rawText;
          if (userLocal) {
            if (!turnData.needs_retry) {
              narrativeRef.current = appendNarrativeTurn(narrativeRef.current, userLocal);
            }
            appendFeedTurn({
              role: "user",
              textLocal: userLocal,
              textEn:
                turnData.user_transcript_en && turnData.user_transcript_en !== userLocal
                  ? turnData.user_transcript_en
                  : undefined,
              langLabel:
                turnData.detected_language_label ||
                LANG_BADGE_LABELS[resolvedLang] ||
                resolvedLang,
              langCode: resolvedLang,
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

          const savedChips = buildSavedChipsDiff(
            beforeFacts,
            updatedFacts,
            turnData.department,
            hadDeptBefore
          );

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
              classification: turnData.classification,
              jurisdiction: turnData.jurisdiction,
              authority_resolution: turnData.authority_resolution,
              department: turnData.department,
              verified_statutes: turnData.verified_statutes || [],
              extracted_facts: turnData.extracted_facts || {
                complainant_name: updatedFacts.complainant_name || updatedFacts.name || null,
                location: updatedFacts.location || null,
                duration: updatedFacts.duration || null,
                amount: updatedFacts.amount || null,
                raw_narrative: narrativeRef.current || userLocal,
                fields: updatedFacts,
              },
              clarifying_questions: [],
              spoken_summary: turnData.spoken_summary || turnData.reply_local || "",
              spoken_summary_en: turnData.spoken_summary_en || turnData.reply_en,
              formal_complaint: turnData.formal_complaint,
              portal_kit: turnData.portal_kit,
            };
            complaintLifecycleRef.current = "drafted";
            awaitingAnswerRef.current = false;
            setPendingDisambiguation(null);
            setAnalysis(fullResult);
            appendFeedTurn({
              role: "agent",
              textLocal: fullResult.spoken_summary,
              textEn:
                fullResult.spoken_summary_en &&
                fullResult.spoken_summary_en !== fullResult.spoken_summary
                  ? fullResult.spoken_summary_en
                  : undefined,
              langCode: resolvedLang,
              savedChips,
            });
            navigateToScreen("form");
            setOrbState("speaking");
            speakText(
              fullResult.spoken_summary,
              resolvedLang,
              () => setOrbState("idle"),
              fullResult.spoken_summary_en
            );
            return;
          }

          if (turnData.reply_local || turnData.reply_en) {
            if (turnData.needs_retry) {
              consecutiveRetriesRef.current += 1;
              if (!narrativeRef.current) {
                complaintLifecycleRef.current = "idle";
              }
            } else {
              consecutiveRetriesRef.current = 0;
              complaintLifecycleRef.current = "gathering";
            }
            awaitingAnswerRef.current = Boolean(turnData.next_question_local);
            const replyLocal = turnData.reply_local || turnData.reply_en || "";
            const replyEn =
              turnData.reply_en && turnData.reply_en !== replyLocal
                ? turnData.reply_en
                : undefined;
            appendFeedTurn({
              role: "agent",
              textLocal: replyLocal,
              textEn: replyEn,
              langCode: resolvedLang,
              savedChips,
              nextQuestion: turnData.next_question_local,
              nextQuestionEn: turnData.next_question_en,
            });
            setOrbState("speaking");
            speakText(
              turnData.next_question_local
                ? `${replyLocal} ${turnData.next_question_local}`
                : replyLocal,
              resolvedLang,
              () => {
                if (turnData.needs_disambiguation || consecutiveRetriesRef.current >= 2) {
                  setOrbState("idle");
                } else {
                  window.setTimeout(() => {
                    if (screenRef.current === "chat") {
                      void startListeningTurn();
                    }
                  }, 220);
                }
              },
              replyEn
            );
            return;
          }
        }
      } catch {
        // Fall through cleanly to /api/transcribe + /api/analyze
      }
    }

    // 2. Backwards-compatible fallback: /api/transcribe -> /api/analyze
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
        if (turnSessionId !== complaintSessionIdRef.current) return;
        const sttData = await sttRes.json();
        if (turnSessionId !== complaintSessionIdRef.current) return;
        resolvedText = sttData.transcript ? String(sttData.transcript).trim() : "";
        if (
          resolvedText &&
          shouldStartNewComplaintOnTextTurn({
            lifecycle: complaintLifecycleRef.current,
            hasActiveQuestion: Boolean(activeQuestionRef.current || awaitingAnswerRef.current),
            forceDraftNow: opts.forceDraftNow,
            rawText: resolvedText,
          })
        ) {
          startNewComplaintSession({
            preserveScreen: true,
            preserveCapture: true,
            overrideLang: opts.overrideLang ?? null,
          });
          complaintLifecycleRef.current = "gathering";
        }
        if (sttData.detected_language) {
          applyDetectedLanguage(String(sttData.detected_language));
          resolvedLang = String(sttData.detected_language);
        }

        if (!resolvedText && !opts.forceDraftNow) {
          setStatusNote(
            sttData.message ||
              "Could not transcribe clearly. Tap the Voice Orb again or use '+' to type."
          );
          setOrbState("idle");
          return;
        }
      }

      await callAnalyzeApi({
        userText: resolvedText,
        overrideLang: resolvedLang,
        forceDraftNow: opts.forceDraftNow,
      });
    } catch {
      setStatusNote("Cannot reach NyayaDoot backend. Make sure the server is running.");
      setOrbState("idle");
    }
  };

  const applyFieldVoiceTranscript = async (fieldKey: string, rawSpeech: string) => {
    const label = resolveFieldLabel(fieldKey);
    const cleanVal = await extractCleanFieldValue(fieldKey, label, rawSpeech);
    const nextVal = cleanVal || rawSpeech.trim();
    if (!nextVal) return;
    knownFactsRef.current = { ...knownFactsRef.current, [fieldKey]: nextVal };
    setKnownFacts((prev) => ({ ...prev, [fieldKey]: nextVal }));
  };

  const transcribeFieldAudio = async (fieldKey: string, blob: Blob, mime: string) => {
    const turnSessionId = complaintSessionIdRef.current;
    try {
      const ext = mime.includes("mp4") ? "mp4" : mime.includes("wav") ? "wav" : "webm";
      const form = new FormData();
      form.append("audio", blob, `field.${ext}`);
      form.append("language", detectedLangRef.current || "auto");
      const res = await fetch("/api/transcribe", { method: "POST", body: form });
      if (turnSessionId !== complaintSessionIdRef.current) return;
      const data = await res.json();
      if (turnSessionId !== complaintSessionIdRef.current) return;
      const txt = data.transcript ? String(data.transcript).trim() : "";
      if (txt) {
        await applyFieldVoiceTranscript(fieldKey, txt);
      } else {
        setStatusNote(data.message || "Could not catch speech for this field; please type.");
      }
    } catch {
      setStatusNote("Voice edit failed; please type the field value.");
    }
  };

  const stopListeningAndSubmit = (cancelSubmission = false) => {
    captureCancelledRef.current = cancelSubmission;
    if (cancelSubmission) {
      captureSessionIdRef.current += 1;
    }
    const fieldTarget = fieldTargetRef.current;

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
        fieldTargetRef.current = null;
        if (cancelSubmission) {
          setFormFieldListening(null);
          setOrbState("idle");
          setLiveSpeechCaption("");
          return;
        }
        if (fieldTarget) {
          setFormFieldListening(null);
          if (captured) {
            void applyFieldVoiceTranscript(fieldTarget, captured);
          }
          setOrbState("idle");
          return;
        }
        if (captured) {
          void submitUserTurn({ text: captured });
        } else {
          setOrbState("idle");
          setLiveSpeechCaption("");
          setStatusNote("Didn't catch speech — tap the Voice Orb again or use '+' to type.");
        }
        return;
      }
    }

    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        cleanupCaptureResources();
        fieldTargetRef.current = null;
        setOrbState("idle");
      }
    } else {
      cleanupCaptureResources();
      fieldTargetRef.current = null;
      setOrbState("idle");
    }
  };

  const startVadMediaRecorder = async (
    fieldTarget: string | null = null,
    sessionId?: number
  ): Promise<boolean> => {
    const canRecord =
      typeof navigator !== "undefined" &&
      Boolean(navigator.mediaDevices?.getUserMedia) &&
      typeof window.MediaRecorder !== "undefined";

    if (!canRecord) return false;
    const activeSessionId = sessionId ?? ++captureSessionIdRef.current;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      if (captureSessionIdRef.current !== activeSessionId) {
        stream.getTracks().forEach((track) => track.stop());
        return false;
      }
      mediaStreamRef.current = stream;
      mediaChunksRef.current = [];
      captureCancelledRef.current = false;
      fieldTargetRef.current = fieldTarget;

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
        const capturedField = fieldTargetRef.current;
        fieldTargetRef.current = null;
        cleanupCaptureResources();
        mediaRecorderRef.current = null;

        if (wasCancelled) {
          setOrbState("idle");
          return;
        }
        if (capturedField) {
          if (blob.size > 0) {
            void transcribeFieldAudio(capturedField, blob, mime);
          }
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

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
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

      if (fieldTarget) {
        setFormFieldListening(fieldTarget);
      } else {
        setOrbState("listening");
      }
      return true;
    } catch {
      cleanupCaptureResources();
      fieldTargetRef.current = null;
      return false;
    }
  };

  const startListeningTurn = async (fieldTarget: string | null = null) => {
    if (!fieldTarget && screenRef.current !== "chat") {
      setOrbState("idle");
      return;
    }
    const sessionId = ++captureSessionIdRef.current;
    setStatusNote(null);
    if (!fieldTarget) setLiveSpeechCaption("");
    speechTranscriptRef.current = "";
    captureCancelledRef.current = false;
    fieldTargetRef.current = fieldTarget;

    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    const shouldUseVadMediaRecorder =
      !SpeechRecognition || Boolean(health?.key_configured);

    if (shouldUseVadMediaRecorder) {
      const started = await startVadMediaRecorder(fieldTarget, sessionId);
      if (started || captureSessionIdRef.current !== sessionId) return;
    }

    if (SpeechRecognition) {
      try {
        const rec = new SpeechRecognition();
        const resetLangForNewTurn =
          !fieldTarget &&
          shouldStartNewComplaintOnAudioTurn({
            lifecycle: complaintLifecycleRef.current,
            returnedFromForm: returnedFromFormRef.current,
            hasActiveQuestion: Boolean(activeQuestionRef.current || awaitingAnswerRef.current),
          });
        rec.lang = resolveSpeechLang(resetLangForNewTurn ? "auto" : detectedLangRef.current || "auto");
        rec.interimResults = true;
        rec.continuous = fieldTarget === null;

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
          if (fieldTarget) {
            setKnownFacts((prev) => ({ ...prev, [fieldTarget]: combined }));
          } else {
            setLiveSpeechCaption(combined);
            if (combined) scheduleSilenceAutoSubmit();
          }
        };

        rec.onerror = async (ev: any) => {
          const code = ev?.error || "";
          recognitionRef.current = null;
          if (speechSilenceTimerRef.current) {
            window.clearTimeout(speechSilenceTimerRef.current);
            speechSilenceTimerRef.current = null;
          }
          if (code === "network" || code === "service-not-allowed") {
            const startedFallback = await startVadMediaRecorder(fieldTarget);
            if (startedFallback) return;
          }
          setOrbState("idle");
          setFormFieldListening(null);
          setLiveSpeechCaption("");
          setStatusNote(
            code === "not-allowed"
              ? "Microphone permission denied. Allow mic access or tap '+' to type."
              : "Could not catch speech clearly. Tap the Voice Orb again or use '+' to type."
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
            const capturedField = fieldTargetRef.current;
            fieldTargetRef.current = null;
            setFormFieldListening(null);
            if (capturedField) {
              if (!captureCancelledRef.current && captured) {
                void applyFieldVoiceTranscript(capturedField, captured);
              }
              setOrbState("idle");
              return;
            }
            if (!captureCancelledRef.current && captured) {
              void submitUserTurn({ text: captured });
            } else {
              setOrbState("idle");
            }
          }
        };

        recognitionRef.current = rec;
        rec.start();
        if (fieldTarget) {
          setFormFieldListening(fieldTarget);
        } else {
          setOrbState("listening");
        }
        return;
      } catch {
        // fall through to VAD MediaRecorder
      }
    }

    const startedFallback = await startVadMediaRecorder(fieldTarget);
    if (!startedFallback) {
      setOrbState("idle");
      setFormFieldListening(null);
      setSheetOpen(true);
      setStatusNote(
        "Voice capture is unavailable in this browser. Type your message or pick a sample case."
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
      langCode: "hi-IN",
      isWelcome: true,
    });

    setOrbState("speaking");
    speakText(
      WELCOME_HI,
      "hi-IN",
      () => {
        if (welcomeCancelledRef.current) return;
        window.setTimeout(() => {
          if (!welcomeCancelledRef.current && screenRef.current === "chat") {
            void startListeningTurn();
          }
        }, 220);
      },
      WELCOME_EN
    );
  };

  const handleOrbTap = () => {
    setStatusNote(null);
    if (orbState === "thinking") return;

    // Barge-in: tapping orb while speaking immediately cancels TTS and listens
    if (orbState === "speaking") {
      welcomeCancelledRef.current = true;
      stopAllAudio();
      void startListeningTurn();
      return;
    }

    if (orbState === "listening") {
      stopListeningAndSubmit(false);
      return;
    }

    if (!hasWelcomed && conversationFeed.length === 0) {
      playBilingualWelcomeThenListen();
    } else {
      void startListeningTurn();
    }
  };

  const handleEndVoiceToForm = async () => {
    welcomeCancelledRef.current = true;
    stopAllAudio();
    stopListeningAndSubmit(true);

    if (analysis) {
      setOrbState("idle");
      navigateToScreen("form");
      return;
    }

    if (narrativeRef.current) {
      setOrbState("thinking");
      await callAnalyzeApi({
        userText: narrativeRef.current,
        forceDraftNow: true,
        skipUserEcho: true,
        openScreenAfter: "form",
      });
      return;
    }

    setOrbState("idle");
    navigateToScreen("form");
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
    awaitingAnswerRef.current = false;
    complaintLifecycleRef.current = "gathering";
    userLockedDeptRef.current = true;
    setActiveDepartment(deptStub);
    activeDeptRef.current = deptStub;

    appendFeedTurn({
      role: "user",
      textLocal: cand.short_title,
      langCode: detectedLangRef.current || "en-IN",
    });

    setOrbState("thinking");
    void callAnalyzeApi({
      userText: "",
      deptOverride: deptStub,
      skipUserEcho: true,
    });
  };

  const handleChangeDepartment = async (dept: DepartmentInfo) => {
    setShowDeptPicker(false);
    userLockedDeptRef.current = true;
    setActiveDepartment(dept);
    activeDeptRef.current = dept;
    if (narrativeRef.current) {
      setSyncingForm(true);
      await callAnalyzeApi({
        userText: narrativeRef.current,
        deptOverride: dept,
        forceDraftNow: true,
        skipUserEcho: true,
        openScreenAfter: "form",
      });
      setSyncingForm(false);
    }
  };

  const handleConfirmFormToActions = async () => {
    stopAllAudio();
    if (formFieldListening) stopListeningAndSubmit(true);

    if (narrativeRef.current) {
      setSyncingForm(true);
      await callAnalyzeApi({
        userText: narrativeRef.current,
        deptOverride: activeDeptRef.current,
        forceDraftNow: true,
        skipUserEcho: true,
        openScreenAfter: "actions",
      });
      setSyncingForm(false);
      return;
    }

    navigateToScreen("actions");
  };

  const handleVoiceEditCommand = async (e: React.FormEvent) => {
    e.preventDefault();
    const turnSessionId = complaintSessionIdRef.current;
    const cmd = voiceEditInput.trim();
    if (!cmd || applyingVoiceEdit) return;
    setApplyingVoiceEdit(true);
    setVoiceEditFeedback(null);
    const analyzeText =
      narrativeRef.current ||
      Object.values(knownFactsRef.current).filter(Boolean).join(", ") ||
      "Citizen grievance";
    try {
      const res = await fetch("/api/voice-edit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          command: cmd,
          text: analyzeText,
          language: detectedLangRef.current || analysis?.language || "en-IN",
          selected_department_id: activeDeptRef.current?.id || null,
          field_values: knownFactsRef.current,
        }),
      });
      if (turnSessionId !== complaintSessionIdRef.current) return;
      if (!res.ok) {
        setVoiceEditFeedback("Could not apply quick edit right now. Please edit the field directly.");
        return;
      }
      const data: AnalysisResult = await res.json();
      if (turnSessionId !== complaintSessionIdRef.current) return;
      const nextFacts: Record<string, string> = {
        ...data.extracted_facts.fields,
        ...knownFactsRef.current,
      };
      if (data.voice_edit?.matched && data.voice_edit.updated_field && data.voice_edit.updated_value) {
        nextFacts[data.voice_edit.updated_field] = data.voice_edit.updated_value;
        knownFactsRef.current = nextFacts;
        setKnownFacts(nextFacts);
        setAnalysis(data);
        setActiveDepartment(data.department);
        activeDeptRef.current = data.department;
        setVoiceEditInput("");
        setVoiceEditFeedback(
          `✓ Updated ${resolveFieldLabel(data.voice_edit.updated_field)}: ${data.voice_edit.updated_value}`
        );
      } else {
        setVoiceEditFeedback('Try: "Change location to Patna" or "Age ko 54 kar do".');
      }
    } catch {
      setVoiceEditFeedback("Quick edit failed; please edit the field manually.");
    } finally {
      setApplyingVoiceEdit(false);
    }
  };

  const handleTypedSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const val = typedInput.trim();
    if (!val || orbState === "thinking") return;
    welcomeCancelledRef.current = true;
    stopAllAudio();
    stopListeningAndSubmit(true);
    setTypedInput("");
    setSheetOpen(false);
    void submitUserTurn({ text: val });
  };

  const downloadPdf = async () => {
    if (!analysis || downloadingPdf) return;
    setDownloadingPdf(true);
    setPdfDownloaded(false);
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
          complaint_domain: fc.complaint_domain || analysis.classification?.domain_name || null,
          complaint_category: fc.complaint_category || analysis.classification?.category_name || null,
          complaint_issue_type: fc.complaint_issue_type || analysis.classification?.issue_type_name || null,
          jurisdiction: analysis.jurisdiction || null,
          authority_resolution: analysis.authority_resolution || null,
          verification_status: analysis.portal_kit.portal_verification_status || null,
          portal_url: analysis.portal_kit.portal_url || null,
          submission_instructions: analysis.portal_kit.submission_instructions || [],
          draft_disclaimer: analysis.portal_kit.draft_disclaimer || null,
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
      setPdfDownloaded(true);
    } catch {
      setStatusNote("Could not download PDF. Please check server connection.");
    } finally {
      setDownloadingPdf(false);
    }
  };

  const copyText = async (text: string, key: string | number, isTurn = false) => {
    try {
      await navigator.clipboard.writeText(text);
      if (isTurn) {
        setCopiedTurnId(String(key));
        window.setTimeout(() => setCopiedTurnId(null), 1600);
      } else {
        setCopiedIdx(Number(key));
        window.setTimeout(() => setCopiedIdx(null), 1600);
      }
    } catch {
      setStatusNote("Copy failed — please select and copy manually.");
    }
  };

  const startNewComplaintSession = (opts?: {
    preserveScreen?: boolean;
    preserveCapture?: boolean;
    overrideLang?: string | null;
    overrideLangLabel?: string | null;
  }) => {
    welcomeCancelledRef.current = true;
    stopAllAudio();
    if (!opts?.preserveCapture) {
      if (orbState === "listening" || formFieldListening) stopListeningAndSubmit(true);
      cleanupCaptureResources();
    }
    if (streamIntervalRef.current) {
      window.clearInterval(streamIntervalRef.current);
      streamIntervalRef.current = null;
    }

    complaintSessionIdRef.current += 1;
    complaintLifecycleRef.current = "idle";
    returnedFromFormRef.current = false;
    awaitingAnswerRef.current = false;

    if (!opts?.preserveScreen) {
      screenRef.current = "chat";
      setScreen("chat");
    }
    setOrbState("idle");
    setHasWelcomed(false);
    consecutiveRetriesRef.current = 0;
    conversationFeedRef.current = [];
    detectedLangRef.current = opts?.overrideLang ?? null;
    setDetectedLang(opts?.overrideLang ?? null);
    setDetectedLangLabel(opts?.overrideLangLabel ?? null);
    setConversationFeed([]);
    setStreamingTurnId(null);
    setTurnLangView({});
    setKnownFacts({});
    knownFactsRef.current = {};
    prevSavedCountRef.current = 0;
    setActiveDepartment(null);
    activeDeptRef.current = null;
    userLockedDeptRef.current = false;
    narrativeRef.current = "";
    setPendingDisambiguation(null);
    setActiveQuestion(null);
    activeQuestionRef.current = null;
    setSkippedFields([]);
    skippedFieldsRef.current = [];
    setAnalysis(null);
    setShowDeptPicker(false);
    setPdfDownloaded(false);
    setSheetOpen(false);
    setStatusNote(null);
    setLiveSpeechCaption("");
    setTypedInput("");
    setVoiceEditInput("");
    setVoiceEditFeedback(null);
  };

  const resetSession = () => {
    startNewComplaintSession();
  };

  const navigateToScreen = (target: ScreenMode) => {
    const leavingSubscreenToChat =
      (screenRef.current === "form" || screenRef.current === "actions") && target === "chat";
    screenRef.current = target;
    setScreen(target);
    if (leavingSubscreenToChat) {
      // Navigating between screens preserves the active complaint, while releasing any
      // form-level department lock so starting a new complaint from voice never reuses it.
      returnedFromFormRef.current = true;
      userLockedDeptRef.current = false;
    }
  };

  const detectedHeaderLabel = detectedLang
    ? detectedLangLabel || LANG_BADGE_LABELS[detectedLang] || detectedLang
    : "NyayaDoot · Auto Language";

  const activeFullDept =
    allDepartments.find((d) => d.id === activeDepartment?.id) ||
    analysis?.department ||
    activeDepartment;

  // Merge base form fields + department-specific required fields + any additional extracted keys
  const formFieldsList: RequiredFieldDef[] = [];
  const seenFormKeys = new Set<string>();
  for (const f of BASE_FORM_FIELDS) {
    seenFormKeys.add(f.key);
    formFieldsList.push(f);
  }
  for (const rf of activeFullDept?.required_fields || []) {
    if (!seenFormKeys.has(rf.key)) {
      seenFormKeys.add(rf.key);
      formFieldsList.push(rf);
    }
  }
  for (const k of Object.keys(knownFacts)) {
    if (!seenFormKeys.has(k)) {
      seenFormKeys.add(k);
      formFieldsList.push({
        key: k,
        label: FIELD_CHIP_LABELS[k] || k.replace(/_/g, " "),
        placeholder: "",
      });
    }
  }

  const categoryKey = activeFullDept?.category || "";
  const fallbackHelpline = HELPLINE_BY_CATEGORY[categoryKey] || {
    number: "1800-11-4000",
    label: "CPGRAMS Public Grievance Helpline",
  };
  const activeHelplineNumber =
    analysis?.portal_kit.urgent_banner?.helpline ||
    activeFullDept?.urgent_banner?.helpline ||
    activeFullDept?.helpline?.number ||
    fallbackHelpline.number;
  const activeHelplineLabel =
    activeFullDept?.helpline?.label || fallbackHelpline.label;

  const summaryEnText =
    analysis && (analysis.language !== "en-IN" || analysis.spoken_summary_en)
      ? buildEnglishSummaryFallback(analysis, knownFacts)
      : null;

  return (
    <div className="app-shell">
      {/* Minimal 52px Top Bar */}
      <header className="top-bar">
        <button
          type="button"
          className="icon-btn"
          aria-label="New Session"
          title="New Session"
          onClick={resetSession}
        >
          =
        </button>

        <div className="top-status-pill" aria-live="polite">
          {detectedLang && <span className="status-dot" />}
          <span>{detectedHeaderLabel}</span>
        </div>

        <div className="top-right-group">
          <button
            type="button"
            className={`form-counter-pill ${formPulse ? "pulse" : ""}`}
            onClick={() => {
              if (screen === "form") {
                navigateToScreen("chat");
              } else {
                void handleEndVoiceToForm();
              }
            }}
            title="Open Auto-Filled Form"
          >
            📄 {savedFactsCount > 0 ? `${savedFactsCount} saved` : "Form"}
          </button>

          <button
            type="button"
            className={`icon-btn ${isMuted ? "muted" : ""}`}
            aria-label={isMuted ? "Unmute voice" : "Mute voice"}
            onClick={() => {
              const nextMuted = !isMuted;
              setIsMuted(nextMuted);
              if (nextMuted) {
                welcomeCancelledRef.current = true;
                stopAllAudio();
                if (orbState === "speaking") setOrbState("idle");
              }
            }}
          >
            {isMuted ? "🔇" : "🔊"}
          </button>

          <button
            type="button"
            className="icon-btn"
            aria-label="Menu and Quick Samples"
            onClick={() => setSheetOpen(true)}
          >
            ⋯
          </button>
        </div>
      </header>

      {statusNote && (
        <div className="status-toast" role="status" aria-live="polite">
          <span>{statusNote}</span>
          <button type="button" className="toast-close" onClick={() => setStatusNote(null)}>
            ✕
          </button>
        </div>
      )}

      {/* SCREEN 1: Voice Interaction Interface */}
      {screen === "chat" && (
        <main className="chat-screen">
          <div className="editorial-stream" role="log" aria-live="polite">
            {conversationFeed.length === 0 ? (
              <div className="empty-editorial">
                <div className="empty-badge">Zero-Login · Pan-India Voice</div>
                <h2>Speak any legal or civic problem in your language.</h2>
                <p>
                  Tap the glowing orb below and talk naturally in any Indian language. NyayaDoot
                  handles everything from housing, workplace, and police matters to electricity,
                  water, banking, and consumer petitions.
                </p>
              </div>
            ) : (
              conversationFeed.map((turn) => {
                if (turn.role === "user") {
                  return (
                    <div key={turn.id} className="msg-user-row">
                      <div className="msg-user-bubble">
                        {turn.langLabel && <span className="msg-lang-tag">{turn.langLabel}</span>}
                        <p>{turn.textLocal}</p>
                        {turn.textEn && <p className="msg-user-en">{turn.textEn}</p>}
                      </div>
                    </div>
                  );
                }

                const isStreaming = streamingTurnId === turn.id;
                const words = turn.textLocal.trim().split(/\s+/);
                const visibleLocal = isStreaming
                  ? words.slice(0, streamingWordCount).join(" ")
                  : turn.textLocal;
                const viewMode = turnLangView[turn.id] || "both";
                const copyPayload = [turn.textLocal, turn.textEn, turn.nextQuestion]
                  .filter(Boolean)
                  .join("\n");

                return (
                  <article key={turn.id} className="msg-agent-editorial">
                    {/* (a) Empathetic response + legal guidance in User's Language + English */}
                    {(viewMode === "both" || viewMode === "local" || !turn.textEn) && (
                      <p className="agent-local-text">{visibleLocal}</p>
                    )}
                    {!isStreaming &&
                      turn.textEn &&
                      (viewMode === "both" || viewMode === "en") && (
                        <p className="agent-en-text">{turn.textEn}</p>
                      )}

                    {/* (b) Animated inline "Saved to Form" micro-chips */}
                    {!isStreaming && turn.savedChips && turn.savedChips.length > 0 && (
                      <div className="saved-chips-row">
                        {turn.savedChips.map((chip, idx) => (
                          <span key={idx} className="saved-micro-chip">
                            ✓ {chip.label}: {chip.value}
                          </span>
                        ))}
                      </div>
                    )}

                    {/* (c) Highlighted single next question + compact action micro-icons */}
                    {!isStreaming && turn.nextQuestion && (
                      <div className="next-question-bar">
                        {(viewMode === "both" || viewMode === "local" || !turn.nextQuestionEn) && (
                          <p className="next-q-local">{turn.nextQuestion}</p>
                        )}
                        {turn.nextQuestionEn &&
                          (viewMode === "both" || viewMode === "en") && (
                            <p className="next-q-en">{turn.nextQuestionEn}</p>
                          )}
                      </div>
                    )}

                    {!isStreaming && (
                      <div className="msg-micro-actions">
                        <button
                          type="button"
                          className="micro-action-btn"
                          onClick={() =>
                            speakText(
                              turn.nextQuestion || turn.textLocal,
                              turn.langCode || detectedLang || "hi-IN",
                              undefined,
                              turn.nextQuestionEn || turn.textEn
                            )
                          }
                        >
                          🔊 Replay
                        </button>
                        <button
                          type="button"
                          className="micro-action-btn"
                          onClick={() => copyText(copyPayload, turn.id, true)}
                        >
                          {copiedTurnId === turn.id ? "✓ Copied" : "📋 Copy"}
                        </button>
                        {turn.textEn && (
                          <button
                            type="button"
                            className="micro-action-btn"
                            onClick={() =>
                              setTurnLangView((prev) => {
                                const cur = prev[turn.id] || "both";
                                const next: TurnLangView =
                                  cur === "both" ? "en" : cur === "en" ? "local" : "both";
                                return { ...prev, [turn.id]: next };
                              })
                            }
                          >
                            🌐 {viewMode === "both" ? "EN/Local" : viewMode.toUpperCase()}
                          </button>
                        )}
                      </div>
                    )}
                  </article>
                );
              })
            )}

            {pendingDisambiguation && (
              <div className="inline-disambig">
                {pendingDisambiguation.map((cand) => (
                  <button
                    key={cand.id}
                    type="button"
                    className="disambig-option"
                    disabled={orbState === "thinking"}
                    onClick={() => handleSelectDisambiguation(cand)}
                  >
                    <strong>{cand.short_title}</strong>
                    <span>{cand.portal}</span>
                  </button>
                ))}
              </div>
            )}

            {orbState === "thinking" && (
              <div className="thinking-row" aria-live="polite">
                <span className="thinking-dots">
                  <i />
                  <i />
                  <i />
                </span>
                <span>Understanding issue &amp; legal route...</span>
              </div>
            )}

            <div ref={feedEndRef} />
          </div>

          {/* Pinned Bottom Voice Dock */}
          <div className="voice-dock-wrap">
            {analysis && (
              <div className="live-transcript-pill">
                <span>Draft ready ({activeFullDept?.short_title || analysis.department.short_title}) · </span>
                <button
                  type="button"
                  className="micro-action-btn"
                  onClick={() => navigateToScreen("form")}
                >
                  View Form
                </button>
                <span> · </span>
                <button
                  type="button"
                  className="micro-action-btn"
                  onClick={() => startNewComplaintSession()}
                >
                  ＋ New Complaint
                </button>
              </div>
            )}

            {(liveSpeechCaption || orbState === "listening") && (
              <div className="live-transcript-pill" aria-live="polite">
                {liveSpeechCaption || "Listening... speak naturally in your language"}
              </div>
            )}

            <div className="voice-dock-bar">
              <button
                type="button"
                className="dock-btn"
                aria-label="Open samples or type"
                title="Samples & Type"
                onClick={() => setSheetOpen(true)}
              >
                +
              </button>

              <button
                type="button"
                className="dock-btn"
                aria-label="Open auto-filled form"
                title="View Form"
                onClick={() => void handleEndVoiceToForm()}
              >
                📄
              </button>

              <button
                type="button"
                className={`aurora-orb ${orbState}`}
                style={
                  orbState === "listening" && micLevel > 0.04
                    ? {
                        transform: `scale(${(1 + micLevel * 0.14).toFixed(3)})`,
                      }
                    : undefined
                }
                disabled={orbState === "thinking"}
                onClick={handleOrbTap}
                aria-label={`Voice orb (${orbState})`}
              >
                <span className="aurora-core" />
                <span className="aurora-state-text">
                  {orbState === "speaking"
                    ? "Speaking"
                    : orbState === "listening"
                    ? "Listening"
                    : orbState === "thinking"
                    ? "Thinking"
                    : "Speak"}
                </span>
              </button>

              <button
                type="button"
                className={`dock-btn ${orbState === "listening" ? "dock-active" : ""}`}
                aria-label={orbState === "listening" ? "Stop mic" : "Start mic"}
                title={orbState === "listening" ? "Stop & Send" : "Start Mic"}
                disabled={orbState === "thinking"}
                onClick={() => {
                  if (orbState === "listening") {
                    stopListeningAndSubmit(false);
                  } else if (orbState === "speaking") {
                    welcomeCancelledRef.current = true;
                    stopAllAudio();
                    void startListeningTurn();
                  } else if (!hasWelcomed && conversationFeed.length === 0) {
                    playBilingualWelcomeThenListen();
                  } else {
                    void startListeningTurn();
                  }
                }}
              >
                {orbState === "listening" ? "⏹" : "🎙️"}
              </button>

              <button
                type="button"
                className="dock-btn dock-end"
                aria-label="End voice chat and open form"
                title="Open Form View"
                onClick={() => void handleEndVoiceToForm()}
              >
                ✕
              </button>
            </div>
          </div>
        </main>
      )}

      {/* SCREEN 2: In-Detail Auto-Filled Form View */}
      {screen === "form" && (
        <main className="subscreen-scroll slide-in">
          <div className="subscreen-nav">
            <button type="button" className="btn-back" onClick={() => navigateToScreen("chat")}>
              ← Back to Voice
            </button>
            <span className="subscreen-title">Auto-Filled Form</span>
          </div>

          {!analysis ? (
            <section className="panel">
              <h2>No Grievance Details Yet</h2>
              <p className="muted-copy">
                Speak your problem on the Voice screen or pick a sample case so NyayaDoot can
                auto-fill your legal petition.
              </p>
              <button type="button" className="btn-solid-dark" onClick={() => navigateToScreen("chat")}>
                🎙️ Back to Voice Interaction
              </button>
            </section>
          ) : (
            <>
              {/* 1. Bilingual Spoken Summary Banner */}
              <section className="panel summary-banner">
                <div className="panel-head">
                  <h3>Spoken Summary</h3>
                  <button
                    type="button"
                    className="btn-pill-soft"
                    onClick={() =>
                      speakText(
                        analysis.spoken_summary,
                        analysis.language,
                        undefined,
                        summaryEnText || undefined
                      )
                    }
                  >
                    🔊 Listen / Replay
                  </button>
                </div>
                <p className="summary-local">{analysis.spoken_summary}</p>
                {summaryEnText && summaryEnText !== analysis.spoken_summary && (
                  <p className="summary-en-sub">{summaryEnText}</p>
                )}
              </section>

              {/* 2. Department & Legal Route Card */}
              <section className="panel">
                <div className="panel-head">
                  <h3>Department &amp; Legal Route</h3>
                  <button
                    type="button"
                    className="btn-pill-soft"
                    onClick={() => setShowDeptPicker((prev) => !prev)}
                  >
                    {showDeptPicker ? "Close" : "Change Department"}
                  </button>
                </div>

                {analysis.portal_kit.urgent_banner && (
                  <div className={`alert-strip ${analysis.portal_kit.urgent_banner.level}`}>
                    <strong>{analysis.portal_kit.urgent_banner.title}</strong>
                    <p>{analysis.portal_kit.urgent_banner.message}</p>
                  </div>
                )}

                <div className="route-grid">
                  {analysis.classification?.domain_name && (
                    <div className="route-span">
                      <span className="meta-label">Complaint Classification (Domain › Category)</span>
                      <strong>
                        {analysis.classification.domain_name} › {analysis.classification.category_name}
                        {analysis.classification.issue_type_name ? ` (${analysis.classification.issue_type_name})` : ""}
                      </strong>
                    </div>
                  )}
                  <div>
                    <span className="meta-label">Resolved Authority</span>
                    <strong>{analysis.department.name}</strong>
                  </div>
                  <div>
                    <span className="meta-label">Target Portal</span>
                    <span>
                      {analysis.department.portal}
                      {analysis.portal_kit.verification_label ? ` · ${analysis.portal_kit.verification_label}` : ""}
                    </span>
                  </div>
                  <div>
                    <span className="meta-label">Expected SLA</span>
                    <span>{analysis.portal_kit.sla_days} days</span>
                  </div>
                  <div>
                    <span className="meta-label">Classification vs Authority Confidence</span>
                    <span>
                      {Math.round(analysis.confidence * 100)}%
                      {typeof analysis.authority_resolution?.authority_confidence === "number"
                        ? ` / ${Math.round(analysis.authority_resolution.authority_confidence * 100)}%`
                        : ""}
                    </span>
                  </div>
                  {(analysis.jurisdiction?.state || analysis.jurisdiction?.municipality || analysis.jurisdiction?.ward) && (
                    <div className="route-span">
                      <span className="meta-label">Parsed Jurisdiction</span>
                      <span>
                        {[
                          analysis.jurisdiction.ward,
                          analysis.jurisdiction.municipality,
                          analysis.jurisdiction.district,
                          analysis.jurisdiction.state,
                        ]
                          .filter(Boolean)
                          .join(", ")}
                      </span>
                    </div>
                  )}
                  <div className="route-span">
                    <span className="meta-label">Escalation Authority</span>
                    <span>{analysis.department.escalation_authority}</span>
                  </div>
                </div>

                {showDeptPicker && (
                  <div className="dept-picker-list">
                    {(allDepartments.length > 0
                      ? [
                          ...allDepartments,
                          {
                            id: "dept_general_legal",
                            category: "general_legal_grievance",
                            name: "Appropriate Statutory Authority / Legal Redressal Forum",
                            short_title: "General Legal & Civic Petition (Other Legal Matters)",
                            portal: "CPGRAMS / NALSA Legal Aid / Appropriate Portal",
                            portal_url: "https://pgportal.gov.in/",
                            escalation_authority: "Appellate Authority / DLSA / Competent Court",
                            sla_days: 30,
                          },
                        ]
                      : analysis.candidate_departments.map((c) => ({
                          id: c.id,
                          name: c.name,
                          short_title: c.short_title,
                          portal: c.portal,
                          portal_url: "",
                          escalation_authority: "",
                          sla_days: 30,
                        }))
                    ).map((dept) => (
                      <button
                        key={dept.id}
                        type="button"
                        className={`dept-pick-item ${
                          dept.id === analysis.department.id ? "active" : ""
                        }`}
                        disabled={syncingForm}
                        onClick={() => void handleChangeDepartment(dept)}
                      >
                        <strong>{dept.short_title || dept.name}</strong>
                        <span>{dept.portal}</span>
                      </button>
                    ))}
                  </div>
                )}
              </section>

              {/* 3. Auto-Filled Citizen & Case Details */}
              <section className="panel">
                <div className="panel-head">
                  <h3>Citizen &amp; Case Details</h3>
                  <span className="meta-label">{savedFactsCount} fields saved</span>
                </div>

                <form className="voice-edit-form" onSubmit={(e) => void handleVoiceEditCommand(e)}>
                  <input
                    type="text"
                    value={voiceEditInput}
                    onChange={(e) => setVoiceEditInput(e.target.value)}
                    placeholder='Quick edit: e.g. "Change location to Gaya"'
                    aria-label="Quick edit command"
                  />
                  <button
                    type="submit"
                    disabled={!voiceEditInput.trim() || applyingVoiceEdit}
                  >
                    {applyingVoiceEdit ? "Applying..." : "Apply Edit"}
                  </button>
                </form>
                {voiceEditFeedback && <p className="voice-edit-feedback">{voiceEditFeedback}</p>}

                <div className="form-fields-stack">
                  {formFieldsList.map((f) => {
                    const val = knownFacts[f.key] || "";
                    const isFieldRec = formFieldListening === f.key;
                    return (
                      <div key={f.key} className="form-field-row">
                        <div className="form-field-label-bar">
                          <label htmlFor={`form-${f.key}`}>{f.label}</label>
                          {val.trim() && <span className="auto-tag">✓ Auto-filled</span>}
                        </div>
                        <div className="form-input-with-mic">
                          <input
                            id={`form-${f.key}`}
                            value={val}
                            placeholder={f.placeholder || "Enter detail"}
                            onChange={(e) => {
                              const nextVal = e.target.value;
                              setKnownFacts((prev) => {
                                const next = { ...prev, [f.key]: nextVal };
                                knownFactsRef.current = next;
                                return next;
                              });
                            }}
                          />
                          <button
                            type="button"
                            className={`field-mic-btn ${isFieldRec ? "recording" : ""}`}
                            aria-label={`Voice edit ${f.label}`}
                            onClick={() => {
                              if (isFieldRec) {
                                stopListeningAndSubmit(false);
                              } else {
                                void startListeningTurn(f.key);
                              }
                            }}
                          >
                            {isFieldRec ? "⏹" : "🎙️"}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* 4. Full Legal Petition Preview */}
              <section className="panel">
                <h3>Full Legal Petition Preview</h3>
                <div className="petition-box">
                  <p>
                    <strong>To:</strong> {analysis.formal_complaint.addressee}
                  </p>
                  <p>
                    <strong>Subject:</strong> {analysis.formal_complaint.subject}
                  </p>
                  <p>
                    <strong>Statement of Facts:</strong>{" "}
                    {analysis.formal_complaint.statement_of_facts}
                  </p>
                  <p>
                    <strong>Relief Sought:</strong> {analysis.formal_complaint.relief_sought}
                  </p>
                </div>

                <h4>Verified Statutory Provisions</h4>
                <ul className="legal-ul">
                  {analysis.verified_statutes.map((s) => (
                    <li key={s.id}>
                      <strong>{s.act}</strong> ({s.section}) — <span>{s.verified_source}</span>
                    </li>
                  ))}
                </ul>

                <h4>Supporting Attachments Checklist</h4>
                <ul className="checklist-ul">
                  {analysis.formal_complaint.attachments.map((att, idx) => (
                    <li key={idx}>☐ {att}</li>
                  ))}
                </ul>
              </section>

              <div className="sticky-cta-bar">
                <button
                  type="button"
                  className="btn-solid-dark btn-full"
                  disabled={syncingForm}
                  onClick={() => void handleConfirmFormToActions()}
                >
                  {syncingForm ? "Updating Draft..." : "Confirm & Proceed to Actions →"}
                </button>
              </div>
            </>
          )}
        </main>
      )}

      {/* SCREEN 3: Final Action Hub */}
      {screen === "actions" && analysis && (
        <main className="subscreen-scroll slide-in">
          <div className="subscreen-nav">
            <button type="button" className="btn-back" onClick={() => navigateToScreen("form")}>
              ← Edit Form Details
            </button>
            <span className="subscreen-title">Final Action Hub</span>
          </div>

          <section className="action-hub-cards">
            {/* 1. Download Form (PDF) */}
            <div className="hub-card hub-primary">
              <div className="hub-card-info">
                <span className="hub-step-tag">Action 1 · Formal Petition</span>
                <h2>Download Form (PDF)</h2>
                <p>
                  Tailored {analysis.department.short_title || analysis.department.name} legal
                  petition with verified statutes and checklist.
                </p>
              </div>
              <button
                type="button"
                className="btn-solid-dark btn-full"
                disabled={downloadingPdf}
                onClick={downloadPdf}
              >
                {downloadingPdf
                  ? "Generating PDF..."
                  : pdfDownloaded
                  ? "✓ Downloaded — Download Again"
                  : "📄 Download Form (PDF)"}
              </button>
            </div>

            {/* 2. Official Website / Submission Verification */}
            <div className="hub-card">
              <div className="hub-card-info">
                <span className="hub-step-tag">
                  Action 2 · {analysis.portal_kit.verification_label || "Official Portal"}
                </span>
                <h2>
                  {analysis.portal_kit.portal_url &&
                  analysis.portal_kit.portal_verification_status !== "unverified"
                    ? "Open Official Website"
                    : "Verify Local Submission Channel"}
                </h2>
                <p>
                  {analysis.portal_kit.target_portal} · SLA {analysis.portal_kit.sla_days} days
                </p>
                {analysis.portal_kit.submission_instructions &&
                  analysis.portal_kit.submission_instructions.length > 0 && (
                    <ul className="legal-ul" style={{ marginTop: "8px" }}>
                      {analysis.portal_kit.submission_instructions.map((step, i) => (
                        <li key={i}>{step}</li>
                      ))}
                    </ul>
                  )}
              </div>
              {analysis.portal_kit.portal_url &&
              analysis.portal_kit.portal_verification_status !== "unverified" ? (
                <a
                  href={analysis.portal_kit.portal_url}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-teal-solid btn-full"
                >
                  🌐 Open Official Website ↗
                </a>
              ) : (
                <div className="alert-strip warning">
                  <strong>Official Portal Unverified</strong>
                  <p>
                    No single official URL is pre-verified for this local body. Please verify your state or municipal website before submitting.
                  </p>
                </div>
              )}
            </div>

            {/* 3. Call Helpline */}
            <div className="hub-card hub-helpline">
              <div className="hub-card-info">
                <span className="hub-step-tag">Action 3 · Direct Support</span>
                <h2>Call Helpline ({activeHelplineNumber})</h2>
                <p>{activeHelplineLabel}</p>
              </div>
              <a href={`tel:${activeHelplineNumber}`} className="btn-helpline-solid btn-full">
                📞 Call Helpline: {activeHelplineNumber}
              </a>
            </div>
          </section>

          {/* Copy-Ready Portal Kit */}
          <section className="panel">
            <div className="panel-head">
              <h3>Copy-Ready Portal Kit</h3>
              <span className="meta-label">
                {analysis.portal_kit.character_count} / {analysis.portal_kit.character_limit} chars
              </span>
            </div>

            {analysis.portal_kit.copy_fields.map((f, idx) => (
              <div key={idx} className="portal-copy-item">
                <div className="portal-copy-head">
                  <strong>{f.label}</strong>
                  <button
                    type="button"
                    className="btn-pill-soft"
                    onClick={() => copyText(f.value, idx, false)}
                  >
                    {copiedIdx === idx ? "✓ Copied" : "Copy"}
                  </button>
                </div>
                <div className="portal-copy-val">{f.value}</div>
              </div>
            ))}
          </section>

          <div className="footer-action-row">
            <button type="button" className="btn-outline" onClick={() => navigateToScreen("form")}>
              ← Edit Form Details
            </button>
            <button type="button" className="btn-solid-dark" onClick={resetSession}>
              Start New Session
            </button>
          </div>
        </main>
      )}

      {/* Bottom Sheet (+ / ⋯): Quick Demo Presets & Manual Type Input */}
      {sheetOpen && (
        <div
          className="sheet-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Samples and Type Input"
          onClick={() => setSheetOpen(false)}
        >
          <div className="bottom-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />
            <div className="sheet-head">
              <strong>Type or Try a Sample Case</strong>
              <button
                type="button"
                className="icon-btn"
                aria-label="Close sheet"
                onClick={() => setSheetOpen(false)}
              >
                ✕
              </button>
            </div>

            <div className="wispr-toggle-row">
              <div className="wispr-toggle-copy">
                <strong>⚡ Wispr Flow Dictation Mode</strong>
                <span>Skips server STT &amp; treats dictated text directly</span>
              </div>
              <button
                type="button"
                className={`wispr-pill-toggle ${wisprFlowMode ? "active" : ""}`}
                aria-pressed={wisprFlowMode}
                onClick={() => setWisprFlowMode((prev) => !prev)}
              >
                {wisprFlowMode ? "ON" : "OFF"}
              </button>
            </div>

            <form className="sheet-type-form" onSubmit={handleTypedSubmit}>
              <textarea
                rows={3}
                value={typedInput}
                onChange={(e) => setTypedInput(e.target.value)}
                placeholder={
                  wisprFlowMode
                    ? "Dictate with Wispr Flow or paste clean transcript..."
                    : "Type your grievance or answer in any Indian language..."
                }
              />
              <button
                type="submit"
                className="btn-solid-dark btn-full"
                disabled={!typedInput.trim() || orbState === "thinking"}
              >
                Send to NyayaDoot →
              </button>
            </form>

            {presets.length > 0 && (
              <div className="sheet-presets">
                <span className="meta-label">Quick Demo Presets</span>
                <div className="sheet-preset-list">
                  {presets.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className="sheet-preset-btn"
                      onClick={() => {
                        startNewComplaintSession({
                          overrideLang: p.language,
                        });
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
          </div>
        </div>
      )}
    </div>
  );
}
