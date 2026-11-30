import test from "node:test";
import assert from "node:assert/strict";

import {
  appendNarrativeTurn,
  createInitialComplaintSession,
  navigateComplaintScreen,
  resolveSelectedDepartmentId,
  shouldStartNewComplaintOnAudioTurn,
  shouldStartNewComplaintOnTextTurn,
  startNewComplaintSession,
} from "../src/sessionState.ts";

test("startNewComplaintSession resets conversation, facts, narrative, active and locked department", () => {
  const prevSessionId = 3;
  const fresh = startNewComplaintSession(prevSessionId, {
    detectedLang: "hi-IN",
    detectedLangLabel: "Hindi",
  });

  assert.equal(fresh.sessionId, 4);
  assert.equal(fresh.lifecycle, "idle");
  assert.equal(fresh.screen, "chat");
  assert.deepEqual(fresh.conversationFeed, []);
  assert.deepEqual(fresh.knownFacts, {});
  assert.equal(fresh.narrative, "");
  assert.equal(fresh.activeDepartment, null);
  assert.equal(fresh.userLockedDepartment, false);
  assert.equal(fresh.activeQuestion, null);
  assert.deepEqual(fresh.skippedFields, []);
  assert.equal(fresh.analysis, null);
  assert.equal(fresh.detectedLang, "hi-IN");
});

test("appendNarrativeTurn accumulates all relevant user turns without dropping Turn 2+ or duplicating", () => {
  let narrative = "";
  narrative = appendNarrativeTurn(narrative, "Power cut in Ward 14");
  narrative = appendNarrativeTurn(narrative, "My name is Mukesh and it has been out since yesterday");
  narrative = appendNarrativeTurn(narrative, "Transformer near school is damaged");
  // Re-sending exact turn text during screen sync must not duplicate
  narrative = appendNarrativeTurn(narrative, "Transformer near school is damaged");

  assert.equal(
    narrative,
    "Power cut in Ward 14\nMy name is Mukesh and it has been out since yesterday\nTransformer near school is damaged"
  );
});

test("navigateComplaintScreen preserves multi-turn state across screens and unlocks department when returning from form", () => {
  const active = {
    ...createInitialComplaintSession<string, string, null, never, { id: string }>(1),
    screen: "form" as const,
    lifecycle: "drafted" as const,
    conversationFeed: ["Water supply missing"],
    knownFacts: { location: "Ward 14" },
    activeDepartment: "dept_municipal_water",
    userLockedDepartment: true,
    narrative: "Water supply missing",
    analysis: { id: "draft-1" },
  };

  const backToChat = navigateComplaintScreen(active, "chat");
  // Same complaint data stays intact across navigation
  assert.deepEqual(backToChat.conversationFeed, ["Water supply missing"]);
  assert.deepEqual(backToChat.knownFacts, { location: "Ward 14" });
  assert.equal(backToChat.narrative, "Water supply missing");
  assert.deepEqual(backToChat.analysis, { id: "draft-1" });
  // Form-level locked department is cleared when returning to voice
  assert.equal(backToChat.returnedFromForm, true);
  assert.equal(backToChat.userLockedDepartment, false);

  // Without userLockedDepartment, activeDeptId is not forced onto the backend
  assert.equal(
    resolveSelectedDepartmentId({
      activeDeptId: backToChat.activeDepartment,
      userLockedDepartment: backToChat.userLockedDepartment,
    }),
    null
  );
});

test("shouldStartNewComplaintOnTextTurn preserves gathering and edits while isolating genuinely new complaints after draft", () => {
  // Multi-turn clarification in gathering state must stay in same session
  assert.equal(
    shouldStartNewComplaintOnTextTurn({
      lifecycle: "gathering",
      hasActiveQuestion: true,
      rawText: "My name is Mukesh from Sector 9 Noida",
    }),
    false
  );

  // Edit command on a drafted complaint stays in same session
  assert.equal(
    shouldStartNewComplaintOnTextTurn({
      lifecycle: "drafted",
      hasActiveQuestion: false,
      rawText: "Change duration to 5 days please",
    }),
    false
  );

  // Short slot addition stays in same session
  assert.equal(
    shouldStartNewComplaintOnTextTurn({
      lifecycle: "drafted",
      hasActiveQuestion: false,
      rawText: "My name is Mukesh",
    }),
    false
  );

  // New unrelated complaint after drafting triggers fresh session
  assert.equal(
    shouldStartNewComplaintOnTextTurn({
      lifecycle: "drafted",
      hasActiveQuestion: false,
      rawText: "Our electricity has been unavailable since yesterday",
    }),
    true
  );
});

test("water complaint -> form -> back to voice -> new electricity/garbage/road complaint clears locked dept", () => {
  let session = createInitialComplaintSession<string, string, null, never, { id: string }>(1);

  // Complaint 1: Water (user locked on Form)
  session = {
    ...session,
    screen: "form",
    lifecycle: "drafted",
    conversationFeed: ["There is no water supply in my locality."],
    knownFacts: { location: "Ward 14" },
    activeDepartment: "dept_municipal_water",
    userLockedDepartment: true,
    narrative: "There is no water supply in my locality.",
    analysis: { id: "water-draft" },
  };

  // Return from form to voice
  session = navigateComplaintScreen(session, "chat");
  assert.equal(session.userLockedDepartment, false);
  assert.equal(session.analysis?.id, "water-draft");

  // Consecutive complaints: electricity, garbage, road each start isolated session
  for (const utterance of [
    "Our electricity has been unavailable since yesterday.",
    "Garbage has not been collected for two weeks.",
    "The road outside our house has deep potholes.",
  ]) {
    const shouldReset = shouldStartNewComplaintOnTextTurn({
      lifecycle: session.lifecycle,
      hasActiveQuestion: false,
      rawText: utterance,
    });
    assert.equal(shouldReset, true);
    const fresh = startNewComplaintSession<string, string, null, never, { id: string }>(session.sessionId);
    assert.equal(fresh.activeDepartment, null);
    assert.equal(fresh.userLockedDepartment, false);
    assert.deepEqual(fresh.knownFacts, {});
    assert.equal(fresh.narrative, "");
    assert.deepEqual(fresh.conversationFeed, []);
  }
});

test("Quick Demo Preset switching starts an isolated session even mid-complaint", () => {
  const prevSessionId = 5;
  const presetSession = startNewComplaintSession(prevSessionId, {
    detectedLang: "en-IN",
    detectedLangLabel: "English",
  });
  assert.equal(presetSession.sessionId, 6);
  assert.equal(presetSession.activeDepartment, null);
  assert.equal(presetSession.userLockedDepartment, false);
  assert.equal(presetSession.narrative, "");
  assert.deepEqual(presetSession.knownFacts, {});
  assert.deepEqual(presetSession.conversationFeed, []);
  assert.equal(presetSession.analysis, null);
});

test("recorded audio after returning from Form/Actions triggers isolated session and clears prior language", () => {
  // Completed water complaint in Hindi -> returned from Form -> recorded audio for new complaint
  assert.equal(
    shouldStartNewComplaintOnAudioTurn({
      lifecycle: "drafted",
      returnedFromForm: true,
      hasActiveQuestion: false,
      forceDraftNow: false,
    }),
    true
  );

  // Starting new session clears prior language detection, narrative, history, facts, locked dept
  const isolated = startNewComplaintSession(2);
  assert.equal(isolated.detectedLang, null);
  assert.equal(isolated.detectedLangLabel, null);
  assert.equal(isolated.narrative, "");
  assert.deepEqual(isolated.conversationFeed, []);
  assert.deepEqual(isolated.knownFacts, {});
  assert.equal(isolated.activeDepartment, null);
  assert.equal(isolated.userLockedDepartment, false);
  assert.equal(isolated.activeQuestion, null);

  // Multi-turn clarification audio during active gathering must NOT reset session
  assert.equal(
    shouldStartNewComplaintOnAudioTurn({
      lifecycle: "gathering",
      returnedFromForm: false,
      hasActiveQuestion: true,
      forceDraftNow: false,
    }),
    false
  );

  // Even after returning to chat if user hasn't drafted yet ('gathering'), preserve session
  assert.equal(
    shouldStartNewComplaintOnAudioTurn({
      lifecycle: "gathering",
      returnedFromForm: true,
      hasActiveQuestion: false,
      forceDraftNow: false,
    }),
    false
  );
});
