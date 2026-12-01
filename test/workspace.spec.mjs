import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
const store = "signal-room/meeting/v1";
async function openSample(page) {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Launch readiness review" }),
  ).toBeVisible();
}
async function confirm(page) {
  await page.getByRole("button", { name: "Confirm", exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Confirm signal" })
    .click();
}
test("second tab waits for the facilitator and takes over the latest confirmed record after the first tab closes", async ({
  page,
  context,
}) => {
  await openSample(page);
  const second = await context.newPage();
  await second.goto("/");
  await expect(
    second.getByRole("button", { name: "Confirm", exact: true }),
  ).toHaveCount(0);
  await expect(second.getByText(/another tab/i).first()).toBeVisible();
  await confirm(page);
  await page.close();
  await expect(
    second.getByRole("button", {
      name: /Decision Monday is the launch date.*Confirmed/i,
    }),
  ).toBeVisible();
});
test("unavailable live capture explains setup before asking anyone for meeting details", async ({
  page,
}) => {
  await openSample(page);
  await page.getByRole("button", { name: "New meeting" }).click();
  const d = page.getByRole("dialog");
  await expect(d.getByText(/OpenAI key/)).toBeVisible();
  await expect(d.getByRole("textbox")).toHaveCount(0);
  await d.getByRole("button", { name: "Back to board" }).click();
  await expect(d).toHaveCount(0);
});
test("a damaged saved record can be downloaded intact and the facilitator can reopen the board", async ({
  page,
}) => {
  await page.addInitScript((k) => {
    if (!sessionStorage.getItem("seeded")) {
      localStorage.setItem(k, '{"interrupted":');
      sessionStorage.setItem("seeded", "1");
    }
  }, store);
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Meeting could not open" }),
  ).toBeVisible();
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download stored copy" }).click();
  expect(await readFile(await (await downloadPromise).path(), "utf8")).toBe(
    '{"interrupted":',
  );
  await page.getByRole("button", { name: "Open sample meeting" }).click();
  await expect(
    page.getByRole("heading", { name: "Launch readiness review" }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Launch readiness review" }),
  ).toBeVisible();
});
test("mobile selection moves keyboard focus to the evidence and back to the selected row", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await openSample(page);
  const row = page.getByRole("button", { name: /Contradiction The team/ });
  await row.click();
  await expect(
    page.getByRole("heading", { name: "Evidence", exact: true }),
  ).toBeFocused();
  // Both conflicting passages should be visible together when the phone screen has room.
  const citations = page.locator("#evidence .source");
  await expect(citations.nth(1)).toBeInViewport({ ratio: 1 });
  await expect(
    page.locator("#evidence").getByText("Disputed", { exact: true }).first(),
  ).toBeVisible();
  await page.getByRole("button", { name: "Back to signal board" }).click();
  await expect(row).toBeFocused();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(375);
});
test("denied microphone access preserves the reviewed meeting and avoids creating a paid session", async ({
  page,
}) => {
  await page.route("**/api/status", (r) =>
    r.fulfill({ json: { configured: true } }),
  );
  let sessions = 0;
  await page.route("**/api/session", (r) => {
    sessions++;
    return r.fulfill({ json: { value: "simulated" } });
  });
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      throw new DOMException("Permission denied", "NotAllowedError");
    };
  });
  await openSample(page);
  await confirm(page);
  await page.getByRole("button", { name: "New meeting" }).click();
  await page.getByLabel("Meeting name").fill("Follow-up");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Start capture" }).click();
  await expect(page.getByRole("alert")).toContainText(/microphone/i);
  await expect(
    page.getByRole("heading", { name: "Launch readiness review" }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("button", {
      name: /Decision Monday is the launch date.*Confirmed/i,
    }),
  ).toBeVisible();
  expect(sessions).toBe(0);
});
test("mobile review keeps a long pasted reference within the screen", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await openSample(page);
  await page.getByRole("button", { name: "Correct", exact: true }).click();
  const reference = "Release candidate " + "a".repeat(160);
  await page.getByLabel("Corrected wording").fill(reference);
  await page
    .getByLabel("Reason for correction")
    .fill("Include the release identifier.");
  await page.getByRole("button", { name: "Save correction" }).click();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
  await page
    .getByRole("button", { name: "Closing review", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  expect(
    await dialog.evaluate((d) => d.scrollWidth - d.clientWidth),
  ).toBeLessThanOrEqual(1);
});

test("meeting starts, pauses, resumes and closes with evidence over a local peer connection", async ({
  page,
}) => {
  const problems = [];
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("console", (msg) => {
    if (["error", "warning"].includes(msg.type())) problems.push(msg.text());
  });
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const audio = new AudioContext();
      return audio.createMediaStreamDestination().stream;
    };
  });
  await page.route("**/api/status", (r) =>
    r.fulfill({ json: { configured: true } }),
  );
  await page.route("**/api/session", (r) =>
    r.fulfill({ json: { value: "test-session" } }),
  );
  await page.route(
    "https://api.openai.com/v1/realtime/calls",
    async (route) => {
      const answer = await page.evaluate(async (offer) => {
        const peer = new RTCPeerConnection();
        window.testPeer = peer;
        peer.ondatachannel = ({ channel }) => {
          window.testChannel = channel;
        };
        await peer.setRemoteDescription({ type: "offer", sdp: offer });
        await peer.setLocalDescription(await peer.createAnswer());
        if (peer.iceGatheringState !== "complete")
          await new Promise((resolve) => {
            peer.onicegatheringstatechange = () => {
              if (peer.iceGatheringState === "complete") resolve();
            };
          });
        return peer.localDescription.sdp;
      }, route.request().postData());
      await route.fulfill({ body: answer, contentType: "application/sdp" });
    },
  );
  await page.route("**/api/signals", (r) => {
    const { target, passages } = r.request().postDataJSON();
    const { text } = passages.find((p) => p.id === target);
    return r.fulfill({
      json: {
        signals: [
          {
            type: "Decision",
            claim: text,
            sources: [{ id: target, quote: text }],
          },
        ],
      },
    });
  });
  await openSample(page);
  await page.getByRole("button", { name: "New meeting" }).click();
  await page.getByLabel("Meeting name").fill("Pilot rehearsal");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Start capture" }).click();
  await expect(
    page.getByRole("heading", { name: "Pilot rehearsal" }),
  ).toBeVisible();
  await page.waitForFunction(() => window.testChannel?.readyState === "open");
  async function say(id, text) {
    await page.evaluate(
      ({ id, text }) => {
        const send = (e) =>
          window.testChannel.send(JSON.stringify({ ...e, item_id: id }));
        send({ type: "input_audio_buffer.speech_started", audio_start_ms: 0 });
        send({ type: "input_audio_buffer.speech_stopped", audio_end_ms: 10 });
        send({
          type: "conversation.item.input_audio_transcription.completed",
          transcript: text,
        });
      },
      { id, text },
    );
    await expect(
      page.getByRole("button", { name: new RegExp(text) }),
    ).toBeVisible();
  }
  await say("one", "We agreed to launch Monday.");
  await confirm(page);
  await page.getByRole("button", { name: "Pause capture" }).click();
  await expect(
    page.getByRole("button", { name: "Resume capture" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Resume capture" }).click();
  await expect(
    page.getByRole("button", { name: "Pause capture" }),
  ).toBeVisible();
  await page.waitForFunction(() => window.testChannel?.readyState === "open");
  await say("two", "We agreed to publish the checklist.");
  await page.getByRole("button", { name: "Stop & review" }).click();
  await expect(page.getByRole("dialog")).toContainText("Stopped");
  const downloaded = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download record" }).click();
  const record = JSON.parse(
    await readFile(await (await downloaded).path(), "utf8"),
  );
  expect(record.signals.map((s) => s.status)).toEqual([
    "Confirmed",
    "Proposed",
  ]);
  expect(record.gaps).toHaveLength(1);
  expect(record.passages[1].at).toBeGreaterThanOrEqual(record.gaps[0].end);
  expect(problems).toEqual([]);
});
