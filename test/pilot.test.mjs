import test from "node:test";
import assert from "node:assert/strict";
import {
  blank,
  addPassage,
  applyProposals,
  review,
  interrupt,
  closeGap,
  recover,
  TYPES,
} from "../src/model.js";
import { sampleMeeting } from "../src/sample.js";
import { capture } from "../src/capture.js";

test("sample covers all six types, distinguishes tentative Friday from Monday, and grounds every signal", () => {
  const m = sampleMeeting();
  assert.deepEqual(
    m.signals.map((s) => s.type),
    TYPES,
  );
  assert.deepEqual(
    m.signals.filter((s) => s.type === "Decision").map((s) => s.sources),
    [["p7"]],
  );
  assert.equal(m.passages.find((p) => p.id === "p7").at, 545000);
  assert.equal(m.signals[1].owner, "");
  assert.equal(m.signals[1].deadline, "Thursday");
  for (const s of m.signals)
    assert.ok(s.sources.every((id) => m.passages.some((p) => p.id === id)));
  assert.equal(m.signals[4].sources.length, 2);
  assert.equal(m.signals[4].status, "Disputed");
});

test("missing, invented, unrelated or one-sided contradiction evidence is withheld", () => {
  let m = addPassage(blank("test"), { id: "p", at: 0, text: "I disagree." });
  const p = {
    type: "Contradiction",
    claim: "The reports conflict.",
    sources: [{ id: "p", quote: "I disagree." }],
  };
  for (const proposal of [
    p,
    { ...p, type: "Action", sources: [] },
    {
      ...p,
      type: "Action",
      sources: [{ id: "p", quote: "An invented quote." }],
    },
    { ...p, sources: [...p.sources, ...p.sources] },
  ]) {
    assert.equal(applyProposals(m, [proposal], "p").signals.length, 0);
  }
  assert.equal(
    applyProposals(m, [{ ...p, type: "Action" }], "other").signals.length,
    0,
  );
});
test("corrected wording, unknown owners and disputes survive repeated model output and storage round trip", () => {
  let m = sampleMeeting();
  const id = m.signals[1].id;
  m = review(m, id, {
    action: "Correct",
    claim: "Request written approval from Legal.",
    reason: "Clarified deliverable",
    statement: "I will ask for written approval.",
    deadline: "Thursday",
  });
  m = review(m, id, { action: "Dispute", reason: "Owner remains unclear" });
  m = addPassage(m, {
    id: "later",
    at: 550000,
    text: "I will ask Legal by Thursday.",
  });
  const repeat = {
    type: "Action",
    claim: "Ask Legal by Thursday.",
    sources: [{ id: "later", quote: "ask Legal" }],
    existing: id,
    status: "Confirmed",
    owner: "Jamie",
  };
  m = applyProposals(m, [repeat, repeat], "later");
  const saved = JSON.parse(JSON.stringify(m));
  const s = saved.signals.find((x) => x.id === id);
  assert.equal(saved.signals.length, 6);
  assert.equal(s.status, "Disputed");
  assert.equal(s.owner, "");
  assert.equal(s.claim, "Request written approval from Legal.");
  assert.equal(s.history[0].before.claim, s.original);
  assert.equal(s.history[0].reason, "Clarified deliverable");
  assert.deepEqual(s.history[0].before.sources, ["p5"]);
  assert.equal(s.sources.length, 3);
  assert.equal(saved.passages.at(-1).text, "I will ask Legal by Thursday.");
  assert.ok(
    saved.passages.some(
      (p) => p.kind === "Clarification" && s.sources.includes(p.id),
    ),
  );
  assert.equal(saved.pending.length, 0);
});
test("human confirmation links replacement decisions in both directions", () => {
  let m = sampleMeeting(),
    old = m.signals[0].id;
  m = review(m, old, { action: "Confirm" });
  m = addPassage(m, {
    id: "later",
    at: 640000,
    text: "We agreed to launch Tuesday instead.",
  });
  m = applyProposals(
    m,
    [
      {
        type: "Decision",
        claim: "Launch Tuesday.",
        sources: [
          { id: "later", quote: "We agreed to launch Tuesday instead." },
        ],
      },
    ],
    "later",
  );
  const current = m.signals.at(-1);
  assert.equal(current.status, "Proposed");
  m = review(m, current.id, { action: "Confirm", replaces: old });
  assert.equal(m.signals[0].replacedBy, current.id);
  assert.equal(m.signals.at(-1).replaces, old);
  assert.equal(
    m.signals.filter((s) => s.status === "Confirmed" && !s.replacedBy).length,
    1,
  );
});
test("answers link back to a passage and dismissed items remain dismissed", () => {
  let m = sampleMeeting(),
    question = m.signals[2];
  m = review(m, question.id, { action: "Dismiss" });
  m = addPassage(m, {
    id: "answer",
    at: 660000,
    text: "Legal approved the launch.",
  });
  m = applyProposals(
    m,
    [
      {
        type: "Open question",
        existing: question.id,
        claim: question.claim,
        answer: "Legal approved.",
        sources: [{ id: "answer", quote: "Legal approved" }],
      },
    ],
    "answer",
  );
  assert.equal(m.signals.length, 6);
  assert.equal(m.signals[2].status, "Dismissed");
  assert.deepEqual(m.signals[2].answers, [
    { text: "Legal approved.", source: "answer" },
  ]);
});
test("interruption, pause and reload preserve reviews, boundaries and pending passages", () => {
  const m = { ...sampleMeeting(), phase: "Active", lastSeen: 530000 };
  const lost = recover(JSON.parse(JSON.stringify(m)));
  assert.equal(lost.gaps[0].at, 530000);
  assert.equal(lost.phase, "Interrupted");
  assert.deepEqual(lost.signals, m.signals);
  assert.equal(interrupt(lost, "Second error").gaps.length, 1);
  const resumed = { ...lost, phase: "Active", gaps: closeGap(lost, 560000) };
  const p = { id: "new", at: 561000, text: "After the interruption." };
  const next = addPassage(addPassage(resumed, p), p);
  assert.equal(next.gaps[0].end, 560000);
  assert.deepEqual(next.pending, ["new"]);
  assert.equal(next.passages.at(-1).at, 561000);
  assert.equal(interrupt(next, "Facilitator paused", 562000).phase, "Paused");
});

test("reconnected transport uses meeting-relative times and accepts final transcripts out of order", async (t) => {
  let channel,
    peer,
    active = 0,
    loss,
    stopped = 0,
    passages = [];
  const track = {
    enabled: true,
    stop() {
      stopped++;
    },
  };
  class Peer {
    constructor() {
      peer = this;
    }
    createDataChannel() {
      return (channel = { close() {} });
    }
    addTrack() {}
    async createOffer() {
      return { sdp: "offer" };
    }
    async setLocalDescription(o) {
      this.localDescription = o;
    }
    async setRemoteDescription() {}
    close() {}
  }
  t.mock.method(globalThis, "fetch", async (url) =>
    url === "/api/session"
      ? Response.json({ value: "test-session" })
      : new Response("answer"),
  );
  Object.defineProperty(globalThis, "RTCPeerConnection", {
    configurable: true,
    value: Peer,
  });
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: {
      getUserMedia: async () => ({
        getTracks: () => [track],
        getAudioTracks: () => [track],
      }),
    },
  });
  t.after(() => {
    delete globalThis.RTCPeerConnection;
    delete navigator.mediaDevices;
  });
  const h = capture({
    now: () => 60000,
    onPassage: (p) => passages.push(p),
    onLoss: (reason, at) => {
      loss = { reason, at };
    },
    onActive: () => active++,
  });
  await h.start();
  assert.equal(track.enabled, false);
  channel.onopen();
  assert.equal(active, 1);
  assert.equal(track.enabled, true);
  const send = (e) => channel.onmessage({ data: JSON.stringify(e) });
  for (const [id, at] of [
    ["first", 1000],
    ["second", 5000],
  ]) {
    send({
      type: "input_audio_buffer.speech_started",
      item_id: id,
      audio_start_ms: at,
    });
    send({
      type: "input_audio_buffer.speech_stopped",
      item_id: id,
      audio_end_ms: at + 400,
    });
  }
  for (const id of ["second", "first"])
    send({
      type: "conversation.item.input_audio_transcription.completed",
      item_id: id,
      transcript: id,
    });
  assert.deepEqual(
    passages.map((p) => [p.at, p.end]),
    [
      [65000, 65400],
      [61000, 61400],
    ],
  );
  send({
    type: "input_audio_buffer.speech_started",
    item_id: "unfinished",
    audio_start_ms: 8000,
  });
  peer.connectionState = "disconnected";
  peer.onconnectionstatechange();
  assert.equal(loss.at, 68000);
  assert.equal(stopped, 1);
});
