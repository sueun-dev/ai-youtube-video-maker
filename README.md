# AI YouTube Video Maker

Create YouTube-ready videos from a topic using AI scripts, HTML scenes, and TTS narration.

AI YouTube Video Maker is a browser-native video generator for turning a topic into a narrated, YouTube-size video. It plans a scene manifest, renders each page as HTML/CSS, generates spoken narration with TTS, syncs scene changes to real audio duration, and exports a 1080p WebM video.

Related keywords: AI video generator, AI YouTube video maker, YouTube video generator, script to video, topic to video, text to video, TTS video generator, HTML video generator, browser video renderer, OpenAI TTS, Realtime TTS, creator tools, YouTube automation, WebM export.

## What It Does

- Generates a video plan from a topic, template, voice, and discussion notes.
- Supports explainer, documentary, story, emotional, news brief, tutorial, cinematic, and video essay structures.
- Supports automatic format selection: `Auto format` chooses YouTube Long, YouTube Shorts, or a compact YouTube Clip from the topic, notes, style, source needs, and explicit short/long cues.
- Builds source-aware prompts for current or factual topics and places verified sources at the end.
- Renders clean HTML scenes instead of static slides.
- Uses one fixed voice per full video version so the narration does not drift.
- Measures real TTS audio duration and advances scenes after the narration finishes.
- Builds a line-level caption alignment proof from measured scene TTS, then writes VTT/SRT cues from that proof instead of a fixed one-caption-per-scene fallback.
- Chooses a content-fit runtime instead of padding every topic to 5 minutes.
- Checks required topic coverage, source-grounded specific claims, retention arc, repeated scene fingerprints, repeated narration openings, and unsafe prompt/credential markers before a manifest can render.
- Produces YouTube review metadata: title, description, tags, category, language, source list, and private-first upload settings.
- Exports YouTube-ready 1080p video from the browser.

## Why HTML Video

Most simple AI video workflows produce a script first and then force visuals around it. This project treats the browser as the video engine: each scene has layout, motion, text, narration, timing, and quality checks. That makes the output easier to inspect, edit, replay, and export.

## Features

- Topic discussion step before generation
- Topic strategy scoring for hook strength, audience promise, retention beats, source risk, and format fit before generation
- Clean-room fusion guard for external video-generator repo ideas; audited references can influence requirements, but third-party code, prompts, cookies, install hooks, and upload scripts are not vendored
- Unscanned external candidates stay inactive: the fusion catalog separates audited `referenceRepos` from `unscannedCandidateRepos`, and `npm run audit:external -- --json` reports that boundary
- Clean-room fusion catalog for the useful external patterns we are rebuilding first-party: agentic production orchestrator, topic queue, source sanitizer, adaptive storyboard, visual director, measured TTS timeline, private upload package, upload state machine, and feedback loop
- Production orchestrator with provider score dimensions, decision audit trail, budget policy, stage graph, asset strategy, render-job proof, and review-only fallback rules before any upload-ready claim
- First-party format playbook plus auto-format decision proof for YouTube long-form, Shorts, and compact clips, so the same topic gets different length, frame density, caption, narration, and packaging rules instead of a reused deck structure
- First-party creative direction pack for shot grammar, caption templates, edit rhythm, thumbnail intent, and asset policy before the AI writes scenes
- Production blueprint that joins intake, production orchestration, source research, editorial strategy, visual direction, narration direction, quality loop, render proof, upload package, and feedback notes into one first-party contract
- Topic-to-upload proof spine that keeps the exact topic, source evidence, scene script, TTS input hash, caption script integrity, claim ledger, render proof, decision audit, and private-upload package locked to the same generated video
- AI scene manifest generation
- Verified source collection for news or factual topics
- Official/standards source seeds for common technical topics such as TCP/IP, DNS, HTTP, and TLS
- Adaptive scene planning for short, medium, or longer topics
- Scene-level documentary delivery directions for tone, pace, pauses, tension, and conclusion weight
- Scene-level visual direction contract: each non-source scene needs topic-specific `visualPrompt`, `motionNotes`, and `cameraNotes` so the output cannot fall back to repeated deck-like slides
- Manifest JSON repair pass for otherwise-good model outputs that fail strict parsing
- Production readiness gates for topic strategy, retention arc, source quality, source-grounded claims, topic coverage, scene uniqueness, content safety, render-text serialization, manifest upload contract, visual diversity, TTS timing, render verification, and manual upload approval
- TTS narration with voice-specific full versions
- Switchable TTS providers: OpenAI Realtime, Gemini 3.1 Flash TTS, Google Cloud TTS, local macOS Korean voices, or browser fallback
- Audio-first timeline sync
- Upload metadata panel for YouTube title, title variants, thumbnail variants, description hooks, tags, source links, and private-first review settings
- Upload package downloads after render: metadata JSON, description TXT, captions VTT/SRT, thumbnail PNG, thumbnail-spec JSON, YouTube upload-request JSON, generation-proof JSON, claim-ledger JSON, source-audit JSON, upload-state JSON, render-proof JSON, visual-treatment JSON, decision-audit JSON, performance-feedback JSON, objective-audit JSON, and browser proof-bundle JSON with SHA-256 file hashes
- Upload state-machine contract: draft, rendered, packaged, private-uploaded, captioned, reviewed, and public-release states stay separate so the app cannot silently auto-publish
- YouTube API metadata preflight based on the official title, description, tag, privacy, category, and caption constraints
- Upload package contract tests for manifest contract version, server source fingerprint binding, WebM filename and EBML header, measured byte size, per-scene TTS/render durations, decoded TTS audio proof, line-level caption alignment, caption script-integrity hashes, scene-specific visual treatment proof, metadata sidecars, caption tracks, thumbnail PNG/spec, clean-room YouTube packaging variants, generation proof that blocks local/template fallback, claim ledger synchronized with scene timing/script/evidence refs, upload state machine synchronized with private-first transitions, render proof synchronized with WebM/TTS scene timings plus browser canvas frame fingerprints, decision-audit JSON that records provider/style/asset/TTS/render/upload choices and rejects untrusted fallbacks, performance-feedback JSON that keeps analytics advisory and source accuracy protected, objective-audit JSON that separates package proof from real private upload proof, exact source-token evidence for date/version/number claims, OAuth scopes, videos.insert, captions.insert, thumbnails.set, post-upload videos.list/captions.list readback, quota estimates, private-first status, and synthetic-media disclosure
- Private-first YouTube upload CLI for validated WebM + metadata + VTT + thumbnail sidecars
- Offline end-to-end smoke test for manifest quality, upload sidecars, verifier, YouTube dry-run, and mocked private upload
- Structured manifest repair loop: failed drafts are categorized into source accuracy, claim grounding, topic coverage, visual direction, layout variety, retention arc, narration variety, content safety, serialization, upload contract, and scene-count directives before the next AI attempt
- Local TTS smoke test for macOS `say -> afconvert -> WAV` generation and measured audio duration
- Render-output verification before download: WebM metadata, expected size, measured duration, scene audio count, line-level caption alignment, visual treatment proof, decoded non-silent/non-repeated TTS audio fingerprints, target resolution, and non-blank/non-repeated canvas frame samples for every scene
- Render provenance separation: production preflight accepts only packages marked as real browser `MediaRecorder` captures; offline smoke fixtures can verify contracts but cannot become upload-ready proof
- OpenAI Realtime voice support through a local OAuth bridge
- OpenAI API key fallback for TTS
- Voice sample page
- 1080p WebM export
- GitHub-ready README, metadata, and smoke tests

## Quick Start

```bash
npm install
npm run serve:verified
```

Then open:

```text
http://127.0.0.1:5173/
```

This project has no frontend build step. The server is a small Node.js static/API server.

## Configuration

Copy the example environment file:

```bash
cp .env.example .env
```

Optional settings:

```bash
OPENAI_API_KEY=
OPENAI_OAUTH_ROOT=/absolute/path/to/openao-oauth-access
OPENAI_REALTIME_MODEL=gpt-realtime-2
OPENAI_REALTIME_REASONING_EFFORT=xhigh
OPENAI_MANIFEST_REASONING_EFFORTS=medium,high,xhigh
MANIFEST_PUBLISH_QUALITY_TARGET=92
RESEARCH_CACHE_TTL_MS=21600000
CURRENT_RESEARCH_CACHE_TTL_MS=600000
GEMINI_API_KEY=
GEMINI_TTS_MODEL=gemini-3.1-flash-tts-preview
GEMINI_TTS_VOICE=Charon
GOOGLE_TTS_API_KEY=
GOOGLE_TTS_ACCESS_TOKEN=
GOOGLE_TTS_USE_GCLOUD=0
GOOGLE_TTS_PROJECT_ID=
GOOGLE_TTS_VOICE=ko-KR-Chirp3-HD-Charon
MACOS_TTS_VOICE=Yuna
MACOS_TTS_RATE=170
YOUTUBE_ACCESS_TOKEN=
YOUTUBE_CLIENT_ID=
YOUTUBE_CLIENT_SECRET=
YOUTUBE_REFRESH_TOKEN=
```

The local Codex OAuth bridge enables GPT-5.5 manifest generation and OpenAI Realtime TTS without placing an OpenAI API key in this project. If the OAuth bridge is not available, AI video generation is blocked by default instead of silently rendering local/template content. Set `ALLOW_LOCAL_CONTENT_FALLBACK=1` only for emergency local previews.

Manifest generation defaults to `medium,high,xhigh` reasoning so a weak quality attempt gets higher-effort retries before the app gives up. Before the model call, the server builds a topic strategy with a primary hook, audience promise, retention plan, source risks, and format-fit score, then feeds that into the generation prompt. If a candidate passes the hard gates but lands below `MANIFEST_PUBLISH_QUALITY_TARGET`, the next attempt gets a polish plan instead of stopping at the first merely acceptable draft. If the model returns an otherwise usable manifest with malformed JSON, the OAuth helper runs one syntax-only JSON repair pass before the server scores it. Override `OPENAI_MANIFEST_REASONING_EFFORTS` only when you intentionally want faster, lower-cost drafts.

Source research is cached per topic/style so repeated previews do not drift because a search engine returned a different result order. Current-news topics use a short cache by default; evergreen explainer topics use a longer cache. Current/news/release topics also carry a source freshness gate: verified sources need `checkedAt`, stale cache entries are rejected, and upload readiness fails if source verification is old or missing.

The live manifest smoke uses the same first-party topic research path as the server instead of hardcoded demo sources. For a controlled proof run, pass a source JSON file with `sources[]`; otherwise the smoke command derives topic-specific research and coverage terms before calling the OAuth helper:

```bash
npm run smoke:manifest -- --topic "your topic"
npm run smoke:manifest -- --topic "your topic" --sources path/to/sources.json
```

Source verification now preserves fetched `evidenceText` from the reachable page title, metadata, and readable body text. Claim grounding, source audit, claim ledger, and upload package checks use that reviewable evidence text instead of treating URL reachability or a search-result snippet as enough. Source audit and claim-ledger mappings also carry an `evidenceHash` plus exact `evidenceSpans` with substring offsets and text hashes, so tampered evidence text or unsupported date/version/number claims are rejected before upload.

For factual/documentary topics with multiple sources, the quality gate requires at least two official or primary sources. Common networking topics prefer RFC Editor, IETF, and MDN seeds before search results.

Gemini TTS uses the Google AI Studio key and the `gemini-3.1-flash-tts-preview` model. Use `tts=gemini` in the URL to test it. The server receives Gemini PCM audio, wraps it as a 24 kHz WAV file, and feeds it into the same audio-first timeline sync.

Google Cloud TTS is optional and is mainly useful for Korean pronunciation checks. Use `tts=google` in the URL after configuring one Google auth path. The app sends the same scene script to Google, decodes the returned MP3, and keeps the same audio-first scene sync.

On macOS, `tts=macos` uses the local `say` voice engine and converts the result to WAV with `afconvert`. It does not need cloud credentials, but it is not treated as upload-safe until the generated WAV contains a real `data` chunk and measurable duration. Run `npm run audit:tts` for provider readiness, then `npm run smoke:tts` when you want a strict local-audio pass/fail.

## Private YouTube Upload

After browser render verification passes, download the WebM plus sidecars. The
uploader validates the metadata package first and defaults to dry-run:

```bash
npm run upload:youtube -- \
  --metadata path/to/video-metadata.json \
  --video path/to/video.webm \
  --vtt path/to/video-captions.vtt \
  --thumbnail path/to/video-thumbnail.png
```

To execute a private-first upload, provide either `YOUTUBE_ACCESS_TOKEN` or
`YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET`, and `YOUTUBE_REFRESH_TOKEN`, then
add `--execute`:

```bash
npm run upload:youtube -- \
  --metadata path/to/video-metadata.json \
  --video path/to/video.webm \
  --vtt path/to/video-captions.vtt \
  --thumbnail path/to/video-thumbnail.png \
  --receipt path/to/video-youtube-upload-receipt.json \
  --execute
```

The CLI starts a resumable `videos.insert` upload as private, uploads the WebM,
sets the generated PNG thumbnail with `thumbnails.set`, then uploads the VTT
caption track with `captions.insert` using multipart metadata plus media. It validates the claim ledger and source-audit sidecar in
the metadata package, including scene timing, spoken script, evidence refs,
source-token evidence, exact evidence spans, source URLs, evidence text, and scene usage. It does not
notify subscribers by default. A successful `--execute` run writes a
`*-youtube-upload-receipt.json` file that proves the private `videos.insert`,
`thumbnails.set`, `captions.insert`, `videos.list`, and `captions.list` calls
completed while public release remains blocked for human review. The receipt
also stores SHA-256 hashes for the metadata JSON, WebM, VTT captions, and
thumbnail so preflight can reject a receipt that belongs to a different package.
Receipts from mocked test uploads are marked `executionMode: mock` and are
rejected by production preflight as real upload proof.
Real receipts also include an API trace for the resumable `videos.insert`
session, WebM upload, `thumbnails.set`, `captions.insert`, `videos.list`
readback, and `captions.list` readback calls. Production receipt validation
rejects traces with missing stages, non-success status codes, or
non-Google/YouTube API hosts, and recomputes the package hashes before treating
the receipt as real upload proof.

To check YouTube OAuth before uploading:

```bash
npm run setup:youtube-oauth
npm run setup:youtube-oauth -- --code <authorization-code>
npm run smoke:youtube-auth
```

`setup:youtube-oauth` first prints a Google consent URL for the required
`youtube.upload` and `youtube.force-ssl` scopes. After approval, pass the copied
authorization code back to the same command to exchange it for a refresh token;
the output redacts token values and tells you which `.env` keys to set.
`smoke:youtube-auth` then obtains or refreshes an access token, checks the
required scopes, and does not upload a video or print the token. To include this
proof in preflight:

```bash
npm run preflight:production -- --live-youtube-auth
```

To prove real cloud TTS audio before a browser render, run one of the live TTS
smokes:

```bash
npm run smoke:tts:gemini -- --no-write
npm run smoke:tts:openai -- --no-write
npm run preflight:production -- --live-tts
```

`--live-tts` tries Gemini first, then OpenAI OAuth Realtime. A provider is only
treated as live-proven when the smoke returns measurable non-silent audio. The
local macOS `say` path remains useful only when it produces real WAV data; if
macOS returns a zero-audio container, the audit reports it as configured but not
upload-proof.

To verify a downloaded package without uploading:

```bash
npm run verify:package -- --metadata path/to/video-metadata.json
```

For the normal browser-download workflow, use the intake command on the
download folder. It finds the newest valid `*-metadata.json`, verifies every
sidecar, writes a final proof bundle, and dry-runs the private upload plan.
By default this only accepts production-proof packages: browser MediaRecorder
render provenance plus decoded upload-capable TTS proof.

```bash
npm run intake:package -- --dir path/to/downloaded-package-folder
```

When a folder may contain several old packages, filter the intake to the exact
topic you intend to publish. This prevents a stale package from a different
topic from being treated as the current goal candidate:

```bash
npm run intake:package -- \
  --dir render-packages \
  --topic "블록체인 작동 원리" \
  --format youtube-long \
  --style documentary
```

Offline fixtures and preview-only packages are diagnostic only. They must be
opted into explicitly and cannot complete the production objective:

```bash
npm run intake:package -- --allow-preview-packages --dir path/to/fixture-package
```

When YouTube OAuth is configured and you want the same command to verify the
package and then execute the private-first upload, opt in explicitly. It writes
the receipt, rebuilds the final proof bundle with that receipt, and still keeps
public release blocked:

```bash
npm run intake:package -- \
  --metadata path/to/video-metadata.json \
  --execute-private-upload
```

On a fresh local server, the render button also posts the verified WebM and all
sidecars to `/api/render-package`. The server saves them under the ignored
`render-packages/` folder, runs `npm run intake:package` against the saved
metadata, writes a `*-server-save-receipt.json` with SHA-256 hashes for every
received file, and shows the local save/intake result in the download panel. The
package metadata also carries the live `/api/status` contract and source
fingerprint; the server rejects saved packages whose fingerprint does not match
the running server. The manual intake command above remains the fallback when
the browser endpoint is stale or unavailable.

To keep that browser handoff running in the background, start the package
watcher in another terminal or tmux pane. It scans `render-packages/`, verifies
new metadata packages exactly once, writes proof bundles through intake, runs
the same `prove:goal` audit path, saves a `*-watcher-proof.json` receipt beside
the package, writes timestamped `goal-evidence/` JSON beside that package, and
does not run a real private upload unless the explicit execution flag is passed:

```bash
npm run watch:packages
npm run watch:packages -- --topic "블록체인 작동 원리" --require-browser-render --require-upload-tts
npm run watch:packages -- --execute-private-upload
npm run watch:packages -- --live-manifest --live-tts --live-youtube-auth
```

For the normal local production loop, run the verified server and package
watcher together:

```bash
npm run production:loop
npm run production:loop -- --topic "블록체인 작동 원리" --style documentary --format auto --tts gemini --voice Charon --require-browser-render --require-upload-tts
npm run production:loop -- --execute-private-upload
```

The loop starts `scripts/verified_server.mjs`, keeps
`scripts/watch_render_packages.mjs` attached, and runs package intake, goal
proof, and evidence collection for each matching render package. Its dry-run
output includes a `job` object with the browser `renderUrl`, exact package
filters, operator steps, and follow-up `prove:goal`, private-upload, evidence,
and doctor commands for that topic. Use
`npm run production:loop -- --dry-run` to inspect the exact child commands and
render URL without starting anything. Use
`npm run production:loop -- --once --no-server` when a server is already
running and you only want one watcher/intake pass.

The same job contract is also exposed by the local server at
`/api/production-job`. The browser app fetches that endpoint before brief/generate
work, and downloaded package metadata records the returned job id, render URL,
filters, and proof commands. This keeps CLI, UI, and server-side package intake
on one topic-specific contract instead of letting a stale page or manual URL
prove the wrong render.

When a real private upload receipt already exists, pass it so the same intake
report can distinguish package-ready, private-upload-proven, and still-blocked
states:

```bash
npm run intake:package -- \
  --metadata path/to/video-metadata.json \
  --receipt path/to/video-youtube-upload-receipt.json
```

The verifier checks that the WebM, description TXT, captions VTT/SRT,
thumbnail PNG, thumbnail-spec JSON, YouTube upload-request JSON, generation-proof JSON, claim-ledger JSON, source-audit JSON, upload-state JSON, render-proof JSON, visual-treatment JSON, decision-audit JSON, performance-feedback JSON, objective-audit JSON, and proof-bundle JSON all exist,
are non-empty, and match the metadata contract. The metadata, generation proof,
and source-audit sidecar must also agree on source freshness, so current/news
packages cannot lose `checkedAt` proof after render. It also rejects a video file
whose byte size, WebM/EBML header, render format dimensions, total duration, or
per-scene render/TTS durations do not match the measured sidecar metadata.
Metadata must also carry render provenance. `browser-mediarecorder` means the
package came from the browser canvas capture/MediaRecorder path; an
`offline-smoke-fixture` package can test contracts but production preflight will
not treat it as real video proof. Browser packages must also bind generation
proof and render provenance to the same server runtime fingerprint exposed by
`/api/status`. The
caption alignment proof must pass, and VTT/SRT cue text must match the spoken
script grouped by scene. The visual treatment proof must also pass, so scenes
with placeholder visuals, repeated treatment fingerprints, or adjacent repeated
layouts are rejected before upload. The
decision-audit sidecar must prove the selected format, style mode, source set,
manifest route, visual grammar, asset strategy, TTS provider, caption aligner,
render path, and private upload path from first-party evidence. The
performance-feedback sidecar must stay advisory: it can queue retention,
thumbnail, title, pacing, and visual-repetition repairs for the next run, but it
cannot override source accuracy or claim evidence. The proof-bundle sidecar must
also carry matching SHA-256 hashes for the rendered WebM and every generated
sidecar.

`npm run preflight:production -- --metadata path/to/video-metadata.json` now
shows source freshness as a separate gate. It also separates verified sidecars
from final production render proof: a metadata package can prove it came from
the AI manifest route only when its sidecars verify and its render provenance is
`browser-mediarecorder`, while missing TTS or upload proof still blocks final
readiness. An `offline-smoke-fixture` can exercise the contract but cannot prove
AI-to-video production output. A package is not strict-ready when a current/news
topic has unchecked, unverified, stale, or missing source freshness proof. It
also verifies `objective-audit JSON` as its own integrity gate, so a downloaded
package cannot claim real private upload or public-release completion before a
real `youtube-upload-receipt.json` exists.

To create a portable proof index for a finished render package:

```bash
npm run bundle:proof -- \
  --metadata path/to/video-metadata.json \
  --receipt path/to/video-youtube-upload-receipt.json \
  --output path/to/video-proof-bundle.json
```

The proof bundle hashes every verified package file, includes package
verification, production preflight, objective audit status, and optional upload
receipt validation. It can say `package-proof-ready-auth-or-upload-missing` when
the video package itself is strong but no real YouTube receipt exists yet; mock
receipts are never treated as production proof.

## Recommended Voices

The app defaults to `cedar` and also recommends `marin` for high-quality narration. A generated video version should use one voice from start to finish. Changing the voice creates a separate full version of the same scene plan.

## GitHub Topics

Use these topics on the GitHub repository for search discovery:

```text
ai-video-generator
youtube-video-maker
youtube-video-generator
text-to-video
script-to-video
topic-to-video
tts
text-to-speech
openai
openai-api
gpt-5
gpt-realtime
html-video
browser-video
webm
video-automation
youtube-automation
content-creation
creator-tools
generative-ai
```

## Project Structure

```text
.
|-- index.html                  # Main video maker UI
|-- app.js                      # Scene rendering, timeline sync, export logic
|-- styles.css                  # Video scene and app styling
|-- server.js                   # Local API, research, manifest, and TTS routes
|-- docs/
|   |-- external-repo-audit.md
|   `-- clean-room-fusion-architecture.md
|-- scripts/
|   |-- audit_external_repos.mjs
|   |-- check_live_server_contract.mjs
|   |-- oauth_manifest.py       # OAuth-backed GPT-5.5 manifest generation
|   |-- oauth_realtime_tts.py   # OAuth-backed Realtime TTS generation
|   |-- upload_package_contract.mjs
|   |-- verify_upload_package.mjs
|   |-- package_intake.mjs
|   |-- build_proof_bundle.mjs
|   |-- youtube_private_upload.mjs
|   |-- quality_gate_tests.mjs
|   |-- source_fidelity_eval.mjs
|   |-- topic_generalization_eval.mjs
|   |-- generate_voice_samples.mjs
|   `-- measure_video_audio.mjs
|-- voice-samples.html
`-- VIDEO_SYSTEM_PROMPT.md
```

## Quality Checks

Run the smoke test:

```bash
npm test
```

The test checks JavaScript syntax, Python syntax, topic generalization, source
fidelity, upload-package sidecars, objective audit evidence, TTS provider
readiness, production preflight, and the static system contract.

Check that the currently running local server is not stale before generation:

```bash
npm run check:server
```

This calls `/api/status` and fails unless the live server exposes both the
active manifest/render contract version and the source fingerprint for the
current worktree. Use it after restarting `tmux` or changing server, browser,
prompt, package, render, or upload code. Failed checks include a TCP probe so
you can tell whether no server is reachable, a stale server is still attached,
or a non-app process is holding the port.

To start the app and verify the contract in one command:

```bash
npm run serve:verified
```

This starts `server.js`, waits for `/api/status` to expose the current
manifest/render contract and source fingerprint, then keeps the server process
attached for the browser app. Use `npm run serve:verified -- --port 5180` when
another process owns `5173`.

Run the external reference audit after adding or refreshing repos under `.cache/repo-audit/`:

```bash
npm run audit:external
npm run audit:external -- --json --output .cache/repo-audit/security-scan.json
npm run plan:fusion
npm run plan:fusion -- --output .cache/repo-audit/external-fusion-plan.json
```

The audit is intentionally conservative. Any repo with secrets, install hooks,
cookie/session automation, agent prompt files, binary artifacts, or broad shell
execution remains reference-only and must be rebuilt clean-room inside this app.
The fusion plan is the next layer: it reads the scan output and ranks which
ideas are worth rebuilding first, while keeping direct code import, prompt
import, install hooks, cookies, OAuth files, and upload scripts blocked for
every external repository.

To safely fetch the curated external-reference set without running third-party
code:

```bash
npm run refresh:external -- --dry-run
npm run refresh:external
```

The refresh command only clones into ignored `.cache/repo-audit/` with Git LFS
smudge disabled, credential prompts disabled, submodules disabled, hooks pointed
at `/dev/null`, and no package install step. After clone it runs the same static
external audit. Use `-- --repo owner/name` to fetch a single candidate.

Run the system contract audit before claiming the generator is production-ready:

```bash
npm run audit:system
```

This checks the first-party production blueprint, clean-room boundary, source
audit sidecar, private-first upload contract, active manifest contract version,
stale-server blocking, fixed-length padding removal, and `.env` exclusion.

Run the fusion matrix audit when adding outside repo ideas:

```bash
npm run audit:fusion
```

This checks that every absorbed external pattern maps to owned server code,
browser package code, docs, format coverage, packaging variants, and quarantine
proof. It also verifies `.cache/repo-audit`, `.env`, and render packages are not
tracked.

Run the multi-topic generalization eval when changing prompt or visual logic:

```bash
npm run eval:topics
```

This checks that unrelated topics produce different narration openings, visual
fingerprints, retention arcs, source grounding, coverage terms, and production
readiness. It also rejects repeated deck-like visuals and topic-mismatched
scenes.

Run the source fidelity eval when changing research, claim, or source-scoring logic:

```bash
npm run eval:sources
```

This checks that official/current-tech and evergreen educational manifests pass,
while unsupported date/version claims, stale current-news source checks,
unrelated evidence refs, source prompt injection, weak-only source sets, and
hallucinated numeric benchmarks fail.

Run the production preflight before calling a machine upload-ready:

```bash
npm run preflight:production
```

This loads `.env` without printing secrets, checks the static contract, AI
manifest route, TTS provider readiness, live `/api/status` contract, browser
render package, objective-audit integrity, YouTube upload auth, and
private-upload execution state. The output can be `ok: true` while
`ready: false`; that means the audit ran, not that the system has live proof.

Run the objective-level audit before saying the full system goal is complete:

```bash
npm run audit:goal
npm run collect:evidence
```

This turns the actual goal into requirement-level evidence: clean-room external
fusion, AI manifest proof, source freshness, script/caption/claim-ledger sync,
decoded TTS audio proof, visual frame proof, format/packaging/feedback proof,
upload package verification, real private YouTube upload, and public-release
blocking. `audit:goal`, `prove:goal`, `doctor:goal`, and `collect:evidence`
all report the same shared `objectiveCoverage` map, so missing requirements
cannot drift between commands. It can pass as an audit while `complete: false`;
completion requires a downloaded render package and a real YouTube upload
receipt:

`collect:evidence` writes a timestamped JSON file under
`.cache/goal-evidence/` with the current server, TTS, preflight, package,
objective-audit, shared objective coverage, and optional live OAuth/TTS/upload-auth
proof. It also writes an `objective-repair-plan-v1` block that turns every
missing objective requirement into a concrete next-run directive for source
truth, script sync, TTS, visual render, packaging, or private upload. Failed
checks stay in the evidence file as blockers instead of disappearing into a
generic not-ready status.

```bash
npm run audit:goal -- \
  --metadata path/to/video-metadata.json \
  --receipt path/to/video-youtube-upload-receipt.json \
  --live-youtube-auth
npm run collect:evidence -- \
  --metadata path/to/video-metadata.json \
  --receipt path/to/video-youtube-upload-receipt.json \
  --live
```

After using the browser render button, run the goal proof helper. By default it
finds the newest valid package under `render-packages/`, runs package intake,
production preflight, and objective audit, then prints the exact remaining proof
items:

```bash
npm run prove:goal
npm run prove:goal -- --topic "블록체인 작동 원리" --require-browser-render --require-upload-tts
```

For unattended local runs, keep `npm run watch:packages` running before you
click the browser render button. The render button saves the package, then the
watcher picks it up and runs package intake, proof-bundle creation, production
preflight, objective audit, per-package goal evidence, and a per-package watcher
proof receipt automatically.
`npm run production:loop` is the safer default for that workflow because it also
verifies the live server fingerprint before the browser app is used and prints
the exact `renderUrl` to open for the current topic job.

For a one-command diagnostic of the whole local machine state, use the doctor:

```bash
npm run doctor:goal
```

It checks the live server contract, upload-capable TTS readiness, production
preflight, latest render package proof, and optional YouTube OAuth proof. It
prints `evidenceInventory`, `prioritizedActions`, and `nextAction` instead of
pretending configured credentials or a missing package are enough. Add `--strict`
when it should fail CI unless the full
objective is proven:

```bash
npm run doctor:goal -- --live-youtube-auth --strict
```

For a specific package:

```bash
npm run prove:goal -- --metadata path/to/video-metadata.json
```

When YouTube OAuth is ready and you want the script to execute the private-first
upload, opt in explicitly:

```bash
npm run prove:goal -- \
  --metadata path/to/video-metadata.json \
  --execute-private-upload \
  --live-youtube-auth
```

For the final hard gate, pass the real receipt and `--strict`:

```bash
npm run prove:goal -- \
  --metadata path/to/video-metadata.json \
  --receipt path/to/video-youtube-upload-receipt.json \
  --live-youtube-auth \
  --strict
```

For a strict gate after downloading a rendered package:

```bash
npm run check:ready -- --metadata path/to/video-metadata.json
```

This exits non-zero until the live server is current, the render package passes
verification, an upload-proof TTS route is available, and YouTube private upload
auth is configured. For strict proof that the private upload actually executed,
pass the receipt produced by `npm run upload:youtube -- --execute`:

```bash
npm run check:ready -- \
  --metadata path/to/video-metadata.json \
  --receipt path/to/video-youtube-upload-receipt.json
```

Run the offline end-to-end smoke when live localhost is unavailable:

```bash
npm run smoke:e2e
```

This builds a source-backed manifest through the server contract, checks the
quality gate, writes a full upload sidecar bundle, verifies the files, runs the
YouTube uploader in dry-run mode, then executes a mocked private upload.

Check the live AI manifest route:

```bash
npm run smoke:manifest
```

This calls the OAuth-backed manifest helper, parses the returned JSON,
normalizes it through the app contract, and runs the production quality gate.
It writes request and normalized manifest proof under `.cache/manifest-live-smoke/`
and does not print secrets. To include this live proof in preflight:

```bash
npm run preflight:production -- --live-manifest
```

Check local macOS TTS without cloud credentials:

```bash
npm run smoke:tts
```

This synthesizes a short Korean narration sample with `say`, converts it to WAV
with `afconvert`, then measures the WAV data chunk duration. It skips cleanly on
non-macOS runtimes where those tools do not exist.

Check every configured TTS route without printing secrets:

```bash
npm run audit:tts
npm run prove:tts -- --dry-run
npm run prove:tts
```

This loads `.env`, reports whether Gemini, OpenAI, Google Cloud, and macOS TTS
are configured, separates configured routes from live decoded-audio proof, runs a
short macOS playability probe, reads any saved live proof from
`.cache/tts/latest-live-proof.json`, and picks the recommended provider. It
exits zero by design so the status remains visible in `npm test`.
`npm run prove:tts` tries Gemini first, falls back to OpenAI OAuth Realtime,
writes the generated audio under `.cache/tts/`, hashes it, and saves a reusable
non-secret `tts-provider-live-proof-v1` JSON proof. Use `--dry-run` to inspect
the provider command plan without calling a TTS API.

Check the live Gemini TTS API path:

```bash
npm run smoke:tts:gemini
```

This calls the Gemini audio generation endpoint with the configured
`GEMINI_API_KEY`, converts PCM to WAV when needed, validates the WAV `data`
chunk, measures duration, and writes a sample file under `.cache/tts/`. It does
not print secrets. To save reusable proof for later audits, prefer
`npm run prove:tts`. To force a fresh live proof inside production preflight,
run:

```bash
npm run preflight:production -- --live-tts
```

See also:

- `docs/external-repo-audit.md`
- `docs/clean-room-fusion-architecture.md`

## Safety Note

TTS output should be disclosed as AI-generated audio when published. Do not use this project to impersonate a real person or clone a private voice.

## License

MIT
