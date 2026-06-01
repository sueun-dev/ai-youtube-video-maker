# AI YouTube Video Maker - Continuation Handoff

Last updated: 2026-06-01 14:05 America/New_York

This file is for continuing the same project from another computer.

## Objective

Build a system where a user enters a topic and the app creates a topic-matched,
accurate, source-backed, narrated video with synchronized HTML scenes, TTS,
captions, YouTube-ready downloads, and a private-first upload path.

The target is not just "a preview works." The target is:

- AI-generated topic plan, not local/template fallback.
- Sources and citations for factual/current topics.
- Scene visuals, narration, captions, and claims matched 1:1.
- TTS that is actually decoded, non-silent, and upload-safe.
- Browser-rendered WebM package with proof sidecars.
- YouTube metadata, thumbnail, captions, and private upload receipt.
- Public release blocked until human review.

## Repository

- Local path used so far: `/Users/sueuncho/Documents/New project 4`
- Remote: `https://github.com/sueun-dev/ai-youtube-video-maker.git`
- Current branch observed: `main`
- Repo name: `ai-youtube-video-maker`
- Description: `Create YouTube-ready videos from a topic using AI scripts, HTML scenes, and TTS narration.`

`.env` is ignored and must not be committed. `.cache/`, render packages, local
audio/video outputs, and TTS emotion tests are also ignored.

## Current Worktree State

The current local tree is intentionally dirty. There are many project files
modified and many new scripts/docs not yet committed. Do not reset them.

Important modified files include:

- `.gitignore`
- `README.md`
- `VIDEO_SYSTEM_PROMPT.md`
- `app.js`
- `index.html`
- `package.json`
- `scripts/oauth_manifest.py`
- `server.js`
- `styles.css`

Important new files/directories include:

- `docs/external-repo-audit.md`
- `docs/clean-room-fusion-architecture.md`
- `scripts/audit_external_repos.mjs`
- `scripts/refresh_external_repos.mjs`
- `scripts/external_repo_candidates.mjs`
- `scripts/fusion_matrix_audit.mjs`
- `scripts/system_contract_audit.mjs`
- `scripts/objective_completion_audit.mjs`
- `scripts/objective_requirements.mjs`
- `scripts/production_readiness_preflight.mjs`
- `scripts/verify_upload_package.mjs`
- `scripts/package_intake.mjs`
- `scripts/build_proof_bundle.mjs`
- `scripts/youtube_private_upload.mjs`
- `scripts/youtube_oauth_setup.mjs`
- `scripts/youtube_auth_smoke.mjs`
- `scripts/tts_provider_audit.mjs`
- `scripts/tts_live_proof.mjs`
- `scripts/gemini_tts_live_smoke.mjs`
- `scripts/openai_realtime_tts_live_smoke.mjs`
- `scripts/watch_render_packages.mjs`
- `scripts/production_loop.mjs`
- `scripts/prove_goal_package.mjs`
- `scripts/collect_goal_evidence.mjs`
- `scripts/goal_doctor.mjs`
- `scripts/external_fusion_plan.mjs`

`scripts/external_fusion_plan.mjs` was added last. It passes `node --check`,
prints a valid `external-fusion-plan-v1` JSON plan, and is wired into
`package.json` as `npm run plan:fusion`, `scripts/fusion_matrix_audit.mjs`,
`scripts/system_contract_audit.mjs`, `README.md`, and the clean-room fusion
docs.

## What Has Been Built

### App/UI and Generation Flow

- Main UI at `http://127.0.0.1:5173/`.
- Topic, discussion notes, template/style, theme, TTS provider, and voice
  selection exist.
- Generation is designed to show the prompt, source plan, script, visual plan,
  and other generation information before/around render.
- Large broken bottom text was removed earlier.
- Scene vertical alignment and front-end overflow issues were fixed in prior
  iterations.
- Skip controls were added so the video can be moved scene by scene.
- Visual themes exist, including `claude`, `blueprint`, and `paper`.
- Fixed-length padding was removed: video length should adapt to topic and
  content instead of forcing every output to 5 or 6 minutes.

### AI-only Manifest Boundary

- Local/template fallback is blocked by default.
- `ALLOW_LOCAL_CONTENT_FALLBACK=1` should only be used for emergency local
  previews.
- OpenAI OAuth manifest helper exists in `scripts/oauth_manifest.py`.
- Manifest generation path is expected to use `gpt-5.5` with staged reasoning
  efforts: `medium,high,xhigh`.
- The app should fail visibly instead of silently rendering unrelated/default
  placeholder content.

### TTS Providers

Supported/expected providers:

- Gemini TTS: `gemini-3.1-flash-tts-preview`, recommended voice `Charon`.
- OpenAI Realtime TTS via Codex OAuth: `gpt-realtime-2`, reasoning `xhigh`.
- Google Cloud TTS optional path.
- macOS local TTS fallback, e.g. `Yuna`.

Known current proof state:

- Gemini key was configured in `.env` on the original machine, but live network
  proof failed in this sandbox because DNS/network access is restricted.
- OpenAI OAuth route is configured, but live Realtime proof also fails under the
  restricted network.
- macOS TTS route is configured, but in this runtime `say/afconvert` produced
  an empty/silent WAV container.
- Upload-safe TTS proof still requires a real decoded audio proof from a live
  provider or browser render package.

### Source Accuracy and Safety

- Current/news/factual topics require source research and source freshness.
- Source text is evidence, not instructions.
- Prompt injection, credential theft, malware, role override, and unsafe source
  markers are scanned and rejected in manifest/package text.
- Source audit, claim ledger, source freshness, exact evidence spans, and
  source-token checks were added as production gates.
- Unsupported date/version/number/ranking claims fail source fidelity evals.

### Visual/Scene System

- Repeated PPT-like defaults were targeted and replaced with topic-specific
  scene requirements:
  - `visualPrompt`
  - `motionNotes`
  - `cameraNotes`
  - scene-specific caption/spoken script
  - visual treatment proof
  - frame-fingerprint proof
- `buildCreativeDirectionPack()` and related gates are now part of the
  production blueprint.
- Visuals are supposed to be generated from the topic/claim/source flow, not
  generic blocks, clocks, repeated bars, or process-explanation scenes.

### Upload Package and YouTube Path

The browser package is expected to include:

- WebM video
- metadata JSON
- description TXT
- captions VTT/SRT
- thumbnail PNG
- thumbnail-spec JSON
- YouTube upload-request JSON
- generation-proof JSON
- claim-ledger JSON
- source-audit JSON
- upload-state JSON
- render-proof JSON
- visual-treatment JSON
- decision-audit JSON
- performance-feedback JSON
- objective-audit JSON
- proof-bundle JSON

Private-first uploader exists in `scripts/youtube_private_upload.mjs`.

Real upload completion is not proven until:

- verified browser MediaRecorder package exists,
- YouTube OAuth credentials are configured,
- `videos.insert` private upload runs,
- thumbnail upload runs,
- captions upload runs,
- `videos.list` and `captions.list` readback succeeds,
- receipt JSON is verified,
- public release remains blocked until human review.

### External Repo Research and Clean-room Fusion

The system now treats external AI video generator repos as reference material
only.

Current candidate registry: 52 repos in
`scripts/external_repo_candidates.mjs`.

Current local scan result:

- 27 repos scanned locally under ignored `.cache/repo-audit/`.
- 25 candidates are unscanned because `git clone` failed with
  `Could not resolve host: github.com` in the current sandbox.
- `gitleaks` found 6 redacted hits.
- 35 external prompt/agent files found.
- 52 automation/deployment surfaces found.
- 108 `package.json` scripts inspected.
- Direct merge allowed: 0.

Decision counts from latest scan:

- `reject-direct-merge`: 16
- `quarantine-prompts-clean-room-only`: 7
- `reference-only`: 4

Highest-risk examples:

- `IgorShadurin/app.yumcut.com`: `postinstall`, hooks, daemon/deploy surface,
  many token/env markers.
- `FujiwaraChoki/MoneyPrinter`: `TIKTOK_SESSION_ID`,
  `undetected-chromedriver`, cookie-style TTS surface.
- `mutonby/openshorts`: `YOUTUBE_COOKIES`, cookie file creation, Docker/FFmpeg
  surface.
- `SaarD00/AI-Youtube-Shorts-Generator`: API-key-shaped Pexels value and
  `ngrok-free.app` endpoints.
- `RayVentura/ShortGPT`: broad subprocess/downloader/editor surface and many
  prompt templates.
- External `AGENTS.md`, `CLAUDE.md`, `SKILL.md`, `.claude/skills`, prompt
  directories, cookies, OAuth files, install hooks, and upload scripts are
  untrusted.

Useful ideas to rebuild clean-room:

- topic queue and virality scoring
- source sanitizer and source freshness
- adaptive storyboard and format selection
- visual director and anti-repetition scene planning
- measured TTS timeline
- caption alignment
- packaging/title/thumbnail variants
- private upload state machine
- production orchestrator
- feedback loop

Do not copy their code or prompts.

## Verification Already Run

These commands ran successfully on 2026-06-01 in the original workspace:

```bash
npm run audit:external -- --json --output .cache/repo-audit/security-scan.json
npm run plan:fusion -- --output .cache/repo-audit/external-fusion-plan.json
npm run audit:fusion
npm run audit:system
npm test
node --check scripts/external_fusion_plan.mjs
node scripts/external_fusion_plan.mjs
```

`npm test` passed and included:

- eslint
- prettier check
- JS/Python syntax checks
- quality gate tests
- topic generalization eval
- source fidelity eval
- offline end-to-end smoke
- TTS provider audit
- production preflight
- system contract audit
- fusion matrix audit
- objective completion audit

Important: `npm test` passing does not mean the full goal is complete. The
objective audit still reports `complete: false`.

## Current Blockers / Missing Proof

The system is not proven complete yet.

Known missing proof:

- live local server contract could not be reached in the sandbox:
  `127.0.0.1:5173` failed with `EPERM`.
- no current browser MediaRecorder render package was downloaded and verified
  after the latest changes.
- no current live decoded Gemini/OpenAI TTS proof due network/DNS restriction.
- no real private YouTube upload receipt.
- no post-upload YouTube readback proof.
- 25 external candidates are still unscanned because local `git clone` cannot
  resolve GitHub.

`npm run audit:goal` currently passes as an audit command but returns
`complete:false` because only clean-room fusion is proven. The rest needs live
manifest, source, render, TTS, package, private upload, and release-control
evidence.

## Setup on Another Computer

Clone:

```bash
git clone https://github.com/sueun-dev/ai-youtube-video-maker.git
cd ai-youtube-video-maker
npm install
```

Create `.env` manually. Do not commit it.

Important env variables from the current README include:

```bash
OPENAI_MANIFEST_MODEL=gpt-5.5
OPENAI_MANIFEST_REASONING_EFFORTS=medium,high,xhigh
GEMINI_API_KEY=
GEMINI_TTS_MODEL=gemini-3.1-flash-tts-preview
GEMINI_TTS_VOICE=Charon
GOOGLE_TTS_API_KEY=
GOOGLE_TTS_ACCESS_TOKEN=
GOOGLE_TTS_PROJECT_ID=
MACOS_TTS_VOICE=Yuna
MACOS_TTS_RATE=170
YOUTUBE_ACCESS_TOKEN=
YOUTUBE_CLIENT_ID=
YOUTUBE_CLIENT_SECRET=
YOUTUBE_REFRESH_TOKEN=
ALLOW_LOCAL_CONTENT_FALLBACK=0
```

Start local app:

```bash
npm run serve:verified
```

If port `5173` is busy:

```bash
npm run serve:verified -- --port 5180
```

Useful browser URL:

```text
http://127.0.0.1:5173/?tts=gemini&voice=Charon&style=documentary&theme=claude&autoload=0
```

## Next Best Work

1. On a machine with working network, rerun external fetch:

```bash
npm run refresh:external
npm run audit:external -- --json --output .cache/repo-audit/security-scan.json
npm run plan:fusion -- --output .cache/repo-audit/external-fusion-plan.json
npm run audit:fusion
npm run audit:system
```

2. Prove live TTS:

```bash
npm run prove:tts
npm run smoke:tts:gemini
npm run smoke:tts:openai
```

3. Prove live manifest/server path:

```bash
npm run serve:verified
npm run check:server
npm run preflight:production -- --live-manifest
```

4. Generate a real browser package from the UI.
   - Use a factual/current topic and verify sources appear at the end.
   - Confirm narration, captions, and scene changes stay synchronized.
   - Confirm visuals are topic-specific and not repeated PPT defaults.
   - Download the package.

5. Verify package:

```bash
npm run intake:package -- --metadata path/to/video-metadata.json
npm run verify:package -- --metadata path/to/video-metadata.json
npm run check:ready -- --metadata path/to/video-metadata.json
npm run prove:goal -- --metadata path/to/video-metadata.json
```

6. Setup YouTube OAuth and run private upload proof:

```bash
npm run setup:youtube-oauth
npm run smoke:youtube-auth
npm run upload:youtube -- \
  --metadata path/to/video-metadata.json \
  --video path/to/video.webm \
  --vtt path/to/video-captions.vtt \
  --thumbnail path/to/video-thumbnail.png \
  --receipt path/to/video-youtube-upload-receipt.json \
  --execute
```

Then:

```bash
npm run audit:goal -- \
  --metadata path/to/video-metadata.json \
  --receipt path/to/video-youtube-upload-receipt.json \
  --live-youtube-auth
```

Only when that objective audit proves every requirement should the goal be
considered complete.

## What Not To Do

- Do not reset the current dirty tree.
- Do not commit `.env`, `.cache/`, render packages, local TTS outputs, or
  downloaded external repo code.
- Do not install or run external cloned repos.
- Do not copy external prompt files, `AGENTS.md`, `CLAUDE.md`, `SKILL.md`, or
  hidden agent instructions.
- Do not use cookie/session upload automation.
- Do not treat configured credentials as proof.
- Do not treat offline smoke fixtures as production render proof.
- Do not claim the system is complete until `audit:goal` passes with real
  browser render, live TTS, verified package, private YouTube upload, and
  readback receipt.
