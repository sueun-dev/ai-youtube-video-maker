#!/usr/bin/env node

import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { buildProofBundle } from "./build_proof_bundle.mjs";
import { requiredManifestContractVersion, requiredTtsAudioProofVersion } from "./upload_package_contract.mjs";
import { verifyUploadPackageFiles } from "./verify_upload_package.mjs";
import { receiptFilenameFor, runYouTubePrivateUpload } from "./youtube_private_upload.mjs";

const thisFile = fileURLToPath(import.meta.url);

function parseArgs(argv = []) {
  const args = {
    dir: process.cwd(),
    dryRunUpload: true,
    executePrivateUpload: false,
    strict: false,
    requireBrowserRender: true,
    requireUploadTts: true,
    allowPreviewPackages: false,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const item = argv[index];
    if (item === "--strict") {
      args.strict = true;
    } else if (item === "--no-dry-run-upload") {
      args.dryRunUpload = false;
    } else if (item === "--execute-private-upload" || item === "--execute-upload") {
      args.executePrivateUpload = true;
    } else if (item === "--allow-preview-packages") {
      args.allowPreviewPackages = true;
    } else if (item.startsWith("--") && item.includes("=")) {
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
  if (args.allowPreviewPackages) {
    args.requireBrowserRender = false;
    args.requireUploadTts = false;
  }
  return args;
}

function assignArg(args, key, value) {
  const normalized =
    key === "require-browser-render"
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
  )
    args[normalized] = value !== "false";
  else args[normalized] = value;
}

async function pathExists(filePath) {
  try {
    await stat(filePath);
    return true;
  } catch {
    return false;
  }
}

async function readJsonSafe(filePath) {
  try {
    return JSON.parse(await readFile(filePath, "utf8"));
  } catch {
    return null;
  }
}

async function listFiles(dir, { recursive = false, maxDepth = 2 } = {}, depth = 0) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;
    const entryPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (recursive && depth < maxDepth)
        files.push(...(await listFiles(entryPath, { recursive, maxDepth }, depth + 1)));
      continue;
    }
    if (entry.isFile()) files.push(entryPath);
  }
  return files;
}

function isBrowserPackageMetadata(metadata, filename) {
  const version = metadata?.manifestContractVersion || metadata?.contractVersion;
  return (
    /-metadata\.json$/i.test(filename) &&
    version === requiredManifestContractVersion &&
    typeof metadata?.videoFilename === "string" &&
    typeof metadata?.metadataFilename === "string" &&
    metadata.metadataFilename === path.basename(filename)
  );
}

function normalizedText(value) {
  return String(value || "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

function truthyOption(options, camelKey, dashKey = "") {
  return options?.[camelKey] === true || (dashKey && options?.[dashKey] === true);
}

function falseyOption(options, camelKey, dashKey = "") {
  return (
    options?.[camelKey] === false ||
    options?.[camelKey] === "false" ||
    (dashKey && (options?.[dashKey] === false || options?.[dashKey] === "false"))
  );
}

function allowsPreviewPackages(options = {}) {
  return truthyOption(options, "allowPreviewPackages", "allow-preview-packages");
}

function metadataFormat(metadata = {}) {
  return metadata.format || metadata.videoFormat || metadata.formatSpec?.id || metadata.youtube?.format || "";
}

function metadataQualityScore(metadata = {}) {
  const value =
    metadata.quality?.score ?? metadata.productionReadiness?.score ?? metadata.generationProof?.quality?.score ?? null;
  return Number.isFinite(Number(value)) ? Number(value) : null;
}

function summarizeMetadataCandidate(metadata = {}, filePath, fileStat) {
  const ttsSummary = metadata.tts?.audioProofSummary || {};
  const renderProvenance = metadata.render?.provenance?.mode || metadata.render?.provenance?.source || "";
  const uploadCapableTts =
    metadata.tts?.audioProofSummary?.passed === true &&
    metadata.tts?.audioProofSummary?.proofVersion === requiredTtsAudioProofVersion &&
    !["browser", "web-speech", "preview"].includes(String(metadata.tts?.provider || "").toLowerCase());
  return {
    path: filePath,
    filename: path.basename(filePath),
    validPackageMetadata: isBrowserPackageMetadata(metadata, filePath),
    manifestContractVersion: metadata?.manifestContractVersion || metadata?.contractVersion || null,
    topic: metadata?.topic || "",
    style: metadata?.style || "",
    format: metadataFormat(metadata),
    qualityScore: metadataQualityScore(metadata),
    videoFilename: metadata?.videoFilename || "",
    title: metadata?.youtube?.title || metadata?.title || "",
    renderProvenance,
    realBrowserRender: renderProvenance === "browser-mediarecorder",
    ttsProvider: metadata?.tts?.provider || "",
    ttsVoice: metadata?.tts?.voice || "",
    ttsProofVersion: ttsSummary.proofVersion || "",
    ttsAudioProofPassed: ttsSummary.passed === true,
    uploadCapableTts,
    sceneCount: Array.isArray(metadata?.scenes) ? metadata.scenes.length : 0,
    sourceCount: Array.isArray(metadata?.sources) ? metadata.sources.length : 0,
    mtimeMs: fileStat.mtimeMs,
  };
}

function candidateMatchesFilters(candidate, filters = {}) {
  const topic = normalizedText(filters.topic);
  const style = normalizedText(filters.style);
  const format = normalizedText(filters.format);
  if (topic && normalizedText(candidate.topic) !== topic) return false;
  if (style && normalizedText(candidate.style) !== style) return false;
  if (format && normalizedText(candidate.format) !== format) return false;
  if (truthyOption(filters, "requireBrowserRender", "require-browser-render") && candidate.realBrowserRender !== true)
    return false;
  if (truthyOption(filters, "requireUploadTts", "require-upload-tts") && candidate.uploadCapableTts !== true)
    return false;
  return true;
}

function packageFilters(args = {}) {
  const productionProofDefault = !allowsPreviewPackages(args);
  return {
    topic: args.topic || "",
    style: args.style || "",
    format: args.format || "",
    requireBrowserRender:
      productionProofDefault && !falseyOption(args, "requireBrowserRender", "require-browser-render"),
    requireUploadTts: productionProofDefault && !falseyOption(args, "requireUploadTts", "require-upload-tts"),
    allowPreviewPackages: allowsPreviewPackages(args),
  };
}

function hasActivePackageFilters(filters = {}) {
  return Boolean(
    normalizedText(filters.topic) ||
    normalizedText(filters.style) ||
    normalizedText(filters.format) ||
    filters.requireBrowserRender ||
    filters.requireUploadTts,
  );
}

async function discoverMetadataCandidates({ dir, recursive = false } = {}) {
  const rootDir = path.resolve(dir || process.cwd());
  const files = await listFiles(rootDir, { recursive });
  const candidates = [];
  for (const filePath of files.filter((file) => /-metadata\.json$/i.test(file))) {
    const metadata = await readJsonSafe(filePath);
    const fileStat = await stat(filePath);
    candidates.push(summarizeMetadataCandidate(metadata, filePath, fileStat));
  }
  return candidates.sort((a, b) => {
    if (a.validPackageMetadata !== b.validPackageMetadata) return a.validPackageMetadata ? -1 : 1;
    return b.mtimeMs - a.mtimeMs;
  });
}

async function resolveMetadataPath(args = {}) {
  const filters = packageFilters(args);
  const explicitMetadata = args.metadata || args.metadataPath;
  if (explicitMetadata) {
    const metadataPath = path.resolve(explicitMetadata);
    const metadata = await readJsonSafe(metadataPath);
    const fileStat = (await stat(metadataPath).catch(() => null)) || { mtimeMs: 0 };
    const candidate = metadata ? summarizeMetadataCandidate(metadata, metadataPath, fileStat) : null;
    const matches = candidate ? candidateMatchesFilters(candidate, filters) : !hasActivePackageFilters(filters);
    return {
      metadataPath: matches ? metadataPath : "",
      explicitMetadataPath: metadataPath,
      candidates: candidate ? [candidate] : [],
      matchingCandidates: candidate && matches ? [candidate] : [],
      filters,
    };
  }
  const rootDir = path.resolve(args.dir || process.cwd());
  const candidates = (await pathExists(rootDir))
    ? await discoverMetadataCandidates({ dir: rootDir, recursive: args.recursive === true })
    : [];
  const matching = candidates.filter((candidate) => candidateMatchesFilters(candidate, args));
  const selected = matching.find((candidate) => candidate.validPackageMetadata) || matching[0];
  return {
    metadataPath: selected?.path || "",
    candidates,
    matchingCandidates: matching,
    filters,
  };
}

async function resolveReceiptPath(metadataPath, metadata, explicitReceipt) {
  if (explicitReceipt) return path.resolve(explicitReceipt);
  const expected = path.join(path.dirname(metadataPath), receiptFilenameFor(metadata));
  return (await pathExists(expected)) ? expected : "";
}

function shouldExecutePrivateUpload(options = {}) {
  return (
    options.executePrivateUpload === true ||
    options.executeUpload === true ||
    options["execute-private-upload"] === true ||
    options["execute-upload"] === true
  );
}

function nextCommands({ metadataPath, receiptPath, proofBundlePath }) {
  const receiptArg = receiptPath ? ` --receipt ${receiptPath}` : "";
  return {
    verifyPackage: `npm run verify:package -- --metadata ${metadataPath}`,
    intakePackage: `npm run intake:package -- --metadata ${metadataPath}${receiptArg}`,
    proofBundle: `npm run bundle:proof -- --metadata ${metadataPath}${receiptArg} --output ${proofBundlePath}`,
    preflight: `npm run check:ready -- --metadata ${metadataPath}${receiptArg}`,
    dryRunUpload: `npm run upload:youtube -- --metadata ${metadataPath}`,
    executePrivateUpload: `npm run upload:youtube -- --metadata ${metadataPath} --execute`,
    intakeAndExecutePrivateUpload: `npm run intake:package -- --metadata ${metadataPath} --execute-private-upload`,
    strictAfterReceipt: `npm run audit:goal -- --strict --metadata ${metadataPath}${receiptArg} --live-youtube-auth`,
  };
}

async function intakePackage(options = {}) {
  const resolved = await resolveMetadataPath(options);
  if (!resolved.metadataPath) {
    return {
      ok: false,
      error: resolved.explicitMetadataPath
        ? `Metadata package does not match requested filters: ${resolved.explicitMetadataPath}`
        : `No matching *-metadata.json package metadata found in ${path.resolve(options.dir || process.cwd())}.`,
      explicitMetadataPath: resolved.explicitMetadataPath || "",
      filters: resolved.filters || {},
      candidates: resolved.candidates || [],
      matchingCandidates: resolved.matchingCandidates || [],
    };
  }

  const metadata = await readJsonSafe(resolved.metadataPath);
  if (!metadata) {
    return {
      ok: false,
      error: `Metadata is not valid JSON: ${resolved.metadataPath}`,
      metadataPath: resolved.metadataPath,
      candidates: resolved.candidates || [],
    };
  }

  let receiptPath = await resolveReceiptPath(resolved.metadataPath, metadata, options.receipt);
  const proofBundlePath = path.resolve(
    options.output ||
      path.join(
        path.dirname(resolved.metadataPath),
        path.basename(resolved.metadataPath).replace(/-metadata\.json$/i, "-final-proof-bundle.json"),
      ),
  );
  const verification = await verifyUploadPackageFiles({ metadataPath: resolved.metadataPath });
  const proofBundle = await buildProofBundle({
    metadataPath: resolved.metadataPath,
    receiptPath: receiptPath || undefined,
    outputPath: proofBundlePath,
    serverUrl: options["server-url"],
  });
  const dryRunUpload =
    options.dryRunUpload === false
      ? { skipped: true }
      : await runYouTubePrivateUpload({ metadataPath: resolved.metadataPath, execute: false });
  let privateUploadExecution = { skipped: true, reason: "not requested" };
  let finalProofBundle = proofBundle;
  const executePrivateUpload = shouldExecutePrivateUpload(options);
  if (executePrivateUpload) {
    if (verification.ok !== true || dryRunUpload.ok === false) {
      privateUploadExecution = {
        ok: false,
        skipped: true,
        reason: "package verification or upload dry-run failed",
        issues: [...(verification.issues || []), ...(dryRunUpload.issues || [])],
      };
    } else {
      try {
        const uploadResult = await runYouTubePrivateUpload({
          metadataPath: resolved.metadataPath,
          execute: true,
          receiptPath: options.receiptOutput || options["receipt-output"] || options.receipt,
          notifySubscribers: options.notifySubscribers === true || options["notify-subscribers"] === true,
          accessToken: options.accessToken,
          fetchImpl: options.fetchImpl,
        });
        privateUploadExecution = {
          ok: uploadResult.ok === true,
          skipped: false,
          dryRun: uploadResult.dryRun === true,
          receiptPath: uploadResult.receiptPath || "",
          videoId: uploadResult.videoId || "",
          videoUrl: uploadResult.videoUrl || "",
          privacyStatus: uploadResult.privacyStatus || "",
          captionId: uploadResult.captionId || "",
          issues: uploadResult.issues || [],
          executionMode: uploadResult.receipt?.executionMode || "",
        };
        if (uploadResult.ok === true && uploadResult.receiptPath) {
          receiptPath = uploadResult.receiptPath;
          finalProofBundle = await buildProofBundle({
            metadataPath: resolved.metadataPath,
            receiptPath,
            outputPath: proofBundlePath,
            serverUrl: options["server-url"],
          });
        }
      } catch (error) {
        privateUploadExecution = {
          ok: false,
          skipped: false,
          error: String(error?.message || error),
        };
      }
    }
  }
  const readyToExecutePrivateUpload = proofBundle.uploadReadyStatus === "ready-to-execute-private-upload";
  const privateUploadProven = finalProofBundle.uploadReadyStatus === "private-upload-proven";
  const goalComplete = finalProofBundle.uploadReadyStatus === "goal-complete";
  const ok =
    verification.ok === true &&
    finalProofBundle.ok === true &&
    dryRunUpload.ok !== false &&
    (!executePrivateUpload || privateUploadExecution.ok === true);

  return {
    ok,
    selected: {
      metadataPath: resolved.metadataPath,
      receiptPath,
      proofBundlePath,
      title: metadata.youtube?.title || metadata.title || "",
      videoFilename: metadata.videoFilename || "",
      sceneCount: Array.isArray(metadata.scenes) ? metadata.scenes.length : 0,
      sourceCount: Array.isArray(metadata.sources) ? metadata.sources.length : 0,
      renderProvenance: metadata.render?.provenance?.mode || "",
      ttsProvider: metadata.tts?.provider || "",
      ttsVoice: metadata.tts?.voice || "",
    },
    candidates: resolved.candidates || [],
    matchingCandidates: resolved.matchingCandidates || [],
    verification: {
      ok: verification.ok,
      issues: verification.issues || [],
      fileLabels: Object.keys(verification.files || {}),
    },
    proofBundle: {
      ok: finalProofBundle.ok,
      uploadReadyStatus: finalProofBundle.uploadReadyStatus,
      packageProofReady: finalProofBundle.packageProofReady,
      privateUploadAuthReady: finalProofBundle.privateUploadAuthReady,
      privateUploadProven: finalProofBundle.privateUploadProven,
      goalComplete: finalProofBundle.goalComplete,
      missingProof: finalProofBundle.preflight?.missingProof || [],
      outputPath: finalProofBundle.outputPath || proofBundlePath,
    },
    dryRunUpload: {
      ok: dryRunUpload.ok,
      skipped: dryRunUpload.skipped === true,
      issues: dryRunUpload.issues || [],
      status: dryRunUpload.status || "",
      note: dryRunUpload.note || "",
    },
    privateUploadExecution,
    ready: {
      uploadPackageVerified: verification.ok === true,
      readyToExecutePrivateUpload,
      privateUploadProven,
      goalComplete,
    },
    commands: nextCommands({ metadataPath: resolved.metadataPath, receiptPath, proofBundlePath }),
    filters: resolved.filters || packageFilters(options),
    note: allowsPreviewPackages(options)
      ? "Package intake is allowing preview/offline packages for diagnostics. This cannot complete production readiness."
      : "Package intake requires production browser render and upload-capable TTS package proof by default, writes a final proof bundle, and keeps private upload proof separate from package proof.",
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const result = await intakePackage(args);
  const output = JSON.stringify(result, null, 2);
  if (
    !result.ok ||
    (args.strict &&
      !["ready-to-execute-private-upload", "private-upload-proven", "goal-complete"].includes(
        result.proofBundle?.uploadReadyStatus,
      ))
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

export {
  candidateMatchesFilters,
  discoverMetadataCandidates,
  intakePackage,
  packageFilters,
  parseArgs,
  resolveMetadataPath,
  summarizeMetadataCandidate,
};
