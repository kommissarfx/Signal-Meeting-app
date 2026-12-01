import { blank, applyProposals, review } from "./model.js";
export function sampleMeeting() {
  let m = {
    ...blank("Launch readiness review"),
    sample: true,
    phase: "Sample meeting",
    started: Date.now() - 545000,
    ended: Date.now(),
  };
  const rows = [
    [
      252,
      "Maya",
      "We can launch Friday if Legal approves. Do we have that approval?",
    ],
    [284, "Alex", "If the sign-off slips, we could miss the customer rollout."],
    [326, "Sam", "The vendor says the integration is ready for launch."],
    [
      345,
      "Alex",
      "The integration is not ready for launch. The last test failed.",
    ],
    [
      372,
      "Maya",
      "We need to find out which customer accounts use the legacy integration.",
    ],
    [400, "", "I will ask Legal by Thursday."],
    [520, "Alex", "Which date should we put on the rollout calendar?"],
    [545, "Maya", "Monday is our launch date. We agreed on that today."],
  ];
  m.passages = rows.map(([sec, speaker, text], i) => ({
    id: "p" + i,
    at: sec * 1000,
    speaker,
    text,
    kind: "Transcript",
  }));
  const entries = [
    ["Decision", "Monday is the launch date.", [7]],
    ["Action", "Ask Legal about launch approval by Thursday.", [5]],
    ["Open question", "Will Legal approve a Friday launch?", [0]],
    ["Risk", "Delayed sign-off could push back the customer rollout.", [1]],
    [
      "Contradiction",
      "The team has conflicting reports on integration readiness.",
      [2, 3],
    ],
    ["Research need", "Identify accounts using the legacy integration.", [4]],
  ];
  for (const [type, claim, indexes] of entries) {
    const sources = indexes.map((i) => ({ id: "p" + i, quote: rows[i][2] }));
    m = applyProposals(
      m,
      [{ type, claim, sources, deadline: type === "Action" ? "Thursday" : "" }],
      sources.at(-1).id,
    );
  }
  return review(m, m.signals[4].id, {
    action: "Dispute",
    reason:
      "The two reports disagree. The room has not resolved which one is current.",
  });
}
