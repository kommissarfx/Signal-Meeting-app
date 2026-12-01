# Signal Room pilot

The local build serves the live meeting board, transcript inspector, facilitator review controls, closing review, and JSON record download. The default sample contains all six signal types.

Verified on December 2, 2026:

- The production frontend builds and the server serves it at http://127.0.0.1:4317.
- Seven automated tests pass. They cover evidence validation, repeated proposals, preserved corrections, question answers, decision replacement, capture gaps, and out-of-order transcription after a simulated reconnection.
- In the browser, a correction and participant clarification survived reload. Explicit confirmation moved the decision into the closing record while the contradiction remained disputed.
- Without a server key, New meeting explains the setup requirement before collecting any details. With capture configured, the consent form describes which audio and text OpenAI processes.

Live OpenAI audio, model accuracy, and end-to-end latency still require verification with the user's project key and a consenting pilot meeting. For timing analysis, each live passage has a meeting-relative end time when available, and each proposed signal records when it first appeared. The export includes original claims, revisions, and links to the transcript.


## Release branch verification

Seven browser tests passed in Chrome in addition to the seven meeting-rule and capture tests. Two-tab handoff preserves confirmed edits, a damaged record downloads intact before the facilitator reopens the board, and microphone denial leaves the previous meeting available. A simulated meeting used a real local WebRTC connection with synthetic audio, two timestamped transcription events, a pause and resume, explicit human confirmation, and a downloaded closing record.

The board and evidence panel were inspected at 1280 × 850 and 375 × 812. The mobile selection moves focus to evidence, shows both conflicting passages and their status, and returns focus to the selected signal. A 320-pixel layout test also covered long unbroken release identifiers. Desktop and mobile inspection recorded no browser warnings or errors. The dependency audit reported zero known vulnerabilities in the locked dependencies. Live provider verification remains pending.
