#!/usr/bin/env node

import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
loadDotEnv();

const sayPath = process.env.MACOS_SAY_PATH || "/usr/bin/say";
const afconvertPath = process.env.MACOS_AFCONVERT_PATH || "/usr/bin/afconvert";
const preferredMacosVoice = process.env.MACOS_TTS_VOICE || "Yuna";
const macosRate = String(Number(process.env.MACOS_TTS_RATE || 170) || 170);
const liveProofPath = process.env.TTS_LIVE_PROOF_PATH || path.join(root, ".cache/tts/latest-live-proof.json");
const liveProofTtlMs = Math.max(60_000, Number(process.env.TTS_LIVE_PROOF_TTL_MS) || 6 * 60 * 60 * 1000);
const sampleText =
  process.env.TTS_AUDIT_TEXT ||
  "검증 가능한 음성이 있어야 영상 타임라인도 안전합니다. 이 테스트는 짧은 한국어 문장으로 실제 오디오 데이터를 확인합니다.";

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

function hasEnv(...keys) {
  return keys.some((key) => Boolean(process.env[key]));
}

function redactDiagnostic(value) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [REDACTED]")
    .replace(/\b(?:sk|rk|AIza)[A-Za-z0-9._-]{12,}/g, "[REDACTED_TOKEN]")
    .replace(
      /\b(api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret)=([A-Za-z0-9._~+/=-]+)/gi,
      "$1=[REDACTED]",
    )
    .trim();
}

function readJsonSafe(filePath) {
  try {
    return JSON.parse(readFileSync(filePath, "utf8"));
  } catch {
    return null;
  }
}

function validCachedLiveProof(proof) {
  if (!proof || proof.ok !== true || proof.proofVersion !== "tts-provider-live-proof-v1") {
    return null;
  }
  const generatedAtMs = Date.parse(proof.generatedAt || "");
  if (!generatedAtMs || Date.now() - generatedAtMs > liveProofTtlMs) return null;
  const audioPath = proof.audioPath ? path.resolve(proof.audioPath) : "";
  if (!audioPath || !existsSync(audioPath) || !proof.audioSha256) return null;
  try {
    const audio = readFileSync(audioPath);
    const actualHash = createHash("sha256").update(audio).digest("hex");
    if (actualHash !== proof.audioSha256) return null;
    if (audio.length !== Number(proof.audioBytes)) return null;
  } catch {
    return null;
  }
  if (!["gemini", "openai"].includes(proof.provider)) return null;
  if (Number(proof.durationSeconds) < 1 || Number(proof.audioBytes) < 1000) return null;
  return {
    provider: proof.provider,
    route: proof.route || "",
    model: proof.model || "",
    reasoningEffort: proof.reasoningEffort || null,
    voice: proof.voice || "",
    proofVersion: proof.proofVersion,
    generatedAt: proof.generatedAt,
    durationSeconds: Number(proof.durationSeconds),
    audioBytes: Number(proof.audioBytes),
    audioSha256: proof.audioSha256,
    audioPath,
    proofPath: liveProofPath,
  };
}

function latestFailedLiveProof(proof) {
  if (!proof || proof.ok !== false || proof.proofVersion !== "tts-provider-live-proof-v1") return null;
  const generatedAtMs = Date.parse(proof.generatedAt || "");
  if (!generatedAtMs || Date.now() - generatedAtMs > liveProofTtlMs) return null;
  return {
    proofVersion: proof.proofVersion,
    generatedAt: proof.generatedAt,
    proofPath: liveProofPath,
    attempts: Array.isArray(proof.attempts)
      ? proof.attempts.map((attempt) => ({
          provider: attempt.provider,
          ok: attempt.ok === true,
          error: redactDiagnostic(attempt.error),
          hint: redactDiagnostic(attempt.hint),
          diagnostic: attempt.diagnostic || null,
        }))
      : [],
  };
}

function runProcess(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    const timeout = setTimeout(() => {
      child.kill("SIGTERM");
      reject(new Error(`${path.basename(command)} timed out`));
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
      else reject(new Error((stderr || stdout || `${command} exited ${code}`).slice(0, 1000)));
    });
  });
}

function wavInfo(buffer) {
  if (buffer.subarray(0, 4).toString("ascii") !== "RIFF" || buffer.subarray(8, 12).toString("ascii") !== "WAVE") {
    throw new Error("expected RIFF/WAVE audio");
  }
  let offset = 12;
  let sampleRate = 0;
  let channels = 0;
  let bitsPerSample = 0;
  let dataBytes = 0;
  let dataChunkSeen = false;
  while (offset + 8 <= buffer.length) {
    const id = buffer.subarray(offset, offset + 4).toString("ascii");
    const size = buffer.readUInt32LE(offset + 4);
    const start = offset + 8;
    if (id === "fmt ") {
      channels = buffer.readUInt16LE(start + 2);
      sampleRate = buffer.readUInt32LE(start + 4);
      bitsPerSample = buffer.readUInt16LE(start + 14);
    }
    if (id === "data") {
      dataChunkSeen = true;
      dataBytes = size;
    }
    offset = start + size + (size % 2);
  }
  if (!sampleRate || !channels || !bitsPerSample) {
    throw new Error("WAV header is missing a playable fmt chunk");
  }
  if (!dataChunkSeen) {
    throw new Error("WAV header is missing a data chunk");
  }
  if (dataBytes <= 0) {
    throw new Error("WAV data chunk is empty; macOS say produced a silent container in this runtime");
  }
  const durationSeconds = dataBytes / (sampleRate * channels * (bitsPerSample / 8));
  return { sampleRate, channels, bitsPerSample, dataBytes, durationSeconds };
}

async function synthesizeMacosWav({ voice, dir }) {
  const aiffPath = path.join(dir, "sample.aiff");
  const wavPath = path.join(dir, "sample.wav");
  const attempts = [];

  try {
    await runProcess(
      sayPath,
      ["-v", voice, "-r", macosRate, "-o", wavPath, "--file-format=WAVE", "--data-format=LEI16@24000", sampleText],
      { timeoutMs: 120000 },
    );
    const [wav, stats] = await Promise.all([readFile(wavPath), stat(wavPath)]);
    const info = wavInfo(wav);
    return { stats, info, route: "say-direct-wave", attempts };
  } catch (error) {
    attempts.push({
      route: "say-direct-wave",
      error: redactDiagnostic(error.message || error),
    });
  }

  try {
    await runProcess(sayPath, ["-v", voice, "-r", macosRate, "-o", aiffPath, sampleText], { timeoutMs: 120000 });
    await runProcess(afconvertPath, ["-f", "WAVE", "-d", "LEI16@24000", aiffPath, wavPath], {
      timeoutMs: 120000,
    });
    const [wav, stats] = await Promise.all([readFile(wavPath), stat(wavPath)]);
    const info = wavInfo(wav);
    return { stats, info, route: "say-afconvert", attempts };
  } catch (error) {
    attempts.push({
      route: "say-afconvert",
      error: redactDiagnostic(error.message || error),
    });
    const summary = attempts.map((attempt) => `${attempt.route}: ${attempt.error}`).join(" | ");
    throw new Error(`macOS TTS did not produce playable WAV audio. ${summary}`);
  }
}

async function koreanMacosVoices() {
  try {
    const { stdout } = await runProcess(sayPath, ["-v", "?"], { timeoutMs: 12000 });
    return stdout
      .split(/\r?\n/)
      .filter((line) => /\bko_KR\b/.test(line))
      .map((line) => line.match(/^(.+?)\s+ko_KR\b/)?.[1]?.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

async function auditMacosTts() {
  const installed = existsSync(sayPath) && existsSync(afconvertPath);
  if (!installed) {
    return {
      configured: false,
      playable: false,
      liveSynthesisTested: false,
      route: "say-afconvert",
      issue: "macOS say or afconvert is unavailable in this runtime",
    };
  }

  const voices = await koreanMacosVoices();
  const voice = voices.includes(preferredMacosVoice) ? preferredMacosVoice : voices[0] || preferredMacosVoice;
  const dir = await mkdtemp(path.join(os.tmpdir(), "ai-youtube-tts-audit-"));
  try {
    const { stats, info, route, attempts } = await synthesizeMacosWav({ voice, dir });
    return {
      configured: true,
      playable: stats.size >= 1000 && info.durationSeconds >= 1,
      liveSynthesisTested: true,
      route,
      voice,
      rate: Number(macosRate),
      bytes: stats.size,
      ...info,
      durationSeconds: Number(info.durationSeconds.toFixed(3)),
      fallbackAttempts: attempts,
    };
  } catch (error) {
    return {
      configured: true,
      playable: false,
      liveSynthesisTested: true,
      route: "say-afconvert",
      voice,
      rate: Number(macosRate),
      issue: String(error.message || error),
    };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function auditOpenAi() {
  const oauthRoot = process.env.OPENAI_OAUTH_ROOT || path.join(root, "../openao-oauth-access");
  const oauthPython = path.join(oauthRoot, ".venv/bin/python");
  const oauthHelper = path.join(root, "scripts/oauth_realtime_tts.py");
  const oauthConfigured = existsSync(oauthPython) && existsSync(oauthHelper);
  const apiKeyConfigured = hasEnv("OPENAI_API_KEY");
  return {
    configured: oauthConfigured || apiKeyConfigured,
    playable: null,
    liveSynthesisTested: false,
    provider: oauthConfigured ? "codex-oauth-realtime" : apiKeyConfigured ? "openai-api-key" : "not-configured",
    model: oauthConfigured ? process.env.OPENAI_REALTIME_MODEL || "gpt-realtime-2" : "gpt-4o-mini-tts",
    reasoningEffort: oauthConfigured ? process.env.OPENAI_REALTIME_REASONING_EFFORT || "xhigh" : null,
    secretLoaded: apiKeyConfigured,
  };
}

function auditGemini() {
  const configured = hasEnv("GEMINI_API_KEY", "GOOGLE_GEMINI_API_KEY");
  return {
    configured,
    playable: null,
    liveSynthesisTested: false,
    provider: configured ? "gemini-api-key" : "not-configured",
    model: process.env.GEMINI_TTS_MODEL || "gemini-3.1-flash-tts-preview",
    voice: process.env.GEMINI_TTS_VOICE || "Charon",
    secretLoaded: configured,
  };
}

function auditGoogleCloud() {
  const apiKeyConfigured = hasEnv("GOOGLE_TTS_API_KEY", "GOOGLE_CLOUD_TTS_API_KEY");
  const tokenConfigured = hasEnv("GOOGLE_TTS_ACCESS_TOKEN", "GOOGLE_CLOUD_ACCESS_TOKEN");
  const gcloudConfigured = process.env.GOOGLE_TTS_USE_GCLOUD === "1";
  const configured = apiKeyConfigured || tokenConfigured || gcloudConfigured;
  return {
    configured,
    playable: null,
    liveSynthesisTested: false,
    provider: gcloudConfigured
      ? "gcloud-oauth"
      : tokenConfigured
        ? "google-oauth-token"
        : apiKeyConfigured
          ? "google-api-key"
          : "not-configured",
    model: "cloud-text-to-speech-v1",
    voice: process.env.GOOGLE_TTS_VOICE || "ko-KR-Chirp3-HD-Charon",
    secretLoaded: apiKeyConfigured || tokenConfigured,
  };
}

function providerProofLevel(provider = {}) {
  if (provider.liveSynthesisTested === true && provider.playable === true) return "live-decode";
  if (provider.configured === true) return "configured";
  return "unavailable";
}

function recommendedProvider(providers) {
  if (providers.gemini.configured) return "gemini";
  if (providers.openai.configured) return "openai";
  if (providers.google.configured) return "google";
  if (providers.macos.playable) return "macos";
  return "browser-preview-only";
}

const rawProviders = {
  gemini: auditGemini(),
  openai: auditOpenAi(),
  google: auditGoogleCloud(),
  macos: await auditMacosTts(),
};
const latestLiveProof = readJsonSafe(liveProofPath);
const cachedLiveProof = validCachedLiveProof(latestLiveProof);
const lastLiveProofFailure = latestFailedLiveProof(latestLiveProof);
if (cachedLiveProof && rawProviders[cachedLiveProof.provider]?.configured === true) {
  rawProviders[cachedLiveProof.provider] = {
    ...rawProviders[cachedLiveProof.provider],
    playable: true,
    liveSynthesisTested: true,
    cachedLiveProof,
    route: cachedLiveProof.route,
    model: cachedLiveProof.model || rawProviders[cachedLiveProof.provider].model,
    voice: cachedLiveProof.voice || rawProviders[cachedLiveProof.provider].voice,
    durationSeconds: cachedLiveProof.durationSeconds,
    bytes: cachedLiveProof.audioBytes,
  };
}
const providers = Object.fromEntries(
  Object.entries(rawProviders).map(([id, provider]) => [id, { ...provider, proofLevel: providerProofLevel(provider) }]),
);
const recommended = recommendedProvider(providers);
const configuredUploadProviderAvailable = recommended !== "browser-preview-only";
const liveProofEntry = Object.entries(providers).find(([, provider]) => provider.proofLevel === "live-decode");
const liveUploadProofProviderAvailable = Boolean(liveProofEntry);
const uploadProofProviderAvailable = liveUploadProofProviderAvailable;

console.log(
  JSON.stringify(
    {
      ok: true,
      uploadProofProviderAvailable,
      configuredUploadProviderAvailable,
      liveUploadProofProviderAvailable,
      recommendedProvider: recommended,
      liveProofProvider: liveProofEntry?.[0] || null,
      proofLevel: liveUploadProofProviderAvailable
        ? "live-decode"
        : configuredUploadProviderAvailable
          ? "configured"
          : "unavailable",
      providers,
      cachedLiveProof: cachedLiveProof
        ? {
            provider: cachedLiveProof.provider,
            proofVersion: cachedLiveProof.proofVersion,
            generatedAt: cachedLiveProof.generatedAt,
            durationSeconds: cachedLiveProof.durationSeconds,
            proofPath: cachedLiveProof.proofPath,
          }
        : null,
      lastLiveProofFailure,
      proveTtsCommand: "npm run prove:tts",
      strictTtsSmoke: "npm run smoke:tts",
      note: "This audit checks provider readiness without printing secrets. configuredUploadProviderAvailable means a route can be tried; uploadProofProviderAvailable means this audit observed decoded playable audio.",
    },
    null,
    2,
  ),
);
