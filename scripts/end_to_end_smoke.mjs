#!/usr/bin/env node

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

process.env.QUALITY_GATE_TEST = "1";

const { buildProductionBlueprint, manifestContractSummary, normalizeManifest, scoreManifest } =
  await import("../server.js");
const {
  requiredManifestContractVersion,
  requiredTtsAudioProofVersion,
  sourceEvidenceText,
  validateUploadPackageMetadata,
} = await import("./upload_package_contract.mjs");
const { verifyUploadPackageFiles } = await import("./verify_upload_package.mjs");
const { createFixtureUploadPackage, runYouTubePrivateUpload } = await import("./youtube_private_upload.mjs");
const { buildProofBundle } = await import("./build_proof_bundle.mjs");
const { saveBrowserRenderPackage } = await import("./render_package_store.mjs");
const { intakePackage } = await import("./package_intake.mjs");
const { productionJobId, productionJobPlan } = await import("./production_job_contract.mjs");

const createdAt = new Date("2026-06-01T06:30:00Z").toISOString();
const topic = "블록체인 작동 원리";
const style = "documentary";
const format = "youtube-shorts";
const notes = "초보자가 장부, 블록, 해시, 노드, 합의, 검증, 보안 한계, 분산 원장, 채굴 또는 검증을 이해하게 만든다.";
const sources = [
  withEvidenceHash({
    id: "S1",
    title: "Bitcoin: A Peer-to-Peer Electronic Cash System",
    host: "bitcoin.org",
    url: "https://bitcoin.org/bitcoin.pdf",
    snippet:
      "Transactions are hashed into an ongoing chain of hash-based proof-of-work. The network timestamps transactions by hashing them into a chain.",
    evidenceText:
      "The Bitcoin whitepaper explains transactions hashed into an ongoing chain of hash-based proof-of-work and network timestamping.",
    tier: "primary",
    reliability: 90,
    verified: true,
    reason: "Primary whitepaper for proof-of-work block chain and mining-style validation.",
  }),
  withEvidenceHash({
    id: "S2",
    title: "Intro to Ethereum - ethereum.org",
    host: "ethereum.org",
    url: "https://ethereum.org/en/developers/docs/intro-to-ethereum/",
    snippet: "Ethereum documentation explains blocks, transactions, nodes, the network, and distributed ledger state.",
    evidenceText:
      "Ethereum documentation explains blocks, transactions, nodes, network participation, and distributed ledger state.",
    tier: "primary",
    reliability: 92,
    verified: true,
    reason: "Primary documentation for nodes, blocks, and distributed state.",
  }),
];
const research = { required: true, query: topic, notes, sources };

function hashSampleText(value) {
  let hash = 2166136261;
  for (const byte of new TextEncoder().encode(String(value || ""))) {
    hash ^= byte;
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return `fnv1a-${hash.toString(16).padStart(8, "0")}`;
}

function compactSmokeText(value) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim();
}

function smokeGenerationSceneSpeechHash(sceneItems = []) {
  return hashSampleText(
    sceneItems.map((scene) => `${Number(scene.index) || 0}|${compactSmokeText(scene.speech || "")}`).join("\n"),
  );
}

function smokeGenerationSceneVisualHash(sceneItems = []) {
  return hashSampleText(
    sceneItems
      .map(
        (scene) =>
          `${Number(scene.index) || 0}|${compactSmokeText(scene.visualPrompt || "")}|${compactSmokeText(
            scene.motionNotes || "",
          )}|${compactSmokeText(scene.cameraNotes || "")}`,
      )
      .join("\n"),
  );
}

function smokeGenerationSourceSetHash(sources = []) {
  return hashSampleText(
    sources
      .map(
        (source) =>
          `${String(source.id || "").toUpperCase()}|${compactSmokeText(source.title || "")}|${String(
            source.url || "",
          ).trim()}|${String(source.evidenceHash || "").trim()}`,
      )
      .join("\n"),
  );
}

function withEvidenceHash(source) {
  const sourceWithHash = { ...source, evidenceHash: hashSampleText(sourceEvidenceText(source)) };
  return { ...sourceWithHash, evidenceSpans: evidenceSpansForSource(sourceWithHash) };
}

function evidenceSpansForSource(source, sceneIndexes = []) {
  const evidenceText = sourceEvidenceText(source);
  const preferredText = String(source.evidenceText || source.snippet || evidenceText || "").trim();
  const text = preferredText.length > 20 ? preferredText : evidenceText.slice(0, 360);
  const start = Math.max(0, evidenceText.indexOf(text));
  const safeText = evidenceText.slice(start, start + text.length) || text;
  return [
    {
      start,
      end: start + safeText.length,
      text: safeText,
      textHash: hashSampleText(safeText),
      sourceEvidenceHash: hashSampleText(evidenceText),
      sceneIndexes: sceneIndexes.map((index) => Number(index)).filter((index) => Number.isFinite(index) && index > 0),
    },
  ];
}

function buildSmokeVisualFrameProof(sceneItems = []) {
  const sceneVisualFingerprints = sceneItems.map((scene) => ({
    index: scene.index,
    sceneId: `scene-${String(scene.index).padStart(2, "0")}`,
    title: scene.title,
    fingerprint: hashSampleText(`${scene.title}|${scene.visualPrompt}|${scene.motionNotes}|${scene.cameraNotes}`),
    samplePoints: 336,
    uniqueColorBuckets: 32 + (scene.index % 9),
    luminanceRange: 160 + scene.index,
    blank: false,
  }));
  return {
    captureSource: "browser-canvas-final-frame-grid",
    expectedSceneCount: sceneItems.length,
    sampleCount: sceneItems.length,
    samplePointsPerFrame: 336,
    nonBlankFrameCount: sceneItems.length,
    blankFrameCount: 0,
    uniqueFrameFingerprintCount: new Set(sceneVisualFingerprints.map((sample) => sample.fingerprint)).size,
    repeatedFramePairs: [],
    sceneVisualFingerprints,
    passed: true,
  };
}

function smokeVisualTokens(value = "") {
  return [
    ...new Set(
      String(value || "")
        .toLowerCase()
        .replace(/[^0-9a-z가-힣]+/gi, " ")
        .split(/\s+/)
        .map((token) =>
          token
            .replace(/(으로|에서|에게|부터|까지|처럼|보다|이며|하고|하게|하기|하는|되는|한다|합니다|입니다)$/g, "")
            .replace(/(은|는|이|가|을|를|와|과|로|에|도|의)$/g, ""),
        )
        .filter((token) => token.length >= 2 && token.length <= 18)
        .filter((token) => !["scene", "video", "visual", "장면", "영상", "화면", "같은", "먼저"].includes(token)),
    ),
  ].slice(0, 12);
}

function smokeVisualSceneSync(scene = {}) {
  const anchorTokens = smokeVisualTokens([scene.title, scene.caption, scene.claim, scene.speech].join(" "));
  const treatmentText = [scene.visualPrompt, scene.motionNotes, scene.cameraNotes].join(" ").toLowerCase();
  const matchedTokens = anchorTokens.filter((token) => treatmentText.includes(token));
  const requiredMatches = anchorTokens.length < 2 ? 0 : 2;
  return {
    anchorTokens,
    matchedTokens,
    requiredMatches,
    coverage: anchorTokens.length ? Math.round((matchedTokens.length / anchorTokens.length) * 100) / 100 : 1,
    linked: anchorTokens.length < 2 || matchedTokens.length >= requiredMatches,
  };
}

function buildSmokeVisualTreatmentProof(sceneItems = []) {
  const treatments = sceneItems.map((scene) => {
    const sceneSync = smokeVisualSceneSync(scene);
    return {
      index: scene.index,
      layout: scene.layout,
      title: scene.title,
      visualPrompt: scene.visualPrompt || "",
      motionNotes: scene.motionNotes || "",
      cameraNotes: scene.cameraNotes || "",
      treatmentFingerprint: hashSampleText(
        `${scene.layout}|${scene.visualPrompt}|${scene.motionNotes}|${scene.cameraNotes}`,
      ),
      topicLinked:
        scene.layout === "sources" ||
        /블록체인|장부|블록|해시|노드|합의|출처|검증/.test(
          [scene.visualPrompt, scene.motionNotes, scene.cameraNotes].join(" "),
        ),
      sceneLinked: scene.layout === "sources" || sceneSync.linked,
      sceneAnchorTokens: sceneSync.anchorTokens,
      matchedSceneAnchorTokens: sceneSync.matchedTokens,
      sceneAnchorCoverage: sceneSync.coverage,
      requiredSceneAnchorMatches: sceneSync.requiredMatches,
      genericFlags: [],
      missingFields: ["visualPrompt", "motionNotes", "cameraNotes"].filter(
        (field) => !String(scene[field] || "").trim(),
      ),
    };
  });
  const sceneLinkedTreatmentCount = treatments.filter((item) => item.layout !== "sources" && item.sceneLinked).length;
  return {
    contractVersion: requiredManifestContractVersion,
    createdAt,
    mode: "scene-specific-first-party-visual-treatment",
    cleanRoomOnly: true,
    sceneCount: sceneItems.length,
    treatmentCount: treatments.length,
    topicLinkedSceneCount: treatments.filter((item) => item.layout !== "sources" && item.topicLinked).length,
    sceneLinkedTreatmentCount,
    missingTreatmentCount: 0,
    genericTreatmentCount: 0,
    duplicateTreatmentCount: 0,
    repeatedLayoutPairs: [],
    duplicateTreatmentPairs: [],
    treatments,
    checks: {
      sceneCountMatches: true,
      allScenesHaveTreatment: true,
      noGenericTreatment: true,
      noDuplicateTreatment: true,
      adjacentLayoutsVary: true,
      topicLinkedTreatment: true,
      sceneLinkedTreatment: sceneLinkedTreatmentCount === treatments.filter((item) => item.layout !== "sources").length,
    },
    passed: true,
    note: "Smoke visual treatment proof for scene-specific first-party visual direction.",
  };
}

function buildSmokeAudioProof(sceneItems = [], sceneDurations = []) {
  const sceneAudioProofs = sceneItems.map((scene, index) => ({
    index: scene.index,
    proofVersion: requiredTtsAudioProofVersion,
    provider: "macos",
    voice: "Yuna",
    model: "macos-say-afconvert",
    route: "offline-smoke-fixture",
    mimeType: "audio/wav",
    decodeSource: "web-audio-decodeAudioData",
    durationSource: "decoded-audio-buffer",
    rate: 0.95,
    scriptHash: hashSampleText(scene.speech),
    inputHash: hashSampleText(scene.speech),
    inputCharacters: String(scene.speech || "").length,
    instructionsHash: hashSampleText(`${scene.delivery?.tone || ""}|${scene.delivery?.pace || ""}`),
    requestHash: hashSampleText(`macos|Yuna|${scene.speech}|${scene.delivery?.instruction || ""}`),
    audioByteHash: hashSampleText(`audio-bytes|${scene.index}|${scene.speech}`),
    byteLength: 120000 + index * 11000,
    bufferDurationSeconds: Math.round((Number(sceneDurations[index] || 0) - 0.4) * 0.95 * 1000) / 1000,
    playbackDurationSeconds: Math.round((Number(sceneDurations[index] || 0) - 0.4) * 1000) / 1000,
    audioFingerprint: hashSampleText(`pcm|${scene.index}|${scene.speech}|${scene.visualPrompt}`),
    channels: 1,
    peakAmplitude: 0.38 + index * 0.01,
    rmsAmplitude: 0.052 + index * 0.003,
    samplePoints: 2048,
    sampleRate: 44100,
    silent: false,
  }));
  return {
    sceneAudioProofs,
    audioProofSummary: {
      proofVersion: requiredTtsAudioProofVersion,
      captureSource: "tts-response-decode",
      durationSource: "decoded-audio-buffer",
      expectedSceneCount: sceneItems.length,
      sceneAudioProofCount: sceneItems.length,
      nonSilentAudioCount: sceneItems.length,
      silentAudioCount: 0,
      uniqueAudioFingerprintCount: new Set(sceneAudioProofs.map((proof) => proof.audioFingerprint)).size,
      repeatedAudioPairs: [],
      scriptIntegrityPassed: true,
      nonRepeatedAudioPassed: true,
      decodeFormatPassed: true,
      byteHashPassed: true,
      passed: true,
    },
  };
}

async function packageFilePayload(filename, filePath, mimeType = "application/octet-stream") {
  const buffer = await readFile(filePath);
  return {
    filename,
    mimeType,
    byteLength: buffer.length,
    base64: buffer.toString("base64"),
  };
}

async function browserRenderPackageSaveBody(metadata, fixture) {
  return {
    metadataFilename: metadata.metadataFilename,
    videoFilename: metadata.videoFilename,
    files: [
      await packageFilePayload(metadata.videoFilename, fixture.videoPath, "video/webm"),
      await packageFilePayload(metadata.metadataFilename, fixture.metadataPath, "application/json"),
      await packageFilePayload(metadata.descriptionFilename, fixture.descriptionPath, "text/plain;charset=utf-8"),
      await packageFilePayload(metadata.captions.vtt, fixture.vttPath, "text/vtt;charset=utf-8"),
      await packageFilePayload(metadata.captions.srt, fixture.srtPath, "application/x-subrip;charset=utf-8"),
      await packageFilePayload(metadata.thumbnailFilename, fixture.thumbnailPath, "image/png"),
      await packageFilePayload(metadata.thumbnailSpecFilename, fixture.thumbnailSpecPath, "application/json"),
      await packageFilePayload(metadata.uploadRequestFilename, fixture.uploadRequestPath, "application/json"),
      await packageFilePayload(metadata.generationProofFilename, fixture.generationProofPath, "application/json"),
      await packageFilePayload(metadata.claimLedgerFilename, fixture.claimLedgerPath, "application/json"),
      await packageFilePayload(metadata.sourceAuditFilename, fixture.sourceAuditPath, "application/json"),
      await packageFilePayload(metadata.uploadStateFilename, fixture.uploadStatePath, "application/json"),
      await packageFilePayload(metadata.renderProofFilename, fixture.renderProofPath, "application/json"),
      await packageFilePayload(metadata.visualTreatmentFilename, fixture.visualTreatmentPath, "application/json"),
      await packageFilePayload(metadata.decisionAuditFilename, fixture.decisionAuditPath, "application/json"),
      await packageFilePayload(
        metadata.performanceFeedbackFilename,
        fixture.performanceFeedbackPath,
        "application/json",
      ),
      await packageFilePayload(metadata.objectiveAuditFilename, fixture.objectiveAuditPath, "application/json"),
      await packageFilePayload(metadata.proofBundleFilename, fixture.proofBundlePath, "application/json"),
    ],
  };
}

function splitCaptionUnits(text, maxCharacters = 86) {
  const normalized = String(text || "")
    .replace(/\s+/g, " ")
    .trim();
  if (!normalized) return [];
  const sentenceParts = normalized
    .match(/[^.!?。！？…]+[.!?。！？…]?/g)
    ?.map((part) => part.trim())
    .filter(Boolean);
  const chunks = [];
  for (const sentence of sentenceParts?.length ? sentenceParts : [normalized]) {
    if (sentence.length <= maxCharacters) {
      chunks.push(sentence);
      continue;
    }
    const words = sentence.split(/\s+/).filter(Boolean);
    let current = "";
    for (const word of words) {
      const next = current ? `${current} ${word}` : word;
      if (next.length > maxCharacters && current) {
        chunks.push(current);
        current = word;
      } else {
        current = next;
      }
    }
    if (current) chunks.push(current);
  }
  return chunks.filter(Boolean);
}

function compactAlignmentText(value) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim();
}

function buildCaptionAlignment({ scenes, tts, format }) {
  const maxCueCharacters = format === "youtube-shorts" ? 62 : 86;
  const cues = [];
  let cueIndex = 1;
  for (const scene of scenes) {
    const text = scene.speech || scene.caption || scene.title || "";
    const units = splitCaptionUnits(text, maxCueCharacters);
    const audioEnd = Math.min(
      Number(scene.end) || 0,
      (Number(scene.start) || 0) + Number(tts.sceneAudioDurations?.[scene.index - 1] || 0),
    );
    const sceneStart = Number(scene.start) || 0;
    const cueDuration = units.length ? Math.max(0.25, (audioEnd - sceneStart) / units.length) : 0;
    units.forEach((unit, localIndex) => {
      const start = sceneStart + localIndex * cueDuration;
      const end = localIndex === units.length - 1 ? Math.max(start + 0.25, audioEnd) : start + cueDuration;
      cues.push({
        sceneIndex: scene.index,
        cueIndex,
        sceneCueIndex: localIndex + 1,
        start: Math.round(start * 1000) / 1000,
        end: Math.round(Math.min(Number(scene.end) || end, end) * 1000) / 1000,
        text: unit,
        textHash: hashSampleText(unit),
        sceneSpeechHash: hashSampleText(scene.speech || ""),
        characters: unit.length,
      });
      cueIndex += 1;
    });
  }
  const sceneCount = scenes.length;
  const longCueCount = cues.filter((cue) => cue.characters > maxCueCharacters).length;
  const noOverlap = cues.every(
    (cue, index) => index === 0 || cue.start >= cues[index - 1].end || cue.sceneIndex !== cues[index - 1].sceneIndex,
  );
  const withinSceneBounds = cues.every((cue) => {
    const scene = scenes.find((item) => item.index === cue.sceneIndex);
    return scene && cue.start >= scene.start && cue.end <= scene.end && cue.end > cue.start;
  });
  const textMatchesSpeech = scenes.every((scene) => {
    const cueText = cues
      .filter((cue) => cue.sceneIndex === scene.index)
      .map((cue) => cue.text)
      .join(" ");
    return compactAlignmentText(cueText) === compactAlignmentText(scene.speech || scene.caption || scene.title);
  });
  const scriptIntegrityEntries = scenes.map((scene) => {
    const expectedCaption = compactAlignmentText(scene.speech || scene.caption || scene.title);
    const actualCaption = compactAlignmentText(
      cues
        .filter((cue) => cue.sceneIndex === scene.index)
        .map((cue) => cue.text)
        .join(" "),
    );
    return {
      sceneIndex: scene.index,
      speechHash: hashSampleText(scene.speech || ""),
      expectedCaptionHash: hashSampleText(expectedCaption),
      cueTextHash: hashSampleText(actualCaption),
      cueCount: cues.filter((cue) => cue.sceneIndex === scene.index).length,
      matched: expectedCaption === actualCaption,
    };
  });
  const scriptIntegrityPassed = scriptIntegrityEntries.every(
    (entry) => entry.expectedCaptionHash === entry.cueTextHash && entry.matched === true && Number(entry.cueCount) > 0,
  );
  const checks = {
    sceneCountMatches: sceneCount === tts.sceneAudioCount,
    cueCountNonZero: cues.length > 0,
    noOverlap,
    withinSceneBounds,
    textMatchesSpeech,
    scriptIntegrityPassed,
    noLongCueText: longCueCount === 0,
  };
  return {
    contractVersion: requiredManifestContractVersion,
    createdAt,
    mode: "line-estimated-from-measured-scene-tts",
    cleanRoomOnly: true,
    sceneCount,
    cueCount: cues.length,
    maxCueCharacters,
    longCueCount,
    cues,
    scriptIntegrity: {
      entries: scriptIntegrityEntries,
      passed: scriptIntegrityPassed,
    },
    checks,
    passed: Object.values(checks).every(Boolean),
    note: "Smoke caption alignment proof derived from measured scene TTS duration and deterministic first-party cue segmentation.",
  };
}

function buildObjectiveAuditSidecar({
  captionAlignment,
  claimLedger,
  decisionAudit,
  generationProof,
  manifest,
  performanceFeedback,
  render,
  sourceFreshness,
  tts,
  visualTreatmentProof,
}) {
  const ledgerEntries = Array.isArray(claimLedger.entries) ? claimLedger.entries : [];
  const invalidEvidenceRefs = Array.isArray(claimLedger.invalidEvidenceRefs) ? claimLedger.invalidEvidenceRefs : [];
  const sceneCount = ledgerEntries.length;
  const audioProof = tts.audioProofSummary || {};
  const visualProof = render.visualFrameProof || {};
  const captionChecks = captionAlignment?.checks || {};
  const visualTreatmentChecks = visualTreatmentProof?.checks || {};
  const uploadMetadata = manifest?.uploadMetadata || {};
  const generationProofPassed =
    generationProof?.aiRouteAccepted === true &&
    generationProof?.localFallbackUsed === false &&
    generationProof?.checks?.qualityPassed === true;
  const captionAlignmentPassed =
    captionAlignment?.passed === true &&
    Number(captionAlignment.sceneCount || 0) === sceneCount &&
    Number(captionAlignment.cueCount || 0) >= sceneCount &&
    Number(captionAlignment.longCueCount || 0) === 0 &&
    Object.values(captionChecks).every((value) => value === true);
  const visualFramePassed =
    visualProof.passed &&
    visualProof.sampleCount === sceneCount &&
    visualProof.blankFrameCount === 0 &&
    visualProof.uniqueFrameFingerprintCount >= Math.min(sceneCount, 3);
  const visualTreatmentPassed =
    visualTreatmentProof?.passed === true &&
    Number(visualTreatmentProof.sceneCount || 0) === sceneCount &&
    Number(visualTreatmentProof.treatmentCount || 0) === sceneCount &&
    Number(visualTreatmentProof.missingTreatmentCount || 0) === 0 &&
    Number(visualTreatmentProof.genericTreatmentCount || 0) === 0 &&
    Number(visualTreatmentProof.duplicateTreatmentCount || 0) === 0 &&
    Object.values(visualTreatmentChecks).every((value) => value === true);
  const packagingPassed =
    Boolean(manifest?.format) &&
    uploadMetadata.packagingVariants?.cleanRoomOnly === true &&
    Array.isArray(uploadMetadata.titleVariants) &&
    uploadMetadata.titleVariants.length >= 3 &&
    Array.isArray(uploadMetadata.thumbnailVariants) &&
    uploadMetadata.thumbnailVariants.length >= 3 &&
    Array.isArray(uploadMetadata.descriptionHooks) &&
    uploadMetadata.descriptionHooks.length >= 2 &&
    performanceFeedback?.cleanRoomOnly === true &&
    performanceFeedback?.advisoryOnly === true &&
    performanceFeedback?.checks?.sourceAccuracyProtected === true &&
    performanceFeedback?.checks?.privateFirstUploadStillRequired === true &&
    decisionAudit?.checks?.scorecardComplete === true &&
    decisionAudit?.checks?.fallbacksReviewOnly === true &&
    decisionAudit?.checks?.uploadRemainsPrivate === true;
  const decisionAuditPassed =
    decisionAudit?.contractVersion === requiredManifestContractVersion &&
    decisionAudit?.cleanRoomOnly === true &&
    decisionAudit?.reviewOnlyFallbacks === true &&
    decisionAudit?.checks?.scorecardComplete === true &&
    decisionAudit?.checks?.alternativesLogged === true &&
    decisionAudit?.checks?.fallbacksReviewOnly === true &&
    decisionAudit?.checks?.sourceTruthProtected === true &&
    decisionAudit?.checks?.uploadRemainsPrivate === true &&
    decisionAudit?.checks?.renderPathMeasured === true &&
    decisionAudit?.checks?.ttsMeasured === true &&
    decisionAudit?.checks?.visualPolicyPresent === true;
  const requirements = [
    {
      id: "clean_room_fusion",
      status: "passed",
      evidence: "Clean-room production blueprint is proven by generation proof.",
    },
    {
      id: "topic_to_ai_manifest",
      status: generationProofPassed ? "passed" : "missing",
      evidence: "AI route, quality gate, and no-local-fallback checks passed.",
    },
    {
      id: "source_accuracy",
      status: sourceFreshness.passed ? "passed" : "missing",
      evidence: "Source freshness is synchronized.",
    },
    {
      id: "script_caption_claim_sync",
      status:
        ledgerEntries.length === sceneCount && invalidEvidenceRefs.length === 0 && captionAlignmentPassed
          ? "passed"
          : "missing",
      evidence: "Claim ledger matches scenes, speech, timing, source refs, and line-level caption cues.",
    },
    {
      id: "tts_integrity",
      status:
        audioProof.passed &&
        audioProof.sceneAudioProofCount === sceneCount &&
        audioProof.silentAudioCount === 0 &&
        audioProof.uniqueAudioFingerprintCount >= Math.min(sceneCount, 3)
          ? "passed"
          : "missing",
      evidence: "Decoded TTS proof contains non-silent scene-specific audio fingerprints.",
    },
    {
      id: "visual_render_integrity",
      status: visualFramePassed && visualTreatmentPassed ? "passed" : "missing",
      evidence:
        "Canvas frame proof and scene-specific visual treatment proof pass without generic or repeated treatment.",
    },
    {
      id: "provider_decision_audit",
      status: decisionAuditPassed ? "passed" : "missing",
      evidence: "Decision audit records selected providers, alternatives, costs, and rejected fallbacks.",
    },
    {
      id: "format_packaging_feedback",
      status: packagingPassed ? "passed" : "missing",
      evidence:
        "Selected format, packaging variants, description hooks, decision audit, and advisory-only performance feedback are present.",
    },
    {
      id: "upload_package",
      status: "pending",
      evidence: "Package sidecars are generated; external file verification is still required.",
    },
    { id: "private_youtube_upload", status: "missing", evidence: "Real youtube-api upload receipt is required." },
    {
      id: "public_release_control",
      status: "missing",
      evidence: "Public release remains blocked until real receipt and review.",
    },
  ];
  return {
    contractVersion: requiredManifestContractVersion,
    createdAt,
    objective:
      "AI topic -> accurate sourced script -> synchronized HTML/video scenes -> verified TTS -> upload-ready private YouTube package.",
    complete: false,
    passedCount: requirements.filter((item) => item.status === "passed").length,
    pendingCount: requirements.filter((item) => item.status === "pending").length,
    missingCount: requirements.filter((item) => item.status === "missing").length,
    requirements,
    nextProofRequired: [
      "Run verify_upload_package.mjs on downloaded sidecars.",
      "Run youtube_private_upload.mjs with --execute for a real private YouTube upload.",
      "Attach the youtube-upload-receipt JSON to audit:goal with --live-youtube-auth.",
    ],
    note: "Package-level objective audit from offline smoke fixture.",
  };
}

function buildPerformanceFeedbackSidecar({ filenames, manifest, render, scenes, tts }) {
  return {
    contractVersion: requiredManifestContractVersion,
    createdAt,
    filename: filenames.performanceFeedback,
    topic: manifest.topic,
    title: manifest.title,
    style: manifest.style,
    format: manifest.format,
    state: "awaiting-private-upload-and-public-metrics",
    cleanRoomOnly: true,
    advisoryOnly: true,
    baseline: {
      sceneCount: scenes.length,
      durationSeconds: render.durationSeconds,
      sourceCount: manifest.sources.length,
      qualityScore: manifest.quality.score,
      topicStrategyScore: manifest.topicStrategy?.score ?? null,
      renderPassed: render.passed === true,
      audioProofPassed: tts.audioProofSummary?.passed === true,
      visualFrameProofPassed: render.visualFrameProof?.passed === true,
      selectedFormatPlan:
        manifest.productionReadiness?.productionBlueprint?.formatPlaybook?.find((item) => item.selected) || {},
    },
    metricSchema: {
      youtubeAnalytics: [
        "impressions",
        "clickThroughRate",
        "averageViewDuration",
        "audienceRetention",
        "likes",
        "comments",
      ],
      manualReview: ["boring moment", "fact correction", "caption issue", "voice issue", "visual repetition"],
    },
    nextRunQueueCandidate: {
      status: "awaiting-real-metrics",
      topic: manifest.topic,
      format: manifest.format,
      titleAngle: manifest.uploadMetadata.title,
      thumbnailCopy: scenes[0]?.caption || scenes[0]?.title || "",
      privateReviewCandidates: {
        titleVariants: Array.isArray(manifest.uploadMetadata.titleVariants)
          ? manifest.uploadMetadata.titleVariants
          : [],
        thumbnailVariants: Array.isArray(manifest.uploadMetadata.thumbnailVariants)
          ? manifest.uploadMetadata.thumbnailVariants
          : [],
      },
      priorityInputs: [
        manifest.topicStrategy?.primaryHook,
        ...(manifest.topicStrategy?.retentionPlan || []).slice(0, 4),
      ].filter(Boolean),
    },
    retentionHypotheses: scenes.slice(0, 8).map((scene) => ({
      sceneIndex: scene.index,
      title: scene.title,
      role: scene.layout,
      expectedViewerQuestion: scene.claim || scene.caption || scene.title,
      ifDropDetected: "rewrite this scene's hook, visual anchor, or transition without weakening source grounding",
    })),
    repairActions: [
      {
        trigger: "low first-30s retention",
        action: "rewrite primaryHook and first two scenes; keep source claims unchanged unless source audit changes",
      },
      {
        trigger: "visual repetition comments",
        action: "change visualPrompt, motionNotes, and cameraNotes for repeated scenes; do not use renderer defaults",
      },
      {
        trigger: "caption or voice complaints",
        action: "adjust delivery pace and subtitle density, then regenerate TTS proof for the affected scenes",
      },
    ],
    guardrails: [
      "Performance metrics are advisory only and cannot override source accuracy.",
      "Engagement feedback may change hook, pacing, title, thumbnail, and visual treatment.",
      "Date, version, number, benchmark, price, or release claims still require exact source-token support.",
    ],
    checks: {
      firstPartyOnly: true,
      sourceAccuracyProtected: true,
      publicMetricsAbsent: true,
      privateFirstUploadStillRequired: true,
      sourceFreshnessPassed: manifest.research.sourceFreshness.passed === true,
    },
    note: "Smoke performance feedback sidecar for next-run queue contract.",
  };
}

function buildDecisionAuditSidecar({
  filenames,
  generationProof,
  manifest,
  render,
  sourceFreshness,
  tts,
  visualTreatmentProof,
}) {
  const blueprint = manifest.productionReadiness?.productionBlueprint || {};
  const orchestrator = blueprint.productionOrchestrator || {};
  const providerSelection = orchestrator.providerSelection || {};
  const scoreDimensions = Array.isArray(providerSelection.scoreDimensions) ? providerSelection.scoreDimensions : [];
  const dimensionWeightTotal =
    Math.round(scoreDimensions.reduce((sum, item) => sum + Number(item.weight || 0), 0) * 100) / 100;
  const assetStrategy = orchestrator.assetStrategy || {};
  const choices = [
    {
      id: "format",
      selected: manifest.format,
      alternatives: ["youtube-long", "youtube-clip"].filter((item) => item !== manifest.format),
      score: 94,
      costEstimate: "no extra provider cost",
      confidence: "high",
      reason: "Format controls frame size, pacing, and upload package shape.",
      proofArtifact: "metadata.render.format",
    },
    {
      id: "style-mode",
      selected: orchestrator.selectedMode || manifest.style,
      alternatives: ["news-brief", "tutorial-walkthrough", "cinematic-montage", "video-essay"],
      score: 92,
      costEstimate: "no extra provider cost",
      confidence: "high",
      reason: "Style mode controls narration and visual density.",
      proofArtifact: "productionBlueprint.productionOrchestrator.selectedMode",
    },
    {
      id: "source-set",
      selected: `${manifest.sources.length} verified source(s)`,
      alternatives: ["rerun research with stricter primary-source filter", "manual source replacement"],
      score: sourceFreshness.passed ? 94 : 0,
      costEstimate: "research calls only when source freshness fails",
      confidence: sourceFreshness.passed ? "high" : "low",
      reason: "Claims stay tied to verified source evidence.",
      proofArtifact: "source-audit JSON",
    },
    {
      id: "manifest-route",
      selected: generationProof.route,
      alternatives: ["retry higher reasoning effort", "manual brief revision", "review-only local draft"],
      score: 96,
      costEstimate: "LLM generation cost already recorded by provider layer",
      confidence: "high",
      reason: "Upload-ready packages require the AI manifest path.",
      proofArtifact: "generation-proof JSON",
    },
    {
      id: "visual-grammar",
      selected: blueprint.creativeDirectionPack?.visualLanguage?.mood || "topic-specific editorial documentary frames",
      alternatives: (blueprint.creativeDirectionPack?.shotGrammar || []).map((item) => item.role).slice(0, 5),
      score: visualTreatmentProof.passed ? 91 : 0,
      costEstimate: "first-party HTML/CSS/canvas render cost only",
      confidence: visualTreatmentProof.passed ? "high" : "low",
      reason: "Every scene has topic-specific visual direction.",
      proofArtifact: "visual-treatment JSON",
    },
    {
      id: "asset-strategy",
      selected: assetStrategy.defaultRenderer || "first-party HTML/CSS/canvas scenes",
      alternatives: Array.isArray(assetStrategy.optionalAssets) ? assetStrategy.optionalAssets : ["generated stills"],
      score: 94,
      costEstimate: "optional assets require separate license/provenance review",
      confidence: "high",
      reason: "External assets and repo code stay out of the trusted path unless provenance is proven.",
      proofArtifact: "productionBlueprint.productionOrchestrator.assetStrategy",
    },
    {
      id: "tts-provider",
      selected: `${tts.provider}:${tts.voice}`,
      alternatives: ["gemini", "openai", "google", "browser"].filter((item) => item !== tts.provider),
      score: tts.audioProofSummary?.passed ? 95 : 0,
      costEstimate: "provider-specific TTS cost; reconcile after decoded audio proof",
      confidence: tts.audioProofSummary?.passed ? "high" : "low",
      reason: "Measured decoded scene audio controls scene timing.",
      proofArtifact: "render-proof JSON",
    },
    {
      id: "caption-aligner",
      selected: "line-level deterministic caption alignment from measured scene TTS",
      alternatives: ["external forced alignment review-only", "manual caption correction"],
      score: 95,
      costEstimate: "no extra provider cost",
      confidence: "high",
      reason: "Captions hash-match speech and remain inside scene bounds.",
      proofArtifact: "captionAlignment.scriptIntegrity",
    },
    {
      id: "render-path",
      selected: render.provenance.mode,
      alternatives: ["browser-mediarecorder", "manual render review"].filter((item) => item !== render.provenance.mode),
      score: render.passed ? 94 : 0,
      costEstimate: "local render time",
      confidence: render.passed ? "high" : "low",
      reason: "Render proof records bytes, dimensions, duration, and frame fingerprints.",
      proofArtifact: "render-proof JSON",
    },
    {
      id: "upload-path",
      selected: "private-first YouTube package",
      alternatives: ["dry-run only", "blocked public release", "manual review queue"],
      score: manifest.uploadMetadata.privacyStatus === "private" ? 96 : 0,
      costEstimate: "YouTube Data API quota after explicit private upload execution",
      confidence: "high",
      reason: "Generated packages prepare private upload and post-upload readback requests only.",
      proofArtifact: "youtube-upload-request JSON",
    },
  ];
  return {
    contractVersion: requiredManifestContractVersion,
    createdAt,
    filename: filenames.decisionAudit,
    cleanRoomOnly: true,
    reviewOnlyFallbacks: true,
    topic: manifest.topic,
    title: manifest.title,
    style: manifest.style,
    format: manifest.format,
    orchestrator: {
      present: true,
      cleanRoomOnly: orchestrator.cleanRoomOnly === true,
      selectedMode: orchestrator.selectedMode || manifest.style,
      minimumAcceptedScore: providerSelection.minimumAcceptedScore || 82,
      decisionTrailRequired: providerSelection.decisionTrailRequired === true,
      alternativesRequired: providerSelection.alternativesRequired === true,
      budgetPolicy: providerSelection.budgetPolicy || {},
      fallbackPolicy: providerSelection.fallbackPolicy || "",
      assetStrategy: {
        defaultRenderer: assetStrategy.defaultRenderer || "first-party HTML/CSS/canvas scenes",
        optionalAssets: Array.isArray(assetStrategy.optionalAssets) ? assetStrategy.optionalAssets : [],
        forbidden: Array.isArray(assetStrategy.forbidden) ? assetStrategy.forbidden : [],
      },
    },
    scoreDimensions,
    dimensionWeightTotal,
    choices,
    rejectedFallbacks: [
      {
        id: "third-party-repo-import",
        reason: "external repo code, prompts, agents, cookies, and install scripts remain quarantined",
        proofArtifact: "external-repo-audit",
      },
      {
        id: "template-renderer-content",
        reason: "renderer defaults cannot become narration, scene text, or visual content",
        proofArtifact: "generation-proof JSON",
      },
      {
        id: "public-auto-upload",
        reason: "generated packages create private upload requests only; public release needs human review",
        proofArtifact: "upload-state JSON",
      },
    ],
    checks: {
      firstPartyOnly: true,
      scorecardComplete: scoreDimensions.length >= 7 && dimensionWeightTotal === 100 && choices.length >= 10,
      alternativesLogged: true,
      fallbacksReviewOnly: /review-only/i.test(String(providerSelection.fallbackPolicy || "")),
      sourceTruthProtected: sourceFreshness.passed === true,
      uploadRemainsPrivate: manifest.uploadMetadata.privacyStatus === "private",
      renderPathMeasured: render.passed === true,
      ttsMeasured: tts.audioProofSummary?.passed === true,
      visualPolicyPresent: visualTreatmentProof.passed === true,
    },
    note: "Smoke decision audit sidecar.",
  };
}

const rawScenes = [
  {
    layout: "hero",
    title: "블록체인: 장부가 먼저 보인다",
    mark: "장부",
    caption: "blockchain은 코인보다 분산 원장이다",
    claim: "블록체인은 여러 참여자가 같은 분산 원장을 확인하는 장부 구조다.",
    speech:
      "블록체인을 돈 이야기로 시작하면 흐름을 놓칩니다. 먼저 여러 참여자가 같은 분산 원장을 어떻게 나눠 보고, 같은 기록이라고 받아들이는지 봐야 합니다.",
    visualPrompt:
      "여러 노드 화면 위에 같은 blockchain 분산 원장 사본이 열려 있고 한 줄의 기록이 동시에 강조되는 다큐 장면",
    motionNotes: "분산 원장 한 줄이 왼쪽 노드에서 오른쪽 노드들로 차례로 복제되고 같은 위치에서 멈춘다",
    cameraNotes: "장부 사본 사이를 낮은 속도의 lateral pan으로 훑고 마지막에 강조된 기록 한 줄로 천천히 push-in 한다",
    delivery: {
      role: "hook",
      tone: "quiet tension",
      pace: "slow opening",
      energy: "controlled",
      pause: "short pause after the first sentence",
      instruction: "Start low and controlled as a documentary hook.",
    },
    kicker: "분산 원장",
    subtitle: "돈보다 기록의 위치를 먼저 본다",
    evidenceRefs: ["S1", "S2"],
  },
  {
    layout: "compare",
    title: "블록은 기록을 묶는 단위다",
    mark: "블록",
    caption: "기록은 낱장으로 흩어지지 않는다",
    claim: "블록은 거래나 상태 변화를 묶어 다음 검증 단계로 넘기는 단위다.",
    speech:
      "각 기록이 그냥 흩어져 있으면 누구의 장부가 맞는지 비교하기 어렵습니다. 그래서 블록은 일정한 기록 묶음을 만들고, 그 묶음이 다음 검증의 기준이 됩니다.",
    visualPrompt: "개별 거래 메모들이 하나의 블록 폴더로 묶이고 검증 대기열로 이동하는 블록체인 메커니즘 장면",
    motionNotes: "흩어진 기록 조각이 하나의 블록 안으로 모인 뒤 다음 블록 자리로 천천히 이동한다",
    cameraNotes: "개별 기록에서 블록 묶음으로 시선이 좁혀지고 이후 검증 대기열 전체를 pull-back으로 보여준다",
    delivery: {
      role: "context",
      tone: "clear context",
      pace: "steady",
      energy: "neutral focus",
      pause: "light pause between record and block",
      instruction: "Explain the block as a mechanism, not a buzzword.",
    },
    panels: [
      { title: "흩어진 기록", lines: ["각자 다른 사본", "비교 기준이 약함", "수정 흔적이 흐림"], tone: "muted" },
      { title: "묶인 블록", lines: ["검증 단위가 생김", "다음 연결 기준", "사본 비교가 쉬움"], tone: "hot" },
    ],
    evidenceRefs: ["S1", "S2"],
  },
  {
    layout: "flow",
    title: "해시는 연결을 드러낸다",
    mark: "해시",
    caption: "한 블록을 바꾸면 뒤의 연결이 흔들린다",
    claim: "해시 연결은 과거 기록을 바꿨을 때 뒤따르는 불일치를 드러내는 장치다.",
    speech:
      "해시는 블록의 내용을 짧은 지문처럼 남깁니다. 예전 블록을 몰래 바꾸면 그 지문이 달라지고, 뒤에 이어진 블록과 다른 노드의 사본이 맞지 않게 됩니다.",
    visualPrompt: "블록 해시 지문이 다음 블록으로 연결되고 수정된 블록 뒤 연결선이 붉게 어긋나는 장면",
    motionNotes: "첫 블록의 해시 값이 바뀌자 뒤 블록 연결선이 순서대로 어긋나며 경고처럼 빛난다",
    cameraNotes: "해시 연결선을 따라 이동하다 깨진 연결 지점에서 멈추고 주변 노드 사본을 함께 보여준다",
    delivery: {
      role: "evidence",
      tone: "neutral evidence",
      pace: "measured",
      energy: "restrained focus",
      pause: "pause before the mismatch appears",
      instruction: "Read carefully and precisely around the consequence.",
    },
    nodes: ["기록 입력", "해시 지문", "다음 블록 연결", "노드 사본 비교", "불일치 발견"],
    activeNode: 3,
    evidenceRefs: ["S1"],
  },
  {
    layout: "final",
    title: "합의는 하나의 기록을 고르는 절차다",
    mark: "합의",
    caption: "채굴 또는 검증은 신뢰의 조건을 만든다",
    claim: "합의는 여러 노드가 어떤 기록을 받아들일지 선택하는 절차이며, 보안 한계도 그 조건 안에서 판단해야 한다.",
    speech:
      "정리하면 블록체인은 장부, 블록, 해시, 노드, 합의가 이어지는 검증 절차입니다. 채굴이나 검증은 기록을 고르는 조건을 만들지만, 속도와 비용과 책임의 한계도 함께 남깁니다.",
    visualPrompt:
      "장부에서 블록, 해시, 노드, 합의로 이어지는 검증 경로가 하나씩 켜지고 마지막에 채굴과 보안 한계 지점이 표시되는 장면",
    motionNotes: "합의 노드가 켜진 뒤 채굴과 검증 비용 한계 표시에서 천천히 멈춘다",
    cameraNotes: "노드 묶음에서 합의 지점으로 천천히 push-in 하고 마지막에는 보안 한계 표시까지 pull-back 한다",
    delivery: {
      role: "conclusion",
      tone: "resolved conclusion",
      pace: "slightly slower",
      energy: "certain focus",
      pause: "longer pause before the closing sentence",
      instruction: "Close with calm certainty and no hype.",
    },
    route: ["분산 원장", "블록", "해시", "노드", "합의"],
    stamp: "검증 절차",
    evidenceRefs: ["S1", "S2"],
  },
  {
    layout: "sources",
    title: "검증 출처 목록",
    mark: "출처",
    caption: "공식 문서와 원문 기준으로 확인한다",
    claim: "출처 목록은 공개 전 사람이 다시 확인해야 한다.",
    speech:
      "출처는 비트코인 원문과 이더리움 공식 문서입니다. 공개 전에는 주장, 자막, 설명란의 표현이 이 자료 범위를 넘지 않는지 다시 확인해야 합니다.",
    delivery: {
      role: "sources",
      tone: "source note",
      pace: "neutral and slow",
      energy: "low neutral",
      pause: "clean pauses between source groups",
      instruction: "Read as a neutral source note with no extra commentary.",
    },
    sources,
  },
];

function slug(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9가-힣]+/gi, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

function buildYoutubeDataApi(metadata, filenames) {
  const language = metadata.defaultLanguage || "ko";
  return {
    officialDocs: [
      "https://developers.google.com/youtube/v3/docs/videos/insert",
      "https://developers.google.com/youtube/v3/docs/videos/list",
      "https://developers.google.com/youtube/v3/docs/captions/insert",
      "https://developers.google.com/youtube/v3/docs/captions/list",
      "https://developers.google.com/youtube/v3/docs/thumbnails/set",
    ],
    requiredOAuthScopes: [
      "https://www.googleapis.com/auth/youtube.upload",
      "https://www.googleapis.com/auth/youtube.force-ssl",
    ],
    quotaEstimate: { videosInsertUnits: 100, captionsInsertUnits: 400, thumbnailsSetUnits: 50, totalUnits: 550 },
    sequence: [
      "Upload the WebM with videos.insert as private.",
      "Use the returned video id as caption snippet.videoId.",
      "Upload the generated thumbnail PNG with thumbnails.set.",
      "Upload the VTT caption track with captions.insert.",
      "Read back the private video with videos.list and verify title, language, and privacyStatus.",
      "Read back the caption track with captions.list and verify videoId plus caption language.",
      "Review the private video before public release.",
    ],
    videosInsert: {
      endpoint: "POST https://www.googleapis.com/upload/youtube/v3/videos",
      query: { uploadType: "resumable", part: "snippet,status" },
      scopes: ["https://www.googleapis.com/auth/youtube.upload"],
      media: { filename: filenames.video, mimeType: "video/webm" },
      body: {
        snippet: {
          title: metadata.title,
          description: metadata.description,
          tags: metadata.tags,
          categoryId: metadata.categoryId,
          defaultLanguage: language,
          defaultAudioLanguage: language,
        },
        status: {
          privacyStatus: "private",
          selfDeclaredMadeForKids: metadata.madeForKids === true,
          containsSyntheticMedia: true,
        },
      },
    },
    captionsInsert: [
      {
        endpoint: "POST https://www.googleapis.com/upload/youtube/v3/captions",
        query: { uploadType: "multipart", part: "snippet" },
        scopes: ["https://www.googleapis.com/auth/youtube.force-ssl"],
        media: { filename: filenames.vtt, mimeType: "text/vtt" },
        body: {
          snippet: {
            videoId: "{{VIDEO_ID_FROM_VIDEOS_INSERT}}",
            language,
            name: `${language} captions`,
            isDraft: false,
          },
        },
      },
    ],
    thumbnailsSet: {
      endpoint: "POST https://www.googleapis.com/upload/youtube/v3/thumbnails/set",
      query: { uploadType: "media", videoId: "{{VIDEO_ID_FROM_VIDEOS_INSERT}}" },
      scopes: ["https://www.googleapis.com/auth/youtube.upload"],
      media: { filename: filenames.thumbnail, mimeType: "image/png" },
    },
    postUploadReadback: {
      videosList: {
        endpoint: "GET https://www.googleapis.com/youtube/v3/videos",
        query: { part: "snippet,status", id: "{{VIDEO_ID_FROM_VIDEOS_INSERT}}" },
        scopes: ["https://www.googleapis.com/auth/youtube.force-ssl"],
        verify: {
          id: "{{VIDEO_ID_FROM_VIDEOS_INSERT}}",
          title: metadata.title,
          privacyStatus: "private",
          defaultLanguage: language,
        },
      },
      captionsList: {
        endpoint: "GET https://www.googleapis.com/youtube/v3/captions",
        query: { part: "snippet", videoId: "{{VIDEO_ID_FROM_VIDEOS_INSERT}}" },
        scopes: ["https://www.googleapis.com/auth/youtube.force-ssl"],
        verify: {
          captionId: "{{CAPTION_ID_FROM_CAPTIONS_INSERT}}",
          videoId: "{{VIDEO_ID_FROM_VIDEOS_INSERT}}",
          language,
        },
      },
    },
    privateFirstNote: "Keep the initial upload private until review.",
  };
}

function uploadStateMachine() {
  return {
    contractVersion: requiredManifestContractVersion,
    createdAt,
    currentState: "packaged",
    publicReleaseAllowed: false,
    states: [
      {
        id: "draft",
        status: "complete",
        proof: "AI manifest, generation proof, source policy, and YouTube metadata are present.",
      },
      { id: "rendered", status: "complete", proof: "Measured render and TTS timing proof is present." },
      {
        id: "packaged",
        status: "complete",
        proof: "All upload sidecars, including thumbnail PNG/spec, were generated and validated.",
      },
      {
        id: "private-uploaded",
        status: "pending",
        proof: "Requires videos.insert private upload response plus videos.list readback.",
      },
      {
        id: "captioned",
        status: "pending",
        proof: "Requires captions.insert response plus captions.list readback.",
      },
      {
        id: "reviewed",
        status: "pending",
        proof: "Requires human review of private video, facts, captions, and metadata.",
      },
      {
        id: "public-ready",
        status: "blocked",
        proof: "Blocked until private upload, captions, and human review are complete.",
      },
    ],
    transitions: [
      { from: "draft", to: "rendered", requires: ["render.passed", "tts.sceneAudioCount == scenes.length"] },
      {
        from: "rendered",
        to: "packaged",
        requires: ["youtubePreflight.passed", "all sidecars generated", "thumbnail generated"],
      },
      {
        from: "packaged",
        to: "private-uploaded",
        requires: ["videos.insert response id", "privacyStatus == private", "videos.list readback private"],
      },
      {
        from: "private-uploaded",
        to: "captioned",
        requires: ["captions.insert response id", "captions.list readback", "caption language matches metadata"],
      },
      { from: "captioned", to: "reviewed", requires: ["manual review"] },
      { from: "reviewed", to: "public-ready", requires: ["explicit human approval"] },
    ],
    invariants: [
      "privacyStatus remains private until reviewed",
      "publicReleaseAllowed stays false inside generated packages",
      "captions must be uploaded before review can complete",
      "thumbnail must be uploaded before review can complete",
      "source-audit and claim-ledger review are required before public release",
      "synthetic media disclosure must remain true",
    ],
  };
}

function buildClaimLedger(manifest, scenes) {
  const sourceMap = new Map(manifest.sources.map((source) => [source.id, source]));
  return {
    createdAt,
    topic: manifest.topic,
    title: manifest.title,
    format: manifest.format,
    style: manifest.style,
    qualityScore: manifest.quality.score,
    sourceCount: manifest.sources.length,
    humanReviewRequired: true,
    invalidEvidenceRefs: [],
    sources: manifest.sources,
    entries: scenes.map((scene) => {
      const refs = Array.isArray(scene.evidenceRefs) ? scene.evidenceRefs : [];
      return {
        index: scene.index,
        sceneId: `scene-${String(scene.index).padStart(2, "0")}`,
        start: scene.start,
        end: scene.end,
        layout: scene.layout,
        title: scene.title,
        caption: scene.caption,
        claim: scene.claim || "",
        speech: scene.speech,
        speechHash: hashSampleText(scene.speech || ""),
        requiresEvidence: false,
        evidenceRefs: refs,
        sources: refs
          .map((ref) => sourceMap.get(ref))
          .filter(Boolean)
          .map((source) => ({
            ...source,
            evidenceText: sourceEvidenceText(source),
            evidenceHash: hashSampleText(sourceEvidenceText(source)),
            evidenceSpans: source.evidenceSpans || evidenceSpansForSource(source, [scene.index]),
          })),
        review: refs.length ? "source-mapped" : "manual-review-required",
      };
    }),
    note: "Use this ledger to review spoken claims.",
  };
}

function buildSourceAudit(manifest, claimLedger) {
  const sourceFreshness = manifest.research?.sourceFreshness || {
    sourceCount: manifest.sources.length,
    strictCurrent: false,
    checkedCount: 0,
    uncheckedCount: manifest.sources.length,
    unverifiedCount: 0,
    staleCount: 0,
    passed: true,
    issues: [],
  };
  return {
    createdAt,
    topic: manifest.topic,
    title: manifest.title,
    sourceCount: manifest.sources.length,
    usedSourceCount: manifest.sources.length,
    sourceFreshness,
    humanReviewRequired: true,
    sources: manifest.sources.map((source) => ({
      ...source,
      evidenceText: sourceEvidenceText(source),
      evidenceHash: hashSampleText(sourceEvidenceText(source)),
      evidenceSpans:
        source.evidenceSpans ||
        evidenceSpansForSource(
          source,
          claimLedger.entries.filter((entry) => entry.evidenceRefs.includes(source.id)).map((entry) => entry.index),
        ),
      usedByScenes: claimLedger.entries
        .filter((entry) => entry.evidenceRefs.includes(source.id))
        .map((entry) => ({
          index: entry.index,
          sceneId: entry.sceneId,
          title: entry.title,
          claim: entry.claim,
          requiresEvidence: entry.requiresEvidence === true,
        })),
    })),
    note: "Review each source URL, evidence text, and scene usage before public release.",
  };
}

function buildUploadPackageMetadata(manifest) {
  const base = `${slug(manifest.topic)}-${manifest.format}-smoke`;
  const filenames = {
    video: `${base}.webm`,
    metadata: `${base}-metadata.json`,
    description: `${base}-description.txt`,
    vtt: `${base}-captions.vtt`,
    srt: `${base}-captions.srt`,
    thumbnail: `${base}-thumbnail.png`,
    thumbnailSpec: `${base}-thumbnail-spec.json`,
    uploadRequest: `${base}-youtube-upload-request.json`,
    generationProof: `${base}-generation-proof.json`,
    claimLedger: `${base}-claim-ledger.json`,
    sourceAudit: `${base}-source-audit.json`,
    uploadState: `${base}-upload-state.json`,
    renderProof: `${base}-render-proof.json`,
    visualTreatment: `${base}-visual-treatment.json`,
    decisionAudit: `${base}-decision-audit.json`,
    performanceFeedback: `${base}-performance-feedback.json`,
    objectiveAudit: `${base}-objective-audit.json`,
    proofBundle: `${base}-proof-bundle.json`,
  };
  const sceneDurations = manifest.scenes.map(() => manifest.secondsPerScene);
  const scenes = manifest.scenes.map((scene, index) => ({
    index: index + 1,
    start: index * manifest.secondsPerScene,
    end: (index + 1) * manifest.secondsPerScene,
    layout: scene.layout,
    title: scene.title,
    caption: scene.caption,
    speech: scene.speech,
    speechHash: hashSampleText(scene.speech || ""),
    visualPrompt:
      scene.visualPrompt ||
      (scene.layout === "sources" ? "비트코인 원문과 이더리움 공식 문서 링크가 검증 출처 목록으로 정렬된 장면" : ""),
    motionNotes:
      scene.motionNotes ||
      (scene.layout === "sources"
        ? "두 공식 출처 카드가 위에서 아래로 천천히 나타나고 URL 줄이 마지막에 강조된다"
        : ""),
    cameraNotes:
      scene.cameraNotes ||
      (scene.layout === "sources" ? "출처 목록 전체를 정면으로 보여준 뒤 첫 번째 원문 링크에 살짝 push-in 한다" : ""),
    evidenceRefs:
      scene.layout === "sources"
        ? manifest.sources.map((source) => source.id)
        : Array.isArray(scene.evidenceRefs)
          ? scene.evidenceRefs
          : [],
  }));
  manifest.sources = manifest.sources.map((source) => {
    const usedSceneIndexes = scenes
      .filter((scene) => (Array.isArray(scene.evidenceRefs) ? scene.evidenceRefs : []).includes(source.id))
      .map((scene) => scene.index);
    return {
      ...source,
      evidenceSpans: evidenceSpansForSource(source, usedSceneIndexes),
    };
  });
  const render = {
    width: manifest.render.width,
    height: manifest.render.height,
    durationSeconds: scenes.at(-1).end,
    fileSizeBytes: 21,
    fileSizeMb: 0.000021,
    bitrateKbps: 8,
    format: manifest.format,
    chunkCount: scenes.length,
    sceneDurations,
    provenance: {
      mode: "offline-smoke-fixture",
      source: "offline-smoke-fixture",
      renderer: "node-fixture",
      capture: "fixture-webm-header",
      recorder: "none",
      audioMix: "synthetic fixture durations",
    },
    passed: true,
  };
  const serverRuntime = {
    manifestContractVersion: requiredManifestContractVersion,
    sourceFingerprint: `sha256-${"b".repeat(64)}`,
    sourceIdentityFileCount: 14,
    checkedAt: createdAt,
  };
  const tts = {
    provider: "macos",
    voice: "Yuna",
    rate: 0.95,
    sceneAudioCount: scenes.length,
    sceneAudioDurations: sceneDurations.map((duration) => duration - 0.4),
  };
  const audioProof = buildSmokeAudioProof(scenes, sceneDurations);
  tts.sceneAudioProofs = audioProof.sceneAudioProofs;
  tts.audioProofSummary = audioProof.audioProofSummary;
  const productionJob = productionJobPlan({
    serverUrl: "http://127.0.0.1:9",
    topic: manifest.topic,
    notes,
    style: manifest.style,
    format: manifest.format,
    tts: tts.provider,
    voice: tts.voice,
    theme: "claude",
    requireBrowserRender: true,
    requireUploadTts: true,
  });
  const captionAlignment = buildCaptionAlignment({ scenes, tts, format: manifest.format });
  const visualTreatmentProof = buildSmokeVisualTreatmentProof(scenes);
  const visualFrameProof = buildSmokeVisualFrameProof(scenes);
  render.visualFrameProof = visualFrameProof;
  const generationRequest = {
    topic: manifest.topic,
    notes,
    style: manifest.style,
    format: manifest.format,
    ttsProvider: tts.provider,
    voice: tts.voice,
    topicHash: hashSampleText(manifest.topic),
    notesHash: hashSampleText(notes),
    inputSignatureHash: hashSampleText(
      [manifest.topic, notes, manifest.style, manifest.format, tts.provider, tts.voice].join("\n"),
    ),
    sceneSpeechHash: smokeGenerationSceneSpeechHash(scenes),
    sceneVisualHash: smokeGenerationSceneVisualHash(scenes),
    sourceSetHash: smokeGenerationSourceSetHash(manifest.sources),
    sourceFreshnessHash: hashSampleText(JSON.stringify(manifest.research.sourceFreshness || {})),
    serverSourceFingerprint: serverRuntime.sourceFingerprint,
    serverRuntimeHash: hashSampleText(JSON.stringify(serverRuntime)),
    productionJobId: productionJob.id,
    productionJobHash: hashSampleText(JSON.stringify(productionJob)),
  };
  const generationProof = {
    contractVersion: requiredManifestContractVersion,
    createdAt,
    topic: manifest.topic,
    title: manifest.title,
    style: manifest.style,
    format: manifest.format,
    route: "codex-oauth-text",
    aiRouteAccepted: true,
    localFallbackUsed: false,
    request: generationRequest,
    manifestQuality: {
      score: manifest.quality.score,
      passed: manifest.quality.passed,
      attempts: 1,
      maxAttempts: 3,
      reasoningEffort: "xhigh",
      issues: manifest.quality.issues,
    },
    productionReadiness: {
      status: manifest.productionReadiness.status,
      score: manifest.productionReadiness.score,
      summary: manifest.productionReadiness.summary,
      failedChecks: [],
      pendingChecks: (manifest.productionReadiness.checks || [])
        .filter((check) => check.status === "pending")
        .map((check) => ({ id: check.id, label: check.label, detail: check.detail })),
    },
    serverRuntime,
    productionJob,
    productionJobCheckedAt: createdAt,
    sourceQuality: manifest.research.sourceQuality,
    sourceFreshness: manifest.research.sourceFreshness,
    sceneCount: scenes.length,
    sourceCount: manifest.sources.length,
    checks: {
      aiManifestRoute: true,
      noLocalFallback: true,
      qualityPassed: true,
      noFailedReadinessGates: true,
      cleanRoomOnly: true,
      privateFirstPreflight: true,
      sceneCountMatches: true,
      sourcesTracked: true,
      requestBound: true,
      sceneSpeechBound: true,
      sceneVisualBound: true,
      sourceSetBound: true,
      serverRuntimeBound: true,
    },
    note: "Smoke proof for AI route, quality gate, clean-room contract, and private-first preflight.",
  };
  const claimLedger = buildClaimLedger(manifest, scenes);
  const sourceAudit = buildSourceAudit(manifest, claimLedger);
  const renderProof = {
    contractVersion: requiredManifestContractVersion,
    createdAt,
    videoFilename: filenames.video,
    format: manifest.format,
    render,
    tts,
    captionAlignment,
    visualTreatmentProof,
    visualFrameProof,
    sceneProofs: scenes.map((scene, index) => ({
      index: scene.index,
      start: scene.start,
      end: scene.end,
      title: scene.title,
      speech: scene.speech,
      speechHash: hashSampleText(scene.speech || ""),
      renderDuration: render.sceneDurations[index],
      ttsDuration: tts.sceneAudioDurations[index],
      audioFitsRender: true,
    })),
    checks: {
      renderPassed: true,
      nonEmptyVideoBytes: true,
      sceneCountMatches: true,
      audioCountMatches: true,
      durationMatchesTimeline: true,
      everySceneHasRenderDuration: true,
      everySceneHasTtsDuration: true,
      everySceneAudioFitsRender: true,
      captionAlignmentPassed: true,
      visualTreatmentPassed: true,
      visualFrameProofPassed: true,
      noBlankVisualFrames: true,
      uniqueVisualFrames: true,
    },
    note: "Measured render/TTS proof used before private YouTube upload.",
  };
  const performanceFeedback = buildPerformanceFeedbackSidecar({ filenames, manifest, render, scenes, tts });
  const decisionAudit = buildDecisionAuditSidecar({
    filenames,
    generationProof,
    manifest,
    render,
    sourceFreshness: manifest.research.sourceFreshness,
    tts,
    visualTreatmentProof,
  });
  const objectiveAudit = buildObjectiveAuditSidecar({
    claimLedger,
    decisionAudit,
    generationProof,
    manifest,
    performanceFeedback,
    render,
    captionAlignment,
    sourceFreshness: manifest.research.sourceFreshness,
    tts,
    visualTreatmentProof,
  });
  const thumbnail = {
    contractVersion: requiredManifestContractVersion,
    createdAt,
    filename: filenames.thumbnail,
    mimeType: "image/png",
    width: 1280,
    height: 720,
    fileSizeBytes: 96,
    maxFileSizeBytes: 2 * 1024 * 1024,
    format: manifest.format,
    sourceSceneIndex: 1,
    titleText: manifest.uploadMetadata.title,
    hookText: scenes[0].caption,
    visualPrompt: scenes[0].visualPrompt,
    sourceCount: manifest.sources.length,
    humanReviewRequired: true,
    note: "Smoke thumbnail proof for private YouTube upload.",
  };
  return {
    createdAt,
    manifestContractVersion: requiredManifestContractVersion,
    serverRuntime,
    productionJob,
    productionJobCheckedAt: createdAt,
    topic: manifest.topic,
    title: manifest.title,
    style: manifest.style,
    format: manifest.format,
    videoFilename: filenames.video,
    metadataFilename: filenames.metadata,
    descriptionFilename: filenames.description,
    uploadRequestFilename: filenames.uploadRequest,
    thumbnailFilename: filenames.thumbnail,
    thumbnailSpecFilename: filenames.thumbnailSpec,
    generationProofFilename: filenames.generationProof,
    claimLedgerFilename: filenames.claimLedger,
    sourceAuditFilename: filenames.sourceAudit,
    uploadStateFilename: filenames.uploadState,
    renderProofFilename: filenames.renderProof,
    visualTreatmentFilename: filenames.visualTreatment,
    decisionAuditFilename: filenames.decisionAudit,
    performanceFeedbackFilename: filenames.performanceFeedback,
    objectiveAuditFilename: filenames.objectiveAudit,
    proofBundleFilename: filenames.proofBundle,
    captions: { vtt: filenames.vtt, srt: filenames.srt },
    youtube: manifest.uploadMetadata,
    youtubePackaging: {
      cleanRoomOnly: manifest.uploadMetadata.packagingVariants?.cleanRoomOnly === true,
      titleVariants: Array.isArray(manifest.uploadMetadata.titleVariants) ? manifest.uploadMetadata.titleVariants : [],
      thumbnailVariants: Array.isArray(manifest.uploadMetadata.thumbnailVariants)
        ? manifest.uploadMetadata.thumbnailVariants
        : [],
      descriptionHooks: Array.isArray(manifest.uploadMetadata.descriptionHooks)
        ? manifest.uploadMetadata.descriptionHooks
        : [],
      selectionPolicy: manifest.uploadMetadata.packagingVariants?.selectionPolicy || "",
    },
    youtubeDataApi: buildYoutubeDataApi(manifest.uploadMetadata, filenames),
    thumbnail,
    generationProof,
    uploadStateMachine: uploadStateMachine(),
    claimLedger,
    sourceAudit,
    renderProof,
    captionAlignment,
    visualTreatmentProof,
    decisionAudit,
    performanceFeedback,
    objectiveAudit,
    render,
    tts,
    sourceFreshness: manifest.research.sourceFreshness,
    sources: manifest.sources,
    scenes,
  };
}

const manifest = normalizeManifest(
  {
    title: "블록체인 작동 원리",
    subtitle: "장부에서 합의까지",
    uploadMetadata: {
      title: "블록체인 작동 원리",
      description:
        "블록체인의 장부, 블록, 해시, 노드, 합의, 검증, 보안 한계를 설명한다.\n\nSources:\nS1. Bitcoin paper - https://bitcoin.org/bitcoin.pdf\nS2. Ethereum docs - https://ethereum.org/en/developers/docs/intro-to-ethereum/",
      tags: ["블록체인", "blockchain", "분산원장"],
      categoryId: "27",
      defaultLanguage: "ko",
      privacyStatus: "private",
      madeForKids: false,
    },
    scenes: rawScenes,
  },
  topic,
  rawScenes.length,
  style,
  research,
  20,
  format,
);
manifest.sources = manifest.sources.map(withEvidenceHash);
manifest.research.sources = manifest.sources;
const quality = scoreManifest(manifest, research);
manifest.quality = { ...quality, attempts: 1, maxAttempts: 3, reasoningEffort: "xhigh" };
const blueprint = buildProductionBlueprint({
  topic,
  notes,
  style,
  format,
  research,
  sceneCount: rawScenes.length,
  targetSeconds: 20,
});
assert.equal(quality.passed, true, `manifest quality failed: ${(quality.issues || []).join(" | ")}`);
assert.deepEqual(manifestContractSummary(manifest).issues, [], "normalized manifest contract failed");
assert.equal(blueprint.cleanRoomOnly, true, "production blueprint must stay clean-room only");

const packageMetadata = buildUploadPackageMetadata(manifest);
assert.deepEqual(validateUploadPackageMetadata(packageMetadata), [], "upload package metadata contract failed");

const fixture = await createFixtureUploadPackage(packageMetadata);
let packageSaveOutputDir = "";
let packageSave = null;
try {
  const fileVerification = await verifyUploadPackageFiles({ metadataPath: fixture.metadataPath });
  assert.equal(fileVerification.ok, true, `sidecar verification failed: ${fileVerification.issues.join(" | ")}`);
  const dryRun = await runYouTubePrivateUpload({ metadataPath: fixture.metadataPath, execute: false });
  assert.equal(dryRun.ok, true, `private upload dry-run failed: ${(dryRun.issues || []).join(" | ")}`);

  const calls = [];
  const mockFetch = async (url, options = {}) => {
    calls.push({ url: String(url), method: options.method });
    if (String(url).includes("/upload/youtube/v3/videos") && options.method === "POST") {
      return new Response("", { status: 200, headers: { location: "https://upload.youtube.test/smoke-session" } });
    }
    if (String(url) === "https://upload.youtube.test/smoke-session" && options.method === "PUT") {
      return new Response(JSON.stringify({ id: "yt-smoke-123", status: { privacyStatus: "private" } }), {
        status: 201,
      });
    }
    if (String(url).includes("/upload/youtube/v3/thumbnails/set") && options.method === "POST") {
      return new Response(JSON.stringify({ items: [{ default: { url: "https://img.youtube.test/smoke.jpg" } }] }), {
        status: 200,
      });
    }
    if (String(url).includes("/upload/youtube/v3/captions") && options.method === "POST") {
      return new Response(JSON.stringify({ id: "cap-smoke-123", snippet: { language: "ko" } }), { status: 200 });
    }
    if (String(url).includes("/youtube/v3/videos") && options.method === "GET") {
      return new Response(
        JSON.stringify({
          items: [
            {
              id: "yt-smoke-123",
              status: { privacyStatus: "private" },
              snippet: {
                title: packageMetadata.youtube.title,
                defaultLanguage: packageMetadata.youtube.defaultLanguage,
                defaultAudioLanguage: packageMetadata.youtube.defaultLanguage,
              },
            },
          ],
        }),
        { status: 200 },
      );
    }
    if (String(url).includes("/youtube/v3/captions") && options.method === "GET") {
      return new Response(
        JSON.stringify({
          items: [
            {
              id: "cap-smoke-123",
              snippet: {
                videoId: "yt-smoke-123",
                language: packageMetadata.youtube.defaultLanguage,
              },
            },
          ],
        }),
        { status: 200 },
      );
    }
    throw new Error(`unexpected mock upload call: ${options.method} ${url}`);
  };
  const receiptPath = `${fixture.dir}/smoke-youtube-upload-receipt.json`;
  const executed = await runYouTubePrivateUpload({
    metadataPath: fixture.metadataPath,
    receiptPath,
    execute: true,
    accessToken: "ya29.smoke-token",
    fetchImpl: mockFetch,
  });
  assert.equal(executed.ok, false, "offline fixtures must not execute private upload");
  assert.equal(
    executed.issues.some((issue) => /browser-mediarecorder/.test(issue)),
    true,
    "private upload execution must require browser MediaRecorder provenance",
  );
  assert.equal(calls.length, 0, "private upload must not call YouTube APIs when production proof is missing");
  const proofBundle = await buildProofBundle({
    metadataPath: fixture.metadataPath,
    serverUrl: "http://127.0.0.1:9",
  });
  assert.equal(
    proofBundle.packageProofReady,
    false,
    "proof bundle must not mark an offline fixture as real browser package proof",
  );
  assert.equal(
    proofBundle.privateUploadProven,
    false,
    "proof bundle must not accept mock receipt as private upload proof",
  );
  assert.equal(
    proofBundle.uploadReadyStatus,
    "not-ready",
    "proof bundle should keep offline fixtures separate from production-ready browser proof",
  );
  assert.equal(
    proofBundle.metadata.productionJob.id,
    packageMetadata.productionJob.id,
    "proof bundle must carry the production job id for package traceability",
  );
  assert.equal(
    proofBundle.metadata.productionJob.bodyBound,
    true,
    "proof bundle must expose production job body binding",
  );
  let packageIntake = null;
  try {
    packageIntake = JSON.parse(
      execFileSync(
        process.execPath,
        ["scripts/package_intake.mjs", "--dir", fixture.dir, "--server-url=http://127.0.0.1:9"],
        { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
      ),
    );
  } catch (error) {
    packageIntake = JSON.parse(String(error.stderr || error.stdout || "{}"));
  }
  assert.equal(packageIntake.ok, false, "package intake must ignore offline fixtures by default");
  assert.equal(
    packageIntake.matchingCandidates.length,
    0,
    "package intake default filters must reject preview/offline packages",
  );
  const packageIntakePreview = JSON.parse(
    execFileSync(
      process.execPath,
      [
        "scripts/package_intake.mjs",
        "--allow-preview-packages",
        "--dir",
        fixture.dir,
        "--server-url=http://127.0.0.1:9",
      ],
      { encoding: "utf8" },
    ),
  );
  assert.equal(packageIntakePreview.ok, true, "package intake preview mode should verify complete fixtures");
  assert.equal(packageIntakePreview.verification.ok, true, "package intake must run file-level package verification");
  assert.equal(packageIntakePreview.dryRunUpload.ok, true, "package intake must dry-run the private upload plan");
  assert.equal(
    packageIntakePreview.proofBundle.uploadReadyStatus,
    "not-ready",
    "package intake must keep offline fixtures out of production-ready status",
  );
  assert.equal(
    packageIntakePreview.selected.renderProvenance,
    "offline-smoke-fixture",
    "package intake must expose render provenance for the selected metadata",
  );
  const filteredPackageIntake = await intakePackage({
    dir: fixture.dir,
    topic,
    style,
    format,
    allowPreviewPackages: true,
    "server-url": "http://127.0.0.1:9",
  });
  assert.equal(filteredPackageIntake.ok, true, "package intake should select an exact topic/style/format match");
  assert.equal(
    filteredPackageIntake.selected.metadataPath,
    fixture.metadataPath,
    "topic/style/format filters must resolve the intended package",
  );
  const wrongTopicIntake = await intakePackage({
    dir: fixture.dir,
    topic: "완전히 다른 주제",
    "server-url": "http://127.0.0.1:9",
  });
  assert.equal(wrongTopicIntake.ok, false, "package intake must not select a different topic");
  assert.equal(wrongTopicIntake.matchingCandidates.length, 0, "wrong-topic intake should report no matching packages");
  const explicitWrongTopicIntake = await intakePackage({
    metadata: fixture.metadataPath,
    topic: "완전히 다른 주제",
    "server-url": "http://127.0.0.1:9",
  });
  assert.equal(
    explicitWrongTopicIntake.ok,
    false,
    "package intake must apply topic filters even when metadata is passed explicitly",
  );
  assert.equal(
    explicitWrongTopicIntake.explicitMetadataPath,
    fixture.metadataPath,
    "explicit metadata mismatch should report the rejected metadata path",
  );
  const browserOnlyIntake = await intakePackage({
    dir: fixture.dir,
    topic,
    style,
    format,
    requireBrowserRender: true,
    "server-url": "http://127.0.0.1:9",
  });
  assert.equal(
    browserOnlyIntake.ok,
    false,
    "package intake must not treat offline fixture packages as browser MediaRecorder proof",
  );
  const watchStatePath = `${fixture.dir}/smoke-render-watch-state.json`;
  const packageWatch = JSON.parse(
    execFileSync(
      process.execPath,
      [
        "scripts/watch_render_packages.mjs",
        "--once",
        "--dir",
        fixture.dir,
        "--state",
        watchStatePath,
        "--server-url=http://127.0.0.1:9",
      ],
      { encoding: "utf8" },
    ),
  );
  assert.equal(packageWatch.ok, true, "render package watcher should scan successfully");
  assert.equal(packageWatch.processedCount, 0, "render package watcher must ignore offline fixtures by default");
  assert.equal(
    packageWatch.filters.requireBrowserRender,
    true,
    "render package watcher must require browser MediaRecorder proof by default",
  );
  assert.equal(
    packageWatch.filters.requireUploadTts,
    true,
    "render package watcher must require upload-capable TTS proof by default",
  );
  const packageWatchPreview = JSON.parse(
    execFileSync(
      process.execPath,
      [
        "scripts/watch_render_packages.mjs",
        "--once",
        "--allow-preview-packages",
        "--dir",
        fixture.dir,
        "--state",
        watchStatePath,
        "--server-url=http://127.0.0.1:9",
      ],
      { encoding: "utf8" },
    ),
  );
  assert.equal(packageWatchPreview.ok, true, "render package watcher preview mode should scan successfully");
  assert.equal(
    packageWatchPreview.processedCount,
    1,
    "render package watcher preview mode should process one fixture package",
  );
  assert.equal(
    packageWatchPreview.processed[0]?.intake?.uploadReadyStatus,
    "not-ready",
    "render package watcher must preserve proof-bundle readiness status",
  );
  assert.equal(
    packageWatchPreview.processed[0]?.goalProof?.complete,
    false,
    "render package watcher must run goal proof and keep preview packages incomplete",
  );
  assert.equal(
    Array.isArray(packageWatchPreview.processed[0]?.goalProof?.objectiveMissingIds),
    true,
    "render package watcher goal proof must expose objective gaps",
  );
  assert.match(
    packageWatchPreview.processed[0]?.collectedEvidence?.outputPath || "",
    /goal-evidence\/goal-evidence-.*\.json$/,
    "render package watcher must save per-package goal evidence",
  );
  assert.equal(
    packageWatchPreview.processed[0]?.collectedEvidence?.repairPlan?.contractVersion,
    "objective-repair-plan-v1",
    "render package watcher evidence must include the objective repair plan",
  );
  assert.match(
    packageWatchPreview.processed[0]?.watcherProofPath || "",
    /-watcher-proof\.json$/,
    "render package watcher must write a per-package proof receipt",
  );
  const watcherProofReceipt = JSON.parse(await readFile(packageWatchPreview.processed[0].watcherProofPath, "utf8"));
  assert.equal(
    watcherProofReceipt.goalProof.complete,
    false,
    "watcher proof receipt must persist the goal proof result",
  );
  assert.equal(
    watcherProofReceipt.collectedEvidence.complete,
    false,
    "watcher proof receipt must persist the collected evidence result",
  );
  const packageWatchSecondPass = JSON.parse(
    execFileSync(
      process.execPath,
      [
        "scripts/watch_render_packages.mjs",
        "--once",
        "--allow-preview-packages",
        "--dir",
        fixture.dir,
        "--state",
        watchStatePath,
        "--server-url=http://127.0.0.1:9",
      ],
      { encoding: "utf8" },
    ),
  );
  assert.equal(
    packageWatchSecondPass.processedCount,
    0,
    "render package watcher should not reprocess unchanged packages",
  );
  const productionLoopDryRun = JSON.parse(
    execFileSync(
      process.execPath,
      [
        "scripts/production_loop.mjs",
        "--dry-run",
        "--dir",
        fixture.dir,
        "--state",
        `${fixture.dir}/smoke-production-loop-state.json`,
        "--server-url=http://127.0.0.1:9",
        "--topic",
        topic,
        "--style",
        style,
        "--format",
        format,
        "--tts",
        "gemini",
        "--voice",
        "Charon",
        "--theme",
        "claude",
        "--notes",
        notes,
      ],
      { encoding: "utf8" },
    ),
  );
  assert.equal(productionLoopDryRun.ok, true, "production loop dry-run should produce a safe run plan");
  const productionLoopRenderUrl = new URL(productionLoopDryRun.job.renderUrl);
  const sharedProductionJob = productionJobPlan({
    dir: fixture.dir,
    serverUrl: "http://127.0.0.1:9",
    topic,
    style,
    format,
    tts: "gemini",
    voice: "Charon",
    theme: "claude",
    notes,
    requireBrowserRender: true,
    requireUploadTts: true,
  });
  assert.equal(
    productionLoopDryRun.job.id,
    sharedProductionJob.id,
    "production loop dry-run must use the shared production job contract",
  );
  assert.equal(
    productionJobId(sharedProductionJob),
    sharedProductionJob.id,
    "production job ids must be stable for the same normalized topic job",
  );
  assert.equal(productionLoopDryRun.job.topic, topic, "production loop job plan must preserve the exact topic");
  assert.equal(
    productionLoopRenderUrl.searchParams.get("topic"),
    topic,
    "production loop job render URL must carry the topic into the app",
  );
  assert.equal(
    productionLoopRenderUrl.searchParams.get("autoload"),
    "1",
    "production loop job render URL must default to app autoload",
  );
  assert.equal(
    productionLoopRenderUrl.searchParams.get("tts"),
    "gemini",
    "production loop job render URL must carry the selected TTS provider",
  );
  assert.match(
    productionLoopDryRun.job.commands.proveGoalStrict,
    /prove:goal/,
    "production loop job plan must include the strict proof command",
  );
  assert.equal(
    sharedProductionJob.expectedPackageFilters.requireBrowserRender,
    true,
    "production job contract must require browser render packages when requested",
  );
  assert.equal(
    sharedProductionJob.expectedPackageFilters.requireUploadTts,
    true,
    "production job contract must require upload-capable TTS packages when requested",
  );
  const autoFormatProductionJob = productionJobPlan({
    serverUrl: "http://127.0.0.1:9",
    topic,
    style,
    format: "auto",
    tts: "gemini",
    voice: "Charon",
    theme: "claude",
  });
  assert.equal(
    autoFormatProductionJob.expectedPackageFilters.format,
    "",
    "production job contract must not use auto as a concrete package format filter",
  );
  assert.match(
    productionLoopDryRun.commands.server,
    /verified_server\.mjs/,
    "production loop must plan verified server startup",
  );
  assert.match(
    productionLoopDryRun.commands.watcher,
    /watch_render_packages\.mjs/,
    "production loop must plan render package watcher startup",
  );
  assert.match(
    productionLoopDryRun.commands.watcher,
    /--require-browser-render/,
    "production loop must require real browser render proof by default",
  );
  assert.match(
    productionLoopDryRun.commands.watcher,
    /--require-upload-tts/,
    "production loop must require upload-capable TTS proof by default",
  );
  assert.match(
    productionLoopDryRun.commands.watcher,
    /--format youtube-shorts/,
    "production loop watcher must filter the requested concrete format",
  );
  assert.match(
    productionLoopDryRun.commands.watcher,
    /--goal-proof/,
    "production loop watcher must run goal proof after package intake",
  );
  assert.match(
    productionLoopDryRun.commands.watcher,
    /--collect-evidence/,
    "production loop watcher must collect evidence after package intake",
  );
  assert.equal(
    productionLoopDryRun.safety.productionPackageRequiresBrowserRender,
    true,
    "production loop safety summary must expose browser-render proof requirement",
  );
  assert.equal(
    productionLoopDryRun.safety.productionPackageRequiresUploadTts,
    true,
    "production loop safety summary must expose upload-TTS proof requirement",
  );
  assert.equal(
    productionLoopDryRun.safety.privateUploadExecutionRequiresFlag,
    true,
    "production loop must keep private upload execution behind an explicit flag",
  );
  assert.equal(
    productionLoopDryRun.safety.executePrivateUpload,
    false,
    "production loop must not execute private upload by default",
  );
  assert.equal(
    productionLoopDryRun.safety.watcherRunsGoalProof,
    true,
    "production loop safety summary must expose watcher goal proof",
  );
  assert.equal(
    productionLoopDryRun.safety.watcherCollectsEvidence,
    true,
    "production loop safety summary must expose watcher evidence collection",
  );
  const productionLoopOnce = JSON.parse(
    execFileSync(
      process.execPath,
      [
        "scripts/production_loop.mjs",
        "--once",
        "--no-server",
        "--allow-preview-packages",
        "--dir",
        fixture.dir,
        "--state",
        `${fixture.dir}/smoke-production-loop-once-state.json`,
        "--server-url=http://127.0.0.1:9",
      ],
      { encoding: "utf8" },
    ),
  );
  assert.equal(productionLoopOnce.ok, true, "production loop one-shot watcher pass should succeed");
  assert.equal(productionLoopOnce.server.skipped, true, "production loop --no-server should skip server verification");
  assert.equal(
    productionLoopOnce.watcher.parsed.processedCount,
    1,
    "production loop should run package watcher intake in one-shot mode",
  );
  assert.equal(
    productionLoopOnce.watcher.parsed.executePrivateUpload,
    false,
    "production loop one-shot mode must preserve private-upload safety by default",
  );
  assert.equal(
    productionLoopOnce.watcher.parsed.processed[0]?.goalProof?.complete,
    false,
    "production loop one-shot watcher must run goal proof for processed packages",
  );
  assert.match(
    productionLoopOnce.watcher.parsed.processed[0]?.collectedEvidence?.outputPath || "",
    /goal-evidence\/goal-evidence-.*\.json$/,
    "production loop one-shot watcher must collect per-package evidence",
  );
  assert.match(
    productionLoopOnce.watcher.parsed.processed[0]?.watcherProofPath || "",
    /-watcher-proof\.json$/,
    "production loop one-shot watcher must persist goal proof receipt",
  );
  const intakeExecuteReceiptPath = `${fixture.dir}/smoke-intake-execute-youtube-upload-receipt.json`;
  const packageIntakeExecute = await intakePackage({
    metadata: fixture.metadataPath,
    allowPreviewPackages: true,
    receiptOutput: intakeExecuteReceiptPath,
    "server-url": "http://127.0.0.1:9",
    executePrivateUpload: true,
    accessToken: "ya29.smoke-token",
    fetchImpl: mockFetch,
  });
  assert.equal(
    packageIntakeExecute.ok,
    false,
    "package intake must block private upload execution for preview/offline packages",
  );
  assert.equal(
    packageIntakeExecute.privateUploadExecution.ok,
    false,
    "package intake execution mode must report blocked upload execution",
  );
  assert.equal(
    packageIntakeExecute.privateUploadExecution.issues.some((issue) => /browser-mediarecorder/.test(issue)),
    true,
    "package intake execution mode must explain missing browser render proof",
  );
  assert.equal(
    packageIntakeExecute.proofBundle.uploadReadyStatus,
    "not-ready",
    "package intake execution must still reject mock/offline fixtures as production-ready proof",
  );
  packageSaveOutputDir = await mkdtemp(path.join(os.tmpdir(), "ai-youtube-render-package-save-"));
  packageSave = await saveBrowserRenderPackage({
    body: await browserRenderPackageSaveBody(packageMetadata, fixture),
    rootDir: process.cwd(),
    outputDir: packageSaveOutputDir,
    serverUrl: "http://127.0.0.1:9",
    allowPreviewPackages: true,
  });
  assert.equal(packageSave.saved, true, "browser render package save must persist package files");
  assert.equal(packageSave.ok, true, "saved package intake should complete for complete fixtures");
  assert.equal(packageSave.fileCount, 18, "saved render package must include WebM, metadata, and every sidecar");
  assert.match(
    packageSave.saveReceiptPath || "",
    /server-save-receipt\.json$/,
    "saved render package must write a server-side save receipt",
  );
  assert.equal(
    /^[0-9a-f]{64}$/i.test(
      packageSave.saveReceipt?.files?.[packageMetadata.videoFilename]?.sha256 || packageSave.files[0]?.sha256 || "",
    ),
    true,
    "saved render package receipt must hash the received WebM",
  );
  assert.equal(
    packageSave.saveReceipt?.intake?.uploadReadyStatus,
    "not-ready",
    "server-side save receipt must preserve intake upload-ready status",
  );
  assert.equal(
    packageSave.saveReceipt?.productionJob?.id,
    packageMetadata.productionJob.id,
    "server-side save receipt must preserve production job id",
  );
  assert.equal(
    packageSave.saveReceipt?.productionJob?.bodyBound,
    true,
    "server-side save receipt must preserve production job body binding",
  );
  assert.equal(
    packageSave.saveReceipt?.productionJob?.checkedAtBound,
    true,
    "server-side save receipt must preserve production job timestamp binding",
  );
  assert.equal(
    packageSave.saveReceipt?.serverRuntime?.sourceFingerprintBound,
    null,
    "server-side save receipt should only claim source fingerprint binding when an expected server identity is provided",
  );
  assert.equal(
    packageSave.files.some((file) => file.filename === packageMetadata.videoFilename),
    true,
    "saved render package must include the WebM file",
  );
  assert.equal(
    packageSave.files.some((file) => file.filename === packageMetadata.metadataFilename),
    true,
    "saved render package must include metadata JSON",
  );
  assert.equal(
    packageSave.intake?.verification?.ok,
    true,
    "saved render package must run package file verification through intake",
  );
  assert.equal(
    packageSave.intake?.proofBundle?.uploadReadyStatus,
    "not-ready",
    "saved offline fixtures must still stay out of production-ready status",
  );
  assert.equal(
    packageSave.intake?.selected?.renderProvenance,
    "offline-smoke-fixture",
    "saved package intake must preserve render provenance diagnostics",
  );
  let mismatchedServerSaveError = "";
  try {
    await saveBrowserRenderPackage({
      body: await browserRenderPackageSaveBody(packageMetadata, fixture),
      rootDir: process.cwd(),
      outputDir: packageSaveOutputDir,
      serverUrl: "http://127.0.0.1:9",
      runIntake: false,
      expectedServerIdentity: { sourceFingerprint: `sha256-${"c".repeat(64)}` },
    });
  } catch (error) {
    mismatchedServerSaveError = String(error?.message || error);
  }
  assert.match(
    mismatchedServerSaveError,
    /source fingerprint/i,
    "server-side render package save must reject packages from a different server fingerprint",
  );
  const goalProof = JSON.parse(
    execFileSync(
      process.execPath,
      [
        "scripts/prove_goal_package.mjs",
        "--allow-preview-packages",
        "--metadata",
        fixture.metadataPath,
        "--server-url=http://127.0.0.1:9",
      ],
      { encoding: "utf8" },
    ),
  );
  assert.equal(goalProof.ok, true, "goal proof helper should run non-strict proof collection");
  assert.equal(goalProof.complete, false, "goal proof helper must not complete the objective from offline fixtures");
  assert.equal(
    goalProof.selected.metadataPath,
    fixture.metadataPath,
    "goal proof helper must use the requested metadata",
  );
  assert.equal(
    goalProof.intake.uploadReadyStatus,
    "not-ready",
    "goal proof helper must preserve not-ready status for offline fixtures",
  );
  assert.equal(
    goalProof.uploadExecution.attempted,
    false,
    "goal proof helper must not execute private upload unless explicitly requested",
  );
  assert.equal(
    goalProof.objectiveCoverage?.complete,
    false,
    "goal proof helper must expose shared objective coverage and keep offline fixtures incomplete",
  );
  assert.equal(
    goalProof.objectiveCoverage?.requirementCount,
    11,
    "goal proof helper must report every objective requirement",
  );
  assert.equal(
    goalProof.repairPlan?.contractVersion,
    "objective-repair-plan-v1",
    "goal proof helper must emit a structured repair plan",
  );
  assert.equal(
    goalProof.repairPlan?.status,
    "repair-required",
    "goal proof repair plan must stay required for offline fixtures",
  );
  let mismatchedGoalProofError = "";
  try {
    execFileSync(
      process.execPath,
      [
        "scripts/prove_goal_package.mjs",
        "--metadata",
        fixture.metadataPath,
        "--topic",
        "완전히 다른 주제",
        "--strict",
        "--server-url=http://127.0.0.1:9",
      ],
      { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
    );
  } catch (error) {
    mismatchedGoalProofError = String(error.stderr || error.stdout || error.message || "");
  }
  assert.match(
    mismatchedGoalProofError,
    /No matching render package metadata|does not match requested filters/,
    "goal proof helper must not let explicit metadata bypass topic filters",
  );
  const goalDoctor = JSON.parse(
    execFileSync(
      process.execPath,
      [
        "scripts/goal_doctor.mjs",
        "--allow-preview-packages",
        "--metadata",
        fixture.metadataPath,
        "--server-url=http://127.0.0.1:9",
      ],
      { encoding: "utf8" },
    ),
  );
  assert.equal(goalDoctor.ok, true, "goal doctor should run as a diagnostic command");
  assert.equal(goalDoctor.complete, false, "goal doctor must not complete the objective from offline fixtures");
  assert.equal(goalDoctor.checks.proof.complete, false, "goal doctor must report incomplete proof state");
  assert.equal(goalDoctor.checks.proof.uploadExecution.attempted, false, "goal doctor must not execute private upload");
  assert.equal(
    Array.isArray(goalDoctor.prioritizedActions),
    true,
    "goal doctor must report prioritized remediation actions",
  );
  assert.equal(
    typeof goalDoctor.evidenceInventory?.metadataCandidateCount,
    "number",
    "goal doctor must report render package evidence inventory",
  );
  assert.equal(
    goalDoctor.objectiveCoverage?.requirementCount,
    11,
    "goal doctor must use the shared objective requirement coverage",
  );
  assert.equal(
    goalDoctor.evidenceInventory?.objectiveRequirementCount,
    11,
    "goal doctor evidence inventory must include objective requirement counts",
  );
  assert.equal(
    goalDoctor.repairPlan?.contractVersion,
    "objective-repair-plan-v1",
    "goal doctor must expose the shared objective repair plan",
  );
  assert.equal(typeof goalDoctor.nextAction, "string", "goal doctor must report the next action");
  const collectedEvidence = JSON.parse(
    execFileSync(
      process.execPath,
      [
        "scripts/collect_goal_evidence.mjs",
        "--metadata",
        fixture.metadataPath,
        "--server-url=http://127.0.0.1:9",
        "--output-dir",
        `${fixture.dir}/goal-evidence`,
      ],
      { encoding: "utf8" },
    ),
  );
  assert.equal(collectedEvidence.ok, true, "goal evidence collector should write an evidence file");
  assert.equal(
    collectedEvidence.objectiveCoverage?.requirementCount,
    11,
    "goal evidence collector must report every shared objective requirement",
  );
  assert.equal(
    collectedEvidence.objectiveCoverage?.complete,
    false,
    "goal evidence collector must keep offline fixture evidence incomplete",
  );
  assert.equal(
    collectedEvidence.repairPlan?.directives?.length,
    collectedEvidence.objectiveCoverage?.incompleteCount,
    "goal evidence repair plan must cover every incomplete objective requirement",
  );
  assert.equal(
    typeof collectedEvidence.outputPath,
    "string",
    "goal evidence collector must report the saved evidence JSON path",
  );
  const preflight = JSON.parse(
    execFileSync(
      process.execPath,
      [
        "scripts/production_readiness_preflight.mjs",
        "--server-url=http://127.0.0.1:9",
        "--metadata",
        fixture.metadataPath,
      ],
      { encoding: "utf8" },
    ),
  );
  assert.notEqual(
    preflight.gates.find((gate) => gate.id === "private-upload-execution")?.status,
    "passed",
    "preflight must not accept missing private upload proof as real upload proof",
  );
  assert.equal(
    preflight.gates.find((gate) => gate.id === "browser-render-package")?.status,
    "blocked",
    "preflight must reject offline fixture packages as production browser render proof",
  );
  assert.equal(
    preflight.gates
      .find((gate) => gate.id === "browser-render-package")
      ?.issues?.some((issue) => /browser-mediarecorder/.test(issue)),
    true,
    "preflight must explain the missing browser MediaRecorder provenance",
  );
  assert.equal(
    preflight.gates.find((gate) => gate.id === "browser-render-package")?.proofSummary?.renderProvenance?.mode,
    "offline-smoke-fixture",
    "preflight package gate must expose fixture render provenance",
  );
  assert.equal(
    preflight.gates.find((gate) => gate.id === "browser-render-package")?.proofSummary?.productionJob?.id,
    packageMetadata.productionJob.id,
    "preflight package gate must expose production job identity",
  );
  assert.equal(
    preflight.gates.find((gate) => gate.id === "browser-render-package")?.proofSummary?.productionJob?.bodyBound,
    true,
    "preflight package gate must expose production job body binding",
  );
  assert.equal(
    preflight.gates.find((gate) => gate.id === "browser-render-package")?.proofSummary?.tts?.audioProofPassed,
    true,
    "blocked package gate must still expose decoded audio proof status for diagnostics",
  );
  assert.equal(
    preflight.gates.find((gate) => gate.id === "browser-render-package")?.proofSummary?.renderVisual
      ?.visualFrameProofPassed,
    true,
    "preflight package gate must expose visual frame proof status",
  );
  assert.equal(
    preflight.gates
      .find((gate) => gate.id === "private-upload-execution")
      ?.detail?.includes("verified browser render package first"),
    true,
    "preflight must explain that private upload proof depends on real browser package verification first",
  );
  assert.notEqual(
    preflight.gates.find((gate) => gate.id === "youtube-private-upload-auth")?.status,
    "passed",
    "preflight must not treat missing private upload proof as YouTube auth proof",
  );
  assert.equal(
    preflight.gates.find((gate) => gate.id === "source-freshness-proof")?.status,
    "blocked",
    "preflight must not count fixture source freshness as production package proof",
  );
  assert.equal(
    preflight.gates.find((gate) => gate.id === "objective-audit-integrity")?.status,
    "blocked",
    "preflight must not count fixture objective-audit as production package proof",
  );
  assert.equal(
    preflight.gates.find((gate) => gate.id === "objective-audit-integrity")?.conservativeBeforeUpload,
    true,
    "preflight objective-audit gate must keep real upload and public release unproven before a receipt",
  );
  const mismatchedPreflight = JSON.parse(
    execFileSync(
      process.execPath,
      [
        "scripts/production_readiness_preflight.mjs",
        "--server-url=http://127.0.0.1:9",
        "--metadata",
        fixture.metadataPath,
        "--topic",
        "완전히 다른 주제",
      ],
      { encoding: "utf8" },
    ),
  );
  assert.equal(
    mismatchedPreflight.gates.find((gate) => gate.id === "browser-render-package")?.status,
    "blocked",
    "preflight must block explicit metadata that does not match the requested topic",
  );
  assert.equal(
    mismatchedPreflight.gates.find((gate) => gate.id === "browser-render-package")?.candidate?.path,
    fixture.metadataPath,
    "preflight must report the rejected metadata candidate",
  );
  const objectiveAudit = JSON.parse(
    execFileSync(
      process.execPath,
      ["scripts/objective_completion_audit.mjs", "--server-url=http://127.0.0.1:9", "--metadata", fixture.metadataPath],
      { encoding: "utf8" },
    ),
  );
  const objectiveStatus = new Map(objectiveAudit.requirements.map((item) => [item.id, item.status]));
  assert.equal(
    objectiveStatus.get("clean_room_fusion"),
    "passed",
    "objective audit should still prove clean-room fusion",
  );
  for (const id of [
    "topic_to_ai_manifest",
    "source_accuracy",
    "script_caption_claim_sync",
    "tts_integrity",
    "visual_render_integrity",
    "upload_package",
  ]) {
    assert.notEqual(
      objectiveStatus.get(id),
      "passed",
      `objective audit must not prove ${id} from an offline fixture package`,
    );
  }
  assert.equal(
    objectiveAudit.preflight?.objectiveAudit?.status,
    "blocked",
    "objective completion audit must keep fixture objective-audit blocked as production proof",
  );
  assert.equal(
    objectiveStatus.get("private_youtube_upload"),
    "missing",
    "objective audit must reject missing private upload proof",
  );
  assert.equal(
    objectiveStatus.get("public_release_control"),
    "missing",
    "objective audit must require real receipt public-release control",
  );
  assert.equal(objectiveAudit.complete, false, "objective audit must remain incomplete without private upload proof");

  console.log(
    JSON.stringify(
      {
        ok: true,
        manifestContractVersion: requiredManifestContractVersion,
        topic: manifest.topic,
        qualityScore: quality.score,
        productionReadiness: manifest.productionReadiness.status,
        renderProvenance: packageMetadata.render.provenance,
        visualFrameProof: {
          sampleCount: packageMetadata.render.visualFrameProof.sampleCount,
          uniqueFrameFingerprintCount: packageMetadata.render.visualFrameProof.uniqueFrameFingerprintCount,
          blankFrameCount: packageMetadata.render.visualFrameProof.blankFrameCount,
        },
        audioProof: {
          sceneAudioProofCount: packageMetadata.tts.audioProofSummary.sceneAudioProofCount,
          uniqueAudioFingerprintCount: packageMetadata.tts.audioProofSummary.uniqueAudioFingerprintCount,
          silentAudioCount: packageMetadata.tts.audioProofSummary.silentAudioCount,
        },
        sidecars: Object.keys(fileVerification.files),
        dryRun: dryRun.ok,
        blockedPrivateUpload: {
          ok: executed.ok,
          issues: executed.issues,
          calls: calls.length,
        },
        preflightReceipt: {
          privateUploadExecution: preflight.gates.find((gate) => gate.id === "private-upload-execution")?.status,
          youtubeAuth: preflight.gates.find((gate) => gate.id === "youtube-private-upload-auth")?.status,
          sourceFreshness: preflight.gates.find((gate) => gate.id === "source-freshness-proof")?.status,
          objectiveAudit: preflight.gates.find((gate) => gate.id === "objective-audit-integrity")?.status,
        },
        proofBundle: {
          uploadReadyStatus: proofBundle.uploadReadyStatus,
          packageProofReady: proofBundle.packageProofReady,
          privateUploadProven: proofBundle.privateUploadProven,
          fileHashCount: Object.keys(proofBundle.files).length,
        },
        packageIntake: {
          defaultOk: packageIntake.ok,
          previewUploadReadyStatus: packageIntakePreview.proofBundle.uploadReadyStatus,
          previewDryRunUpload: packageIntakePreview.dryRunUpload.ok,
          previewProofBundlePath: packageIntakePreview.proofBundle.outputPath,
        },
        packageSave: {
          saved: packageSave.saved,
          fileCount: packageSave.fileCount,
          saveReceipt: packageSave.saveReceiptPath,
          uploadReadyStatus: packageSave.intake.proofBundle.uploadReadyStatus,
          renderProvenance: packageSave.intake.selected.renderProvenance,
        },
        goalProof: {
          complete: goalProof.complete,
          uploadReadyStatus: goalProof.intake.uploadReadyStatus,
          uploadAttempted: goalProof.uploadExecution.attempted,
        },
        goalDoctor: {
          complete: goalDoctor.complete,
          nextAction: goalDoctor.nextAction,
          uploadAttempted: goalDoctor.checks.proof.uploadExecution.attempted,
        },
        objectiveAudit: {
          complete: objectiveAudit.complete,
          passed: [...objectiveStatus.values()].filter((status) => status === "passed").length,
          missing: [...objectiveStatus.values()].filter((status) => status === "missing").length,
        },
        note: "Offline smoke passed: normalized manifest -> quality gate -> upload package sidecars -> verifier -> YouTube dry-run; fixture render and mocked upload stay blocked as production proof.",
      },
      null,
      2,
    ),
  );
} finally {
  if (packageSaveOutputDir) await rm(packageSaveOutputDir, { recursive: true, force: true });
  await fixture.cleanup();
}
