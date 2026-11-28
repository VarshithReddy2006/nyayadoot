# Conversation: Wisprflow ps check

**Conversation ID:** 9fb11d4e-8ff5-433c-9457-d42e1956ebc6  

**Source Topic:** Scaler × Wispr Flow Hackathon - Problem Statement Analysis  

---

## 👤 User

https://hackos.scaler.com/wispr/
visit this and look at the guidelines
and give me a list of problem statements that we can choose
The problem should be unique, and should actually solve real world problems

## 🤖 Assistant

Waiting for the browser subagent to inspect the hackathon guidelines and details from https://hackos.scaler.com/wispr/...

---

## 👤 User

continue

## 👤 User

https://hackos.scaler.com/wispr/
visit this and look at the guidelines
and give me a list of problem statements that we can choose
The problem should be unique, and should actually solve real world problems

## 🤖 Assistant

I've dispatched a browser subagent to visit `https://hackos.scaler.com/wispr/` and inspect all the guidelines, themes, tracks, rules, and evaluation criteria. I'll analyze the details as soon as it reports back.

---

## 🤖 Assistant

I will wait for the subagent to finish extracting the hackathon guidelines and requirements from the page.

---

## 🤖 Assistant

Here is an analysis of the **Scaler × Wispr Flow "India Runs on Voice"** hackathon guidelines, followed by a curated list of **unique, high-impact problem statements** designed specifically to solve real-world Indian challenges.

---

### Key Guidelines & Hackathon Context

| Dimension | Details |
| :--- | :--- |
| **Theme** | **"Build voice-first tools for India"** — software where speech is the primary input mode ("talking, not typing"), designed for how India lives and works, built hands-free using Wispr Flow. |
| **The 5 Tracks** | 1. **Public Infrastructure & Civic Services**<br>2. **Healthcare Access**<br>3. **Inclusive Education**<br>4. **Livelihoods & Small Business**<br>5. **Everyday Access for All** |
| **Target Demographics** | Kirana merchants, farmers, ASHA/ANM workers, auto drivers, first-generation students, elderly citizens, migrant workers, persons with disabilities, across regional hubs (Delhi, Chennai, Kolkata, Mumbai, Bengaluru, Hyderabad, Guwahati, Patna, etc.). |
| **Core Constraints** | Must accommodate **regional languages & code-switching** (e.g., Hinglish, Tanglish, mixing local dialects with English/numerical terms) and convert unstructured natural speech into structured digital actions. |
| **Timelines** | • **Round 1 (Online - Idea & Exploration)**: Closes **27 Nov 2026** (11:59 PM IST)<br>• **Round 2 (Online - The Build)**: **27 Nov – 29 Nov 2026**<br>• **Round 3 (On-Campus Grand Finale)**: **13 Dec 2026** (Demo before Wispr leadership & VCs) |
| **Prize Pool** | **₹30 Lakhs** across top 15 teams (₹7L for 1st place, ₹5L for 2nd, ₹3L for 3rd, + Wispr Flow Pro licenses + Singapore trip + hiring interviews). |

---

### Top Curated Problem Statements

To stand out, your project shouldn't merely be a generic "speech-to-text wrapper" or a chatbot clone. The winning projects will demonstrate **deep domain understanding**, **unstructured-to-structured schema extraction**, and **ambient/hands-free execution**.

---

#### Track 1: Public Infrastructure & Civic Services

##### 1. "NyayaDoot" — Spoken Grievance, RTI & Consumer Complaint Drafter for Non-Literate Citizens
* **The Real Problem**: Millions of citizens struggle to access government grievance redressal portals (CPGRAMS, RTI Online, State e-Districts, or consumer courts) because filing complaints requires formal, bureaucratic legal jargon in English/Hindi. Most citizens speak colloquially in regional dialects with emotional narratives rather than structured legal points.
* **The Voice-First Solution**:
  * The citizen explains their grievance naturally by voice (e.g., in Bhojpuri, Telugu, Bengali, or Marathi): *"The village transformer burnt down 3 weeks ago, the junior engineer asked for ₹2,000, and my crops are drying up."*
  * The system isolates facts, identifies relevant administrative departments, maps sections (e.g., under the Electricity Act or RTI Act, 2005), and converts the spoken account into a formal, structured petition/complaint with supporting metadata.
  * Generates an actionable PDF and auto-fills submission fields via voice confirmation.
* **Why It’s Unique**: Bridges the massive linguistic and legal divide between conversational citizen vernacular and rigid government bureaucracies.

##### 2. "GramSutra" — Voice-Driven Welfare Entitlement Discovery & DBT Dispute Resolution
* **The Real Problem**: Over 400 Central and State Direct Benefit Transfer (DBT) schemes exist (PM-Kisan, Ayushman Bharat, widow pensions, rural housing), but eligible rural beneficiaries fail to receive funds due to minor mismatches (Aadhaar seeding, rejected e-KYC, banking status) and cannot interpret cryptic SMS errors.
* **The Voice-First Solution**:
  * Beneficiaries converse naturally with a voice agent: *"My PM-Kisan installment didn't come this month, what went wrong?"*
  * The voice assistant speaks back in their dialect, queries public status endpoints/dispute records, diagnoses the exact blocker (e.g., land registry verification pending at the Tehsildar level), and dictates step-by-step resolution scripts or generates a spoken appeal.

---

#### Track 2: Healthcare Access

##### 3. "SevaVani" — Ambient Hands-Free EHR & Triage Logger for ASHA & ANM Field Health Workers
* **The Real Problem**: India’s ~1 million ASHA (Accredited Social Health Activist) and ANM workers conduct door-to-door maternal/child care, vaccination monitoring, and TB screenings. They currently carry heavy physical registers or struggle with clunky mobile apps while simultaneously holding blood pressure cuffs, infant scales, and test strips.
* **The Voice-First Solution**:
  * An ambient, hands-free voice companion running in the background during family visits.
  * The worker speaks in code-mixed dialect: *"Sunita, 7 months pregnant, BP is 130 over 90, iron tablet 10 days skipped, pedal edema present."*
  * The system automatically parses vitals, flags high-risk pregnancy markers (pre-eclampsia), updates the ABHA (Ayushman Bharat Digital Mission) compliant FHIR schema, and generates a WhatsApp audio summary for the patient.
* **Why It’s Unique**: Solves a severe operational bottleneck in primary healthcare delivery by eliminating manual evening data entry after long field shifts.

##### 4. "AushadhMitra" — Dialect-Aware Prescription Navigator & Voice Pill-Clock for Elderly Patients
* **The Real Problem**: Elderly, chronic-care patients (hypertension, diabetes) often receive handwritten prescriptions or printed instructions in English/formal terms. They confuse dosages (e.g., taking morning medicines at bedtime) and have no immediate family member to re-read labels.
* **The Voice-First Solution**:
  * A voice-only pill companion: The user scans the prescription once (or speaks the medicine names), and thereafter interacts purely by voice.
  * The user asks: *"Did I take my blood pressure medicine today?", "Can I take the yellow pill after having tea?", "What should I do if I feel dizzy?"*
  * It maintains a conversational adherence log and proactively places voice calls in the elder's native tongue with gentle confirmation cues.

---

#### Track 3: Inclusive Education

##### 5. "BhashaSikshak" — Socratic Spoken Viva & Conceptual Explainer for Vernacular STEM Students
* **The Real Problem**: First-generation college and school students transitioning from regional medium schools to English-medium technical curricula (engineering, commerce, medicine) suffer from "silent classrooms"—they understand the concept in their mother tongue but cannot articulate it in written English examinations.
* **The Voice-First Solution**:
  * A voice-first conversational tutor where students explain concepts verbally in mixed dialect (e.g., Hinglish or Tanglish): *"Electromagnetic induction means whenever magnetic flux through a coil changes, an EMF is induced..."*
  * The tutor assesses conceptual depth, offers real-time conversational feedback, corrects misconceptions Socratic-style, and teaches how to articulate the exact answer in academic English.
* **Why It’s Unique**: Prioritizes oral comprehension and articulation over rote memorization.

##### 6. "Bol-Balak" — Interactive Storytelling & Articulation Therapy for Children with Speech Delays
* **The Real Problem**: Speech-language pathologists (SLPs) are scarce outside Tier-1 cities in India. Children with stuttering, articulation disorders, or English/vernacular developmental delays lack engaging, low-cost home therapy.
* **The Voice-First Solution**:
  * A dynamic interactive storybook driven by child vocalization: characters in the story only move forward when the child repeats target phonemes, answers questions aloud, or speaks full sentences.
  * It tracks phonemic accuracy, speech rate, and pause intervals across regional languages, producing clinical progress reports for parents.

---

#### Track 4: Livelihoods & Small Business

##### 7. "VyaparBoli" — Ambient Multilingual Khata & B2B Order Intake for Kirana Merchants & Mandi Wholesalers
* **The Real Problem**: Kirana store owners and wholesale mandi traders deal with fast-moving, high-frequency transactions. Their hands are constantly busy packing grains, weighing vegetables, or handling cash. Existing "Khata" apps require continuous touchscreen tapping, manual price entry, and catalog navigation, leading many to stick to paper slips (*kaccha khata*).
* **The Voice-First Solution**:
  * A truly ambient voice-to-ledger system. The merchant simply speaks aloud during customer interactions:
    * *"Ramesh bhai 2 kilo arhar dal udhaar, 500 gram sarson tel cash, total kitna hua?"*
  * The system recognizes noisy background chatter, extracts the entity (Customer: Ramesh), payment status (Credit: Dal, Cash: Oil), computes the current inventory price, logs it to an audited ledger, and sends a WhatsApp invoice/UPI link immediately.
* **Why It’s Unique**: Works in real-time under noisy shop conditions with complex Indian measurement units (ser, tola, pawa, boris, kgs).

##### 8. "KisanSauda" — Spoken Mandi Price Arbitrage & Real-Time Voice Bargaining Agent
* **The Real Problem**: Smallholder farmers often sell produce to local middlemen (*arhtiyas*) at low rates because comparing Agmarknet/e-NAM prices across 5 nearby mandis requires navigating complex web tables on slow mobile networks.
* **The Voice-First Solution**:
  * The farmer speaks into their phone in their dialect: *"I harvested 15 quintals of Lokwan wheat in Sehore; where will I get the highest price today after transport?"*
  * The agent analyzes live mandi APMC rates, factors in transport costs and grading deductions, and returns spoken recommendations.
  * Additionally, it can record a spoken deal contract between the buyer and farmer to prevent arbitrary price cuts upon physical delivery.

---

#### Track 5: Everyday Access for All

##### 9. "ChakshuSaarthi" — Zero-Touch Spoken Smartphone Copilot for the Visually Impaired
* **The Real Problem**: While screen readers (TalkBack/VoiceOver) exist, navigating modern super-apps (UPI payments, food ordering, ride booking) requires memorizing complex touch gestures and listening through dozens of screen elements.
* **The Voice-First Solution**:
  * An intentional, conversational copilot that operates the smartphone through voice intents:
    * *"Send ₹250 to milkman on PhonePe with note for November milk."*
    * *"Book an auto on Uber to Secunderabad station and tell me the OTP."*
  * The copilot handles intent mapping, confirms critical financial steps with spoken biometrics or spoken PIN confirmations, and eliminates the need to touch the screen entirely.

##### 10. "PravasiVani" — Real-Time Voice Workplace Concierge for Inter-State Migrant Laborers
* **The Real Problem**: Over 50 million domestic migrant workers move between states (e.g., Hindi/Odia/Bhojpuri speakers working in Tamil Nadu, Kerala, or Gujarat). They face severe language barriers when negotiating wages, reading rent agreements, understanding workplace safety instructions, or visiting local clinics.
* **The Voice-First Solution**:
  * A continuous two-way audio bridge: Transcribes and interprets between regional language pairs in real time with contextual slang preservation.
  * Translates spoken contracts and safety warnings into audio notes, giving vulnerable blue-collar workers voice-first legal parity.

---

### Recommended Selection Strategy for Round 1

If you want the highest chance of winning, pick a statement that maximizes these three criteria:

1. **Unstructured to Structured Value**:
   * *Strong*: Converting messy, multi-language speech into a database record, legal document, or FHIR clinical note.
   * *Weak*: Just answering questions like a voice-enabled search engine.
2. **Noise & Code-Switching Resilience**:
   * India speaks in mixed dialects (e.g., *"Aaj 500 ka diesel dala, receipt WhatsApp kar do"*). Demonstrating that your system handles mixed grammar, local slangs, and noisy ambient backgrounds will impress Wispr engineers.
3. **High-Urgency Domain**:
   * **SevaVani** (ASHA Health Worker) or **VyaparBoli** (Kirana Ambient Khata) are standout choices because they tackle real daily economic and health workflows where typing is physically impractical.

---
