#!/usr/bin/env node

import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { access, readFile, stat } from "node:fs/promises";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { candidateMatchesFilters, packageFilters, summarizeMetadataCandidate } from "./package_intake.mjs";
import { serverSourceIdentity } from "./server_identity.mjs";
import { requiredManifestContractVersion, requiredTtsAudioProofVersion } from "./upload_package_contract.mjs";
import { verifyUploadPackageFiles } from "./verify_upload_package.mjs";
import { validateUploadReceipt, validateUploadReceiptPackageHashes } from "./youtube_private_upload.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const expectedServerIdentity = serverSourceIdentity({
  rootDir: root,
  contractVersion: requiredManifestContractVersion,
});
loadDotEnv();

function parseArgs(argv = []) {
  const args = {
    strict: false,
    serverUrl: process.env.AI_VIDEO_SERVER_URL || "http://127.0.0.1:5173",
    requireBrowserRender: true,
    requireUploadTts: true,
    allowPreviewPackages: false,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const item = argv[index];
    if (item === "--strict") {
      args.strict = true;
    } else if (item === "--live-manifest") {
      args.liveManifest = true;
    } else if (item === "--live-tts") {
      args.liveTts = true;
    } else if (item === "--live-youtube-auth") {
      args.liveYoutubeAuth = true;
    } else if (item === "--allow-preview-packages") {
      args.allowPreviewPackages = true;
    } else if (item.startsWith("--") && item.includes("=")) {
      const [key, ...valueParts] = item.slice(2).split("=");
      assignArg(args, key, valueParts.join("="));
    } else if (item.startsWith("--")) {
      const key = item.slice(2);
      const next = argv[index + 1];
      if (!next || next.startsWith("--")) {
        assignArg(args, key, true);
      } else {
        assignArg(args, key, next);
        index += 1;
      }
    }
  }
  if (args.allowPreviewPackages) {
    args.requireBrowserRender = false;
    args.requireUploadTts = false;
  }
  return args;
}

function assignArg(args, key, value) {
  const normalized =
    key === "server-url"
      ? "serverUrl"
      : key === "require-browser-render"
        ? "requireBrowserRender"
        : key === "require-upload-tts"
          ? "requireUploadTts"
          : key === "allow-preview-packages"
            ? "allowPreviewPackages"
            : key;
  if (
    normalized === "requireBrowserRender" ||
    normalized === "requireUploadTts" ||
    normalized === "allowPreviewPackages"
  ) {
    args[normalized] = value !== "false";
  } else {
    args[normalized] = value;
  }
}

function loadDotEnv() {
  const envPath = path.join(root, ".env");
  if (!existsSync(envPath)) return;

  const lines = readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;
    const [rawKey, ...rawValue] = trimmed.split("=");
    const key = rawKey.trim();
    const value = rawValue
      .join("=")
      .trim()
      .replace(/^["']|["']$/g, "");
    if (key && process.env[key] === undefined) process.env[key] = value;
  }
}

function hasEnv(...keys) {
  return keys.some((key) => Boolean(process.env[key]));
}

function gate(id, label, status, detail, extra = {}) {
  return { id, label, status, detail, ...extra };
}

function clipIssue(value, max = 700) {
  const text = String(value || "")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > max ? `${text.slice(0, max)}...` : text;
}

function runNodeScript(scriptPath, args = []) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [scriptPath, ...args], {
      cwd: root,
      env: process.env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", (error) => {
      resolve({ ok: false, code: null, stdout, stderr: String(error.message || error) });
    });
    child.on("close", (code) => {
      resolve({ ok: code === 0, code, stdout, stderr });
    });
  });
}

function parseJsonOutput(text) {
  const trimmed = String(text || "").trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed);
  } catch {}
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  try {
    return JSON.parse(trimmed.slice(start, end + 1));
  } catch {
    return null;
  }
}

function tcpProbe(url) {
  return new Promise((resolve) => {
    let parsed;
    try {
      parsed = new URL(url);
    } catch (error) {
      resolve({ reachable: false, error: `invalid URL: ${error.message}` });
      return;
    }
    const host = parsed.hostname.replace(/^\[|\]$/g, "");
    const port = Number(parsed.port || (parsed.protocol === "https:" ? 443 : 80));
    const socket = net.createConnection({ host, port });
    const done = (payload) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve({ host, port, ...payload });
    };
    socket.setTimeout(1500);
    socket.once("connect", () => done({ reachable: true }));
    socket.once("timeout", () => done({ reachable: false, error: "tcp timeout" }));
    socket.once("error", (error) => done({ reachable: false, error: error.code || error.message }));
  });
}

async function oauthManifestStatus({ liveManifest = false } = {}) {
  if (liveManifest) {
    const liveResult = await runNodeScript(path.join(root, "scripts/manifest_live_smoke.mjs"), ["--no-write"]);
    const livePayload = parseJsonOutput(liveResult.stdout || liveResult.stderr);
    if (liveResult.ok && livePayload?.ok) {
      return gate(
        "ai-manifest-route",
        "AI manifest route",
        "passed",
        "Live OAuth manifest smoke returned JSON and passed the app quality gate.",
        {
          provider: "codex-oauth",
          route: livePayload.route,
          topic: livePayload.topic,
          qualityScore: livePayload.qualityScore,
          productionReadiness: livePayload.productionReadiness,
          reasoningEffort: livePayload.reasoningEffort,
        },
      );
    }
    return gate("ai-manifest-route", "AI manifest route", "blocked", "Live OAuth manifest smoke failed.", {
      issue: clipIssue(livePayload?.error || liveResult.stderr || liveResult.stdout),
      liveGenerationTested: true,
    });
  }
  const oauthRoot = process.env.OPENAI_OAUTH_ROOT || path.join(root, "../openao-oauth-access");
  const oauthPython = path.join(oauthRoot, ".venv/bin/python");
  const oauthHelper = path.join(root, "scripts/oauth_manifest.py");
  const oauthConfigured = existsSync(oauthPython) && existsSync(oauthHelper);
  const apiKeyConfigured = hasEnv("OPENAI_API_KEY");
  if (oauthConfigured) {
    return gate(
      "ai-manifest-route",
      "AI manifest route",
      "configured",
      "OpenAI OAuth manifest helper is present; live generation still requires the server endpoint to run.",
      {
        provider: "codex-oauth",
        model: process.env.OPENAI_MANIFEST_MODEL || "gpt-5.5",
        reasoningEfforts: process.env.OPENAI_MANIFEST_REASONING_EFFORTS || "medium,high,xhigh",
      },
    );
  }
  if (apiKeyConfigured) {
    return gate(
      "ai-manifest-route",
      "AI manifest route",
      "configured",
      "OPENAI_API_KEY is configured; live generation still requires the server endpoint to run.",
      {
        provider: "openai-api-key",
        model: process.env.OPENAI_MANIFEST_MODEL || "gpt-5.5",
        reasoningEfforts: process.env.OPENAI_MANIFEST_REASONING_EFFORTS || "medium,high,xhigh",
      },
    );
  }
  return gate(
    "ai-manifest-route",
    "AI manifest route",
    "blocked",
    "No OAuth manifest helper or OPENAI_API_KEY is configured, so topic-to-video generation cannot be proven.",
  );
}

function packageGenerationProofStatus(baseGate, packageGate) {
  const proof = packageGate.proofSummary?.generationProof;
  if (
    packageGate.sidecarsVerified === true &&
    packageGate.proofSummary?.renderProvenance?.mode === "browser-mediarecorder" &&
    proof?.aiManifestRoute === true &&
    proof?.noLocalFallback === true &&
    proof?.qualityPassed === true &&
    proof?.serverRuntimeBound === true
  ) {
    return gate(
      "ai-manifest-route",
      "AI manifest route",
      "passed",
      "Verified package includes generation proof from the AI manifest route, no local/template fallback, and the current server source fingerprint.",
      {
        provider: baseGate.provider || proof.route || null,
        route: proof.route || null,
        reasoningEffort: proof.reasoningEffort || null,
        sourceFingerprint: proof.sourceFingerprint || "",
      },
    );
  }
  return baseGate;
}

async function youtubeAuthStatus({ liveYoutubeAuth = false } = {}) {
  if (liveYoutubeAuth) {
    const liveResult = await runNodeScript(path.join(root, "scripts/youtube_auth_smoke.mjs"));
    const livePayload = parseJsonOutput(liveResult.stdout || liveResult.stderr);
    if (liveResult.ok && livePayload?.ok) {
      return gate(
        "youtube-private-upload-auth",
        "YouTube private upload auth",
        "passed",
        "YouTube OAuth smoke confirmed required upload and caption scopes. No video upload was attempted.",
        {
          tokenSource: livePayload.tokenSource,
          scopeCount: livePayload.scopeCount,
          requiredScopes: livePayload.requiredScopes,
          tokenInfoChecked: livePayload.tokenInfoChecked,
        },
      );
    }
    return gate(
      "youtube-private-upload-auth",
      "YouTube private upload auth",
      "blocked",
      "YouTube OAuth smoke failed.",
      {
        issue: clipIssue(livePayload?.error || liveResult.stderr || liveResult.stdout),
        liveAuthTested: true,
      },
    );
  }
  const directToken = hasEnv("YOUTUBE_ACCESS_TOKEN", "GOOGLE_YOUTUBE_ACCESS_TOKEN", "GOOGLE_ACCESS_TOKEN");
  const refreshToken =
    hasEnv("YOUTUBE_CLIENT_ID", "GOOGLE_CLIENT_ID") &&
    hasEnv("YOUTUBE_CLIENT_SECRET", "GOOGLE_CLIENT_SECRET") &&
    hasEnv("YOUTUBE_REFRESH_TOKEN", "GOOGLE_REFRESH_TOKEN");
  if (directToken || refreshToken) {
    return gate(
      "youtube-private-upload-auth",
      "YouTube private upload auth",
      "ready",
      directToken
        ? "A YouTube access token is configured; private upload can be attempted after package verification."
        : "YouTube OAuth refresh credentials are configured; private upload can refresh an access token after package verification.",
      {
        authRoute: directToken ? "access-token" : "refresh-token",
        requiredPrivacy: "private",
      },
    );
  }
  return gate(
    "youtube-private-upload-auth",
    "YouTube private upload auth",
    "blocked",
    "No YouTube upload OAuth credentials are configured. Dry-run package verification can run, but private upload cannot execute.",
  );
}

async function liveServerStatus(serverUrl) {
  const baseUrl = String(serverUrl || "").replace(/\/+$/, "");
  const statusUrl = `${baseUrl}/api/status`;
  try {
    const response = await fetch(statusUrl, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(4000),
    });
    if (!response.ok) {
      const tcp = await tcpProbe(baseUrl);
      return gate(
        "live-server-contract",
        "Live server contract",
        "blocked",
        `Status endpoint returned HTTP ${response.status}.`,
        {
          statusUrl,
          tcp,
        },
      );
    }
    const status = await response.json();
    const actual = status.manifestContractVersion || null;
    if (actual !== requiredManifestContractVersion) {
      const tcp = await tcpProbe(baseUrl);
      return gate(
        "live-server-contract",
        "Live server contract",
        "blocked",
        `Running server contract is ${actual || "missing"}, expected ${requiredManifestContractVersion}.`,
        { statusUrl, actual, expected: requiredManifestContractVersion, tcp },
      );
    }
    const actualSourceFingerprint = status.sourceFingerprint || null;
    if (!actualSourceFingerprint) {
      const tcp = await tcpProbe(baseUrl);
      return gate(
        "live-server-contract",
        "Live server contract",
        "blocked",
        "Running server is stale: /api/status does not expose sourceFingerprint.",
        {
          statusUrl,
          actualSourceFingerprint,
          expectedSourceFingerprint: expectedServerIdentity.sourceFingerprint,
          tcp,
        },
      );
    }
    if (actualSourceFingerprint !== expectedServerIdentity.sourceFingerprint) {
      const tcp = await tcpProbe(baseUrl);
      return gate(
        "live-server-contract",
        "Live server contract",
        "blocked",
        "Running server source fingerprint does not match the current worktree.",
        {
          statusUrl,
          actualSourceFingerprint,
          expectedSourceFingerprint: expectedServerIdentity.sourceFingerprint,
          actualSourceIdentityFileCount: status.sourceIdentityFileCount || null,
          expectedSourceIdentityFileCount: expectedServerIdentity.fileCount,
          tcp,
        },
      );
    }
    return gate(
      "live-server-contract",
      "Live server contract",
      "passed",
      "Live server exposes the current manifest/render contract and source fingerprint.",
      {
        statusUrl,
        manifestContractVersion: actual,
        sourceFingerprint: actualSourceFingerprint,
        sourceIdentityFileCount: status.sourceIdentityFileCount || null,
        recommendedTtsProvider: status.recommendedTtsProvider || null,
        model: status.model || null,
      },
    );
  } catch (error) {
    const tcp = await tcpProbe(baseUrl);
    return gate("live-server-contract", "Live server contract", "blocked", "Could not reach the local video server.", {
      statusUrl,
      issue: String(error.message || error),
      tcp,
      hint: tcp.reachable
        ? "TCP is open but /api/status failed. The running server may be stale or not this app."
        : "No reachable current server. Start or restart the app before browser generation.",
    });
  }
}

async function ttsStatus({ liveTts = false } = {}) {
  if (liveTts) {
    const attempts = [];
    const geminiResult = await runNodeScript(path.join(root, "scripts/gemini_tts_live_smoke.mjs"), ["--no-write"]);
    const geminiPayload = parseJsonOutput(geminiResult.stdout || geminiResult.stderr);
    attempts.push({
      provider: "gemini",
      ok: geminiResult.ok && geminiPayload?.ok === true,
      issue: geminiPayload?.error || geminiResult.stderr || geminiResult.stdout || null,
      diagnostic: geminiPayload?.diagnostic || null,
    });
    if (geminiResult.ok && geminiPayload?.ok) {
      return gate(
        "tts-upload-provider",
        "TTS upload provider",
        "passed",
        "Live Gemini TTS smoke returned measurable WAV audio.",
        {
          provider: "gemini",
          model: geminiPayload.model,
          voice: geminiPayload.voice,
          durationSeconds: geminiPayload.durationSeconds,
          bytes: geminiPayload.bytes,
          attempts,
          liveSynthesisTested: true,
        },
      );
    }

    const openaiResult = await runNodeScript(path.join(root, "scripts/openai_realtime_tts_live_smoke.mjs"), [
      "--no-write",
    ]);
    const openaiPayload = parseJsonOutput(openaiResult.stdout || openaiResult.stderr);
    attempts.push({
      provider: "openai",
      ok: openaiResult.ok && openaiPayload?.ok === true,
      issue: openaiPayload?.error || openaiResult.stderr || openaiResult.stdout || null,
    });
    if (openaiResult.ok && openaiPayload?.ok) {
      return gate(
        "tts-upload-provider",
        "TTS upload provider",
        "passed",
        "Live OpenAI OAuth Realtime TTS smoke returned measurable non-silent audio.",
        {
          provider: "openai",
          model: openaiPayload.model,
          voice: openaiPayload.voice,
          durationSeconds: openaiPayload.durationSeconds,
          bytes: openaiPayload.bytes,
          proofLevel: "live-oauth-decode",
          attempts,
          liveSynthesisTested: true,
        },
      );
    }

    return gate(
      "tts-upload-provider",
      "TTS upload provider",
      "blocked",
      "Live TTS smoke failed for Gemini and OpenAI OAuth.",
      {
        issue: attempts.map((attempt) => `${attempt.provider}: ${clipIssue(attempt.issue)}`).join(" | "),
        attempts: attempts.map((attempt) => ({
          provider: attempt.provider,
          ok: attempt.ok,
          issue: clipIssue(attempt.issue, 300),
          diagnostic: attempt.diagnostic,
        })),
        liveSynthesisTested: true,
      },
    );
  }
  const result = await runNodeScript(path.join(root, "scripts/tts_provider_audit.mjs"));
  const payload = parseJsonOutput(result.stdout);
  if (!result.ok || !payload) {
    return gate(
      "tts-upload-provider",
      "TTS upload provider",
      "blocked",
      "TTS provider audit failed or returned invalid JSON.",
      {
        issue: result.stderr || result.stdout,
      },
    );
  }
  if (payload.uploadProofProviderAvailable || payload.liveUploadProofProviderAvailable) {
    return gate(
      "tts-upload-provider",
      "TTS upload provider",
      "passed",
      `TTS audit observed decoded playable audio from ${payload.liveProofProvider || payload.recommendedProvider}.`,
      {
        recommendedProvider: payload.recommendedProvider,
        liveProofProvider: payload.liveProofProvider || payload.recommendedProvider,
        proofLevel: payload.proofLevel || "live-decode",
        providers: payload.providers,
      },
    );
  }
  if (payload.configuredUploadProviderAvailable) {
    return gate(
      "tts-upload-provider",
      "TTS upload provider",
      "configured",
      `Recommended provider is ${payload.recommendedProvider}; this is configured but not live-proven until /api/tts or the browser render package decodes audio.`,
      {
        recommendedProvider: payload.recommendedProvider,
        proofLevel: payload.proofLevel || "configured",
        providers: payload.providers,
      },
    );
  }
  return gate(
    "tts-upload-provider",
    "TTS upload provider",
    "blocked",
    "No upload-proof TTS provider is configured or playable. Browser speech is preview-only.",
    {
      recommendedProvider: payload.recommendedProvider,
      providers: payload.providers,
    },
  );
}

function packageTtsProofStatus(baseGate, packageGate) {
  const proof = packageGate.proofSummary?.tts;
  if (
    packageGate.status === "passed" &&
    proof?.provider &&
    proof.provider !== "browser" &&
    proof.proofVersion === "tts-audio-proof-v2" &&
    proof.durationSource === "decoded-audio-buffer" &&
    proof.sceneAudioCount === proof.sceneCount &&
    proof.everySceneHasDuration === true &&
    proof.everySceneAudioFitsRender === true &&
    proof.audioProofPassed === true &&
    proof.nonSilentAudioCount === proof.sceneCount &&
    proof.silentAudioCount === 0 &&
    proof.uniqueAudioFingerprintCount >= Math.min(proof.sceneCount, 3) &&
    proof.scriptIntegrityPassed === true &&
    proof.nonRepeatedAudioPassed === true &&
    proof.decodeFormatPassed === true &&
    proof.byteHashPassed === true
  ) {
    return gate(
      "tts-upload-provider",
      "TTS upload provider",
      "passed",
      `Verified package includes measured ${proof.provider} narration and decoded non-silent audio proof for every scene.`,
      {
        provider: proof.provider,
        voice: proof.voice,
        proofVersion: proof.proofVersion,
        durationSource: proof.durationSource,
        sceneAudioCount: proof.sceneAudioCount,
        sceneCount: proof.sceneCount,
        audioProofPassed: proof.audioProofPassed,
        uniqueAudioFingerprintCount: proof.uniqueAudioFingerprintCount,
        silentAudioCount: proof.silentAudioCount,
        scriptIntegrityPassed: proof.scriptIntegrityPassed,
        nonRepeatedAudioPassed: proof.nonRepeatedAudioPassed,
        decodeFormatPassed: proof.decodeFormatPassed,
        byteHashPassed: proof.byteHashPassed,
      },
    );
  }
  return baseGate;
}

function packageSourceFreshnessStatus(packageGate) {
  const proof = packageGate.proofSummary?.sourceFreshness;
  if (!proof) {
    return gate(
      "source-freshness-proof",
      "Source freshness proof",
      "pending",
      "No verified render package was provided, so source freshness could not be proven.",
    );
  }
  if (
    packageGate.status === "passed" &&
    proof.passed === true &&
    proof.sourceCount > 0 &&
    proof.unverifiedCount === 0 &&
    proof.staleCount === 0 &&
    (proof.strictCurrent !== true || (proof.checkedCount === proof.sourceCount && proof.uncheckedCount === 0))
  ) {
    return gate(
      "source-freshness-proof",
      "Source freshness proof",
      "passed",
      proof.strictCurrent === true
        ? "Verified current/news package preserves checkedAt source freshness proof across metadata, generation proof, and source audit."
        : "Verified package preserves source freshness status across metadata, generation proof, and source audit.",
      proof,
    );
  }
  return gate(
    "source-freshness-proof",
    "Source freshness proof",
    "blocked",
    "Render package is missing complete source freshness proof.",
    proof,
  );
}

function objectiveAuditProofSummary(metadata = {}) {
  const audit = metadata.objectiveAudit || {};
  const requirements = Array.isArray(audit.requirements) ? audit.requirements : [];
  const statusById = Object.fromEntries(requirements.map((item) => [item.id, item.status]));
  const requiredPackagePassed = [
    "clean_room_fusion",
    "topic_to_ai_manifest",
    "source_accuracy",
    "script_caption_claim_sync",
    "tts_integrity",
    "visual_render_integrity",
    "provider_decision_audit",
    "format_packaging_feedback",
  ].every((id) => statusById[id] === "passed");
  const conservativeBeforeUpload =
    audit.complete === false &&
    statusById.upload_package === "pending" &&
    statusById.private_youtube_upload !== "passed" &&
    statusById.public_release_control !== "passed";
  return {
    contractVersion: audit.contractVersion || null,
    complete: audit.complete === true,
    requirementCount: requirements.length,
    passedCount: Number(audit.passedCount) || 0,
    pendingCount: Number(audit.pendingCount) || 0,
    missingCount: Number(audit.missingCount) || 0,
    statuses: statusById,
    requiredPackagePassed,
    conservativeBeforeUpload,
  };
}

function decisionAuditProofSummary(metadata = {}) {
  const audit = metadata.decisionAudit || {};
  const choices = Array.isArray(audit.choices) ? audit.choices : [];
  const choiceIds = choices.map((choice) => choice.id).filter(Boolean);
  const requiredChoiceIds = [
    "format",
    "style-mode",
    "source-set",
    "manifest-route",
    "visual-grammar",
    "asset-strategy",
    "tts-provider",
    "caption-aligner",
    "render-path",
    "upload-path",
  ];
  const requiredChoicesPresent = requiredChoiceIds.every((id) => choiceIds.includes(id));
  return {
    contractVersion: audit.contractVersion || null,
    filename: audit.filename || "",
    cleanRoomOnly: audit.cleanRoomOnly === true,
    reviewOnlyFallbacks: audit.reviewOnlyFallbacks === true,
    choiceCount: choices.length,
    requiredChoicesPresent,
    missingChoiceIds: requiredChoiceIds.filter((id) => !choiceIds.includes(id)),
    dimensionWeightTotal: Number(audit.dimensionWeightTotal) || 0,
    orchestratorCleanRoom: audit.orchestrator?.cleanRoomOnly === true,
    decisionTrailRequired: audit.orchestrator?.decisionTrailRequired === true,
    alternativesRequired: audit.orchestrator?.alternativesRequired === true,
    defaultRenderer: audit.orchestrator?.assetStrategy?.defaultRenderer || "",
    rejectedFallbackCount: Array.isArray(audit.rejectedFallbacks) ? audit.rejectedFallbacks.length : 0,
    checks: audit.checks || {},
  };
}

function packageDecisionAuditStatus(packageGate) {
  const proof = packageGate.proofSummary?.decisionAudit;
  if (!proof) {
    return gate(
      "decision-audit-integrity",
      "Decision audit integrity",
      packageGate.status === "blocked" ? "blocked" : "pending",
      packageGate.status === "blocked"
        ? "Render package failed before decision-audit proof could be trusted."
        : "No verified render package was provided, so decision-audit proof could not be inspected.",
    );
  }
  const checks = proof.checks || {};
  const passed =
    packageGate.status === "passed" &&
    proof.contractVersion === requiredManifestContractVersion &&
    proof.cleanRoomOnly === true &&
    proof.reviewOnlyFallbacks === true &&
    proof.requiredChoicesPresent === true &&
    proof.dimensionWeightTotal === 100 &&
    proof.orchestratorCleanRoom === true &&
    proof.decisionTrailRequired === true &&
    proof.alternativesRequired === true &&
    proof.defaultRenderer === "first-party HTML/CSS/canvas scenes" &&
    proof.rejectedFallbackCount >= 3 &&
    checks.scorecardComplete === true &&
    checks.alternativesLogged === true &&
    checks.fallbacksReviewOnly === true &&
    checks.sourceTruthProtected === true &&
    checks.uploadRemainsPrivate === true &&
    checks.renderPathMeasured === true &&
    checks.ttsMeasured === true &&
    checks.visualPolicyPresent === true;
  return gate(
    "decision-audit-integrity",
    "Decision audit integrity",
    passed ? "passed" : "blocked",
    passed
      ? "Package decision-audit JSON proves provider, style, source, asset, TTS, caption, render, upload, alternatives, and rejected fallback choices."
      : "Package decision-audit JSON is missing required provider decision proof.",
    proof,
  );
}

function packageObjectiveAuditStatus(packageGate) {
  const proof = packageGate.proofSummary?.objectiveAudit;
  if (!proof) {
    return gate(
      "objective-audit-integrity",
      "Objective audit integrity",
      packageGate.status === "blocked" ? "blocked" : "pending",
      packageGate.status === "blocked"
        ? "Render package failed before objective-audit proof could be trusted."
        : "No verified render package was provided, so objective-audit proof could not be inspected.",
    );
  }
  const passed =
    packageGate.status === "passed" &&
    proof.contractVersion === requiredManifestContractVersion &&
    proof.requiredPackagePassed === true &&
    proof.conservativeBeforeUpload === true;
  return gate(
    "objective-audit-integrity",
    "Objective audit integrity",
    passed ? "passed" : "blocked",
    passed
      ? "Package objective-audit JSON proves package-level requirements and keeps real upload/public release unproven."
      : "Package objective-audit JSON is missing required conservative proof states.",
    proof,
  );
}

async function fileExists(filePath) {
  if (!filePath) return false;
  try {
    await access(path.resolve(filePath));
    return true;
  } catch {
    return false;
  }
}

async function renderPackageStatus(args) {
  if (!args.metadata) {
    return gate(
      "browser-render-package",
      "Browser render package",
      "pending",
      "No metadata package was provided. Pass --metadata path/to/video-metadata.json after browser render download.",
    );
  }
  if (!(await fileExists(args.metadata))) {
    return gate("browser-render-package", "Browser render package", "blocked", "Metadata file does not exist.", {
      metadataPath: path.resolve(args.metadata),
    });
  }
  try {
    const metadataPath = path.resolve(args.metadata);
    const metadata = JSON.parse(await readFile(metadataPath, "utf8"));
    const filters = packageFilters(args);
    const contentFilters = {
      ...filters,
      requireBrowserRender: false,
      requireUploadTts: false,
      "require-browser-render": false,
      "require-upload-tts": false,
    };
    const metadataStat = (await stat(metadataPath).catch(() => null)) || { mtimeMs: 0 };
    const metadataCandidate = summarizeMetadataCandidate(metadata, metadataPath, metadataStat);
    if (!candidateMatchesFilters(metadataCandidate, contentFilters)) {
      return gate(
        "browser-render-package",
        "Browser render package",
        "blocked",
        "Metadata package does not match the requested topic/style/format filters.",
        {
          metadataPath,
          productionProof: false,
          filters,
          candidate: metadataCandidate,
          issues: ["metadata package topic/style/format filter mismatch"],
        },
      );
    }
    const verification = await verifyUploadPackageFiles({
      metadata,
      metadataPath,
      videoPath: args.video ? path.resolve(args.video) : undefined,
      vttPath: args.vtt ? path.resolve(args.vtt) : undefined,
      thumbnailPath: args.thumbnail ? path.resolve(args.thumbnail) : undefined,
    });
    if (verification.ok) {
      const scenes = Array.isArray(metadata.scenes) ? metadata.scenes : [];
      const renderProofChecks = metadata.renderProof?.checks || {};
      const generationChecks = metadata.generationProof?.checks || {};
      const sourceFreshness = metadata.sourceFreshness || {};
      const captionAlignment = metadata.captionAlignment || {};
      const audioProofSummary = metadata.tts?.audioProofSummary || {};
      const visualFrameProof = metadata.render?.visualFrameProof || {};
      const visualTreatmentProof = metadata.visualTreatmentProof || {};
      const objectiveAudit = objectiveAuditProofSummary(metadata);
      const decisionAudit = decisionAuditProofSummary(metadata);
      const renderProvenance = metadata.render?.provenance || {};
      const proofSummary = {
        generationProof: {
          route: metadata.generationProof?.route || null,
          aiManifestRoute: generationChecks.aiManifestRoute === true,
          noLocalFallback: generationChecks.noLocalFallback === true,
          qualityPassed: generationChecks.qualityPassed === true,
          serverRuntimeBound: generationChecks.serverRuntimeBound === true,
          sourceFingerprint: metadata.serverRuntime?.sourceFingerprint || "",
          reasoningEffort: metadata.generationProof?.manifestQuality?.reasoningEffort || null,
        },
        productionJob: {
          id: metadata.productionJob?.id || "",
          contractVersion: metadata.productionJob?.contractVersion || "",
          renderUrl: metadata.productionJob?.renderUrl || "",
          checkedAt: metadata.productionJobCheckedAt || "",
          requestJobId: metadata.generationProof?.request?.productionJobId || "",
          requestJobHash: metadata.generationProof?.request?.productionJobHash || "",
          bodyBound:
            JSON.stringify(metadata.generationProof?.productionJob || {}) ===
            JSON.stringify(metadata.productionJob || {}),
          checkedAtBound: metadata.generationProof?.productionJobCheckedAt === metadata.productionJobCheckedAt,
          expectedPackageFilters: metadata.productionJob?.expectedPackageFilters || {},
        },
        tts: {
          provider: metadata.tts?.provider || "",
          voice: metadata.tts?.voice || "",
          proofVersion: audioProofSummary.proofVersion || "",
          durationSource: audioProofSummary.durationSource || "",
          sceneAudioCount: Number(metadata.tts?.sceneAudioCount) || 0,
          sceneCount: scenes.length,
          everySceneHasDuration: renderProofChecks.everySceneHasTtsDuration === true,
          everySceneAudioFitsRender: renderProofChecks.everySceneAudioFitsRender === true,
          audioProofPassed: audioProofSummary.passed === true,
          sceneAudioProofCount: Number(audioProofSummary.sceneAudioProofCount) || 0,
          nonSilentAudioCount: Number(audioProofSummary.nonSilentAudioCount) || 0,
          silentAudioCount: Number(audioProofSummary.silentAudioCount) || 0,
          uniqueAudioFingerprintCount: Number(audioProofSummary.uniqueAudioFingerprintCount) || 0,
          scriptIntegrityPassed: audioProofSummary.scriptIntegrityPassed === true,
          nonRepeatedAudioPassed: audioProofSummary.nonRepeatedAudioPassed === true,
          decodeFormatPassed: audioProofSummary.decodeFormatPassed === true,
          byteHashPassed: audioProofSummary.byteHashPassed === true,
        },
        captionAlignment: {
          captionAlignmentPassed: captionAlignment.passed === true,
          sceneCount: Number(captionAlignment.sceneCount) || 0,
          cueCount: Number(captionAlignment.cueCount) || 0,
          longCueCount: Number(captionAlignment.longCueCount) || 0,
          cleanRoomOnly: captionAlignment.cleanRoomOnly === true,
        },
        renderVisual: {
          visualTreatmentPassed: visualTreatmentProof.passed === true,
          treatmentCount: Number(visualTreatmentProof.treatmentCount) || 0,
          treatmentSceneCount: Number(visualTreatmentProof.sceneCount) || 0,
          nonSourceTreatmentCount: Array.isArray(visualTreatmentProof.treatments)
            ? visualTreatmentProof.treatments.filter((treatment) => treatment.layout !== "sources").length
            : 0,
          missingTreatmentCount: Number(visualTreatmentProof.missingTreatmentCount) || 0,
          genericTreatmentCount: Number(visualTreatmentProof.genericTreatmentCount) || 0,
          duplicateTreatmentCount: Number(visualTreatmentProof.duplicateTreatmentCount) || 0,
          sceneLinkedTreatmentCount: Number(visualTreatmentProof.sceneLinkedTreatmentCount) || 0,
          visualFrameProofPassed: visualFrameProof.passed === true,
          sampleCount: Number(visualFrameProof.sampleCount) || 0,
          nonBlankFrameCount: Number(visualFrameProof.nonBlankFrameCount) || 0,
          blankFrameCount: Number(visualFrameProof.blankFrameCount) || 0,
          uniqueFrameFingerprintCount: Number(visualFrameProof.uniqueFrameFingerprintCount) || 0,
        },
        renderProvenance,
        sourceFreshness: {
          passed: sourceFreshness.passed === true,
          required: sourceFreshness.required === true,
          strictCurrent: sourceFreshness.strictCurrent === true,
          sourceCount: Number(sourceFreshness.sourceCount) || 0,
          checkedCount: Number(sourceFreshness.checkedCount) || 0,
          uncheckedCount: Number(sourceFreshness.uncheckedCount) || 0,
          unverifiedCount: Number(sourceFreshness.unverifiedCount) || 0,
          staleCount: Number(sourceFreshness.staleCount) || 0,
          maxAgeMinutes: Number(sourceFreshness.maxAgeMinutes) || 0,
        },
        decisionAudit,
        objectiveAudit,
      };
      const productionIssues = [];
      if (filters.requireBrowserRender && renderProvenance.mode !== "browser-mediarecorder") {
        productionIssues.push(
          `render.provenance.mode must be browser-mediarecorder for production proof, got ${renderProvenance.mode || "missing"}`,
        );
      }
      if (filters.requireUploadTts) {
        const provider = String(metadata.tts?.provider || "").toLowerCase();
        if (audioProofSummary.passed !== true) {
          productionIssues.push("tts.audioProofSummary.passed must be true for production proof.");
        }
        if (audioProofSummary.proofVersion !== requiredTtsAudioProofVersion) {
          productionIssues.push(
            `tts.audioProofSummary.proofVersion must be ${requiredTtsAudioProofVersion} for production proof, got ${audioProofSummary.proofVersion || "missing"}.`,
          );
        }
        if (!provider || ["browser", "web-speech", "preview"].includes(provider)) {
          productionIssues.push(
            `tts.provider must be upload-capable for production proof, got ${provider || "missing"}.`,
          );
        }
      }
      if (productionIssues.length) {
        return gate(
          "browser-render-package",
          "Browser render package",
          "blocked",
          "Upload package sidecars verify, but production proof requirements are not satisfied.",
          {
            metadataPath: path.resolve(args.metadata),
            files: verification.files,
            sidecarsVerified: true,
            productionProof: false,
            issues: productionIssues,
            proofSummary,
            filters,
          },
        );
      }
      return gate(
        "browser-render-package",
        "Browser render package",
        "passed",
        "Downloaded WebM, captions, metadata, and proof sidecars passed package verification.",
        {
          metadataPath: path.resolve(args.metadata),
          files: verification.files,
          sidecarsVerified: true,
          productionProof: true,
          proofSummary,
          filters,
        },
      );
    }
    return gate("browser-render-package", "Browser render package", "blocked", "Upload package verification failed.", {
      metadataPath: path.resolve(args.metadata),
      issues: verification.issues,
    });
  } catch (error) {
    return gate("browser-render-package", "Browser render package", "blocked", "Could not verify the render package.", {
      metadataPath: path.resolve(args.metadata),
      issue: String(error.message || error),
    });
  }
}

async function privateUploadExecutionStatus({ args, packageGate, authGate }) {
  if (args.receipt) {
    if (!(await fileExists(args.receipt))) {
      return gate(
        "private-upload-execution",
        "Private upload execution",
        "blocked",
        "Upload receipt file does not exist.",
        {
          receiptPath: path.resolve(args.receipt),
        },
      );
    }
    if (packageGate.status !== "passed") {
      return gate(
        "private-upload-execution",
        "Private upload execution",
        "blocked",
        "Upload receipt exists, but the matching render package has not passed verification.",
        { receiptPath: path.resolve(args.receipt) },
      );
    }
    try {
      const receipt = JSON.parse(await readFile(path.resolve(args.receipt), "utf8"));
      const metadata = JSON.parse(await readFile(path.resolve(args.metadata), "utf8"));
      const issues = validateUploadReceipt(receipt, metadata);
      issues.push(
        ...(await validateUploadReceiptPackageHashes(receipt, metadata, {
          metadataPath: path.resolve(args.metadata),
          videoPath: args.video ? path.resolve(args.video) : undefined,
          vttPath: args.vtt ? path.resolve(args.vtt) : undefined,
          thumbnailPath: args.thumbnail ? path.resolve(args.thumbnail) : undefined,
        })),
      );
      if (receipt.executionMode !== "youtube-api") {
        issues.push("Upload receipt is mock/test execution, not real YouTube API proof.");
      }
      if (issues.length) {
        return gate(
          "private-upload-execution",
          "Private upload execution",
          "blocked",
          "Upload receipt verification failed.",
          {
            receiptPath: path.resolve(args.receipt),
            issues,
          },
        );
      }
      return gate(
        "private-upload-execution",
        "Private upload execution",
        "passed",
        "Upload receipt proves private videos.insert, thumbnails.set, captions.insert, and post-upload videos.list/captions.list readback completed; public release remains blocked for human review.",
        {
          receiptPath: path.resolve(args.receipt),
          videoId: receipt.videoId,
          videoUrl: receipt.videoUrl,
          privacyStatus: receipt.privacyStatus,
          captionId: receipt.captionId,
          thumbnailSet: receipt.thumbnailSet,
          executionMode: receipt.executionMode,
          publicReleaseAllowed: receipt.publicReleaseAllowed,
          packageHashProof: {
            algorithm: receipt.packageHashProof?.algorithm || "",
            files: Object.keys(receipt.packageHashProof?.files || {}),
          },
          postUploadReadback: {
            passed: receipt.postUploadReadback?.passed === true,
            videoPrivate: receipt.postUploadReadback?.video?.privatePrivacy === true,
            captionFound: receipt.postUploadReadback?.captions?.captionFound === true,
          },
        },
      );
    } catch (error) {
      return gate(
        "private-upload-execution",
        "Private upload execution",
        "blocked",
        "Could not verify upload receipt.",
        {
          receiptPath: path.resolve(args.receipt),
          issue: String(error.message || error),
        },
      );
    }
  }
  if (packageGate.status !== "passed") {
    return gate(
      "private-upload-execution",
      "Private upload execution",
      "pending",
      "Private upload requires a verified browser render package first.",
    );
  }
  if (!["configured", "ready", "passed"].includes(authGate.status)) {
    return gate(
      "private-upload-execution",
      "Private upload execution",
      "blocked",
      "Private upload requires YouTube OAuth credentials.",
    );
  }
  return gate(
    "private-upload-execution",
    "Private upload execution",
    "ready",
    "Package and auth are ready. Run npm run upload:youtube with --execute to upload privately, then pass --receipt to this preflight.",
  );
}

function youtubeAuthProofStatus(baseGate, uploadGate) {
  if (uploadGate.status !== "passed") return baseGate;
  return gate(
    "youtube-private-upload-auth",
    "YouTube private upload auth",
    "passed",
    "Upload receipt proves YouTube OAuth credentials were accepted by videos.insert, thumbnails.set, and captions.insert.",
    {
      authRoute: "receipt-proven",
      requiredPrivacy: "private",
      videoId: uploadGate.videoId,
      executionMode: uploadGate.executionMode,
    },
  );
}

function summarize(gates, { strict = false } = {}) {
  const blockingStatuses = new Set(["blocked", "failed"]);
  const missingProof = gates
    .filter((item) =>
      strict
        ? item.status !== "passed"
        : blockingStatuses.has(item.status) || item.status === "pending" || item.status === "configured",
    )
    .map((item) => ({ id: item.id, status: item.status, detail: item.detail }));
  const ready = gates.every((item) => (strict ? item.status === "passed" : ["passed", "ready"].includes(item.status)));
  return { ready, missingProof };
}

const args = parseArgs(process.argv.slice(2));
const staticGate = gate(
  "static-system-contract",
  "Static system contract",
  "passed",
  "Source-level production blueprint, upload package contract, and safety quarantine are covered by npm run audit:system.",
  { contractVersion: requiredManifestContractVersion },
);
const liveGate = await liveServerStatus(args.serverUrl);
const packageGate = await renderPackageStatus(args);
const manifestGate = packageGenerationProofStatus(
  await oauthManifestStatus({ liveManifest: args.liveManifest }),
  packageGate,
);
const ttsGate = packageTtsProofStatus(await ttsStatus({ liveTts: args.liveTts }), packageGate);
const sourceFreshnessGate = packageSourceFreshnessStatus(packageGate);
const decisionAuditGate = packageDecisionAuditStatus(packageGate);
const objectiveAuditGate = packageObjectiveAuditStatus(packageGate);
const authGate = await youtubeAuthStatus({ liveYoutubeAuth: args.liveYoutubeAuth });
const uploadGate = await privateUploadExecutionStatus({ args, packageGate, authGate });
const provenAuthGate = youtubeAuthProofStatus(authGate, uploadGate);
const gates = [
  staticGate,
  manifestGate,
  ttsGate,
  liveGate,
  packageGate,
  sourceFreshnessGate,
  decisionAuditGate,
  objectiveAuditGate,
  provenAuthGate,
  uploadGate,
];
const summary = summarize(gates, { strict: args.strict });
const payload = {
  ok: true,
  ready: summary.ready,
  strict: args.strict,
  generatedAt: new Date().toISOString(),
  contractVersion: requiredManifestContractVersion,
  serverUrl: args.serverUrl,
  gates,
  missingProof: summary.missingProof,
  commands: {
    staticContract: "npm run audit:system",
    ttsReadiness: "npm run audit:tts",
    liveServer: "npm run check:server",
    offlineSmoke: "npm run smoke:e2e",
    strictReady: "npm run check:ready -- --metadata path/to/video-metadata.json",
    uploadReceipt:
      "npm run check:ready -- --metadata path/to/video-metadata.json --receipt path/to/youtube-upload-receipt.json",
    strictUploadReady:
      "npm run check:ready -- --metadata path/to/video-metadata.json --receipt path/to/youtube-upload-receipt.json --live-youtube-auth",
    liveManifest: "npm run preflight:production -- --live-manifest",
    liveTts: "npm run preflight:production -- --live-tts",
    youtubeOAuthSetup: "npm run setup:youtube-oauth",
    liveYouTubeAuth: "npm run preflight:production -- --live-youtube-auth",
  },
  note: "Configured is not the same as proven. This preflight stays not-ready until live server, browser render package, TTS, and private upload prerequisites are all proven.",
};

const output = JSON.stringify(payload, null, 2);
if (args.strict && !summary.ready) {
  console.error(output);
  process.exit(1);
}
console.log(output);
