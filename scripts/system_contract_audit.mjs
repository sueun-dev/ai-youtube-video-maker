import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";

process.env.QUALITY_GATE_TEST = "1";

const {
  buildCreativeDirectionPack,
  buildFormatPlaybook,
  buildPackagingVariants,
  buildProductionBlueprint,
  buildProductionOrchestrator,
  buildTopicStrategy,
  cleanRoomFusionCatalog,
  autoFormatDecision,
  productionPipelineFor,
} = await import("../server.js");

function readText(path) {
  return fs.readFileSync(new URL(path, import.meta.url), "utf8");
}

function includesAll(actual, expected, label) {
  for (const item of expected) {
    assert.equal(actual.includes(item), true, `${label} missing ${item}`);
  }
}

function sourceContains(source, pattern, message) {
  assert.match(source, pattern, message);
}

function sourceDoesNotContain(source, pattern, message) {
  assert.equal(pattern.test(source), false, message);
}

const serverSource = readText("../server.js");
const appSource = readText("../app.js");
const promptSource = readText("../VIDEO_SYSTEM_PROMPT.md");
const readmeSource = readText("../README.md");
const gitignoreSource = readText("../.gitignore");
const architectureSource = readText("../docs/clean-room-fusion-architecture.md");
const uploadContractSource = readText("./upload_package_contract.mjs");
const verifierSource = readText("./verify_upload_package.mjs");
const ttsProviderAuditSource = readText("./tts_provider_audit.mjs");
const productionPreflightSource = readText("./production_readiness_preflight.mjs");
const objectiveCompletionAuditSource = readText("./objective_completion_audit.mjs");
const objectiveRequirementsSource = readText("./objective_requirements.mjs");
const fusionMatrixAuditSource = readText("./fusion_matrix_audit.mjs");
const externalFusionPlanSource = readText("./external_fusion_plan.mjs");
const externalRepoAuditSource = readText("./audit_external_repos.mjs");
const externalRepoCandidatesSource = readText("./external_repo_candidates.mjs");
const externalRepoRefreshSource = readText("./refresh_external_repos.mjs");
const proofBundleSource = readText("./build_proof_bundle.mjs");
const goalEvidenceSource = readText("./collect_goal_evidence.mjs");
const packageIntakeSource = readText("./package_intake.mjs");
const packageWatcherSource = readText("./watch_render_packages.mjs");
const productionLoopSource = readText("./production_loop.mjs");
const productionJobContractSource = readText("./production_job_contract.mjs");
const renderPackageStoreSource = readText("./render_package_store.mjs");
const goalProofSource = readText("./prove_goal_package.mjs");
const goalDoctorSource = readText("./goal_doctor.mjs");
const verifiedServerSource = readText("./verified_server.mjs");
const serverIdentitySource = readText("./server_identity.mjs");
const oauthManifestSource = readText("./oauth_manifest.py");
const topicGeneralizationEvalSource = readText("./topic_generalization_eval.mjs");
const sourceFidelityEvalSource = readText("./source_fidelity_eval.mjs");
const qualityGateTestsSource = readText("./quality_gate_tests.mjs");
const ttsLiveProofSource = readText("./tts_live_proof.mjs");
const geminiTtsLiveSmokeSource = readText("./gemini_tts_live_smoke.mjs");
const openaiRealtimeTtsLiveSmokeSource = readText("./openai_realtime_tts_live_smoke.mjs");
const manifestLiveSmokeSource = readText("./manifest_live_smoke.mjs");
const youtubeAuthSmokeSource = readText("./youtube_auth_smoke.mjs");
const youtubeOAuthSetupSource = readText("./youtube_oauth_setup.mjs");
const youtubePrivateUploadSource = readText("./youtube_private_upload.mjs");
const packageJson = JSON.parse(readText("../package.json"));

const expectedContractVersion = "production-blueprint-v37";
const topic = "블록체인 작동 원리";
const research = {
  required: true,
  sources: [
    {
      id: "S1",
      title: "Bitcoin: A Peer-to-Peer Electronic Cash System",
      host: "bitcoin.org",
      url: "https://bitcoin.org/bitcoin.pdf",
      snippet: "The Bitcoin whitepaper describes proof-of-work and a chain of blocks.",
      tier: "primary",
      reliability: 90,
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
      reliability: 92,
      verified: true,
      checkedAt: new Date().toISOString(),
    },
  ],
};
const notes = "초보자가 장부, 블록, 해시, 노드, 합의, 검증, 보안 한계를 순서대로 이해하게 만든다.";
const blueprint = buildProductionBlueprint({
  topic,
  notes,
  style: "documentary",
  format: "youtube-shorts",
  research,
  sceneCount: 12,
  targetSeconds: 48,
});
const strategy = buildTopicStrategy({
  topic,
  notes,
  style: "documentary",
  format: "youtube-shorts",
  research,
});
const formatPlaybook = buildFormatPlaybook({
  topic,
  notes,
  style: "documentary",
  research,
  selectedFormat: "youtube-shorts",
});
const creativeDirectionPack = buildCreativeDirectionPack({
  topic,
  notes,
  style: "documentary",
  format: "youtube-shorts",
  research,
});
const productionOrchestrator = buildProductionOrchestrator({
  topic,
  notes,
  style: "documentary",
  format: "youtube-shorts",
  research,
  topicStrategy: strategy,
  selectedFormatPlan: formatPlaybook.find((item) => item.selected),
  creativeDirectionPack,
});
const packagingVariants = buildPackagingVariants({
  topic,
  style: "documentary",
  format: "youtube-shorts",
  sources: research.sources,
  scenes: [
    {
      caption: "분산 장부가 같은 기록을 나눠 가진다.",
      claim: "블록체인은 여러 노드가 같은 장부 상태를 검증하는 구조다.",
      visualPrompt: "여러 노드 화면이 같은 거래 기록을 비교하는 장면",
    },
    {
      caption: "해시는 블록의 지문처럼 바뀐다.",
      claim: "해시가 바뀌면 뒤 블록 연결도 깨진다.",
      visualPrompt: "블록 해시 값이 흔들리며 다음 블록 연결선을 끊는 장면",
    },
  ],
  baseTitle: "블록체인 작동 원리: 장부부터 합의까지",
});
const pipelineIds = productionPipelineFor("youtube-shorts").map((step) => step.id);
const fusionIds = cleanRoomFusionCatalog("youtube-shorts").map((item) => item.id);
const blueprintStageIds = blueprint.stages.map((stage) => stage.id);
const sidecars = blueprint.uploadContract.sidecars;

assert.equal(
  blueprint.contractVersion,
  expectedContractVersion,
  "blueprint contract version must match active manifest version",
);
assert.equal(blueprint.cleanRoomOnly, true, "blueprint must be clean-room only");
includesAll(
  blueprintStageIds,
  [
    "intake",
    "orchestrator",
    "research",
    "editorial",
    "format-intelligence",
    "creative-director",
    "packaging-lab",
    "visual-director",
    "narration-director",
    "quality-loop",
    "render",
    "upload",
    "feedback",
  ],
  "blueprint stages",
);
includesAll(
  pipelineIds,
  [
    "clean-room-fusion",
    "production-orchestrator",
    "topic-strategy",
    "source-research",
    "source-sanitizer",
    "visual-style-engine",
    "creative-direction-pack",
    "format-intelligence",
    "format-renderer",
    "packaging-lab",
    "ai-manifest",
    "quality-loop",
    "tts-timeline",
    "render-export",
    "upload-package",
    "upload-state-machine",
    "performance-feedback",
  ],
  "production pipeline",
);
includesAll(
  formatPlaybook.map((item) => item.id),
  ["youtube-long", "youtube-shorts", "youtube-clip"],
  "format playbook",
);
assert.equal(
  formatPlaybook.find((item) => item.id === "youtube-shorts")?.selected,
  true,
  "format playbook must mark the selected format",
);
assert.equal(
  formatPlaybook.every((item) => /first-party format playbook/.test(item.cleanRoomSource || "")),
  true,
  "format playbook must stay first-party and clean-room",
);
assert.equal(
  autoFormatDecision({
    topic: "AI 제품 발표 요약",
    notes: "쇼츠로 짧게",
    style: "news",
    requestedFormat: "auto",
    research,
  }).selected,
  "youtube-shorts",
  "auto format decision must route explicit short-form requests to Shorts",
);
assert.equal(
  autoFormatDecision({
    topic: "블록체인 작동 원리",
    notes: "초보자가 원리와 한계를 자세히 이해하게 만든다",
    style: "documentary",
    requestedFormat: "auto",
    research,
  }).selected,
  "youtube-long",
  "auto format decision must route evidence-heavy documentary topics to long-form",
);
assert.equal(creativeDirectionPack.cleanRoomOnly, true, "creative direction pack must stay clean-room only");
assert.equal(
  creativeDirectionPack.captionTemplates.length >= 3,
  true,
  "creative direction pack must include caption templates",
);
assert.equal(
  creativeDirectionPack.shotGrammar.length >= 5,
  true,
  "creative direction pack must include full shot grammar",
);
assert.equal(
  creativeDirectionPack.assetPolicy.externalCode,
  "forbidden",
  "creative direction pack must reject external code",
);
assert.equal(packagingVariants.cleanRoomOnly, true, "packaging variants must stay clean-room only");
assert.equal(
  packagingVariants.titleVariants.length >= 3,
  true,
  "packaging variants must include multiple title candidates",
);
assert.equal(
  packagingVariants.thumbnailVariants.length >= 3,
  true,
  "packaging variants must include multiple thumbnail candidates",
);
assert.equal(
  packagingVariants.descriptionHooks.length >= 2,
  true,
  "packaging variants must include multiple description hooks",
);
assert.equal(productionOrchestrator.cleanRoomOnly, true, "production orchestrator must stay clean-room only");
assert.equal(
  productionOrchestrator.providerSelection.scoreDimensions.length >= 7,
  true,
  "production orchestrator must expose scored provider selection",
);
assert.equal(
  productionOrchestrator.providerSelection.scoreDimensions.reduce((sum, item) => sum + Number(item.weight), 0),
  100,
  "production orchestrator score dimensions must sum to 100",
);
assert.equal(
  productionOrchestrator.stageGraph.some((stage) => stage.id === "asset-strategy"),
  true,
  "production orchestrator must include asset strategy stage",
);
assert.equal(
  productionOrchestrator.assetStrategy.defaultRenderer,
  "first-party HTML/CSS/canvas scenes",
  "production orchestrator must keep the first-party HTML renderer as the default",
);
includesAll(
  fusionIds,
  [
    "agentic-production-orchestrator",
    "topic-queue-virality",
    "source-sanitized-research",
    "adaptive-storyboard",
    "visual-director",
    "packaging-variants",
    "measured-tts-timeline",
    "private-upload-package",
    "feedback-loop",
    "security-quarantine",
  ],
  "clean-room fusion catalog",
);
includesAll(
  sidecars,
  [
    "metadata JSON",
    "description TXT",
    "captions VTT",
    "captions SRT",
    "thumbnail PNG",
    "thumbnail-spec JSON",
    "YouTube upload-request JSON",
    "generation-proof JSON",
    "claim-ledger JSON",
    "source-audit JSON",
    "upload-state JSON",
    "render-proof JSON",
    "visual-treatment JSON",
    "performance-feedback JSON",
    "objective-audit JSON",
  ],
  "upload package sidecars",
);
assert.equal(strategy.score >= 58, true, "well-scoped sourced topic should be usable");
assert.equal(
  blueprint.rejectedImports.some((item) => /third-party prompts/.test(item)),
  true,
  "blueprint must reject third-party prompt imports",
);
assert.equal(
  blueprint.rejectedImports.some((item) => /cookie\/session/.test(item)),
  true,
  "blueprint must reject cookie/session automation imports",
);
assert.equal(
  blueprint.visualDirection.rules.some((rule) => /visualPrompt/.test(rule)),
  true,
  "blueprint must require scene-specific visual direction",
);
assert.equal(
  blueprint.formatPlaybook.some((item) => item.id === "youtube-shorts" && item.selected === true),
  true,
  "blueprint must expose selected format playbook",
);
assert.equal(
  blueprint.creativeDirectionPack?.cleanRoomOnly,
  true,
  "blueprint must expose clean-room creative direction pack",
);
assert.equal(
  blueprint.creativeDirectionPack?.captionTemplates?.some((item) => item.id === "kinetic-keyword"),
  true,
  "blueprint creative direction pack must expose caption templates",
);
assert.equal(
  blueprint.creativeDirectionPack?.assetPolicy?.externalPrompts,
  "forbidden",
  "blueprint creative direction pack must forbid external prompts",
);
assert.equal(blueprint.proofSpine?.cleanRoomOnly, true, "blueprint proof spine must stay clean-room only");
includesAll(
  blueprint.proofSpine?.layers?.map((item) => item.id) || [],
  [
    "topic-intent",
    "source-truth",
    "storyboard-script",
    "tts-caption-sync",
    "visual-render-proof",
    "private-upload-package",
    "feedback-loop",
  ],
  "blueprint proof spine",
);
assert.equal(
  blueprint.proofSpine?.invariants?.some((item) => /hash-match/.test(item)),
  true,
  "blueprint proof spine must require script hash matching",
);
assert.equal(
  blueprint.productionOrchestrator?.cleanRoomOnly,
  true,
  "blueprint production orchestrator must stay clean-room only",
);
assert.equal(
  blueprint.productionOrchestrator?.providerSelection?.decisionTrailRequired,
  true,
  "blueprint production orchestrator must require decision trail",
);
assert.equal(
  blueprint.productionOrchestrator?.providerSelection?.scoreDimensions?.reduce(
    (sum, item) => sum + Number(item.weight),
    0,
  ),
  100,
  "blueprint production orchestrator score dimensions must sum to 100",
);
assert.equal(
  blueprint.productionOrchestrator?.outputContract?.proofBundleRequired,
  true,
  "blueprint production orchestrator must require proof bundle output",
);
assert.equal(
  blueprint.narrationDirection.fixedVoicePerVersion,
  true,
  "blueprint must preserve one voice per full version",
);
assert.equal(blueprint.uploadContract.privateFirst, true, "YouTube upload must stay private-first");
assert.equal(blueprint.uploadContract.humanReviewRequired, true, "public release must require human review");
assert.equal(blueprint.uploadContract.syntheticMediaDisclosure, true, "synthetic media disclosure must be preserved");
assert.equal(blueprint.securityQuarantine.directMergeAllowed, false, "external repo direct merge must stay blocked");
assert.equal(blueprint.securityQuarantine.promptImportAllowed, false, "external prompt imports must stay blocked");
assert.equal(
  blueprint.fusionCatalog.some((item) => item.id === "private-upload-package"),
  true,
  "blueprint must include private upload package fusion",
);
assert.equal(
  blueprint.fusionCatalog.some((item) => item.id === "measured-tts-timeline"),
  true,
  "blueprint must include measured TTS timeline fusion",
);
assert.deepEqual(
  blueprint.fusionCatalog
    .flatMap((item) => item.referenceRepos || [])
    .filter((repo) => ["heygen-com/hyperframes", "calesthio/OpenMontage", "el-frontend/video-wizard"].includes(repo)),
  [],
  "blueprint fusion catalog must not list unscanned candidates as audited references",
);
assert.equal(
  blueprint.fusionCatalog.some((item) => (item.unscannedCandidateRepos || []).includes("heygen-com/hyperframes")),
  true,
  "blueprint must keep unscanned high-value candidates visible but inactive",
);
assert.equal(blueprint.sourcePolicy.freshness.passed, true, "blueprint must expose source freshness status");

sourceContains(
  serverSource,
  /const manifestContractVersion = "production-blueprint-v37"/,
  "server must expose active contract",
);
sourceContains(serverSource, /serverSourceIdentity/, "server must compute source identity at startup");
sourceContains(serverSource, /sourceFingerprint/, "server status must expose the startup source fingerprint");
sourceContains(
  appSource,
  /const REQUIRED_MANIFEST_CONTRACT_VERSION = "production-blueprint-v37"/,
  "browser must require active contract",
);
sourceContains(
  uploadContractSource,
  /const requiredManifestContractVersion = "production-blueprint-v37"/,
  "upload package contract must require active contract",
);
sourceContains(serverSource, /buildProductionBlueprint/, "server must build the production blueprint");
sourceContains(serverSource, /topic-to-upload-proof-spine/, "server must build the topic-to-upload proof spine");
sourceContains(serverSource, /buildProductionOrchestrator/, "server must build the production orchestrator");
sourceContains(serverSource, /buildFormatPlaybook/, "server must build the first-party format playbook");
sourceContains(serverSource, /buildCreativeDirectionPack/, "server must build the first-party creative direction pack");
sourceContains(serverSource, /buildPackagingVariants/, "server must build the first-party packaging lab");
sourceContains(serverSource, /format-intelligence/, "production pipeline must include format intelligence");
sourceContains(serverSource, /production-orchestrator/, "production pipeline must include production orchestrator");
sourceContains(serverSource, /creative-direction-pack/, "production pipeline must include creative direction pack");
sourceContains(serverSource, /packaging-lab/, "production pipeline must include packaging lab");
sourceContains(serverSource, /packaging-variants/, "fusion catalog must include packaging variants");
sourceContains(serverSource, /cleanRoomFusionCatalog/, "server must expose the clean-room fusion catalog");
sourceContains(serverSource, /retentionArcSummary/, "server must score retention arc quality");
sourceContains(serverSource, /Retention arc/, "production readiness must expose the retention arc gate");
sourceContains(serverSource, /sourceFreshnessSummary/, "server must score source verification freshness");
sourceContains(serverSource, /Source freshness/, "production readiness must expose the source freshness gate");
sourceContains(serverSource, /extractFetchedSourceEvidence/, "server must extract fetched source evidence text");
sourceContains(serverSource, /sourceEvidenceText\(source\)/, "server claim grounding must use source evidence text");
sourceContains(
  serverSource,
  /research-v4-source-freshness/,
  "research cache key must include source freshness contract",
);
sourceContains(serverSource, /Production blueprint:/, "generation prompt must include production blueprint");
sourceContains(
  serverSource,
  /proofSpine: productionBlueprint\.proofSpine/,
  "generation prompt must include proof spine",
);
sourceContains(
  serverSource,
  /productionOrchestrator: productionBlueprint\.productionOrchestrator/,
  "generation prompt must include production orchestrator",
);
sourceContains(serverSource, /Format playbook:/, "generation prompt must include the format playbook");
sourceContains(serverSource, /Format decision:/, "generation prompt must include the auto/manual format decision");
sourceContains(serverSource, /creativeDirectionPack/, "generation prompt must include the creative direction pack");
sourceContains(
  serverSource,
  /Use the clean-room fusion catalog as requirements only/,
  "generation prompt must use clean-room fusion requirements",
);
sourceContains(serverSource, /Use the productionOrchestrator/, "generation prompt must require orchestrator decisions");
sourceContains(
  serverSource,
  /Use the selected format playbook/,
  "generation prompt must use selected format playbook rules",
);
sourceContains(
  serverSource,
  /Use the creativeDirectionPack/,
  "generation prompt must use creative direction pack rules",
);
sourceContains(serverSource, /Use the packaging lab/, "generation prompt must use first-party packaging lab rules");
sourceContains(appSource, /renderBlueprintSummary/, "browser must render production blueprint summary");
sourceContains(appSource, /Title Variants/, "browser must render upload title variants");
sourceContains(appSource, /Thumbnail Variants/, "browser must render thumbnail variants");
sourceContains(appSource, /privateReviewCandidates/, "browser performance feedback must preserve packaging candidates");
sourceContains(appSource, /Creative Pack/, "browser must show creative direction pack status");
sourceContains(appSource, /Orchestrator/, "browser must show production orchestrator status");
sourceContains(appSource, /Format Playbook/, "browser must show format playbook status");
sourceContains(appSource, /Fusion/, "browser must show clean-room fusion status");
sourceContains(appSource, /Proof Spine/, "browser must show proof spine status");
sourceContains(appSource, /generation-proof\.json/, "browser package builder must create generation proof sidecar");
sourceContains(appSource, /buildGenerationProof/, "browser package builder must create generation proof");
sourceContains(
  appSource,
  /buildGenerationRequestProof/,
  "browser package builder must bind generation proof to request hashes",
);
sourceContains(appSource, /currentServerRuntimeProof/, "browser package builder must capture server runtime proof");
sourceContains(appSource, /serverRuntimeBound/, "browser generation proof must bind to server runtime");
sourceContains(
  appSource,
  /productionSystemTextIssues/,
  "browser upload package verifier must reject production-system text in viewer scenes",
);
sourceContains(
  appSource,
  /maliciousInstructionTextIssues/,
  "browser upload package verifier must reject prompt-injection and malware markers",
);
sourceContains(appSource, /thumbnail-spec\.json/, "browser package builder must create thumbnail spec sidecar");
sourceContains(appSource, /thumbnails\.set/, "browser package builder must include thumbnails.set upload plan");
sourceContains(appSource, /source-audit\.json/, "browser package builder must create source audit sidecar");
sourceContains(appSource, /buildUploadStateMachine/, "browser package builder must create upload state machine");
sourceContains(appSource, /upload-state\.json/, "browser package builder must create upload state sidecar");
sourceContains(appSource, /buildRenderProof/, "browser package builder must create render proof");
sourceContains(appSource, /render-proof\.json/, "browser package builder must create render proof sidecar");
sourceContains(appSource, /buildCaptionAlignment/, "browser package builder must create caption alignment proof");
sourceContains(appSource, /captionAlignmentPassed/, "browser render proof must gate on caption alignment");
sourceContains(appSource, /buildVisualTreatmentProof/, "browser package builder must create visual treatment proof");
sourceContains(
  appSource,
  /sceneLinkedTreatment/,
  "browser visual treatment proof must require scene-level visual sync",
);
sourceContains(appSource, /visual-treatment\.json/, "browser package builder must create visual treatment sidecar");
sourceContains(appSource, /visualTreatmentPassed/, "browser render proof must gate on visual treatment");
sourceContains(appSource, /buildDecisionAuditSidecar/, "browser package builder must create decision audit proof");
sourceContains(appSource, /decision-audit\.json/, "browser package builder must create decision audit sidecar");
sourceContains(
  appSource,
  /scorecardComplete/,
  "browser package builder must gate provider decisions through the scorecard",
);
sourceContains(
  appSource,
  /buildPerformanceFeedbackSidecar/,
  "browser package builder must create performance feedback proof",
);
sourceContains(
  appSource,
  /performance-feedback\.json/,
  "browser package builder must create performance feedback sidecar",
);
sourceContains(
  appSource,
  /buildObjectiveAuditSidecar/,
  "browser package builder must create package-level objective audit",
);
sourceContains(appSource, /objective-audit\.json/, "browser package builder must create objective audit sidecar");
sourceContains(appSource, /proof-bundle\.json/, "browser package builder must create proof bundle sidecar");
sourceContains(appSource, /sha256Blob/, "browser proof bundle must hash package assets");
sourceContains(
  verifierSource,
  /expectedProofBundleSource/,
  "upload package verifier must bind proof bundle source to render provenance",
);
sourceContains(
  verifierSource,
  /browser-package-proof-ready/,
  "upload package verifier must reject spoofed proof bundle upload readiness",
);
sourceContains(
  verifierSource,
  /receipt\?\.productionProof === false/,
  "upload package verifier must reject proof bundles that claim upload receipt proof",
);
sourceContains(appSource, /packageSourceFreshness/, "browser package builder must preserve source freshness proof");
sourceContains(
  appSource,
  /evidenceText: source\.evidenceText/,
  "browser package builder must preserve source evidence text",
);
sourceContains(appSource, /evidenceHash/, "browser package builder must fingerprint source evidence text");
sourceContains(
  appSource,
  /sourceBackedSceneRequiresEvidence/,
  "browser package verifier must require every source-backed content scene to cite source evidence",
);
sourceContains(
  uploadContractSource,
  /sourceBackedSceneRequiresEvidence/,
  "upload package contract must require every source-backed content scene to cite source evidence",
);
sourceContains(
  appSource,
  /browser-mediarecorder/,
  "browser package builder must mark real MediaRecorder render provenance",
);
sourceContains(serverSource, /\/api\/render-package/, "server must accept browser render package saves");
sourceContains(serverSource, /saveRenderPackage/, "server must accept browser render package save requests");
sourceContains(serverSource, /saveBrowserRenderPackage/, "server must use the tested render package store");
sourceContains(
  renderPackageStoreSource,
  /package_intake\.mjs/,
  "render package store must run package intake after save",
);
sourceContains(renderPackageStoreSource, /safePackageFilename/, "render package store must reject unsafe filenames");
sourceContains(
  renderPackageStoreSource,
  /byte length mismatch/,
  "render package store must reject corrupted package payload sizes",
);
sourceContains(
  renderPackageStoreSource,
  /server-save-receipt\.json/,
  "render package store must write a server-side save receipt for saved package hashes",
);
sourceContains(
  renderPackageStoreSource,
  /productionJob/,
  "render package store save receipt must carry production job proof",
);
sourceContains(
  renderPackageStoreSource,
  /sourceFingerprintBound/,
  "render package store save receipt must record server source fingerprint binding",
);
sourceContains(
  renderPackageStoreSource,
  /sha256Buffer/,
  "render package store must hash every received browser package file",
);
sourceContains(
  renderPackageStoreSource,
  /expectedServerIdentity/,
  "render package store must reject packages from a different server fingerprint",
);
sourceContains(
  appSource,
  /saveUploadPackageToServer/,
  "browser must save verified render packages to the local server",
);
sourceContains(
  appSource,
  /Upload package contract failed/,
  "browser must block invalid upload packages before local save or download",
);
sourceContains(appSource, /packageSaveStatus/, "browser must show local package save and intake status");
sourceContains(gitignoreSource, /render-packages\//, "saved render packages must stay out of git");
sourceContains(uploadContractSource, /validateGenerationProof/, "upload contract must validate generation proof");
sourceContains(uploadContractSource, /validServerRuntimeProof/, "upload contract must validate server runtime proof");
sourceContains(uploadContractSource, /serverRuntimeHash/, "upload contract must verify server runtime hash binding");
sourceContains(
  uploadContractSource,
  /productionSystemTextIssues/,
  "upload contract must reject production-system text in viewer scenes",
);
sourceContains(
  uploadContractSource,
  /maliciousInstructionTextIssues/,
  "upload contract must reject prompt-injection and malware markers in final packages",
);
sourceContains(
  uploadContractSource,
  /generation proof sceneSpeechHash does not match package scenes/,
  "upload contract must bind generation proof to scene speech hashes",
);
sourceContains(
  uploadContractSource,
  /generation proof sourceSetHash does not match package sources/,
  "upload contract must bind generation proof to source set hashes",
);
sourceContains(uploadContractSource, /validateSourceAudit/, "upload contract must validate source audit");
sourceContains(
  uploadContractSource,
  /evidence hash mismatch/,
  "upload contract must reject tampered source evidence hashes",
);
sourceContains(uploadContractSource, /validateSourceFreshness/, "upload contract must validate source freshness");
sourceContains(
  uploadContractSource,
  /validateUploadStateMachine/,
  "upload contract must validate upload state machine",
);
sourceContains(uploadContractSource, /validateRenderProvenance/, "upload contract must validate render provenance");
sourceContains(uploadContractSource, /validateRenderProof/, "upload contract must validate render proof");
sourceContains(
  uploadContractSource,
  /validateCaptionAlignment/,
  "upload contract must validate caption alignment proof",
);
sourceContains(
  uploadContractSource,
  /validateVisualTreatmentProof/,
  "upload contract must validate visual treatment proof",
);
sourceContains(
  uploadContractSource,
  /scene-linked treatment count/,
  "upload contract must reject visuals that do not match scene speech or claims",
);
sourceContains(
  uploadContractSource,
  /visualTreatmentFilename/,
  "upload contract must validate visual treatment sidecar filename",
);
sourceContains(uploadContractSource, /validateDecisionAudit/, "upload contract must validate decision audit");
sourceContains(
  uploadContractSource,
  /decisionAuditFilename/,
  "upload contract must validate decision audit sidecar filename",
);
sourceContains(
  uploadContractSource,
  /validatePerformanceFeedback/,
  "upload contract must validate performance feedback",
);
sourceContains(uploadContractSource, /validateObjectiveAudit/, "upload contract must validate objective audit");
sourceContains(uploadContractSource, /validateThumbnail/, "upload contract must validate thumbnail proof");
sourceContains(
  verifierSource,
  /generation-proof JSON does not match metadata\.generationProof/,
  "package verifier must compare generation proof JSON",
);
sourceContains(
  verifierSource,
  /thumbnail-spec JSON does not match metadata\.thumbnail/,
  "package verifier must compare thumbnail spec JSON",
);
sourceContains(
  verifierSource,
  /source-audit JSON does not match metadata\.sourceAudit/,
  "package verifier must compare source audit JSON",
);
sourceContains(
  verifierSource,
  /upload-state JSON does not match metadata\.uploadStateMachine/,
  "package verifier must compare upload state JSON",
);
sourceContains(
  verifierSource,
  /render-proof JSON does not match metadata\.renderProof/,
  "package verifier must compare render proof JSON",
);
sourceContains(
  verifierSource,
  /metadata\.captionAlignment\?\.cues/,
  "package verifier must validate VTT/SRT from caption alignment cues",
);
sourceContains(
  verifierSource,
  /visual-treatment JSON does not match metadata\.visualTreatmentProof/,
  "package verifier must compare visual treatment JSON",
);
sourceContains(
  verifierSource,
  /decision-audit JSON does not match metadata\.decisionAudit/,
  "package verifier must compare decision audit JSON",
);
sourceContains(
  verifierSource,
  /performance-feedback JSON does not match metadata\.performanceFeedback/,
  "package verifier must compare performance feedback JSON",
);
sourceContains(
  verifierSource,
  /objective-audit JSON does not match metadata\.objectiveAudit/,
  "package verifier must compare objective audit JSON",
);
sourceContains(promptSource, /generation-proof JSON/, "system prompt must require generation proof sidecar");
sourceContains(promptSource, /creative direction pack/i, "system prompt must require creative direction pack usage");
sourceContains(promptSource, /topic-to-upload proof spine/i, "system prompt must require topic-to-upload proof spine");
sourceContains(promptSource, /production orchestrator/i, "system prompt must require production orchestrator usage");
sourceContains(promptSource, /scriptIntegrity/, "system prompt must require caption script integrity");
sourceContains(promptSource, /source-audit JSON/, "system prompt must require source audit sidecar");
sourceContains(promptSource, /fetched `?evidenceText`?/i, "system prompt must prefer fetched source evidence text");
sourceContains(promptSource, /upload-state JSON/, "system prompt must require upload state sidecar");
sourceContains(promptSource, /render-proof JSON/, "system prompt must require render proof sidecar");
sourceContains(
  promptSource,
  /browser-mediarecorder|MediaRecorder provenance/i,
  "system prompt must require render provenance",
);
sourceContains(promptSource, /caption alignment/i, "system prompt must require caption alignment proof");
sourceContains(promptSource, /visual treatment/i, "system prompt must require visual treatment proof");
sourceContains(promptSource, /visual-treatment JSON/, "system prompt must require visual treatment sidecar");
sourceContains(promptSource, /decision-audit JSON/, "system prompt must require decision audit sidecar");
sourceContains(promptSource, /performance-feedback JSON/, "system prompt must require performance feedback sidecar");
sourceContains(promptSource, /objective-audit JSON/, "system prompt must require objective audit sidecar");
sourceContains(promptSource, /thumbnail PNG/, "system prompt must require thumbnail sidecar");
sourceContains(readmeSource, /generation-proof JSON/, "README must document generation proof sidecar");
sourceContains(readmeSource, /creative direction pack/i, "README must document creative direction pack");
sourceContains(readmeSource, /Topic-to-upload proof spine/, "README must document topic-to-upload proof spine");
sourceContains(readmeSource, /Production orchestrator/, "README must document production orchestrator");
sourceContains(readmeSource, /caption script-integrity hashes/, "README must document caption script-integrity hashes");
sourceContains(readmeSource, /Structured manifest repair loop/, "README must document structured manifest repair loop");
sourceContains(readmeSource, /thumbnail PNG/, "README must document thumbnail sidecar");
sourceContains(readmeSource, /source-audit JSON/, "README must document source audit sidecar");
sourceContains(readmeSource, /fetched `evidenceText`/, "README must document fetched source evidence text");
sourceContains(readmeSource, /`evidenceHash`/, "README must document source evidence fingerprints");
sourceContains(readmeSource, /upload-state JSON/, "README must document upload state sidecar");
sourceContains(readmeSource, /render-proof JSON/, "README must document render proof sidecar");
sourceContains(readmeSource, /Render provenance separation/, "README must document render provenance separation");
sourceContains(readmeSource, /caption alignment/i, "README must document caption alignment proof");
sourceContains(readmeSource, /visual treatment/i, "README must document visual treatment proof");
sourceContains(readmeSource, /visual-treatment JSON/, "README must document visual treatment sidecar");
sourceContains(readmeSource, /decision-audit JSON/, "README must document decision audit sidecar");
sourceContains(readmeSource, /performance-feedback JSON/, "README must document performance feedback sidecar");
sourceContains(readmeSource, /objective-audit JSON/, "README must document objective audit sidecar");
sourceContains(
  architectureSource,
  /buildProductionBlueprint\(\)/,
  "architecture docs must describe production blueprint",
);
sourceContains(architectureSource, /reference material only/, "architecture docs must preserve clean-room boundary");
sourceContains(architectureSource, /Structured repair loop/, "architecture docs must describe structured repair loop");
sourceContains(
  architectureSource,
  /Fetched source evidence/,
  "architecture docs must describe fetched source evidence",
);
sourceContains(architectureSource, /Topic-to-upload proof spine/, "architecture docs must describe proof spine");
sourceContains(
  architectureSource,
  /Production orchestrator/,
  "architecture docs must describe production orchestrator",
);
sourceContains(architectureSource, /evidenceHash/, "architecture docs must describe source evidence fingerprints");
sourceContains(architectureSource, /caption alignment/i, "architecture docs must describe caption alignment proof");
sourceContains(architectureSource, /visual treatment/i, "architecture docs must describe visual treatment proof");
sourceContains(
  architectureSource,
  /Render provenance separation/,
  "architecture docs must describe render provenance separation",
);
sourceContains(serverSource, /ALLOW_LOCAL_CONTENT_FALLBACK/, "server must keep local fallback explicit");
sourceContains(
  serverSource,
  /No fallback video was rendered/,
  "server must fail closed when AI manifest quality fails",
);
sourceContains(serverSource, /manifestRepairPlan/, "server must build structured manifest repair plans");
sourceContains(
  serverSource,
  /repairPlan: previousRepairPlan/,
  "server must feed structured repair plans into retry attempts",
);
sourceContains(
  serverSource,
  /MANIFEST_PUBLISH_QUALITY_TARGET/,
  "server must expose a publish-quality target for AI manifest candidates",
);
sourceContains(serverSource, /manifestPolishPlan/, "server must keep improving passed-but-low-score candidates");
sourceContains(
  serverSource,
  /isBetterManifestCandidate/,
  "server must prefer passed publish-ready candidates over higher-scored failed drafts",
);
sourceContains(oauthManifestSource, /repair_plan_lines/, "OAuth manifest helper must read structured repair plans");
sourceContains(
  oauthManifestSource,
  /Fix every structured repair directive/,
  "OAuth manifest prompt must apply structured repair directives",
);
sourceContains(
  oauthManifestSource,
  /publish-quality rewrite/,
  "OAuth manifest prompt must distinguish polish from hard repair",
);
sourceContains(
  appSource,
  /Server contract missing; restart the local server before generation/,
  "browser must block stale server generation",
);
sourceContains(promptSource, /Do not pad simple topics to 5 minutes/, "prompt must reject fixed-length padding");
sourceDoesNotContain(
  promptSource,
  /Minimum measured runtime:\s*300 seconds/,
  "prompt must not force a fixed 5-minute minimum",
);
sourceDoesNotContain(promptSource, /Use 36 pages for a six minute explainer/, "prompt must not force 36 pages");

assert.equal(
  packageJson.scripts["serve:verified"],
  "node scripts/verified_server.mjs",
  "package script serve:verified missing",
);
assert.equal(
  packageJson.scripts["audit:system"],
  "node scripts/system_contract_audit.mjs",
  "package script audit:system missing",
);
assert.equal(
  packageJson.scripts["audit:fusion"],
  "node scripts/fusion_matrix_audit.mjs",
  "package script audit:fusion missing",
);
assert.equal(
  packageJson.scripts["audit:goal"],
  "node scripts/objective_completion_audit.mjs",
  "package script audit:goal missing",
);
assert.equal(
  packageJson.scripts["prove:goal"],
  "node scripts/prove_goal_package.mjs",
  "package script prove:goal missing",
);
assert.equal(packageJson.scripts["doctor:goal"], "node scripts/goal_doctor.mjs", "package script doctor:goal missing");
assert.equal(
  packageJson.scripts["watch:packages"],
  "node scripts/watch_render_packages.mjs",
  "package script watch:packages missing",
);
assert.equal(
  packageJson.scripts["production:loop"],
  "node scripts/production_loop.mjs",
  "package script production:loop missing",
);
assert.equal(
  packageJson.scripts["bundle:proof"],
  "node scripts/build_proof_bundle.mjs",
  "package script bundle:proof missing",
);
assert.equal(
  packageJson.scripts["intake:package"],
  "node scripts/package_intake.mjs",
  "package script intake:package missing",
);
assert.equal(
  packageJson.scripts.test.includes("npm run audit:system"),
  true,
  "npm test must include the production system contract audit",
);
assert.equal(
  packageJson.scripts.test.includes("npm run audit:fusion"),
  true,
  "npm test must include the clean-room fusion matrix audit",
);
assert.equal(packageJson.scripts.test.includes("npm run format:check"), true, "npm test must include format check");
assert.equal(
  packageJson.scripts.test.includes("npm run audit:goal"),
  true,
  "npm test must include the objective-level completion audit",
);
assert.equal(packageJson.scripts["smoke:e2e"], "node scripts/end_to_end_smoke.mjs", "package script smoke:e2e missing");
assert.equal(packageJson.scripts["smoke:tts"], "node scripts/tts_local_smoke.mjs", "package script smoke:tts missing");
assert.equal(
  packageJson.scripts["audit:tts"],
  "node scripts/tts_provider_audit.mjs",
  "package script audit:tts missing",
);
assert.equal(
  packageJson.scripts["preflight:production"],
  "node scripts/production_readiness_preflight.mjs",
  "package script preflight:production missing",
);
assert.equal(
  packageJson.scripts["check:ready"],
  "node scripts/production_readiness_preflight.mjs --strict",
  "package script check:ready missing",
);
assert.equal(
  packageJson.scripts["eval:topics"],
  "node scripts/topic_generalization_eval.mjs",
  "package script eval:topics missing",
);
assert.equal(
  packageJson.scripts["eval:sources"],
  "node scripts/source_fidelity_eval.mjs",
  "package script eval:sources missing",
);
assert.equal(
  packageJson.scripts.test.includes("npm run eval:sources"),
  true,
  "npm test must include the source fidelity eval",
);
assert.equal(
  packageJson.scripts["smoke:tts:gemini"],
  "node scripts/gemini_tts_live_smoke.mjs",
  "package script smoke:tts:gemini missing",
);
assert.equal(packageJson.scripts["prove:tts"], "node scripts/tts_live_proof.mjs", "package script prove:tts missing");
assert.equal(
  packageJson.scripts["smoke:manifest"],
  "node scripts/manifest_live_smoke.mjs",
  "package script smoke:manifest missing",
);
sourceContains(
  manifestLiveSmokeSource,
  /researchTopic\(args\.topic, args\.style\)/,
  "live manifest smoke must use topic-specific first-party research",
);
sourceContains(
  manifestLiveSmokeSource,
  /coverageTermsForSmoke\(args\.topic, notes, sources\)/,
  "live manifest smoke must derive coverage terms from the requested topic and sources",
);
sourceDoesNotContain(
  manifestLiveSmokeSource,
  /function defaultSources/,
  "live manifest smoke must not use hardcoded default sources for arbitrary topics",
);
assert.equal(
  packageJson.scripts["smoke:youtube-auth"],
  "node scripts/youtube_auth_smoke.mjs",
  "package script smoke:youtube-auth missing",
);
assert.equal(
  packageJson.scripts["setup:youtube-oauth"],
  "node scripts/youtube_oauth_setup.mjs",
  "package script setup:youtube-oauth missing",
);
assert.equal(
  packageJson.scripts["collect:evidence"],
  "node scripts/collect_goal_evidence.mjs",
  "package script collect:evidence missing",
);
assert.equal(
  packageJson.scripts.test.includes("npm run smoke:e2e"),
  true,
  "npm test must include the offline end-to-end smoke",
);
assert.equal(
  packageJson.scripts.test.includes("npm run audit:tts"),
  true,
  "npm test must include the non-secret TTS provider audit",
);
assert.equal(
  packageJson.scripts.test.includes("npm run preflight:production"),
  true,
  "npm test must include the production readiness preflight",
);
assert.equal(
  packageJson.scripts.test.includes("npm run eval:topics"),
  true,
  "npm test must include the multi-topic generalization eval",
);
sourceContains(
  readText("./end_to_end_smoke.mjs"),
  /offline fixtures must not execute private upload/,
  "offline smoke must prove private upload execution is blocked without production proof",
);
sourceContains(
  readText("./end_to_end_smoke.mjs"),
  /offline-smoke-fixture/,
  "offline smoke must label fixture render provenance",
);
sourceContains(
  readText("./end_to_end_smoke.mjs"),
  /saveBrowserRenderPackage/,
  "offline smoke must cover the render package save path",
);
sourceContains(
  readText("./end_to_end_smoke.mjs"),
  /buildCaptionAlignment/,
  "offline smoke must build caption alignment proof",
);
sourceContains(
  readText("./end_to_end_smoke.mjs"),
  /buildSmokeVisualTreatmentProof/,
  "offline smoke must build visual treatment proof",
);
sourceContains(readText("./tts_local_smoke.mjs"), /durationSeconds/, "local TTS smoke must measure audio duration");
sourceContains(
  readText("./gemini_tts_live_smoke.mjs"),
  /networkDiagnostic/,
  "Gemini live TTS smoke must report non-secret network diagnostics",
);
sourceContains(
  openaiRealtimeTtsLiveSmokeSource,
  /oauth_realtime_tts\.py/,
  "OpenAI Realtime TTS smoke must use the OAuth helper",
);
sourceContains(
  openaiRealtimeTtsLiveSmokeSource,
  /peakAmplitude/,
  "OpenAI Realtime TTS smoke must reject silent PCM output",
);
sourceContains(
  productionPreflightSource,
  /openai_realtime_tts_live_smoke\.mjs/,
  "production preflight live TTS must fall back to OpenAI OAuth Realtime proof",
);
assert.equal(packageJson.scripts["smoke:tts:openai"], "node scripts/openai_realtime_tts_live_smoke.mjs");
sourceContains(ttsProviderAuditSource, /recommendedProvider/, "TTS provider audit must choose a recommended provider");
sourceContains(
  ttsProviderAuditSource,
  /uploadProofProviderAvailable/,
  "TTS provider audit must expose upload-proof readiness",
);
sourceContains(
  ttsProviderAuditSource,
  /liveUploadProofProviderAvailable/,
  "TTS provider audit must separate configured routes from live decoded-audio proof",
);
sourceContains(ttsLiveProofSource, /tts-provider-live-proof-v1/, "live TTS proof must version saved provider proof");
sourceContains(ttsLiveProofSource, /gemini_tts_live_smoke\.mjs/, "live TTS proof must try Gemini TTS");
sourceContains(
  ttsLiveProofSource,
  /openai_realtime_tts_live_smoke\.mjs/,
  "live TTS proof must fall back to OpenAI OAuth Realtime TTS",
);
sourceContains(ttsLiveProofSource, /audioSha256/, "live TTS proof must hash the generated audio");
sourceContains(ttsLiveProofSource, /--dry-run/, "live TTS proof must support dry-run planning");
sourceContains(ttsProviderAuditSource, /TTS_LIVE_PROOF_PATH/, "TTS provider audit must read saved live TTS proof");
sourceContains(ttsProviderAuditSource, /audioSha256/, "TTS provider audit must validate saved live TTS proof hashes");
sourceContains(ttsProviderAuditSource, /playable/, "TTS provider audit must distinguish configured from playable");
sourceContains(ttsProviderAuditSource, /strictTtsSmoke/, "TTS provider audit must point to the strict TTS smoke");
sourceContains(
  uploadContractSource,
  /requiredTtsAudioProofVersion = "tts-audio-proof-v2"/,
  "upload package contract must version the decoded TTS audio proof",
);
sourceContains(
  productionPreflightSource,
  /live-server-contract/,
  "production preflight must check the live server contract",
);
sourceContains(
  productionPreflightSource,
  /sourceFingerprint/,
  "production preflight must reject stale live servers with the wrong source fingerprint",
);
sourceContains(
  productionPreflightSource,
  /browser-render-package/,
  "production preflight must require the browser render package",
);
sourceContains(
  productionPreflightSource,
  /objective-audit-integrity/,
  "production preflight must verify package objective audit integrity",
);
sourceContains(
  productionPreflightSource,
  /decision-audit-integrity/,
  "production preflight must verify package decision audit integrity",
);
sourceContains(
  productionPreflightSource,
  /youtube-private-upload-auth/,
  "production preflight must check YouTube upload auth",
);
sourceContains(
  productionPreflightSource,
  /private-upload-execution/,
  "production preflight must separate private upload execution",
);
sourceContains(
  productionPreflightSource,
  /validateUploadReceipt/,
  "production preflight must validate private upload receipts",
);
sourceContains(
  productionPreflightSource,
  /Configured is not the same as proven/,
  "production preflight must separate configured from proven",
);
sourceContains(productionPreflightSource, /--live-manifest/, "production preflight must support live manifest proof");
sourceContains(productionPreflightSource, /--live-tts/, "production preflight must support live TTS proof");
sourceContains(
  productionPreflightSource,
  /--live-youtube-auth/,
  "production preflight must support live YouTube auth proof",
);
sourceContains(
  productionPreflightSource,
  /audioProofPassed/,
  "production preflight must require decoded TTS audio proof",
);
sourceContains(productionPreflightSource, /renderVisual/, "production preflight must summarize visual frame proof");
sourceContains(productionPreflightSource, /renderProvenance/, "production preflight must summarize render provenance");
sourceContains(productionPreflightSource, /productionJob/, "production preflight must summarize production job proof");
sourceContains(
  productionPreflightSource,
  /candidateMatchesFilters/,
  "production preflight must reject metadata packages that do not match requested filters",
);
sourceContains(
  productionPreflightSource,
  /Metadata package does not match the requested topic\/style\/format filters/,
  "production preflight must explain package filter mismatches",
);
sourceContains(
  productionPreflightSource,
  /browser-mediarecorder/,
  "production preflight must require browser MediaRecorder provenance",
);
sourceContains(
  productionPreflightSource,
  /sidecarsVerified/,
  "production preflight must separate verified sidecar proof from final browser render proof",
);
sourceContains(
  productionPreflightSource,
  /packageGate\.proofSummary\?\.renderProvenance\?\.mode === "browser-mediarecorder"/,
  "production preflight must not accept offline fixtures as AI manifest production proof",
);
sourceContains(
  productionPreflightSource,
  /format_packaging_feedback/,
  "production preflight must require package format and packaging feedback proof",
);
sourceContains(
  productionPreflightSource,
  /provider_decision_audit/,
  "production preflight must require provider decision audit proof",
);
sourceContains(
  productionPreflightSource,
  /setup:youtube-oauth/,
  "production preflight must point missing upload auth to the OAuth setup helper",
);
sourceContains(
  objectiveCompletionAuditSource,
  /topic_to_ai_manifest/,
  "objective audit must track AI topic generation proof",
);
sourceContains(objectiveCompletionAuditSource, /source_accuracy/, "objective audit must track source accuracy proof");
sourceContains(objectiveCompletionAuditSource, /tts_integrity/, "objective audit must track TTS integrity proof");
sourceContains(
  objectiveCompletionAuditSource,
  /visual_render_integrity/,
  "objective audit must track visual render proof",
);
sourceContains(
  objectiveCompletionAuditSource,
  /format_packaging_feedback/,
  "objective audit must track format, packaging, and feedback proof",
);
sourceContains(
  objectiveCompletionAuditSource,
  /provider_decision_audit/,
  "objective audit must track provider decision audit proof",
);
sourceContains(
  objectiveCompletionAuditSource,
  /decision-audit-integrity/,
  "objective audit must consume package decision audit proof",
);
sourceContains(
  objectiveCompletionAuditSource,
  /objective-audit-integrity/,
  "objective audit must consume package objective audit proof",
);
sourceContains(
  objectiveCompletionAuditSource,
  /require-browser-render/,
  "objective audit must forward package proof filters into preflight",
);
sourceContains(
  objectiveCompletionAuditSource,
  /realBrowserRender/,
  "objective audit must require real browser render provenance",
);
sourceContains(
  objectiveCompletionAuditSource,
  /sidecarProofTrusted/,
  "objective audit must preserve granular trusted sidecar proof without completing render/upload gates",
);
sourceContains(
  objectiveCompletionAuditSource,
  /private_youtube_upload/,
  "objective audit must track real private YouTube upload proof",
);
sourceContains(
  objectiveCompletionAuditSource,
  /Configured is not enough|configured credentials is not enough/i,
  "objective audit must reject configured-only proof",
);
sourceContains(fusionMatrixAuditSource, /cleanRoomFusionCatalog/, "fusion audit must inspect the fusion catalog");
sourceContains(fusionMatrixAuditSource, /ownedModulePatterns/, "fusion audit must map each idea to owned modules");
sourceContains(fusionMatrixAuditSource, /buildPackagingVariants/, "fusion audit must cover the packaging lab");
sourceContains(
  fusionMatrixAuditSource,
  /buildExternalFusionPlan/,
  "fusion audit must inspect the best-only external fusion plan",
);
sourceContains(
  fusionMatrixAuditSource,
  /gitLsFiles\(\["\.cache\/repo-audit"/,
  "fusion audit must prove quarantined external repos are not tracked",
);
sourceContains(
  externalRepoCandidatesSource,
  /heygen-com\/hyperframes/,
  "external repo candidates must include high-value HTML renderer references",
);
sourceContains(
  externalRepoCandidatesSource,
  /Dark2C\/Viral-Faceless-Shorts-Generator/,
  "external repo candidates must include current shorts pipeline references",
);
sourceContains(externalRepoRefreshSource, /GIT_LFS_SKIP_SMUDGE/, "external repo refresh must disable Git LFS smudge");
sourceContains(
  externalRepoRefreshSource,
  /GIT_TERMINAL_PROMPT/,
  "external repo refresh must disable credential prompts",
);
sourceContains(externalRepoRefreshSource, /--no-recurse-submodules/, "external repo refresh must not fetch submodules");
sourceContains(
  externalRepoRefreshSource,
  /core\.hooksPath=\/dev\/null/,
  "external repo refresh must disable repository hooks",
);
sourceContains(
  externalRepoRefreshSource,
  /audit_external_repos\.mjs/,
  "external repo refresh must run the static repo audit after cloning",
);
sourceContains(externalRepoAuditSource, /--json/, "external repo audit must support machine-readable JSON output");
sourceContains(
  externalRepoAuditSource,
  /unscannedCandidateUse/,
  "external repo audit must report unscanned candidates as not fused",
);
sourceContains(
  externalFusionPlanSource,
  /external-fusion-plan-v1/,
  "external fusion plan must expose a versioned contract",
);
sourceContains(
  externalFusionPlanSource,
  /directMergeAllowed:\s*false/,
  "external fusion plan must forbid direct repo merges",
);
sourceContains(
  externalFusionPlanSource,
  /codeImportAllowed:\s*false/,
  "external fusion plan must forbid external code imports",
);
sourceContains(
  externalFusionPlanSource,
  /promptImportAllowed:\s*false/,
  "external fusion plan must forbid external prompt imports",
);
sourceContains(externalFusionPlanSource, /nextBacklog/, "external fusion plan must produce an implementation backlog");
sourceContains(
  fusionMatrixAuditSource,
  /unscannedReferenceRepos/,
  "fusion audit must reject unscanned candidates listed as fused references",
);
sourceContains(
  serverSource,
  /unscannedCandidateRepos/,
  "server fusion catalog must separate inactive unscanned candidates from audited references",
);
assert.equal(packageJson.scripts["refresh:external"], "node scripts/refresh_external_repos.mjs --audit");
assert.equal(packageJson.scripts["plan:fusion"], "node scripts/external_fusion_plan.mjs");
sourceContains(proofBundleSource, /verifyUploadPackageFiles/, "proof bundle must verify upload package files");
sourceContains(goalEvidenceSource, /check_live_server_contract\.mjs/, "goal evidence must check the live server");
sourceContains(goalEvidenceSource, /production_readiness_preflight\.mjs/, "goal evidence must run preflight");
sourceContains(goalEvidenceSource, /prove_goal_package\.mjs/, "goal evidence must run the goal proof helper");
sourceContains(goalEvidenceSource, /objective_completion_audit\.mjs/, "goal evidence must run objective audit");
sourceContains(goalEvidenceSource, /appendPackageFilterArgs/, "goal evidence must propagate package proof filters");
sourceContains(goalEvidenceSource, /\.cache\/goal-evidence/, "goal evidence must persist timestamped evidence files");
sourceContains(goalEvidenceSource, /objectiveRepairPlan/, "goal evidence must emit structured objective repair plans");
sourceContains(goalEvidenceSource, /not-ready/, "goal evidence must distinguish runnable checks from ready proof");
sourceContains(goalEvidenceSource, /incomplete/, "goal evidence must distinguish incomplete objective audits");
sourceContains(goalEvidenceSource, /live-tts/, "goal evidence must optionally collect live TTS proof");
sourceContains(goalEvidenceSource, /tts_live_proof\.mjs/, "goal evidence live TTS path must save reusable proof");
sourceContains(
  goalEvidenceSource,
  /youtube_auth_smoke\.mjs/,
  "goal evidence must optionally collect YouTube auth proof",
);
sourceContains(readmeSource, /collect:evidence/, "README must document goal evidence collection");
sourceContains(goalDoctorSource, /objectiveRepairPlan/, "goal doctor must expose structured objective repair plans");
sourceContains(
  proofBundleSource,
  /objective_completion_audit\.mjs/,
  "proof bundle must include objective audit output",
);
sourceContains(
  proofBundleSource,
  /decision-audit-integrity/,
  "proof bundle readiness must require decision audit integrity",
);
sourceContains(
  proofBundleSource,
  /production_readiness_preflight\.mjs/,
  "proof bundle must include production preflight output",
);
sourceContains(proofBundleSource, /sha256/, "proof bundle must hash package files");
sourceContains(proofBundleSource, /productionJob/, "proof bundle must carry production job proof");
sourceContains(
  proofBundleSource,
  /mock upload production-ready/,
  "proof bundle must reject mock upload as production proof",
);
sourceContains(
  packageIntakeSource,
  /discoverMetadataCandidates/,
  "package intake must discover downloaded metadata files",
);
sourceContains(packageIntakeSource, /verifyUploadPackageFiles/, "package intake must verify browser package files");
sourceContains(packageIntakeSource, /buildProofBundle/, "package intake must write a final proof bundle");
sourceContains(packageIntakeSource, /runYouTubePrivateUpload/, "package intake must dry-run the private upload plan");
sourceContains(
  packageIntakeSource,
  /execute-private-upload/,
  "package intake must expose an explicit verify-and-private-upload mode",
);
sourceContains(
  packageIntakeSource,
  /privateUploadExecution/,
  "package intake must report explicit private upload execution results",
);
sourceContains(
  packageIntakeSource,
  /intakeAndExecutePrivateUpload/,
  "package intake must print the one-command private upload continuation",
);
sourceContains(packageIntakeSource, /uploadReadyStatus/, "package intake must report upload readiness status");
sourceContains(
  packageIntakeSource,
  /candidateMatchesFilters/,
  "package intake must filter packages by exact topic and proof type",
);
sourceContains(
  packageIntakeSource,
  /explicitMetadataPath/,
  "package intake must reject explicit metadata files that do not match requested filters",
);
sourceContains(
  packageIntakeSource,
  /require-browser-render/,
  "package intake must support browser-render-only filtering",
);
sourceContains(packageIntakeSource, /require-upload-tts/, "package intake must support upload-TTS-proof filtering");
sourceContains(
  packageIntakeSource,
  /requireBrowserRender:\s*true/,
  "package intake must require browser-render package proof by default",
);
sourceContains(
  packageIntakeSource,
  /requireUploadTts:\s*true/,
  "package intake must require upload-capable TTS proof by default",
);
sourceContains(
  packageIntakeSource,
  /allow-preview-packages/,
  "package intake must make preview package intake explicit",
);
sourceContains(goalProofSource, /resolvePackageMetadataPath/, "goal proof runner must discover saved render packages");
sourceContains(
  goalProofSource,
  /resolvePackageMetadataPath/,
  "goal proof runner must not pick a different topic package",
);
sourceContains(goalProofSource, /packageFilters\(args\)/, "goal proof runner must pass package filters into intake");
sourceContains(goalProofSource, /intakePackage/, "goal proof runner must run package intake");
sourceContains(
  goalProofSource,
  /production_readiness_preflight\.mjs/,
  "goal proof runner must run production preflight",
);
sourceContains(goalProofSource, /objective_completion_audit\.mjs/, "goal proof runner must run objective audit");
sourceContains(
  objectiveCompletionAuditSource,
  /requiredTtsAudioProofVersion/,
  "objective completion audit must require the current decoded TTS proof version",
);
sourceContains(
  objectiveRequirementsSource,
  /objectiveRequirementSpecs/,
  "objective requirements module must define shared objective requirement specs",
);
sourceContains(
  objectiveCompletionAuditSource,
  /objectiveRequirementCoverage/,
  "objective audit must use shared objective requirement coverage",
);
sourceContains(
  goalEvidenceSource,
  /objectiveRequirementCoverage/,
  "goal evidence collector must report shared objective requirement coverage",
);
sourceContains(
  goalDoctorSource,
  /objectiveRequirementCoverage/,
  "goal doctor must report shared objective requirement coverage",
);
sourceContains(
  goalProofSource,
  /objectiveRequirementCoverage/,
  "goal proof runner must report shared objective requirement coverage",
);
sourceContains(
  goalProofSource,
  /execute-private-upload/,
  "goal proof runner must gate real private upload behind an explicit flag",
);
sourceContains(
  goalProofSource,
  /runYouTubePrivateUpload/,
  "goal proof runner must be able to execute private upload explicitly",
);
sourceContains(
  goalProofSource,
  /requireBrowserRender:\s*true/,
  "goal proof runner must require browser-render package proof by default",
);
sourceContains(
  goalProofSource,
  /requireUploadTts:\s*true/,
  "goal proof runner must require upload-capable TTS proof by default",
);
sourceContains(
  goalProofSource,
  /allow-preview-packages/,
  "goal proof runner must make preview package relaxation explicit",
);
sourceContains(goalDoctorSource, /check_live_server_contract\.mjs/, "goal doctor must check the live server contract");
sourceContains(goalDoctorSource, /tts_provider_audit\.mjs/, "goal doctor must check TTS readiness");
sourceContains(goalDoctorSource, /production_readiness_preflight\.mjs/, "goal doctor must run production preflight");
sourceContains(goalDoctorSource, /prove_goal_package\.mjs/, "goal doctor must run the goal proof helper");
sourceContains(
  goalDoctorSource,
  /objective_completion_audit\.mjs/,
  "goal doctor must run the objective completion audit",
);
sourceContains(goalDoctorSource, /require-browser-render/, "goal doctor must propagate package proof filters");
sourceContains(goalDoctorSource, /discoverMetadataCandidates/, "goal doctor must inspect render package candidates");
sourceContains(
  goalDoctorSource,
  /matchingMetadataCandidates/,
  "goal doctor must report topic/proof-filtered package candidates",
);
sourceContains(
  goalDoctorSource,
  /productionPackageFilters/,
  "goal doctor must report active production package filters",
);
sourceContains(goalDoctorSource, /evidenceInventory/, "goal doctor must report evidence inventory");
sourceContains(goalDoctorSource, /prioritizedActions/, "goal doctor must report prioritized remediation actions");
sourceContains(goalDoctorSource, /nextAction/, "goal doctor must report the next blocking action");
sourceContains(goalDoctorSource, /does not execute private upload/, "goal doctor must avoid executing private upload");
sourceContains(
  goalDoctorSource,
  /setup:youtube-oauth/,
  "goal doctor must point YouTube OAuth setup to the setup helper",
);
sourceContains(
  goalDoctorSource,
  /npm run serve:verified/,
  "goal doctor must point server recovery to verified startup",
);
sourceContains(
  packageWatcherSource,
  /discoverMetadataCandidates/,
  "package watcher must discover saved render packages",
);
sourceContains(
  packageWatcherSource,
  /candidateMatchesFilters/,
  "package watcher must filter stale or wrong-topic packages",
);
sourceContains(
  packageWatcherSource,
  /requireBrowserRender:\s*true/,
  "package watcher must require browser-render package proof by default",
);
sourceContains(
  packageWatcherSource,
  /requireUploadTts:\s*true/,
  "package watcher must require upload-capable TTS proof by default",
);
sourceContains(
  packageWatcherSource,
  /allow-preview-packages/,
  "package watcher must make preview package processing explicit",
);
sourceContains(packageWatcherSource, /intakePackage/, "package watcher must run package intake");
sourceContains(
  packageWatcherSource,
  /prove_goal_package\.mjs/,
  "package watcher must run goal proof after package intake",
);
sourceContains(
  packageWatcherSource,
  /collect_goal_evidence\.mjs/,
  "package watcher must collect objective evidence after package intake",
);
sourceContains(packageWatcherSource, /goalProof:\s*true/, "package watcher must enable goal proof by default");
sourceContains(
  packageWatcherSource,
  /collectEvidence:\s*true/,
  "package watcher must enable evidence collection by default",
);
sourceContains(
  packageWatcherSource,
  /watcher-proof\.json/,
  "package watcher must persist a per-package goal proof receipt",
);
sourceContains(
  packageWatcherSource,
  /executePrivateUpload: args\.executePrivateUpload/,
  "package watcher must keep private upload behind an explicit flag",
);
sourceContains(
  packageWatcherSource,
  /render-package-watch-state/,
  "package watcher must persist processed package state",
);
sourceContains(productionLoopSource, /verified_server\.mjs/, "production loop must run the verified server");
sourceContains(
  productionLoopSource,
  /productionJobPlan/,
  "production loop must use the shared production job contract",
);
sourceContains(
  productionJobContractSource,
  /productionJobContractVersion/,
  "production job contract module must expose a versioned contract",
);
sourceContains(
  productionJobContractSource,
  /productionRenderUrl/,
  "production job contract must build the browser render URL",
);
sourceContains(
  productionJobContractSource,
  /expectedPackageFilters/,
  "production job contract must bind watcher package filters to the same topic job",
);
sourceContains(serverSource, /\/api\/production-job/, "server must expose the production job contract endpoint");
sourceContains(
  serverSource,
  /productionJobPlan/,
  "server production job endpoint must use the shared production job contract",
);
sourceContains(appSource, /refreshProductionJob/, "browser app must fetch the production job contract");
sourceContains(appSource, /productionJobHash/, "browser generation proof must carry the production job hash");
sourceContains(
  uploadContractSource,
  /validateProductionJobProof/,
  "upload package contract must validate production job proof",
);
sourceContains(
  uploadContractSource,
  /productionJobId/,
  "upload package contract must recompute production job identity",
);
sourceContains(
  productionLoopSource,
  /watch_render_packages\.mjs/,
  "production loop must run the render package watcher",
);
sourceContains(productionLoopSource, /packageFilterArgs/, "production loop must pass package filters into the watcher");
sourceContains(productionLoopSource, /--goal-proof/, "production loop must explicitly keep watcher goal proof enabled");
sourceContains(
  productionLoopSource,
  /--collect-evidence/,
  "production loop must explicitly keep watcher evidence collection enabled",
);
sourceContains(
  productionLoopSource,
  /watcherRunsGoalProof/,
  "production loop dry-run must expose whether watcher goal proof is enabled",
);
sourceContains(
  productionLoopSource,
  /watcherCollectsEvidence/,
  "production loop dry-run must expose whether watcher evidence collection is enabled",
);
sourceContains(
  productionJobContractSource,
  /renderUrl/,
  "shared production job contract must emit the browser render URL for the topic job",
);
sourceContains(
  productionJobContractSource,
  /operatorSteps/,
  "shared production job contract must emit an operator job plan from topic to proof commands",
);
sourceContains(
  productionLoopSource,
  /productionPackageRequiresBrowserRender/,
  "production loop dry-run must expose browser-render package proof requirement",
);
sourceContains(
  productionLoopSource,
  /productionPackageRequiresUploadTts/,
  "production loop dry-run must expose upload-TTS package proof requirement",
);
sourceContains(
  productionLoopSource,
  /executePrivateUpload: false/,
  "production loop must disable private upload execution by default",
);
sourceContains(
  productionLoopSource,
  /privateUploadExecutionRequiresFlag/,
  "production loop dry-run must expose the private upload safety boundary",
);
sourceContains(productionLoopSource, /--dry-run/, "production loop must support dry-run planning");
sourceContains(productionLoopSource, /--once/, "production loop must support one-shot checks");
sourceContains(productionLoopSource, /--no-server/, "production loop must support watcher-only one-shot checks");
sourceContains(productionLoopSource, /SIGINT/, "production loop must clean up child processes on interruption");
sourceContains(verifiedServerSource, /server\.js/, "verified server runner must start the app server");
sourceContains(verifiedServerSource, /manifestContractVersion/, "verified server runner must verify the live contract");
sourceContains(
  verifiedServerSource,
  /sourceFingerprint/,
  "verified server runner must verify the live source identity",
);
sourceContains(verifiedServerSource, /--once/, "verified server runner must support one-shot verification");
sourceContains(verifiedServerSource, /EPERM/, "verified server runner must explain local listener permission failures");
sourceContains(serverIdentitySource, /serverIdentityFiles/, "server identity helper must define hashed source files");
sourceContains(serverIdentitySource, /sourceFingerprint/, "server identity helper must produce a source fingerprint");
sourceContains(readmeSource, /npm run serve:verified/, "README must document verified server startup");
sourceContains(readmeSource, /npm run production:loop/, "README must document the one-command production loop");
sourceContains(youtubeOAuthSetupSource, /authorizationUrl/, "YouTube OAuth setup must print an authorization URL");
sourceContains(youtubeOAuthSetupSource, /refresh_token/, "YouTube OAuth setup must exchange code for refresh token");
sourceContains(youtubeOAuthSetupSource, /youtube\.upload/, "YouTube OAuth setup must request the upload scope");
sourceContains(
  youtubeOAuthSetupSource,
  /youtube\.force-ssl/,
  "YouTube OAuth setup must request the caption/readback scope",
);
sourceContains(youtubeOAuthSetupSource, /redact/, "YouTube OAuth setup must redact token values");
sourceContains(
  youtubePrivateUploadSource,
  /youtube-upload-receipt\.json/,
  "private uploader must persist an upload receipt JSON",
);
sourceContains(
  youtubePrivateUploadSource,
  /validateUploadReceipt/,
  "private uploader must validate upload receipt proof",
);
sourceContains(
  youtubePrivateUploadSource,
  /fixtureCaptionCues/,
  "private uploader fixtures must write caption alignment cues",
);
sourceContains(
  youtubePrivateUploadSource,
  /publicReleaseAllowed:\s*false/,
  "private upload receipt must keep public release blocked",
);
sourceContains(
  youtubePrivateUploadSource,
  /videos\.list\.readback/,
  "private upload receipt must include videos.list readback proof",
);
sourceContains(
  youtubePrivateUploadSource,
  /captions\.list\.readback/,
  "private upload receipt must include captions.list readback proof",
);
sourceContains(
  youtubePrivateUploadSource,
  /postUploadReadback/,
  "private uploader must persist post-upload readback proof",
);
sourceContains(
  youtubePrivateUploadSource,
  /packageHashProof/,
  "private uploader must bind receipts to package file hashes",
);
sourceContains(
  youtubePrivateUploadSource,
  /productionUploadProofIssues/,
  "private uploader must block real execution when production render or TTS proof is missing",
);
sourceContains(
  youtubePrivateUploadSource,
  /browser-mediarecorder/,
  "private uploader must require browser MediaRecorder provenance before execution",
);
sourceContains(
  productionPreflightSource,
  /validateUploadReceiptPackageHashes/,
  "production preflight must recompute package hashes for upload receipts",
);
sourceContains(
  uploadContractSource,
  /postUploadReadback/,
  "upload package contract must require post-upload readback planning",
);
sourceContains(
  uploadContractSource,
  /evidenceSpans/,
  "upload package contract must require exact source evidence spans",
);
sourceContains(appSource, /evidenceSpansForSource/, "browser package builder must create exact source evidence spans");
sourceContains(
  appSource,
  /missingEvidenceSpanTokensForClaim/,
  "browser package validator must require claim tokens inside exact evidence spans",
);
sourceContains(readmeSource, /youtube-upload-receipt\.json/, "README must document upload receipt proof");
sourceContains(readmeSource, /videos\.list/, "README must document video readback proof");
sourceContains(readmeSource, /captions\.list/, "README must document caption readback proof");
sourceContains(promptSource, /videos\.list/, "system prompt must require video readback proof");
sourceContains(promptSource, /captions\.list/, "system prompt must require caption readback proof");
sourceContains(
  topicGeneralizationEvalSource,
  /generic repeated deck visuals/,
  "topic eval must reject repeated deck visuals",
);
sourceContains(
  topicGeneralizationEvalSource,
  /topic-mismatched scenes/,
  "topic eval must reject topic-mismatched scenes",
);
sourceContains(
  topicGeneralizationEvalSource,
  /crossTopicVisualFingerprints/,
  "topic eval must compare visual fingerprints across topics",
);
sourceContains(
  sourceFidelityEvalSource,
  /unsupported date\/version claims must fail/,
  "source eval must reject unsupported date/version claims",
);
sourceContains(
  sourceFidelityEvalSource,
  /unrelated evidence refs must fail/,
  "source eval must reject unrelated evidence references",
);
sourceContains(
  sourceFidelityEvalSource,
  /source prompt injection must be detected/,
  "source eval must detect prompt injection inside source text",
);
sourceContains(
  qualityGateTestsSource,
  /prompt-injection payloads preserved in source evidence/,
  "quality tests must prove prompt-injection payloads fail final package validation",
);
sourceContains(
  sourceFidelityEvalSource,
  /weak-only factual source set must fail/,
  "source eval must reject weak-only factual sources",
);
sourceContains(
  sourceFidelityEvalSource,
  /unsupported numeric benchmark must fail/,
  "source eval must reject hallucinated numeric benchmarks",
);
sourceContains(
  sourceFidelityEvalSource,
  /stale current-news sources must fail/,
  "source eval must reject stale current-news sources",
);
sourceContains(
  geminiTtsLiveSmokeSource,
  /generateContent/,
  "Gemini TTS live smoke must call the real generateContent audio route",
);
sourceContains(geminiTtsLiveSmokeSource, /durationSeconds/, "Gemini TTS live smoke must measure WAV duration");
sourceContains(geminiTtsLiveSmokeSource, /does not print secrets/, "Gemini TTS live smoke must avoid exposing secrets");
sourceContains(
  manifestLiveSmokeSource,
  /oauth_manifest\.py/,
  "manifest live smoke must call the OAuth manifest helper",
);
sourceContains(manifestLiveSmokeSource, /scoreManifest/, "manifest live smoke must run the app quality gate");
sourceContains(manifestLiveSmokeSource, /does not print secrets/, "manifest live smoke must avoid exposing secrets");
sourceContains(youtubeAuthSmokeSource, /youtube\.upload/, "YouTube auth smoke must verify youtube.upload scope");
sourceContains(youtubeAuthSmokeSource, /youtube\.force-ssl/, "YouTube auth smoke must verify youtube.force-ssl scope");
sourceContains(
  youtubeAuthSmokeSource,
  /does not upload video or print secrets/,
  "YouTube auth smoke must avoid upload and secret exposure",
);
sourceContains(
  serverSource,
  /WAV output has an empty data chunk|WAV output is missing playable audio data/,
  "server must reject silent macOS TTS WAV output",
);
sourceContains(serverSource, /sourceChunks/, "content safety must scan external source text");
sourceContains(serverSource, /probeMacosTtsReadiness/, "server status must probe macOS TTS playability");
sourceContains(serverSource, /macosTtsReadiness\.playable/, "server status must expose playable macOS TTS only");
sourceContains(serverSource, /recommendedTtsProvider/, "server status must expose the recommended TTS provider");
sourceContains(appSource, /status\.recommendedTtsProvider/, "browser must follow the server recommended TTS provider");

const trackedEnv = execFileSync("git", ["ls-files", ".env"], { encoding: "utf8" }).trim();
assert.equal(trackedEnv, "", ".env must not be tracked by Git");

console.log(
  JSON.stringify(
    {
      ok: true,
      contractVersion: expectedContractVersion,
      blueprintStages: blueprintStageIds,
      pipelineStages: pipelineIds,
      fusionModules: fusionIds,
      sidecars,
      note: "Static system contract passed. Live TTS/render/upload proof is still a separate runtime gate.",
    },
    null,
    2,
  ),
);
