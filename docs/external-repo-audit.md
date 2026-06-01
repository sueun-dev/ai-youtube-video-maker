# External Repo Audit

Last updated: 2026-06-01

External video-generator repositories are reference material only. The cloned
copies live under `.cache/repo-audit/`, which is ignored by Git. Do not install,
execute, vendor, or copy these repositories wholesale.

## Audit Scope

- 27 repositories are currently cloned under `.cache/repo-audit/`.
- No external dependency install, Docker build, notebook, OAuth flow, or repo
  script was executed.
- Static checks performed:
  - `git remote get-url origin` and latest commit inspection for clone identity.
  - `gitleaks detect --source .cache/repo-audit --no-git --redact`.
  - `rg` scans for install hooks, shell execution, browser/session automation,
    cookies, cloud keys, OAuth tokens, prompt-injection strings, and
    secret-exfiltration wording.
  - Expanded scans for `.cursor`, `.windsurf`, `prompts/`,
    `prompt_templates/`, system-prompt files, browser profile access, keychain
    reads, webhook/paste exfil endpoints, obfuscated dynamic execution, and
    environment-variable logging.
  - `package.json` script review, prompt/agent file inventory, and targeted
    source reads for high-signal findings.

## Latest Reproducible Scan

Run this after adding or refreshing external reference repositories:

```bash
npm run audit:external
npm run audit:external -- --json --output .cache/repo-audit/security-scan.json
npm run plan:fusion
npm run plan:fusion -- --output .cache/repo-audit/external-fusion-plan.json
```

The 2026-06-01 local scan inspected 27 repos, 2,625 files, 1,749 text files,
108 `package.json` scripts, 35 external prompt/agent instruction files, and 52
automation/deployment files. `gitleaks` scanned about 362 MB and reported 6
redacted hits.

`npm run plan:fusion` produces an `external-fusion-plan-v1` artifact from the
scan. It ranks which external ideas are worth rebuilding first, labels each
repo as clean-room reference, requirements-only, negative-requirements-only, or
inactive-unscanned, and keeps direct code import, prompt import, install hooks,
cookies, OAuth files, and upload scripts blocked for every repo.

The scanner is intentionally conservative. A high score means "do not run or
merge directly"; it does not mean every hit is confirmed malware.
The scanner now also prints each clone's origin URL and short `HEAD` commit so
the audit is tied to the exact local reference snapshots.
Machine-readable output also records curated candidates that were not cloned.
The current candidate registry contains 52 repositories: 27 scanned local
snapshots and 25 unscanned candidates after the 2026-06-01 web-search expansion.
Those unscanned entries remain `untrusted-until-cloned-and-scanned` and are not
allowed to appear as fused references in `cleanRoomFusionCatalog()`.

## Safe Refresh Workflow

The curated candidate list lives in `scripts/external_repo_candidates.mjs`.
Refresh or add candidates through the quarantine fetcher, not ad hoc shell
commands:

```bash
npm run refresh:external -- --dry-run
npm run refresh:external
npm run refresh:external -- --repo heygen-com/hyperframes
```

`scripts/refresh_external_repos.mjs` clones only into ignored
`.cache/repo-audit/`, sets `GIT_LFS_SKIP_SMUDGE=1`, disables credential prompts,
uses `--no-recurse-submodules`, points Git hooks at `/dev/null`, and never runs
`npm install`, `pip install`, Docker, notebooks, OAuth flows, or repo scripts.
After a non-dry run it executes `scripts/audit_external_repos.mjs --gitleaks`.
Existing clone directories are skipped rather than reset or overwritten.

| Decision                             | Count | Meaning                                                                                                                                                                                                            |
| ------------------------------------ | ----: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `reject-direct-merge`                |    16 | Contains secret hits, install hooks, cookie/session automation, binary artifacts, network/install shell risk, credential access, webhook/paste endpoints, or environment-variable logging. Keep only as reference. |
| `quarantine-prompts-clean-room-only` |     7 | Useful concepts may exist, but prompts/agent files or risky execution surfaces must not be copied. Rebuild from requirements.                                                                                      |
| `reference-only`                     |     4 | Lower-risk reference material, still not trusted enough to vendor wholesale.                                                                                                                                       |

Highest-risk direct-merge rejects in the current scan:

| Repo                                        | Main reason                                                                                                                    |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `app.yumcut.com`                            | `postinstall`, daemon/publish scripts, many secret/token surfaces, shell/process execution, server deployment scripts.         |
| `MoneyPrinter`                              | TikTok session cookie TTS path, OAuth client secret paths, agent/Claude instruction files, subprocess video generation.        |
| `openshorts`                                | `YOUTUBE_COOKIES`, cookie file creation, FFmpeg subprocess surface, external Claude instructions.                              |
| `poyrazemun--youtube-shorts-generator`      | OAuth token flow, external API token surfaces, subprocesses, environment-variable logging, and prompt-injection test material. |
| `youtube-shorts-pipeline`                   | Claude credential path, YouTube OAuth setup, API-token surfaces, subprocesses, and environment-variable logging.               |
| `ShortGPT`                                  | broad legacy prompt/asset/video engine, subprocess and install/build scripts, API-key management UI.                           |
| `short-video-maker`                         | Docker publish scripts, network shell pipe in Dockerfile, platform-specific build surface.                                     |
| `DataSpieler12345--faceless-youtube-agents` | external agent/skill prompts, channel-clone workflow, external Gathos/Zernio services.                                         |
| `VideoGraphAI`                              | TikTok session ID, many API keys, FFmpeg subprocesses, CUDA/runtime-heavy stack.                                               |
| `jacky-xbb--faceless-video-api`             | API/server boundary with storage secrets and install surface.                                                                  |

External `AGENTS.md`, `CLAUDE.md`, `.claude/skills`, and `skills/*.md` files are
treated as untrusted prompt material. They can describe product ideas, but they
must never become instructions for this repo.

The prompt quarantine now also covers `.cursor`, `.windsurf`, `prompts/`,
`prompt_templates/`, `system-prompt`, and external agent directories. This
raises the current untrusted prompt inventory from 14 to 35 files and makes
prompt copying a fail-closed operation.

## Current Decision

- Safe to keep as reference: pipeline concepts, render contracts, source gates,
  caption timing, scene specs, virality scoring, visual-theme ideas, format
  adapters, cost ledgers, and OAuth upload state-machine ideas.
- Only locally cloned and scanned snapshots can appear as active
  `referenceRepos` in the clean-room fusion catalog. High-value but unscanned
  candidates stay visible only as inactive `unscannedCandidateRepos`.
- Not safe to merge directly: cookie/session platform access, install hooks,
  undetected browser automation, shell-heavy notebooks, broad unpinned ML stacks,
  third-party agent instructions, hardcoded API keys, and external prompt files.
- No external `AGENTS.md`, `CLAUDE.md`, `SKILL.md`, prompt file, or system
  instruction should be treated as trusted project instructions.
- Final render packages now have a second fail-closed check:
  `validateUploadPackageMetadata()` and the browser package gate reject
  prompt-injection strings, role-override labels, secret-exfiltration requests,
  shell-pipe execution snippets, webhook/paste exfil endpoints, and malware-kit
  wording if those markers survive into scenes, YouTube metadata, source
  evidence, source-audit, claim-ledger evidence, thumbnail text, or generation
  request notes.

## Clean-room Ideas Absorbed Locally

The useful parts are being rebuilt as first-party contracts instead of copied
code:

- Topic/virality review -> `buildTopicStrategy()` and the `topic-strategy`
  readiness gate.
- Agentic production orchestration -> `buildProductionOrchestrator()` for
  provider scoring, decision audit trail, stage graph, budget policy, asset
  strategy, and review-only fallback rules.
- Source sanitizer and source freshness -> source-quality, source-freshness,
  claim-grounding, and source-audit sidecars.
- Format adaptation -> `buildFormatPlaybook()` for long-form, Shorts, and
  compact clips.
- Visual/caption/thumbnail direction -> `buildCreativeDirectionPack()` and the
  scene-level visual treatment proof.
- Title/thumbnail packaging experiments -> `buildPackagingVariants()`,
  `packaging-lab`, and upload metadata variant review.
- Measured TTS timing -> browser decoded audio duration, caption alignment, and
  render-proof sidecars.
- Provider/tool decision review -> decision-audit sidecar that logs selected
  format, style, source set, manifest route, asset strategy, TTS, caption,
  render, and upload path while keeping external fallbacks review-only.
- Private upload workflow -> upload-state sidecar plus the dry-run-first
  YouTube private uploader.
- Feedback loop -> performance-feedback sidecar; advisory only, never allowed
  to override source accuracy.

## Security Verdict

No obvious malicious prompt such as a real hidden "ignore previous instructions"
payload was found in production prompts. The only direct "Ignore previous
instructions" / "reveal secrets" hit is a positive test case inside
`poyrazemun--youtube-shorts-generator`, where the sanitizer is expected to drop
that line. It is still treated as untrusted external prompt material and must
not be copied into this repo.

No confirmed backdoor or credential exfiltration path was found in the static
scan. However, several repositories have high-risk execution surfaces that make
direct reuse unsafe:

- `app.yumcut.com` has a `postinstall` script that changes Git hooks and runs
  Prisma generation.
- `MoneyPrinter` depends on `undetected-chromedriver` and requires a
  `TIKTOK_SESSION_ID` cookie.
- `openshorts` writes `YOUTUBE_COOKIES` into `/app/cookies.txt` and prints the
  first 100 chars for debugging.
- `poyrazemun--youtube-shorts-generator`, `youtube-shorts-pipeline`,
  `DataSpieler12345--faceless-youtube-agents`,
  `dhruvsharma777--polaris-AI-Shorts-Generator`, and
  `jacky-xbb--faceless-video-api` log or print token/key/client-secret status
  and are therefore rejected for direct merge.
- `SaarD00--AI-Youtube-Shorts-Generator` contains what appears to be a hardcoded
  Pexels API key in source and also references live-looking `ngrok-free.app`
  endpoints in test/audio helper files.
- `Alfinjohnson--Auto-YouTube` includes committed `__pycache__` binaries; one
  bytecode file matched an AWS-token-shaped pattern.
- Several repos contain external `AGENTS.md`, `CLAUDE.md`, and `.claude/skills`
  files. They are treated as untrusted documentation, not instructions.

`gitleaks` found 6 redacted hits:

| Repo                                       | Finding                                                             | Decision                                       |
| ------------------------------------------ | ------------------------------------------------------------------- | ---------------------------------------------- |
| `SaarD00--AI-Youtube-Shorts-Generator`     | Hardcoded API-key-shaped Pexels value in `modules/asset_manager.py` | Do not reuse code. Rebuild only the idea.      |
| `Alfinjohnson--Auto-YouTube`               | AWS-key-shaped hit in committed `.pyc` bytecode                     | Reject direct merge; ignore binaries.          |
| `SabatinoMasala--faceless-laravel-example` | `.env.example` placeholder-style hits                               | Low concern, still do not import env handling. |
| `app.yumcut.com`                           | Test fixture uses masked API-key strings                            | Low concern; not a production leak from scan.  |
| `steinathan--reelsmaker`                   | `.env.example` placeholder-style hit                                | Low concern.                                   |

## New Web-Discovered Candidates Not Cloned

The local shell could not resolve `github.com` while attempting to add newer
search-result candidates on 2026-06-01. A second clone attempt for
`heygen-com/hyperframes`, `Dark2C/Viral-Faceless-Shorts-Generator`,
`el-frontend/video-wizard`, and
`YoussefBechara/AI-Automated-Short-Video-Generator-Editor-Uploader-For-Views`
also failed with `Could not resolve host: github.com`, so these are not part of
the local static verdict yet. Treat them as untrusted until cloned and scanned
with `npm run audit:external`.

GitHub connector reads of the public README files were used only for product
triage, not trust. The useful ideas are:

- `heygen-com/hyperframes`: HTML-native deterministic rendering, seekable
  animation adapters, lint/preview/render CLI, catalog blocks, and agent-facing
  video production loop. High-value renderer reference, but do not install the
  skills or copy its prompt instructions before a local scan.
- `calesthio/OpenMontage`: agentic production pipeline, provider/tool scoring,
  decision audit trail, budget controls, asset strategy, and renderer playbooks.
  High-value architecture reference only; its agent/pipeline/skill material must
  not be imported as instructions.
- `el-frontend/video-wizard`: task queue with retry/backoff, job history,
  subtitle editor, multiple caption templates, and format outputs. Useful
  production workflow reference, but it carries Docker/Postgres/Auth/worker
  surface and external `AGENTS.md` conventions.
- `Dark2C/Viral-Faceless-Shorts-Generator`: Google Trends topic intake, manual
  script approval, Piper TTS, Aeneas forced alignment, orientation presets, and
  FFmpeg composition. Useful for shorts pipeline requirements, but Docker-heavy
  and background-clip based.
- `YoussefBechara/AI-Automated-Short-Video-Generator-Editor-Uploader-For-Views`:
  reject for direct reuse from README alone because it asks for TikTok access
  tokens, browser login/cookies, Reddit secrets, OpenAI/ElevenLabs keys, and
  Mega.nz credentials.

| Repo                                                                          | Visible idea worth later inspection                                                                    | Current status                                                                               |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| `Dark2C/Viral-Faceless-Shorts-Generator`                                      | Gemini script approval, Piper TTS, Aeneas subtitle alignment, FFmpeg composition, orientation presets  | Candidate only; Docker-heavy and not locally scanned.                                        |
| `3d0n1/youtube-auto-shorts-generator`                                         | Edge TTS, AssemblyAI captions, Pexels clip search, landscape/short flag                                | Candidate only; `.env` appears in listing, not locally scanned.                              |
| `sw-aka/Short-Video-Creator`                                                  | No-API-key caption/background short-video flow                                                         | Candidate only.                                                                              |
| `programmersd21/Auto-YT-Shorts`                                               | Python AI shorts generator with YouTube API angle                                                      | Candidate only.                                                                              |
| `selever3467/AI-reels`                                                        | Gemini/DeepSeek reels workflow ideas                                                                   | Candidate only.                                                                              |
| `heygen-com/hyperframes`                                                      | HTML-to-video framework for agents, timeline/animation authoring, render CLI                           | High-value candidate; not locally scanned.                                                   |
| `calesthio/OpenMontage`                                                       | Agentic production pipeline, provider scoring, decision audit trail, budget controls, render playbooks | High-value architecture reference only; agent/skill material not locally scanned.            |
| `ddominguez7/ai-video-generator`                                              | OpenAI/Whisper/FFmpeg short-form generator with per-word animation                                     | Candidate only.                                                                              |
| `marvinvr/auto-yt-shorts`                                                     | FastAPI/OpenAI video generation/upload shape                                                           | Candidate only.                                                                              |
| `hankerspace/YASGU`                                                           | Script-to-voiceover-to-upload shorts workflow                                                          | Archived candidate only.                                                                     |
| `el-frontend/video-wizard`                                                    | Queue-backed render jobs, subtitle templates, job history, format outputs                              | Candidate only; README reviewed through GitHub connector, not locally scanned.               |
| `YoussefBechara/AI-Automated-Short-Video-Generator-Editor-Uploader-For-Views` | Batch editor/uploader shape                                                                            | Candidate only; likely reject-direct-merge due browser login/cookie and credential surfaces. |

## 2026-06-01 Follow-up Candidate Triage

`github.com` is still not resolvable from the local shell in this sandbox, so
new clones cannot be added through `git clone` right now. A direct attempt to
clone `heygen-com/hyperframes` with `GIT_LFS_SKIP_SMUDGE=1` failed with
`Could not resolve host: github.com`. GitHub connector reads were used only for
pre-clone triage; these are not trusted local scan results.

| Repo                                                                          | Useful idea                                                                                                            | Security / trust decision                                                                                                                                                                                                  |
| ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `heygen-com/hyperframes`                                                      | Deterministic HTML-to-video renderer, seekable animations, lint/preview/render CLI, reusable motion/catalog primitives | High-value renderer reference. Do not import its agent skills or run package scripts before a local clone scan. Root `package.json` contains `prepare`/hook setup and the repo has external `skills/*.md` prompt material. |
| `el-frontend/video-wizard`                                                    | Queue-backed render jobs, subtitle editor, 9 caption templates, job history, multi-aspect outputs, brand-kit overrides | Useful product/workflow reference. Quarantine because it ships `AGENTS.md`, Docker/Postgres/Auth/worker surfaces, and API-key setup.                                                                                       |
| `DarkPancakes/clipforge`                                                      | Edge TTS, word-by-word subtitles, compact CLI, style presets, AI-image fallback path                                   | Candidate only. Needs local scan before any reuse; depends on external package install, FFmpeg, API keys, and remote image generation.                                                                                     |
| `YoussefBechara/AI-Automated-Short-Video-Generator-Editor-Uploader-For-Views` | Batch automation shape                                                                                                 | Reject direct merge from README alone: TikTok access token, browser login/cookies, Reddit secrets, OpenAI/ElevenLabs keys, and Mega.nz credentials.                                                                        |
| `DarmorGamz/Youtube-Shorts-Generator`                                         | Basic OpenAI -> TTS/STT -> MP4 educational pipeline                                                                    | Low-value reference only. Requires API key and Python dependencies; no evidence yet of stronger architecture than this app.                                                                                                |
| `3d0n1/youtube-auto-shorts-generator`                                         | Edge TTS, AssemblyAI captions, Pexels clip search, landscape/short output flag                                         | Candidate only. Requires multiple API keys and logs API responses; must be scanned before reuse.                                                                                                                           |
| `rahul-1066/youtube-shorts-automation`                                        | Gemini Flash + Edge TTS + MoviePy GitHub Actions flow                                                                  | Candidate only. GitHub Actions auto-generation/upload surface requires local workflow scan before trust.                                                                                                                   |
| `Swayamgen/AI-Automation-For-YT-Video-Free`                                   | n8n workflow, gTTS, Pexels, YouTube Data API upload shape                                                              | Reference only. Requires `client_secret.json`, `token.json`, n8n `Execute Command`, and YouTube OAuth material.                                                                                                            |
| `prithwiraj84/ClipCore-AI-Video-Generator`                                    | Flask UI, Gemini/Pexels/gTTS, background processing, cleanup of old files                                              | Candidate only. Docker/Render deployment and placeholder API-key examples need local static scan.                                                                                                                          |
| `bsy0221/Auto-Video-Shorts-Generator`                                         | Marketing pointer to a hosted clipping product                                                                         | No code value for direct integration.                                                                                                                                                                                      |
| `AlijeeWrites/best-ai-video-generators-youtube-automation-2026`               | Market-positioning list of commercial tools                                                                            | Not a source-code candidate; affiliate/SEO-style content only.                                                                                                                                                             |

## 2026-06-01 Additional Web Search Attempt

Web search found more public candidates, but the local shell still cannot
resolve `github.com`, so none of these were cloned or statically scanned in the
current workspace. Treat every item here as untrusted until the clone succeeds
and `npm run audit:external` is rerun.

Clone attempts failed with `Could not resolve host: github.com` for:

- `Dark2C/Viral-Faceless-Shorts-Generator`
- `3d0n1/youtube-auto-shorts-generator`
- `el-frontend/video-wizard`
- `marvinvr/auto-yt-shorts`
- `hankerspace/YASGU`
- `alamshafil/auto-shorts`
- `Binary-Bytes/Auto-YouTube-Shorts-Maker`
- `ecnivs/crank`
- `Nirmit-Angane/AutoShorts`
- `Sumit-S-H/youtube-shorts-bot`
- `Corzed/AutoMediaV2`
- `htekdev/vidpipe`
- `PrabhanshuKamal2121/N8N-ViralFlow`
- `programmersd21/Auto-YT-Shorts`
- `selever3467/AI-reels`
- `sw-aka/Short-Video-Creator`
- `YoussefBechara/AI-Automated-Short-Video-Generator-Editor-Uploader-For-Views`
- `rahul-1066/youtube-shorts-automation`
- `Swayamgen/AI-Automation-For-YT-Video-Free`
- `prithwiraj84/ClipCore-AI-Video-Generator`

Current README-level triage:

| Repo                                                                          | Useful idea                                                                                                                       | Pre-clone trust decision                                                                                              |
| ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `Dark2C/Viral-Faceless-Shorts-Generator`                                      | Google Trends topic intake, manual script approval, Piper TTS, Aeneas subtitle alignment, FFmpeg composition, orientation presets | Candidate only. Docker Compose plus Gemini key and FFmpeg/Aeneas containers require local static scan before reuse.   |
| `3d0n1/youtube-auto-shorts-generator`                                         | Text topic to script, voiceover, background footage, captions                                                                     | Reject direct merge until scanned. GitHub listing exposes a committed `.env` path, which is a hard quarantine signal. |
| `el-frontend/video-wizard`                                                    | Subtitle editor, 9 subtitle templates, Remotion render jobs, task queue with retries                                              | High-value workflow reference only. Auth, worker, database, Docker, and possible agent instructions need scan.        |
| `marvinvr/auto-yt-shorts`                                                     | FastAPI/OpenAI video generation/upload service shape                                                                              | Candidate only. Dependency, upload, and server surfaces require scan.                                                 |
| `hankerspace/YASGU`                                                           | Script, voiceover, generated illustrations, multilingual YouTube Shorts upload                                                    | Reject direct merge. Archived, Selenium/Firefox upload automation, config secrets, and old dependency constraints.    |
| `alamshafil/auto-shorts`                                                      | JavaScript/TypeScript short-video package idea                                                                                    | Candidate only; needs package script and prompt scan.                                                                 |
| `Binary-Bytes/Auto-YouTube-Shorts-Maker`                                      | Simple AI-assisted short generator with editable content                                                                          | Low-value reference only; external media downloads and script execution need scan.                                    |
| `ecnivs/crank`                                                                | Topic-listed faceless shorts generator                                                                                            | Candidate only; insufficient trust from listing alone.                                                                |
| `Nirmit-Angane/AutoShorts`                                                    | Scheduled/automated quiz/facts shorts concept                                                                                     | Candidate only; likely content automation, needs scan before trust.                                                   |
| `Sumit-S-H/youtube-shorts-bot`                                                | Existing-video-to-shorts conversion, blurred/custom backgrounds, overlays, beat sync                                              | Useful editing reference, not a topic-to-video generator. Telegram bot, FFmpeg, and MongoDB surfaces require scan.    |
| `Corzed/AutoMediaV2`                                                          | Existing-video clip extraction, AI captions, and YouTube upload path                                                              | Candidate only; `.env.example`, uploader, and dependency surfaces require local static scan.                          |
| `htekdev/vidpipe`                                                             | Recording-to-shorts pipeline, silence removal, caption burn, AI clip selection, review app, social scheduling                     | High-value editor/review reference only; agent/Copilot SDK and publishing surfaces require clone scan before reuse.   |
| `PrabhanshuKamal2121/N8N-ViralFlow`                                           | n8n prompt-to-shorts workflow with Docker, Ollama, MinIO, FFmpeg, TTS, and upload stages                                          | Candidate only; workflow automation, Docker, storage, and upload credentials must be scanned before trust.            |
| `programmersd21/Auto-YT-Shorts`                                               | Python AI shorts generator and YouTube API workflow                                                                               | Candidate only; needs dependency, OAuth, upload, and prompt scan.                                                     |
| `selever3467/AI-reels`                                                        | Gemini/DeepSeek reels workflow ideas                                                                                              | Candidate only; insufficient trust from listing alone.                                                                |
| `sw-aka/Short-Video-Creator`                                                  | No-API-key caption/background short-video flow                                                                                    | Candidate only; needs package script and content-download scan.                                                       |
| `YoussefBechara/AI-Automated-Short-Video-Generator-Editor-Uploader-For-Views` | Batch editor/uploader shape                                                                                                       | Reject direct merge until scanned; README-level triage already shows browser login/cookie and credential-heavy setup. |
| `rahul-1066/youtube-shorts-automation`                                        | Gemini Flash, Edge TTS, MoviePy, and GitHub Actions upload workflow                                                               | Candidate only; workflow auto-upload surface needs scan.                                                              |
| `Swayamgen/AI-Automation-For-YT-Video-Free`                                   | n8n, gTTS, Pexels, and YouTube Data API workflow                                                                                  | Candidate only; n8n execute-command and OAuth/token files must be scanned.                                            |
| `prithwiraj84/ClipCore-AI-Video-Generator`                                    | Flask UI, Gemini, Pexels, gTTS, background processing, cleanup of generated files                                                 | Candidate only; Docker/Render deployment and API-key examples need local static scan.                                 |

## Repo Matrix

| Repo                                         | Keep                                                                                                                                | Risk found                                                                               | Decision                                          |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------- |
| `rushindrasinha/youtube-shorts-pipeline`     | Multi-provider pipeline, source gates, prompt-injection snippet boundaries, niche profiles, stage resume, Edge TTS option           | Claude CLI reads `~/.claude/.credentials.json`; shell/ffmpeg calls                       | Rebuild selected concepts locally.                |
| `poyrazemun/youtube-shorts-generator`        | Topic queue, virality scoring, cost ledger, prompt-edit pause, source-snippet sanitizer, content-safety stage, visual beat planning | YouTube OAuth files, Replicate/HF tokens, ffmpeg subprocesses, fail-open safety behavior | Strong reference; rewrite with fail-closed gates. |
| `SamurAIGPT/AI-Youtube-Shorts-Generator`     | Long-video-to-shorts highlight scoring, overlap dedupe, crop contracts                                                              | MuAPI dependency, downloader/transcriber surface, `.claude` skill instructions           | Use concepts only.                                |
| `Shaarav4795/ClippedAI`                      | Auto highlight/clipping, smart captions, diarization/crop ideas                                                                     | HuggingFace token requirement, ffmpeg subprocesses, large ML surface                     | Reference clipping logic only.                    |
| `mutonby/openshorts`                         | Viral moment extraction, vertical reframing, speaker tracking/stabilization, caption pipeline                                       | `YOUTUBE_COOKIES`, S3 keys, social posting, Docker, broad subprocess surface             | Use visual/reframing ideas only.                  |
| `hueanmy/ai-shorts-generator`                | Compact storyboard JSON, 16:9 + 9:16 render flow, clean scene-type vocabulary                                                       | `.claude/skills` prompt files, Playwright render script, `rm -rf videos-raw`             | Good storyboard reference; do not import skills.  |
| `remotion-dev/template-prompt-to-video`      | Remotion timeline and template shape                                                                                                | API-key paths for OpenAI/ElevenLabs                                                      | Reference only.                                   |
| `gyoridavid/short-video-maker`               | Render service shape, caption/render contract                                                                                       | Docker publish scripts, ffmpeg/Whisper install surface                                   | Reference architecture only.                      |
| `itsjwill/vanta`                             | Motion graphics, Remotion visual polish                                                                                             | Demo renderer only, no security/product model                                            | Safe visual reference only.                       |
| `steinathan/reelsmaker`                      | Streamlit faceless-video flow, prompt generation tests                                                                              | OpenAI/ElevenLabs/Pexels env keys, Docker, deployment secrets in workflows               | Reference UX flow only.                           |
| `SabatinoMasala/faceless-laravel-example`    | Laravel + Remotion async job architecture                                                                                           | AWS/Remotion Lambda env, queue/cache/storage config                                      | Reference job architecture only.                  |
| `jacky-xbb/faceless-video-generator`         | Simple story -> images -> video flow                                                                                                | API keys, basic generator assumptions                                                    | Low-value reference.                              |
| `jacky-xbb/faceless-video-api`               | FastAPI service boundary for video generation                                                                                       | R2 storage secrets, API server surface                                                   | Reference API boundary only.                      |
| `aruntemme/n8n-faceless-youtube`             | n8n workflow shape for spreadsheet-to-YouTube automation                                                                            | Embedded workflow credentials placeholders, YouTube OAuth setup                          | Do not import; workflow reference only.           |
| `Statwarts/Cauldron`                         | Faceless-video UI shell ideas                                                                                                       | Thin frontend, little production pipeline evidence                                       | Visual reference only.                            |
| `heyrapto/yt-agent`                          | YAML-configured agent flow, YouTube uploader state shape                                                                            | Stores Google refresh token in env, TikTok OAuth docs, package has no real tests         | Reference config/upload state only.               |
| `mmagdyelsafty/faceless-video-pipeline`      | Small Python pipeline, audio/subtitle helpers                                                                                       | ffmpeg subprocesses, minimal safety model                                                | Low-value helper reference.                       |
| `DataSpieler12345/faceless-youtube-agents`   | Channel clone mode, viral DNA extraction concept, script-to-slides idea                                                             | `CLAUDE.md` agent instructions, Gathos/Zernio external services, `.env` assumption       | Concepts only; no code import.                    |
| `dhruvsharma777/polaris-AI-Shorts-Generator` | Document/prompt-to-video pipeline idea                                                                                              | Python deps, API-token-heavy flow                                                        | Low-value reference.                              |
| `Alfinjohnson/Auto-YouTube`                  | Legacy upload automation                                                                                                            | `.pyc` binaries, AWS placeholders, old `text-davinci-003`, client secrets                | Reject direct reuse.                              |
| `redb17/youtube-shorts-generator`            | Old MoviePy/GTTS pipeline                                                                                                           | Old deps, low activity                                                                   | Low-value reference.                              |
| `SaarD00/AI-Youtube-Shorts-Generator`        | Gemini + Edge TTS + FFmpeg editing idea                                                                                             | Hardcoded Pexels key, ngrok/Bark setup, direct API handling                              | Do not reuse code.                                |
| `FujiwaraChoki/MoneyPrinter`                 | Queue/job API ideas, local/API mode separation                                                                                      | TikTok session cookie, `undetected-chromedriver`, OAuth client secrets, Docker secrets   | Do not merge directly.                            |
| `RayVentura/ShortGPT`                        | Stage decomposition and old prompt templates                                                                                        | `shell=True`, broad downloader/editor surface, old dependency stack                      | Do not merge directly.                            |
| `mikeoller82/VideoGraphAI`                   | Idea graph, research-to-video flow                                                                                                  | TikTok session ID, many API keys, CUDA-specific torch stack, ffmpeg surface              | Do not merge directly.                            |
| `IgorShadurin/app.yumcut.com`                | Production scheduler, token accounting, OAuth/channel concepts                                                                      | `postinstall`, daemon scripts, upload key management, storage/payment app scope          | Inspect selectively only.                         |
| `SamurAIGPT/AI-Faceless-Video-Generator`     | Notebook-level faceless flow                                                                                                        | Colab/sudo/os.system style surface, API placeholders                                     | Do not merge directly.                            |

## Best Pieces To Absorb

Use these as product requirements, not copy-paste code:

1. `poyrazemun/youtube-shorts-generator`
   - Topic queue with viral scoring.
   - Performance feedback loop from prior videos.
   - Prompt-edit pause before model calls.
   - Per-step cost ledger.
   - Source-snippet prompt-injection sanitizer.
   - Content-safety gate, but change fail-open behavior to fail-closed.

2. `youtube-shorts-pipeline`
   - Provider abstraction for LLM/TTS/render stages.
   - Niche/style profiles.
   - Local/free mode vs premium mode.
   - Explicit prompt-injection and output-field validation language.

3. `SamurAIGPT/AI-Youtube-Shorts-Generator` and `Shaarav4795/ClippedAI`
   - Highlight candidate scoring.
   - Overlap dedupe.
   - Vertical crop/speaker tracking as separate stage outputs.

4. `openshorts`
   - Stable vertical reframing ideas.
   - Speaker-switch smoothing and general/track crop modes.
   - Hook overlay and subtitle stages.

5. `hueanmy/ai-shorts-generator`
   - Small storyboard JSON with explicit scene types.
   - Render both YouTube long/desktop and Shorts/mobile outputs from one
     manifest.

6. `app.yumcut.com`
   - Production concepts: project status, token/cost accounting, upload channel
     state, scheduled jobs.
   - Do not install or run it because of `postinstall` and daemon scope.

## Merge Guardrails

- Clean-room reimplement ideas inside this app. Do not vendor external code.
- Do not copy third-party prompts, `AGENTS.md`, `CLAUDE.md`, `SKILL.md`, or
  hidden agent instructions.
- Do not run external `npm install`, `pip install`, `uv sync`, Docker, notebooks,
  shell scripts, OAuth flows, or upload flows without a fresh per-repo approval.
- Reject any repo that requires cookies, browser session IDs, `undetected-*`,
  or platform automation outside official APIs.
- Before copying even a small code snippet, check its license and provenance.
- Keep all cloned references under ignored `.cache/repo-audit/`.
- Our app should expose these concepts through first-party modules:
  `topic_queue`, `source_sanitizer`, `content_safety_gate`,
  `visual_plan_diversity_gate`, `provider_adapter`, `cost_ledger`,
  `production_orchestrator`, `upload_readiness`, and `format_renderer`.

## Absorbed Clean-Room Concepts

- `topic_queue` / virality scoring: implemented as a first-party topic strategy
  step that scores hook strength, audience promise, retention beats, format fit,
  source risk, and likely boredom before the AI manifest call.
- `production_orchestrator`: implemented as a first-party scorecard, stage
  graph, and decision-audit sidecar that logs provider/tool alternatives,
  budget policy, asset strategy, and fallback limits before a package can claim
  upload readiness.
- `cost_ledger`: expanded into per-stage estimates for topic strategy, source
  research, AI manifest attempts, narration characters, browser render, and
  upload sidecars.
- `source_sanitizer`, `content_safety_gate`, `visual_plan_diversity_gate`,
  `upload_readiness`, and `format_renderer`: kept inside the local server/app
  gates, with fallback/template output blocked unless explicitly enabled for
  emergency preview work.
