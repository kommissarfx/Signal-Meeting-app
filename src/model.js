export const TYPES = [
  "Decision",
  "Action",
  "Open question",
  "Risk",
  "Contradiction",
  "Research need",
];
export const stamp = (ms) => {
  const seconds = Math.floor(Math.max(0, ms) / 1000);
  return [Math.floor(seconds / 60), seconds % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
};
export const uid = () => crypto.randomUUID();
export const elapsed = (m) =>
  m.started ? Math.max(0, (m.ended || Date.now()) - m.started) : 0;
export const blank = (title) => ({
  id: uid(),
  title,
  phase: "Ready",
  started: null,
  ended: null,
  sample: false,
  passages: [],
  signals: [],
  gaps: [],
  pending: [],
});
const normalize = (s) =>
  s
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

export function addPassage(m, p) {
  if (!p.text.trim() || m.passages.some((row) => row.id === p.id)) return m;
  return {
    ...m,
    passages: [...m.passages, p].sort((a, b) => a.at - b.at),
    pending: [...m.pending, p.id],
  };
}

export function applyProposals(m, proposals, processed) {
  const signals = structuredClone(m.signals);
  for (const p of proposals) {
    if (
      !TYPES.includes(p.type) ||
      !p.claim?.trim() ||
      !Array.isArray(p.sources)
    )
      continue;
    const ids = [
      ...new Set(
        p.sources
          .filter(
            (s) =>
              typeof s.quote === "string" &&
              s.quote.trim() &&
              m.passages.some(
                (row) => row.id === s.id && row.text.includes(s.quote),
              ),
          )
          .map((s) => s.id),
      ),
    ];
    if (
      !ids.includes(processed) ||
      (p.type === "Contradiction" && ids.length < 2)
    )
      continue;
    const same = signals.find(
      (s) =>
        s.type === p.type &&
        (s.id === p.existing ||
          normalize(s.original) === normalize(p.claim) ||
          normalize(s.claim) === normalize(p.claim)),
    );
    if (same) {
      same.sources = [...new Set([...same.sources, ...ids])];
      if (
        same.type === "Open question" &&
        p.answer?.trim() &&
        !same.answers.some((a) => a.source === processed)
      )
        same.answers.push({ text: p.answer, source: processed });
      continue;
    }
    const evidence = m.passages.filter((row) => ids.includes(row.id));
    const literal = (value) =>
      value?.trim() &&
      evidence.some((row) =>
        row.text.toLowerCase().includes(value.trim().toLowerCase()),
      )
        ? value.trim()
        : "";
    signals.push({
      id: uid(),
      type: p.type,
      claim: p.claim.trim(),
      original: p.claim.trim(),
      sources: ids,
      status: "Proposed",
      history: [],
      answers: [],
      owner: p.type === "Action" ? literal(p.owner) : "",
      deadline: p.type === "Action" ? literal(p.deadline) : "",
      appeared: Date.now(),
    });
  }
  return { ...m, signals, pending: m.pending.filter((id) => id !== processed) };
}

export function review(m, id, change) {
  const signals = structuredClone(m.signals);
  const s = signals.find((row) => row.id === id);
  if (!s) return m;
  let passages = m.passages;
  const before = {
    claim: s.claim,
    status: s.status,
    sources: [...s.sources],
    owner: s.owner,
    deadline: s.deadline,
  };
  if (change.action === "Correct") {
    if (!change.claim?.trim() || !change.reason?.trim()) return m;
    s.claim = change.claim.trim();
    if (s.type === "Action") {
      s.owner = change.owner?.trim() || "";
      s.deadline = change.deadline?.trim() || "";
    }
    if (s.status !== "Disputed") s.status = "Proposed";
  } else if (change.action === "Clarify") {
    if (!change.statement?.trim()) return m;
  } else {
    const status = {
      Confirm: "Confirmed",
      Dispute: "Disputed",
      Dismiss: "Dismissed",
    }[change.action];
    if (!status) return m;
    s.status = status;
  }
  if (change.statement?.trim()) {
    const passage = {
      id: uid(),
      at: elapsed(m),
      speaker: change.speaker?.trim() || "Participant",
      text: change.statement.trim(),
      kind: "Clarification",
    };
    passages = [...passages, passage];
    s.sources.push(passage.id);
  }
  if (change.action === "Confirm" && change.replaces && s.type === "Decision") {
    const previous = signals.find(
      (x) =>
        x.id === change.replaces &&
        x.id !== id &&
        x.type === "Decision" &&
        x.status === "Confirmed" &&
        !x.replacedBy,
    );
    if (previous && !s.replacedBy && !s.replaces) {
      previous.replacedBy = id;
      s.replaces = previous.id;
    }
  }
  s.history.push({
    action: change.action,
    at: Date.now(),
    before,
    claim: s.claim,
    status: s.status,
    reason: change.reason?.trim() || "",
    sources: [...s.sources],
  });
  return { ...m, signals, passages };
}

export function interrupt(m, reason, at = elapsed(m)) {
  if (!["Connecting", "Active", "Paused", "Interrupted"].includes(m.phase))
    return m;
  const gaps = m.gaps.some((g) => g.end == null)
    ? m.gaps
    : [...m.gaps, { at, end: null, reason }];
  return {
    ...m,
    phase: reason === "Facilitator paused" ? "Paused" : "Interrupted",
    gaps,
  };
}
export const closeGap = (m, at = elapsed(m)) =>
  m.gaps.map((g) => (g.end == null ? { ...g, end: at } : g));
export function recover(m) {
  return ["Active", "Connecting"].includes(m.phase)
    ? interrupt(m, "Page closed during capture", m.lastSeen ?? elapsed(m))
    : m;
}
