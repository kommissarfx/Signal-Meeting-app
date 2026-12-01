import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Board, Evidence, Timeline } from "./Board.jsx";
import {
  Modal,
  ReviewForm,
  NewMeeting,
  Closing,
  Transcript,
} from "./Dialogs.jsx";
import {
  blank,
  addPassage,
  applyProposals,
  review,
  interrupt,
  closeGap,
  recover,
  elapsed,
  stamp,
} from "./model.js";
import { sampleMeeting } from "./sample.js";
import { capture, post } from "./capture.js";
import "./styles.css";

const STORE = "signal-room/meeting/v1";
function load() {
  let raw;
  try {
    raw = localStorage.getItem(STORE);
  } catch {
    return sampleMeeting();
  }
  return raw ? recover(JSON.parse(raw)) : sampleMeeting();
}
function Workspace() {
  const [m, setM] = useState(load),
    [now, tick] = useState(Date.now()),
    [configured, setConfigured] = useState(false);
  const [selected, setSelected] = useState(m.signals[0]?.id),
    [filter, setFilter] = useState("All types"),
    [modal, setModal] = useState("");
  const [error, setError] = useState(""),
    [analysisError, setAnalysisError] = useState(""),
    [retry, setRetry] = useState(0),
    [busy, setBusy] = useState(false),
    [storageError, setStorageError] = useState(false);
  const ref = useRef(m),
    mic = useRef(null);
  ref.current = m;
  const scope = (id, fn) =>
    setM((current) => (current.id === id ? fn(current) : current));
  useEffect(() => {
    fetch("/api/status")
      .then((r) => r.json())
      .then((d) => setConfigured(d.configured))
      .catch(() => setError("The local server could not be reached."));
  }, []);
  useEffect(() => {
    function persist() {
      try {
        localStorage.setItem(
          STORE,
          JSON.stringify({ ...m, lastSeen: elapsed(m) }),
        );
        setStorageError(false);
      } catch {
        setStorageError(true);
      }
    }
    persist();
    if (m.phase === "Active" || m.phase === "Connecting") {
      const timer = setInterval(persist, 3000);
      return () => clearInterval(timer);
    }
  }, [m]);
  useEffect(() => {
    if (m.started && !m.ended) {
      const timer = setInterval(() => tick(Date.now()), 1000);
      return () => clearInterval(timer);
    }
  }, [m.started, m.ended]);
  useEffect(() => () => mic.current?.close(), []);
  const target = m.pending[0];
  useEffect(() => {
    if (!target || !configured) return;
    const abort = new AbortController(),
      current = ref.current;
    const input = {
      target,
      passages: current.passages.map(({ id, text, at, speaker }) => ({
        id,
        text,
        at,
        speaker,
      })),
      signals: current.signals.map(
        ({ id, type, claim, original, sources, status }) => ({
          id,
          type,
          claim,
          original,
          sources,
          status,
        }),
      ),
    };
    post("/api/signals", input, abort.signal)
      .then((data) => {
        if (!Array.isArray(data.signals))
          throw new Error("The analysis response was incomplete.");
        scope(current.id, (state) =>
          applyProposals(state, data.signals, target),
        );
        setAnalysisError("");
      })
      .catch((e) => {
        if (!abort.signal.aborted) setAnalysisError(e.message);
      });
    return () => abort.abort();
  }, [m.id, target, retry, configured]);
  const items = m.signals.filter(
    (s) => filter === "All types" || s.type === filter,
  );
  const signal = items.find((s) => s.id === selected) || items[0];
  const select = (id) => {
    setSelected(id);
    if (matchMedia("(max-width: 800px)").matches)
      requestAnimationFrame(() => {
        document
          .getElementById("evidence-heading")
          ?.focus({ preventScroll: true });
        document.getElementById("evidence")?.scrollIntoView({ block: "start" });
      });
  };
  const jump = (id) => {
    setFilter("All types");
    setModal("");
    select(id);
  };
  function connect(meeting, fresh = false) {
    const id = meeting.id;
    setError("");
    mic.current?.close();
    if (fresh) setModal("connecting");
    else scope(id, (x) => ({ ...x, phase: "Connecting" }));
    function failed(message, at) {
      if (fresh) setModal("");
      scope(id, (x) => interrupt(x, message, at));
      setError(message);
    }
    try {
      const handle = capture({
        now: () => elapsed(meeting),
        onActive: () => {
          if (fresh) {
            setM({ ...meeting, phase: "Active" });
            setSelected(null);
            setFilter("All types");
            setAnalysisError("");
            setModal("");
            fresh = false;
          } else
            scope(id, (x) => ({ ...x, phase: "Active", gaps: closeGap(x) }));
        },
        onLoss: failed,
        onPassage: (p) => scope(id, (x) => addPassage(x, p)),
      });
      mic.current = handle;
      handle.start();
    } catch {
      failed(
        "This browser could not open microphone capture. Use a browser with WebRTC support.",
        elapsed(meeting),
      );
    }
  }
  function start(title) {
    connect({ ...blank(title), started: Date.now() }, true);
  }
  function cancelStart() {
    mic.current?.close();
    mic.current = null;
    setModal("");
  }
  async function finish(stop) {
    if (busy) return;
    setBusy(true);
    const id = m.id,
      at = elapsed(m);
    try {
      await mic.current?.stop();
      mic.current = null;
      scope(id, (x) =>
        stop
          ? {
              ...x,
              phase: "Stopped",
              ended: x.started + at,
              gaps: closeGap(x, at),
            }
          : interrupt(x, "Facilitator paused", at),
      );
      if (stop) setModal("closing");
    } finally {
      setBusy(false);
    }
  }
  const ongoing = !m.sample && m.phase !== "Stopped";
  const time = m.started ? Math.max(0, (m.ended || now) - m.started) : 0;
  return (
    <>
      <div className="mast">
        <div className="brand">
          <span className="mark" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
          </span>
          Signal Room
        </div>
        <span className="workspace">
          <i />
          Local workspace
        </span>
      </div>
      <main>
        <div className="intro">
          <div>
            <h1>{m.title}</h1>
            <p className="meeting-info">
              <span
                className={
                  "status-dot " + (m.phase === "Active" ? "active" : "")
                }
              />
              {busy ? "Finishing capture" : m.phase}
              <span>·</span>
              <time>{stamp(time)}</time>
            </p>
          </div>
          <div className="toolbar">
            {ongoing ? (
              <>
                {m.phase === "Active" ? (
                  <button disabled={busy} onClick={() => finish(false)}>
                    Pause capture
                  </button>
                ) : ["Interrupted", "Paused"].includes(m.phase) ? (
                  <button disabled={busy} onClick={() => connect(m)}>
                    Resume capture
                  </button>
                ) : null}
                <button
                  disabled={busy}
                  className="primary"
                  onClick={() => finish(true)}
                >
                  Stop &amp; review
                </button>
              </>
            ) : (
              <>
                <button onClick={() => setModal("closing")}>
                  Closing review
                </button>
                <button className="primary" onClick={() => setModal("new")}>
                  <span aria-hidden="true">＋</span> New meeting
                </button>
              </>
            )}
          </div>
        </div>
        {storageError && (
          <div role="alert" className="notice">
            Browser storage is full or unavailable. Download the closing record
            before leaving.
          </div>
        )}
        {error && (
          <div role="alert" className="notice">
            {error}
          </div>
        )}
        {analysisError && (
          <div role="alert" className="notice">
            Signal analysis paused. {analysisError}{" "}
            <button
              onClick={() => {
                setAnalysisError("");
                setRetry((x) => x + 1);
              }}
            >
              Retry analysis
            </button>
          </div>
        )}
        <Timeline m={m} time={time} open={() => setModal("transcript")} />
        <div className="columns">
          <Board
            m={m}
            items={items}
            filter={filter}
            setFilter={setFilter}
            selected={signal?.id}
            select={select}
          />
          <Evidence m={m} s={signal} act={setModal} select={jump} />
        </div>
        <footer className="page-foot">
          <span>Signal Room</span>
          <span>
            {m.sample
              ? "Sample workspace"
              : m.pending.length
                ? m.pending.length + " awaiting analysis"
                : "Local meeting record"}
          </span>
        </footer>
      </main>
      {modal === "connecting" && (
        <Modal title="Connecting microphone" close={cancelStart}>
          <p role="status">
            Allow microphone access in your browser. Your current meeting stays
            available until capture starts.
          </p>
          <div className="form-actions">
            <button onClick={cancelStart}>Cancel connection</button>
          </div>
        </Modal>
      )}
      {modal === "new" && (
        <NewMeeting
          m={m}
          configured={configured}
          close={() => setModal("")}
          start={start}
        />
      )}
      {modal === "closing" && (
        <Closing m={m} close={() => setModal("")} select={jump} />
      )}
      {modal === "transcript" && (
        <Transcript m={m} close={() => setModal("")} />
      )}
      {["Clarify", "Correct", "Dispute", "Confirm", "Dismiss"].includes(
        modal,
      ) &&
        signal && (
          <ReviewForm
            m={m}
            s={signal}
            action={modal}
            close={() => setModal("")}
            save={(change) => {
              setM((x) => review(x, signal.id, change));
              setModal("");
            }}
          />
        )}
    </>
  );
}
class Boundary extends React.Component {
  state = { failed: false, downloaded: false, recoveryError: "" };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <main>
        <h1>Meeting could not open</h1>
        <p>
          Download the saved record for recovery. After downloading, you can
          replace the unreadable record with a sample meeting.
        </p>
        <button
          onClick={() => {
            const blob = new Blob([localStorage.getItem(STORE) || ""], {
              type: "application/json",
            });
            const a = document.createElement("a");
            a.href = URL.createObjectURL(blob);
            a.download = "signal-room-recovery.json";
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 1000);
            this.setState({ downloaded: true });
          }}
        >
          Download stored copy
        </button>{" "}
        {this.state.downloaded && (
          <button
            onClick={() => {
              try {
                localStorage.setItem(STORE, JSON.stringify(sampleMeeting()));
                this.setState({
                  failed: false,
                  downloaded: false,
                  recoveryError: "",
                });
              } catch {
                this.setState({
                  recoveryError:
                    "Browser storage is unavailable. Free space and try again.",
                });
              }
            }}
          >
            Open sample meeting
          </button>
        )}
        {this.state.recoveryError && (
          <p role="alert">{this.state.recoveryError}</p>
        )}
      </main>
    ) : (
      this.props.children
    );
  }
}
function FacilitatorTab() {
  const [access, setAccess] = useState("opening");
  useEffect(() => {
    if (!navigator.locks) {
      setAccess("unsupported");
      return;
    }
    const abort = new AbortController();
    let release;
    navigator.locks
      .request(STORE, { signal: abort.signal }, async () => {
        if (abort.signal.aborted) return;
        setAccess("editing");
        await new Promise((resolve) => {
          release = resolve;
        });
      })
      .catch(() => {
        if (!abort.signal.aborted) setAccess("unsupported");
      });
    const timer = setTimeout(
      () => setAccess((state) => (state === "opening" ? "waiting" : state)),
      200,
    );
    return () => {
      clearTimeout(timer);
      abort.abort();
      release?.();
    };
  }, []);
  if (access === "editing")
    return (
      <Boundary>
        <Workspace />
      </Boundary>
    );
  return (
    <main className="access" role="status">
      <h1>Signal Room</h1>
      <p>
        {access === "waiting"
          ? "Your meeting is open in another tab. Continue there, or close that tab to open the latest record here."
          : access === "unsupported"
            ? "Open this local workspace in a browser that supports exclusive tab access, such as Chrome, Safari, or Firefox."
            : "Opening your meeting…"}
      </p>
    </main>
  );
}
createRoot(document.getElementById("root")).render(<FacilitatorTab />);
