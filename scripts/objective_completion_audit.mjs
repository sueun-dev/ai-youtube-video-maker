#!/usr/bin/env node

import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { objectiveRequirementCoverage } from "./objective_requirements.mjs";
import { requiredTtsAudioProofVersion } from "./upload_package_contract.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));

function parseArgs(argv = []) {
  const args = { strict: false };
  for (let index = 0; index < argv.length; index += 1) {
    const item = argv[index];
    if (item === "--strict") args.strict = true;
    else if (item.startsWith("--") && item.includes("=")) {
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

function gateMap(preflight) {
  return new Map((preflight?.gates || []).map((gate) => [gate.id, gate]));
}

function result(id, label, passed, evidence, missing = []) {
  return {
    id,
    label,
    status: passed ? "passed" : "missing",
    evidence,
    missing,
  };
}

function fileContains(filePath, pattern) {
  if (!existsSync(filePath)) return false;
  return pattern.test(readFileSync(filePath, "utf8"));
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const preflightArgs = [];
  for (const key of ["metadata", "receipt", "server-url", "topic", "style", "format"]) {
    if (args[key]) preflightArgs.push(`--${key}`, String(args[key]));
  }
  for (const flag of [
    "live-manifest",
    "live-tts",
    "live-youtube-auth",
    "require-browser-render",
    "require-upload-tts",
  ]) {
    if (args[flag]) preflightArgs.push(`--${flag}`);
  }

  const [preflightRun, systemRun, fusionRun] = await Promise.all([
    runNode(path.join(root, "scripts/production_readiness_preflight.mjs"), preflightArgs),
    runNode(path.join(root, "scripts/system_contract_audit.mjs")),
    runNode(path.join(root, "scripts/fusion_matrix_audit.mjs")),
  ]);
  const preflight = parseJson(preflightRun.stdout || preflightRun.stderr);
  const systemAudit = parseJson(systemRun.stdout || systemRun.stderr);
  const fusionAudit = parseJson(fusionRun.stdout || fusionRun.stderr);
  const gates = gateMap(preflight);
  const packageGate = gates.get("browser-render-package") || {};
  const objectiveAuditGate = gates.get("objective-audit-integrity") || {};
  const decisionAuditGate = gates.get("decision-audit-integrity") || {};
  const ttsProof = packageGate.proofSummary?.tts || {};
  const captionProof = packageGate.proofSummary?.captionAlignment || {};
  const visualProof = packageGate.proofSummary?.renderVisual || {};
  const renderProvenance = packageGate.proofSummary?.renderProvenance || {};
  const realBrowserRender = packageGate.status === "passed" && renderProvenance.mode === "browser-mediarecorder";
  const sidecarProofTrusted = packageGate.sidecarsVerified === true || packageGate.status === "passed";
  const packageObjectiveStatuses = objectiveAuditGate.statuses || {};
  const packageObjectiveStatusKnown = Object.keys(packageObjectiveStatuses).length > 0;
  const packageObjectiveAllows = (id) => {
    if (!packageObjectiveStatusKnown) return true;
    if (objectiveAuditGate.status === "passed" && packageObjectiveStatuses[id] === "passed") return true;
    return sidecarProofTrusted && id === "topic_to_ai_manifest" && packageObjectiveStatuses[id] === "passed";
  };
  const externalAuditDoc = path.join(root, "docs/external-repo-audit.md");

  const requirements = [
    result(
      "clean_room_fusion",
      "External repo ideas are fused only through clean-room requirements",
      systemAudit?.ok === true &&
        fusionAudit?.ok === true &&
        fileContains(externalAuditDoc, /reject-direct-merge`\s*\|\s*16/) &&
        fileContains(externalAuditDoc, /No external `AGENTS\.md`, `CLAUDE\.md`, `SKILL\.md`/),
      "system_contract_audit and fusion_matrix_audit ok plus external repo audit forbids direct merge and external prompt imports",
      ["Run npm run audit:system, npm run audit:fusion, and npm run audit:external after adding external repos."],
    ),
    result(
      "topic_to_ai_manifest",
      "Topic generation is proven through the AI manifest route, not a local template",
      gates.get("ai-manifest-route")?.status === "passed" && packageObjectiveAllows("topic_to_ai_manifest"),
      gates.get("ai-manifest-route")?.detail || "missing ai-manifest-route gate",
      ["Provide a verified render package with generation-proof, or run --live-manifest successfully."],
    ),
    result(
      "source_accuracy",
      "Source-backed accuracy and freshness are proven for the rendered topic",
      gates.get("source-freshness-proof")?.status === "passed" && packageObjectiveAllows("source_accuracy"),
      gates.get("source-freshness-proof")?.detail || "missing source-freshness-proof gate",
      ["Generate/download a render package whose source-audit and generation-proof agree on fresh verified sources."],
    ),
    result(
      "script_caption_claim_sync",
      "Spoken script, captions, scenes, claim ledger, and source refs are synchronized",
      realBrowserRender &&
        captionProof.captionAlignmentPassed === true &&
        captionProof.cleanRoomOnly === true &&
        captionProof.cueCount >= captionProof.sceneCount &&
        captionProof.longCueCount === 0 &&
        packageObjectiveAllows("script_caption_claim_sync"),
      packageGate.detail || "missing browser-render-package gate",
      [
        "Pass --metadata from the downloaded browser render package so sidecar verification can inspect captions and claim ledger.",
      ],
    ),
    result(
      "tts_integrity",
      "TTS is decoded, non-silent, scene-specific, and tied to the spoken script",
      gates.get("tts-upload-provider")?.status === "passed" &&
        ttsProof.proofVersion === requiredTtsAudioProofVersion &&
        ttsProof.durationSource === "decoded-audio-buffer" &&
        ttsProof.audioProofPassed === true &&
        ttsProof.nonSilentAudioCount === ttsProof.sceneCount &&
        ttsProof.silentAudioCount === 0 &&
        ttsProof.uniqueAudioFingerprintCount >= Math.min(Number(ttsProof.sceneCount) || 0, 3) &&
        ttsProof.scriptIntegrityPassed === true &&
        ttsProof.nonRepeatedAudioPassed === true &&
        ttsProof.decodeFormatPassed === true &&
        ttsProof.byteHashPassed === true &&
        packageObjectiveAllows("tts_integrity"),
      gates.get("tts-upload-provider")?.detail || "missing TTS proof",
      [
        `Render with upload-capable TTS and include ${requiredTtsAudioProofVersion} sceneAudioProofs/audioProofSummary in metadata.tts.`,
      ],
    ),
    result(
      "visual_render_integrity",
      "Rendered video is nonblank, scene-diverse, and has canvas frame proof",
      realBrowserRender &&
        visualProof.visualTreatmentPassed === true &&
        visualProof.treatmentCount === visualProof.sampleCount &&
        visualProof.treatmentSceneCount === visualProof.sampleCount &&
        visualProof.missingTreatmentCount === 0 &&
        visualProof.genericTreatmentCount === 0 &&
        visualProof.duplicateTreatmentCount === 0 &&
        visualProof.sceneLinkedTreatmentCount === visualProof.nonSourceTreatmentCount &&
        visualProof.visualFrameProofPassed === true &&
        visualProof.nonBlankFrameCount === visualProof.sampleCount &&
        visualProof.blankFrameCount === 0 &&
        visualProof.uniqueFrameFingerprintCount >= Math.min(Number(visualProof.sampleCount) || 0, 3) &&
        packageObjectiveAllows("visual_render_integrity"),
      packageGate.detail || "missing render visual proof",
      [
        "Render in browser and include visualFrameProof plus visualTreatmentProof with one nonblank unique frame and one scene-specific treatment per scene.",
      ],
    ),
    result(
      "provider_decision_audit",
      "Provider, style, asset, TTS, render, and upload choices are audited before upload readiness",
      decisionAuditGate.status === "passed" && packageObjectiveAllows("provider_decision_audit"),
      decisionAuditGate.detail || "missing decision-audit-integrity gate",
      [
        "Generate/download a render package whose decision-audit JSON records choices, alternatives, costs, proof artifacts, and rejected fallbacks.",
      ],
    ),
    result(
      "format_packaging_feedback",
      "Long-form/Shorts/clip adaptation, packaging variants, decision audit, and feedback loop are present",
      fusionAudit?.ok === true &&
        decisionAuditGate.status === "passed" &&
        packageObjectiveAllows("format_packaging_feedback"),
      fusionAudit?.ok
        ? `${fusionAudit.fusionModuleCount} fusion module(s), formats: ${(fusionAudit.formats || []).join(", ")}; decision-audit integrity: ${decisionAuditGate.status || "missing"}`
        : "missing clean-room fusion matrix audit",
      [
        "Pass npm run audit:fusion and, for rendered packages, include decision-audit plus objective-audit proof for format_packaging_feedback.",
      ],
    ),
    result(
      "upload_package",
      "YouTube upload package sidecars are complete and verified",
      realBrowserRender && packageGate.status === "passed" && objectiveAuditGate.status === "passed",
      packageGate.status === "passed"
        ? `verified files: ${Object.keys(packageGate.files || {}).join(", ")}; objective-audit integrity: ${objectiveAuditGate.status || "missing"}`
        : packageGate.detail || "missing upload package",
      ["Download the WebM package and pass --metadata path/to/metadata.json with objective-audit JSON."],
    ),
    result(
      "private_youtube_upload",
      "Private YouTube upload, post-upload readback, thumbnail upload, and captions upload are proven by a real receipt",
      gates.get("private-upload-execution")?.status === "passed" &&
        gates.get("youtube-private-upload-auth")?.status === "passed",
      gates.get("private-upload-execution")?.detail || "missing private upload execution proof",
      ["Run npm run upload:youtube -- --metadata ... --execute, then audit with --receipt and --live-youtube-auth."],
    ),
    result(
      "public_release_control",
      "Public release is blocked until human review after private upload",
      gates.get("private-upload-execution")?.status === "passed" &&
        gates.get("private-upload-execution")?.publicReleaseAllowed === false,
      gates.get("private-upload-execution")?.status === "passed"
        ? "receipt keeps publicReleaseAllowed false"
        : "receipt proof is still missing",
      ["Provide a real youtube-upload-receipt whose uploadState keeps public-ready blocked."],
    ),
  ];

  const objectiveCoverage = objectiveRequirementCoverage(requirements);
  const complete = objectiveCoverage.complete;
  const payload = {
    ok: true,
    complete,
    generatedAt: new Date().toISOString(),
    objective:
      "AI topic -> accurate sourced script -> synchronized HTML/video scenes -> verified TTS -> upload-ready private YouTube package.",
    requirements,
    objectiveCoverage,
    preflight: {
      ready: preflight?.ready === true,
      strict: preflight?.strict === true,
      missingProof: preflight?.missingProof || [],
      decisionAudit: decisionAuditGate.status
        ? {
            status: decisionAuditGate.status,
            choiceCount: decisionAuditGate.choiceCount || 0,
            requiredChoicesPresent: decisionAuditGate.requiredChoicesPresent === true,
            missingChoiceIds: decisionAuditGate.missingChoiceIds || [],
          }
        : null,
      objectiveAudit: objectiveAuditGate.status
        ? {
            status: objectiveAuditGate.status,
            conservativeBeforeUpload: objectiveAuditGate.conservativeBeforeUpload === true,
            requiredPackagePassed: objectiveAuditGate.requiredPackagePassed === true,
            statuses: objectiveAuditGate.statuses || {},
          }
        : null,
    },
    commands: {
      nonStrict: "npm run audit:goal",
      withPackage: "npm run audit:goal -- --metadata path/to/video-metadata.json",
      withUploadReceipt:
        "npm run audit:goal -- --metadata path/to/video-metadata.json --receipt path/to/youtube-upload-receipt.json --live-youtube-auth",
      strict:
        "npm run audit:goal -- --strict --metadata path/to/video-metadata.json --receipt path/to/youtube-upload-receipt.json --live-youtube-auth",
    },
    note: "This is the objective-level audit. Passing unit tests or configured credentials is not enough; every requirement needs current proof.",
  };

  const output = JSON.stringify(payload, null, 2);
  if (args.strict && !complete) {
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
