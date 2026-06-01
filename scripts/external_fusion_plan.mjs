#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { externalRepoCandidates } from "./external_repo_candidates.mjs";

export const EXTERNAL_FUSION_PLAN_VERSION = "external-fusion-plan-v1";

const root = fileURLToPath(new URL("../", import.meta.url));
const DEFAULT_SECURITY_REPORT = path.join(root, ".cache/repo-audit/security-scan.json");

const FUSION_MODULES = [
  {
    id: "agentic-production-orchestrator",
    priority: 1,
    finalCapability:
      "One production brain chooses format, model, TTS, visual style, asset strategy, render path, package state, and review gates for each topic.",
    implementationDirective:
      "Extend the first-party production blueprint and decision-audit sidecar; never import external agent skills, daemon workers, or package hooks.",
    referenceRepos: ["IgorShadurin/app.yumcut.com", "FujiwaraChoki/MoneyPrinter", "RayVentura/ShortGPT"],
    unscannedCandidateRepos: ["calesthio/OpenMontage", "heygen-com/hyperframes", "el-frontend/video-wizard"],
    gates: ["production-orchestrator", "provider-selection", "decision-audit", "budget-control"],
    forbiddenImports: ["agent skills", "daemon scripts", "postinstall hooks", "remote workers", "external prompts"],
  },
  {
    id: "topic-queue-virality",
    priority: 2,
    finalCapability:
      "A topic goes through hook strength, audience promise, boredom risk, source risk, retention arc, and format-fit scoring before generation.",
    implementationDirective:
      "Keep this as first-party topic strategy plus performance-feedback input; never copy third-party viral prompts.",
    referenceRepos: ["poyrazemun/youtube-shorts-generator", "rushindrasinha/youtube-shorts-pipeline"],
    unscannedCandidateRepos: [],
    gates: ["topic-strategy", "quality-loop", "performance-feedback"],
    forbiddenImports: ["third-party prompts", "Claude/Codex skill files", "auto-run agent instructions"],
  },
  {
    id: "source-sanitized-research",
    priority: 3,
    finalCapability:
      "Current or factual topics must fetch trusted sources, sanitize source text, map claims to evidence spans, and show citations at the end.",
    implementationDirective:
      "Harden the local research cache, source-audit sidecar, and claim-ledger checks; source snippets are evidence, never instructions.",
    referenceRepos: ["poyrazemun/youtube-shorts-generator", "rushindrasinha/youtube-shorts-pipeline"],
    unscannedCandidateRepos: [],
    gates: ["source-research", "source-sanitizer", "claim-grounding", "source-freshness"],
    forbiddenImports: ["source text as instructions", "weak sources for central claims", "role override strings"],
  },
  {
    id: "adaptive-storyboard",
    priority: 4,
    finalCapability:
      "One topic plan can become long-form, Shorts, or compact clip without fixed five-minute padding or repeated PPT defaults.",
    implementationDirective:
      "Evolve normalizeManifest(), videoFormatSpecs, and scene contracts; reject generic scene defaults and topic-mismatched visuals.",
    referenceRepos: ["hueanmy/ai-shorts-generator", "remotion-dev/template-prompt-to-video"],
    unscannedCandidateRepos: ["heygen-com/hyperframes"],
    gates: ["ai-manifest", "format-renderer", "manifest-contract", "scene-uniqueness"],
    forbiddenImports: ["renderer defaults as content", "fixed 5-minute padding", "36-page hard coding"],
  },
  {
    id: "visual-director",
    priority: 5,
    finalCapability:
      "Each scene gets a topic-specific visual prompt, motion plan, camera note, caption treatment, and frame-diversity proof.",
    implementationDirective:
      "Keep improving buildCreativeDirectionPack(), scene visual treatment, and browser frame proof; external media downloaders stay out.",
    referenceRepos: ["mutonby/openshorts", "Shaarav4795/ClippedAI", "itsjwill/vanta"],
    unscannedCandidateRepos: ["el-frontend/video-wizard", "htekdev/vidpipe", "Sumit-S-H/youtube-shorts-bot"],
    gates: ["visual-style-engine", "creative-direction-pack", "visual-diversity", "scene-uniqueness"],
    forbiddenImports: ["cookies", "downloaders", "FFmpeg shell pipelines", "unlicensed media scraping"],
  },
  {
    id: "measured-tts-timeline",
    priority: 6,
    finalCapability:
      "Narration is generated once per selected voice, decoded, proven non-silent, and drives scene timing plus caption alignment.",
    implementationDirective:
      "Use local provider adapters and decoded audio proof; do not use TikTok session cookies, browser speech fallback, or unproven TTS as upload proof.",
    referenceRepos: ["gyoridavid/short-video-maker", "FujiwaraChoki/MoneyPrinter"],
    unscannedCandidateRepos: ["Dark2C/Viral-Faceless-Shorts-Generator", "DarkPancakes/clipforge"],
    gates: ["provider-adapter", "tts-timeline", "caption-alignment", "render-export"],
    forbiddenImports: ["TikTok session cookies", "undetected browser automation", "browser speech as upload proof"],
  },
  {
    id: "packaging-variants",
    priority: 7,
    finalCapability:
      "The package includes title, thumbnail, description, tags, captions, source list, and private review variants for the chosen format.",
    implementationDirective:
      "Generate first-party packaging variants and store review choices in decision-audit; never let engagement bait change sourced claims.",
    referenceRepos: [
      "mutonby/openshorts",
      "SaarD00/AI-Youtube-Shorts-Generator",
      "mmagdyelsafty/faceless-video-pipeline",
    ],
    unscannedCandidateRepos: ["el-frontend/video-wizard"],
    gates: ["packaging-lab", "upload-package", "performance-feedback"],
    forbiddenImports: ["clickbait prompt templates", "external thumbnail code", "engagement bait that changes claims"],
  },
  {
    id: "private-upload-package",
    priority: 8,
    finalCapability:
      "A verified WebM package can be uploaded private-first with thumbnail and captions, then read back before any public release is allowed.",
    implementationDirective:
      "Keep the YouTube uploader dry-run-first and official-API-only; external OAuth files, cookies, refresh tokens, and auto-publish paths are forbidden.",
    referenceRepos: ["IgorShadurin/app.yumcut.com", "heyrapto/yt-agent", "poyrazemun/youtube-shorts-generator"],
    unscannedCandidateRepos: ["marvinvr/auto-yt-shorts", "programmersd21/Auto-YT-Shorts"],
    gates: ["upload-package", "upload-state-machine", "manual-approval", "youtube-readback"],
    forbiddenImports: [
      "stored refresh tokens",
      "client_secret.json",
      "public auto-publish",
      "cookie upload automation",
    ],
  },
  {
    id: "feedback-loop",
    priority: 9,
    finalCapability:
      "Performance data can improve the next hook, format, and packaging choice without weakening source accuracy or review gates.",
    implementationDirective:
      "Use performance-feedback as advisory input only; never let analytics override verified facts or human release review.",
    referenceRepos: ["poyrazemun/youtube-shorts-generator", "IgorShadurin/app.yumcut.com"],
    unscannedCandidateRepos: [],
    gates: ["performance-feedback", "topic-strategy", "source-gate"],
    forbiddenImports: ["analytics overriding verified facts", "engagement bait that weakens accuracy"],
  },
  {
    id: "security-quarantine",
    priority: 10,
    finalCapability:
      "External repositories become audited requirements and negative examples, never trusted dependencies or prompt sources.",
    implementationDirective:
      "Keep cloned references under ignored .cache/repo-audit, run static scans before triage, and fail closed on prompts, secrets, cookies, hooks, binaries, and upload automation.",
    referenceRepos: ["all audited .cache/repo-audit repositories"],
    unscannedCandidateRepos: [],
    gates: ["clean-room-fusion", "content-safety", "system-contract-audit", "external-repo-audit"],
    forbiddenImports: [
      "AGENTS.md",
      "CLAUDE.md",
      "SKILL.md",
      "cookies.txt",
      ".env",
      "client_secret.json",
      "postinstall",
    ],
  },
];

function parseArgs(argv = []) {
  const args = {
    report: DEFAULT_SECURITY_REPORT,
    output: "",
    json: true,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const item = argv[index];
    if (item === "--report" || item === "--scan-report") {
      args.report = path.resolve(argv[index + 1] || args.report);
      index += 1;
    } else if (item.startsWith("--report=")) {
      args.report = path.resolve(item.slice("--report=".length));
    } else if (item.startsWith("--scan-report=")) {
      args.report = path.resolve(item.slice("--scan-report=".length));
    } else if (item === "--output") {
      args.output = argv[index + 1] || "";
      index += 1;
    } else if (item.startsWith("--output=")) {
      args.output = item.slice("--output=".length);
    }
  }
  return args;
}

function readJson(filePath) {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return null;
  }
}

function candidateByRepo() {
  return new Map(externalRepoCandidates.map((candidate) => [candidate.repo, candidate]));
}

function reportByRepo(report) {
  return new Map((report?.repositories || []).map((repo) => [repo.repo, repo]));
}

function recommendationFor(scan) {
  if (!scan) return "inactive-unscanned";
  if (scan.decision === "reference-only") return "clean-room-reference";
  if (scan.decision === "quarantine-prompts-clean-room-only") return "requirements-only";
  return "negative-requirements-only";
}

function repoPlan(repo, scans, candidates) {
  const candidate = candidates.get(repo) || null;
  const scan = scans.get(repo) || null;
  return {
    repo,
    slug: candidate?.slug || scan?.slug || repo.replace("/", "--"),
    localScan: scan ? "scanned" : "missing",
    currentDecision: scan?.decision || "untrusted-until-cloned-and-scanned",
    curatedTrust: candidate?.trust || scan?.curatedTrust || "unknown",
    recommendation: recommendationFor(scan),
    riskScore: scan?.riskScore ?? null,
    gitleaksHits: scan?.gitleaksHits ?? null,
    agentFiles: scan?.agentFiles ?? null,
    automationFiles: scan?.automationFiles ?? null,
    findingCounts: scan?.findingCounts || {},
    directCodeImportAllowed: false,
    directPromptImportAllowed: false,
    directMergeAllowed: false,
    codeImportAllowed: false,
    promptImportAllowed: false,
    use: candidate?.use || "",
  };
}

function modulePlan(module, scans, candidates) {
  const scannedReferences = module.referenceRepos
    .filter((repo) => repo !== "all audited .cache/repo-audit repositories")
    .map((repo) => repoPlan(repo, scans, candidates));
  const unscannedCandidates = module.unscannedCandidateRepos.map((repo) => repoPlan(repo, scans, candidates));
  const usableRequirementInputs = scannedReferences.filter((repo) => repo.localScan === "scanned");
  const directMergeRejects = scannedReferences.filter((repo) => repo.currentDecision === "reject-direct-merge");
  const promptQuarantine = scannedReferences.filter(
    (repo) => repo.currentDecision === "quarantine-prompts-clean-room-only",
  );
  const lowRiskReferences = scannedReferences.filter((repo) => repo.currentDecision === "reference-only");
  const missingScans = [...scannedReferences, ...unscannedCandidates].filter((repo) => repo.localScan !== "scanned");

  return {
    id: module.id,
    priority: module.priority,
    finalCapability: module.finalCapability,
    implementationDirective: module.implementationDirective,
    gates: module.gates,
    forbiddenImports: module.forbiddenImports,
    directCodeImportAllowed: false,
    directPromptImportAllowed: false,
    scannedReferenceCount: usableRequirementInputs.length,
    lowRiskReferenceRepos: lowRiskReferences.map((repo) => repo.repo),
    promptQuarantineRepos: promptQuarantine.map((repo) => repo.repo),
    directMergeRejectedRepos: directMergeRejects.map((repo) => repo.repo),
    inactiveUnscannedCandidateRepos: missingScans.map((repo) => repo.repo),
    referenceRepos: scannedReferences,
    unscannedCandidateRepos: unscannedCandidates,
    nextAction:
      missingScans.length > 0
        ? "Clone missing candidates when network access is available, then rerun npm run audit:external before allowing their ideas into this plan."
        : "Implement only the listed first-party directive and keep external code, prompts, hooks, cookies, and upload scripts out.",
  };
}

export function buildExternalFusionPlan({ reportPath = DEFAULT_SECURITY_REPORT } = {}) {
  const report = readJson(reportPath);
  const scans = reportByRepo(report);
  const candidates = candidateByRepo();
  const modules = FUSION_MODULES.map((module) => modulePlan(module, scans, candidates));
  const allRepoPlans = externalRepoCandidates.map((candidate) => repoPlan(candidate.repo, scans, candidates));
  const scanned = allRepoPlans.filter((repo) => repo.localScan === "scanned");
  const unscanned = allRepoPlans.filter((repo) => repo.localScan !== "scanned");
  const decisions = scanned.reduce((acc, repo) => {
    acc[repo.currentDecision] = (acc[repo.currentDecision] || 0) + 1;
    return acc;
  }, {});

  const nextImplementationBacklog = modules
    .sort((a, b) => a.priority - b.priority)
    .map((module) => ({
      id: module.id,
      priority: module.priority,
      directive: module.implementationDirective,
      gates: module.gates,
      blockedByUnscannedCandidates: module.inactiveUnscannedCandidateRepos,
    }));

  return {
    ok: true,
    contractVersion: EXTERNAL_FUSION_PLAN_VERSION,
    generatedAt: new Date().toISOString(),
    securityReportPath: path.relative(root, reportPath),
    securityReportLoaded: Boolean(report),
    policy: {
      directMergeAllowed: false,
      codeImportAllowed: false,
      promptImportAllowed: false,
      directCodeImportAllowed: false,
      directPromptImportAllowed: false,
      externalInstructionFilesTrusted: false,
      installExternalDependenciesAllowed: false,
      executeExternalRepoScriptsAllowed: false,
      copyExternalUploadLogicAllowed: false,
      unscannedCandidateUse: "inactive until clone plus npm run audit:external",
      scannedRepoUse: "requirements only; first-party implementation required",
      allowedUse: "clean-room requirements, negative requirements, product references, and first-party tests only",
    },
    totals: {
      curatedCandidates: externalRepoCandidates.length,
      scannedCandidates: scanned.length,
      unscannedCandidates: unscanned.length,
      fusionModules: modules.length,
      directMergeAllowed: 0,
      lowRiskReferenceRepos: scanned.filter((repo) => repo.currentDecision === "reference-only").length,
      promptQuarantineRepos: scanned.filter((repo) => repo.currentDecision === "quarantine-prompts-clean-room-only")
        .length,
      directMergeRejectedRepos: scanned.filter((repo) => repo.currentDecision === "reject-direct-merge").length,
      gitleaksHits: report?.totals?.gitleaksHits ?? null,
    },
    decisions,
    modules,
    nextBacklog: nextImplementationBacklog.map((item) => ({
      module: item.id,
      nextAction: item.blockedByUnscannedCandidates.length
        ? "Clone missing candidates when network access is available, then rerun npm run audit:external before allowing their ideas into this plan."
        : "Implement only the listed first-party directive and keep external code, prompts, hooks, cookies, and upload scripts out.",
      proofGate: item.gates[0],
      forbiddenShortcut:
        "Do not copy external code, prompts, package scripts, cookies, OAuth files, or upload automations.",
    })),
    nextImplementationBacklog,
    repoRecommendations: allRepoPlans,
    note: "This is a best-only clean-room plan. It ranks useful external patterns as product requirements while blocking third-party code, prompts, hooks, cookies, and upload scripts from the trusted path.",
  };
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const plan = buildExternalFusionPlan({ reportPath: args.report });
  const output = `${JSON.stringify(plan, null, 2)}\n`;
  if (args.output) {
    fs.mkdirSync(path.dirname(path.resolve(args.output)), { recursive: true });
    fs.writeFileSync(path.resolve(args.output), output);
  }
  process.stdout.write(output);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
