"""Unstructured spoken narrative -> structured Indian grievance schema extractor."""

from __future__ import annotations

import base64
import json
import os
import re
import time
import urllib.error
import urllib.request
import uuid
from datetime import datetime, timedelta
from typing import Any

from .kb import (
    DEPARTMENTS,
    get_department_by_id,
    get_verified_statutes,
    rank_departments,
)

GOVERNANCE_STT_HINTS = (
    "Indian civic grievance terms: tehsil, block, patwari, Aadhaar, ration, kotedar, "
    "thana, FIR, UTR, e-KYC, vidhwa pension, MGNREGA, job card, PM-JAY, Ayushman, "
    "RTPS, dakhil-kharij, CPGRAMS, consumer court, e-District."
)

LANGUAGE_PROMPTS: dict[str, dict[str, str]] = {
    "hi-IN": {
        "label": "हिन्दी (Hindi)",
        "welcome_voice": "नमस्ते! बताइए आपको क्या समस्या है, बस अपनी भाषा में बोलिए।",
        "disambiguate_voice": "आपकी समस्या इनमें से किस विभाग से जुड़ी है? कृपया सही विकल्प चुनें।",
        "summary_prefix": "आपकी शिकायत का सारांश तैयार है:",
        "ask_default": "कृपया यह आवश्यक जानकारी बताएं:",
        "noise_retry": "आस-पास शोर है और आखिरी बात साफ नहीं सुनाई दी। कृपया माइक के पास आकर दोबारा बोलें।",
        "vent_retry": "मैं समझ सकता हूँ कि आप परेशान हैं। कृपया एक छोटे वाक्य में बताएं कि क्या गलत हुआ और किस सरकारी दफ्तर या सेवा की बात है?",
        "short_retry": "आवाज़ बहुत छोटी थी। कृपया अपनी समस्या 1-2 साफ वाक्यों में बोलें।",
        "confirm_ask": "क्या मैं आपका पीडीएफ और पोर्टल फ़ॉर्म बना दूँ? हाँ बोलें, या बताएं क्या बदलना है।",
        "next_step_voice": "आपका शिकायत पीडीएफ तैयार हो गया है। अब नीचे दिए गए पोर्टल लिंक को खोलें और कॉपी किए गए बॉक्स वहां पेस्ट करके सबमिट करें।",
    },
    "bho-IN": {
        "label": "भोजपुरी (Bhojpuri)",
        "welcome_voice": "परनाम! बताईं का दिक्कत बा, बस आपन भाषा में बोलीं।",
        "disambiguate_voice": "राउर दिक्कत इनमें से कवन विभाग से जुड़ल बा? कृपया सही विकल्प पर टैप करीं।",
        "summary_prefix": "राउर शिकायत के सार तैयार बा:",
        "ask_default": "कृपया ई जरूरी जानकारी बता दीं:",
        "noise_retry": "आस-पास हल्ला बा आ आखिरी बात साफ ना सुनाइल। कृपया माइक के नजदीक आ के फिर से बोलीं।",
        "vent_retry": "हम समझत बानी रउआ परेशान बानी। कृपया एक लाइन में बताईं का गलत भइल आ कवन दफ्तर के मामला बा?",
        "short_retry": "बात बहुत छोट रहे। कृपया आपन समस्या 1-2 साफ लाइन में बताईं।",
        "confirm_ask": "का हम राउर पीडीएफ आ पोर्टल बॉक्स बना दीं? हाँ बोलीं, भा बताईं का बदले के बा।",
        "next_step_voice": "राउर शिकायत पीडीएफ तैयार हो गइल बा। अब नीचे देवल पोर्टल खोल के कॉपी कइल जानकारी ओहमें डाल दीं।",
    },
    "te-IN": {
        "label": "తెలుగు (Telugu)",
        "welcome_voice": "నమస్కారం! మీ సమస్య ఏమిటో మీ భాషలో చెప్పండి.",
        "disambiguate_voice": "మీ ఫిర్యాదు వీటిలో ఏ విభాగానికి సంబంధించినదో ఎంచుకోండి.",
        "summary_prefix": "మీ ఫిర్యాదు సారాంశం సిద్ధంగా ఉంది:",
        "ask_default": "దయచేసి ఈ ముఖ్యమైన వివరాన్ని చెప్పండి:",
        "noise_retry": "చుట్టూ శబ్దం ఎక్కువగా ఉంది, చివరి మాట సరిగ్గా వినిపించలేదు. దయచేసి మైక్ దగ్గరగా మళ్ళీ చెప్పండి.",
        "vent_retry": "మీ బాధ నాకు అర్థమైంది. దయచేసి ఒక చిన్న వాక్యంలో ఏమి జరిగిందో మరియు ఏ ఆఫీసు గురించో చెప్పండి.",
        "short_retry": "మాట చాలా చిన్నదిగా ఉంది. దయచేసి మీ సమస్యను 1-2 వాక్యాలలో స్పష్టంగా చెప్పండి.",
        "confirm_ask": "నేను మీ PDF మరియు పోర్టల్ ఫీల్డ్స్ తయారు చేయనా? అవును అని చెప్పండి, లేదా ఏమి మార్చాలో చెప్పండి.",
        "next_step_voice": "మీ ఫిర్యాదు PDF సిద్ధమైంది. ఇప్పుడు క్రింది పోర్టల్ లింక్‌ను తెరిచి, కాపీ చేసిన వివరాలను అక్కడ పేస్ట్ చేసి సబ్మిట్ చేయండి.",
    },
    "bn-IN": {
        "label": "বাংলা (Bengali)",
        "welcome_voice": "নমস্কার! আপনার কী সমস্যা হয়েছে তা নিজের ভাষায় বলুন।",
        "disambiguate_voice": "আপনার অভিযোগ নিচের কোন বিভাগের সাথে সম্পর্কিত? অনুগ্রহ করে সঠিক বিকল্পটি বেছে নিন।",
        "summary_prefix": "আপনার অভিযোগের সারসংক্ষেপ তৈরি হয়েছে:",
        "ask_default": "অনুগ্রহ করে এই প্রয়োজনীয় তথ্যটি দিন:",
        "noise_retry": "চারপাশে শব্দ থাকায় শেষের অংশ স্পষ্ট শোনা যায়নি। অনুগ্রহ করে মাইকের কাছে এসে আবার বলুন।",
        "vent_retry": "আপনার কষ্ট বুঝতে পারছি। অনুগ্রহ করে এক লাইনে বলুন কী সমস্যা হয়েছে এবং কোন সরকারি দপ্তরের বিষয়?",
        "short_retry": "কথা খুব ছোট ছিল। অনুগ্রহ করে আপনার সমস্যা ১-২টি স্পষ্ট বাক্যে বলুন।",
        "confirm_ask": "আমি কি আপনার পিডিএফ এবং পোর্টাল ফিল্ড তৈরি করব? হ্যাঁ বলুন, অথবা কী পরিবর্তন করতে হবে তা জানান।",
        "next_step_voice": "আপনার অভিযোগের পিডিএফ তৈরি হয়ে গেছে। এবার নিচের পোর্টাল লিংক খুলে কপি করা তথ্য সেখানে পেস্ট করে জমা দিন।",
    },
    "mr-IN": {
        "label": "मराठी (Marathi)",
        "welcome_voice": "नमस्कार! तुम्हाला काय अडचण आहे ते तुमच्या भाषेत सांगा.",
        "disambiguate_voice": "तुमची तक्रार खालीलपैकी कोणत्या विभागाशी संबंधित आहे? कृपया योग्य पर्याय निवडा.",
        "summary_prefix": "तुमच्या तक्रारीचा सारांश तयार आहे:",
        "ask_default": "कृपया ही आवश्यक माहिती सांगा:",
        "noise_retry": "आजूबाजूला आवाज असल्यामुळे शेवटचा भाग नीट ऐकू आला नाही. कृपया माईकजवळ येऊन पुन्हा सांगा.",
        "vent_retry": "तुमची अडचण मी समजू शकतो. कृपया एका सोप्या वाक्यात सांगा की काय चूक झाली आणि कोणत्या कार्यालयाशी संबंधित आहे?",
        "short_retry": "आवाज खूप छोटा होता. कृपया तुमची समस्या १-२ स्पष्ट वाक्यांत सांगा.",
        "confirm_ask": "मी तुमची पीडीएफ आणि पोर्टल माहिती तयार करू का? हो म्हणा, किंवा काय बदलायचे ते सांगा.",
        "next_step_voice": "तुमची तक्रार पीडीएफ तयार झाली आहे. आता खालील पोर्टल लिंक उघडून कॉपी केलेली माहिती तेथे पेस्ट करा.",
    },
    "en-IN": {
        "label": "English (India)",
        "welcome_voice": "Namaste, tell me what problem you are facing, just speak in your own language.",
        "disambiguate_voice": "Your issue could match more than one department. Please tap the correct option below.",
        "summary_prefix": "Here is your grievance summary for confirmation:",
        "ask_default": "Please share this required detail:",
        "noise_retry": "There is noise around you and I missed the last part. Could you repeat just the key detail closer to the mic?",
        "vent_retry": "I hear how stressful this is. In one simple line, could you tell me what went wrong and which office or service was involved?",
        "short_retry": "Audio was too short or unclear. Please speak your problem in 1 to 2 clear sentences.",
        "confirm_ask": "Should I create your PDF and portal fields? Say Yes to confirm, or tell me what to change.",
        "next_step_voice": "Your petition PDF is ready. Next, tap Open Portal below and paste each copy-ready box into the form.",
    },
}

FIELD_VOICE_PROMPTS: dict[str, dict[str, str]] = {
    "complainant_name": {
        "hi-IN": "कृपया शिकायतकर्ता का पूरा नाम बताएं।",
        "bho-IN": "रउआ आपन पूरा नाम बता दीं।",
        "te-IN": "దయచేసి ఫిర్యాదుదారుడి పూర్తి పేరు చెప్పండి.",
        "bn-IN": "অনুগ্রহ করে অভিযোগকারীর পুরো নাম বলুন।",
        "mr-IN": "कृपया तक्रारदाराचे पूर्ण नाव सांगा.",
        "en-IN": "Please share the complainant's full name for the formal complaint.",
    },
    "location": {
        "hi-IN": "कृपया अपना जिला, ब्लॉक, वार्ड या पता बताएं।",
        "bho-IN": "रउआ आपन जिला, ब्लॉक भा वार्ड नंबर बता दीं।",
        "te-IN": "దయచేసి మీ జిల్లా, మండలం లేదా వార్డు నంబర్ చెప్పండి.",
        "bn-IN": "অনুগ্রহ করে আপনার জেলা, ব্লক বা ওয়ার্ড নম্বর বলুন।",
        "mr-IN": "कृपया तुमचा जिल्हा, तालुका किंवा प्रभाग क्रमांक सांगा.",
        "en-IN": "Please share your district, block, ward, or full address.",
    },
    "duration": {
        "hi-IN": "यह समस्या कितने दिनों या महीनों से लंबित है?",
        "bho-IN": "ई दिक्कत केतना दिन भा महीना से चल रहल बा?",
        "te-IN": "ఈ సమస్య ఎన్ని రోజులు లేదా నెలలుగా పెండింగ్‌లో ఉంది?",
        "bn-IN": "এই সমস্যাটি কত দিন বা মাস ধরে চলছে?",
        "mr-IN": "ही समस्या किती दिवस किंवा महिन्यांपासून प्रलंबित आहे?",
        "en-IN": "Since how many days or months has this issue been pending?",
    },
    "bank_name": {
        "hi-IN": "कृपया बैंक, NBFC या पेमेंट ऐप का नाम बताएं।",
        "bho-IN": "कृपया बैंक, NBFC भा पेमेंट ऐप के नाम बता दीं।",
        "te-IN": "దయచేసి బ్యాంక్, NBFC లేదా UPI యాప్ పేరు చెప్పండి.",
        "bn-IN": "অনুগ্রহ করে ব্যাংক, NBFC বা পেমেন্ট অ্যাপের নাম বলুন।",
        "mr-IN": "कृपया बँक, NBFC किंवा पेमेंट अ‍ॅपचे नाव सांगा.",
        "en-IN": "Which Bank, NBFC, or UPI app is involved in this dispute?",
    },
    "utr_number": {
        "hi-IN": "कृपया लेनदेन की UTR या रेफरेंस संख्या बताएं (यदि उपलब्ध हो)।",
        "bho-IN": "कृपया लेनदेन के UTR भा रेफरेंस नंबर बता दीं।",
        "te-IN": "దయచేసి లావాదేవీ UTR లేదా రిఫరెన్స్ నంబర్ చెప్పండి.",
        "bn-IN": "অনুগ্রহ করে লেনদেনের UTR বা রেফারেন্স নম্বর বলুন।",
        "mr-IN": "कृपया व्यवहाराचा UTR किंवा रेफरन्स क्रमांक सांगा.",
        "en-IN": "Please share the UTR or Transaction Reference Number.",
    },
    "incident_date": {
        "hi-IN": "यह घटना या लेनदेन किस तारीख को हुआ था?",
        "bho-IN": "ई घटना भा लेनदेन कवन तारीख के भइल रहे?",
        "te-IN": "ఈ సంఘటన లేదా లావాదేవీ ఏ తేదీన జరిగింది?",
        "bn-IN": "এই ঘটনা বা লেনদেনটি কত তারিখে হয়েছিল?",
        "mr-IN": "ही घटना किंवा व्यवहार कोणत्या तारखेला झाला होता?",
        "en-IN": "On what date did the incident or transaction happen?",
    },
    "first_complaint_date": {
        "hi-IN": "आपने बैंक में पहली शिकायत किस तारीख को की थी (30 दिन के नियम के लिए)?",
        "bho-IN": "रउआ बैंक में पहिलका शिकायत कवन तारीख के कइनी (30 दिन के नियम खातिर)?",
        "te-IN": "మీరు బ్యాంకులో మొదటి ఫిర్యాదు ఏ తేదీన చేశారు (30 రోజుల నియమం కోసం)?",
        "bn-IN": "আপনি ব্যাংকে প্রথম অভিযোগ কবে করেছিলেন (৩০ দিনের নিয়মের জন্য)?",
        "mr-IN": "तुम्ही बँकेत पहिली तक्रार कोणत्या तारखेला केली होती (३० दिवसांच्या नियमासाठी)?",
        "en-IN": "When did you first complain to the bank in writing (required for RBI's 30-day rule)?",
    },
    "fraud_type": {
        "hi-IN": "यह धोखाधड़ी किस तरह से हुई (जैसे नकली OTP, फर्जी लिंक या UPI स्कैम)?",
        "bho-IN": "ई ठगी कइसे भइल (जइसे नकली OTP, फर्जी लिंक भा UPI स्कैम)?",
        "te-IN": "ఈ మోసం ఎలా జరిగింది (నకిలీ OTP, ఫిషింగ్ లింక్ లేదా QR స్కామ్)?",
        "bn-IN": "এই প্রতারণা কীভাবে হয়েছিল (যেমন ভুয়ো OTP, লিংক বা UPI স্ক্যাম)?",
        "mr-IN": "हा सायबर फ्रॉड कसा झाला (उदा. बनावट OTP, लिंक किंवा QR स्कॅम)?",
        "en-IN": "How did the cyber scam happen (e.g., OTP call, phishing link, QR scam)?",
    },
    "incident_datetime": {
        "hi-IN": "ठगी की तारीख और सही समय क्या था?",
        "bho-IN": "ठगी के तारीख आ सही समय का रहे?",
        "te-IN": "మోసం జరిగిన తేదీ మరియు ఖచ్చితమైన సమయం ఏమిటి?",
        "bn-IN": "প্রতারণার তারিখ এবং সঠিক সময় কী ছিল?",
        "mr-IN": "फसवणुकीची तारीख आणि नेमकी वेळ काय होती?",
        "en-IN": "What was the exact date and time of the scam transaction?",
    },
    "suspect_details": {
        "hi-IN": "धोखेबाज का फोन नंबर, UPI ID या खाता संख्या बताएं।",
        "bho-IN": "ठग के फोन नंबर, UPI ID भा खाता नंबर पता होखे त बताईं।",
        "te-IN": "మోసగాడి ఫోన్ నంబర్, UPI ID లేదా బ్యాంక్ ఖాతా వివరాలు తెలిస్తే చెప్పండి.",
        "bn-IN": "প্রতারকের ফোন নম্বর, UPI ID বা ব্যাংক অ্যাকাউন্ট নম্বর জানা থাকলে বলুন।",
        "mr-IN": "फसवणूक करणाऱ्याचा फोन नंबर, UPI ID किंवा खाते क्रमांक माहीत असल्यास सांगा.",
        "en-IN": "Please share the fraudster's phone number, UPI ID, or bank account if known.",
    },
    "ration_card_no": {
        "hi-IN": "कृपया अपना राशन कार्ड नंबर और प्रकार (AAY या PHH) बताएं।",
        "bho-IN": "कृपया आपन राशन कार्ड नंबर आ प्रकार (AAY भा PHH) बता दीं।",
        "te-IN": "దయచేసి మీ రేషన్ కార్డు నంబర్ మరియు రకం (AAY / PHH) చెప్పండి.",
        "bn-IN": "অনুগ্রহ করে আপনার রেশন কার্ড নম্বর এবং ধরন (AAY বা PHH) বলুন।",
        "mr-IN": "कृपया तुमचा रेशन कार्ड क्रमांक आणि प्रकार (AAY किंवा PHH) सांगा.",
        "en-IN": "Please share your Ration Card Number and card type (AAY / PHH).",
    },
    "dealer_name": {
        "hi-IN": "राशन डीलर (कोटेदार) का नाम या दुकान संख्या बताएं।",
        "bho-IN": "राशन कोटेदार (डीलर) के नाम भा दुकान नंबर बता दीं।",
        "te-IN": "రేషన్ డీలర్ పేరు లేదా షాపు/వార్డు నంబర్ చెప్పండి.",
        "bn-IN": "রেশন ডিলারের নাম বা দোকানের নম্বর বলুন।",
        "mr-IN": "रेशन दुकानदाराचे नाव किंवा दुकान क्रमांक सांगा.",
        "en-IN": "Please share the Fair Price Shop (FPS) dealer's name or shop/ward number.",
    },
    "job_card_no": {
        "hi-IN": "कृपया अपना मनरेगा जॉब कार्ड नंबर या कार्यस्थल का नाम बताएं।",
        "bho-IN": "कृपया आपन मनरेगा जॉब कार्ड नंबर भा काम के जगह के नाम बताईं।",
        "te-IN": "దయచేసి మీ MGNREGA జాబ్ కార్డ్ నంబర్ లేదా పని ప్రదేశం పేరు చెప్పండి.",
        "bn-IN": "অনুগ্রহ করে আপনার মনরেগা জব কার্ড নম্বর বা কাজের জায়গার নাম বলুন।",
        "mr-IN": "कृपया तुमचा मनरेगा जॉब कार्ड क्रमांक किंवा कामाच्या ठिकाणाचे नाव सांगा.",
        "en-IN": "Please share your MGNREGA Job Card Number or worksite name.",
    },
    "days_worked": {
        "hi-IN": "आपने कुल कितने दिन काम किया और किस अवधि में किया?",
        "bho-IN": "रउआ कुल केतना दिन काम कइनी आ कवन महीना में?",
        "te-IN": "మీరు మొత్తం ఎన్ని రోజులు మరియు ఏ తేదీలలో పని చేశారు?",
        "bn-IN": "আপনি মোট কত দিন এবং কোন তারিখে কাজ করেছেন?",
        "mr-IN": "तुम्ही एकूण किती दिवस आणि कोणत्या कालावधीत काम केले?",
        "en-IN": "How many days did you work, and during which dates?",
    },
    "employer_name": {
        "hi-IN": "ग्राम पंचायत, ठेकेदार या नियोक्ता का नाम बताएं।",
        "bho-IN": "ग्राम पंचायत, ठेकेदार भा काम देवे वाला के नाम बताईं।",
        "te-IN": "గ్రామ పంచాయతీ, కాంట్రాక్టర్ లేదా యజమాని పేరు చెప్పండి.",
        "bn-IN": "গ্রাম পঞ্চায়েত, ঠিকাদার বা নিয়োগকর্তার নাম বলুন।",
        "mr-IN": "ग्रामपंचायत, कंत्राटदार किंवा मालकाचे नाव सांगा.",
        "en-IN": "Please share the Gram Panchayat, employer, or contractor name.",
    },
    "police_station": {
        "hi-IN": "किस पुलिस थाने ने आपकी FIR लिखने से मना किया?",
        "bho-IN": "कवन पुलिस थाना राउर FIR लिखे से मना कइलस?",
        "te-IN": "ఏ పోలీస్ స్టేషన్ మీ FIR నమోదు చేయడానికి నిరాకరించింది?",
        "bn-IN": "কোন পুলিশ থানা আপনার FIR নিতে অস্বীকার করেছে?",
        "mr-IN": "कोणत्या पोलीस ठाण्याने तुमची FIR नोंदवून घेण्यास नकार दिला?",
        "en-IN": "Which Police Station (Thana) refused to register your FIR?",
    },
    "refusal_date": {
        "hi-IN": "थाने ने FIR लिखने से किस तारीख को मना किया?",
        "bho-IN": "थाना कवन तारीख के FIR लिखे से मना कइलस?",
        "te-IN": "పోలీస్ స్టేషన్ FIR నమోదు చేయడానికి ఏ తేదీన నిరాకరించింది?",
        "bn-IN": "থানা কত তারিখে FIR নিতে অস্বীকার করেছিল?",
        "mr-IN": "पोलीस ठाण्याने कोणत्या तारखेला FIR नोंदवण्यास नकार दिला?",
        "en-IN": "On what date did the police station refuse to register the FIR?",
    },
    "accused_details": {
        "hi-IN": "यदि आरोपी का नाम या विवरण पता हो तो बताएं।",
        "bho-IN": "अगर आरोपी के नाम भा जानकारी पता होखे त बताईं।",
        "te-IN": "నిందితుడి పేరు లేదా వివరాలు తెలిస్తే చెప్పండి.",
        "bn-IN": "অভিযুক্তের নাম বা বিবরণ জানা থাকলে বলুন।",
        "mr-IN": "आरोपीचे नाव किंवा माहिती असल्यास सांगा.",
        "en-IN": "Please share the accused person's name or details, if known.",
    },
    "hospital_name": {
        "hi-IN": "अस्पताल का नाम और शहर बताएं जहाँ अधिक पैसे लिए गए या इलाज से मना किया गया।",
        "bho-IN": "अस्पताल के नाम आ शहर बताईं जहाँ बेसी पइसा लिहल गइल भा इलाज से मना भइल।",
        "te-IN": "అధిక ఛార్జీలు వసూలు చేసిన లేదా చికిత్స నిరాకరించిన ఆసుపత్రి పేరు మరియు నగరం చెప్పండి.",
        "bn-IN": "যে হাসপাতালে বেশি টাকা নেওয়া হয়েছে বা চিকিৎসা দেওয়া হয়নি তার নাম ও শহর বলুন।",
        "mr-IN": "जास्त पैसे आकारलेल्या किंवा उपचार नाकारलेल्या रुग्णालयाचे नाव आणि शहर सांगा.",
        "en-IN": "What is the name and city of the hospital?",
    },
    "pmjay_id": {
        "hi-IN": "कृपया अपना आयुष्मान भारत (PM-JAY) कार्ड नंबर बताएं।",
        "bho-IN": "कृपया आपन आयुष्मान भारत (PM-JAY) कार्ड नंबर बताईं।",
        "te-IN": "దయచేసి మీ ఆయుష్మాన్ భారత్ (PM-JAY) కార్డ్ నంబర్ చెప్పండి.",
        "bn-IN": "অনুগ্রহ করে আপনার আয়ুষ্মান ভারত (PM-JAY) কার্ড নম্বর বলুন।",
        "mr-IN": "कृपया तुमचा आयुष्मान भारत (PM-JAY) कार्ड क्रमांक सांगा.",
        "en-IN": "Please share your Ayushman Bharat / PM-JAY ID number.",
    },
    "certificate_type": {
        "hi-IN": "आप किस प्रमाण पत्र या सेवा (जाति, आय, निवास, दाखिल-खारिज) के लिए आवेदन कर चुके हैं?",
        "bho-IN": "रउआ कवन प्रमाण पत्र (जाति, आय, निवास भा दाखिल-खारिज) खातिर आवेदन कइले बानी?",
        "te-IN": "మీరు ఏ సర్టిఫికేట్ లేదా సేవ (కుల, ఆదాయ, నివాస లేదా మ్యుటేషన్) కోసం దరఖాస్తు చేశారు?",
        "bn-IN": "আপনি কোন শংসাপত্র বা পরিষেবার (জাতি, আয়, বসবাস বা মিউটেশন) জন্য আবেদন করেছেন?",
        "mr-IN": "तुम्ही कोणत्या प्रमाणपत्रासाठी (जात, उत्पन्न, रहिवासी किंवा फेरफार) अर्ज केला आहे?",
        "en-IN": "Which certificate or service is delayed (Caste, Income, Domicile, or Land Mutation)?",
    },
    "application_no": {
        "hi-IN": "कृपया आवेदन या पावती (Acknowledgement) संख्या बताएं।",
        "bho-IN": "कृपया आवेदन भा रसीद (Acknowledgement) नंबर बताईं।",
        "te-IN": "దయచేసి మీ అప్లికేషన్ లేదా అక్నాలెడ్జ్‌మెంట్ నంబర్ చెప్పండి.",
        "bn-IN": "অনুগ্রহ করে আপনার আবেদন বা অ্যাকনলেজমেন্ট নম্বর বলুন।",
        "mr-IN": "कृपया तुमचा अर्ज किंवा पावती (Acknowledgement) क्रमांक सांगा.",
        "en-IN": "Please share your Application or Acknowledgement Number.",
    },
    "consumer_no": {
        "hi-IN": "कृपया बिजली बिल पर लिखा Consumer / CA नंबर बताएं।",
        "bho-IN": "कृपया बिजली बिल पर लिखल Consumer / CA नंबर बताईं।",
        "te-IN": "దయచేసి కరెంట్ బిల్లుపై ఉన్న Consumer / CA నంబర్ చెప్పండి.",
        "bn-IN": "অনুগ্রহ করে বিদ্যুৎ বিলের উপর থাকা Consumer / CA নম্বর বলুন।",
        "mr-IN": "कृपया वीज बिलावरील Consumer / CA क्रमांक सांगा.",
        "en-IN": "Please share your Electricity Consumer / CA Number.",
    },
    "company_name": {
        "hi-IN": "कृपया कंपनी, दुकान या वेबसाइट का नाम बताएं।",
        "bho-IN": "कृपया कंपनी, दुकान भा वेबसाइट के नाम बताईं।",
        "te-IN": "దయచేసి కంపెనీ, దుకాణం లేదా వెబ్‌সাইట్ పేరు చెప్పండి.",
        "bn-IN": "অনুগ্রহ করে কোম্পানি, দোকান বা ওয়েবসাইটের নাম বলুন।",
        "mr-IN": "कृपया कंपनी, दुकान किंवा वेबसाइटचे नाव सांगा.",
        "en-IN": "Please share the seller, brand, or company name.",
    },
    "target_authority": {
        "hi-IN": "आप किस सरकारी कार्यालय या विभाग (PIO) से जानकारी चाहते हैं?",
        "bho-IN": "रउआ कवन सरकारी दफ्तर भा विभाग (PIO) से जानकारी चाहत बानी?",
        "te-IN": "మీరు ఏ ప్రభుత్వ కార్యాలయం లేదా విభాగం (PIO) నుండి సమాచారం కోరుతున్నారు?",
        "bn-IN": "আপনি কোন সরকারি দপ্তর বা বিভাগ (PIO) থেকে তথ্য চান?",
        "mr-IN": "तुम्हाला कोणत्या सरकारी कार्यालयाकडून किंवा विभागाकडून (PIO) माहिती हवी आहे?",
        "en-IN": "Which public authority or office do you want to file the RTI with?",
    },
    "pension_id": {
        "hi-IN": "यदि पेंशन आईडी (Beneficiary ID) पता हो तो बताएं।",
        "bho-IN": "अगर पेंशन आईडी (Beneficiary ID) पता होखे त बताईं।",
        "te-IN": "పెన్షన్ లేదా లబ్ధిదారుని ID తెలిస్తే చెప్పండి.",
        "bn-IN": "পেনশন বা বেনিফিশিয়ারি আইডি জানা থাকলে বলুন।",
        "mr-IN": "पेन्शन किंवा लाभार्थी क्रमांक माहीत असल्यास सांगा.",
        "en-IN": "Please share your Pension / Beneficiary ID if available.",
    },
}


def _get_field_prompt(field_key: str, language: str, fallback_label: str) -> str:
    prompts = FIELD_VOICE_PROMPTS.get(field_key, {})
    if language in prompts:
        return prompts[language]
    if "hi-IN" in prompts and language == "bho-IN":
        return prompts["hi-IN"]
    if "en-IN" in prompts:
        return prompts["en-IN"]
    lang_cfg = LANGUAGE_PROMPTS.get(language, LANGUAGE_PROMPTS["en-IN"])
    return f"{lang_cfg['ask_default']} {fallback_label}"


def _extract_amount(text: str) -> str | None:
    m = re.search(r"(?:₹|rs\.?|inr|rupees?)\s*([\d,]+)", text, re.IGNORECASE)
    if m:
        return f"₹{m.group(1)}"
    m2 = re.search(r"([\d,]+)\s*(?:rupees|rs|रुपये|रुपए|रुपया)", text, re.IGNORECASE)
    return f"₹{m2.group(1)}" if m2 else None


def _extract_duration(text: str) -> str | None:
    m = re.search(
        r"(\d+\s*(?:days?|weeks?|months?|years?|दिन|दिनों|हफ्ते|महीने|महीनों|साल|రోజులు|నెలలు|দিন|মাস|दिवस|महिन्यांपासून))",
        text,
        re.IGNORECASE,
    )
    return m.group(1).strip() if m else None


def _extract_location(text: str) -> str | None:
    m = re.search(
        r"(?:ward\s*\d+(?:\s*,\s*[A-Za-z]+)?|sector\s*\d+(?:\s*,\s*[A-Za-z]+)?|block\s*[A-Za-z0-9]+|district\s*[A-Za-z]+)",
        text,
        re.IGNORECASE,
    )
    if m:
        return m.group(0).strip()
    m_zila = re.search(
        r"\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\s+(?:zile|jile|district)\b(?:.*?\b([A-Z][a-z]+)\s+panchayat\b)?",
        text,
        re.IGNORECASE,
    )
    if m_zila:
        if m_zila.group(2):
            return f"{m_zila.group(2).strip()} Panchayat, {m_zila.group(1).strip()}"
        return m_zila.group(1).strip()
    m_post = re.search(
        r"\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\s+(?:se|mein|me)\b",
        text,
    )
    if m_post:
        val = m_post.group(1).strip()
        if val.lower() not in {"main", "mere", "hum", "ham", "kaam", "paisa", "thana", "din", "mahine"}:
            return val
    m2 = re.search(
        r"\b(?:from|in|at|se)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\b",
        text,
    )
    if m2:
        val = m2.group(1).strip()
        if val.lower() not in {
            "india",
            "sir",
            "madam",
            "please",
            "bank",
            "police",
            "upi",
            "monday",
            "tuesday",
            "wednesday",
            "thursday",
            "friday",
            "saturday",
            "sunday",
        }:
            return val
    return None


_VAGUE_LOCATIONS = {
    "my area", "mere area", "area", "here", "there", "yahan", "wahan", "idhar",
    "udhar", "hamare yahan", "humare yahan", "my place", "nearby", "local",
    "मेरे एरिया", "मेरा एरिया", "मेरे क्षेत्र", "हमारे यहां", "यहाँ", "यहां", "मेरा इलाका",
}


def _is_vague_location(val: str | None) -> bool:
    if not val:
        return True
    norm = " ".join(val.strip().lower().split())
    return norm in _VAGUE_LOCATIONS or norm.startswith("mere area") or norm.startswith("my area")


def _extract_name(text: str) -> str | None:
    patterns = [
        r"(?:my name is|i am|this is)\s+([A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z]+)?)",
        r"(?:mera naam|naam)\s+([A-Za-z]+(?:\s+[A-Za-z]+)?)\s+(?:hai|h\b)",
        r"(?:^|[.!?]\s*)main\s+([A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z]+)?)(?=\s*[,]|(?:\s+[A-Z][a-z]+\s+(?:se|zile|jile)))",
    ]
    for pat in patterns:
        m = re.search(pat, text, re.IGNORECASE)
        if m:
            candidate = m.group(1).strip()
            if candidate.lower() not in {"hai", "hoon", "hu", "from", "speaking", "ward", "sector"}:
                return candidate
    return None


def _extract_utr(text: str) -> str | None:
    m = re.search(
        r"(?:utr|ref(?:erence)?(?:\s*no\.?)?|txn(?:\s*id)?|transaction\s*id)[:\s#-]*([A-Za-z0-9]{8,24})",
        text,
        re.IGNORECASE,
    )
    if m:
        return m.group(1).strip()
    m2 = re.search(r"\b(\d{12,22})\b", text)
    return m2.group(1) if m2 else None


def _extract_date(text: str) -> str | None:
    m = re.search(
        r"\b(\d{1,2}[-/]\d{1,2}[-/]\d{2,4}|\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*(?:\s+\d{4})?)\b",
        text,
        re.IGNORECASE,
    )
    return m.group(1).strip() if m else None


def _extract_bank_name(text: str) -> str | None:
    banks = [
        "State Bank of India",
        "SBI",
        "HDFC",
        "ICICI",
        "PNB",
        "Punjab National Bank",
        "Axis Bank",
        "Bank of Baroda",
        "BOB",
        "Canara Bank",
        "Union Bank",
        "Kotak",
        "Paytm",
        "PhonePe",
        "Google Pay",
        "GPay",
        "Bajaj Finserv",
    ]
    lowered = text.lower()
    for b in banks:
        if b.lower() in lowered:
            return b
    return None


def _extract_police_station(text: str) -> str | None:
    m = re.search(
        r"([A-Za-z\s]{3,28}\s+(?:police station|thana|ps))\b",
        text,
        re.IGNORECASE,
    )
    return m.group(1).strip() if m else None


def _extract_hospital(text: str) -> str | None:
    m = re.search(r"([A-Za-z\s]{3,35}\s+hospital)\b", text, re.IGNORECASE)
    return m.group(1).strip() if m else None


def _extract_application_no(text: str) -> str | None:
    m = re.search(
        r"(?:application|ack(?:nowledgement)?|app|job card|ration card|consumer|ca|pmjay)\s*(?:no\.?|number|id)?[:\s#-]*([A-Z0-9/-]{6,25})",
        text,
        re.IGNORECASE,
    )
    return m.group(1).strip() if m else None


def _extract_certificate_type(text: str) -> str | None:
    certs = [
        ("Caste Certificate", ("caste", "jati", "जाति")),
        ("Income Certificate", ("income", "aay", "आय")),
        ("Domicile / Residence Certificate", ("domicile", "residence", "niwas", "निवास")),
        ("Land Mutation (Dakhil-Kharij)", ("mutation", "dakhil", "दाखिल")),
    ]
    lowered = text.lower()
    for label, terms in certs:
        if any(t in lowered for t in terms):
            return label
    return None


def _extract_fraud_type(text: str) -> str | None:
    lowered = text.lower()
    if any(k in lowered for k in ("phishing", "fake link", "apk", "link")):
        if "kyc" in lowered or "otp" in lowered:
            return "Fake KYC / OTP Phishing Link Fraud"
        return "Phishing Link / Malicious APK Fraud"
    if "kyc" in lowered or "otp" in lowered:
        return "Fake KYC / OTP Impersonation Scam"
    if "qr" in lowered:
        return "UPI QR Code Fraud"
    if any(k in lowered for k in ("scam", "fraud", "thagi", "dhokha", "cheated", "stolen")):
        return "Online Financial / UPI Fraud"
    return None


def _extract_incident_datetime(text: str) -> str | None:
    m = re.search(
        r"\b((?:today|yesterday|\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*(?:\s+\d{4})?|\d{1,2}[-/]\d{1,2}[-/]\d{2,4})\s+(?:at\s+)?\d{1,2}:\d{2}\s*(?:am|pm)?)\b",
        text,
        re.IGNORECASE,
    )
    if m:
        return m.group(1).strip()
    return None


def _extract_first_complaint_date(text: str) -> str | None:
    m = re.search(
        r"(?:complained|complaint|reported|written).*?\bon\s+(\d{1,2}[-/]\d{1,2}[-/]\d{2,4}|\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*(?:\s+\d{4})?)\b",
        text,
        re.IGNORECASE,
    )
    return m.group(1).strip() if m else None


def _extract_days_worked(text: str) -> str | None:
    m = re.search(r"\b(\d+\s*(?:days?|din|दिन|दिवस))\s+(?:kaam|work|worked)\b", text, re.IGNORECASE)
    if m:
        return m.group(1).strip()
    m2 = re.search(r"\b(?:worked|kaam kiya)\s+(?:for\s+)?(\d+\s*(?:days?|din|दिन))\b", text, re.IGNORECASE)
    return m2.group(1).strip() if m2 else None


def _extract_employer_name(text: str) -> str | None:
    m = re.search(
        r"\b(Gram\s+(?:Pradhan|Panchayat(?:\s+[A-Z][a-z]+)?)|Contractor\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\b",
        text,
        re.IGNORECASE,
    )
    return m.group(1).strip() if m else None


_NUMBER_WORDS: dict[str, int] = {
    "one": 1, "ek": 1, "एक": 1,
    "two": 2, "do": 2, "दो": 2,
    "three": 3, "teen": 3, "तीन": 3,
    "four": 4, "chaar": 4, "char": 4, "चार": 4,
    "five": 5, "paanch": 5, "panch": 5, "पांच": 5, "पाँच": 5,
    "six": 6, "chhah": 6, "che": 6, "छह": 6,
    "seven": 7, "saat": 7, "सात": 7,
    "eight": 8, "aath": 8, "आठ": 8,
    "nine": 9, "nau": 9, "नौ": 9,
    "ten": 10, "das": 10, "दस": 10,
    "fifteen": 15, "pandrah": 15, "पंद्रह": 15,
    "twenty": 20, "bees": 20, "बीस": 20,
    "thirty": 30, "tees": 30, "तीस": 30,
}


def _resolve_relative_dates(text: str, ref_date: datetime | None = None) -> list[str]:
    """Convert mixed-language relative time phrases (e.g., 'chaar mahine pehle') to calendar dates."""
    now = ref_date or datetime.now()
    lowered = text.lower()
    resolved: list[str] = []

    if re.search(r"\b(yesterday|kal|बीते कल|कल)\b", lowered):
        dt = now - timedelta(days=1)
        resolved.append(dt.strftime("%d %B %Y") + " (approx. yesterday)")
    elif re.search(r"\b(today|aaj|आज)\b", lowered):
        resolved.append(now.strftime("%d %B %Y") + " (today)")

    num_alts = "|".join(re.escape(k) for k in _NUMBER_WORDS)
    pattern = rf"\b(\d+|{num_alts})\s*(days?|din|दिन|दिनों|weeks?|hafte|हफ्ते|हफ्तों|months?|mahine|mahino|महीने|महीनों|years?|saal|साल)\s*(?:ago|pehle|pahle|se|back|पहले|से|पूर्व)?\b"
    for m in re.finditer(pattern, lowered, re.IGNORECASE):
        raw_num = m.group(1).lower()
        count = int(raw_num) if raw_num.isdigit() else _NUMBER_WORDS.get(raw_num, 0)
        if count <= 0:
            continue
        unit = m.group(2).lower()
        if any(u in unit for u in ("day", "din", "दिन")):
            delta = timedelta(days=count)
        elif any(u in unit for u in ("week", "haft", "हफ्त")):
            delta = timedelta(weeks=count)
        elif any(u in unit for u in ("month", "mahin", "महीन")):
            delta = timedelta(days=count * 30)
        else:
            delta = timedelta(days=count * 365)
        dt = now - delta
        formatted = f"{dt.strftime('%d %B %Y')} (since {count} {unit})"
        if formatted not in resolved:
            resolved.append(formatted)

    return resolved


def _extract_local_fields(text: str) -> dict[str, str]:
    extracted: dict[str, str] = {}
    extractors = {
        "complainant_name": _extract_name,
        "location": _extract_location,
        "duration": _extract_duration,
        "amount": _extract_amount,
        "utr_number": _extract_utr,
        "incident_date": _extract_date,
        "first_complaint_date": _extract_first_complaint_date,
        "incident_datetime": _extract_incident_datetime,
        "fraud_type": _extract_fraud_type,
        "bank_name": _extract_bank_name,
        "police_station": _extract_police_station,
        "hospital_name": _extract_hospital,
        "certificate_type": _extract_certificate_type,
        "days_worked": _extract_days_worked,
        "employer_name": _extract_employer_name,
    }
    for key, fn in extractors.items():
        val = fn(text)
        if val:
            extracted[key] = val

    app_id = _extract_application_no(text)
    if app_id:
        lowered = text.lower()
        if "ration" in lowered:
            extracted["ration_card_no"] = app_id
        elif "job card" in lowered or "mgnrega" in lowered or "nrega" in lowered:
            extracted["job_card_no"] = app_id
        elif "pmjay" in lowered or "ayushman" in lowered:
            extracted["pmjay_id"] = app_id
        elif "consumer" in lowered or "meter" in lowered or "bijli" in lowered:
            extracted["consumer_no"] = app_id
        else:
            extracted["application_no"] = app_id

    return extracted


_GEMINI_COOLDOWN_UNTIL: float = 0.0
_GEMINI_COOLDOWN_SECONDS = 120.0


def _call_groq_llm(prompt: str, groq_key: str) -> dict[str, Any] | None:
    """Call Groq's OpenAI-compatible Chat Completions endpoint for structured JSON extraction."""
    model = os.getenv("GROQ_MODEL", "").strip() or "llama-3.3-70b-versatile"
    url = "https://api.groq.com/openai/v1/chat/completions"
    body = json.dumps(
        {
            "model": model,
            "temperature": 0.1,
            "response_format": {"type": "json_object"},
            "messages": [{"role": "user", "content": prompt}],
        }
    ).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=body,
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {groq_key}",
            "User-Agent": "NyayaDoot/0.4",
        },
    )
    with urllib.request.urlopen(req, timeout=10) as resp:
        data = json.loads(resp.read().decode("utf-8"))
        raw = data["choices"][0]["message"]["content"]
        parsed = json.loads(raw)
        parsed["_engine"] = "groq"
        return parsed


def _call_llm_json(
    prompt: str,
    validator: Any | None = None,
) -> dict[str, Any] | None:
    """Call configured LLM (Gemini -> Groq -> OpenAI) with automatic failover & cooldown."""
    global _GEMINI_COOLDOWN_UNTIL
    groq_key = os.getenv("GROQ_API_KEY", "").strip()
    gemini_key = os.getenv("GEMINI_API_KEY", "").strip()
    openai_key = os.getenv("OPENAI_API_KEY", "").strip()
    prefer_groq = os.getenv("LLM_PROVIDER", "").strip().lower() == "groq"

    if not groq_key and not gemini_key and not openai_key:
        return None

    now = time.monotonic()
    gemini_in_cooldown = now < _GEMINI_COOLDOWN_UNTIL

    providers: list[str] = []
    if prefer_groq and groq_key:
        providers.append("groq")
    if gemini_key and not gemini_in_cooldown:
        providers.append("gemini")
    if groq_key and "groq" not in providers:
        providers.append("groq")
    if openai_key:
        providers.append("openai")

    gemini_failed = gemini_in_cooldown

    for provider in providers:
        try:
            parsed: dict[str, Any] | None = None
            if provider == "groq":
                parsed = _call_groq_llm(prompt, groq_key)
            elif provider == "gemini":
                url = (
                    "https://generativelanguage.googleapis.com/v1beta/models/"
                    f"gemini-2.5-flash:generateContent?key={gemini_key}"
                )
                body = json.dumps(
                    {
                        "contents": [{"parts": [{"text": prompt}]}],
                        "generationConfig": {"responseMimeType": "application/json", "temperature": 0.1},
                    }
                ).encode("utf-8")
                req = urllib.request.Request(url, data=body, headers={"Content-Type": "application/json"})
                with urllib.request.urlopen(req, timeout=8) as resp:
                    data = json.loads(resp.read().decode("utf-8"))
                    raw = data["candidates"][0]["content"]["parts"][0]["text"]
                    parsed = json.loads(raw)
                    parsed["_engine"] = "gemini"
            elif provider == "openai":
                url = "https://api.openai.com/v1/chat/completions"
                body = json.dumps(
                    {
                        "model": "gpt-4o-mini",
                        "temperature": 0.1,
                        "response_format": {"type": "json_object"},
                        "messages": [{"role": "user", "content": prompt}],
                    }
                ).encode("utf-8")
                req = urllib.request.Request(
                    url,
                    data=body,
                    headers={
                        "Content-Type": "application/json",
                        "Authorization": f"Bearer {openai_key}",
                    },
                )
                with urllib.request.urlopen(req, timeout=8) as resp:
                    data = json.loads(resp.read().decode("utf-8"))
                    raw = data["choices"][0]["message"]["content"]
                    parsed = json.loads(raw)
                    parsed["_engine"] = "openai"

            if not parsed or (validator and not validator(parsed)):
                raise ValueError(f"Invalid payload from {provider}")
            if provider != "gemini" and gemini_failed:
                parsed["_fallback_from"] = "gemini"
            return parsed
        except (urllib.error.URLError, TimeoutError, KeyError, IndexError, ValueError, json.JSONDecodeError):
            if provider == "gemini":
                gemini_failed = True
                _GEMINI_COOLDOWN_UNTIL = time.monotonic() + _GEMINI_COOLDOWN_SECONDS
            continue

    return None


def _try_llm_extract(
    text: str,
    language: str,
    selected_department_id: str | None = None,
) -> dict[str, Any] | None:
    """Optionally call Groq, Gemini, or OpenAI REST API if keys exist; return None on any failure."""
    dept_catalog = [
        {
            "id": d["id"],
            "name": d["name"],
            "category": d["category"],
            "required_fields": [
                {"key": rf["key"], "label": rf["label"]}
                for rf in d.get("required_fields", [])
                if not rf.get("optional_for_prompt")
            ],
        }
        for d in DEPARTMENTS
    ]
    lang_instruction = (
        "auto-detect from the user narrative (must return one of: hi-IN, bho-IN, te-IN, bn-IN, mr-IN, en-IN)"
        if language == "auto"
        else language
    )
    prompt = (
        "You are NyayaDoot, an Indian civic & legal grievance classifier and structured extractor.\n"
        "Strictly classify the user's spoken grievance into ONE department_id from this verified list ONLY:\n"
        f"{json.dumps(dept_catalog, ensure_ascii=False)}\n"
        f"Language code: {lang_instruction}\n"
        f"Forced department_id (if user already tapped): {selected_department_id or 'None'}\n"
        f"User narrative: {text}\n\n"
        "Return ONLY valid JSON with keys:\n"
        "- detected_language (one of hi-IN, bho-IN, te-IN, bn-IN, mr-IN, en-IN matching the user's narrative)\n"
        "- department_id (string from list)\n"
        "- confidence (float 0.0-1.0)\n"
        "- alternate_department_ids (array of up to 2 plausible IDs if ambiguous)\n"
        "- extracted_fields (object of string key-value facts found ONLY in user text; never invent values)\n"
        "- plain_summary (2 concise sentences in user's language summarizing what they reported)\n"
        "- formal_subject (concise formal subject line in English)\n"
        "- formal_narrative (clear, formal English statement of facts based strictly on user text)\n"
        "- missing_field_questions (array of objects {field_key, question_in_user_language} for "
        "MANDATORY fields that are absent from the user's narrative for the detected department; "
        "phrase each question as a trusted local helper speaking directly to the citizen — "
        "warm, short, in their dialect (not bureaucratic); max 2 questions; "
        "if all mandatory fields are present return an empty array [])\n"
    )
    return _call_llm_json(prompt, validator=lambda p: bool(get_department_by_id(p.get("department_id"))))


def _strip_field_filler_local(field_key: str, spoken: str) -> str:
    """Deterministic fallback to strip conversational filler from a single-field spoken answer."""
    cleaned = " ".join(spoken.strip().split()).strip("।.,!? ")
    if not cleaned:
        return ""

    if field_key == "complainant_name":
        for pat in (
            r"^(?:मेरा\s+नाम|मोर\s+नाम|नाम|माझं\s+नाव|माझे\s+नाव|আমার\s+নাম|నా\s+పేరు)\s+(.+?)\s*(?:है|हूँ|हूं|बा|आहे|আছে|అండి|హై)?$",
            r"^(?:mera\s+naam|mor\s+naam|naam|my\s+name\s+is|i\s+am|this\s+is|i'm)\s+(.+?)(?:\s+(?:hai|hoon|hu|ba))?$",
        ):
            m = re.match(pat, cleaned, re.IGNORECASE)
            if m and m.group(1).strip():
                return m.group(1).strip("।.,!? ")
    elif field_key == "location":
        for pat in (
            r"^(?:मैं|हम|मेरा\s+जिला|जिला|स्थान|पता)\s+(.+?)\s*(?:से\s+बोल\s+रहा\s+हूँ|से\s+बोल\s+रही\s+हूँ|से|में|है)?$",
            r"^(?:i\s+am\s+from|from|at|in|district|ward)\s+(.+)$",
            r"^(.+?)\s+(?:se|mein|me|से|में)$",
        ):
            m = re.match(pat, cleaned, re.IGNORECASE)
            if m and m.group(1).strip():
                return m.group(1).strip("।.,!? ")
    elif field_key == "duration":
        for pat in (
            r"^(?:यह\s+समस्या|ये\s+दिक्कत|पिछले|since|for|from|pichle)\s+(.+?)\s*(?:से\s+चल\s+रही\s+है|से\s+बंद\s+है|से\s+लंबित\s+है|से\s+है|से|ago)?$",
        ):
            m = re.match(pat, cleaned, re.IGNORECASE)
            if m and m.group(1).strip():
                return m.group(1).strip("।.,!? ")
    elif field_key == "amount":
        amt = _extract_amount(cleaned)
        if amt:
            return amt
    elif field_key == "utr_number":
        utr = _extract_utr(cleaned)
        if utr:
            return utr
    elif field_key == "bank_name":
        bank = _extract_bank_name(cleaned)
        if bank:
            return bank

    return cleaned


def extract_single_field(
    field_key: str,
    spoken_answer: str,
    field_label: str = "",
    language: str = "hi-IN",
) -> dict[str, Any]:
    """Extract ONLY the clean target entity value from a spoken clarifying answer."""
    cleaned = " ".join(spoken_answer.strip().split())
    if not cleaned:
        return {"value": "", "engine": "empty"}

    prompt = (
        "You are NyayaDoot's entity extractor.\n"
        f"The citizen was asked for the field: '{field_label or field_key}' (key: {field_key}).\n"
        f"Language: {language}\n"
        f"Citizen's spoken reply: {cleaned}\n\n"
        "Extract ONLY the clean value for this field—strip conversational filler words "
        "(for example, from 'मेरा नाम मुकेश है' return 'मुकेश'; from 'My name is Mukesh Kumar' return 'Mukesh Kumar'; "
        "from 'मैं गया जिले से बोल रहा हूँ' return 'गया'; from 'यह समस्या 4 महीने से है' return '4 महीने').\n"
        "Keep the extracted value concise and in the same script/language or standard form as spoken.\n"
        'Return ONLY valid JSON: {"value": "<clean extracted value>"}'
    )
    llm_res = _call_llm_json(prompt, validator=lambda p: isinstance(p.get("value"), str) and bool(p["value"].strip()))
    if llm_res:
        return {
            "value": llm_res["value"].strip(),
            "engine": llm_res.get("_engine", "llm"),
        }

    return {
        "value": _strip_field_filler_local(field_key, cleaned),
        "engine": "local-regex",
    }


def _build_department_subject(dept: dict[str, Any], facts: dict[str, str]) -> str:
    category = dept.get("category", "rti_transparency")
    amount = facts.get("amount")
    amt_suffix = f" involving {amount}" if amount else ""

    subjects = {
        "pension_welfare": f"Urgent Request for Release of Pending Social Security / Welfare Pension{amt_suffix} under RTPS & CPGRAMS",
        "civic_water_sanitation": "Urgent Civic Complaint Regarding Water Supply Disruption / Pipeline Leakage & Sanitation",
        "civic_electricity": "Complaint Regarding Electricity Supply / Transformer / Billing Fault under Electricity Act, 2003",
        "consumer_dispute": f"Consumer Complaint for Deficiency of Service / Refund{amt_suffix} under Consumer Protection Act, 2019",
        "rti_transparency": "Application for Information under Section 6(1) of the Right to Information Act, 2005 (Form-A)",
        "banking_upi_rbi": f"Complaint under RBI Integrated Ombudsman Scheme, 2021 Regarding Banking / UPI / Loan Dispute{amt_suffix}",
        "cyber_scam_1930": f"Urgent Cyber Crime Incident Report & Freeze Request (Helpline 1930){amt_suffix} u/s 66C/66D IT Act, 2000",
        "pds_ration_nfsa": "Complaint Regarding Ration Denial / PDS Fair Price Shop Irregularity under NFSA, 2013 (Sec 14–16)",
        "mgnrega_labour_wages": f"Claim for Unpaid MGNREGA / Labour Wages & Delay Compensation{amt_suffix} under MGNREGA Act, 2005",
        "police_fir_refusal": "Application u/s 173(4) BNSS, 2023 Regarding Refusal by Police Station to Register FIR",
        "health_pmjay_hospital": f"Grievance Regarding Hospital Overcharging / PM-JAY Cashless Denial{amt_suffix} (CGRMS & CPA 2019)",
        "edistrict_rtps_delay": f"First Appeal / Grievance for Time-Bound Issuance of {facts.get('certificate_type', 'e-District Certificate')} under State RTPS Act",
    }
    return subjects.get(category, f"Formal Grievance / Action Request — {dept.get('name', 'Public Authority')}")


def _build_relief_prayer(dept: dict[str, Any], facts: dict[str, str]) -> str:
    category = dept.get("category", "")
    sla = dept.get("sla_days", 30)
    prayers = {
        "banking_upi_rbi": (
            f"It is respectfully prayed that the Hon'ble RBI Ombudsman direct {facts.get('bank_name', 'the concerned Bank/NBFC')} "
            f"to immediately reverse/refund the disputed amount ({facts.get('amount', 'as per records')}) along with applicable compensation "
            "for delay under the RBI Integrated Ombudsman Scheme, 2021."
        ),
        "cyber_scam_1930": (
            "It is urgently requested that an immediate cyber complaint / FIR be registered u/s 66C & 66D of the IT Act, 2000, "
            "lien/debit-freeze be placed on the recipient bank/UPI account(s) via the 1930 NCRP system, and recovery proceedings be initiated."
        ),
        "police_fir_refusal": (
            f"In view of the refusal by {facts.get('police_station', 'the concerned Police Station')} to register an FIR u/s 173(1) BNSS, "
            "it is respectfully prayed u/s 173(4) BNSS, 2023 that the Hon'ble Superintendent of Police direct immediate registration of the FIR "
            "and lawful investigation into the cognizable offence."
        ),
        "pds_ration_nfsa": (
            "It is requested that the District Grievance Redressal Officer (DGRO) enquire into the ration denial/overcharging under "
            "Sections 14–16 of NFSA, 2013, ensure immediate release of my entitled foodgrain quota, and take disciplinary action against the FPS dealer."
        ),
        "mgnrega_labour_wages": (
            "It is prayed that unpaid wages be disbursed immediately via DBT along with statutory delay compensation / unemployment allowance "
            "mandated under the 15-day wage rule of MGNREGA Act, 2005."
        ),
        "health_pmjay_hospital": (
            f"It is prayed that {facts.get('hospital_name', 'the empanelled hospital')} be directed to immediately provide cashless treatment / "
            f"refund the unauthorized amount ({facts.get('amount', 'charged illegally')}) under PM-JAY Guidelines & CPA 2019."
        ),
        "edistrict_rtps_delay": (
            f"It is prayed that the pending {facts.get('certificate_type', 'certificate/service')} application "
            f"({facts.get('application_no', 'acknowledgement attached')}) be processed and issued immediately under the notified State RTPS SLA timelines."
        ),
        "rti_transparency": (
            "I request that the certified point-wise information / records sought above be supplied within the statutory 30-day period "
            "under Section 7(1) of the RTI Act, 2005."
        ),
    }
    return prayers.get(
        category,
        f"I respectfully request that this grievance be registered with an official docket number and resolved within the mandated {sla}-day SLA with written/SMS confirmation.",
    )


def _build_formal_narrative(
    dept: dict[str, Any],
    facts: dict[str, str],
    raw_narrative: str,
) -> str:
    """Build a structured formal English statement of facts in local KB mode without inventing facts."""
    name = facts.get("complainant_name") or "the undersigned citizen applicant"
    loc = facts.get("location")
    duration = facts.get("duration")
    amount = facts.get("amount")
    category = dept.get("category", "")

    clauses: list[str] = []
    loc_phrase = f", residing at / reporting from {loc}" if loc else ""
    clauses.append(
        f"I, {name}{loc_phrase}, hereby submit this formal grievance before {dept.get('addressee_title') or dept.get('name')}."
    )

    detail_bits: list[str] = []
    if category == "banking_upi_rbi":
        if facts.get("bank_name"):
            detail_bits.append(f"Concerned Bank/Entity: {facts['bank_name']}")
        if facts.get("utr_number"):
            detail_bits.append(f"UTR/Ref No.: {facts['utr_number']}")
        if facts.get("incident_date"):
            detail_bits.append(f"Transaction Date: {facts['incident_date']}")
        if facts.get("first_complaint_date"):
            detail_bits.append(f"First Bank Complaint Date: {facts['first_complaint_date']}")
    elif category == "cyber_scam_1930":
        if facts.get("fraud_type"):
            detail_bits.append(f"Fraud Category: {facts['fraud_type']}")
        if facts.get("incident_datetime"):
            detail_bits.append(f"Incident Date & Time: {facts['incident_datetime']}")
        if facts.get("utr_number"):
            detail_bits.append(f"Transaction/UTR ID: {facts['utr_number']}")
        if facts.get("suspect_details"):
            detail_bits.append(f"Suspect Identifier: {facts['suspect_details']}")
    elif category == "police_fir_refusal":
        if facts.get("police_station"):
            detail_bits.append(f"Refusing Police Station: {facts['police_station']}")
        if facts.get("refusal_date"):
            detail_bits.append(f"Date of Refusal: {facts['refusal_date']}")
        if facts.get("incident_date"):
            detail_bits.append(f"Incident Date: {facts['incident_date']}")
    elif category == "mgnrega_labour_wages":
        if facts.get("job_card_no"):
            detail_bits.append(f"Job Card / Worksite: {facts['job_card_no']}")
        if facts.get("days_worked"):
            detail_bits.append(f"Work Period / Days Worked: {facts['days_worked']}")
        if facts.get("employer_name"):
            detail_bits.append(f"Panchayat / Employer: {facts['employer_name']}")
    elif category == "pds_ration_nfsa":
        if facts.get("ration_card_no"):
            detail_bits.append(f"Ration Card: {facts['ration_card_no']}")
        if facts.get("dealer_name"):
            detail_bits.append(f"FPS Dealer: {facts['dealer_name']}")

    if duration:
        detail_bits.append(f"Pending Duration: {duration}")
    if amount:
        detail_bits.append(f"Amount Involved: {amount}")

    if detail_bits:
        clauses.append("Verified particulars recorded from the complainant's statement: " + "; ".join(detail_bits) + ".")

    clauses.append(f'Complainant\'s original account: "{raw_narrative}"')
    return " ".join(clauses)


def _build_portal_copy_fields(
    dept: dict[str, Any],
    facts: dict[str, str],
    subject: str,
    safe_narrative: str,
) -> list[dict[str, str]]:
    """Build exact portal form copy-paste fields tailored to each department."""
    fields: list[dict[str, str]] = [
        {"label": "Target Portal", "value": dept.get("portal", "")},
        {"label": "Complainant Name", "value": facts.get("complainant_name") or "Citizen Applicant"},
    ]
    for req_field in dept.get("required_fields", []):
        k = req_field["key"]
        if k == "complainant_name":
            continue
        val = facts.get(k)
        if val:
            fields.append({"label": req_field["label"], "value": val})
    if facts.get("amount"):
        fields.append({"label": "Disputed / Claim Amount", "value": facts["amount"]})
    fields.append({"label": "Subject / Title", "value": subject})
    fields.append({"label": "Portal Description (Copy-Ready)", "value": safe_narrative})
    return fields


def _normalize_lang(raw: str | None) -> str | None:
    if not raw:
        return None
    val = raw.strip().lower()
    mapping = {
        "hi": "hi-IN",
        "hi-in": "hi-IN",
        "hindi": "hi-IN",
        "bho": "bho-IN",
        "bho-in": "bho-IN",
        "bhojpuri": "bho-IN",
        "te": "te-IN",
        "te-in": "te-IN",
        "telugu": "te-IN",
        "bn": "bn-IN",
        "bn-in": "bn-IN",
        "bengali": "bn-IN",
        "mr": "mr-IN",
        "mr-in": "mr-IN",
        "marathi": "mr-IN",
        "en": "en-IN",
        "en-in": "en-IN",
        "english": "en-IN",
    }
    return mapping.get(val)


def _infer_text_language(text: str) -> str:
    if re.search(r"[\u0C00-\u0C7F]", text):
        return "te-IN"
    if re.search(r"[\u0980-\u09FF]", text):
        return "bn-IN"
    if re.search(r"[\u0900-\u097F]", text):
        return "hi-IN"
    lowered = text.lower()
    if any(w in lowered for w in ("mera ", "meri ", "humara ", "hamara ", "nahi ", "paisa", "thana", "kotedar", "raua")):
        return "hi-IN"
    return "en-IN"


def _build_localized_summary(
    language: str,
    dept: dict[str, Any],
    facts: dict[str, str],
    statutes: list[dict[str, Any]],
) -> str:
    lang_cfg = LANGUAGE_PROMPTS.get(language, LANGUAGE_PROMPTS["en-IN"])
    dept_name = dept.get("short_title") or dept.get("name") or "Public Authority"
    portal = dept.get("portal") or "Official Portal"
    name = facts.get("complainant_name") or ("आवेदक" if language in ("hi-IN", "bho-IN", "mr-IN") else "Citizen")
    loc = facts.get("location") or ("अनिर्दिष्ट" if language in ("hi-IN", "bho-IN", "mr-IN") else "Not specified")
    law = ", ".join(s["act"] for s in statutes[:2]) or "Citizen Grievance Charter"

    if language == "hi-IN":
        return (
            f"{lang_cfg['summary_prefix']} आपकी शिकायत '{dept_name}' ({portal}) के लिए तैयार की गई है। "
            f"शिकायतकर्ता: {name}, स्थान: {loc}। लागू कानून: {law}।"
        )
    if language == "bho-IN":
        return (
            f"{lang_cfg['summary_prefix']} राउर अरजी '{dept_name}' ({portal}) खातिर तैयार बा। "
            f"नाम: {name}, जगह: {loc}। लागू नियम: {law}।"
        )
    if language == "te-IN":
        return (
            f"{lang_cfg['summary_prefix']} మీ ఫిర్యాదు '{dept_name}' ({portal}) కోసం సిద్ధమైంది. "
            f"పేరు: {name}, ప్రాంతం: {loc}. వర్తించే చట్టం: {law}."
        )
    if language == "bn-IN":
        return (
            f"{lang_cfg['summary_prefix']} আপনার অভিযোগ '{dept_name}' ({portal})-এর জন্য তৈরি হয়েছে। "
            f"নাম: {name}, স্থান: {loc}। প্রযোজ্য আইন: {law}।"
        )
    if language == "mr-IN":
        return (
            f"{lang_cfg['summary_prefix']} तुमची तक्रार '{dept_name}' ({portal}) साठी तयार आहे। "
            f"नाव: {name}, ठिकाण: {loc}। लागू कायदा: {law}।"
        )
    return (
        f"{lang_cfg['summary_prefix']} Your complaint is routed to {dept_name} ({portal}). "
        f"Complainant: {name}. Location: {loc}. Verified legal basis: {law}."
    )


def _detect_retry_issue(
    cleaned: str,
    ranked: list[dict[str, Any]],
) -> tuple[str, str] | None:
    """Detect whether spoken text is too short, noise-garbled, or pure emotional venting."""
    if len(cleaned) < 10:
        return "short", "short_retry"

    # Noise / garbled signal: mostly non-letter punctuation, repeated fragments, or <= 2 short tokens without digits
    words = [w for w in re.split(r"\s+", cleaned) if w]
    alpha_chars = sum(1 for ch in cleaned if ch.isalpha())
    if alpha_chars < 6 or (len(words) <= 2 and not re.search(r"\d", cleaned)):
        return "noise", "noise_retry"

    # Pure emotional venting: distress phrases with zero KB department hits and no extracted numbers/locations
    top_score = ranked[0]["score"] if ranked else 0
    vent_terms = (
        "pareshan", "tension", "dukhi", "rona", "mar ja", "kya karu", "kya karoon",
        "please help", "help me", "madad", "bahut bura", "bahut takleef", "taklif",
        "परेशान", "मदद", "रो", "दुखी", "तकलीफ", "హెల్ప్", "సాయం", "সাহায্য", "मदत",
    )
    lowered = cleaned.lower()
    if top_score == 0 and any(v in lowered for v in vent_terms) and not re.search(r"\d", cleaned):
        return "vent", "vent_retry"

    return None


def _compute_field_confidence(
    facts: dict[str, str],
    cleaned: str,
    llm_result: dict[str, Any] | None,
) -> tuple[dict[str, float], list[dict[str, str]]]:
    """Estimate per-entity confidence and surface uncertain names, amounts, dates, or IDs for read-back."""
    key_fields = (
        ("complainant_name", "Name"),
        ("location", "District / Location"),
        ("amount", "Amount"),
        ("incident_date", "Incident Date"),
        ("application_no", "Application No."),
        ("utr_number", "UTR / Reference No."),
        ("ration_card_no", "Ration Card No."),
        ("job_card_no", "Job Card No."),
    )
    conf_map: dict[str, float] = {}
    low_fields: list[dict[str, str]] = []
    lowered = cleaned.lower()

    for key, label in key_fields:
        val = facts.get(key)
        if not val:
            continue
        score = 0.88
        if llm_result and key in (llm_result.get("extracted_fields") or {}):
            score = 0.90
        elif key == "location" and not any(
            w in lowered for w in ("ward", "sector", "block", "district", "zile", "panchayat", "tehsil")
        ):
            score = 0.58
        elif key == "incident_date" and "approx." in val:
            score = 0.62
        elif key in ("application_no", "utr_number") and len(val) < 8:
            score = 0.55
        conf_map[key] = round(score, 2)
        if score < 0.70:
            low_fields.append({"field": key, "label": label, "value": val, "confidence": str(round(score, 2))})

    return conf_map, low_fields


_VOICE_EDIT_FIELD_ALIASES: dict[str, tuple[str, ...]] = {
    "location": ("district", "jila", "zila", "location", "address", "ward", "block", "tehsil", "place", "jagah", "जिला", "पता"),
    "complainant_name": ("name", "naam", "नाम"),
    "amount": ("amount", "rupees", "paisa", "money", "raqam", "रकम", "पैसा"),
    "incident_date": ("date", "tarikh", "तारीख"),
    "duration": ("duration", "days", "months", "time", "din", "mahine"),
    "bank_name": ("bank", "बैंक"),
    "utr_number": ("utr", "reference", "transaction id", "txn"),
    "police_station": ("police station", "thana", "थाना"),
    "ration_card_no": ("ration card", "ration number", "राशन कार्ड"),
    "job_card_no": ("job card", "जॉब कार्ड"),
    "application_no": ("application", "acknowledgement", "आवेदन"),
    "hospital_name": ("hospital", "अस्पताल"),
    "company_name": ("company", "seller", "brand", "दुकान", "कंपनी"),
}


def parse_voice_edit_command(
    command: str,
    language: str = "en-IN",
    current_fields: dict[str, str] | None = None,
) -> dict[str, Any]:
    """Parse a single-detail spoken correction like 'Change the district to Gaya' without restarting."""
    cleaned = " ".join(command.strip().split())
    lowered = cleaned.lower()
    if not cleaned:
        return {"matched": False, "field": None, "value": None}

    # Check explicit English pattern: "change/set/update [the] <field> to <value>"
    m_en = re.search(
        r"(?:change|set|update|correct|fix|make)\s+(?:the\s+|my\s+)?([a-z\s]{2,25}?)\s+(?:to|as|is)\s+(.+)$",
        cleaned,
        re.IGNORECASE,
    )
    if m_en:
        raw_field = m_en.group(1).strip().lower()
        new_val = m_en.group(2).strip().rstrip(".")
        for target_key, aliases in _VOICE_EDIT_FIELD_ALIASES.items():
            if any(a in raw_field for a in aliases):
                return {"matched": True, "field": target_key, "value": new_val}

    # Check Hinglish/Hindi pattern: "<field> [ko] <value> kar do / hai"
    m_hi = re.search(
        r"([a-z\u0900-\u097F\s]{2,25}?)\s+(?:ko\s+)?(.+?)\s+(?:kar do|kardo|kar dijiye|hai|h|कर दो|करें)\s*$",
        cleaned,
        re.IGNORECASE,
    )
    if m_hi:
        raw_field = m_hi.group(1).strip().lower()
        new_val = m_hi.group(2).strip().rstrip("।.")
        for target_key, aliases in _VOICE_EDIT_FIELD_ALIASES.items():
            if any(a in raw_field for a in aliases):
                return {"matched": True, "field": target_key, "value": new_val}

    # Fallback: check if any alias appears in command and extract trailing value after ':' or 'is'
    for target_key, aliases in _VOICE_EDIT_FIELD_ALIASES.items():
        for alias in aliases:
            m_tail = re.search(rf"\b{re.escape(alias)}\b\s*(?:is|:|=|to)\s*(.+)$", lowered, re.IGNORECASE)
            if m_tail:
                val = cleaned[m_tail.start(1):].strip().rstrip(".")
                if val:
                    return {"matched": True, "field": target_key, "value": val}

    return {"matched": False, "field": None, "value": None, "current_fields": current_fields or {}}


def analyze_grievance(
    text: str,
    language: str = "en-IN",
    complainant_name: str | None = None,
    location: str | None = None,
    duration: str | None = None,
    selected_department_id: str | None = None,
    field_values: dict[str, str] | None = None,
) -> dict[str, Any]:
    """Convert raw spoken narrative into a verified, department-specific structured grievance."""
    cleaned = " ".join(text.strip().split())
    resolved_lang = _infer_text_language(cleaned) if language == "auto" else (_normalize_lang(language) or "en-IN")
    lang_cfg = LANGUAGE_PROMPTS.get(resolved_lang, LANGUAGE_PROMPTS["en-IN"])

    # 1. Local weighted KB ranking (always computed for ground-truth candidates)
    ranked = rank_departments(cleaned, top_k=3) if len(cleaned) >= 10 else []

    retry_check = _detect_retry_issue(cleaned, ranked)
    if retry_check and not selected_department_id and not field_values:
        retry_type, msg_key = retry_check
        return {
            "needs_retry": True,
            "retry_type": retry_type,
            "retry_reason": lang_cfg.get(msg_key, lang_cfg["short_retry"]),
            "language": resolved_lang,
        }

    llm_result = _try_llm_extract(
        cleaned,
        "auto" if language == "auto" else resolved_lang,
        selected_department_id,
    )
    if language == "auto" and llm_result:
        det_lang = _normalize_lang(llm_result.get("detected_language"))
        if det_lang:
            resolved_lang = det_lang
            lang_cfg = LANGUAGE_PROMPTS.get(resolved_lang, LANGUAGE_PROMPTS["en-IN"])
    analysis_engine = llm_result.get("_engine", "local-verified-kb") if llm_result else "local-verified-kb"

    # 2. Resolve department selection (user tap override > LLM valid ID > local top-1)
    forced_dept = get_department_by_id(selected_department_id)
    if forced_dept:
        dept = forced_dept
        confidence = 0.98
        needs_disambiguation = False
    elif llm_result and get_department_by_id(llm_result.get("department_id")):
        dept = get_department_by_id(llm_result["department_id"]) or ranked[0]["department"]
        confidence = float(llm_result.get("confidence", 0.8))
        needs_disambiguation = confidence < 0.62
    else:
        dept = ranked[0]["department"] if ranked else DEPARTMENTS[0]
        confidence = ranked[0]["confidence"] if ranked else 0.35
        top_score = ranked[0]["score"] if ranked else 0
        second_score = ranked[1]["score"] if len(ranked) > 1 else 0
        needs_disambiguation = (
            confidence < 0.62
            or top_score == 0
            or (second_score > 0 and (top_score - second_score) <= 2)
        )

    # Candidate tap cards for disambiguation
    candidate_departments: list[dict[str, Any]] = []
    seen_ids: set[str] = set()
    if llm_result and isinstance(llm_result.get("alternate_department_ids"), list):
        for cid in [dept.get("id"), *llm_result["alternate_department_ids"]]:
            cdept = get_department_by_id(cid)
            if cdept and cdept["id"] not in seen_ids:
                seen_ids.add(cdept["id"])
                candidate_departments.append(
                    {
                        "id": cdept["id"],
                        "short_title": cdept.get("short_title", cdept["name"]),
                        "name": cdept["name"],
                        "description": cdept.get("description", ""),
                        "portal": cdept["portal"],
                        "confidence": confidence if cdept["id"] == dept["id"] else round(max(0.35, confidence - 0.15), 2),
                    }
                )
    for item in ranked:
        cdept = item["department"]
        if cdept["id"] not in seen_ids:
            seen_ids.add(cdept["id"])
            candidate_departments.append(
                {
                    "id": cdept["id"],
                    "short_title": cdept.get("short_title", cdept["name"]),
                    "name": cdept["name"],
                    "description": cdept.get("description", ""),
                    "portal": cdept["portal"],
                    "confidence": item["confidence"],
                }
            )
    candidate_departments = candidate_departments[:3]

    category = dept.get("category", "rti_transparency")
    statutes = get_verified_statutes(category)

    # 3. Extract & merge department-specific facts (explicit overrides win)
    merged_facts = _extract_local_fields(cleaned)
    relative_dates = _resolve_relative_dates(cleaned)
    if relative_dates and not merged_facts.get("incident_date"):
        merged_facts["incident_date"] = relative_dates[0]

    if llm_result and isinstance(llm_result.get("extracted_fields"), dict):
        for k, v in llm_result["extracted_fields"].items():
            cleaned_v = str(v).strip() if v is not None else ""
            if not cleaned_v or cleaned_v.lower() in {"null", "none", "n/a", "unknown"}:
                continue
            if k == "location" and _is_vague_location(cleaned_v):
                continue
            merged_facts.setdefault(k, cleaned_v)

    if merged_facts.get("location") and _is_vague_location(merged_facts["location"]):
        merged_facts.pop("location", None)

    if complainant_name:
        merged_facts["complainant_name"] = complainant_name.strip()
    if location:
        merged_facts["location"] = location.strip()
    if duration:
        merged_facts["duration"] = duration.strip()
    if field_values:
        for k, v in field_values.items():
            if v and v.strip():
                merged_facts[k] = v.strip()

    incident_dates: list[str] = []
    if merged_facts.get("incident_date"):
        incident_dates.append(merged_facts["incident_date"])
    for rd in relative_dates:
        if rd not in incident_dates:
            incident_dates.append(rd)

    field_confidence, low_confidence_fields = _compute_field_confidence(merged_facts, cleaned, llm_result)

    # 4. Identify ONLY missing mandatory fields for this specific department (max 3 short voice questions)
    clarifying_questions: list[dict[str, Any]] = []

    # Build LLM-generated question map if available (keyed by field_key)
    llm_question_map: dict[str, str] = {}
    if llm_result and isinstance(llm_result.get("missing_field_questions"), list):
        for item in llm_result["missing_field_questions"]:
            if isinstance(item, dict) and item.get("field_key") and item.get("question_in_user_language"):
                llm_question_map[item["field_key"]] = str(item["question_in_user_language"]).strip()

    for req_field in sorted(dept.get("required_fields", []), key=lambda x: x.get("priority", 99)):
        key = req_field["key"]
        if not merged_facts.get(key) and not req_field.get("optional_for_prompt"):
            # Prefer LLM-generated warm dialect question; fall back to static lookup
            prompt_text = llm_question_map.get(key) or _get_field_prompt(key, resolved_lang, req_field["label"])
            clarifying_questions.append(
                {
                    "field": key,
                    "label": req_field["label"],
                    "placeholder": req_field.get("placeholder", ""),
                    "prompt": prompt_text,
                    "prompt_source": "llm" if key in llm_question_map else "static",
                }
            )
    clarifying_questions = clarifying_questions[:3]

    # 5. Formal Subject, Narrative & Dual Output (Summary + Department-Specific Formal Complaint)
    formal_subject = (
        (llm_result or {}).get("formal_subject")
        or _build_department_subject(dept, merged_facts)
    )
    formal_narrative = (
        (llm_result or {}).get("formal_narrative")
        or _build_formal_narrative(dept, merged_facts, cleaned)
    )
    relief_prayer = _build_relief_prayer(dept, merged_facts)

    limit = int(dept.get("portal_description_limit", 2000))
    safe_desc = formal_narrative[:limit]

    spoken_summary = (llm_result or {}).get("plain_summary") or _build_localized_summary(
        resolved_lang, dept, merged_facts, statutes
    )

    portal_kit = {
        "target_portal": dept.get("portal"),
        "portal_url": dept.get("portal_url"),
        "sla_days": dept.get("sla_days", 30),
        "escalation_authority": dept.get("escalation_authority"),
        "urgent_banner": dept.get("urgent_banner"),
        "character_limit": limit,
        "character_count": len(safe_desc),
        "character_safe_description": safe_desc,
        "copy_fields": _build_portal_copy_fields(dept, merged_facts, formal_subject, safe_desc),
        "attachments": dept.get("attachments", []),
    }

    formal_complaint = {
        "template": dept.get("pdf_template", "generic"),
        "addressee": dept.get("addressee_title", dept.get("name")),
        "department_name": dept.get("name"),
        "subject": formal_subject,
        "statement_of_facts": formal_narrative,
        "relief_sought": relief_prayer,
        "details": merged_facts,
        "verified_statutes": statutes,
        "attachments": dept.get("attachments", []),
    }

    portal_autofill = {
        "target_portal": dept.get("portal"),
        "portal_url": dept.get("portal_url"),
        "grievance_category": category,
        "ministry_or_department": dept.get("name"),
        "complainant_name": merged_facts.get("complainant_name") or "Citizen Applicant",
        "location_ward_district": merged_facts.get("location") or "To be confirmed",
        "pending_duration": merged_facts.get("duration") or "To be confirmed",
        "amount_involved": merged_facts.get("amount") or "N/A",
        "subject": formal_subject,
        "escalation_authority": dept.get("escalation_authority"),
        "expected_sla_days": dept.get("sla_days", 30),
    }

    return {
        "needs_retry": False,
        "analysis_engine": analysis_engine,
        "fallback_from": (llm_result or {}).get("_fallback_from"),
        "language": resolved_lang,
        "category": category,
        "confidence": confidence,
        "low_confidence_warning": confidence < 0.62,
        "needs_disambiguation": needs_disambiguation,
        "disambiguate_prompt": lang_cfg["disambiguate_voice"],
        "confirm_prompt": lang_cfg["confirm_ask"],
        "next_step_voice": lang_cfg["next_step_voice"],
        "candidate_departments": candidate_departments,
        "department": dept,
        "verified_statutes": statutes,
        "incident_dates": incident_dates,
        "field_confidence": field_confidence,
        "low_confidence_fields": low_confidence_fields,
        "extracted_facts": {
            "complainant_name": merged_facts.get("complainant_name"),
            "location": merged_facts.get("location"),
            "duration": merged_facts.get("duration"),
            "amount": merged_facts.get("amount"),
            "incident_date": merged_facts.get("incident_date"),
            "raw_narrative": cleaned,
            "fields": merged_facts,
        },
        "clarifying_questions": clarifying_questions,
        "spoken_summary": spoken_summary,
        "formal_complaint": formal_complaint,
        "portal_kit": portal_kit,
        "portal_autofill": portal_autofill,
    }


def _encode_multipart(
    fields: dict[str, str],
    file_field: str,
    filename: str,
    content_type: str,
    file_bytes: bytes,
) -> tuple[bytes, str]:
    boundary = f"----NyayaDootBoundary{uuid.uuid4().hex}"
    parts: list[bytes] = []
    for key, val in fields.items():
        parts.append(
            f"--{boundary}\r\n"
            f'Content-Disposition: form-data; name="{key}"\r\n\r\n'
            f"{val}\r\n".encode("utf-8")
        )
    parts.append(
        f"--{boundary}\r\n"
        f'Content-Disposition: form-data; name="{file_field}"; filename="{filename}"\r\n'
        f"Content-Type: {content_type}\r\n\r\n".encode("utf-8")
        + file_bytes
        + b"\r\n"
    )
    parts.append(f"--{boundary}--\r\n".encode("utf-8"))
    return b"".join(parts), f"multipart/form-data; boundary={boundary}"


def transcribe_audio_bytes(
    audio_bytes: bytes,
    filename: str = "recording.webm",
    content_type: str = "audio/webm",
    language: str = "hi-IN",
) -> dict[str, Any]:
    """Transcribe recorded audio using Sarvam, OpenAI Whisper, or Gemini if configured."""
    if not audio_bytes:
        return {
            "ok": False,
            "transcript": "",
            "detected_language": None,
            "engine": "none",
            "message": "Recorded audio was empty. Please speak clearly or tap a Quick Demo Preset.",
        }

    sarvam_key = os.getenv("SARVAM_API_KEY", "").strip()
    groq_key = os.getenv("GROQ_API_KEY", "").strip()
    openai_key = os.getenv("OPENAI_API_KEY", "").strip()
    gemini_key = os.getenv("GEMINI_API_KEY", "").strip()
    is_auto = language == "auto"

    had_provider_error = False

    if sarvam_key:
        try:
            fields: dict[str, str] = {"model": "saarika:v2.5"}
            if is_auto:
                fields["language_code"] = "unknown"
            else:
                fields["language_code"] = "hi-IN" if language == "bho-IN" else language
            body, ctype = _encode_multipart(
                fields,
                "file",
                filename,
                content_type,
                audio_bytes,
            )
            req = urllib.request.Request(
                "https://api.sarvam.ai/speech-to-text",
                data=body,
                headers={"Content-Type": ctype, "api-subscription-key": sarvam_key},
            )
            with urllib.request.urlopen(req, timeout=15) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                txt = (data.get("transcript") or "").strip()
                det = _normalize_lang(data.get("language_code"))
                if txt:
                    return {
                        "ok": True,
                        "transcript": txt,
                        "detected_language": det or _infer_text_language(txt),
                        "engine": "sarvam",
                    }
        except (urllib.error.URLError, TimeoutError, KeyError, IndexError, ValueError, json.JSONDecodeError):
            had_provider_error = True

    if groq_key:
        try:
            fields = {
                "model": "whisper-large-v3-turbo",
                "response_format": "verbose_json",
                "prompt": GOVERNANCE_STT_HINTS,
            }
            if not is_auto:
                iso_lang = language.split("-")[0]
                fields["language"] = "hi" if iso_lang == "bho" else iso_lang
            body, ctype = _encode_multipart(
                fields,
                "file",
                filename,
                content_type,
                audio_bytes,
            )
            req = urllib.request.Request(
                "https://api.groq.com/openai/v1/audio/transcriptions",
                data=body,
                headers={
                    "Content-Type": ctype,
                    "Authorization": f"Bearer {groq_key}",
                    "User-Agent": "NyayaDoot/0.4",
                },
            )
            with urllib.request.urlopen(req, timeout=15) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                txt = (data.get("text") or "").strip()
                det = _normalize_lang(data.get("language"))
                if txt:
                    return {
                        "ok": True,
                        "transcript": txt,
                        "detected_language": det or _infer_text_language(txt),
                        "engine": "groq-whisper",
                    }
        except (urllib.error.URLError, TimeoutError, KeyError, IndexError, ValueError, json.JSONDecodeError):
            had_provider_error = True

    if openai_key:
        try:
            fields = {
                "model": "whisper-1",
                "response_format": "verbose_json",
                "prompt": GOVERNANCE_STT_HINTS,
            }
            if not is_auto:
                iso_lang = language.split("-")[0]
                fields["language"] = "hi" if iso_lang == "bho" else iso_lang
            body, ctype = _encode_multipart(
                fields,
                "file",
                filename,
                content_type,
                audio_bytes,
            )
            req = urllib.request.Request(
                "https://api.openai.com/v1/audio/transcriptions",
                data=body,
                headers={"Content-Type": ctype, "Authorization": f"Bearer {openai_key}"},
            )
            with urllib.request.urlopen(req, timeout=15) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                txt = (data.get("text") or "").strip()
                det = _normalize_lang(data.get("language"))
                if txt:
                    return {
                        "ok": True,
                        "transcript": txt,
                        "detected_language": det or _infer_text_language(txt),
                        "engine": "openai-whisper",
                    }
        except (urllib.error.URLError, TimeoutError, KeyError, IndexError, ValueError, json.JSONDecodeError):
            had_provider_error = True

    if gemini_key:
        try:
            b64_audio = base64.b64encode(audio_bytes).decode("ascii")
            clean_mime = content_type.split(";")[0].strip() or "audio/webm"
            url = (
                "https://generativelanguage.googleapis.com/v1beta/models/"
                f"gemini-2.5-flash:generateContent?key={gemini_key}"
            )
            lang_hint = "auto-detect (Hindi, Bhojpuri, Telugu, Bengali, Marathi, or Indian English)" if is_auto else language
            payload = {
                "contents": [
                    {
                        "parts": [
                            {
                                "text": (
                                    f"Transcribe this citizen voice complaint verbatim (expected language: {lang_hint}). "
                                    f"Pay careful attention to {GOVERNANCE_STT_HINTS} "
                                    "Return ONLY JSON with keys: transcript (string) and detected_language "
                                    "(one of hi-IN, bho-IN, te-IN, bn-IN, mr-IN, en-IN)."
                                )
                            },
                            {"inlineData": {"mimeType": clean_mime, "data": b64_audio}},
                        ]
                    }
                ],
                "generationConfig": {"temperature": 0.0, "responseMimeType": "application/json"},
            }
            req = urllib.request.Request(
                url,
                data=json.dumps(payload).encode("utf-8"),
                headers={"Content-Type": "application/json"},
            )
            with urllib.request.urlopen(req, timeout=15) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                raw = (data["candidates"][0]["content"]["parts"][0].get("text") or "").strip()
                parsed = json.loads(raw)
                txt = (parsed.get("transcript") or "").strip()
                det = _normalize_lang(parsed.get("detected_language"))
                if txt:
                    return {
                        "ok": True,
                        "transcript": txt,
                        "detected_language": det or _infer_text_language(txt),
                        "engine": "gemini-stt",
                    }
        except (urllib.error.URLError, TimeoutError, KeyError, IndexError, ValueError, json.JSONDecodeError):
            had_provider_error = True

    if had_provider_error:
        return {
            "ok": False,
            "transcript": "",
            "detected_language": None,
            "engine": "stt-fallback-error",
            "message": "Server transcription could not reach cloud STT right now. Please type below or tap a Quick Demo Preset.",
        }

    return {
        "ok": False,
        "transcript": "",
        "detected_language": None,
        "engine": "local-fallback",
        "message": (
            "Audio captured, but browser speech recognition returned empty and no cloud STT key is configured. "
            "Please type your complaint or tap a Quick Demo Preset below."
        ),
    }


def synthesize_speech_bytes(text: str, language: str = "hi-IN") -> tuple[bytes, str] | None:
    """Optionally synthesize vernacular TTS via Sarvam Bulbul or OpenAI TTS; return None if unavailable."""
    cleaned = text.strip()
    if not cleaned:
        return None
    target_lang = _normalize_lang(language) or "hi-IN"
    sarvam_key = os.getenv("SARVAM_API_KEY", "").strip()
    groq_key = os.getenv("GROQ_API_KEY", "").strip()
    openai_key = os.getenv("OPENAI_API_KEY", "").strip()

    try:
        if sarvam_key:
            sarvam_lang = "hi-IN" if target_lang == "bho-IN" else target_lang
            payload = {
                "inputs": [cleaned[:500]],
                "target_language_code": sarvam_lang,
                "speaker": "meera",
                "model": "bulbul:v1",
            }
            req = urllib.request.Request(
                "https://api.sarvam.ai/text-to-speech",
                data=json.dumps(payload).encode("utf-8"),
                headers={
                    "Content-Type": "application/json",
                    "api-subscription-key": sarvam_key,
                },
            )
            with urllib.request.urlopen(req, timeout=12) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                audios = data.get("audios") or []
                if audios:
                    return base64.b64decode(audios[0]), "audio/wav"

        if openai_key:
            payload = {
                "model": "gpt-4o-mini-tts",
                "voice": "alloy",
                "input": cleaned[:1000],
            }
            req = urllib.request.Request(
                "https://api.openai.com/v1/audio/speech",
                data=json.dumps(payload).encode("utf-8"),
                headers={
                    "Content-Type": "application/json",
                    "Authorization": f"Bearer {openai_key}",
                },
            )
            with urllib.request.urlopen(req, timeout=12) as resp:
                return resp.read(), "audio/mpeg"
    except (urllib.error.URLError, TimeoutError, KeyError, IndexError, ValueError, json.JSONDecodeError):
        return None

    return None
