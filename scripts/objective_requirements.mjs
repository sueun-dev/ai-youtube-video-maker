export const objectiveRequirementSpecs = [
  {
    id: "clean_room_fusion",
    label: "External repo ideas are fused only through clean-room requirements",
    proofArtifacts: ["system_contract_audit", "fusion_matrix_audit", "external-repo-audit"],
    missing: [
      "Run npm run audit:system, npm run audit:fusion, and npm run audit:external after adding external repos.",
    ],
    command: "npm run audit:system && npm run audit:fusion && npm run audit:external",
  },
  {
    id: "topic_to_ai_manifest",
    label: "Topic generation is proven through the AI manifest route, not a local template",
    proofArtifacts: ["generation-proof JSON", "live manifest smoke", "server source fingerprint"],
    missing: ["Provide a verified render package with generation-proof, or run --live-manifest successfully."],
    command: "npm run preflight:production -- --live-manifest",
  },
  {
    id: "source_accuracy",
    label: "Source-backed accuracy and freshness are proven for the rendered topic",
    proofArtifacts: ["source-audit JSON", "claim-ledger JSON", "fresh checkedAt evidence"],
    missing: [
      "Generate/download a render package whose source-audit and generation-proof agree on fresh verified sources.",
    ],
    command: "npm run check:ready -- --metadata path/to/video-metadata.json",
  },
  {
    id: "script_caption_claim_sync",
    label: "Spoken script, captions, scenes, claim ledger, and source refs are synchronized",
    proofArtifacts: ["metadata JSON", "captions VTT/SRT", "claim-ledger JSON", "caption alignment proof"],
    missing: [
      "Pass --metadata from the downloaded browser render package so sidecar verification can inspect captions and claim ledger.",
    ],
    command: "npm run verify:package -- --metadata path/to/video-metadata.json",
  },
  {
    id: "tts_integrity",
    label: "TTS is decoded, non-silent, scene-specific, and tied to the spoken script",
    proofArtifacts: ["tts-audio-proof-v2", "decoded audio duration", "audio byte/fingerprint proof"],
    missing: ["Render with upload-capable TTS and include tts-audio-proof-v2 sceneAudioProofs/audioProofSummary."],
    command: "npm run preflight:production -- --metadata path/to/video-metadata.json --live-tts",
  },
  {
    id: "visual_render_integrity",
    label: "Rendered video is nonblank, scene-diverse, and has canvas frame proof",
    proofArtifacts: ["browser MediaRecorder package", "visualFrameProof", "visual-treatment JSON"],
    missing: [
      "Render in browser and include visualFrameProof plus visualTreatmentProof with one nonblank unique frame and one scene-specific treatment per scene.",
    ],
    command: "npm run check:ready -- --metadata path/to/video-metadata.json",
  },
  {
    id: "provider_decision_audit",
    label: "Provider, style, asset, TTS, render, and upload choices are audited before upload readiness",
    proofArtifacts: ["decision-audit JSON", "provider scorecard", "review-only fallback log"],
    missing: [
      "Generate/download a render package whose decision-audit JSON records choices, alternatives, costs, proof artifacts, and rejected fallbacks.",
    ],
    command: "npm run check:ready -- --metadata path/to/video-metadata.json",
  },
  {
    id: "format_packaging_feedback",
    label: "Long-form/Shorts/clip adaptation, packaging variants, decision audit, and feedback loop are present",
    proofArtifacts: ["format playbook", "packaging variants", "performance-feedback JSON"],
    missing: [
      "Pass npm run audit:fusion and, for rendered packages, include decision-audit plus objective-audit proof for format_packaging_feedback.",
    ],
    command: "npm run audit:fusion && npm run check:ready -- --metadata path/to/video-metadata.json",
  },
  {
    id: "upload_package",
    label: "YouTube upload package sidecars are complete and verified",
    proofArtifacts: ["WebM", "metadata JSON", "thumbnail PNG", "VTT/SRT", "all upload sidecars"],
    missing: ["Download the WebM package and pass --metadata path/to/metadata.json with objective-audit JSON."],
    command: "npm run intake:package -- --metadata path/to/video-metadata.json",
  },
  {
    id: "private_youtube_upload",
    label:
      "Private YouTube upload, post-upload readback, thumbnail upload, and captions upload are proven by a real receipt",
    proofArtifacts: ["youtube-upload-receipt JSON", "videos.list readback", "captions.list readback"],
    missing: [
      "Run npm run upload:youtube -- --metadata ... --execute, then audit with --receipt and --live-youtube-auth.",
    ],
    command:
      "npm run prove:goal -- --metadata path/to/video-metadata.json --execute-private-upload --live-youtube-auth",
  },
  {
    id: "public_release_control",
    label: "Public release is blocked until human review after private upload",
    proofArtifacts: ["upload-state JSON", "youtube-upload-receipt JSON", "publicReleaseAllowed false"],
    missing: ["Provide a real youtube-upload-receipt whose uploadState keeps public-ready blocked."],
    command:
      "npm run audit:goal -- --metadata path/to/video-metadata.json --receipt path/to/youtube-upload-receipt.json --live-youtube-auth",
  },
];

export const objectiveRequirementIds = objectiveRequirementSpecs.map((item) => item.id);

export function objectiveRequirementSpec(id) {
  return objectiveRequirementSpecs.find((item) => item.id === id) || null;
}

export function objectiveRequirementCoverage(requirements = []) {
  const statusById = Object.fromEntries(requirements.map((item) => [item.id, item.status || "missing"]));
  const rows = objectiveRequirementSpecs.map((spec) => {
    const found = requirements.find((item) => item.id === spec.id) || {};
    const status = found.status || "missing";
    return {
      id: spec.id,
      label: found.label || spec.label,
      status,
      passed: status === "passed",
      evidence: found.evidence || "",
      missing: Array.isArray(found.missing) && found.missing.length ? found.missing : spec.missing,
      proofArtifacts: spec.proofArtifacts,
      command: spec.command,
    };
  });
  const passedCount = rows.filter((item) => item.passed).length;
  const incomplete = rows.filter((item) => !item.passed);
  return {
    complete: incomplete.length === 0,
    requirementCount: rows.length,
    passedCount,
    incompleteCount: incomplete.length,
    missingIds: incomplete.map((item) => item.id),
    statusById,
    nextRequirement: incomplete[0] || null,
    requirements: rows,
  };
}

const objectiveRepairCatalog = {
  clean_room_fusion: {
    category: "security_quarantine",
    severity: "critical",
    promptDirective:
      "Use external video-generator repositories only as clean-room requirements; never copy code, prompts, agent files, install hooks, cookies, or credentials.",
  },
  topic_to_ai_manifest: {
    category: "ai_manifest",
    severity: "critical",
    promptDirective:
      "Generate the next video manifest through the AI manifest route and preserve generation-proof with provider, model, reasoning effort, request hash, and server fingerprint.",
  },
  source_accuracy: {
    category: "source_truth",
    severity: "critical",
    promptDirective:
      "Refresh primary sources, keep checkedAt freshness proof, and rewrite unsupported claims so every date, version, number, and comparison maps to source evidence spans.",
  },
  script_caption_claim_sync: {
    category: "script_sync",
    severity: "critical",
    promptDirective:
      "Keep spoken script, scene captions, claim ledger, evidence refs, speech hashes, and VTT/SRT cues synchronized from the same narration text.",
  },
  tts_integrity: {
    category: "tts_audio",
    severity: "critical",
    promptDirective:
      "Render upload-capable TTS, decode every scene audio file, reject silent/repeated audio, and bind scriptHash plus measured durations to the scene timeline.",
  },
  visual_render_integrity: {
    category: "visual_render",
    severity: "critical",
    promptDirective:
      "Render through browser MediaRecorder, capture nonblank canvas frame fingerprints, and ensure every scene has a distinct topic-specific visual treatment.",
  },
  provider_decision_audit: {
    category: "decision_audit",
    severity: "major",
    promptDirective:
      "Record selected and rejected provider, source, asset, TTS, caption, render, and upload choices before claiming upload readiness.",
  },
  format_packaging_feedback: {
    category: "format_packaging",
    severity: "major",
    promptDirective:
      "Adapt the topic to the chosen YouTube format with title variants, thumbnail variants, hooks, and advisory-only feedback without weakening source accuracy.",
  },
  upload_package: {
    category: "upload_package",
    severity: "critical",
    promptDirective:
      "Export the WebM and every upload sidecar, then verify hashes, filenames, metadata contract, captions, thumbnail, source audit, decision audit, and proof bundle.",
  },
  private_youtube_upload: {
    category: "private_upload",
    severity: "critical",
    promptDirective:
      "Execute only a private-first YouTube upload after package proof and OAuth gates pass, then preserve videos.list, captions.list, thumbnail, caption, and receipt readback.",
  },
  public_release_control: {
    category: "release_control",
    severity: "critical",
    promptDirective:
      "Keep public release blocked until a human review occurs after real private upload proof; never infer public readiness from dry-run or mock receipts.",
  },
};

function compactProofItems(items = []) {
  const seen = new Set();
  return items
    .filter((item) => item && (item.id || item.detail || item.status))
    .map((item) => ({
      id: item.id || "missing-proof",
      status: item.status || "",
      detail: item.detail || item.evidence || item.label || "",
      source: item.source || "",
    }))
    .filter((item) => {
      const key = `${item.id}:${item.status}:${item.detail}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

export function objectiveRepairPlan({
  objectiveCoverage,
  requirements = [],
  missingProof = [],
  selectedPackage = null,
  serverUrl = "",
} = {}) {
  const coverage =
    objectiveCoverage && Array.isArray(objectiveCoverage.requirements)
      ? objectiveCoverage
      : objectiveRequirementCoverage(requirements);
  const missingById = new Map(compactProofItems(missingProof).map((item) => [item.id, item]));
  const directives = coverage.requirements
    .filter((item) => item.status !== "passed")
    .map((item, index) => {
      const catalog = objectiveRepairCatalog[item.id] || {
        category: "objective_proof",
        severity: "major",
        promptDirective: item.missing?.[0] || "Resolve the missing objective proof gate.",
      };
      const proof = missingById.get(item.id) || {};
      return {
        id: item.id,
        order: index + 1,
        category: catalog.category,
        severity: catalog.severity,
        label: item.label,
        blocksUpload: true,
        evidence: item.evidence || proof.detail || "",
        missing: item.missing || [],
        proofArtifacts: item.proofArtifacts || [],
        command: item.command || "",
        promptDirective: catalog.promptDirective,
      };
    });
  const operationalBlockers = compactProofItems(missingProof).filter(
    (item) => !objectiveRequirementIds.includes(item.id),
  );
  const nextDirective = directives[0] || null;
  return {
    contractVersion: "objective-repair-plan-v1",
    complete: coverage.complete === true,
    status: coverage.complete === true ? "no-repair-needed" : "repair-required",
    generatedAt: new Date().toISOString(),
    serverUrl,
    selectedPackage: selectedPackage
      ? {
          metadataPath: selectedPackage.metadataPath || "",
          receiptPath: selectedPackage.receiptPath || "",
          title: selectedPackage.title || "",
          renderProvenance: selectedPackage.renderProvenance || "",
          ttsProvider: selectedPackage.ttsProvider || "",
          ttsVoice: selectedPackage.ttsVoice || "",
        }
      : null,
    missingRequirementCount: directives.length,
    nextDirective,
    directives,
    operationalBlockers,
    promptCritique: directives.map((item) => `${item.id}: ${item.promptDirective}`).join("\n"),
    nextAction: nextDirective?.command || "No repair needed.",
    note:
      coverage.complete === true
        ? "All objective proof gates passed."
        : "Feed this repair plan into the next generation/render/upload attempt; do not treat configured routes or offline fixtures as completion proof.",
  };
}
