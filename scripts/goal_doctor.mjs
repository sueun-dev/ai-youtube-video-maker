#!/usr/bin/env node

import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { objectiveRepairPlan, objectiveRequirementCoverage } from "./objective_requirements.mjs";
import { candidateMatchesFilters, discoverMetadataCandidates } from "./package_intake.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));

function parseArgs(argv = []) {
  const args = {
    dir: "render-packages",
    recursive: true,
    serverUrl: process.env.AI_VIDEO_SERVER_URL || "http://127.0.0.1:5173",
    strict: false,
    requireBrowserRender: true,
    requireUploadTts: true,
    allowPreviewPackages: false,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const item = argv[index];
    if (item === "--strict") args.strict = true;
    else if (item === "--no-recursive") args.recursive = false;
    else if (item === "--live-manifest") args.liveManifest = true;
    else if (item === "--live-tts") args.liveTts = true;
    else if (item === "--live-youtube-auth") args.liveYoutubeAuth = true;
    else if (item === "--allow-preview-packages") args.allowPreviewPackages = true;
    else if (item.startsWith("--") && item.includes("=")) {
      const [key, ...valueParts] = item.slice(2).split("=");
      const value = valueParts.join("=");
      const normalizedKey =
        key === "server-url"
          ? "serverUrl"
          : key === "require-browser-render"
            ? "requireBrowserRender"
            : key === "require-upload-tts"
              ? "requireUploadTts"
              : key === "allow-preview-packages"
                ? "allowPreviewPackages"
                : key;
      args[normalizedKey] =
        normalizedKey === "requireBrowserRender" ||
        normalizedKey === "requireUploadTts" ||
        normalizedKey === "allowPreviewPackages"
          ? value !== "false"
          : value;
    } else if (item.startsWith("--")) {
      const key = item.slice(2);
      const next = argv[index + 1];
      const normalizedKey =
        key === "server-url"
          ? "serverUrl"
          : key === "require-browser-render"
            ? "requireBrowserRender"
            : key === "require-upload-tts"
              ? "requireUploadTts"
              : key === "allow-preview-packages"
                ? "allowPreviewPackages"
                : key;
      if (!next || next.startsWith("--")) args[normalizedKey] = true;
      else {
        args[normalizedKey] =
          normalizedKey === "requireBrowserRender" ||
          normalizedKey === "requireUploadTts" ||
          normalizedKey === "allowPreviewPackages"
            ? next !== "false"
            : next;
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

function runNode(script, args = []) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [script, ...args], {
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
    child.on("error", (error) => resolve({ ok: false, code: null, stdout, stderr: String(error.message || error) }));
    child.on("close", (code) => resolve({ ok: code === 0, code, stdout, stderr }));
  });
}

function parseJson(text) {
  const raw = String(text || "").trim();
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {}
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  try {
    return JSON.parse(raw.slice(start, end + 1));
  } catch {
    return null;
  }
}

function proofArgs(args = {}) {
  const output = ["--server-url", args.serverUrl, "--dir", args.dir];
  if (args.metadata) output.push("--metadata", args.metadata);
  if (args.receipt) output.push("--receipt", args.receipt);
  for (const key of ["topic", "style", "format"]) {
    if (args[key]) output.push(`--${key}`, String(args[key]));
  }
  if (args.requireBrowserRender === true || args["require-browser-render"] === true) {
    output.push("--require-browser-render");
  }
  if (args.requireUploadTts === true || args["require-upload-tts"] === true) {
    output.push("--require-upload-tts");
  }
  if (args.recursive === false) output.push("--no-recursive");
  if (args.liveManifest) output.push("--live-manifest");
  if (args.liveTts) output.push("--live-tts");
  if (args.liveYoutubeAuth) output.push("--live-youtube-auth");
  if (args.allowPreviewPackages) output.push("--allow-preview-packages");
  return output;
}

function preflightArgs(args = {}) {
  const output = ["--server-url", args.serverUrl];
  if (args.metadata) output.push("--metadata", args.metadata);
  if (args.receipt) output.push("--receipt", args.receipt);
  for (const key of ["topic", "style", "format"]) {
    if (args[key]) output.push(`--${key}`, String(args[key]));
  }
  if (args.requireBrowserRender === true || args["require-browser-render"] === true) {
    output.push("--require-browser-render");
  }
  if (args.requireUploadTts === true || args["require-upload-tts"] === true) {
    output.push("--require-upload-tts");
  }
  if (args.liveManifest) output.push("--live-manifest");
  if (args.liveTts) output.push("--live-tts");
  if (args.liveYoutubeAuth) output.push("--live-youtube-auth");
  return output;
}

function statusLabel(run, payload) {
  if (payload?.complete === true || payload?.ready === true || payload?.ok === true)
    return run.ok ? "passed" : "reported";
  if (run.ok) return "reported";
  return "blocked";
}

function firstMissingProof(preflight) {
  const missing = Array.isArray(preflight?.missingProof) ? preflight.missingProof : [];
  return missing[0] || null;
}

function dedupeActions(actions = []) {
  const seen = new Set();
  return actions.filter((action) => {
    const key = `${action.id}:${action.command || action.action}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function prioritizedActions({ serverRun, server, preflight, proof, tts, youtubeAuth, args } = {}) {
  const actions = [];
  if (serverRun?.ok !== true) {
    actions.push({
      id: "live-server-contract",
      priority: 1,
      action: "Restart the current local server and verify its contract/source fingerprint.",
      command: "npm run serve:verified",
      detail: server?.tcp?.error ? `server probe failed: ${server.tcp.error}` : server?.hint || "",
    });
  }
  if (!proof?.selected?.metadataPath) {
    actions.push({
      id: "browser-render-package",
      priority: 2,
      action: "Generate a real browser MediaRecorder package from the app.",
      command: "Open the app, generate a topic, click Render WebM, then rerun npm run prove:goal.",
      detail: proof?.error || `No valid package metadata found under ${path.resolve(args.dir || "render-packages")}.`,
    });
  }
  for (const missing of Array.isArray(preflight?.missingProof) ? preflight.missingProof : []) {
    if (missing.id === "live-server-contract" || missing.id === "browser-render-package") {
      continue;
    } else if (missing.id === "ai-manifest-route") {
      actions.push({
        id: missing.id,
        priority: 3,
        action: "Prove live topic-to-manifest generation or provide a verified render package generation-proof.",
        command: "npm run preflight:production -- --live-manifest",
        detail: missing.detail || "",
      });
    } else if (missing.id === "tts-upload-provider") {
      actions.push({
        id: missing.id,
        priority: 4,
        action: "Render with upload-capable TTS and decoded per-scene audio proof.",
        command: proof?.selected?.metadataPath
          ? `npm run check:ready -- --metadata ${proof.selected.metadataPath}`
          : "Render a browser package with Gemini/OpenAI/Google/macOS TTS enabled.",
        detail: missing.detail || "",
      });
    } else if (missing.id === "youtube-private-upload-auth") {
      actions.push({
        id: missing.id,
        priority: 5,
        action: "Configure YouTube OAuth scopes for videos.insert, thumbnails.set, captions.insert, and readback.",
        command: "npm run setup:youtube-oauth && npm run smoke:youtube-auth",
        detail: missing.detail || "",
      });
    } else if (missing.id === "private-upload-execution") {
      actions.push({
        id: missing.id,
        priority: 6,
        action: "Execute a private upload only after the package and auth gates pass.",
        command: proof?.selected?.metadataPath
          ? `npm run prove:goal -- --metadata ${proof.selected.metadataPath} --execute-private-upload --live-youtube-auth`
          : "npm run prove:goal -- --metadata <metadata> --execute-private-upload --live-youtube-auth",
        detail: missing.detail || "",
      });
    } else {
      actions.push({
        id: missing.id || "missing-proof",
        priority: 7,
        action: missing.label || "Resolve the missing production proof gate.",
        command: proof?.selected?.metadataPath
          ? `npm run check:ready -- --metadata ${proof.selected.metadataPath}`
          : "npm run check:ready -- --metadata path/to/video-metadata.json",
        detail: missing.detail || "",
      });
    }
  }
  if (tts?.configuredUploadProviderAvailable !== true && tts?.uploadProofProviderAvailable !== true) {
    actions.push({
      id: "tts-provider-config",
      priority: 4,
      action: "Configure at least one upload-capable TTS provider.",
      command: "npm run audit:tts",
      detail: "Browser speech remains preview-only and cannot prove upload narration.",
    });
  }
  if (youtubeAuth?.ok === false) {
    actions.push({
      id: "youtube-auth-smoke",
      priority: 5,
      action: "Fix YouTube OAuth token/scopes.",
      command: "npm run smoke:youtube-auth",
      detail: youtubeAuth.error || youtubeAuth.note || "",
    });
  }
  return dedupeActions(actions).sort((a, b) => a.priority - b.priority);
}

function nextAction({ server, preflight, proof, tts, youtubeAuth } = {}) {
  if (server?.ok !== true) return "Restart the current local server, then run npm run check:server.";
  if (!proof?.selected?.metadataPath) return "Render a browser WebM package, then run npm run prove:goal.";
  if (tts?.configuredUploadProviderAvailable !== true && tts?.uploadProofProviderAvailable !== true)
    return "Configure an upload-capable TTS provider and run npm run audit:tts.";
  if (tts?.uploadProofProviderAvailable !== true)
    return "Render a browser package with decoded scene audio proof or run npm run preflight:production -- --live-tts.";
  const missing = firstMissingProof(preflight);
  if (missing?.id === "browser-render-package") return "Pass the rendered metadata package to npm run prove:goal.";
  if (missing?.id === "youtube-private-upload-auth" || youtubeAuth?.ok === false) {
    return "Configure YouTube OAuth and run npm run smoke:youtube-auth.";
  }
  if (missing?.id === "private-upload-execution") {
    return "Run npm run prove:goal -- --metadata <metadata> --execute-private-upload --live-youtube-auth.";
  }
  if (proof?.complete !== true)
    return "Run npm run prove:goal -- --metadata <metadata> --receipt <receipt> --live-youtube-auth --strict.";
  return "All objective proof gates passed.";
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const [serverRun, ttsRun, preflightRun, proofRun, objectiveRun, youtubeAuthRun] = await Promise.all([
    runNode(path.join(root, "scripts/check_live_server_contract.mjs"), [args.serverUrl]),
    runNode(path.join(root, "scripts/tts_provider_audit.mjs")),
    runNode(path.join(root, "scripts/production_readiness_preflight.mjs"), preflightArgs(args)),
    runNode(path.join(root, "scripts/prove_goal_package.mjs"), proofArgs(args)),
    runNode(path.join(root, "scripts/objective_completion_audit.mjs"), preflightArgs(args)),
    args.liveYoutubeAuth
      ? runNode(path.join(root, "scripts/youtube_auth_smoke.mjs"))
      : Promise.resolve({ ok: null, code: null, stdout: "", stderr: "" }),
  ]);

  const server = parseJson(serverRun.stdout || serverRun.stderr);
  const tts = parseJson(ttsRun.stdout || ttsRun.stderr);
  const preflight = parseJson(preflightRun.stdout || preflightRun.stderr);
  const proof = parseJson(proofRun.stdout || proofRun.stderr);
  const objectiveAudit = parseJson(objectiveRun.stdout || objectiveRun.stderr);
  const youtubeAuth = args.liveYoutubeAuth ? parseJson(youtubeAuthRun.stdout || youtubeAuthRun.stderr) : null;
  const complete = proof?.complete === true;
  const ready = preflight?.ready === true && complete;
  const objectiveCoverage = objectiveRequirementCoverage(
    objectiveAudit?.requirements || proof?.objectiveAudit?.requirements || [],
  );
  const metadataCandidates =
    Array.isArray(proof?.candidates) && proof.candidates.length
      ? proof.candidates
      : await discoverMetadataCandidates({ dir: args.dir, recursive: args.recursive === true }).catch(() => []);
  const matchingMetadataCandidates = metadataCandidates.filter((candidate) => candidateMatchesFilters(candidate, args));
  const actions = prioritizedActions({ serverRun, server, preflight, proof, tts, youtubeAuth, args });
  const repairPlan = objectiveRepairPlan({
    objectiveCoverage,
    requirements: objectiveAudit?.requirements || proof?.objectiveAudit?.requirements || [],
    missingProof: [
      ...(Array.isArray(preflight?.missingProof) ? preflight.missingProof : []),
      ...(Array.isArray(proof?.intake?.missingProof) ? proof.intake.missingProof : []),
    ],
    selectedPackage: proof?.selected || null,
    serverUrl: args.serverUrl,
  });

  const payload = {
    ok: true,
    ready,
    complete,
    generatedAt: new Date().toISOString(),
    serverUrl: args.serverUrl,
    checks: {
      server: {
        status: statusLabel(serverRun, server),
        ok: serverRun.ok,
        detail: server?.message || server?.hint || server?.statusUrl || "",
        tcp: server?.tcp || null,
        manifestContractVersion: server?.manifestContractVersion || null,
      },
      tts: {
        status: tts?.uploadProofProviderAvailable
          ? "passed"
          : tts?.configuredUploadProviderAvailable
            ? "configured"
            : "blocked",
        ok: ttsRun.ok,
        recommendedProvider: tts?.recommendedProvider || "",
        proofLevel: tts?.proofLevel || "",
        configuredUploadProviderAvailable: tts?.configuredUploadProviderAvailable === true,
        uploadProofProviderAvailable: tts?.uploadProofProviderAvailable === true,
      },
      preflight: {
        status: preflight?.ready ? "passed" : "reported",
        ok: preflightRun.ok,
        ready: preflight?.ready === true,
        missingProof: preflight?.missingProof || [],
      },
      proof: {
        status: complete ? "passed" : "reported",
        ok: proofRun.ok,
        complete,
        selected: proof?.selected || null,
        intake: proof?.intake || null,
        uploadExecution: proof?.uploadExecution || null,
      },
      objectiveAudit: {
        status: objectiveAudit?.complete ? "passed" : "reported",
        ok: objectiveRun.ok,
        complete: objectiveAudit?.complete === true,
        requirementCount: objectiveCoverage.requirementCount,
        passedCount: objectiveCoverage.passedCount,
        missingIds: objectiveCoverage.missingIds,
      },
      youtubeAuth: args.liveYoutubeAuth
        ? {
            status: youtubeAuth?.ok ? "passed" : "blocked",
            ok: youtubeAuthRun.ok,
            detail: youtubeAuth?.note || youtubeAuth?.error || "",
          }
        : {
            status: "not-checked",
            ok: null,
            detail: "Pass --live-youtube-auth to verify OAuth token/scopes without uploading.",
          },
    },
    evidenceInventory: {
      metadataCandidateCount: metadataCandidates.length,
      validMetadataCandidateCount: metadataCandidates.filter((candidate) => candidate.validPackageMetadata).length,
      matchingMetadataCandidateCount: matchingMetadataCandidates.length,
      validMatchingMetadataCandidateCount: matchingMetadataCandidates.filter(
        (candidate) => candidate.validPackageMetadata,
      ).length,
      newestCandidates: metadataCandidates.slice(0, 5),
      newestMatchingCandidates: matchingMetadataCandidates.slice(0, 5),
      objectiveRequirementCount: objectiveCoverage.requirementCount,
      objectivePassedCount: objectiveCoverage.passedCount,
      objectiveMissingIds: objectiveCoverage.missingIds,
      missingProof: Array.isArray(preflight?.missingProof) ? preflight.missingProof : [],
      productionPackageFilters: {
        topic: args.topic || "",
        style: args.style || "",
        format: args.format || "",
        requireBrowserRender: args.requireBrowserRender === true,
        requireUploadTts: args.requireUploadTts === true,
        allowPreviewPackages: args.allowPreviewPackages === true,
      },
    },
    objectiveCoverage,
    repairPlan,
    prioritizedActions: actions,
    nextAction: "",
    commands: {
      startServer: "npm run serve:verified",
      checkServer: `npm run check:server -- ${args.serverUrl}`,
      renderPackage: "Open the app, generate a topic, then click Render WebM.",
      watchPackages: "npm run watch:packages",
      proveGoal: proof?.commands?.strictGoalProof || "npm run prove:goal -- --live-youtube-auth --strict",
      ttsAudit: "npm run audit:tts",
      youtubeOAuthSetup: "npm run setup:youtube-oauth",
      youtubeAuth: "npm run smoke:youtube-auth",
    },
    note: args.allowPreviewPackages
      ? "Goal doctor is allowing preview/offline packages for diagnostics. It still cannot mark the production objective complete."
      : "Goal doctor uses production package filters by default and does not execute private upload; use prove:goal --execute-private-upload when ready.",
  };
  payload.nextAction = actions[0]?.action || nextAction({ server: serverRun, preflight, proof, tts, youtubeAuth });

  const output = JSON.stringify(payload, null, 2);
  if (args.strict && !ready) {
    console.error(output);
    process.exit(1);
  }
  console.log(output);
}

main().catch((error) => {
  console.error(
    JSON.stringify(
      {
        ok: false,
        ready: false,
        complete: false,
        error: String(error?.message || error),
      },
      null,
      2,
    ),
  );
  process.exit(1);
});
