export type ScreenMode = "chat" | "form" | "actions";
export type ComplaintLifecycle = "idle" | "gathering" | "drafted";

export interface ComplaintSessionCore<TDept = unknown, TTurn = unknown, TQ = unknown, TCand = unknown, TAnalysis = unknown> {
  sessionId: number;
  screen: ScreenMode;
  lifecycle: ComplaintLifecycle;
  returnedFromForm: boolean;
  hasWelcomed: boolean;
  consecutiveRetries: number;
  detectedLang: string | null;
  detectedLangLabel: string | null;
  conversationFeed: TTurn[];
  knownFacts: Record<string, string>;
  activeDepartment: TDept | null;
  userLockedDepartment: boolean;
  narrative: string;
  pendingDisambiguation: TCand[] | null;
  activeQuestion: TQ | null;
  skippedFields: string[];
  analysis: TAnalysis | null;
}

export function createInitialComplaintSession<
  TDept = unknown,
  TTurn = unknown,
  TQ = unknown,
  TCand = unknown,
  TAnalysis = unknown,
>(sessionId = 1): ComplaintSessionCore<TDept, TTurn, TQ, TCand, TAnalysis> {
  return {
    sessionId,
    screen: "chat",
    lifecycle: "idle",
    returnedFromForm: false,
    hasWelcomed: false,
    consecutiveRetries: 0,
    detectedLang: null,
    detectedLangLabel: null,
    conversationFeed: [],
    knownFacts: {},
    activeDepartment: null,
    userLockedDepartment: false,
    narrative: "",
    pendingDisambiguation: null,
    activeQuestion: null,
    skippedFields: [],
    analysis: null,
  };
}

export function startNewComplaintSession<
  TDept = unknown,
  TTurn = unknown,
  TQ = unknown,
  TCand = unknown,
  TAnalysis = unknown,
>(
  currentSessionId: number,
  options?: {
    screen?: ScreenMode;
    detectedLang?: string | null;
    detectedLangLabel?: string | null;
  }
): ComplaintSessionCore<TDept, TTurn, TQ, TCand, TAnalysis> {
  const next = createInitialComplaintSession<TDept, TTurn, TQ, TCand, TAnalysis>(currentSessionId + 1);
  if (options?.screen) next.screen = options.screen;
  if (options?.detectedLang !== undefined) next.detectedLang = options.detectedLang;
  if (options?.detectedLangLabel !== undefined) next.detectedLangLabel = options.detectedLangLabel;
  return next;
}

/**
 * Append each relevant user turn within the current complaint without duplicating
 * identical re-sends (e.g., when re-analyzing the accumulated narrative on screen transitions).
 */
export function appendNarrativeTurn(existingNarrative: string, turnText: string): string {
  const clean = turnText.trim();
  if (!clean) return existingNarrative;

  const existing = existingNarrative.trim();
  if (!existing) return clean;
  if (existing === clean) return existing;

  const segments = existing.split(/\n+/).map((seg) => seg.trim());
  if (segments.includes(clean)) return existing;

  return `${existing}\n${clean}`;
}

/**
 * Only send a locked department override when explicitly chosen via disambiguation/picker
 * or explicitly passed as a scoped override for an in-session action.
 */
export function resolveSelectedDepartmentId(opts: {
  deptOverrideId?: string | null;
  activeDeptId?: string | null;
  userLockedDepartment: boolean;
}): string | null {
  if (opts.deptOverrideId !== undefined) {
    return opts.deptOverrideId || null;
  }
  if (opts.userLockedDepartment && opts.activeDeptId) {
    return opts.activeDeptId;
  }
  return null;
}

/**
 * Preserve all active complaint data when navigating between screens within the same complaint.
 * When returning from form/actions back to voice, clear any form-level department lock so a
 * subsequent new complaint is never forced into the prior form's department.
 */
export function navigateComplaintScreen<
  TDept = unknown,
  TTurn = unknown,
  TQ = unknown,
  TCand = unknown,
  TAnalysis = unknown,
>(
  state: ComplaintSessionCore<TDept, TTurn, TQ, TCand, TAnalysis>,
  targetScreen: ScreenMode
): ComplaintSessionCore<TDept, TTurn, TQ, TCand, TAnalysis> {
  if (state.screen === targetScreen) return state;
  const leavingSubscreenToChat =
    (state.screen === "form" || state.screen === "actions") && targetScreen === "chat";

  return {
    ...state,
    screen: targetScreen,
    returnedFromForm: leavingSubscreenToChat ? true : state.returnedFromForm,
    userLockedDepartment: leavingSubscreenToChat ? false : state.userLockedDepartment,
  };
}

const EDIT_COMMAND_RE =
  /\b(change|update|edit|correct|fix|replace|modify|wrong|badlo|badal|sudhar|sahi\s+kar|delete|remove)\b/i;
const SHORT_SLOT_PREFIX_RE =
  /^(my\s+name\s+is|i\s+am|name\s*:|mera\s+naam|age\s*:|i\s+am\s+\d+|ward\b|sector\b|block\b|since\s+|for\s+\d+|it\s+is\s+\d+|rupees?\b|rs\.?\b|utr\b|fir\b)/i;

/**
 * Detect when a typed/transcribed user turn after a complaint is already drafted represents
 * a genuinely new complaint rather than a clarifying answer or edit to the existing draft.
 */
export function shouldStartNewComplaintOnTextTurn(opts: {
  lifecycle: ComplaintLifecycle;
  hasActiveQuestion: boolean;
  forceDraftNow?: boolean;
  rawText: string;
}): boolean {
  if (opts.forceDraftNow) return false;
  if (opts.hasActiveQuestion) return false;
  if (opts.lifecycle !== "drafted") return false;

  const clean = opts.rawText.trim();
  if (!clean) return false;
  if (EDIT_COMMAND_RE.test(clean)) return false;
  if (SHORT_SLOT_PREFIX_RE.test(clean) && clean.split(/\s+/).length <= 8) return false;

  const words = clean.split(/\s+/);
  if (words.length >= 6) return true;

  // Shorter phrases still start a new complaint if they express a new problem/grievance
  return /\b(problem|issue|complaint|unavailable|outage|broken|overflow|overflowing|leaking|leak|garbage|electricity|power|water|road|pothole|potholes|police|ration|pension|fraud|scam|hospital|transformer|streetlight|streetlights|wire|wires|pole|poles|drain|sewer|sewage|rainwater|waterlogging|bijli|paani|pani|kachra|sadak|chori|theft|salary|rent|cheque)\b/i.test(
    clean
  );
}

/**
 * When returning to Voice from a completed/drafted Form or Actions view (with no active
 * clarifying question pending), starting a new recorded-audio complaint on the Voice orb
 * must begin an isolated session so prior history, known facts, narrative, locked dept,
 * and detected language are never inherited by the new voice recording.
 */
export function shouldStartNewComplaintOnAudioTurn(opts: {
  lifecycle: ComplaintLifecycle;
  returnedFromForm: boolean;
  hasActiveQuestion: boolean;
  forceDraftNow?: boolean;
}): boolean {
  if (opts.forceDraftNow) return false;
  if (opts.hasActiveQuestion) return false;
  return opts.lifecycle === "drafted" && opts.returnedFromForm;
}
