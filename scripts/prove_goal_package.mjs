#!/usr/bin/env node

import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { objectiveRepairPlan, objectiveRequirementCoverage } from "./objective_requirements.mjs";
import { intakePackage, packageFilters, resolveMetadataPath as resolvePackageMetadataPath } from "./package_intake.mjs";
import { receiptFilenameFor, runYouTubePrivateUpload } from "./youtube_private_upload.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));

function parseArgs(argv = []) {
  const args = {
    dir: path.join(root, "render-packages"),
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
    else if (item === "--execute-private-upload") args.executePrivateUpload = true;
    else if (item === "--allow-preview-packages") args.allowPreviewPackages = true;
    else if (item.startsWith("--") && item.includes("=")) {
      const [key, ...valueParts] = item.slice(2).split("=");
      const value = valueParts.join("=");
      if (key === "server-url") args.serverUrl = value;
      else if (key === "require-browser-render") args.requireBrowserRender = value !== "false";
      else if (key === "require-upload-tts") args.requireUploadTts = value !== "false";
      else if (key === "allow-preview-packages") args.allowPreviewPackages = value !== "false";
      else args[key] = value;
    } else if (item.startsWith("--")) {
      const key = item.slice(2);
      const next = argv[index + 1];
      if (!next || next.startsWith("--")) args[key === "server-url" ? "serverUrl" : key] = true;
      else {
        if (key === "server-url") args.serverUrl = next;
        else if (key === "require-browser-render") args.requireBrowserRender = next !== "false";
        else if (key === "require-upload-tts") args.requireUploadTts = next !== "false";
        else if (key === "allow-preview-packages") args.allowPreviewPackages = next !== "false";
        else args[key] = next;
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

async function readJson(filePath) {
  return JSON.parse(await readFile(filePath, "utf8"));
}

async function resolveMetadataPath(args = {}) {
  return resolvePackageMetadataPath(args);
}

async function resolveReceiptPath({ args, metadataPath, metadata } = {}) {
  if (args.receipt) return path.resolve(args.receipt);
  const expected = path.join(path.dirname(metadataPath), receiptFilenameFor(metadata));
  return existsSync(expected) ? expected : "";
}

function preflightArgs({ args, metadataPath, receiptPath } = {}) {
  const output = ["--server-url", args.serverUrl, "--metadata", metadataPath];
  if (receiptPath) output.push("--receipt", receiptPath);
  for (const key of ["topic", "style", "format"]) {
    if (args[key]) output.push(`--${key}`, String(args[key]));
  }
  if (args.requireBrowserRender === true || args["require-browser-render"] === true)
    output.push("--require-browser-render");
  if (args.requireUploadTts === true || args["require-upload-tts"] === true) output.push("--require-upload-tts");
  if (args.liveManifest) output.push("--live-manifest");
  if (args.liveTts) output.push("--live-tts");
  if (args.liveYoutubeAuth) output.push("--live-youtube-auth");
  return output;
}

function objectiveAuditArgs({ args, metadataPath, receiptPath } = {}) {
  const output = ["--server-url", args.serverUrl, "--metadata", metadataPath];
  if (receiptPath) output.push("--receipt", receiptPath);
  for (const key of ["topic", "style", "format"]) {
    if (args[key]) output.push(`--${key}`, String(args[key]));
  }
  if (args.requireBrowserRender === true || args["require-browser-render"] === true)
    output.push("--require-browser-render");
  if (args.requireUploadTts === true || args["require-upload-tts"] === true) output.push("--require-upload-tts");
  if (args.liveManifest) output.push("--live-manifest");
  if (args.liveTts) output.push("--live-tts");
  if (args.liveYoutubeAuth) output.push("--live-youtube-auth");
  if (args.strict) output.push("--strict");
  return output;
}

function nextCommands({ metadataPath, receiptPath } = {}) {
  const receiptArg = receiptPath ? ` --receipt ${receiptPath}` : "";
  return {
    intake: `npm run intake:package -- --metadata ${metadataPath}${receiptArg}`,
    preflight: `npm run check:ready -- --metadata ${metadataPath}${receiptArg}`,
    auditGoal: `npm run audit:goal -- --metadata ${metadataPath}${receiptArg} --live-youtube-auth`,
    executePrivateUpload: `npm run upload:youtube -- --metadata ${metadataPath} --execute`,
    strictGoalProof: `npm run prove:goal -- --metadata ${metadataPath}${receiptArg} --live-youtube-auth --strict`,
  };
}

async function maybeExecutePrivateUpload({ args, metadataPath, receiptPath } = {}) {
  if (!args.executePrivateUpload) return { skipped: true, receiptPath };
  const result = await runYouTubePrivateUpload({
    metadataPath,
    receiptPath: receiptPath || args.receipt,
    execute: true,
    notifySubscribers: false,
  });
  return result;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const resolved = await resolveMetadataPath(args);
  if (!resolved.metadataPath) {
    const payload = {
      ok: false,
      complete: false,
      error: `No matching render package metadata found in ${path.resolve(args.dir)}.`,
      filters: resolved.filters || packageFilters(args),
      candidates: resolved.candidates || [],
      matchingCandidates: resolved.matchingCandidates || [],
      commands: {
        render: "Open the app, generate a topic, click Render WebM, then rerun npm run prove:goal.",
        manualIntake: "npm run intake:package -- --dir render-packages --recursive",
      },
    };
    console.error(JSON.stringify(payload, null, 2));
    process.exit(args.strict ? 1 : 0);
  }

  const metadataPath = path.resolve(resolved.metadataPath);
  const metadata = await readJson(metadataPath);
  let receiptPath = await resolveReceiptPath({ args, metadataPath, metadata });
  const uploadExecution = await maybeExecutePrivateUpload({ args, metadataPath, receiptPath });
  if (uploadExecution?.receiptPath) receiptPath = uploadExecution.receiptPath;

  const intake = await intakePackage({
    metadata: metadataPath,
    receipt: receiptPath || undefined,
    "server-url": args.serverUrl,
    ...packageFilters(args),
  });
  const preflightRun = await runNode(
    path.join(root, "scripts/production_readiness_preflight.mjs"),
    preflightArgs({ args, metadataPath, receiptPath }),
  );
  const auditRun = await runNode(
    path.join(root, "scripts/objective_completion_audit.mjs"),
    objectiveAuditArgs({ args, metadataPath, receiptPath }),
  );
  const preflight = parseJson(preflightRun.stdout || preflightRun.stderr);
  const objectiveAudit = parseJson(auditRun.stdout || auditRun.stderr);
  const objectiveCoverage = objectiveRequirementCoverage(objectiveAudit?.requirements || []);
  const complete = objectiveAudit?.complete === true;
  const missingProof = [...(intake.proofBundle?.missingProof || []), ...(preflight?.missingProof || [])];
  const repairPlan = objectiveRepairPlan({
    objectiveCoverage,
    requirements: objectiveAudit?.requirements || [],
    missingProof,
    selectedPackage: {
      metadataPath,
      receiptPath,
      title: metadata.youtube?.title || metadata.title || "",
      renderProvenance: metadata.render?.provenance?.mode || "",
      ttsProvider: metadata.tts?.provider || "",
      ttsVoice: metadata.tts?.voice || "",
    },
    serverUrl: args.serverUrl,
  });

  const payload = {
    ok: intake.ok === true && preflightRun.ok === true && (!args.strict || complete),
    complete,
    generatedAt: new Date().toISOString(),
    selected: {
      metadataPath,
      receiptPath,
      title: metadata.youtube?.title || metadata.title || "",
      videoFilename: metadata.videoFilename || "",
      renderProvenance: metadata.render?.provenance?.mode || "",
      ttsProvider: metadata.tts?.provider || "",
      ttsVoice: metadata.tts?.voice || "",
    },
    uploadExecution: {
      attempted: args.executePrivateUpload === true,
      ok: uploadExecution.ok === true,
      skipped: uploadExecution.skipped === true,
      receiptPath: uploadExecution.receiptPath || receiptPath || "",
      executionMode: uploadExecution.receipt?.executionMode || "",
      videoUrl: uploadExecution.videoUrl || "",
      issues: uploadExecution.issues || [],
    },
    intake: {
      ok: intake.ok,
      uploadReadyStatus: intake.proofBundle?.uploadReadyStatus || "",
      packageProofReady: intake.proofBundle?.packageProofReady === true,
      privateUploadProven: intake.proofBundle?.privateUploadProven === true,
      goalComplete: intake.proofBundle?.goalComplete === true,
      proofBundlePath: intake.proofBundle?.outputPath || "",
      missingProof: intake.proofBundle?.missingProof || [],
    },
    preflight: {
      ok: preflightRun.ok,
      ready: preflight?.ready === true,
      missingProof: preflight?.missingProof || [],
    },
    objectiveAudit: {
      ok: auditRun.ok,
      complete,
      requirements: objectiveAudit?.requirements || [],
    },
    objectiveCoverage,
    repairPlan,
    candidates: resolved.candidates || [],
    matchingCandidates: resolved.matchingCandidates || [],
    filters: resolved.filters || packageFilters(args),
    commands: nextCommands({ metadataPath, receiptPath }),
    note: args.allowPreviewPackages
      ? "Goal proof run is allowing preview/offline packages for diagnostics. This cannot complete the production objective."
      : "Goal proof run requires production browser render and upload-capable TTS package proof by default. It only performs a real YouTube upload when --execute-private-upload is passed.",
  };

  const output = JSON.stringify(payload, null, 2);
  if (!payload.ok || (args.strict && !complete)) {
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
