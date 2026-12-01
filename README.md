# Signal Room

Local, single-facilitator meeting pilot. Implementation chat ID: 01a2339d-636c-7721-9b76-9fb1c9e60094.

With Node 22.12 or newer installed, run `npm ci`, `npm run build`, and `npm start`. Open http://127.0.0.1:4317 in a browser. Run `npm test` to check the meeting rules.

The sample meeting opens immediately. Select a signal to read its source in context. Correct the claim with a reason, attach a participant clarification, or explicitly confirm, dispute, or dismiss it. Closing review groups the record and allows a JSON download, including passages and revision history.

For live use, an administrator supplies OPENAI_API_KEY to the local server and restarts it. The facilitator selects New meeting, reads the microphone disclosure, and starts capture. The app sends microphone audio to OpenAI Realtime and text to OpenAI for signal proposals. It stores the meeting record in this browser and does not save an audio recording. Only one tab can edit a meeting in the same browser workspace. A second tab waits and opens the latest record when the facilitator tab closes. Use the same browser profile and local address throughout the meeting. Export before starting another meeting or clearing browser storage. The previous meeting stays available if permission or connection setup fails.


## Release checks

Run `npm test` for the meeting rules and capture event tests. For browser checks, install the test browser once with `npx playwright install chromium`, then run `npm run test:browser`. On a machine with Google Chrome, `PLAYWRIGHT_CHANNEL=chrome npm run test:browser` uses that installation. The suite builds the app, starts a separate local server, and uses isolated browser profiles. The capture rehearsal uses synthetic audio between local peers and simulated OpenAI responses.

Before using live capture with participants, run a short consented meeting with the configured project key. Verify that a spoken claim appears with the correct timestamp, survives a pause and resume, and appears with its review status in the downloaded record.
