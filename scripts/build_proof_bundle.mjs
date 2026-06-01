#!/usr/bin/env node

import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { requiredManifestContractVersion } from "./upload_package_contract.mjs";
import { verifyUploadPackageFiles } from "./verify_upload_package.mjs";
import { validateUploadReceipt, validateUploadReceiptPackageHashes } from "./youtube_private_upload.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const thisFile = fileURLToPath(import.meta.url);

function parseArgs(argv = []) {
  const args = { strict: false };
  for (let index = 0; index < argv.length; index += 1) {
    const item = argv[index];
    if (item === "--strict") {
      args.strict = true;
    } else if (item.startsWith("--") && item.includes("=")) {
      const [key, ...valueParts] = item.slice(2).split("=");
      args[key] = valueParts.join("=");
    } else if (item.startsWith("--")) {
      const key = item.slice(2);
      const next = argv[index + 1];
      if (!next || next.startsWith("--")) args[key] = true;
      else {
        args[key] = next;
        index += 1;
      }
    }
  }
  return args;
}

function parseJsonOutput(text) {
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

function runNode(scriptPath, args = []) {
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
    child.on("error", (error) => resolve({ ok: false, code: null, stdout, stderr: String(error.message || error) }));
    child.on("close", (code) => resolve({ ok: code === 0, code, stdout, stderr }));
  });
}

function hashFile(filePath) {
  return new Promise((resolve, reject) => {
    const hash = createHash("sha256");
    const stream = createReadStream(filePath);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("error", reject);
    stream.on("end", () => resolve(hash.digest("hex")));
  });
}

function gateMap(preflight = {}) {
  return new Map((preflight.gates || []).map((gate) => [gate.id, gate]));
}

function requirementMap(goalAudit = {}) {
  return new Map((goalAudit.requirements || []).map((item) => [item.id, item]));
}

function summarizeGates(preflight = {}) {
  return Object.fromEntries(
    (preflight.gates || []).map((gate) => [
      gate.id,
      {
        status: gate.status,
        detail: gate.detail,
      },
    ]),
  );
}

function defaultOutputPath(metadataPath, metadata = {}) {
  const baseDir = path.dirname(path.resolve(metadataPath));
  const metadataFilename = metadata.metadataFilename || path.basename(metadataPath);
  return path.join(baseDir, metadataFilename.replace(/-metadata\.json$/i, "-final-proof-bundle.json"));
}

async function hashVerifiedFiles(files = {}) {
  const entries = await Promise.all(
    Object.entries(files).map(async ([label, file]) => [
      label,
      {
        filename: path.basename(file.path || ""),
        bytes: file.bytes,
        sha256: file.path && existsSync(file.path) ? await hashFile(file.path) : null,
      },
    ]),
  );
  return Object.fromEntries(entries);
}

async function buildProofBundle({ metadataPath, receiptPath, outputPath, serverUrl } = {}) {
  if (!metadataPath) throw new Error("Missing --metadata path.");
  const resolvedMetadataPath = path.resolve(metadataPath);
  const metadata = JSON.parse(await readFile(resolvedMetadataPath, "utf8"));
  const verification = await verifyUploadPackageFiles({ metadataPath: resolvedMetadataPath });
  const preflightArgs = ["--metadata", resolvedMetadataPath];
  if (receiptPath) preflightArgs.push("--receipt", path.resolve(receiptPath));
  if (serverUrl) preflightArgs.push("--server-url", String(serverUrl));
  const [preflightRun, goalAuditRun] = await Promise.all([
    runNode(path.join(root, "scripts/production_readiness_preflight.mjs"), preflightArgs),
    runNode(path.join(root, "scripts/objective_completion_audit.mjs"), preflightArgs),
  ]);
  const preflight = parseJsonOutput(preflightRun.stdout || preflightRun.stderr) || {};
  const goalAudit = parseJsonOutput(goalAuditRun.stdout || goalAuditRun.stderr) || {};
  const gates = gateMap(preflight);
  const requirements = requirementMap(goalAudit);
  const fileHashes = await hashVerifiedFiles(verification.files);
  let receipt = null;
  let receiptIssues = [];
  if (receiptPath) {
    receipt = JSON.parse(await readFile(path.resolve(receiptPath), "utf8"));
    receiptIssues = validateUploadReceipt(receipt, metadata);
    receiptIssues.push(
      ...(await validateUploadReceiptPackageHashes(receipt, metadata, {
        metadataPath: resolvedMetadataPath,
      })),
    );
  }
  const packageProofReady = [
    "browser-render-package",
    "ai-manifest-route",
    "tts-upload-provider",
    "source-freshness-proof",
    "decision-audit-integrity",
    "objective-audit-integrity",
  ].every((id) => gates.get(id)?.status === "passed");
  const privateUploadAuthReady = ["ready", "passed"].includes(gates.get("youtube-private-upload-auth")?.status);
  const privateUploadProven =
    requirements.get("private_youtube_upload")?.status === "passed" &&
    receipt?.executionMode === "youtube-api" &&
    receiptIssues.length === 0;
  const uploadReadyStatus = goalAudit.complete
    ? "goal-complete"
    : privateUploadProven
      ? "private-upload-proven"
      : packageProofReady && privateUploadAuthReady
        ? "ready-to-execute-private-upload"
        : packageProofReady
          ? "package-proof-ready-auth-or-upload-missing"
          : "not-ready";
  const bundle = {
    ok: verification.ok === true && preflight.ok === true && goalAudit.ok === true,
    contractVersion: requiredManifestContractVersion,
    createdAt: new Date().toISOString(),
    uploadReadyStatus,
    packageProofReady,
    privateUploadAuthReady,
    privateUploadProven,
    goalComplete: goalAudit.complete === true,
    metadata: {
      filename: path.basename(resolvedMetadataPath),
      title: metadata.youtube?.title || metadata.title || "",
      videoFilename: metadata.videoFilename || "",
      sceneCount: Array.isArray(metadata.scenes) ? metadata.scenes.length : 0,
      sourceCount: Array.isArray(metadata.sources) ? metadata.sources.length : 0,
      ttsProvider: metadata.tts?.provider || "",
      ttsVoice: metadata.tts?.voice || "",
      render: metadata.render || {},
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
    },
    files: fileHashes,
    verification: {
      ok: verification.ok,
      issues: verification.issues,
      fileLabels: Object.keys(verification.files || {}),
    },
    preflight: {
      ready: preflight.ready === true,
      strict: preflight.strict === true,
      gates: summarizeGates(preflight),
      missingProof: preflight.missingProof || [],
    },
    objectiveAudit: {
      complete: goalAudit.complete === true,
      requirements: Object.fromEntries(
        (goalAudit.requirements || []).map((item) => [
          item.id,
          {
            status: item.status,
            evidence: item.evidence,
          },
        ]),
      ),
    },
    receipt: {
      present: Boolean(receipt),
      filename: receiptPath ? path.basename(receiptPath) : "",
      executionMode: receipt?.executionMode || "",
      videoId: receipt?.videoId || "",
      videoUrl: receipt?.videoUrl || "",
      privacyStatus: receipt?.privacyStatus || "",
      publicReleaseAllowed: receipt?.publicReleaseAllowed === true,
      productionProof: privateUploadProven,
      issues: receiptIssues,
    },
    commands: {
      verifyPackage: `npm run verify:package -- --metadata ${resolvedMetadataPath}`,
      preflight: `npm run preflight:production -- --metadata ${resolvedMetadataPath}${receiptPath ? ` --receipt ${path.resolve(receiptPath)}` : ""}`,
      auditGoal: `npm run audit:goal -- --metadata ${resolvedMetadataPath}${receiptPath ? ` --receipt ${path.resolve(receiptPath)}` : ""}`,
      privateUpload: `npm run upload:youtube -- --metadata ${resolvedMetadataPath} --execute`,
    },
    note: "This proof bundle is a portable evidence index. It does not make a mock upload production-ready; real completion still requires a youtube-api receipt and human review.",
  };
  if (outputPath) {
    await writeFile(path.resolve(outputPath), `${JSON.stringify(bundle, null, 2)}\n`);
    bundle.outputPath = path.resolve(outputPath);
  }
  return bundle;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const metadataPath = args.metadata;
  if (!metadataPath) {
    console.error(
      "Usage: npm run bundle:proof -- --metadata path/to/video-metadata.json [--receipt path/to/youtube-upload-receipt.json --output path/to/proof-bundle.json]",
    );
    process.exit(1);
  }
  const outputPath =
    args.output === true
      ? defaultOutputPath(metadataPath, JSON.parse(await readFile(path.resolve(metadataPath), "utf8")))
      : args.output;
  const bundle = await buildProofBundle({
    metadataPath,
    receiptPath: args.receipt,
    outputPath,
    serverUrl: args["server-url"],
  });
  const output = JSON.stringify(bundle, null, 2);
  if (
    args.strict &&
    !["ready-to-execute-private-upload", "private-upload-proven", "goal-complete"].includes(bundle.uploadReadyStatus)
  ) {
    console.error(output);
    process.exit(1);
  }
  console.log(output);
}

if (path.resolve(process.argv[1] || "") === thisFile) {
  main().catch((error) => {
    console.error(
      JSON.stringify(
        {
          ok: false,
          error: String(error?.message || error),
        },
        null,
        2,
      ),
    );
    process.exit(1);
  });
}

export { buildProofBundle };
