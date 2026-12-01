export async function post(path, body, signal) {
  const r = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  const data = await r.json();
  if (!r.ok) throw new Error(data.error || "Request failed.");
  return data;
}

export function capture({ now, onPassage, onLoss, onActive }) {
  const abort = new AbortController();
  const pc = new RTCPeerConnection();
  const channel = pc.createDataChannel("oai-events");
  const offsets = new Map();
  const ends = new Map();
  let stream,
    base = 0,
    closed = false,
    ready = false,
    draining = false,
    timer;
  function close() {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    abort.abort();
    stream?.getTracks().forEach((t) => t.stop());
    channel.close();
    pc.close();
  }
  function fail(message) {
    if (closed) return;
    const first = offsets.size ? Math.min(...offsets.values()) : now();
    close();
    onLoss(message, first);
  }
  channel.onclose = () => fail("Capture connection closed");
  channel.onerror = () => fail("Capture connection failed");
  pc.onconnectionstatechange = () => {
    if (["failed", "disconnected"].includes(pc.connectionState))
      fail("Microphone connection interrupted");
  };
  channel.onmessage = ({ data }) => {
    if (closed) return;
    let e;
    try {
      e = JSON.parse(data);
    } catch {
      return;
    }
    if (
      e.type === "error" ||
      e.type === "conversation.item.input_audio_transcription.failed"
    )
      return fail(e.error?.message || "Transcription interrupted");
    if (e.type === "input_audio_buffer.speech_started")
      offsets.set(e.item_id, Math.max(0, base + e.audio_start_ms));
    if (e.type === "input_audio_buffer.speech_stopped")
      ends.set(e.item_id, base + e.audio_end_ms);
    if (e.type === "conversation.item.input_audio_transcription.completed") {
      const at = offsets.get(e.item_id) ?? now();
      const end = ends.get(e.item_id) ?? now();
      offsets.delete(e.item_id);
      ends.delete(e.item_id);
      if (e.transcript?.trim())
        onPassage({
          id: e.item_id,
          at,
          end,
          speaker: "",
          text: e.transcript.trim(),
          kind: "Transcript",
          received: Date.now(),
        });
    }
  };
  channel.onopen = () => {
    if (closed) return;
    clearTimeout(timer);
    base = now();
    ready = true;
    stream?.getAudioTracks().forEach((t) => {
      t.enabled = true;
    });
    onActive();
  };
  async function start() {
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: false,
      });
      if (closed) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      timer = setTimeout(() => fail("Timed out connecting to OpenAI"), 20000);
      for (const track of stream.getAudioTracks()) {
        track.enabled = false;
        track.onended = () => fail("Microphone disconnected");
        pc.addTrack(track, stream);
      }
      const { value } = await post("/api/session", {}, abort.signal);
      if (closed) return;
      await pc.setLocalDescription(await pc.createOffer());
      const r = await fetch("https://api.openai.com/v1/realtime/calls", {
        method: "POST",
        body: pc.localDescription.sdp,
        headers: {
          Authorization: "Bearer " + value,
          "Content-Type": "application/sdp",
        },
        signal: abort.signal,
      });
      if (!r.ok)
        throw new Error(
          "OpenAI microphone connection returned HTTP " + r.status + ".",
        );
      await pc.setRemoteDescription({ type: "answer", sdp: await r.text() });
    } catch (e) {
      if (!closed)
        fail(
          e.name === "NotAllowedError"
            ? "Microphone access was denied. Allow microphone access in the browser’s site settings, then try again."
            : e.name === "NotFoundError"
              ? "No microphone was found. Connect one and try again."
              : e.message,
        );
    }
  }
  async function stop() {
    if (draining || closed) return;
    draining = true;
    stream?.getAudioTracks().forEach((t) => {
      t.enabled = false;
    });
    if (ready) {
      await new Promise((r) => setTimeout(r, 850));
      const until = Date.now() + 5000;
      while (!closed && offsets.size && Date.now() < until)
        await new Promise((r) => setTimeout(r, 100));
      if (offsets.size) fail("Final speech did not finish transcribing");
    }
    close();
  }
  return { start, stop, close };
}
