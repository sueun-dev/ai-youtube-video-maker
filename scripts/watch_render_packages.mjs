#!/usr/bin/env node

import { existsSync } from "node:fs";
import { spawn } from "node:child_process";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { candidateMatchesFilters, discoverMetadataCandidates, intakePackage } from "./package_intake.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));

function parseArgs(argv = []) {
  const args = {
    dir: path.join(root, "render-packages"),
    recursive: true,
    once: false,
    intervalMs: 2500,
    state: path.join(root, ".cache/render-package-watch-state.json"),
    serverUrl: process.env.AI_VIDEO_SERVER_URL || "http://127.0.0.1:5173",
    executePrivateUpload: false,
    notifySubscribers: false,
    maxPackages: 1,
    requireBrowserRender: true,
    requireUploadTts: true,
    allowPreviewPackages: false,
    goalProof: true,
    collectEvidence: true,
    strictGoalProof: false,
    liveManifest: false,
    liveTts: false,
    liveYoutubeAuth: false,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const item = argv[index];
    if (item === "--once") args.once = true;
    else if (item === "--no-recursive") args.recursive = false;
    else if (item === "--execute-private-upload" || item === "--execute-upload") args.executePrivateUpload = true;
    else if (item === "--notify-subscribers") args.notifySubscribers = true;
    else if (item === "--no-goal-proof") args.goalProof = false;
    else if (item === "--goal-proof") args.goalProof = true;
    else if (item === "--no-collect-evidence") args.collectEvidence = false;
    else if (item === "--collect-evidence") args.collectEvidence = true;
    else if (item === "--strict-goal-proof") args.strictGoalProof = true;
    else if (item === "--live-manifest") args.liveManifest = true;
    else if (item === "--live-tts") args.liveTts = true;
    else if (item === "--live-youtube-auth") args.liveYoutubeAuth = true;
    else if (item.startsWith("--") && item.includes("=")) {
      const [key, ...valueParts] = item.slice(2).split("=");
      assignArg(args, key, valueParts.join("="));
    } else if (item.startsWith("--")) {
      const key = item.slice(2);
      const next = argv[index + 1];
      if (!next || next.startsWith("--")) assignArg(args, key, true);
      else {
        assignArg(args, key, next);
        index += 1;
      }
    }
  }
  return args;
}

function assignArg(args, key, value) {
  const normalized =
    key === "server-url"
      ? "serverUrl"
      : key === "interval-ms"
        ? "intervalMs"
        : key === "max-packages"
          ? "maxPackages"
          : key === "require-browser-render"
            ? "requireBrowserRender"
            : key === "require-upload-tts"
              ? "requireUploadTts"
              : key === "allow-preview-packages"
                ? "allowPreviewPackages"
                : key === "goal-proof"
                  ? "goalProof"
                  : key === "collect-evidence"
                    ? "collectEvidence"
                    : key === "strict-goal-proof"
                      ? "strictGoalProof"
                      : key === "live-manifest"
                        ? "liveManifest"
                        : key === "live-tts"
                          ? "liveTts"
                          : key === "live-youtube-auth"
                            ? "liveYoutubeAuth"
                            : key;
  if (normalized === "dir") args.dir = path.resolve(String(value));
  else if (normalized === "state") args.state = path.resolve(String(value));
  else if (normalized === "serverUrl") args.serverUrl = String(value);
  else if (normalized === "intervalMs") args.intervalMs = Math.max(500, Number(value) || args.intervalMs);
  else if (normalized === "maxPackages") args.maxPackages = Math.max(1, Number(value) || args.maxPackages);
  else if (normalized === "requireBrowserRender") args.requireBrowserRender = value !== "false";
  else if (normalized === "requireUploadTts") args.requireUploadTts = value !== "false";
  else if (normalized === "allowPreviewPackages") {
    args.allowPreviewPackages = value !== "false";
    if (args.allowPreviewPackages) {
      args.requireBrowserRender = false;
      args.requireUploadTts = false;
    }
  } else if (
    normalized === "goalProof" ||
    normalized === "collectEvidence" ||
    normalized === "strictGoalProof" ||
    normalized === "liveManifest" ||
    normalized === "liveTts" ||
    normalized === "liveYoutubeAuth"
  ) {
    args[normalized] = value !== "false";
  } else args[normalized] = value;
}

function packageProofFilters(args = {}) {
  return {
    topic: args.topic || "",
    style: args.style || "",
    format: args.format || "",
    requireBrowserRender: args.requireBrowserRender === true,
    requireUploadTts: args.requireUploadTts === true,
  };
}

async function readState(filePath) {
  try {
    const parsed = JSON.parse(await readFile(filePath, "utf8"));
    return {
      processed: Array.isArray(parsed.processed) ? parsed.processed : [],
      runs: Array.isArray(parsed.runs) ? parsed.runs : [],
    };
  } catch {
    return { processed: [], runs: [] };
  }
}

async function writeState(filePath, state) {
  await mkdir(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.tmp`;
  await writeFile(tmpPath, `${JSON.stringify(state, null, 2)}\n`);
  await rename(tmpPath, filePath);
}

function candidateKey(candidate) {
  return `${path.resolve(candidate.path)}:${Math.round(Number(candidate.mtimeMs) || 0)}`;
}

function summarizeIntake(result = {}) {
  return {
    ok: result.ok === true,
    uploadReadyStatus: result.proofBundle?.uploadReadyStatus || "",
    packageProofReady: result.proofBundle?.packageProofReady === true,
    privateUploadProven: result.proofBundle?.privateUploadProven === true,
    goalComplete: result.proofBundle?.goalComplete === true,
    proofBundlePath: result.proofBundle?.outputPath || "",
    dryRunUploadOk: result.dryRunUpload?.ok === true,
    privateUploadExecution: result.privateUploadExecution || null,
    missingProof: result.proofBundle?.missingProof || [],
  };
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

function appendProofFilterArgs(output, args = {}) {
  for (const key of ["topic", "style", "format"]) {
    if (args[key]) output.push(`--${key}`, String(args[key]));
  }
  if (args.requireBrowserRender === true) output.push("--require-browser-render");
  if (args.requireUploadTts === true) output.push("--require-upload-tts");
  if (args.allowPreviewPackages === true) output.push("--allow-preview-packages");
}

function goalProofArgs({ metadataPath, receiptPath, args } = {}) {
  const output = ["scripts/prove_goal_package.mjs", "--metadata", metadataPath, "--server-url", args.serverUrl];
  if (receiptPath) output.push("--receipt", receiptPath);
  appendProofFilterArgs(output, args);
  if (args.liveManifest) output.push("--live-manifest");
  if (args.liveTts) output.push("--live-tts");
  if (args.liveYoutubeAuth) output.push("--live-youtube-auth");
  if (args.strictGoalProof) output.push("--strict");
  return output;
}

function collectEvidenceArgs({ metadataPath, receiptPath, args } = {}) {
  const output = [
    "scripts/collect_goal_evidence.mjs",
    "--metadata",
    metadataPath,
    "--server-url",
    args.serverUrl,
    "--output-dir",
    path.join(path.dirname(metadataPath), "goal-evidence"),
  ];
  if (receiptPath) output.push("--receipt", receiptPath);
  appendProofFilterArgs(output, args);
  if (args.liveManifest) output.push("--live-manifest");
  if (args.liveTts) output.push("--live-tts");
  if (args.liveYoutubeAuth) output.push("--live-youtube-auth");
  return output;
}

function runNode(args = []) {
  return new Promise((resolve) => {
    const startedAt = new Date().toISOString();
    const started = Date.now();
    const child = spawn(process.execPath, args, {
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
      resolve({
        ok: false,
        code: null,
        startedAt,
        durationMs: Date.now() - started,
        stdout,
        stderr: String(error?.message || error),
        json: null,
      });
    });
    child.on("close", (code) => {
      const json = parseJson(stdout || stderr);
      resolve({
        ok: code === 0,
        code,
        startedAt,
        durationMs: Date.now() - started,
        stdout: json ? "" : clip(stdout),
        stderr: code === 0 && json ? "" : clip(stderr),
        json,
      });
    });
  });
}

function summarizeGoalProof(run = {}) {
  const payload = run.json || {};
  return {
    ok: run.ok === true,
    code: run.code,
    parsed: Boolean(run.json),
    complete: payload.complete === true,
    uploadReadyStatus: payload.intake?.uploadReadyStatus || "",
    packageProofReady: payload.intake?.packageProofReady === true,
    privateUploadProven: payload.intake?.privateUploadProven === true,
    uploadAttempted: payload.uploadExecution?.attempted === true,
    uploadOk: payload.uploadExecution?.ok === true,
    receiptPath: payload.uploadExecution?.receiptPath || payload.selected?.receiptPath || "",
    preflightReady: payload.preflight?.ready === true,
    objectiveMissingIds: payload.objectiveCoverage?.missingIds || [],
    repairPlan: payload.repairPlan || null,
    missingProof: [...(payload.intake?.missingProof || []), ...(payload.preflight?.missingProof || [])],
    stdout: run.stdout || undefined,
    stderr: run.stderr || undefined,
  };
}

function summarizeCollectedEvidence(run = {}) {
  const payload = run.json || {};
  return {
    ok: run.ok === true,
    code: run.code,
    parsed: Boolean(run.json),
    complete: payload.complete === true,
    ready: payload.ready === true,
    outputPath: payload.outputPath || "",
    nextAction: payload.nextAction || "",
    objectiveMissingIds: payload.objectiveCoverage?.missingIds || [],
    repairPlan: payload.repairPlan || null,
    missingProof: payload.missingProof || [],
    stdout: run.stdout || undefined,
    stderr: run.stderr || undefined,
  };
}

function watcherProofPath(metadataPath) {
  return path.join(
    path.dirname(metadataPath),
    path.basename(metadataPath).replace(/-metadata\.json$/i, "-watcher-proof.json"),
  );
}

async function writeWatcherProofReceipt({ candidate, args, intake, goalProof, collectedEvidence } = {}) {
  const outputPath = watcherProofPath(candidate.path);
  const payload = {
    ok: goalProof?.complete === true || intake?.ok === true,
    complete: goalProof?.complete === true,
    generatedAt: new Date().toISOString(),
    source: "render-package-watcher",
    metadataPath: candidate.path,
    title: candidate.title || "",
    renderProvenance: candidate.renderProvenance || "",
    ttsProvider: candidate.ttsProvider || "",
    ttsVoice: candidate.ttsVoice || "",
    executePrivateUpload: args.executePrivateUpload === true,
    filters: {
      topic: args.topic || "",
      style: args.style || "",
      format: args.format || "",
      requireBrowserRender: args.requireBrowserRender === true,
      requireUploadTts: args.requireUploadTts === true,
      allowPreviewPackages: args.allowPreviewPackages === true,
    },
    intake: summarizeIntake(intake),
    goalProof,
    collectedEvidence,
  };
  const tmpPath = `${outputPath}.tmp`;
  await writeFile(tmpPath, `${JSON.stringify(payload, null, 2)}\n`);
  await rename(tmpPath, outputPath);
  return outputPath;
}

async function runGoalProof({ candidate, args, intake } = {}) {
  if (args.goalProof !== true) return { skipped: true };
  const receiptPath =
    intake?.privateUploadExecution?.receiptPath ||
    intake?.selected?.receiptPath ||
    intake?.dryRunUpload?.receiptPath ||
    "";
  const run = await runNode(goalProofArgs({ metadataPath: candidate.path, receiptPath, args }));
  return summarizeGoalProof(run);
}

async function collectGoalEvidence({ candidate, args, intake, goalProof } = {}) {
  if (args.collectEvidence !== true) return { skipped: true };
  const receiptPath =
    goalProof?.receiptPath ||
    intake?.privateUploadExecution?.receiptPath ||
    intake?.selected?.receiptPath ||
    intake?.dryRunUpload?.receiptPath ||
    "";
  const run = await runNode(collectEvidenceArgs({ metadataPath: candidate.path, receiptPath, args }));
  return summarizeCollectedEvidence(run);
}

async function processCandidate(candidate, args) {
  const result = await intakePackage({
    metadata: candidate.path,
    "server-url": args.serverUrl,
    executePrivateUpload: args.executePrivateUpload,
    notifySubscribers: args.notifySubscribers,
    ...packageProofFilters(args),
  });
  const goalProof = await runGoalProof({ candidate, args, intake: result });
  const collectedEvidence = await collectGoalEvidence({ candidate, args, intake: result, goalProof });
  const watcherProofPath = await writeWatcherProofReceipt({
    candidate,
    args,
    intake: result,
    goalProof,
    collectedEvidence,
  });
  return {
    metadataPath: candidate.path,
    watcherProofPath,
    title: candidate.title || "",
    renderProvenance: candidate.renderProvenance || "",
    sceneCount: candidate.sceneCount,
    sourceCount: candidate.sourceCount,
    executePrivateUpload: args.executePrivateUpload,
    intake: summarizeIntake(result),
    goalProof,
    collectedEvidence,
    commands: result.commands || {},
  };
}

async function scanOnce(args, state) {
  const candidates = existsSync(args.dir)
    ? await discoverMetadataCandidates({ dir: args.dir, recursive: args.recursive === true })
    : [];
  const matching = candidates.filter((candidate) => candidateMatchesFilters(candidate, args));
  const processedSet = new Set(state.processed);
  const pending = matching
    .filter((candidate) => candidate.validPackageMetadata)
    .filter((candidate) => !processedSet.has(candidateKey(candidate)))
    .slice(0, args.maxPackages);
  const processed = [];
  for (const candidate of pending) {
    const item = await processCandidate(candidate, args);
    processed.push(item);
    state.processed.push(candidateKey(candidate));
  }
  state.runs.push({
    at: new Date().toISOString(),
    candidateCount: candidates.length,
    validCandidateCount: candidates.filter((candidate) => candidate.validPackageMetadata).length,
    processedCount: processed.length,
  });
  state.runs = state.runs.slice(-50);
  state.processed = state.processed.slice(-500);
  await writeState(args.state, state);
  return {
    ok: true,
    complete: processed.some((item) => item.goalProof?.complete === true || item.intake.goalComplete),
    generatedAt: new Date().toISOString(),
    dir: path.resolve(args.dir),
    statePath: path.resolve(args.state),
    candidateCount: candidates.length,
    matchingCandidateCount: matching.length,
    validCandidateCount: candidates.filter((candidate) => candidate.validPackageMetadata).length,
    validMatchingCandidateCount: matching.filter((candidate) => candidate.validPackageMetadata).length,
    processedCount: processed.length,
    processed,
    idle: processed.length === 0,
    executePrivateUpload: args.executePrivateUpload,
    filters: {
      topic: args.topic || "",
      style: args.style || "",
      format: args.format || "",
      requireBrowserRender: args.requireBrowserRender === true,
      requireUploadTts: args.requireUploadTts === true,
      allowPreviewPackages: args.allowPreviewPackages === true,
      goalProof: args.goalProof === true,
      collectEvidence: args.collectEvidence === true,
      strictGoalProof: args.strictGoalProof === true,
      liveManifest: args.liveManifest === true,
      liveTts: args.liveTts === true,
      liveYoutubeAuth: args.liveYoutubeAuth === true,
    },
    note: args.executePrivateUpload
      ? "Watcher processed render packages, ran goal proof, collected evidence, and attempted explicit private upload execution."
      : "Watcher processes production-proof packages by default, then runs goal proof and evidence collection after intake. Private upload execution stays disabled unless --execute-private-upload is passed.",
  };
}

function printJson(payload) {
  console.log(JSON.stringify(payload, null, 2));
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const state = await readState(args.state);
  if (args.once) {
    printJson(await scanOnce(args, state));
    return;
  }
  printJson({
    ok: true,
    watching: true,
    dir: path.resolve(args.dir),
    intervalMs: args.intervalMs,
    executePrivateUpload: args.executePrivateUpload,
    filters: packageProofFilters(args),
    goalProof: args.goalProof === true,
    collectEvidence: args.collectEvidence === true,
    allowPreviewPackages: args.allowPreviewPackages === true,
    note: "Watching for production-proof browser render packages, then running intake, goal proof, and evidence collection. Stop with Ctrl-C.",
  });
  for (;;) {
    const payload = await scanOnce(args, state);
    if (payload.processedCount > 0) printJson(payload);
    await new Promise((resolve) => setTimeout(resolve, args.intervalMs));
  }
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
