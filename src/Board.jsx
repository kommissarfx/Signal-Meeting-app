import React from "react";
import { TYPES, stamp } from "./model.js";

const paths = {
  Decision: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m8 12 2.7 2.7L16.5 9" />
    </>
  ),
  Action: <path d="M4 12h15m-7-7 7 7-7 7" />,
  "Open question": (
    <>
      <path d="M7 19l-4 2 1.4-5A8.5 8.5 0 1 1 7 19Z" />
      <path d="M10 9a2.2 2.2 0 1 1 3 2c-.8.4-1 1-1 1.8m0 2.4v.1" />
    </>
  ),
  Risk: (
    <>
      <path d="m10.6 4.5-8 14A1.6 1.6 0 0 0 4 21h16a1.6 1.6 0 0 0 1.4-2.5l-8-14a1.6 1.6 0 0 0-2.8 0Z" />
      <path d="M12 9v5m0 3v.2" />
    </>
  ),
  Contradiction: <path d="M3 7h17m-4-4 4 4-4 4M21 17H4m4-4-4 4 4 4" />,
  "Research need": (
    <>
      <circle cx="10" cy="10" r="6.5" />
      <path d="m15 15 6 6" />
    </>
  ),
};
export function Icon({ type }) {
  return (
    <span className={"icon type" + TYPES.indexOf(type)}>
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.65"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {paths[type]}
      </svg>
    </span>
  );
}
export function Badge({ status }) {
  return (
    <span className={"badge " + status.toLowerCase()}>
      <i />
      {status}
    </span>
  );
}
export function Board({ m, items, filter, setFilter, selected, select }) {
  return (
    <section className="panel board">
      <header className="panel-head">
        <h2>Signal board</h2>
        <span className="count">{items.length}</span>
        <select
          aria-label="Filter by signal type"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        >
          <option>All types</option>
          {TYPES.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </header>
      <div className="rows">
        {items.map((s) => {
          const source = m.passages.find((p) => p.id === s.sources[0]);
          return (
            <button
              key={s.id}
              aria-pressed={s.id === selected}
              className={"row " + (s.id === selected ? "selected" : "")}
              onClick={() => select(s.id)}
            >
              <Icon type={s.type} />
              <span className="row-copy">
                <span className="kicker">{s.type}</span>
                <strong>{s.claim}</strong>
                <small>
                  <time>{stamp(source.at)}</time> · {s.sources.length}{" "}
                  {s.sources.length === 1 ? "passage" : "passages"}
                  {s.replacedBy ? " · Superseded" : ""}
                </small>
              </span>
              <Badge status={s.status} />
            </button>
          );
        })}
        {!items.length && (
          <p className="empty">
            {m.signals.length
              ? "No signals of this type."
              : "Signals appear here when a transcript passage supports a claim."}
          </p>
        )}
      </div>
    </section>
  );
}
export function Evidence({ m, s, act, select }) {
  if (!s)
    return (
      <aside className="panel evidence">
        <h2>Evidence</h2>
        <p className="empty">Select a signal to inspect its source.</p>
      </aside>
    );
  const visible = new Set();
  m.passages.forEach((p, i) => {
    if (s.sources.includes(p.id))
      for (const j of [i - 1, i, i + 1]) visible.add(j);
  });
  return (
    <aside className="panel evidence" id="evidence">
      <header className="panel-head">
        <h2 id="evidence-heading" tabIndex={-1}>
          Evidence
        </h2>
        <button
          className="back-board"
          onClick={() =>
            document.querySelector('.row[aria-pressed="true"]')?.focus()
          }
        >
          Back to signal board
        </button>
        <span className="quiet">{s.sources.length} linked</span>
      </header>
      <div className="evidence-body">
        <div className="signal-meta">
          <span className="kicker">Selected {s.type}</span>
          <Badge status={s.status} />
        </div>
        <h3>{s.claim}</h3>
        {s.type === "Action" && (
          <p className="meta">
            Owner · {s.owner || "Unassigned"}
            <br />
            Deadline · {s.deadline || "Unspecified"}
          </p>
        )}
        {(s.replaces || s.replacedBy) && (
          <p>
            {[s.replaces, s.replacedBy].filter(Boolean).map((id) => (
              <button className="link" key={id} onClick={() => select(id)}>
                {id === s.replacedBy ? "Replaced by" : "Replaces"} ·{" "}
                {m.signals.find((x) => x.id === id)?.claim}
              </button>
            ))}
          </p>
        )}
        <div className="section-label">Transcript in context</div>
        <div className="passages">
          {m.passages.map(
            (p, i) =>
              visible.has(i) && (
                <div
                  className={
                    "passage " + (s.sources.includes(p.id) ? "source" : "")
                  }
                  key={p.id}
                >
                  <div>
                    <time>{stamp(p.at)}</time>
                    <b>{p.speaker || "Unidentified speaker"}</b>
                    {s.sources.includes(p.id) && (
                      <em>
                        {p.kind === "Clarification"
                          ? "Clarification"
                          : "Source"}
                      </em>
                    )}
                  </div>
                  <p>{p.text}</p>
                </div>
              ),
          )}
        </div>
        {s.answers.map((a) => (
          <p className="meta" key={a.source}>
            Linked answer · {a.text}
          </p>
        ))}
        {s.history.length > 0 && (
          <details>
            <summary>Review history ({s.history.length})</summary>
            {s.history.map((h, i) => (
              <div className="history" key={i}>
                <b>
                  {h.action} · {h.status}
                </b>
                <p>Previous wording · {h.before.claim}</p>
                {h.reason && <p>{h.reason}</p>}
              </div>
            ))}
          </details>
        )}
      </div>
      <footer className="review-actions">
        {["Confirm", "Correct", "Dispute", "Dismiss"].map((a, i) => (
          <button
            className={i === 0 ? "primary" : ""}
            key={a}
            disabled={
              (a === "Confirm" && s.status === "Confirmed") ||
              (a === "Dismiss" && s.status === "Dismissed")
            }
            onClick={() => act(a)}
          >
            {a}
          </button>
        ))}
        <button className="link" onClick={() => act("Clarify")}>
          + Attach clarification
        </button>
      </footer>
    </aside>
  );
}
export function Timeline({ m, time, open }) {
  const bars = Array.from({ length: 146 }, (_, i) => {
    const t = i / 145;
    const energy = m.sample
      ? [0.06, 0.24, 0.285, 0.51, 0.73, 0.83, 0.86].reduce(
          (a, b) => a + Math.exp(-Math.pow((t - b) / 0.021, 2)),
          0,
        )
      : m.passages.reduce(
          (a, p) =>
            Math.max(
              a,
              Math.exp(-Math.pow((t - p.at / Math.max(time, 1)) / 0.016, 2)),
            ),
          0,
        );
    return (
      <i
        key={i}
        style={{
          height:
            3 +
            Math.min(1, energy) *
              34 *
              (0.4 + 0.6 * Math.abs(Math.sin(i * 22.1))) +
            "px",
        }}
      />
    );
  });
  return (
    <button className="timeline" onClick={open}>
      <b>Meeting timeline</b>
      <span className="wave" aria-hidden="true">
        {bars}
      </span>
      <span>
        View transcript <span aria-hidden="true">↗</span>
      </span>
    </button>
  );
}
