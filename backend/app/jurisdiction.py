"""Deterministic jurisdiction and infrastructure-ownership extraction (Stage 2C)."""

from __future__ import annotations

import re
from typing import Any

# Canonical Indian state/UT names mapped to lowercase match tokens
_STATE_PATTERNS: dict[str, str] = {
    "andhra pradesh": "Andhra Pradesh",
    "arunachal pradesh": "Arunachal Pradesh",
    "assam": "Assam",
    "bihar": "Bihar",
    "chhattisgarh": "Chhattisgarh",
    "delhi": "Delhi",
    "ncr delhi": "Delhi",
    "goa": "Goa",
    "gujarat": "Gujarat",
    "haryana": "Haryana",
    "himachal pradesh": "Himachal Pradesh",
    "jharkhand": "Jharkhand",
    "karnataka": "Karnataka",
    "kerala": "Kerala",
    "madhya pradesh": "Madhya Pradesh",
    "maharashtra": "Maharashtra",
    "manipur": "Manipur",
    "meghalaya": "Meghalaya",
    "mizoram": "Mizoram",
    "nagaland": "Nagaland",
    "odisha": "Odisha",
    "punjab": "Punjab",
    "rajasthan": "Rajasthan",
    "sikkim": "Sikkim",
    "tamil nadu": "Tamil Nadu",
    "telangana": "Telangana",
    "tripura": "Tripura",
    "uttar pradesh": "Uttar Pradesh",
    "uttarakhand": "Uttarakhand",
    "west bengal": "West Bengal",
    "chandigarh": "Chandigarh",
    "jammu and kashmir": "Jammu and Kashmir",
    "puducherry": "Puducherry",
}

# Verified major cities/localities -> (Municipality/City, State, District, is_metro)
_CITY_METADATA: dict[str, tuple[str, str, str, bool]] = {
    "delhi": ("Delhi Municipal Corporation", "Delhi", "Delhi", True),
    "new delhi": ("New Delhi Municipal Council / Delhi", "Delhi", "New Delhi", True),
    "hyderabad": ("Greater Hyderabad (GHMC Zone)", "Telangana", "Hyderabad", True),
    "secunderabad": ("Hyderabad / Secunderabad", "Telangana", "Hyderabad", True),
    "kukatpally": ("Hyderabad (Kukatpally)", "Telangana", "Medchal-Malkajgiri / Hyderabad", True),
    "banjara hills": ("Hyderabad (Banjara Hills)", "Telangana", "Hyderabad", True),
    "chennai": ("Greater Chennai", "Tamil Nadu", "Chennai", True),
    "bengaluru": ("Bengaluru (BBMP Zone)", "Karnataka", "Bengaluru Urban", True),
    "bangalore": ("Bengaluru (BBMP Zone)", "Karnataka", "Bengaluru Urban", True),
    "mumbai": ("Mumbai (BMC Zone)", "Maharashtra", "Mumbai", True),
    "kolkata": ("Kolkata (KMC Zone)", "West Bengal", "Kolkata", True),
    "patna": ("Patna Municipal Corporation", "Bihar", "Patna", False),
    "kankarbagh": ("Patna (Kankarbagh)", "Bihar", "Patna", False),
    "gaya": ("Gaya Municipal Corporation", "Bihar", "Gaya", False),
    "vaishali": ("Vaishali", "Bihar", "Vaishali", False),
    "lucknow": ("Lucknow Municipal Corporation", "Uttar Pradesh", "Lucknow", False),
    "gorakhpur": ("Gorakhpur Municipal Corporation", "Uttar Pradesh", "Gorakhpur", False),
    "noida": ("Noida / Gautam Buddha Nagar", "Uttar Pradesh", "Gautam Buddha Nagar", False),
    "kanpur": ("Kanpur Municipal Corporation", "Uttar Pradesh", "Kanpur Nagar", False),
    "varanasi": ("Varanasi Municipal Corporation", "Uttar Pradesh", "Varanasi", False),
    "pune": ("Pune Municipal Corporation", "Maharashtra", "Pune", False),
    "nagpur": ("Nagpur Municipal Corporation", "Maharashtra", "Nagpur", False),
    "ranchi": ("Ranchi Municipal Corporation", "Jharkhand", "Ranchi", False),
    "bokaro": ("Bokaro Steel City", "Jharkhand", "Bokaro", False),
    "jaipur": ("Jaipur Municipal Corporation", "Rajasthan", "Jaipur", False),
    "ahmedabad": ("Ahmedabad Municipal Corporation", "Gujarat", "Ahmedabad", False),
    "surat": ("Surat Municipal Corporation", "Gujarat", "Surat", False),
    "bhopal": ("Bhopal Municipal Corporation", "Madhya Pradesh", "Bhopal", False),
    "indore": ("Indore Municipal Corporation", "Madhya Pradesh", "Indore", False),
    "bhubaneswar": ("Bhubaneswar Municipal Corporation", "Odisha", "Khordha", False),
    "guwahati": ("Guwahati Municipal Corporation", "Assam", "Kamrup Metro", False),
    "kochi": ("Kochi Municipal Corporation", "Kerala", "Ernakulam", False),
    "amritsar": ("Amritsar Municipal Corporation", "Punjab", "Amritsar", False),
}


def extract_jurisdiction(
    text: str,
    known_facts: dict[str, Any] | None = None,
    llm_jurisdiction: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Deterministically parse state, district, municipality, ward, settlement type, and ownership clues."""
    facts = known_facts or {}
    raw_loc = str(facts.get("location") or "").strip() or None
    llm_j = llm_jurisdiction if isinstance(llm_jurisdiction, dict) else {}
    combined_search = " ".join(
        p for p in [raw_loc or "", text or "", str(llm_j.get("location") or "")] if p
    )
    lowered = combined_search.lower()

    found_states: list[str] = []
    for tok, state_name in _STATE_PATTERNS.items():
        if re.search(rf"\b{re.escape(tok)}\b", lowered) and state_name not in found_states:
            found_states.append(state_name)

    found_cities: list[str] = []
    matched_city_metas: list[tuple[str, str, str, bool]] = []
    for city_tok, meta in _CITY_METADATA.items():
        if re.search(rf"\b{re.escape(city_tok)}\b", lowered):
            matched_city_metas.append(meta)
            if meta[0] not in found_cities:
                found_cities.append(meta[0])
            if meta[1] not in found_states:
                found_states.append(meta[1])

    conflicts: list[str] = []
    if len(found_states) > 1:
        conflicts.append(
            f"Multiple conflicting states detected ({', '.join(found_states)}); please confirm the single complaint state."
        )

    state = found_states[0] if len(found_states) == 1 else None
    district = matched_city_metas[0][2] if matched_city_metas else None
    municipality = matched_city_metas[0][0] if matched_city_metas else None

    # Allow clean state/district from LLM only if text had no conflict and matches known patterns
    if not state and isinstance(llm_j.get("state"), str):
        cand_state = _STATE_PATTERNS.get(llm_j["state"].strip().lower())
        if cand_state:
            state = cand_state
    if not district and isinstance(llm_j.get("district"), str) and llm_j["district"].strip():
        cand_d = llm_j["district"].strip()
        if cand_d.lower() not in {"unknown", "none", "null", "n/a"}:
            district = cand_d
    if not municipality and isinstance(llm_j.get("municipality"), str) and llm_j["municipality"].strip():
        cand_m = llm_j["municipality"].strip()
        if cand_m.lower() not in {"unknown", "none", "null", "n/a"}:
            municipality = cand_m

    m_ward = re.search(r"\bward\s*(?:no\.?|number|#)?\s*([a-z0-9-]+)\b", lowered, re.IGNORECASE)
    ward = f"Ward {m_ward.group(1).upper()}" if m_ward else None

    m_sector = re.search(r"\bsector\s*[-#]?\s*([a-z0-9-]+)\b", lowered, re.IGNORECASE)
    if not municipality and m_sector and raw_loc:
        municipality = raw_loc

    # Detect explicit rural / municipal hints (do not let a district name like Vaishali override Gram Panchayat!)
    has_rural_hint = bool(
        re.search(r"\b(gram\s+panchayat|panchayat|village|gaon|vill\.?|block\s+|zila|mandal|pradhan)\b", lowered)
    )
    has_explicit_urban_body = bool(
        ward
        or m_sector
        or re.search(
            r"\b(municipal\s+corporation|municipality|nagar\s+nigam|nagar\s+palika|ulb|ghmc|mcd|bmc|bbmp)\b",
            lowered,
        )
    )
    has_urban_hint = has_explicit_urban_body or bool(matched_city_metas) or bool(re.search(r"\b(colony|locality)\b", lowered))
    is_metro = any(meta[3] for meta in matched_city_metas) or bool(
        re.search(r"\b(jal\s+board|hmwssb|bwssb|cmwssb|djb)\b", lowered)
    )

    if has_rural_hint and (is_metro or has_explicit_urban_body):
        conflicts.append(
            "Both urban municipal/metro and rural Gram Panchayat cues appear; confirm urban vs rural local body."
        )
        settlement_type = "unknown"
    elif has_rural_hint:
        settlement_type = "rural_panchayat"
    elif is_metro:
        settlement_type = "urban_metro"
    elif has_urban_hint:
        settlement_type = "urban_municipal"
    else:
        settlement_type = "unknown"

    # Infrastructure ownership hints
    ownership_hints: list[str] = []
    if re.search(r"\b(national\s+highway|nh[-\s]?\d+|nhai|expressway|toll\s+highway)\b", lowered):
        ownership_hints.append("national_highway")
    if re.search(r"\b(state\s+highway|pwd\s+road|pwd|public\s+works\s+department|mdr|main\s+district\s+road)\b", lowered):
        ownership_hints.append("state_highway_pwd")
    if re.search(r"\b(colony\s+road|colony\s+lane|ward\s+road|internal\s+road|municipal\s+road|gali|street|mohalla)\b", lowered):
        ownership_hints.append("municipal_street")
    if re.search(r"\b(discom|feeder|substation|cgrf|transformer|1912)\b", lowered):
        ownership_hints.append("discom_line")
    if re.search(r"\b(ayushman|pmjay|pm-jay|14555|cashless|empanelled)\b", lowered):
        ownership_hints.append("pmjay")
    if re.search(r"\b(public\s+hospital|government\s+hospital|civil\s+hospital|district\s+hospital|phc|chc)\b", lowered):
        ownership_hints.append("public_hospital_general")

    road_hints = [h for h in ownership_hints if h in {"national_highway", "state_highway_pwd", "municipal_street"}]
    if len(road_hints) > 1:
        conflicts.append(
            f"Conflicting road ownership hints ({', '.join(road_hints)}); clarify whether municipal street, PWD, or National Highway."
        )

    # Jurisdiction confidence calculation (strictly separate from classification confidence!)
    j_conf = 0.25
    if raw_loc:
        j_conf = 0.55
    if settlement_type != "unknown":
        j_conf = max(j_conf, 0.72)
    if state and (district or municipality):
        j_conf = 0.88
    if ward and municipality:
        j_conf = 0.92
    if conflicts:
        j_conf = min(j_conf, 0.42)

    missing_fields: list[str] = []
    if not raw_loc and not municipality and not district and not state:
        missing_fields.append("location")

    return {
        "raw_location": raw_loc,
        "state": state,
        "district": district,
        "municipality": municipality,
        "ward": ward,
        "settlement_type": settlement_type,
        "infrastructure_ownership_hints": ownership_hints,
        "conflicts": conflicts,
        "missing_fields": missing_fields,
        "jurisdiction_confidence": round(j_conf, 2),
    }
