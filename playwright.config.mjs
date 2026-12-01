import { defineConfig } from "@playwright/test";
import { tmpdir } from "node:os";
import { join } from "node:path";

export default defineConfig({
  testDir: "./test",
  testMatch: "*.spec.mjs",
  outputDir: join(tmpdir(), "signal-room-browser-tests"),
  timeout: 20000,
  expect: { timeout: 3500 },
  use: {
    baseURL: "http://127.0.0.1:4318",
    viewport: { width: 1280, height: 850 },
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
  },
  webServer: {
    command: "node server.mjs",
    env: { PORT: "4318", OPENAI_API_KEY: "" },
    url: "http://127.0.0.1:4318",
    reuseExistingServer: false,
  },
});
