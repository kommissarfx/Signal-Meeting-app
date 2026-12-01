import React, { useEffect, useRef, useState } from "react";
import { Badge } from "./Board.jsx";
import { stamp } from "./model.js";
export function Modal({ title, close, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const d = ref.current;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      aria-labelledby="dialog-title"
    >
      <header>
        <h2 id="dialog-title">{title}</h2>
        <button aria-label="Close dialog" onClick={close}>
          ×
        </button>
      </header>
      {children}
    </dialog>
  );
}
export function ReviewForm({ m, s, action, save, close }) {
  const [claim, setClaim] = useState(s.claim),
    [reason, setReason] = useState(""),
    [statement, setStatement] = useState(""),
    [speaker, setSpeaker] = useState(""),
    [replaces, setReplaces] = useState(""),
    [owner, setOwner] = useState(s.owner),
    [deadline, setDeadline] = useState(s.deadline);
  const choices = m.signals.filter(
    (x) =>
      x.id !== s.id &&
      x.type === "Decision" &&
      x.status === "Confirmed" &&
      !x.replacedBy,
  );
  return (
    <Modal
      title={action === "Clarify" ? "Attach clarification" : action + " signal"}
      close={close}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save({
            action,
            claim,
            reason,
            statement,
            speaker,
            replaces,
            owner,
            deadline,
          });
        }}
      >
        <p className="quoted">{s.claim}</p>
        {action === "Correct" && (
          <>
            <label>
              Corrected wording
              <textarea
                required
                value={claim}
                onChange={(e) => setClaim(e.target.value)}
              />
            </label>
            {s.type === "Action" && (
              <>
                <label>
                  Owner
                  <input
                    value={owner}
                    onChange={(e) => setOwner(e.target.value)}
                  />
                </label>
                <label>
                  Deadline
                  <input
                    value={deadline}
                    onChange={(e) => setDeadline(e.target.value)}
                  />
                </label>
              </>
            )}
          </>
        )}
        {["Dispute", "Correct", "Dismiss"].includes(action) && (
          <label>
            {action === "Correct"
              ? "Reason for correction"
              : "Review note (optional)"}
            <textarea
              required={action === "Correct"}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
        )}
        {["Correct", "Clarify", "Dispute"].includes(action) && (
          <>
            <label>
              Participant statement {action !== "Clarify" ? "(optional)" : ""}
              <textarea
                value={statement}
                required={action === "Clarify"}
                onChange={(e) => setStatement(e.target.value)}
              />
            </label>
            {statement && (
              <label>
                Speaker (optional)
                <input
                  value={speaker}
                  onChange={(e) => setSpeaker(e.target.value)}
                />
              </label>
            )}
          </>
        )}
        {action === "Confirm" &&
          s.type === "Decision" &&
          !s.replaces &&
          !s.replacedBy &&
          choices.length > 0 && (
            <label>
              Earlier decision this replaces
              <select
                value={replaces}
                onChange={(e) => setReplaces(e.target.value)}
              >
                <option value="">Independent decision</option>
                {choices.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.claim}
                  </option>
                ))}
              </select>
            </label>
          )}
        <div className="form-actions">
          <button type="button" onClick={close}>
            Cancel
          </button>
          <button
            className="primary"
            disabled={
              (action === "Correct" && (!claim.trim() || !reason.trim())) ||
              (action === "Clarify" && !statement.trim())
            }
          >
            {action === "Clarify"
              ? "Attach statement"
              : action === "Correct"
                ? "Save correction"
                : action + " signal"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
export function NewMeeting({ m, configured, close, start }) {
  const [title, setTitle] = useState(""),
    [consent, setConsent] = useState(false);
  if (!configured)
    return (
      <Modal title="Live capture setup" close={close}>
        <p>
          Ask your administrator to configure the OpenAI key on this computer
          and restart Signal Room. Reload the board when setup is complete.
        </p>
        <div className="form-actions">
          <button className="primary" onClick={close}>
            Back to board
          </button>
        </div>
      </Modal>
    );
  return (
    <Modal title="New meeting" close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (consent && configured && title.trim()) start(title.trim());
        }}
      >
        <label>
          Meeting name
          <input
            autoFocus
            required
            value={title}
            maxLength={120}
            placeholder="Meeting name"
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        <h3>Before capture starts</h3>
        <p>
          This computer’s microphone will stream voices within range to OpenAI
          for transcription. OpenAI also processes transcript text to suggest
          signals. The meeting record is saved in this browser.
        </p>
        {!m.sample && (
          <p className="notice">
            A new meeting replaces this browser’s current record. Download the
            record from Closing review first if you want to keep it.
          </p>
        )}
        <label className="check">
          <input
            type="checkbox"
            checked={consent}
            onChange={(e) => setConsent(e.target.checked)}
          />
          Everyone present has agreed to microphone capture.
        </label>
        <div className="form-actions">
          <button type="button" onClick={close}>
            Cancel
          </button>
          <button
            className="primary"
            disabled={!configured || !consent || !title.trim()}
          >
            Start capture
          </button>
        </div>
      </form>
    </Modal>
  );
}
export function Closing({ m, close, select }) {
  const [downloaded, setDownloaded] = useState(false);
  const groups = {
    "Current confirmed decisions": [],
    Actions: [],
    "Unresolved items": [],
    "Other reviewed items": [],
  };
  for (const s of m.signals) {
    const key =
      s.type === "Decision" && s.status === "Confirmed" && !s.replacedBy
        ? "Current confirmed decisions"
        : s.status === "Dismissed" || s.replacedBy
          ? "Other reviewed items"
          : s.type === "Action"
            ? "Actions"
            : s.status === "Confirmed" &&
                s.type === "Open question" &&
                s.answers.length
              ? "Other reviewed items"
              : "Unresolved items";
    groups[key].push(s);
  }
  function download() {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(m, null, 2)], { type: "application/json" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = m.title.replace(/[^\p{L}\p{N}-]+/gu, "-") + ".json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setDownloaded(true);
  }
  return (
    <Modal title="Closing review" close={close}>
      <p>
        {m.title} · {m.phase}
      </p>
      {m.pending.length > 0 && (
        <p className="notice">
          {m.pending.length} transcript passages still await analysis.
        </p>
      )}
      {m.gaps.length > 0 && (
        <p className="notice">
          {m.gaps.length} capture gaps are recorded in the timeline.
        </p>
      )}
      {Object.entries(groups).map(([name, items]) => (
        <section key={name}>
          <h3>
            {name} <small>{items.length}</small>
          </h3>
          {items.length ? (
            items.map((s) => (
              <button
                className="review-item"
                key={s.id}
                onClick={() => select(s.id)}
              >
                <span>
                  {s.claim}
                  {s.type === "Action" && (
                    <small>
                      {s.owner || "Unassigned"} · {s.deadline || "No deadline"}
                    </small>
                  )}
                  {s.replacedBy && <small>Superseded decision</small>}
                </span>
                <Badge status={s.status} />
              </button>
            ))
          ) : (
            <p className="muted">None recorded.</p>
          )}
        </section>
      ))}
      <div className="form-actions">
        <button className="primary" onClick={download}>
          {downloaded ? "Download again" : "Download record"}
        </button>
      </div>
    </Modal>
  );
}
export function Transcript({ m, close }) {
  const rows = [
    ...m.passages,
    ...m.gaps.map((g) => ({ ...g, kind: "Gap" })),
  ].sort((a, b) => a.at - b.at);
  return (
    <Modal title="Meeting transcript" close={close}>
      {rows.map((p, i) => (
        <div
          className={"transcript-line " + (p.kind === "Gap" ? "notice" : "")}
          key={p.id || i}
        >
          <time>
            {stamp(p.at)}
            {p.kind === "Gap"
              ? " – " + (p.end == null ? "now" : stamp(p.end))
              : ""}
          </time>
          <div>
            <b>
              {p.kind === "Gap"
                ? "Capture gap"
                : p.speaker || "Unidentified speaker"}
            </b>
            <p>{p.text || p.reason}</p>
          </div>
        </div>
      ))}
      {!rows.length && <p>No passages yet.</p>}
    </Modal>
  );
}
