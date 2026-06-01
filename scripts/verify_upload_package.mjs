import fs from "node:fs";
import { createHash } from "node:crypto";
import { open, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { requiredManifestContractVersion, validateUploadPackageMetadata } from "./upload_package_contract.mjs";

function parseArgs(argv = []) {
  const args = {};
  for (let index = 0; index < argv.length; index += 1) {
    const item = argv[index];
    if (item.startsWith("--") && item.includes("=")) {
      const [key, ...valueParts] = item.slice(2).split("=");
      args[key] = valueParts.join("=");
    } else if (item.startsWith("--")) {
      const key = item.slice(2);
      args[key] = argv[index + 1];
      index += 1;
    }
  }
  return args;
}

async function readJson(filePath) {
  return JSON.parse(await readFile(filePath, "utf8"));
}

function compactText(value) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim();
}

function sameJson(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

async function readFileHeader(filePath, length = 4) {
  const handle = await open(filePath, "r");
  try {
    const buffer = Buffer.alloc(length);
    const { bytesRead } = await handle.read(buffer, 0, length, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}

function hasWebmEbmlHeader(buffer) {
  return buffer?.length >= 4 && buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3;
}

function resolvePackagePaths({
  metadataPath,
  metadata,
  videoPath,
  descriptionPath,
  vttPath,
  srtPath,
  uploadRequestPath,
  thumbnailPath,
  thumbnailSpecPath,
  generationProofPath,
  claimLedgerPath,
  sourceAuditPath,
  uploadStatePath,
  renderProofPath,
  visualTreatmentPath,
  decisionAuditPath,
  performanceFeedbackPath,
  objectiveAuditPath,
  proofBundlePath,
}) {
  const baseDir = metadataPath ? path.dirname(path.resolve(metadataPath)) : process.cwd();
  return {
    metadataPath: metadataPath ? path.resolve(metadataPath) : "",
    videoPath: path.resolve(videoPath || path.join(baseDir, metadata.videoFilename || "")),
    descriptionPath: path.resolve(descriptionPath || path.join(baseDir, metadata.descriptionFilename || "")),
    vttPath: path.resolve(vttPath || path.join(baseDir, metadata.captions?.vtt || "")),
    srtPath: path.resolve(srtPath || path.join(baseDir, metadata.captions?.srt || "")),
    thumbnailPath: path.resolve(thumbnailPath || path.join(baseDir, metadata.thumbnailFilename || "")),
    thumbnailSpecPath: path.resolve(thumbnailSpecPath || path.join(baseDir, metadata.thumbnailSpecFilename || "")),
    uploadRequestPath: path.resolve(uploadRequestPath || path.join(baseDir, metadata.uploadRequestFilename || "")),
    generationProofPath: path.resolve(
      generationProofPath || path.join(baseDir, metadata.generationProofFilename || ""),
    ),
    claimLedgerPath: path.resolve(claimLedgerPath || path.join(baseDir, metadata.claimLedgerFilename || "")),
    sourceAuditPath: path.resolve(sourceAuditPath || path.join(baseDir, metadata.sourceAuditFilename || "")),
    uploadStatePath: path.resolve(uploadStatePath || path.join(baseDir, metadata.uploadStateFilename || "")),
    renderProofPath: path.resolve(renderProofPath || path.join(baseDir, metadata.renderProofFilename || "")),
    visualTreatmentPath: path.resolve(
      visualTreatmentPath || path.join(baseDir, metadata.visualTreatmentFilename || ""),
    ),
    decisionAuditPath: path.resolve(decisionAuditPath || path.join(baseDir, metadata.decisionAuditFilename || "")),
    performanceFeedbackPath: path.resolve(
      performanceFeedbackPath || path.join(baseDir, metadata.performanceFeedbackFilename || ""),
    ),
    objectiveAuditPath: path.resolve(objectiveAuditPath || path.join(baseDir, metadata.objectiveAuditFilename || "")),
    proofBundlePath: path.resolve(proofBundlePath || path.join(baseDir, metadata.proofBundleFilename || "")),
  };
}

function expectedFiles(metadata, paths) {
  return [
    ["video", paths.videoPath, metadata.videoFilename],
    ["description", paths.descriptionPath, metadata.descriptionFilename],
    ["captions.vtt", paths.vttPath, metadata.captions?.vtt],
    ["captions.srt", paths.srtPath, metadata.captions?.srt],
    ["thumbnail", paths.thumbnailPath, metadata.thumbnailFilename],
    ["thumbnail-spec", paths.thumbnailSpecPath, metadata.thumbnailSpecFilename],
    ["youtube-upload-request", paths.uploadRequestPath, metadata.uploadRequestFilename],
    ["generation-proof", paths.generationProofPath, metadata.generationProofFilename],
    ["claim-ledger", paths.claimLedgerPath, metadata.claimLedgerFilename],
    ["source-audit", paths.sourceAuditPath, metadata.sourceAuditFilename],
    ["upload-state", paths.uploadStatePath, metadata.uploadStateFilename],
    ["render-proof", paths.renderProofPath, metadata.renderProofFilename],
    ["visual-treatment", paths.visualTreatmentPath, metadata.visualTreatmentFilename],
    ["decision-audit", paths.decisionAuditPath, metadata.decisionAuditFilename],
    ["performance-feedback", paths.performanceFeedbackPath, metadata.performanceFeedbackFilename],
    ["objective-audit", paths.objectiveAuditPath, metadata.objectiveAuditFilename],
    ["proof-bundle", paths.proofBundlePath, metadata.proofBundleFilename],
  ];
}

async function sha256File(filePath) {
  const hash = createHash("sha256");
  hash.update(await readFile(filePath));
  return hash.digest("hex");
}

function expectedProofBundleSource(metadata = {}) {
  return metadata.render?.provenance?.mode === "offline-smoke-fixture"
    ? "fixture-render-package"
    : "browser-render-package";
}

function expectedProofBundleUploadReadyStatus(metadata = {}) {
  return metadata.render?.provenance?.mode === "offline-smoke-fixture"
    ? "fixture-package-proof-ready"
    : "browser-package-proof-ready";
}

function expectedProofBundleTtsSummary(metadata = {}) {
  const summary = metadata.tts?.audioProofSummary || {};
  return {
    provider: metadata.tts?.provider || "",
    voice: metadata.tts?.voice || "",
    audioProofPassed: summary.passed === true,
    sceneAudioProofCount: summary.sceneAudioProofCount || 0,
    silentAudioCount: summary.silentAudioCount || 0,
    uniqueAudioFingerprintCount: summary.uniqueAudioFingerprintCount || 0,
  };
}

async function validateProofBundle({ metadata, paths, files, proofBundle }) {
  const issues = [];
  const push = (condition, message) => {
    if (!condition) issues.push(message);
  };
  const fileEntries = proofBundle?.files || {};
  const verification = proofBundle?.verification || {};
  push(
    proofBundle?.contractVersion === requiredManifestContractVersion,
    `proof bundle contractVersion must be ${requiredManifestContractVersion}`,
  );
  push(
    proofBundle?.source === expectedProofBundleSource(metadata),
    `proof bundle source must be ${expectedProofBundleSource(metadata)}`,
  );
  push(
    proofBundle?.uploadReadyStatus === expectedProofBundleUploadReadyStatus(metadata),
    `proof bundle uploadReadyStatus must be ${expectedProofBundleUploadReadyStatus(metadata)}`,
  );
  push(
    proofBundle?.metadataFilename === metadata.metadataFilename,
    "proof bundle metadataFilename does not match metadata",
  );
  push(proofBundle?.videoFilename === metadata.videoFilename, "proof bundle videoFilename does not match metadata");
  push(
    proofBundle?.proofBundleFilename === metadata.proofBundleFilename,
    "proof bundle filename does not match metadata.proofBundleFilename",
  );
  push(proofBundle?.packageProofReady === true, "proof bundle must mark packageProofReady true");
  push(proofBundle?.privateUploadProven === false, "browser proof bundle cannot claim private upload proof");
  push(proofBundle?.goalComplete === false, "browser proof bundle cannot claim goal completion");
  push(proofBundle?.receipt?.present === false, "browser proof bundle cannot include an upload receipt");
  push(proofBundle?.receipt?.productionProof === false, "browser proof bundle cannot claim receipt production proof");
  push(
    sameJson(proofBundle?.render || {}, metadata.render || {}),
    "proof bundle render block does not match metadata.render",
  );
  push(
    sameJson(proofBundle?.tts || {}, expectedProofBundleTtsSummary(metadata)),
    "proof bundle TTS summary does not match metadata.tts",
  );
  push(
    verification.renderPassed === (metadata.render?.passed === true),
    "proof bundle renderPassed verification does not match metadata.render",
  );
  push(
    verification.uploadPreflightPassed === (metadata.youtubePreflight?.passed === true),
    "proof bundle uploadPreflightPassed verification does not match metadata.youtubePreflight",
  );
  push(
    verification.decisionAuditPassed === (metadata.decisionAudit?.checks?.scorecardComplete === true),
    "proof bundle decisionAuditPassed verification does not match metadata.decisionAudit",
  );
  push(
    verification.objectiveAuditComplete === (metadata.objectiveAudit?.complete === true),
    "proof bundle objectiveAuditComplete verification does not match metadata.objectiveAudit",
  );
  push(
    Number(verification.objectiveAuditPassedCount) === Number(metadata.objectiveAudit?.passedCount || 0),
    "proof bundle objectiveAuditPassedCount does not match metadata.objectiveAudit",
  );
  push(
    Number(verification.objectiveAuditMissingCount) === Number(metadata.objectiveAudit?.missingCount || 0),
    "proof bundle objectiveAuditMissingCount does not match metadata.objectiveAudit",
  );
  const expectedEntries = [
    ["video", paths.videoPath, metadata.videoFilename],
    ["metadata", paths.metadataPath, metadata.metadataFilename],
    ["description", paths.descriptionPath, metadata.descriptionFilename],
    ["captions.vtt", paths.vttPath, metadata.captions?.vtt],
    ["captions.srt", paths.srtPath, metadata.captions?.srt],
    ["thumbnail", paths.thumbnailPath, metadata.thumbnailFilename],
    ["thumbnail-spec", paths.thumbnailSpecPath, metadata.thumbnailSpecFilename],
    ["youtube-upload-request", paths.uploadRequestPath, metadata.uploadRequestFilename],
    ["generation-proof", paths.generationProofPath, metadata.generationProofFilename],
    ["claim-ledger", paths.claimLedgerPath, metadata.claimLedgerFilename],
    ["source-audit", paths.sourceAuditPath, metadata.sourceAuditFilename],
    ["upload-state", paths.uploadStatePath, metadata.uploadStateFilename],
    ["render-proof", paths.renderProofPath, metadata.renderProofFilename],
    ["visual-treatment", paths.visualTreatmentPath, metadata.visualTreatmentFilename],
    ["decision-audit", paths.decisionAuditPath, metadata.decisionAuditFilename],
    ["performance-feedback", paths.performanceFeedbackPath, metadata.performanceFeedbackFilename],
    ["objective-audit", paths.objectiveAuditPath, metadata.objectiveAuditFilename],
  ];
  for (const [label, filePath, expectedFilename] of expectedEntries) {
    const entry = fileEntries[label] || {};
    push(Boolean(entry.filename), `proof bundle missing file entry ${label}`);
    push(entry.filename === expectedFilename, `proof bundle ${label} filename mismatch`);
    if (files[label]) {
      push(Number(entry.bytes) === Number(files[label].bytes), `proof bundle ${label} byte count mismatch`);
    }
    push(/^[0-9a-f]{64}$/i.test(String(entry.sha256 || "")), `proof bundle ${label} sha256 invalid`);
    if (fs.existsSync(filePath) && /^[0-9a-f]{64}$/i.test(String(entry.sha256 || ""))) {
      const actualHash = await sha256File(filePath);
      push(entry.sha256 === actualHash, `proof bundle ${label} sha256 mismatch`);
    }
  }
  return issues;
}

function countVttCues(text) {
  return (String(text || "").match(/\d{2}:\d{2}:\d{2}\.\d{3}\s+-->\s+\d{2}:\d{2}:\d{2}\.\d{3}/g) || []).length;
}

function countSrtCues(text) {
  return (String(text || "").match(/\d{2}:\d{2}:\d{2},\d{3}\s+-->\s+\d{2}:\d{2}:\d{2},\d{3}/g) || []).length;
}

function validateDescriptionText({ metadata, text }) {
  const issues = [];
  if (!text.includes(metadata.youtube?.title || "")) issues.push("description file does not include YouTube title");
  if (!text.includes(metadata.youtube?.description || ""))
    issues.push("description file does not include YouTube description");
  for (const source of metadata.sources || []) {
    if (source.url && !text.includes(source.url)) issues.push(`description file missing source URL: ${source.url}`);
  }
  return issues;
}

function validateCaptionText({ metadata, vttText, srtText }) {
  const issues = [];
  const sceneCount = Array.isArray(metadata.scenes) ? metadata.scenes.length : 0;
  const alignmentCues = Array.isArray(metadata.captionAlignment?.cues) ? metadata.captionAlignment.cues : [];
  const expectedCueCount = alignmentCues.length || sceneCount;
  if (!/^WEBVTT/m.test(vttText)) issues.push("VTT file missing WEBVTT header");
  if (countVttCues(vttText) !== expectedCueCount)
    issues.push(`VTT cue count ${countVttCues(vttText)}/${expectedCueCount}`);
  if (countSrtCues(srtText) !== expectedCueCount)
    issues.push(`SRT cue count ${countSrtCues(srtText)}/${expectedCueCount}`);
  for (const cue of alignmentCues) {
    const text = compactText(cue.text);
    if (text && !compactText(vttText).includes(text)) {
      issues.push(`VTT missing caption alignment cue ${cue.cueIndex || "?"}`);
    }
    if (text && !compactText(srtText).includes(text)) {
      issues.push(`SRT missing caption alignment cue ${cue.cueIndex || "?"}`);
    }
  }
  for (const scene of metadata.scenes || []) {
    const speech = compactText(scene.speech || scene.caption || scene.title);
    const sceneCueText = compactText(
      alignmentCues
        .filter((cue) => Number(cue.sceneIndex) === Number(scene.index))
        .map((cue) => cue.text)
        .join(" "),
    );
    if (speech && sceneCueText && sceneCueText !== speech) {
      issues.push(`caption alignment text mismatch for scene ${scene.index || "?"}`);
    }
    if (speech && !alignmentCues.length && !compactText(vttText).includes(speech)) {
      issues.push(`VTT missing scene ${scene.index || "?"} speech`);
    }
    if (speech && !alignmentCues.length && !compactText(srtText).includes(speech)) {
      issues.push(`SRT missing scene ${scene.index || "?"} speech`);
    }
  }
  return issues;
}

function sourceFreshnessSummary(metadata) {
  const freshness = metadata.sourceFreshness || {};
  return {
    passed: freshness.passed === true,
    required: freshness.required === true,
    strictCurrent: freshness.strictCurrent === true,
    sourceCount: Number(freshness.sourceCount) || 0,
    checkedCount: Number(freshness.checkedCount) || 0,
    uncheckedCount: Number(freshness.uncheckedCount) || 0,
    unverifiedCount: Number(freshness.unverifiedCount) || 0,
    staleCount: Number(freshness.staleCount) || 0,
    maxAgeMinutes: Number(freshness.maxAgeMinutes) || 0,
    issues: Array.isArray(freshness.issues) ? freshness.issues : [],
  };
}

function pngMetadata(buffer) {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  const ok =
    buffer?.length >= 24 &&
    signature.every((byte, index) => buffer[index] === byte) &&
    buffer.subarray(12, 16).toString("ascii") === "IHDR";
  if (!ok) return null;
  return {
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20),
  };
}

async function verifyUploadPackageFiles(options = {}) {
  const metadata = options.metadata || (await readJson(options.metadataPath));
  const paths = resolvePackagePaths({ ...options, metadata });
  const issues = [...validateUploadPackageMetadata(metadata)];
  const files = {};

  for (const [label, filePath, expectedName] of expectedFiles(metadata, paths)) {
    if (!expectedName) {
      issues.push(`${label} filename missing from metadata`);
      continue;
    }
    if (!fs.existsSync(filePath)) {
      issues.push(`${label} file not found: ${filePath}`);
      continue;
    }
    const stats = await stat(filePath);
    files[label] = { path: filePath, bytes: stats.size };
    if (!stats.size) issues.push(`${label} file is empty`);
    if (
      label === "video" &&
      Number(metadata.render?.fileSizeBytes) > 0 &&
      stats.size !== metadata.render.fileSizeBytes
    ) {
      issues.push(`video file size ${stats.size} does not match render.fileSizeBytes ${metadata.render.fileSizeBytes}`);
    }
    if (label === "video" && stats.size && !hasWebmEbmlHeader(await readFileHeader(filePath))) {
      issues.push("video file does not have a WebM/EBML header");
    }
    if (label === "thumbnail") {
      if (Number(metadata.thumbnail?.fileSizeBytes) > 0 && stats.size !== metadata.thumbnail.fileSizeBytes) {
        issues.push(
          `thumbnail file size ${stats.size} does not match thumbnail.fileSizeBytes ${metadata.thumbnail.fileSizeBytes}`,
        );
      }
      const png = stats.size ? pngMetadata(await readFileHeader(filePath, 24)) : null;
      if (!png) {
        issues.push("thumbnail file does not have a PNG/IHDR header");
      } else {
        if (Number(metadata.thumbnail?.width) !== png.width) {
          issues.push(
            `thumbnail width ${png.width} does not match thumbnail.width ${metadata.thumbnail?.width || "missing"}`,
          );
        }
        if (Number(metadata.thumbnail?.height) !== png.height) {
          issues.push(
            `thumbnail height ${png.height} does not match thumbnail.height ${metadata.thumbnail?.height || "missing"}`,
          );
        }
      }
    }
  }

  if (!issues.some((issue) => /file not found|file is empty/.test(issue))) {
    const [
      descriptionText,
      vttText,
      srtText,
      thumbnailSpecJson,
      uploadRequestJson,
      generationProofJson,
      claimLedgerJson,
      sourceAuditJson,
      uploadStateJson,
      renderProofJson,
      visualTreatmentJson,
      decisionAuditJson,
      performanceFeedbackJson,
      objectiveAuditJson,
      proofBundleJson,
    ] = await Promise.all([
      readFile(paths.descriptionPath, "utf8"),
      readFile(paths.vttPath, "utf8"),
      readFile(paths.srtPath, "utf8"),
      readJson(paths.thumbnailSpecPath),
      readJson(paths.uploadRequestPath),
      readJson(paths.generationProofPath),
      readJson(paths.claimLedgerPath),
      readJson(paths.sourceAuditPath),
      readJson(paths.uploadStatePath),
      readJson(paths.renderProofPath),
      readJson(paths.visualTreatmentPath),
      readJson(paths.decisionAuditPath),
      readJson(paths.performanceFeedbackPath),
      readJson(paths.objectiveAuditPath),
      readJson(paths.proofBundlePath),
    ]);
    issues.push(...validateDescriptionText({ metadata, text: descriptionText }));
    issues.push(...validateCaptionText({ metadata, vttText, srtText }));
    if (!sameJson(uploadRequestJson, metadata.youtubeDataApi)) {
      issues.push("youtube-upload-request JSON does not match metadata.youtubeDataApi");
    }
    if (!sameJson(thumbnailSpecJson, metadata.thumbnail)) {
      issues.push("thumbnail-spec JSON does not match metadata.thumbnail");
    }
    if (!sameJson(generationProofJson, metadata.generationProof)) {
      issues.push("generation-proof JSON does not match metadata.generationProof");
    }
    if (!sameJson(claimLedgerJson, metadata.claimLedger)) {
      issues.push("claim-ledger JSON does not match metadata.claimLedger");
    }
    if (!sameJson(sourceAuditJson, metadata.sourceAudit)) {
      issues.push("source-audit JSON does not match metadata.sourceAudit");
    }
    if (!sameJson(uploadStateJson, metadata.uploadStateMachine)) {
      issues.push("upload-state JSON does not match metadata.uploadStateMachine");
    }
    if (!sameJson(renderProofJson, metadata.renderProof)) {
      issues.push("render-proof JSON does not match metadata.renderProof");
    }
    if (!sameJson(visualTreatmentJson, metadata.visualTreatmentProof)) {
      issues.push("visual-treatment JSON does not match metadata.visualTreatmentProof");
    }
    if (!sameJson(decisionAuditJson, metadata.decisionAudit)) {
      issues.push("decision-audit JSON does not match metadata.decisionAudit");
    }
    if (!sameJson(performanceFeedbackJson, metadata.performanceFeedback)) {
      issues.push("performance-feedback JSON does not match metadata.performanceFeedback");
    }
    if (!sameJson(objectiveAuditJson, metadata.objectiveAudit)) {
      issues.push("objective-audit JSON does not match metadata.objectiveAudit");
    }
    issues.push(...(await validateProofBundle({ metadata, paths, files, proofBundle: proofBundleJson })));
  }

  return {
    ok: issues.length === 0,
    issues: [...new Set(issues)],
    metadata: {
      title: metadata.youtube?.title || metadata.title || "",
      videoFilename: metadata.videoFilename || "",
      sceneCount: Array.isArray(metadata.scenes) ? metadata.scenes.length : 0,
      sourceCount: Array.isArray(metadata.sources) ? metadata.sources.length : 0,
      sourceFreshness: sourceFreshnessSummary(metadata),
    },
    files,
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.metadata) {
    console.error(
      "Usage: npm run verify:package -- --metadata path/to/video-metadata.json [--video path/to/video.webm --thumbnail path/to/thumbnail.png]",
    );
    process.exit(2);
  }
  const result = await verifyUploadPackageFiles({
    metadataPath: args.metadata,
    videoPath: args.video,
    descriptionPath: args.description,
    vttPath: args.vtt,
    srtPath: args.srt,
    thumbnailPath: args.thumbnail,
    thumbnailSpecPath: args["thumbnail-spec"],
    uploadRequestPath: args["upload-request"],
    generationProofPath: args["generation-proof"],
    claimLedgerPath: args["claim-ledger"],
    sourceAuditPath: args["source-audit"],
    uploadStatePath: args["upload-state"],
    renderProofPath: args["render-proof"],
    visualTreatmentPath: args["visual-treatment"],
    decisionAuditPath: args["decision-audit"],
    performanceFeedbackPath: args["performance-feedback"],
    objectiveAuditPath: args["objective-audit"],
    proofBundlePath: args["proof-bundle"],
  });
  console.log(JSON.stringify(result, null, 2));
  if (!result.ok) process.exit(1);
}

const isCli = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isCli) await main();

export {
  countSrtCues,
  countVttCues,
  parseArgs,
  resolvePackagePaths,
  validateCaptionText,
  validateDescriptionText,
  verifyUploadPackageFiles,
};
