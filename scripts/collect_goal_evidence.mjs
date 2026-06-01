#!/usr/bin/env node

import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { objectiveRepairPlan, objectiveRequirementCoverage } from "./objective_requirements.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));

function parseArgs(argv = []) {
  const args = {
    serverUrl: process.env.AI_VIDEO_SERVER_URL || "http://127.0.0.1:5173",
    outputDir: path.join(root, ".cache/goal-evidence"),
    live: false,
    liveManifest: false,
    liveTts: false,
    liveYoutubeAuth: false,
    includeExternal: false,
    strict: false,
    requireBrowserRender: true,
    requireUploadTts: true,
    allowPreviewPackages: false,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const item = argv[index];
    if (item === "--live") args.live = true;
    else if (item === "--live-manifest") args.liveManifest = true;
    else if (item === "--live-tts") args.liveTts = true;
    else if (item === "--live-youtube-auth") args.liveYoutubeAuth = true;
    else if (item === "--include-external") args.includeExternal = true;
    else if (item === "--strict") args.strict = true;
    else if (item === "--allow-preview-packages") args.allowPreviewPackages = true;
    else if (item.startsWith("--") && item.includes("=")) {
      const [key, ...valueParts] = item.slice(2).split("=");
      const normalized =
        key === "server-url"
          ? "serverUrl"
          : key === "output-dir"
            ? "outputDir"
            : key === "require-browser-render"
              ? "requireBrowserRender"
              : key === "require-upload-tts"
                ? "requireUploadTts"
                : key === "allow-preview-packages"
                  ? "allowPreviewPackages"
                  : key;
      const value = valueParts.join("=");
      args[normalized] =
        normalized === "requireBrowserRender" ||
        normalized === "requireUploadTts" ||
        normalized === "allowPreviewPackages"
          ? value !== "false"
          : value;
    } else if (item.startsWith("--")) {
      const key = item.slice(2);
      const normalized =
        key === "server-url"
          ? "serverUrl"
          : key === "output-dir"
            ? "outputDir"
            : key === "require-browser-render"
              ? "requireBrowserRender"
              : key === "require-upload-tts"
                ? "requireUploadTts"
                : key === "allow-preview-packages"
                  ? "allowPreviewPackages"
                  : key;
      const next = argv[index + 1];
      if (!next || next.startsWith("--")) args[normalized] = true;
      else {
        args[normalized] =
          normalized === "requireBrowserRender" ||
          normalized === "requireUploadTts" ||
          normalized === "allowPreviewPackages"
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
  if (args.live) {
    args.liveManifest = true;
    args.liveTts = true;
    args.liveYoutubeAuth = true;
  }
  return args;
}

function runNode(script, args = [], { timeoutMs = 120000 } = {}) {
  return new Promise((resolve) => {
    const startedAt = new Date().toISOString();
    const started = Date.now();
    const child = spawn(process.execPath, [script, ...args], {
      cwd: root,
      env: process.env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    const timeout = setTimeout(() => {
      child.kill("SIGTERM");
      stderr += `\nTimed out after ${timeoutMs}ms`;
    }, timeoutMs);
    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", (error) => {
      clearTimeout(timeout);
      resolve({
        ok: false,
        code: null,
        startedAt,
        durationMs: Date.now() - started,
        stdout,
        stderr: String(error.message || error),
        json: null,
      });
    });
    child.on("close", (code) => {
      clearTimeout(timeout);
      resolve({
        ok: code === 0,
        code,
        startedAt,
        durationMs: Date.now() - started,
        stdout,
        stderr,
        json: parseJson(stdout || stderr),
      });
    });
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

function clip(value, max = 1800) {
  const text = String(value || "")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > max ? `${text.slice(0, max)}...` : text;
}

function runSummary(run = {}) {
  return {
    ok: run.ok === true,
    code: run.code,
    startedAt: run.startedAt,
    durationMs: run.durationMs,
    parsed: Boolean(run.json),
    stdout: run.json ? undefined : clip(run.stdout),
    stderr: run.ok && run.json ? undefined : clip(run.stderr),
  };
}

function preflightArgs(args = {}) {
  const output = ["--server-url", args.serverUrl];
  if (args.metadata) output.push("--metadata", path.resolve(args.metadata));
  if (args.receipt) output.push("--receipt", path.resolve(args.receipt));
  appendPackageFilterArgs(output, args);
  if (args.liveManifest) output.push("--live-manifest");
  if (args.liveTts) output.push("--live-tts");
  if (args.liveYoutubeAuth) output.push("--live-youtube-auth");
  return output;
}

function proveArgs(args = {}) {
  const output = ["--server-url", args.serverUrl];
  if (args.metadata) output.push("--metadata", path.resolve(args.metadata));
  else if (args.dir) output.push("--dir", path.resolve(args.dir));
  if (args.receipt) output.push("--receipt", path.resolve(args.receipt));
  appendPackageFilterArgs(output, args);
  if (args.liveManifest) output.push("--live-manifest");
  if (args.liveTts) output.push("--live-tts");
  if (args.liveYoutubeAuth) output.push("--live-youtube-auth");
  return output;
}

function goalArgs(args = {}) {
  const output = ["--server-url", args.serverUrl];
  if (args.metadata) output.push("--metadata", path.resolve(args.metadata));
  if (args.receipt) output.push("--receipt", path.resolve(args.receipt));
  appendPackageFilterArgs(output, args);
  if (args.liveManifest) output.push("--live-manifest");
  if (args.liveTts) output.push("--live-tts");
  if (args.liveYoutubeAuth) output.push("--live-youtube-auth");
  if (args.strict) output.push("--strict");
  return output;
}

function appendPackageFilterArgs(output, args = {}) {
  for (const key of ["topic", "style", "format"]) {
    if (args[key]) output.push(`--${key}`, String(args[key]));
  }
  if (args.requireBrowserRender === true || args["require-browser-render"] === true) {
    output.push("--require-browser-render");
  }
  if (args.requireUploadTts === true || args["require-upload-tts"] === true) {
    output.push("--require-upload-tts");
  }
  if (args.allowPreviewPackages === true || args["allow-preview-packages"] === true) {
    output.push("--allow-preview-packages");
  }
}

function commandPlan(args = {}) {
  const commands = [
    {
      id: "server",
      script: "scripts/check_live_server_contract.mjs",
      args: [args.serverUrl],
      requiredForGoal: true,
    },
    {
      id: "tts-audit",
      script: "scripts/tts_provider_audit.mjs",
      args: [],
      requiredForGoal: true,
    },
    {
      id: "preflight",
      script: "scripts/production_readiness_preflight.mjs",
      args: preflightArgs(args),
      requiredForGoal: true,
    },
    {
      id: "prove-goal",
      script: "scripts/prove_goal_package.mjs",
      args: proveArgs(args),
      requiredForGoal: true,
    },
    {
      id: "audit-goal",
      script: "scripts/objective_completion_audit.mjs",
      args: goalArgs(args),
      requiredForGoal: true,
    },
  ];
  if (args.liveManifest) {
    commands.splice(2, 0, {
      id: "live-manifest",
      script: "scripts/manifest_live_smoke.mjs",
      args: ["--no-write"],
      requiredForGoal: true,
    });
  }
  if (args.liveTts) {
    commands.splice(3, 0, {
      id: "live-tts",
      script: "scripts/tts_live_proof.mjs",
      args: [],
      requiredForGoal: true,
    });
  }
  if (args.liveYoutubeAuth) {
    commands.push({
      id: "youtube-auth",
      script: "scripts/youtube_auth_smoke.mjs",
      args: [],
      requiredForGoal: true,
    });
  }
  if (args.includeExternal) {
    commands.push({
      id: "external-repo-audit",
      script: "scripts/audit_external_repos.mjs",
      args: ["--json"],
      requiredForGoal: false,
      timeoutMs: 180000,
    });
  }
  return commands;
}

function statusFromRun(run = {}) {
  const payload = run.json || {};
  if (payload.complete === true) return "complete";
  if (payload.complete === false) return "incomplete";
  if (payload.ready === true) return "ready";
  if (payload.ready === false) return "not-ready";
  if (payload.uploadProofProviderAvailable === true) return "passed";
  if (payload.configuredUploadProviderAvailable === true) return "configured";
  if (payload.ok === false) return "blocked";
  if (!run.ok) return "blocked";
  if (payload.ok === true) return "passed";
  if (run.ok === true) return "reported";
  return "blocked";
}

function extractMissing(results = {}) {
  const missing = [];
  for (const [id, run] of Object.entries(results)) {
    const payload = run.json || {};
    if (Array.isArray(payload.missingProof)) {
      for (const item of payload.missingProof) missing.push({ source: id, ...item });
    }
    if (Array.isArray(payload.preflight?.missingProof)) {
      for (const item of payload.preflight.missingProof) missing.push({ source: id, ...item });
    }
    if (Array.isArray(payload.intake?.missingProof)) {
      for (const item of payload.intake.missingProof) missing.push({ source: id, ...item });
    }
    if (payload.error) missing.push({ source: id, id, status: "blocked", detail: payload.error });
    if (!run.ok && !payload.error)
      missing.push({ source: id, id, status: "blocked", detail: clip(run.stderr || run.stdout) });
  }
  const seen = new Set();
  return missing.filter((item) => {
    const key = `${item.id}:${item.detail}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function nextAction({ results, missingProof } = {}) {
  const server = results.server?.json;
  if (results.server?.ok !== true) {
    return server?.hint || "Start a verified local server with npm run serve:verified, then collect evidence again.";
  }
  const ttsGate = missingProof.find((item) => item.id === "tts-upload-provider");
  if (ttsGate) return "Run live TTS from an unrestricted network, or render a package with decoded tts-audio-proof-v2.";
  const packageGate = missingProof.find((item) => item.id === "browser-render-package");
  if (packageGate) return "Generate a browser MediaRecorder render package and rerun collect:evidence with --metadata.";
  const authGate = missingProof.find((item) => item.id === "youtube-private-upload-auth");
  if (authGate) return "Run npm run setup:youtube-oauth, then npm run smoke:youtube-auth.";
  const uploadGate = missingProof.find((item) => item.id === "private-upload-execution");
  if (uploadGate)
    return "Run npm run prove:goal -- --metadata <metadata> --execute-private-upload --live-youtube-auth.";
  return "Run npm run audit:goal -- --strict with metadata and receipt to confirm final completion.";
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const results = {};
  for (const command of commandPlan(args)) {
    results[command.id] = await runNode(path.join(root, command.script), command.args, {
      timeoutMs: command.timeoutMs || 120000,
    });
  }
  const goalAudit = results["audit-goal"]?.json || {};
  const preflight = results.preflight?.json || {};
  const objectiveCoverage = objectiveRequirementCoverage(goalAudit.requirements || []);
  const missingProof = extractMissing(results);
  const repairPlan = objectiveRepairPlan({
    objectiveCoverage,
    requirements: goalAudit.requirements || [],
    missingProof,
    selectedPackage: results["prove-goal"]?.json?.selected || null,
    serverUrl: args.serverUrl,
  });
  const payload = {
    ok: true,
    complete: goalAudit.complete === true,
    ready: preflight.ready === true,
    generatedAt: new Date().toISOString(),
    serverUrl: args.serverUrl,
    inputs: {
      metadata: args.metadata ? path.resolve(args.metadata) : "",
      receipt: args.receipt ? path.resolve(args.receipt) : "",
      liveManifest: args.liveManifest,
      liveTts: args.liveTts,
      liveYoutubeAuth: args.liveYoutubeAuth,
      includeExternal: args.includeExternal,
    },
    checks: Object.fromEntries(
      Object.entries(results).map(([id, run]) => [
        id,
        {
          ...runSummary(run),
          status: statusFromRun(run),
          detail: run.json?.detail || run.json?.error || run.json?.message || "",
        },
      ]),
    ),
    objectiveCoverage,
    repairPlan,
    parsed: Object.fromEntries(Object.entries(results).map(([id, run]) => [id, run.json])),
    missingProof,
    nextAction: nextAction({ results, missingProof }),
    commands: {
      startServer: "npm run serve:verified",
      setupYoutubeOauth: "npm run setup:youtube-oauth",
      smokeYoutubeAuth: "npm run smoke:youtube-auth",
      proveGoal: args.metadata
        ? `npm run prove:goal -- --metadata ${path.resolve(args.metadata)} --live-youtube-auth --strict`
        : "npm run prove:goal -- --metadata path/to/video-metadata.json --live-youtube-auth --strict",
      collectLiveEvidence:
        "npm run collect:evidence -- --metadata path/to/video-metadata.json --receipt path/to/youtube-upload-receipt.json --live",
    },
    note: "Goal evidence collection records current proof and blockers. It does not convert configured credentials, offline fixtures, or failed network checks into completion proof.",
  };

  await mkdir(path.resolve(args.outputDir), { recursive: true });
  const outputPath = path.join(
    path.resolve(args.outputDir),
    `goal-evidence-${new Date().toISOString().replace(/[:.]/g, "-")}.json`,
  );
  await writeFile(outputPath, `${JSON.stringify(payload, null, 2)}\n`);
  payload.outputPath = outputPath;

  const output = JSON.stringify(payload, null, 2);
  if (args.strict && payload.complete !== true) {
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
        complete: false,
        error: String(error?.message || error),
      },
      null,
      2,
    ),
  );
  process.exit(1);
});
