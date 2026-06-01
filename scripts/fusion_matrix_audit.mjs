#!/usr/bin/env node

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { externalRepoCandidates } from "./external_repo_candidates.mjs";
import { buildExternalFusionPlan } from "./external_fusion_plan.mjs";

process.env.QUALITY_GATE_TEST = "1";

const root = fileURLToPath(new URL("../", import.meta.url));

const {
  buildCreativeDirectionPack,
  buildFormatPlaybook,
  buildPackagingVariants,
  buildProductionBlueprint,
  cleanRoomFusionCatalog,
  productionPipelineFor,
} = await import("../server.js");

function readText(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

function gitLsFiles(args = []) {
  try {
    return execFileSync("git", ["ls-files", ...args], { cwd: root, encoding: "utf8" })
      .split(/\r?\n/)
      .filter(Boolean);
  } catch {
    return ["git ls-files failed"];
  }
}

function patternPass(source, pattern) {
  return pattern.test(source);
}

function assertPatterns(label, source, patterns) {
  const missing = patterns.filter((pattern) => !patternPass(source, pattern)).map((pattern) => String(pattern));
  assert.deepEqual(missing, [], `${label} missing pattern(s): ${missing.join(", ")}`);
}

const serverSource = readText("server.js");
const appSource = readText("app.js");
const architectureSource = readText("docs/clean-room-fusion-architecture.md");
const externalAuditSource = readText("docs/external-repo-audit.md");
const gitignoreSource = readText(".gitignore");

const sampleTopic = "블록체인 작동 원리";
const sampleNotes = "장부, 블록, 해시, 노드, 합의, 검증, 보안 한계를 초보자가 이해하게 만든다.";
const sampleResearch = {
  required: true,
  sources: [
    {
      id: "S1",
      title: "Bitcoin: A Peer-to-Peer Electronic Cash System",
      host: "bitcoin.org",
      url: "https://bitcoin.org/bitcoin.pdf",
      snippet: "The Bitcoin whitepaper describes proof-of-work and a chain of blocks.",
      tier: "primary",
      reliability: 92,
      verified: true,
      checkedAt: new Date().toISOString(),
    },
    {
      id: "S2",
      title: "Intro to Ethereum - ethereum.org",
      host: "ethereum.org",
      url: "https://ethereum.org/en/developers/docs/intro-to-ethereum/",
      snippet: "Ethereum documentation explains blocks, transactions, nodes, and the network.",
      tier: "primary",
      reliability: 90,
      verified: true,
      checkedAt: new Date().toISOString(),
    },
  ],
};

const ownedModulePatterns = {
  "agentic-production-orchestrator": {
    server: [/buildProductionOrchestrator/, /scoreDimensions/, /decisionAuditTrail/, /assetStrategy/],
    app: [/Orchestrator/, /score dims/, /stageGraph/],
    docs: [/Production orchestrator/, /provider scorecard/, /decision audit trail/],
  },
  "topic-queue-virality": {
    server: [/function buildTopicStrategy/, /retentionArcSummary/, /Topic strategy/],
    app: [/renderStrategySummary/, /Strategy/],
    docs: [/Topic queue and viral scoring/],
  },
  "source-sanitized-research": {
    server: [/sourceQualitySummary/, /sourceFreshnessSummary/, /claimGroundingSummary/],
    app: [/source-audit\.json/, /evidenceHash/, /sourceFreshness/],
    docs: [/Source snippet sanitizer/, /Fetched source evidence/, /Source freshness gate/],
  },
  "adaptive-storyboard": {
    server: [/function normalizeManifest/, /manifestContractSummary/, /videoFormatSpec/],
    app: [/REQUIRED_MANIFEST_CONTRACT_VERSION/, /renderSceneDeck/],
    docs: [/Storyboard JSON/, /Adaptive format renderer/],
  },
  "visual-director": {
    server: [/buildCreativeDirectionPack/, /sceneVisualQualitySummary/, /visualPrompt/],
    app: [/visual-treatment\.json/, /buildVisualTreatmentProof/, /Visual plan/],
    docs: [/Visual diversity\/crop contracts/, /Creative direction pack/],
  },
  "packaging-variants": {
    server: [/buildPackagingVariants/, /packaging-lab/, /titleVariants/, /thumbnailVariants/],
    app: [/Title Variants/, /Thumbnail Variants/, /privateReviewCandidates/],
    docs: [/Packaging lab/],
  },
  "measured-tts-timeline": {
    server: [/createSpeech/, /tts-timeline/, /provider-adapter/],
    app: [/sceneAudioDurations/, /buildCaptionAlignment/, /audioProofSummary/],
    docs: [/Provider adapters/, /measured timeline/i],
  },
  "private-upload-package": {
    server: [/buildCostLedger/, /private-upload-package/, /upload-state-machine/],
    app: [/youtube-upload-request\.json/, /buildUploadStateMachine/, /thumbnails\.set/],
    docs: [/Upload readiness/, /Private upload executor/],
  },
  "feedback-loop": {
    server: [/performance-feedback/, /performance-feedback JSON/],
    app: [/buildPerformanceFeedbackSidecar/, /performance-feedback\.json/, /sourceAccuracyProtected/],
    docs: [/Performance feedback/],
  },
  "security-quarantine": {
    server: [/security-quarantine/, /directMergeAllowed/, /promptImportAllowed/],
    app: [/cleanRoomOnly/],
    docs: [/Explicit Non-goals/, /No third-party `AGENTS\.md`/],
  },
};

const expectedFusionIds = Object.keys(ownedModulePatterns);
const formats = ["youtube-long", "youtube-shorts", "youtube-clip"];
const trustByRepo = new Map(externalRepoCandidates.map((candidate) => [candidate.repo, candidate.trust]));
const externalFusionPlan = buildExternalFusionPlan();

for (const format of formats) {
  const pipelineIds = productionPipelineFor(format).map((step) => step.id);
  for (const id of [
    "clean-room-fusion",
    "production-orchestrator",
    "topic-strategy",
    "format-intelligence",
    "packaging-lab",
    "upload-package",
  ]) {
    assert.equal(pipelineIds.includes(id), true, `${format} pipeline missing ${id}`);
  }

  const catalog = cleanRoomFusionCatalog(format);
  const catalogIds = catalog.map((item) => item.id);
  for (const id of expectedFusionIds) {
    assert.equal(catalogIds.includes(id), true, `${format} fusion catalog missing ${id}`);
  }
  assert.equal(
    catalog.every((item) => item.proof?.includes("first-party contract only")),
    true,
    `${format} fusion catalog must stay first-party`,
  );
  const unscannedReferenceRepos = catalog.flatMap((item) =>
    (item.referenceRepos || [])
      .filter((repo) => trustByRepo.get(repo) === "unscanned-candidate")
      .map((repo) => `${item.id}:${repo}`),
  );
  assert.deepEqual(
    unscannedReferenceRepos,
    [],
    `${format} fusion catalog must not list unscanned candidates as fused references`,
  );
  const unscannedCandidateRepos = catalog.flatMap((item) => item.unscannedCandidateRepos || []);
  assert.equal(
    unscannedCandidateRepos.every((repo) => trustByRepo.get(repo) === "unscanned-candidate"),
    true,
    `${format} unscanned candidates must stay explicitly marked as unscanned candidates`,
  );
  assert.equal(
    catalog.every((item) =>
      (item.unscannedCandidateRepos || []).length
        ? /audit:external/.test(item.unscannedPolicy || "")
        : /audited local snapshots|aggregate audit scopes/.test(item.unscannedPolicy || ""),
    ),
    true,
    `${format} fusion catalog must explain scanned versus unscanned reference policy`,
  );
}

for (const [id, patterns] of Object.entries(ownedModulePatterns)) {
  assertPatterns(`${id} server proof`, serverSource, patterns.server);
  assertPatterns(`${id} browser proof`, appSource, patterns.app);
  assertPatterns(`${id} architecture proof`, architectureSource, patterns.docs);
}

const blueprint = buildProductionBlueprint({
  topic: sampleTopic,
  notes: sampleNotes,
  style: "documentary",
  format: "youtube-shorts",
  research: sampleResearch,
  sceneCount: 12,
  targetSeconds: 48,
});
const formatPlaybook = buildFormatPlaybook({
  topic: sampleTopic,
  notes: sampleNotes,
  style: "documentary",
  research: sampleResearch,
  selectedFormat: "youtube-shorts",
});
const creativePack = buildCreativeDirectionPack({
  topic: sampleTopic,
  notes: sampleNotes,
  style: "documentary",
  format: "youtube-shorts",
  research: sampleResearch,
});
const packaging = buildPackagingVariants({
  topic: sampleTopic,
  style: "documentary",
  format: "youtube-shorts",
  sources: sampleResearch.sources,
  scenes: [
    {
      caption: "여러 노드가 같은 장부를 검증한다.",
      claim: "블록체인은 여러 참여자가 같은 기록을 확인하는 장부 구조다.",
      visualPrompt: "노드 화면들이 같은 장부 기록을 비교하는 장면",
    },
    {
      caption: "해시가 블록 연결을 잠근다.",
      claim: "블록의 내용이 바뀌면 해시와 연결도 바뀐다.",
      visualPrompt: "블록 해시 문자열이 바뀌며 연결선이 끊기는 장면",
    },
  ],
  baseTitle: "블록체인 작동 원리: 장부부터 합의까지",
});

assert.equal(blueprint.cleanRoomOnly, true, "production blueprint must be clean-room");
assert.equal(blueprint.securityQuarantine.directMergeAllowed, false, "direct external merge must stay blocked");
assert.equal(blueprint.securityQuarantine.promptImportAllowed, false, "external prompt import must stay blocked");
assert.equal(blueprint.proofSpine?.cleanRoomOnly, true, "proof spine must be clean-room");
assert.equal(
  blueprint.proofSpine?.layers?.some((layer) => layer.id === "tts-caption-sync"),
  true,
  "proof spine must cover TTS and caption synchronization",
);
assert.equal(
  blueprint.proofSpine?.invariants?.some((item) => /hash-match/.test(item)),
  true,
  "proof spine must require script hash matching across artifacts",
);
assert.equal(blueprint.productionOrchestrator?.cleanRoomOnly, true, "orchestrator must be clean-room");
assert.equal(
  blueprint.productionOrchestrator?.providerSelection?.scoreDimensions?.reduce(
    (sum, item) => sum + Number(item.weight),
    0,
  ),
  100,
  "orchestrator provider score dimensions must sum to 100",
);
assert.equal(
  blueprint.productionOrchestrator?.stageGraph?.some((stage) => stage.id === "render-job"),
  true,
  "orchestrator must include a render job stage",
);
assert.equal(formatPlaybook.length >= 3, true, "format playbook must cover long, shorts, and clip");
assert.equal(creativePack.assetPolicy.externalCode, "forbidden", "creative pack must forbid external code");
assert.equal(packaging.cleanRoomOnly, true, "packaging lab must be clean-room");
assert.equal(packaging.titleVariants.length >= 3, true, "packaging lab must produce title variants");
assert.equal(packaging.thumbnailVariants.length >= 3, true, "packaging lab must produce thumbnail variants");

assertPatterns("external repo audit decision proof", externalAuditSource, [
  /reject-direct-merge`\s*\|\s*16/,
  /quarantine-prompts-clean-room-only`\s*\|\s*7/,
  /reference-only`\s*\|\s*4/,
  /Clean-room Ideas Absorbed Locally/,
]);
assertPatterns("gitignore quarantine proof", gitignoreSource, [/^\.cache\//m, /^\.env$/m, /^render-packages\//m]);
assert.deepEqual(gitLsFiles([".cache/repo-audit", ".env", ".env.local", "render-packages"]), []);
assert.equal(
  externalFusionPlan.contractVersion,
  "external-fusion-plan-v1",
  "external fusion plan contract version must stay explicit",
);
assert.equal(externalFusionPlan.policy.directMergeAllowed, false, "external fusion plan must block direct merge");
assert.equal(externalFusionPlan.policy.codeImportAllowed, false, "external fusion plan must block code import");
assert.equal(externalFusionPlan.policy.promptImportAllowed, false, "external fusion plan must block prompt import");
assert.equal(
  externalFusionPlan.modules.length,
  expectedFusionIds.length,
  "external fusion plan must cover every clean-room fusion module",
);
assert.deepEqual(
  externalFusionPlan.modules.map((item) => item.id).sort(),
  [...expectedFusionIds].sort(),
  "external fusion plan modules must match the fusion catalog modules",
);
assert.equal(
  externalFusionPlan.modules.every(
    (item) => item.directCodeImportAllowed === false && item.directPromptImportAllowed === false,
  ),
  true,
  "external fusion plan must keep all modules clean-room only",
);
assert.equal(
  externalFusionPlan.repoRecommendations.every(
    (item) =>
      item.directMergeAllowed === false && item.codeImportAllowed === false && item.promptImportAllowed === false,
  ),
  true,
  "external fusion plan must forbid direct import for every external repo",
);
assert.equal(
  externalFusionPlan.nextBacklog.length > 0,
  true,
  "external fusion plan must produce a next implementation backlog",
);

const matrix = cleanRoomFusionCatalog("youtube-shorts").map((item) => ({
  id: item.id,
  references: item.referenceRepos,
  unscannedCandidateRepos: item.unscannedCandidateRepos || [],
  unscannedPolicy: item.unscannedPolicy,
  gates: item.gates,
  firstPartyImplementation: item.firstPartyImplementation,
  forbiddenImports: item.forbiddenImports,
}));

console.log(
  JSON.stringify(
    {
      ok: true,
      formats,
      fusionModuleCount: expectedFusionIds.length,
      fusionModules: expectedFusionIds,
      matrix,
      packageQuarantine: {
        cacheIgnored: /^\.cache\//m.test(gitignoreSource),
        envIgnored: /^\.env$/m.test(gitignoreSource),
        trackedQuarantineFiles: gitLsFiles([".cache/repo-audit", ".env", ".env.local", "render-packages"]),
      },
      externalFusionPlan: {
        contractVersion: externalFusionPlan.contractVersion,
        scanReportLoaded: externalFusionPlan.scanReportLoaded,
        totals: externalFusionPlan.totals,
        decisions: externalFusionPlan.decisions,
        nextBacklog: externalFusionPlan.nextBacklog,
      },
      sampleContracts: {
        blueprintStages: blueprint.stages.map((stage) => stage.id),
        proofSpineLayers: blueprint.proofSpine.layers.map((layer) => layer.id),
        orchestratorStages: blueprint.productionOrchestrator.stageGraph.map((stage) => stage.id),
        providerScoreDimensions: blueprint.productionOrchestrator.providerSelection.scoreDimensions.length,
        formatTargets: formatPlaybook.map((item) => item.id),
        captionTemplates: creativePack.captionTemplates.length,
        shotGrammar: creativePack.shotGrammar.length,
        titleVariants: packaging.titleVariants.length,
        thumbnailVariants: packaging.thumbnailVariants.length,
      },
      note: "Clean-room fusion audit passed: external repo ideas map to first-party modules, gates, docs, and quarantine checks without direct code/prompt import.",
    },
    null,
    2,
  ),
);
