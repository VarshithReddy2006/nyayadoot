import { useEffect, useRef, useState } from "react";

type FlowStep = 1 | 2 | 3 | 4 | 5;

interface LanguageOption {
  code: string;
  label: string;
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

interface AnalysisResult {
  needs_retry: boolean;
  retry_reason?: string;
  language: string;
  confidence: number;
  low_confidence_warning: boolean;
  department: {
    id: string;
    name: string;
    portal: string;
    portal_url: string;
    escalation_authority: string;
    sla_days: number;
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
  };
  clarifying_questions: Array<{ field: string; prompt: string }>;
  spoken_summary: string;
  portal_autofill: Record<string, string | number>;
}

const STEPS = [
  { id: 1, label: "1. Language" },
  { id: 2, label: "2. Speak" },
  { id: 3, label: "3. Clarify" },
  { id: 4, label: "4. Review" },
  { id: 5, label: "5. PDF" },
] as const;

export default function App() {
  const [step, setStep] = useState<FlowStep>(1);
  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [languages, setLanguages] = useState<LanguageOption[]>([]);
  const [presets, setPresets] = useState<PresetOption[]>([]);

  const [selectedLang, setSelectedLang] = useState("hi-IN");
  const [transcript, setTranscript] = useState("");
  const [isListening, setIsListening] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const [analysis, setAnalysis] = useState<AnalysisResult | null>(null);
  const [complainantName, setComplainantName] = useState("");
  const [location, setLocation] = useState("");
  const [duration, setDuration] = useState("");

  const recognitionRef = useRef<any>(null);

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
  }, []);

  const speakText = (text: string, lang: string) => {
    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = lang === "bho-IN" ? "hi-IN" : lang;
    window.speechSynthesis.speak(utter);
  };

  const toggleMic = () => {
    setVoiceError(null);
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      setVoiceError(
        "Browser speech recognition is unavailable here. You can type or tap a demo preset below."
      );
      return;
    }

    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
      return;
    }

    const rec = new SpeechRecognition();
    rec.lang = selectedLang === "bho-IN" ? "hi-IN" : selectedLang;
    rec.interimResults = true;
    rec.continuous = true;

    rec.onresult = (event: any) => {
      let combined = "";
      for (let i = 0; i < event.results.length; i++) {
        combined += event.results[i][0].transcript + " ";
      }
      setTranscript(combined.trim());
    };

    rec.onerror = () => {
      setVoiceError("Could not hear clearly. Please try again in a quieter spot or use a preset.");
      setIsListening(false);
    };

    rec.onend = () => setIsListening(false);

    recognitionRef.current = rec;
    rec.start();
    setIsListening(true);
  };

  const runAnalyze = async (overrideText?: string, overrideLang?: string) => {
    const textToSend = (overrideText ?? transcript).trim();
    if (!textToSend) {
      setVoiceError("Please speak or enter your grievance first.");
      return;
    }

    setLoading(true);
    setVoiceError(null);
    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: textToSend,
          language: overrideLang ?? selectedLang,
          complainant_name: complainantName || null,
          location: location || null,
          duration: duration || null,
        }),
      });
      const data: AnalysisResult = await res.json();
      if (data.needs_retry) {
        setVoiceError(data.retry_reason || "Please speak a little more detail.");
        return;
      }
      setAnalysis(data);
      setComplainantName(data.extracted_facts.complainant_name || complainantName);
      setLocation(data.extracted_facts.location || location);
      setDuration(data.extracted_facts.duration || duration);

      if (data.clarifying_questions.length > 0 && step < 3) {
        setStep(3);
      } else {
        setStep(4);
        speakText(data.spoken_summary, data.language);
      }
    } catch {
      setVoiceError("Failed to reach NyayaDoot backend.");
    } finally {
      setLoading(false);
    }
  };

  const downloadPdf = async () => {
    if (!analysis) return;
    const res = await fetch("/api/generate-pdf", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        department_name: analysis.department.name,
        portal: analysis.department.portal,
        complainant_name: complainantName || "Citizen Applicant",
        location: location || "Not specified",
        duration: duration || "Ongoing",
        amount: analysis.extracted_facts.amount || "N/A",
        subject: String(analysis.portal_autofill.subject || "Formal Grievance"),
        narrative: analysis.extracted_facts.raw_narrative,
        escalation_authority: analysis.department.escalation_authority,
        statutes: analysis.verified_statutes,
      }),
    });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "NyayaDoot_Petition.pdf";
    a.click();
    URL.revokeObjectURL(url);
    setStep(5);
  };

  return (
    <div className="container">
      <header className="header">
        <div className="brand">
          <h1>NyayaDoot (न्यायदूत)</h1>
          <p>Voice-First Grievance, RTI &amp; Consumer Complaint Drafter</p>
        </div>
        {health && <span className="status-pill">{health.key_message}</span>}
      </header>

      <div className="steps">
        {STEPS.map((s) => (
          <div
            key={s.id}
            className={`step ${step === s.id ? "active" : step > s.id ? "done" : ""}`}
          >
            {s.label}
          </div>
        ))}
      </div>

      {voiceError && <div className="banner-warn">{voiceError}</div>}

      {step === 1 && (
        <section className="card">
          <h2>Choose your speaking language</h2>
          <p>Speak naturally in your own language. No login required.</p>
          <div className="lang-grid">
            {languages.map((lang) => (
              <button
                key={lang.code}
                className={selectedLang === lang.code ? "btn-primary" : "btn-secondary"}
                onClick={() => {
                  setSelectedLang(lang.code);
                  setStep(2);
                }}
              >
                {lang.label}
              </button>
            ))}
          </div>
        </section>
      )}

      {step === 2 && (
        <section className="card">
          <h2>Speak your problem</h2>
          <p>Tell us what happened, where it happened, and how long it has been pending.</p>

          <button
            className={`btn-mic ${isListening ? "recording" : ""}`}
            onClick={toggleMic}
          >
            {isListening ? "⏹ Stop Listening" : "🎙 Tap & Speak"}
          </button>

          <div className="preset-row">
            {presets.map((p) => (
              <button
                key={p.id}
                className="btn-chip"
                onClick={() => {
                  setSelectedLang(p.language);
                  setTranscript(p.text);
                }}
              >
                Demo: {p.title}
              </button>
            ))}
          </div>

          <textarea
            rows={4}
            placeholder="Your spoken words appear here (or type to test)..."
            value={transcript}
            onChange={(e) => setTranscript(e.target.value)}
          />

          <div className="actions">
            <button className="btn-secondary" onClick={() => setStep(1)}>
              Back
            </button>
            <button className="btn-primary" disabled={loading} onClick={() => runAnalyze()}>
              {loading ? "Analyzing..." : "Continue →"}
            </button>
          </div>
        </section>
      )}

      {step === 3 && analysis && (
        <section className="card">
          <h2>Quick Clarification</h2>
          <p>Help us fill the missing details so your petition is not rejected:</p>

          {analysis.clarifying_questions.map((q) => (
            <div key={q.field} style={{ marginBottom: "10px" }}>
              <label>
                <strong>{q.prompt}</strong>
              </label>
              {q.field === "complainant_name" && (
                <input
                  value={complainantName}
                  onChange={(e) => setComplainantName(e.target.value)}
                  placeholder="e.g. Kamla Devi"
                />
              )}
              {q.field === "location" && (
                <input
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="e.g. Ward 14, Patna"
                />
              )}
              {q.field === "duration" && (
                <input
                  value={duration}
                  onChange={(e) => setDuration(e.target.value)}
                  placeholder="e.g. 5 months"
                />
              )}
            </div>
          ))}

          <div className="actions">
            <button className="btn-secondary" onClick={() => setStep(2)}>
              Re-record
            </button>
            <button
              className="btn-primary"
              disabled={loading}
              onClick={() => {
                setStep(4);
                runAnalyze();
              }}
            >
              Confirm &amp; Review →
            </button>
          </div>
        </section>
      )}

      {step >= 4 && analysis && (
        <section className="card">
          <h2>Spoken Review &amp; Verified Petition</h2>
          {analysis.low_confidence_warning && (
            <div className="banner-warn">
              Low match confidence ({Math.round(analysis.confidence * 100)}%). Please verify the
              department below before downloading.
            </div>
          )}

          <p>{analysis.spoken_summary}</p>

          <button
            className="btn-secondary"
            onClick={() => speakText(analysis.spoken_summary, analysis.language)}
          >
            🔊 Read Summary Aloud
          </button>

          <div className="kv-grid">
            <div className="kv-item">
              <strong>Department</strong>
              {analysis.department.name}
            </div>
            <div className="kv-item">
              <strong>Portal</strong>
              {analysis.department.portal}
            </div>
            <div className="kv-item">
              <strong>Complainant</strong>
              {complainantName || "Citizen Applicant"}
            </div>
            <div className="kv-item">
              <strong>Location</strong>
              {location || "Not specified"}
            </div>
          </div>

          <h3>Verified Legal Basis (No Invented Citations)</h3>
          <ul>
            {analysis.verified_statutes.map((s) => (
              <li key={s.id}>
                <strong>{s.act}</strong> ({s.section}) — {s.verified_source}
              </li>
            ))}
          </ul>

          <div className="actions">
            <button className="btn-secondary" onClick={() => setStep(2)}>
              Edit Grievance
            </button>
            <button className="btn-primary" onClick={downloadPdf}>
              📄 Download Formal Petition PDF
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
