#!/usr/bin/env node

import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

process.env.QUALITY_GATE_TEST = "1";

const root = fileURLToPath(new URL("../", import.meta.url));
loadDotEnv();

const {
  buildProductionBlueprint,
  buildTopicStrategy,
  normalizeManifest,
  productionPipelineFor,
  researchTopic,
  scoreManifest,
  sourceFreshnessSummary,
  sourceQualitySummary,
} = await import("../server.js");

function parseArgs(argv = []) {
  const args = {
    topic: "블록체인 작동 원리",
    style: "documentary",
    format: "youtube-shorts",
    sceneCount: 5,
    targetSeconds: 20,
    reasoningEffort: process.env.OPENAI_MANIFEST_SMOKE_REASONING_EFFORT || "medium",
    write: true,
    forceResearch: true,
    timeoutMs: Math.max(60000, Number(process.env.OPENAI_MANIFEST_SMOKE_TIMEOUT_MS) || 180000),
  };
  for (let index = 0; index < argv.length; index += 1) {
    const item = argv[index];
    if (item === "--no-write") {
      args.write = false;
    } else if (item === "--no-force-research") {
      args.forceResearch = false;
    } else if (item.startsWith("--") && item.includes("=")) {
      const [key, ...valueParts] = item.slice(2).split("=");
      args[key] = valueParts.join("=");
    } else if (item.startsWith("--")) {
      const key = item.slice(2);
      args[key] = argv[index + 1];
      index += 1;
    }
  }
  args.sceneCount = Number(args.sceneCount) || 5;
  args.targetSeconds = Number(args.targetSeconds) || args.sceneCount * 4;
  return args;
}

function loadDotEnv() {
  const envPath = path.join(root, ".env");
  if (!existsSync(envPath)) return;

  const lines = readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;
    const [rawKey, ...rawValue] = trimmed.split("=");
    const key = rawKey.trim();
    const value = rawValue
      .join("=")
      .trim()
      .replace(/^["']|["']$/g, "");
    if (key && process.env[key] === undefined) process.env[key] = value;
  }
}

function runProcess(command, processArgs, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, processArgs, {
      cwd: options.cwd || root,
      env: options.env || process.env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    const timeout = setTimeout(() => {
      child.kill("SIGTERM");
      reject(new Error(`${path.basename(command)} timed out after ${options.timeoutMs || 120000}ms`));
    }, options.timeoutMs || 120000);
    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", (error) => {
      clearTimeout(timeout);
      reject(error);
    });
    child.on("close", (code) => {
      clearTimeout(timeout);
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error((stderr || stdout || `${command} exited ${code}`).slice(0, 1600)));
    });
  });
}

function publicVideoFormatSpec(format) {
  const specs = {
    "youtube-long": {
      id: "youtube-long",
      label: "YouTube Long 16:9",
      kind: "long-form",
      width: 1920,
      height: 1080,
      aspectRatio: "16 / 9",
      secondsPerScene: 10,
      speechChars: "70-130 Korean characters",
      rule: "Horizontal documentary/explainer pacing with room for context, sparse lower-thirds, and source-backed scene flow.",
    },
    "youtube-shorts": {
      id: "youtube-shorts",
      label: "YouTube Shorts 9:16",
      kind: "shorts",
      width: 1080,
      height: 1920,
      aspectRatio: "9 / 16",
      secondsPerScene: 4,
      speechChars: "24-70 Korean characters",
      rule: "Vertical Shorts pacing: first-second hook, very large visual anchors, no dense text, one compact sentence per scene.",
    },
    "youtube-clip": {
      id: "youtube-clip",
      label: "YouTube Clip 16:9",
      kind: "compact",
      width: 1920,
      height: 1080,
      aspectRatio: "16 / 9",
      secondsPerScene: 6,
      speechChars: "40-95 Korean characters",
      rule: "Compact horizontal pacing: quicker than long-form but still explanatory and source-aware.",
    },
  };
  return specs[format] || specs["youtube-shorts"];
}

function extractJson(text) {
  const trimmed = String(text || "")
    .trim()
    .replace(/^```(?:json)?/i, "")
    .replace(/```$/i, "")
    .trim();
  try {
    return JSON.parse(trimmed);
  } catch {}
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start === -1 || end <= start) throw new Error("manifest helper did not return a JSON object");
  return JSON.parse(trimmed.slice(start, end + 1));
}

async function loadExplicitSources(sourcePath, topic, style) {
  if (!sourcePath) return null;
  const resolved = path.resolve(sourcePath);
  const payload = JSON.parse(await readFile(resolved, "utf8"));
  const sources = Array.isArray(payload) ? payload : Array.isArray(payload.sources) ? payload.sources : [];
  if (!sources.length) throw new Error(`No sources found in ${sourcePath}`);
  const research = {
    required: true,
    query: topic,
    notes: "",
    sources,
    warnings: [`Sources loaded from ${path.relative(root, resolved)}.`],
  };
  research.sourceQuality = sourceQualitySummary(sources);
  research.sourceFreshness = sourceFreshnessSummary(sources, research, topic, style);
  return research;
}

async function researchForSmoke(args) {
  const explicit = await loadExplicitSources(args.sources || args.source, args.topic, args.style);
  if (explicit) return explicit;

  const research = await researchTopic(args.topic, args.style);
  const forceResearch = args.forceResearch && research.required !== true;
  const output = {
    ...research,
    required: forceResearch ? true : Boolean(research.required),
    query: research.query || args.topic,
    warnings: [...(Array.isArray(research.warnings) ? research.warnings : [])],
  };
  if (forceResearch) {
    output.warnings.push("Live manifest smoke forced source-aware mode for this topic.");
  }
  output.sourceQuality = sourceQualitySummary(output.sources || []);
  output.sourceFreshness = sourceFreshnessSummary(output.sources || [], output, args.topic, args.style);
  return output;
}

function coverageTermsForSmoke(topic, notes, sources = []) {
  const raw = [
    topic,
    notes,
    ...sources.flatMap((source) => [source.title, source.snippet, source.evidenceText, source.host]),
  ].join(" ");
  return [
    ...new Set(
      raw
        .toLowerCase()
        .replace(/[^\d.a-z가-힣]+/gi, " ")
        .split(/\s+/)
        .map((term) => term.trim())
        .filter((term) => term.length >= 2 && term.length <= 18)
        .filter((term) => !/^(the|and|for|with|from|this|that|공식|문서|설명|영상|주제|초보자)$/.test(term)),
    ),
  ].slice(0, 12);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const oauthRoot = process.env.OPENAI_OAUTH_ROOT || path.join(root, "../openao-oauth-access");
  const oauthPython = path.join(oauthRoot, ".venv/bin/python");
  const oauthHelper = path.join(root, "scripts/oauth_manifest.py");
  if (!existsSync(oauthPython) || !existsSync(oauthHelper)) {
    throw new Error("OpenAI OAuth manifest helper is not configured.");
  }

  const notes =
    args.notes ||
    "초보자가 분산 원장, 블록, 해시, 노드, 합의, 검증, 보안 한계를 자연스럽게 이해하게 만든다. 반복 PPT나 제작 시스템 설명은 넣지 않는다.";
  const research = await researchForSmoke(args);
  research.notes = notes;
  const sources = Array.isArray(research.sources) ? research.sources : [];
  const topicStrategy = buildTopicStrategy({
    topic: args.topic,
    notes,
    style: args.style,
    format: args.format,
    research,
  });
  const productionBlueprint = buildProductionBlueprint({
    topic: args.topic,
    notes,
    style: args.style,
    format: args.format,
    research,
    sceneCount: args.sceneCount,
    targetSeconds: args.targetSeconds,
  });
  const request = {
    topic: args.topic,
    sceneCount: args.sceneCount,
    targetSeconds: args.targetSeconds,
    style: args.style,
    format: args.format,
    notes,
    researchRequired: research.required,
    sources,
    coverageTerms: coverageTermsForSmoke(args.topic, notes, sources),
    topicStrategy,
    formatSpec: publicVideoFormatSpec(args.format),
    productionPipeline: productionPipelineFor(args.format),
    productionBlueprint,
    critique: "",
    reasoningEffort: args.reasoningEffort,
  };
  const smokeId = createHash("sha256")
    .update(JSON.stringify({ topic: args.topic, format: args.format, sceneCount: args.sceneCount, notes }))
    .digest("hex")
    .slice(0, 12);
  const cacheDir = path.join(root, ".cache/manifest-live-smoke");
  await mkdir(cacheDir, { recursive: true });
  const requestPath = path.join(cacheDir, `${smokeId}.request.json`);
  const rawPath = path.join(cacheDir, `${smokeId}.raw.json`);
  const normalizedPath = path.join(cacheDir, `${smokeId}.normalized.json`);
  await writeFile(requestPath, `${JSON.stringify(request, null, 2)}\n`);

  const { stdout, stderr } = await runProcess(oauthPython, [oauthHelper, requestPath], {
    cwd: oauthRoot,
    env: { ...process.env, PYTHONPATH: `${oauthRoot}/src` },
    timeoutMs: Number(args.timeoutMs) || 180000,
  });
  const rawManifest = extractJson(stdout);
  const normalized = normalizeManifest(
    rawManifest,
    args.topic,
    args.sceneCount,
    args.style,
    research,
    args.targetSeconds,
    args.format,
  );
  const quality = scoreManifest(normalized, research);
  normalized.quality = {
    ...quality,
    attempts: 1,
    maxAttempts: 1,
    reasoningEffort: args.reasoningEffort,
  };
  if (!quality.passed) {
    throw new Error(`Generated manifest failed quality gate: ${quality.issues.slice(0, 5).join(" | ")}`);
  }
  if (normalized.productionReadiness?.status === "blocked") {
    throw new Error(
      `Generated manifest failed production readiness: ${(normalized.productionReadiness.checks || [])
        .filter((check) => check.status === "failed")
        .map((check) => `${check.id}: ${check.detail}`)
        .slice(0, 4)
        .join(" | ")}`,
    );
  }

  if (args.write !== false) {
    await writeFile(rawPath, `${JSON.stringify(rawManifest, null, 2)}\n`);
    await writeFile(normalizedPath, `${JSON.stringify(normalized, null, 2)}\n`);
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        provider: "codex-oauth",
        route: "oauth_manifest.py",
        topic: normalized.topic,
        style: normalized.style,
        format: normalized.format,
        sceneCount: normalized.scenes.length,
        sourceCount: normalized.sources.length,
        qualityScore: quality.score,
        productionReadiness: normalized.productionReadiness?.status || null,
        reasoningEffort: args.reasoningEffort,
        requestPath: args.write === false ? null : requestPath,
        normalizedPath: args.write === false ? null : normalizedPath,
        stderr: stderr ? stderr.slice(0, 500) : "",
        note: "Live manifest smoke passed: OAuth helper returned JSON, the app normalized it, quality gate passed, and production readiness reached the render-proof stage.",
      },
      null,
      2,
    ),
  );
}

main().catch((error) => {
  console.error(
    JSON.stringify(
      {
        ok: false,
        provider: "codex-oauth",
        route: "oauth_manifest.py",
        error: String(error.message || error),
        note: "Live manifest smoke failed. This checks the real OAuth manifest route and does not print secrets.",
      },
      null,
      2,
    ),
  );
  process.exit(1);
});
