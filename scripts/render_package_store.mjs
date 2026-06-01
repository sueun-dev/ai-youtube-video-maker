#!/usr/bin/env node

import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

import { requiredManifestContractVersion } from "./upload_package_contract.mjs";

const execFileAsync = promisify(execFile);
const defaultRoot = fileURLToPath(new URL("..", import.meta.url));

function safePackageFilename(value) {
  const filename = String(value || "").trim();
  if (
    !filename ||
    filename !== path.basename(filename) ||
    filename.startsWith(".") ||
    filename.includes("\0") ||
    filename.length > 220
  ) {
    throw new Error(`Unsafe package filename: ${filename || "missing"}`);
  }
  return filename;
}

function packageArtifactBase(metadata = {}) {
  const metadataFilename = safePackageFilename(metadata.metadataFilename || "video-metadata.json");
  return (
    metadataFilename
      .replace(/-metadata\.json$/i, "")
      .replace(/[^a-zA-Z0-9가-힣._-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 120) || "video-package"
  );
}

function packageSaveTimestamp(now = new Date()) {
  return now.toISOString().replace(/[:.]/g, "-");
}

function sha256Buffer(buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

function decodePackageFile(file = {}) {
  const base64 = String(file.base64 || "").replace(/^data:[^,]+,/, "");
  if (!base64 || !/^[a-zA-Z0-9+/=\s]+$/.test(base64)) {
    throw new Error(`Package file ${file.filename || "missing"} has invalid base64 data.`);
  }
  const buffer = Buffer.from(base64, "base64");
  const expectedBytes = Number(file.byteLength || 0);
  if (expectedBytes > 0 && expectedBytes !== buffer.length) {
    throw new Error(`Package file ${file.filename || "missing"} byte length mismatch.`);
  }
  return buffer;
}

function extractJson(text = "") {
  const raw = String(text || "").trim();
  try {
    return JSON.parse(raw);
  } catch {
    const start = raw.indexOf("{");
    const end = raw.lastIndexOf("}");
    if (start >= 0 && end > start) return JSON.parse(raw.slice(start, end + 1));
    throw new Error("Command did not return JSON.");
  }
}

async function runPackageIntake(
  metadataPath,
  { rootDir = defaultRoot, serverUrl = "http://127.0.0.1:5173", env = process.env, allowPreviewPackages = false } = {},
) {
  try {
    const { stdout } = await execFileAsync(
      process.execPath,
      [
        "scripts/package_intake.mjs",
        ...(allowPreviewPackages ? ["--allow-preview-packages"] : []),
        "--metadata",
        metadataPath,
        "--server-url",
        serverUrl,
      ],
      {
        cwd: rootDir,
        env,
        timeout: 120000,
        maxBuffer: 20 * 1024 * 1024,
      },
    );
    return extractJson(stdout);
  } catch (error) {
    return {
      ok: false,
      error: String(error.stderr || error.stdout || error.message || error).slice(0, 1200),
    };
  }
}

async function saveBrowserRenderPackage({
  body = {},
  rootDir = defaultRoot,
  outputDir,
  serverUrl = "http://127.0.0.1:5173",
  env = process.env,
  now = new Date(),
  runIntake = true,
  allowPreviewPackages = false,
  expectedServerIdentity = null,
} = {}) {
  const files = Array.isArray(body.files) ? body.files : [];
  if (!files.length) throw new Error("Missing package files.");

  const metadataFilename = safePackageFilename(
    body.metadataFilename || files.find((file) => /-metadata\.json$/i.test(file.filename || ""))?.filename,
  );
  const metadataFile = files.find((file) => safePackageFilename(file.filename) === metadataFilename);
  if (!metadataFile) throw new Error(`Missing metadata file ${metadataFilename}.`);

  const metadata = JSON.parse(decodePackageFile(metadataFile).toString("utf8"));
  if (metadata.manifestContractVersion !== requiredManifestContractVersion) {
    throw new Error(`Package contract mismatch: ${metadata.manifestContractVersion || "missing"}.`);
  }
  if (metadata.metadataFilename !== metadataFilename) {
    throw new Error("Metadata filename does not match metadata.metadataFilename.");
  }
  if (expectedServerIdentity?.sourceFingerprint) {
    const packageFingerprint = metadata.serverRuntime?.sourceFingerprint || "";
    if (packageFingerprint !== expectedServerIdentity.sourceFingerprint) {
      throw new Error("Package server source fingerprint does not match the running server.");
    }
  }
  const expectedVideoFilename = safePackageFilename(metadata.videoFilename);
  if (!files.some((file) => safePackageFilename(file.filename) === expectedVideoFilename)) {
    throw new Error(`Missing rendered WebM file ${expectedVideoFilename}.`);
  }

  const packageRoot = outputDir || path.join(rootDir, "render-packages");
  const packageDir = path.join(packageRoot, `${packageArtifactBase(metadata)}-${packageSaveTimestamp(now)}`);
  await mkdir(packageDir, { recursive: true });

  const written = [];
  const seen = new Set();
  for (const file of files) {
    const filename = safePackageFilename(file.filename);
    if (seen.has(filename)) throw new Error(`Duplicate package file: ${filename}`);
    seen.add(filename);
    const buffer = decodePackageFile(file);
    await writeFile(path.join(packageDir, filename), buffer);
    written.push({
      filename,
      bytes: buffer.length,
      sha256: sha256Buffer(buffer),
      mimeType: String(file.mimeType || ""),
    });
  }

  const metadataPath = path.join(packageDir, metadataFilename);
  const intake = runIntake
    ? await runPackageIntake(metadataPath, { rootDir, serverUrl, env, allowPreviewPackages })
    : { skipped: true };
  const saveReceipt = {
    ok: intake.ok !== false,
    contractVersion: requiredManifestContractVersion,
    createdAt: new Date().toISOString(),
    source: "server-render-package-save",
    packageDir,
    metadataPath,
    metadataFilename,
    videoFilename: metadata.videoFilename || "",
    renderProvenance: metadata.render?.provenance?.mode || "",
    ttsProvider: metadata.tts?.provider || "",
    ttsVoice: metadata.tts?.voice || "",
    serverRuntime: {
      packageSourceFingerprint: metadata.serverRuntime?.sourceFingerprint || "",
      expectedSourceFingerprint: expectedServerIdentity?.sourceFingerprint || "",
      sourceFingerprintBound: expectedServerIdentity?.sourceFingerprint
        ? metadata.serverRuntime?.sourceFingerprint === expectedServerIdentity.sourceFingerprint
        : null,
      manifestContractVersion: metadata.serverRuntime?.manifestContractVersion || "",
    },
    productionJob: {
      id: metadata.productionJob?.id || "",
      contractVersion: metadata.productionJob?.contractVersion || "",
      renderUrl: metadata.productionJob?.renderUrl || "",
      checkedAt: metadata.productionJobCheckedAt || "",
      requestJobId: metadata.generationProof?.request?.productionJobId || "",
      requestJobHash: metadata.generationProof?.request?.productionJobHash || "",
      bodyBound:
        JSON.stringify(metadata.generationProof?.productionJob || {}) === JSON.stringify(metadata.productionJob || {}),
      checkedAtBound: metadata.generationProof?.productionJobCheckedAt === metadata.productionJobCheckedAt,
      expectedPackageFilters: metadata.productionJob?.expectedPackageFilters || {},
    },
    fileCount: written.length,
    files: Object.fromEntries(
      written.map((file) => [
        file.filename,
        {
          bytes: file.bytes,
          sha256: file.sha256,
          mimeType: file.mimeType,
        },
      ]),
    ),
    intake: {
      ok: intake.ok !== false,
      uploadReadyStatus: intake.proofBundle?.uploadReadyStatus || "",
      packageProofReady: intake.proofBundle?.packageProofReady === true,
      privateUploadProven: intake.proofBundle?.privateUploadProven === true,
      goalComplete: intake.proofBundle?.goalComplete === true,
      proofBundlePath: intake.proofBundle?.outputPath || "",
      missingProof: intake.proofBundle?.missingProof || [],
    },
    note: "Server-side receipt for the browser render package save. It records exact received file hashes before any private YouTube upload proof exists.",
  };
  const saveReceiptPath = path.join(packageDir, `${packageArtifactBase(metadata)}-server-save-receipt.json`);
  await writeFile(saveReceiptPath, `${JSON.stringify(saveReceipt, null, 2)}\n`);
  return {
    ok: intake.ok !== false,
    saved: true,
    packageDir,
    metadataPath,
    saveReceiptPath,
    fileCount: written.length,
    files: written,
    saveReceipt,
    intake,
    commands: {
      intake: `npm run intake:package -- --metadata ${metadataPath}`,
      verifyPackage: `npm run verify:package -- --metadata ${metadataPath}`,
      executePrivateUpload: `npm run upload:youtube -- --metadata ${metadataPath} --execute`,
    },
    note: "Browser render package was saved locally. Intake proof still separates package verification from real private YouTube upload proof.",
  };
}

export { decodePackageFile, packageArtifactBase, runPackageIntake, safePackageFilename, saveBrowserRenderPackage };
