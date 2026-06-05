import { createServer } from "node:http";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

import { saveBrowserRenderPackage } from "./scripts/render_package_store.mjs";
import { serverSourceIdentity } from "./scripts/server_identity.mjs";
import { productionJobContractVersion, productionJobPlan } from "./scripts/production_job_contract.mjs";

const root = fileURLToPath(new URL(".", import.meta.url));
loadDotEnv();

const port = Number(process.env.PORT || 5173);
const host = process.env.HOST || "127.0.0.1";
const oauthRoot = process.env.OPENAI_OAUTH_ROOT || join(root, "../openao-oauth-access");
const oauthPython = `${oauthRoot}/.venv/bin/python`;
const oauthHelper = join(root, "scripts/oauth_realtime_tts.py");
const oauthManifestHelper = join(root, "scripts/oauth_manifest.py");
const realtimeModel = process.env.OPENAI_REALTIME_MODEL || "gpt-realtime-2";
const realtimeReasoningEffort = process.env.OPENAI_REALTIME_REASONING_EFFORT || "xhigh";
const manifestHelperTimeoutMs = Math.max(60000, Number(process.env.OPENAI_MANIFEST_TIMEOUT_MS) || 240000);
const allowLocalContentFallback =
  process.env.ALLOW_LOCAL_CONTENT_FALLBACK === "1" || process.env.ALLOW_TEMPLATE_FALLBACK === "1";
const pageSeconds = 10;
const manifestContractVersion = "production-blueprint-v37";
const serverIdentity = serverSourceIdentity({ rootDir: root, contractVersion: manifestContractVersion });
const researchCacheTtlMs = Math.max(0, Number(process.env.RESEARCH_CACHE_TTL_MS) || 6 * 60 * 60 * 1000);
const currentResearchCacheTtlMs = Math.max(0, Number(process.env.CURRENT_RESEARCH_CACHE_TTL_MS) || 10 * 60 * 1000);
const currentSourceFreshnessMs = Math.max(
  0,
  Number(process.env.CURRENT_SOURCE_FRESHNESS_MS) || currentResearchCacheTtlMs || 10 * 60 * 1000,
);
const videoFormatSpecs = {
  "youtube-long": {
    id: "youtube-long",
    label: "YouTube Long 16:9",
    platform: "youtube",
    kind: "long-form",
    aspectRatio: "16 / 9",
    width: 1920,
    height: 1080,
    secondsPerScene: 10,
    minScenes: 8,
    contentFitMaxScenes: 24,
    maxScenes: 36,
    bitrate: 8000000,
    prompt:
      "Build a horizontal YouTube documentary/explainer with measured pacing, sparse lower-thirds, and scene-level evidence.",
  },
  "youtube-shorts": {
    id: "youtube-shorts",
    label: "YouTube Shorts 9:16",
    platform: "youtube",
    kind: "shorts",
    aspectRatio: "9 / 16",
    width: 1080,
    height: 1920,
    secondsPerScene: 4,
    minScenes: 5,
    contentFitMaxScenes: 14,
    maxScenes: 15,
    bitrate: 9000000,
    prompt:
      "Build a vertical Shorts script with a hard first-second hook, large visual anchors, very short captions, and no dense text.",
  },
  "youtube-clip": {
    id: "youtube-clip",
    label: "YouTube Clip 16:9",
    platform: "youtube",
    kind: "compact",
    aspectRatio: "16 / 9",
    width: 1920,
    height: 1080,
    secondsPerScene: 6,
    minScenes: 6,
    contentFitMaxScenes: 18,
    maxScenes: 24,
    bitrate: 8000000,
    prompt:
      "Build a compact horizontal video: tighter than long-form, more explanatory than Shorts, with fast but not rushed narration.",
  },
};
const manifestReasoningEfforts = (
  process.env.OPENAI_MANIFEST_REASONING_EFFORTS ||
  process.env.OPENAI_MANIFEST_REASONING_EFFORT ||
  "medium,high,xhigh"
)
  .split(",")
  .map((item) => (item.trim() === "minimal" ? "low" : item.trim()))
  .filter(
    (item, index, list) =>
      item && ["none", "low", "medium", "high", "xhigh"].includes(item) && list.indexOf(item) === index,
  );
if (!manifestReasoningEfforts.length) manifestReasoningEfforts.push("low");
const manifestPublishQualityTarget = Math.max(
  82,
  Math.min(100, Number(process.env.MANIFEST_PUBLISH_QUALITY_TARGET) || 92),
);
const ttsRequestTimeoutMs = Math.max(10000, Number(process.env.TTS_REQUEST_TIMEOUT_MS) || 45000);
const realtimeVoices = ["marin", "cedar", "alloy", "ash", "ballad", "coral", "echo", "sage", "shimmer", "verse"];
const openaiApiVoices = [
  "marin",
  "cedar",
  "coral",
  "ballad",
  "verse",
  "sage",
  "nova",
  "shimmer",
  "alloy",
  "ash",
  "echo",
  "fable",
  "onyx",
];
const googleTtsEndpoint = process.env.GOOGLE_TTS_ENDPOINT || "https://texttospeech.googleapis.com/v1/text:synthesize";
const googleTtsApiKey = process.env.GOOGLE_TTS_API_KEY || process.env.GOOGLE_CLOUD_TTS_API_KEY || "";
const googleTtsAccessToken = process.env.GOOGLE_TTS_ACCESS_TOKEN || process.env.GOOGLE_CLOUD_ACCESS_TOKEN || "";
const googleTtsProject = process.env.GOOGLE_TTS_PROJECT_ID || process.env.GOOGLE_CLOUD_PROJECT || "";
const googleTtsUseGcloud = process.env.GOOGLE_TTS_USE_GCLOUD === "1";
const geminiTtsApiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_GEMINI_API_KEY || "";
const geminiTtsModel = process.env.GEMINI_TTS_MODEL || "gemini-3.1-flash-tts-preview";
const geminiTtsEndpoint =
  process.env.GEMINI_TTS_ENDPOINT ||
  `https://generativelanguage.googleapis.com/v1beta/models/${geminiTtsModel}:generateContent`;
const geminiTtsDefaultVoice = process.env.GEMINI_TTS_VOICE || "Charon";
const geminiTtsVoices = [
  "Zephyr",
  "Puck",
  "Charon",
  "Kore",
  "Fenrir",
  "Leda",
  "Orus",
  "Aoede",
  "Callirrhoe",
  "Autonoe",
  "Enceladus",
  "Iapetus",
  "Umbriel",
  "Algieba",
  "Despina",
  "Erinome",
  "Algenib",
  "Rasalgethi",
  "Laomedeia",
  "Achernar",
  "Alnilam",
  "Schedar",
  "Gacrux",
  "Pulcherrima",
  "Achird",
  "Zubenelgenubi",
  "Vindemiatrix",
  "Sadachbia",
  "Sadaltager",
  "Sulafat",
];
const googleTtsDefaultVoice = process.env.GOOGLE_TTS_VOICE || "ko-KR-Chirp3-HD-Charon";
const googleTtsSpeakingRate = Number(process.env.GOOGLE_TTS_SPEAKING_RATE || 0.94);
const googleTtsPitch = Number(process.env.GOOGLE_TTS_PITCH || -1);
const googleTtsVoices = [
  "ko-KR-Chirp3-HD-Charon",
  "ko-KR-Chirp3-HD-Achird",
  "ko-KR-Chirp3-HD-Algenib",
  "ko-KR-Chirp3-HD-Puck",
  "ko-KR-Chirp3-HD-Aoede",
  "ko-KR-Chirp3-HD-Kore",
  "ko-KR-Neural2-A",
  "ko-KR-Neural2-B",
  "ko-KR-Neural2-C",
  "ko-KR-Wavenet-A",
  "ko-KR-Wavenet-B",
  "ko-KR-Wavenet-C",
  "ko-KR-Wavenet-D",
  "ko-KR-Standard-A",
  "ko-KR-Standard-B",
  "ko-KR-Standard-C",
  "ko-KR-Standard-D",
];
const macosSayPath = process.env.MACOS_SAY_PATH || "/usr/bin/say";
const macosAfconvertPath = process.env.MACOS_AFCONVERT_PATH || "/usr/bin/afconvert";
const macosTtsDefaultVoice = process.env.MACOS_TTS_VOICE || "Yuna";
const macosTtsRate = String(Number(process.env.MACOS_TTS_RATE || 170) || 170);
let cachedMacosVoices = null;
let cachedMacosTtsReadiness = null;

function hasOAuthRealtime() {
  return existsSync(oauthPython) && existsSync(oauthHelper);
}

function hasGoogleTts() {
  return Boolean(googleTtsApiKey || googleTtsAccessToken || googleTtsUseGcloud);
}

function hasGeminiTts() {
  return Boolean(geminiTtsApiKey);
}

function hasMacosTts() {
  return existsSync(macosSayPath) && existsSync(macosAfconvertPath);
}

function loadDotEnv() {
  const envPath = join(root, ".env");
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

function json(res, status, payload) {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  });
  res.end(JSON.stringify(payload));
}

function boolParam(value, fallback = false) {
  if (value === undefined || value === null || value === "") return fallback;
  return value === true || value === "true" || value === "1" || value === "yes";
}

function errorDetail(error, max = 800) {
  return String(error?.message || error).slice(0, max);
}

function readJson(req, options = {}) {
  const maxBytes = Number(options.maxBytes) || 12000;
  return new Promise((resolve, reject) => {
    let body = "";
    let settled = false;
    const finish = (callback) => {
      if (settled) return;
      settled = true;
      callback();
    };
    req.on("data", (chunk) => {
      if (settled) return;
      body += chunk;
      if (body.length > maxBytes) {
        finish(() => reject(new Error("Request body is too large.")));
        req.destroy();
      }
    });
    req.on("end", () => {
      finish(() => {
        try {
          resolve(body ? JSON.parse(body) : {});
        } catch {
          reject(new Error("Invalid JSON body."));
        }
      });
    });
    req.on("error", (error) => finish(() => reject(error)));
  });
}

async function createSpeech(req, res) {
  let body;
  try {
    body = await readJson(req);
  } catch (error) {
    json(res, 400, { error: error.message });
    return;
  }

  const input = String(body.input || "").trim();
  const provider = ["gemini", "google", "macos"].includes(String(body.provider || "").toLowerCase())
    ? String(body.provider).toLowerCase()
    : "openai";
  const openaiVoice = [...realtimeVoices, ...openaiApiVoices].includes(body.voice) ? body.voice : "cedar";
  const geminiVoice = geminiTtsVoices.includes(body.voice) ? body.voice : geminiTtsDefaultVoice;
  const googleVoice = googleTtsVoices.includes(body.voice) ? body.voice : googleTtsDefaultVoice;
  const macosVoices = await listMacosKoreanVoices();
  const macosVoice = macosVoices.includes(body.voice) ? body.voice : macosTtsDefaultVoice;
  const instructions =
    typeof body.instructions === "string" && body.instructions.trim()
      ? body.instructions.trim()
      : "Speak in natural Korean, like a calm technical narrator. Keep the pacing steady, confident, and not overly cheerful.";

  if (!input) {
    json(res, 400, { error: "Missing input." });
    return;
  }
  if (input.length > 2400) {
    json(res, 400, { error: "Input is too long for this local demo." });
    return;
  }

  if (provider === "gemini") {
    if (!hasGeminiTts()) {
      json(res, 501, {
        error: "Gemini TTS is not configured.",
        detail: "Set GEMINI_API_KEY from Google AI Studio.",
      });
      return;
    }

    const started = Date.now();
    try {
      const wav = await createGeminiSpeech({ input, voice: geminiVoice, instructions });
      res.writeHead(200, {
        "content-type": "audio/wav",
        "content-length": wav.length,
        "cache-control": "no-store",
        "x-tts-route": "gemini-tts",
        "x-tts-model": geminiTtsModel,
        "x-tts-voice": geminiVoice,
        "x-tts-ms": String(Date.now() - started),
      });
      res.end(wav);
      return;
    } catch (error) {
      json(res, 502, {
        error: "Gemini TTS request failed.",
        detail: errorDetail(error),
      });
      return;
    }
  }

  if (provider === "google") {
    if (!hasGoogleTts()) {
      json(res, 501, {
        error: "Google Cloud TTS is not configured.",
        detail:
          "Set GOOGLE_TTS_API_KEY, GOOGLE_TTS_ACCESS_TOKEN, or GOOGLE_TTS_USE_GCLOUD=1 with a working gcloud login.",
      });
      return;
    }

    const started = Date.now();
    try {
      const audio = await createGoogleCloudSpeech({ input, voice: googleVoice });
      res.writeHead(200, {
        "content-type": "audio/mpeg",
        "content-length": audio.length,
        "cache-control": "no-store",
        "x-tts-route": "google-cloud-tts",
        "x-tts-model": "google-cloud-text-to-speech-v1",
        "x-tts-voice": googleVoice,
        "x-tts-ms": String(Date.now() - started),
      });
      res.end(audio);
      return;
    } catch (error) {
      json(res, 502, {
        error: "Google Cloud TTS request failed.",
        detail: errorDetail(error),
      });
      return;
    }
  }

  if (provider === "macos") {
    if (!hasMacosTts()) {
      json(res, 501, {
        error: "macOS TTS is not available.",
        detail: "This provider needs /usr/bin/say and /usr/bin/afconvert on macOS.",
      });
      return;
    }

    const started = Date.now();
    try {
      const wav = await createMacosSpeech({ input, voice: macosVoice });
      res.writeHead(200, {
        "content-type": "audio/wav",
        "content-length": wav.length,
        "cache-control": "no-store",
        "x-tts-route": "macos-system-voice",
        "x-tts-model": "say-afconvert",
        "x-tts-voice": macosVoice,
        "x-tts-ms": String(Date.now() - started),
      });
      res.end(wav);
      return;
    } catch (error) {
      json(res, 502, {
        error: "macOS TTS request failed.",
        detail: errorDetail(error),
      });
      return;
    }
  }

  const voice = openaiVoice;
  if (hasOAuthRealtime()) {
    try {
      const wav = await createOAuthRealtimeSpeech({ input, voice, instructions });
      res.writeHead(200, {
        "content-type": "audio/wav",
        "content-length": wav.length,
        "cache-control": "no-store",
        "x-tts-route": "codex-oauth-realtime",
        "x-tts-model": realtimeModel,
        "x-tts-reasoning-effort": realtimeReasoningEffort,
        "x-tts-voice": voice,
      });
      res.end(wav);
      return;
    } catch (error) {
      if (!process.env.OPENAI_API_KEY) {
        json(res, 502, {
          error: "OAuth Realtime TTS failed.",
          detail: errorDetail(error),
        });
        return;
      }
    }
  }

  if (!process.env.OPENAI_API_KEY) {
    json(res, 501, {
      error: "No OAuth Realtime route or OPENAI_API_KEY is available. Using browser TTS fallback.",
    });
    return;
  }

  const started = Date.now();
  const apiRes = await fetch("https://api.openai.com/v1/audio/speech", {
    method: "POST",
    headers: {
      authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: "gpt-4o-mini-tts",
      voice,
      input,
      instructions,
      response_format: "mp3",
    }),
  }).catch((error) => ({ ok: false, status: 502, text: async () => error.message }));

  if (!apiRes.ok) {
    const detail = await apiRes.text();
    json(res, apiRes.status || 502, {
      error: "OpenAI TTS request failed.",
      detail: detail.slice(0, 500),
    });
    return;
  }

  const audio = Buffer.from(await apiRes.arrayBuffer());
  res.writeHead(200, {
    "content-type": "audio/mpeg",
    "content-length": audio.length,
    "cache-control": "no-store",
    "x-tts-model": "gpt-4o-mini-tts",
    "x-tts-voice": voice,
    "x-tts-ms": String(Date.now() - started),
  });
  res.end(audio);
}

function pcm16ToWav(pcm, sampleRate = 24000, channels = 1) {
  const header = Buffer.alloc(44);
  const byteRate = sampleRate * channels * 2;
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(channels * 2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

function wavAudioInfo(buffer) {
  if (buffer.subarray(0, 4).toString("ascii") !== "RIFF" || buffer.subarray(8, 12).toString("ascii") !== "WAVE") {
    throw new Error("Expected RIFF/WAVE audio.");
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
    if (id === "fmt " && start + 16 <= buffer.length) {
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
    throw new Error("WAV output is missing a playable fmt chunk.");
  }
  if (!dataChunkSeen) {
    throw new Error("WAV output is missing a data chunk.");
  }
  if (dataBytes <= 0) {
    throw new Error("WAV output has an empty data chunk; macOS say produced a silent container in this runtime.");
  }
  const durationSeconds = dataBytes / (sampleRate * channels * (bitsPerSample / 8));
  if (!Number.isFinite(durationSeconds) || durationSeconds < 0.5) {
    throw new Error(`WAV output duration is too short: ${durationSeconds.toFixed(3)}s.`);
  }
  return { sampleRate, channels, bitsPerSample, dataBytes, durationSeconds };
}

function runProcess(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const { timeoutMs = 120000, ...spawnOptions } = options;
    const child = spawn(command, args, { ...spawnOptions, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    const timeout = setTimeout(() => {
      child.kill("SIGTERM");
      reject(new Error("Child process timed out."));
    }, timeoutMs);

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
      else reject(new Error((stderr || stdout || `process exited ${code}`).slice(0, 1200)));
    });
  });
}

async function fetchWithAbort(url, options = {}, timeoutMs = ttsRequestTimeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function networkDiagnostic(error) {
  const cause = error?.cause || {};
  const code = cause.code || error?.code || "";
  const name = error?.name || cause.name || "";
  const message = String(error?.message || error || "");
  const timeout = name === "AbortError" || /aborted|timeout/i.test(message);
  return {
    name: name || null,
    code: code || null,
    syscall: cause.syscall || null,
    hostname: cause.hostname || null,
    port: cause.port || null,
    timeout,
    networkRestricted:
      timeout || ["ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED", "ECONNRESET", "ETIMEDOUT", "EPERM"].includes(String(code)),
  };
}

function networkFailureMessage(label, error) {
  const diagnostic = networkDiagnostic(error);
  const code = diagnostic.code || diagnostic.name || "unknown";
  const host = diagnostic.hostname ? ` ${diagnostic.hostname}` : "";
  return `${label} network request failed (${code}${host}): ${String(error?.message || error).slice(0, 260)}`;
}

async function createOAuthRealtimeSpeech({ input, voice, instructions }) {
  const cacheKey = createHash("sha256")
    .update(
      JSON.stringify({ input, voice, instructions, model: realtimeModel, reasoningEffort: realtimeReasoningEffort }),
    )
    .digest("hex");
  const cacheDir = join(root, ".cache/tts");
  const requestPath = join(cacheDir, `${cacheKey}.json`);
  const pcmPath = join(cacheDir, `${cacheKey}.pcm`);
  const wavPath = join(cacheDir, `${cacheKey}.wav`);

  await mkdir(cacheDir, { recursive: true });
  if (existsSync(wavPath)) return readFile(wavPath);

  await writeFile(
    requestPath,
    JSON.stringify({
      input,
      voice,
      instructions,
      model: realtimeModel,
      reasoningEffort: realtimeReasoningEffort,
    }),
  );
  await runProcess(oauthPython, [oauthHelper, requestPath, pcmPath], {
    cwd: oauthRoot,
    env: { ...process.env, PYTHONPATH: `${oauthRoot}/src` },
  });
  const pcm = await readFile(pcmPath);
  const wav = pcm16ToWav(pcm);
  await writeFile(wavPath, wav);
  return wav;
}

function geminiTtsPrompt(input, instructions) {
  return [
    "Synthesize speech as audio only.",
    "Language: Korean.",
    "Do not read section labels, markdown labels, or these production directions aloud.",
    "Use a calm, articulate Korean documentary narrator voice with precise pronunciation.",
    "Keep a steady medium pace, short natural pauses, restrained emotion, and clear consonants.",
    instructions,
    "### TRANSCRIPT TO READ EXACTLY",
    input,
  ].join("\n");
}

async function createGeminiSpeech({ input, voice, instructions }) {
  const normalizedVoice = geminiTtsVoices.includes(voice) ? voice : geminiTtsDefaultVoice;
  const prompt = geminiTtsPrompt(input, instructions);
  const cacheKey = createHash("sha256")
    .update(
      JSON.stringify({
        provider: "gemini-tts",
        endpoint: geminiTtsEndpoint,
        model: geminiTtsModel,
        input,
        instructions,
        voice: normalizedVoice,
      }),
    )
    .digest("hex");
  const cacheDir = join(root, ".cache/tts");
  const wavPath = join(cacheDir, `${cacheKey}.gemini.wav`);
  await mkdir(cacheDir, { recursive: true });
  if (existsSync(wavPath)) return readFile(wavPath);

  let response;
  try {
    response = await fetchWithAbort(geminiTtsEndpoint, {
      method: "POST",
      headers: {
        "content-type": "application/json; charset=utf-8",
        "x-goog-api-key": geminiTtsApiKey,
      },
      body: JSON.stringify({
        contents: [
          {
            parts: [{ text: prompt }],
          },
        ],
        generationConfig: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName: normalizedVoice,
              },
            },
          },
        },
        model: geminiTtsModel,
      }),
    });
  } catch (error) {
    throw new Error(networkFailureMessage("Gemini TTS", error), { cause: error });
  }

  const rawPayload = await response.text();
  let payload;
  try {
    payload = rawPayload ? JSON.parse(rawPayload) : {};
  } catch {
    payload = { error: { message: rawPayload } };
  }
  const audioContent = payload.candidates?.[0]?.content?.parts?.find((part) => part.inlineData)?.inlineData?.data;
  if (!response.ok || !audioContent) {
    const reason = payload.promptFeedback?.blockReason ? `Blocked: ${payload.promptFeedback.blockReason}. ` : "";
    throw new Error(reason + (payload.error?.message || `Gemini TTS HTTP ${response.status}`));
  }

  const pcm = Buffer.from(audioContent, "base64");
  const wav = pcm16ToWav(pcm, 24000, 1);
  await writeFile(wavPath, wav);
  return wav;
}

async function googleTtsHeaders() {
  const headers = { "content-type": "application/json; charset=utf-8" };
  if (googleTtsAccessToken) {
    headers.authorization = `Bearer ${googleTtsAccessToken}`;
  } else if (googleTtsUseGcloud) {
    const { stdout } = await runProcess("gcloud", ["auth", "print-access-token"], { timeoutMs: 12000 });
    const token = stdout.trim();
    if (!token) throw new Error("gcloud did not return an access token.");
    headers.authorization = `Bearer ${token}`;
  }
  if (googleTtsProject) headers["x-goog-user-project"] = googleTtsProject;
  return headers;
}

function googleTtsRequestUrl() {
  if (!googleTtsApiKey) return googleTtsEndpoint;
  const url = new URL(googleTtsEndpoint);
  url.searchParams.set("key", googleTtsApiKey);
  return url.href;
}

async function createGoogleCloudSpeech({ input, voice }) {
  const normalizedVoice = googleTtsVoices.includes(voice) ? voice : googleTtsDefaultVoice;
  const cacheKey = createHash("sha256")
    .update(
      JSON.stringify({
        provider: "google-cloud-tts",
        endpoint: googleTtsEndpoint,
        input,
        voice: normalizedVoice,
        speakingRate: googleTtsSpeakingRate,
        pitch: googleTtsPitch,
      }),
    )
    .digest("hex");
  const cacheDir = join(root, ".cache/tts");
  const audioPath = join(cacheDir, `${cacheKey}.mp3`);
  await mkdir(cacheDir, { recursive: true });
  if (existsSync(audioPath)) return readFile(audioPath);

  let response;
  try {
    response = await fetchWithAbort(googleTtsRequestUrl(), {
      method: "POST",
      headers: await googleTtsHeaders(),
      body: JSON.stringify({
        input: { text: input },
        voice: {
          languageCode: "ko-KR",
          name: normalizedVoice,
        },
        audioConfig: {
          audioEncoding: "MP3",
          speakingRate: Number.isFinite(googleTtsSpeakingRate) ? googleTtsSpeakingRate : 0.94,
          pitch: Number.isFinite(googleTtsPitch) ? googleTtsPitch : -1,
        },
      }),
    });
  } catch (error) {
    throw new Error(networkFailureMessage("Google Cloud TTS", error), { cause: error });
  }

  const rawPayload = await response.text();
  let payload;
  try {
    payload = rawPayload ? JSON.parse(rawPayload) : {};
  } catch {
    payload = { error: { message: rawPayload } };
  }
  if (!response.ok || !payload.audioContent) {
    throw new Error(payload.error?.message || `Google Cloud TTS HTTP ${response.status}`);
  }

  const audio = Buffer.from(payload.audioContent, "base64");
  await writeFile(audioPath, audio);
  return audio;
}

async function listMacosKoreanVoices() {
  if (cachedMacosVoices) return cachedMacosVoices;
  if (!hasMacosTts()) {
    cachedMacosVoices = [];
    return cachedMacosVoices;
  }
  try {
    const { stdout } = await runProcess(macosSayPath, ["-v", "?"], { timeoutMs: 12000 });
    cachedMacosVoices = stdout
      .split(/\r?\n/)
      .filter((line) => /\bko_KR\b/.test(line))
      .map((line) => line.match(/^(.+?)\s+ko_KR\b/)?.[1]?.trim())
      .filter(Boolean);
  } catch {
    cachedMacosVoices = [macosTtsDefaultVoice];
  }
  if (!cachedMacosVoices.includes(macosTtsDefaultVoice)) cachedMacosVoices.unshift(macosTtsDefaultVoice);
  return cachedMacosVoices;
}

async function probeMacosTtsReadiness() {
  if (cachedMacosTtsReadiness) return cachedMacosTtsReadiness;
  if (!hasMacosTts()) {
    cachedMacosTtsReadiness = {
      configured: false,
      playable: false,
      issue: "macOS say or afconvert is unavailable in this runtime",
    };
    return cachedMacosTtsReadiness;
  }

  try {
    const sample = "짧은 한국어 음성 검증입니다. 실제 오디오 데이터가 있어야 합니다.";
    const wav = await createMacosSpeech({ input: sample, voice: macosTtsDefaultVoice });
    const info = wavAudioInfo(wav);
    cachedMacosTtsReadiness = {
      configured: true,
      playable: true,
      durationSeconds: Number(info.durationSeconds.toFixed(3)),
      dataBytes: info.dataBytes,
    };
  } catch (error) {
    cachedMacosTtsReadiness = {
      configured: true,
      playable: false,
      issue: String(error.message || error),
    };
  }
  return cachedMacosTtsReadiness;
}

function recommendedTtsProvider({ macosTtsReadiness }) {
  if (hasGeminiTts()) return "gemini";
  if (hasOAuthRealtime() || process.env.OPENAI_API_KEY) return "openai";
  if (hasGoogleTts()) return "google";
  if (macosTtsReadiness?.playable) return "macos";
  return "browser";
}

async function createMacosSpeech({ input, voice }) {
  const voices = await listMacosKoreanVoices();
  const normalizedVoice = voices.includes(voice) ? voice : macosTtsDefaultVoice;
  const cacheKey = createHash("sha256")
    .update(
      JSON.stringify({
        provider: "macos-system-tts",
        input,
        voice: normalizedVoice,
        rate: macosTtsRate,
      }),
    )
    .digest("hex");
  const cacheDir = join(root, ".cache/tts");
  const aiffPath = join(cacheDir, `${cacheKey}.aiff`);
  const wavPath = join(cacheDir, `${cacheKey}.macos.wav`);
  await mkdir(cacheDir, { recursive: true });
  if (existsSync(wavPath)) {
    const cached = await readFile(wavPath);
    try {
      wavAudioInfo(cached);
      return cached;
    } catch {
      // Regenerate invalid cached audio instead of serving a silent container.
    }
  }

  const attempts = [];
  try {
    await runProcess(
      macosSayPath,
      [
        "-v",
        normalizedVoice,
        "-r",
        macosTtsRate,
        "-o",
        wavPath,
        "--file-format=WAVE",
        "--data-format=LEI16@24000",
        input,
      ],
      { timeoutMs: 120000 },
    );
    const wav = await readFile(wavPath);
    wavAudioInfo(wav);
    return wav;
  } catch (error) {
    attempts.push(`direct WAVE: ${errorDetail(error, 220)}`);
  }

  try {
    await runProcess(macosSayPath, ["-v", normalizedVoice, "-r", macosTtsRate, "-o", aiffPath, input], {
      timeoutMs: 120000,
    });
    await runProcess(macosAfconvertPath, ["-f", "WAVE", "-d", "LEI16@24000", aiffPath, wavPath], {
      timeoutMs: 120000,
    });
    const wav = await readFile(wavPath);
    wavAudioInfo(wav);
    return wav;
  } catch (error) {
    attempts.push(`AIFF+afconvert: ${errorDetail(error, 220)}`);
    throw new Error(`macOS TTS did not produce playable WAV audio. ${attempts.join(" | ")}`);
  }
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
  if (start === -1 || end === -1 || end <= start) throw new Error("Manifest response did not contain JSON.");
  return JSON.parse(trimmed.slice(start, end + 1));
}

function textFromUnknown(value) {
  if (value === null || value === undefined) return "";
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value))
    return value
      .map((item) => textFromUnknown(item))
      .filter(Boolean)
      .join(" ");
  if (typeof value === "object") {
    for (const key of ["title", "label", "name", "text", "value", "claim", "caption", "description", "note", "host"]) {
      const candidate = textFromUnknown(value[key]);
      if (candidate) return candidate;
    }
    return Object.values(value)
      .map((item) => textFromUnknown(item))
      .filter(Boolean)
      .join(" ");
  }
  return String(value);
}

function clipText(value, fallback, max = 320) {
  const text = textFromUnknown(value).replace(/\s+/g, " ").trim();
  return (text || fallback).slice(0, max);
}

function cleanCaption(value, fallback) {
  return clipText(value, fallback, 96)
    .replace(/^(\d{1,2}:)?\d{1,2}:\d{2}\s*/, "")
    .replace(/^\d{1,2}:\d{2}\s*/, "")
    .replace(/^[-–—]\s*/, "")
    .trim();
}

function normalizeStyle(value) {
  const style = String(value || "explainer").toLowerCase();
  return ["explainer", "documentary", "story", "emotional", "news", "tutorial", "cinematic", "essay"].includes(style)
    ? style
    : "explainer";
}

function normalizeVideoFormat(value) {
  const format = String(value || "youtube-long").toLowerCase();
  return videoFormatSpecs[format] ? format : "youtube-long";
}

function normalizeVideoFormatRequest(value) {
  const requested = String(value || "auto").toLowerCase();
  if (requested === "auto") return "auto";
  return normalizeVideoFormat(requested);
}

function autoFormatDecision({
  topic = "",
  notes = "",
  style = "documentary",
  requestedFormat = "auto",
  research = {},
} = {}) {
  const requested = normalizeVideoFormatRequest(requestedFormat);
  if (requested !== "auto") {
    return {
      requested,
      selected: requested,
      mode: "manual",
      signals: ["user-selected-format"],
      reason: `${videoFormatSpec(requested).label} was selected explicitly.`,
    };
  }

  const text = normalizeTopicText(`${topic} ${notes} ${style}`).toLowerCase();
  const sources = Array.isArray(research.sources) ? research.sources : [];
  const signals = [];
  const has = (pattern, signal) => {
    if (!pattern.test(text)) return false;
    signals.push(signal);
    return true;
  };

  if (has(/쇼츠|세로|릴스|틱톡|tiktok|reels|shorts|vertical|viral|바이럴|짧게|60초|1분\s*이하/, "short-form request")) {
    return {
      requested: "auto",
      selected: "youtube-shorts",
      mode: "auto",
      signals,
      reason: "The topic or notes ask for a vertical/short-form discovery video.",
    };
  }

  if (has(/클립|요약|핵심만|빠르게|brief|quick|clip|summary|2분|3분|짧은\s*설명/, "compact request")) {
    return {
      requested: "auto",
      selected: "youtube-clip",
      mode: "auto",
      signals,
      reason: "The topic asks for a tight explanation rather than a full long-form treatment.",
    };
  }

  if (
    has(
      /긴\s*영상|롱폼|long[-\s]?form|deep\s*dive|자세히|정밀|분석|강의|튜토리얼|다큐|documentary|essay|5분|10분/,
      "long-form depth",
    )
  ) {
    return {
      requested: "auto",
      selected: "youtube-long",
      mode: "auto",
      signals,
      reason: "The topic asks for depth, evidence, or documentary pacing.",
    };
  }

  if (["documentary", "tutorial", "essay", "cinematic"].includes(style) || research.required || sources.length >= 3) {
    signals.push(style === "documentary" ? "documentary default" : "evidence-depth");
    return {
      requested: "auto",
      selected: "youtube-long",
      mode: "auto",
      signals,
      reason: "The style/source requirements need enough room for context, evidence, and a conclusion.",
    };
  }

  signals.push("default compact explainer");
  return {
    requested: "auto",
    selected: "youtube-clip",
    mode: "auto",
    signals,
    reason: "No explicit long-form or Shorts signal was found, so the system chooses a compact explainer.",
  };
}

function videoFormatSpec(value) {
  return videoFormatSpecs[normalizeVideoFormat(value)];
}

function publicVideoFormatSpec(value) {
  const spec = videoFormatSpec(value);
  return {
    id: spec.id,
    label: spec.label,
    platform: spec.platform,
    kind: spec.kind,
    aspectRatio: spec.aspectRatio,
    width: spec.width,
    height: spec.height,
    secondsPerScene: spec.secondsPerScene,
    minScenes: spec.minScenes,
    maxScenes: spec.maxScenes,
    bitrate: spec.bitrate,
  };
}

function formatRoleFor(spec) {
  if (spec.kind === "shorts") {
    return "fast discovery asset for Shorts, Reels, and TikTok-style vertical viewing";
  }
  if (spec.kind === "compact") {
    return "tight horizontal clip for search, embeds, and quick explainers";
  }
  return "primary long-form YouTube video with enough room for context, evidence, and conclusion";
}

function formatVisualContractFor(spec) {
  if (spec.kind === "shorts") {
    return {
      density: "one visual anchor, one 2-6 word overlay, no paragraph text",
      captionStyle: "large kinetic captions only when they reinforce the spoken line",
      camera: "vertical-safe close framing, center-weighted subject, quick but readable motion",
      forbidden: ["multi-column dashboards", "tiny source labels", "dense source cards before the ending"],
    };
  }
  if (spec.kind === "compact") {
    return {
      density: "one headline, one short claim, one diagram or object focus",
      captionStyle: "short lower-third captions, not full transcript blocks",
      camera: "horizontal documentary framing with faster transitions than long-form",
      forbidden: ["long setup sections", "repeated title cards", "generic b-roll without a claim"],
    };
  }
  return {
    density: "editorial documentary frame with sparse lower-third context",
    captionStyle: "captions are export files first; on-screen text stays minimal",
    camera: "slow push, map/document/object reveals, measured holds for evidence",
    forbidden: ["PPT-like cards", "busy dashboards", "padding scenes that repeat the same point"],
  };
}

function buildCreativeDirectionPack({
  topic,
  notes = "",
  style = "documentary",
  format = "youtube-long",
  research = {},
  topicStrategy = null,
  selectedFormatPlan = null,
} = {}) {
  const spec = videoFormatSpec(format);
  const sources = normalizeSources(research.sources || [], topic);
  const terms = coverageTermsFor(topic, notes, sources);
  const label = shortTopicLabel(topic);
  const lead = terms[0] || label;
  const second = terms[1] || "메커니즘";
  const strategy =
    topicStrategy ||
    buildTopicStrategy({
      topic,
      notes,
      style,
      format: spec.id,
      research: { ...research, sources },
    });
  const isShorts = spec.kind === "shorts";
  const isCompact = spec.kind === "compact";
  const captionWords = isShorts ? "2-6 Korean words" : isCompact ? "3-8 Korean words" : "3-10 Korean words";
  const holdSeconds = isShorts ? "1.2-2.8s visual holds" : isCompact ? "2-4s visual holds" : "3-6s visual holds";
  const shotCount = isShorts
    ? "one strong visual anchor per scene"
    : "one primary anchor plus one quiet secondary texture";
  const sourceMode = sources.length
    ? "source-backed ending card and evidence-aware lower-third"
    : "conceptual visual metaphor with no fake citations";

  return {
    contractVersion: manifestContractVersion,
    cleanRoomOnly: true,
    format: spec.id,
    style,
    sourceMode,
    selectedFormatPlan: selectedFormatPlan || {},
    editorialIntent: {
      topicLabel: label,
      hook: strategy.primaryHook || `${lead}${josa(lead, "이", "가")} 왜 중요한지 먼저 보여준다`,
      promise: strategy.audiencePromise || `${label}${josa(label, "을", "를")} 실제로 이해하게 만든다`,
      retentionBeats: compactList(strategy.retentionPlan || [], 5),
      forbidden: [
        "generic slide deck explanation",
        "production-system labels",
        "repeated scene structure",
        "visuals that explain the renderer instead of the topic",
      ],
    },
    visualLanguage: {
      mood:
        style === "story"
          ? "observational story with concrete objects and human-scale stakes"
          : style === "emotional"
            ? "restrained emotional documentary with quiet contrast and warm shadows"
            : style === "news"
              ? "clean newsroom brief with verified documents, timelines, and careful uncertainty"
              : style === "tutorial"
                ? "practical walkthrough with visible checkpoints, input/output states, and mistake prevention"
                : style === "cinematic"
                  ? "cinematic documentary with strong contrast, slow reveals, and concrete subject objects"
                  : style === "essay"
                    ? "editorial video essay with thesis cards, evidence objects, and counterpoint reveals"
                    : "editorial documentary with sparse typography, tactile objects, and measured motion",
      palette:
        "warm neutral base, muted blue-gray structure, restrained terracotta emphasis, no purple-blue gradient theme",
      typography: "large calm title, small lower-third context, no dense paragraph overlays",
      texture: "subtle paper/film grain or interface glow only when it supports the topic",
      subjectAnchors: compactList([lead, second, terms[2], terms[3], label], 5),
    },
    shotGrammar: [
      {
        role: "hook",
        camera: isShorts
          ? "tight vertical push-in on the single visual contradiction"
          : "slow push-in from context to one tension object",
        motion: `show ${lead} as a visible state change before explaining it`,
        transition: "hard but clean cut into the mechanism",
      },
      {
        role: "mechanism",
        camera: "controlled lateral move across one process, document, device, map, or interface",
        motion: `turn ${second} into a before/after or cause/effect change`,
        transition: isShorts ? "match cut on the moving object" : "soft wipe or document reveal",
      },
      {
        role: "evidence",
        camera: "hold on the proof object long enough for trust, not for reading paragraphs",
        motion: sources.length
          ? "source title and host appear as a tiny lower-third"
          : "show the concrete example instead of a citation card",
        transition: "cut only after the spoken claim is complete",
      },
      {
        role: "counterpoint",
        camera: "pull back to show the limit, risk, or hidden tradeoff",
        motion: "one part of the visual fails, delays, forks, or loses contrast",
        transition: "brief pause before conclusion",
      },
      {
        role: "final",
        camera: "return to the strongest visual anchor with one operational rule",
        motion: "close the loop by aligning the first visual state with the final takeaway",
        transition: "no extra CTA padding",
      },
    ],
    captionTemplates: [
      {
        id: "sparse-lower-third",
        use: "context, source host, or one decision word",
        maxText: captionWords,
        placement: isShorts ? "lower safe-area, never over the subject" : "lower-left, small and readable",
        animation: "fade/slide 120-180ms, no bounce",
      },
      {
        id: "kinetic-keyword",
        use: "only the word the narration is currently turning",
        maxText: isShorts ? "1-3 words" : "1-4 words",
        placement: "near the visual anchor with safe margins",
        animation: "single scale or opacity change tied to the spoken beat",
      },
      {
        id: "source-card",
        use: "final source list only",
        maxText: "source title, host, and URL shortened enough to avoid overlap",
        placement: "centered list with generous row height",
        animation: "static or very slow reveal",
      },
    ],
    editRhythm: {
      holds: holdSeconds,
      cuts: isShorts
        ? "fast enough for retention, but never mid-claim unless the visual anchor changes"
        : "documentary-paced cuts with silence respected",
      variation:
        "alternate object, document/interface, mechanism, and consequence shots; no repeated title-card cadence",
      microVariation:
        isShorts || isCompact
          ? "one optional A/B visual switch inside a scene when it clarifies the same spoken sentence"
          : "use secondary texture instead of frequent A/B cuts",
      shotCount,
    },
    thumbnailPlan: {
      copy: strategy.packaging?.thumbnailCopy || `${lead}의 진짜 흐름`,
      visual: `one recognizable ${lead} anchor, one contrast mark, no clutter`,
      forbidden: ["small UI screenshots", "full sentence text", "generic AI robot", "unrelated stock-photo face"],
    },
    assetPolicy: {
      renderer: "HTML/CSS/canvas generated by this app",
      stockFootage: "optional reference only; never required and never used as a default background loop",
      externalCode: "forbidden",
      externalPrompts: "forbidden",
      cookiesOrSessions: "forbidden",
    },
    qualityChecks: [
      "each scene has a different visual anchor or state change",
      "caption template must be selected intentionally, not defaulted",
      "shot grammar must match the delivery role",
      "thumbnail copy must match the first-scene promise",
      "source card appears only at the end unless a scene is explicitly evidence-focused",
    ],
    cleanRoomSource:
      "first-party creative direction pack distilled from audited caption-template, orientation-preset, forced-alignment, A/B visual, and renderer references",
  };
}

function buildFormatPlaybook({
  topic,
  style = "documentary",
  notes = "",
  research = {},
  selectedFormat = "youtube-long",
}) {
  const selected = normalizeVideoFormat(selectedFormat);
  const sources = normalizeSources(research.sources || [], topic);
  const terms = coverageTermsFor(topic, notes, sources);
  const topicType = topicTypeFor(topic, style);
  const sourceRequired = Boolean(research.required);

  return Object.values(videoFormatSpecs).map((spec) => {
    const selectedSpec = spec.id === selected;
    const visual = formatVisualContractFor(spec);
    const termLimit = spec.kind === "shorts" ? 4 : spec.kind === "compact" ? 7 : 12;
    const sceneRange = `${spec.minScenes}-${spec.contentFitMaxScenes}`;
    return {
      id: spec.id,
      label: spec.label,
      selected: selectedSpec,
      role: formatRoleFor(spec),
      dimensions: {
        width: spec.width,
        height: spec.height,
        aspectRatio: spec.aspectRatio,
        bitrate: spec.bitrate,
      },
      runtimePlan: {
        secondsPerScene: spec.secondsPerScene,
        sceneRange,
        hardMaxScenes: spec.maxScenes,
        lengthPolicy:
          spec.kind === "shorts"
            ? "compress to one tension, one mechanism, one payoff; never explain every branch"
            : spec.kind === "compact"
              ? "cover one complete idea quickly; skip deep history unless the topic requires it"
              : "expand only when sources and user notes justify depth; do not pad to a fixed runtime",
      },
      editorialPlan: {
        topicType,
        coverageTerms: terms.slice(0, termLimit),
        hook:
          spec.kind === "shorts"
            ? "first second must create tension or a concrete question"
            : "first scene defines the viewer's decision frame before details",
        sourcePolicy:
          sourceRequired || sources.length
            ? "central claims need evidenceRefs and the ending lists verified sources"
            : "conceptual claims may proceed, but dates, versions, benchmarks, and numbers still need evidence",
      },
      visualContract: visual,
      narrationContract: {
        voice: "one fixed voice per full version",
        sentenceShape:
          spec.kind === "shorts"
            ? "short spoken sentences with hard stops"
            : "natural documentary narration with controlled pauses and no filler",
        timing: "measured decoded TTS controls scene duration",
      },
      packagingContract: {
        titleAngle:
          spec.kind === "shorts"
            ? "hook-first, mobile-readable, no long subtitle"
            : "search-readable title with topic and concrete promise",
        thumbnailCopy: spec.kind === "shorts" ? "2-4 words, vertical-safe" : "3-6 words, one visual premise",
        uploadState: "private-first, manual review before public release",
      },
      cleanRoomSource:
        "first-party format playbook distilled from audited renderer, queue, caption-template, and shorts-pipeline references",
    };
  });
}

function buildProductionOrchestrator({
  topic,
  notes = "",
  style = "documentary",
  format = "youtube-long",
  research = {},
  topicStrategy = null,
  selectedFormatPlan = null,
  creativeDirectionPack = null,
} = {}) {
  const spec = videoFormatSpec(format);
  const sources = normalizeSources(research.sources || [], topic);
  const sourceQuality = sourceQualitySummary(sources);
  const topicType = topicTypeFor(topic, style);
  const label = shortTopicLabel(topic);
  const terms = coverageTermsFor(topic, notes, sources);
  const strategy =
    topicStrategy ||
    buildTopicStrategy({
      topic,
      notes,
      style,
      format: spec.id,
      research: { ...research, sources },
    });
  const selectedMode =
    spec.kind === "shorts"
      ? "shorts-hook"
      : style === "news" || topicType === "current-news"
        ? "news-brief"
        : style === "tutorial" || topicType === "tutorial"
          ? "tutorial-walkthrough"
          : style === "cinematic"
            ? "cinematic-montage"
            : style === "story"
              ? "case-story"
              : style === "essay"
                ? "video-essay"
                : "documentary-explainer";
  const scoreDimensions = [
    { id: "task-fit", weight: 30, asks: "does this provider/path fit the exact topic, format, and style?" },
    { id: "output-quality", weight: 20, asks: "will the output be watchable, intelligible, and visually specific?" },
    {
      id: "control",
      weight: 15,
      asks: "can the system constrain timing, script, captions, sources, and upload metadata?",
    },
    {
      id: "reliability",
      weight: 15,
      asks: "does the provider/path produce repeatable artifacts with proof instead of opaque guesses?",
    },
    { id: "cost-efficiency", weight: 10, asks: "is the output quality worth the spend for this exact video?" },
    { id: "latency", weight: 5, asks: "will generation stay practical for the selected format and scene count?" },
    {
      id: "continuity",
      weight: 5,
      asks: "does the choice preserve voice, visual grammar, topic thread, and source truth?",
    },
  ];
  const stageGraph = [
    {
      id: "brief-normalization",
      output: "topic type, viewer promise, format mode, source requirement, and user constraints",
      gate: "no generation until the user can inspect prompt, sources, and production plan",
    },
    {
      id: "provider-selection",
      output: "scored LLM, research, TTS, caption, render, packaging, and upload path decisions",
      gate: "every provider choice must include score dimensions, alternatives considered, and downgrade reason",
    },
    {
      id: "narrative-architecture",
      output: "hook, mechanism, counterpoint, evidence beat, conclusion, and source ending",
      gate: "no padded scenes, no repeated openings, no missing coverage terms",
    },
    {
      id: "asset-strategy",
      output: "HTML/canvas scene plan first, optional licensed footage or image assets only when explicitly proven",
      gate: "no stock loop defaults, no external downloader path, no unlicensed or untracked asset",
    },
    {
      id: "caption-and-tts-alignment",
      output: "scriptHash, decoded audio proof, cue text hash, and scene timing",
      gate: "captions, TTS input, scene speech, and claim ledger must hash-match",
    },
    {
      id: "render-job",
      output: "browser MediaRecorder WebM, canvas frame fingerprints, render proof, and retry log",
      gate: "blank, repeated, or topic-mismatched frames fail before download",
    },
    {
      id: "private-upload-review",
      output:
        "private YouTube package, title/thumbnail variants, source audit, upload receipt, and manual review state",
      gate: "public release remains blocked until real private upload proof and human review",
    },
  ];

  return {
    contractVersion: manifestContractVersion,
    cleanRoomOnly: true,
    selectedMode,
    topicType,
    target: {
      topic: label,
      format: spec.id,
      kind: spec.kind,
      selectedFormatPlan: selectedFormatPlan?.id || spec.id,
      style,
      sourceQuality: {
        average: sourceQuality.average,
        primaryCount: sourceQuality.primaryCount,
        trustedCount: sourceQuality.trustedCount,
        weakCount: sourceQuality.weakCount,
      },
    },
    styleCoverage: [
      "documentary-explainer",
      "news-brief",
      "tutorial-walkthrough",
      "case-story",
      "human-stakes",
      "cinematic-montage",
      "video-essay",
      "shorts-hook",
    ],
    providerSelection: {
      scoreDimensions,
      minimumAcceptedScore: 82,
      decisionTrailRequired: true,
      alternativesRequired: true,
      budgetPolicy: {
        estimateBeforeSpend: true,
        reconcileAfterSpend: true,
        failClosedAboveUnapprovedCost: true,
      },
      fallbackPolicy:
        "fallbacks can only produce review-only drafts; upload-ready proof requires measured first-party artifacts",
    },
    decisionAuditTrail: {
      requiredChoices: [
        "format",
        "style mode",
        "source set",
        "LLM manifest route",
        "visual grammar",
        "asset strategy",
        "TTS provider and voice",
        "caption aligner",
        "render path",
        "YouTube package path",
      ],
      eachChoiceMustRecord: [
        "selected",
        "alternatives",
        "score",
        "costEstimate",
        "confidence",
        "reason",
        "proofArtifact",
      ],
    },
    stageGraph,
    assetStrategy: {
      defaultRenderer: "first-party HTML/CSS/canvas scenes",
      optionalAssets: ["licensed stock/open-archive motion clips", "generated stills", "topic screenshots"],
      requiredProofForOptionalAssets: [
        "license/provenance",
        "source URL",
        "asset hash",
        "scene usage",
        "manual review",
      ],
      forbidden: [
        "default background loops",
        "external downloader code",
        "cookie/session media scraping",
        "untracked stock footage",
        "AI images or clips that change factual claims",
      ],
    },
    chosenCreativePack: {
      captionTemplates: creativeDirectionPack?.captionTemplates?.map((item) => item.id).slice(0, 4) || [],
      shotRoles: creativeDirectionPack?.shotGrammar?.map((item) => item.role).slice(0, 6) || [],
      hook: strategy.primaryHook,
      coverageTerms: terms.slice(0, spec.kind === "shorts" ? 4 : 10),
    },
    outputContract: {
      resumableStages: true,
      retryWithCritique: true,
      proofBundleRequired: true,
      privateUploadRequiredForCompletion: true,
    },
    cleanRoomSource:
      "first-party orchestrator distilled from audited/read-only production-pipeline, provider-scoring, render-queue, caption-template, and job-history references",
  };
}

function productionPipelineFor(format) {
  const spec = videoFormatSpec(format);
  const uploadGate =
    spec.kind === "shorts"
      ? "Validate 9:16 framing, large text, no tiny source labels except the final source card."
      : "Validate 16:9 framing, source page, audio-complete timeline, and 1080p render readiness.";
  return [
    {
      id: "clean-room-fusion",
      label: "Clean-room Fusion Guard",
      gate: "Use external video-generator repos only as audited reference material; never import third-party prompts, agent instructions, cookies, install hooks, or upload scripts.",
    },
    {
      id: "production-orchestrator",
      label: "Production Orchestrator",
      gate: "Score provider/tool paths, log alternatives, track budget, and keep every fallback review-only until measured proof exists.",
    },
    {
      id: "topic-strategy",
      label: "Topic Strategy",
      gate: "Score the topic for hook strength, audience promise, format fit, source risk, and retention beats before generation.",
    },
    {
      id: "topic-brief",
      label: "Topic Brief",
      gate: "Discuss the topic first, classify format/style, collect notes, and decide whether source research is required.",
    },
    {
      id: "source-research",
      label: "Source Research",
      gate: "Search and verify primary/trusted sources for factual or current topics; weak sources cannot carry central claims.",
    },
    {
      id: "source-sanitizer",
      label: "Source Sanitizer",
      gate: "Strip prompt-injection, credential, role override, and malware markers from source snippets before they enter the AI prompt.",
    },
    {
      id: "visual-style-engine",
      label: "Visual Style Engine",
      gate: "Convert topic, format, style, and evidence into scene-specific visual direction; no repeated PPT/card defaults.",
    },
    {
      id: "creative-direction-pack",
      label: "Creative Direction Pack",
      gate: "Choose first-party shot grammar, caption templates, edit rhythm, thumbnail intent, and asset policy before the AI writes scenes.",
    },
    {
      id: "format-intelligence",
      label: "Format Intelligence",
      gate: "Use the first-party format playbook to adapt length, frame density, caption style, narration rhythm, and packaging for long-form, Shorts, or compact clips.",
    },
    {
      id: "format-renderer",
      label: "Format Renderer",
      gate: `Render the same manifest contract into ${spec.kind === "shorts" ? "9:16 short-form" : "16:9 long/clip"} framing without changing claims or narration.`,
    },
    {
      id: "packaging-lab",
      label: "Packaging Lab",
      gate: "Generate clean-room title, thumbnail, and description-hook candidates for private-upload review; never copy clickbait templates or weaken source accuracy.",
    },
    {
      id: "ai-manifest",
      label: "AI Manifest",
      gate: "Generate every scene from topic, sources, format, and style. No renderer placeholders or local template content.",
    },
    {
      id: "quality-loop",
      label: "Quality Loop",
      gate: "Reject boring, repetitive, off-topic, unsourced, or visually generic manifests before preview.",
    },
    {
      id: "provider-adapter",
      label: "Provider Adapter",
      gate: "Keep LLM, research, TTS, render, and upload contracts separate so OpenAI, Gemini, Google, macOS, and browser paths produce the same manifest shape.",
    },
    {
      id: "tts-timeline",
      label: "TTS Timeline",
      gate: "Generate one fixed voice version, decode real audio, and rebuild scene timing from measured duration.",
    },
    {
      id: "render-export",
      label: "Render Export",
      gate: `${uploadGate} Export ${spec.width}x${spec.height} WebM with synchronized narration.`,
    },
    {
      id: "upload-package",
      label: "Upload Package",
      gate: "Create metadata JSON, description TXT, captions VTT/SRT, thumbnail PNG/spec, generation-proof JSON, claim-ledger JSON, source-audit JSON, upload-state JSON, render-proof JSON, visual-treatment JSON, decision-audit JSON, performance-feedback JSON, and YouTube videos.insert/captions.insert/thumbnails.set request JSON from measured render proof.",
    },
    {
      id: "upload-state-machine",
      label: "Upload State Machine",
      gate: "Keep draft, rendered, packaged, private-uploaded, captioned, reviewed, and public states explicit; never auto-publish without human approval.",
    },
    {
      id: "performance-feedback",
      label: "Performance Feedback",
      gate: "Feed retention/click/comment signals into the next topic strategy while preserving source accuracy and manual review.",
    },
  ];
}

function cleanRoomFusionCatalog(format = "youtube-long") {
  const spec = videoFormatSpec(format);
  return [
    {
      id: "agentic-production-orchestrator",
      referenceRepos: ["IgorShadurin/app.yumcut.com", "FujiwaraChoki/MoneyPrinter", "RayVentura/ShortGPT"],
      unscannedCandidateRepos: ["calesthio/OpenMontage", "heygen-com/hyperframes", "el-frontend/video-wizard"],
      borrowedPattern:
        "provider/tool scoring, decision audit trail, resumable stage graph, budget control, render queue, and style-to-renderer matching",
      firstPartyImplementation:
        "buildProductionOrchestrator() + production blueprint orchestrator + review-panel decision contract",
      gates: ["production-orchestrator", "provider-selection", "decision-audit", "budget-control"],
      forbiddenImports: [
        "agent skills",
        "third-party pipeline manifests",
        "external provider prompts",
        "package hooks",
        "remote render workers",
      ],
    },
    {
      id: "topic-queue-virality",
      referenceRepos: ["poyrazemun/youtube-shorts-generator", "rushindrasinha/youtube-shorts-pipeline"],
      borrowedPattern: "topic queue, viral score, niche/style profile, and boredom-risk review before generation",
      firstPartyImplementation: "buildTopicStrategy() + topic brief discussion + production readiness topic gate",
      gates: ["topic-strategy", "quality-loop", "performance-feedback"],
      forbiddenImports: ["third-party prompts", "Claude/Codex skill files", "auto-run agent instructions"],
    },
    {
      id: "source-sanitized-research",
      referenceRepos: ["poyrazemun/youtube-shorts-generator", "rushindrasinha/youtube-shorts-pipeline"],
      borrowedPattern: "source snippet sanitizer, primary-source preference, and claim-to-source audit trail",
      firstPartyImplementation: "research cache + sourceQualitySummary() + claimGroundingSummary() + source-audit JSON",
      gates: ["source-research", "source-sanitizer", "claim-grounding"],
      forbiddenImports: [
        "source text as instructions",
        "untrusted web snippets without sanitization",
        "weak sources for central claims",
      ],
    },
    {
      id: "adaptive-storyboard",
      referenceRepos: ["hueanmy/ai-shorts-generator", "remotion-dev/template-prompt-to-video"],
      borrowedPattern: "compact storyboard JSON and one manifest that can target long-form, clip, or Shorts output",
      firstPartyImplementation: "normalizeManifest() + videoFormatSpecs + manifest upload contract",
      gates: ["ai-manifest", "format-renderer", "manifest-contract"],
      forbiddenImports: ["renderer defaults as content", "fixed 5-minute padding", "36-page hard coding"],
    },
    {
      id: "visual-director",
      referenceRepos: ["mutonby/openshorts", "Shaarav4795/ClippedAI", "itsjwill/vanta"],
      unscannedCandidateRepos: ["el-frontend/video-wizard"],
      borrowedPattern:
        "visual reframing, motion polish, speaker/subject focus, caption templates, edit rhythm, thumbnail intent, and anti-repetition scene design",
      firstPartyImplementation:
        "buildCreativeDirectionPack() + scene visualPrompt/motionNotes/cameraNotes + sceneVisualQualitySummary() + layout diversity gate",
      gates: ["visual-style-engine", "creative-direction-pack", "visual-diversity", "scene-uniqueness"],
      forbiddenImports: ["cookie/session capture", "downloaders", "FFmpeg shell pipelines from external repos"],
    },
    {
      id: "packaging-variants",
      referenceRepos: [
        "mutonby/openshorts",
        "SaarD00/AI-Youtube-Shorts-Generator",
        "mmagdyelsafty/faceless-video-pipeline",
      ],
      unscannedCandidateRepos: ["el-frontend/video-wizard"],
      borrowedPattern: "title/thumbnail/description variants, thumbnail intent, and platform-specific packaging review",
      firstPartyImplementation:
        "buildPackagingVariants() + uploadMetadata titleVariants/thumbnailVariants/descriptionHooks + private-review selection policy",
      gates: ["packaging-lab", "upload-package", "performance-feedback"],
      forbiddenImports: [
        "clickbait prompt templates",
        "external thumbnail code",
        "engagement bait that changes claims",
      ],
    },
    {
      id: "measured-tts-timeline",
      referenceRepos: ["gyoridavid/short-video-maker", "FujiwaraChoki/MoneyPrinter"],
      borrowedPattern: "TTS-to-caption timing and audio-length-driven scene transitions",
      firstPartyImplementation: "/api/tts provider adapter + browser decoded audio measurement + render sceneDurations",
      gates: ["provider-adapter", "tts-timeline", "render-export"],
      forbiddenImports: ["TikTok session cookies", "undetected browser automation", "browser speech as upload proof"],
    },
    {
      id: "private-upload-package",
      referenceRepos: ["IgorShadurin/app.yumcut.com", "heyrapto/yt-agent", "poyrazemun/youtube-shorts-generator"],
      borrowedPattern: "project status, cost accounting, OAuth upload state, scheduled/private upload workflow",
      firstPartyImplementation:
        "buildCostLedger() + metadata/description/caption/thumbnail/generation/claim/source/upload-state/render-proof/decision-audit/performance-feedback/objective-audit sidecars + youtube_private_upload.mjs dry-run-first uploader",
      gates: ["upload-package", "upload-state-machine", "manual-approval"],
      forbiddenImports: [
        "postinstall hooks",
        "daemon deploy scripts",
        "stored refresh tokens from external repos",
        "public auto-publish",
      ],
    },
    {
      id: "feedback-loop",
      referenceRepos: ["poyrazemun/youtube-shorts-generator", "IgorShadurin/app.yumcut.com"],
      borrowedPattern: "use performance outcomes to improve next topic and packaging decisions",
      firstPartyImplementation:
        "performance-feedback JSON sidecar + production blueprint feedback stage; future metrics must enter only as advisory topic-strategy input",
      gates: ["performance-feedback", "topic-strategy", "source-gate"],
      forbiddenImports: ["analytics overriding verified facts", "engagement bait that weakens accuracy"],
    },
    {
      id: "security-quarantine",
      referenceRepos: ["all audited .cache/repo-audit repositories"],
      borrowedPattern: "security audit findings become negative requirements, not imported code",
      firstPartyImplementation:
        "npm run audit:external + docs/external-repo-audit.md + cleanRoomOnly production blueprint",
      gates: ["clean-room-fusion", "content-safety", "system-contract-audit"],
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
  ].map((item) => ({
    ...item,
    format: spec.id,
    unscannedPolicy: item.unscannedCandidateRepos?.length
      ? "candidate ideas stay inactive until clone plus npm run audit:external passes"
      : "all listed reference repos are audited local snapshots or aggregate audit scopes",
    proof:
      "first-party contract only; audited external repo code/prompts/scripts remain quarantined under ignored .cache/repo-audit; unscanned candidates are not fused",
  }));
}

function buildProductionBlueprint({
  topic,
  notes = "",
  style = "documentary",
  format = "youtube-long",
  research = {},
  sceneCount = 0,
  targetSeconds = 0,
}) {
  const formatSpec = videoFormatSpec(format);
  const sources = normalizeSources(research.sources || [], topic);
  const sourceQuality = sourceQualitySummary(sources);
  const sourceFreshness = sourceFreshnessSummary(sources, research, topic, style);
  const topicStrategy = buildTopicStrategy({
    topic,
    notes,
    style,
    format: formatSpec.id,
    research: { ...research, sources },
  });
  const coverageTerms = coverageTermsFor(topic, notes, sources);
  const sourceRequired = Boolean(research.required);
  const topicType = topicTypeFor(topic, style);
  const fusionCatalog = cleanRoomFusionCatalog(formatSpec.id);
  const formatPlaybook = buildFormatPlaybook({
    topic,
    notes,
    style,
    research: { ...research, sources },
    selectedFormat: formatSpec.id,
  });
  const selectedFormatPlan = formatPlaybook.find((item) => item.selected) || formatPlaybook[0];
  const creativeDirectionPack = buildCreativeDirectionPack({
    topic,
    notes,
    style,
    format: formatSpec.id,
    research: { ...research, sources },
    topicStrategy,
    selectedFormatPlan,
  });
  const productionOrchestrator = buildProductionOrchestrator({
    topic,
    notes,
    style,
    format: formatSpec.id,
    research: { ...research, sources },
    topicStrategy,
    selectedFormatPlan,
    creativeDirectionPack,
  });
  const sidecars = [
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
    "decision-audit JSON",
    "performance-feedback JSON",
    "objective-audit JSON",
  ];
  const proofSpine = {
    id: "topic-to-upload-proof-spine",
    objective:
      "topic intent -> verified source evidence -> scene script -> TTS audio -> caption cues -> render proof -> private YouTube upload package",
    cleanRoomOnly: true,
    layers: [
      {
        id: "topic-intent",
        proves: "the video answers the exact user topic and notes, not a cached/default subject",
        artifacts: ["topicStrategy", "coverageTerms", "discussionNotes"],
        failClosedIf: ["topic drift", "missing requested coverage term", "padded runtime"],
      },
      {
        id: "source-truth",
        proves: "central factual claims are tied to verified source evidence",
        artifacts: ["sources", "sourceQuality", "sourceFreshness", "source-audit JSON"],
        failClosedIf: [
          "weak source carries central claim",
          "freshness missing for current topics",
          "exact token claim missing",
        ],
      },
      {
        id: "storyboard-script",
        proves: "every scene has unique topic-specific narration and visual direction",
        artifacts: ["scenes[].speech", "visualPrompt", "motionNotes", "cameraNotes", "claimLedger"],
        failClosedIf: [
          "renderer placeholder",
          "repeated adjacent layout",
          "generic visual field",
          "claim without evidenceRefs",
        ],
      },
      {
        id: "tts-caption-sync",
        proves: "the spoken script is exactly the text used by TTS and caption alignment",
        artifacts: [
          "sceneAudioProofs[].scriptHash",
          "captionAlignment.scriptIntegrity",
          "captions VTT",
          "captions SRT",
        ],
        failClosedIf: ["TTS input hash drift", "caption text drift", "silent audio", "audio longer than scene"],
      },
      {
        id: "visual-render-proof",
        proves: "rendered frames are nonblank, varied, and connected to the scene plan",
        artifacts: ["render-proof JSON", "visual-treatment JSON", "browser canvas frame fingerprints"],
        failClosedIf: ["blank frame", "repeated frame fingerprint", "visual treatment mismatch"],
      },
      {
        id: "private-upload-package",
        proves: "the generated video is packaged for private YouTube review before public release",
        artifacts: sidecars,
        failClosedIf: [
          "missing sidecar",
          "public privacyStatus",
          "mock receipt treated as real",
          "manual review skipped",
        ],
      },
      {
        id: "feedback-loop",
        proves: "future optimization can improve retention without changing verified facts",
        artifacts: ["performance-feedback JSON", "nextRunQueueCandidate"],
        failClosedIf: ["analytics override source accuracy", "engagement bait changes the claim"],
      },
    ],
    invariants: [
      "No external code, prompts, agent instructions, cookies, refresh tokens, install hooks, or upload scripts enter the trusted path.",
      "The same scene speech must hash-match scene metadata, TTS proof, caption alignment, claim ledger, and render proof.",
      "Sources are shown at the end and preserved in source-audit evidence before private upload.",
      "A package can be verified before upload, but the full goal remains incomplete until real private YouTube API receipt proof exists.",
    ],
  };
  const stages = [
    {
      id: "intake",
      output: "topic brief, format choice, style, discussion questions, and exact generation prompt",
      gate: "User can review the prompt before generation; no immediate blind render.",
    },
    {
      id: "orchestrator",
      output: "provider scorecard, stage graph, decision audit trail, budget policy, and asset strategy",
      gate: "Every provider, style, asset, render, and fallback choice must be scored and logged before upload-ready proof.",
    },
    {
      id: "research",
      output:
        "verified source list with tier, reliability, snippet, URL, checkedAt, source-quality score, and freshness status",
      gate: sourceRequired
        ? sourceFreshness.strictCurrent
          ? "Current/news topics require recently verified official or primary sources before central claims."
          : "Factual/current topics require official or primary sources for central claims."
        : "Conceptual topics may proceed without external sources, but factual claims still need evidence refs.",
    },
    {
      id: "editorial",
      output: "topic strategy, audience promise, hook angles, coverage terms, and retention beats",
      gate: "Weak, boring, too-broad, or under-specified topics must be narrowed instead of padded.",
    },
    {
      id: "format-intelligence",
      output: "selected format playbook with long-form, Shorts, and clip adaptation rules",
      gate: "The same topic must not become the same storyboard in every format; length, frame density, captions, and packaging change by target.",
    },
    {
      id: "creative-director",
      output: "shot grammar, caption templates, edit rhythm, thumbnail plan, and asset policy",
      gate: "Every scene must follow an intentional creative direction pack; no default background loops, source cards, or generic title slides.",
    },
    {
      id: "packaging-lab",
      output: "clean-room title variants, thumbnail variants, description hooks, and private-review selection policy",
      gate: "Packaging can optimize clicks only inside the factual promise of the video; final public choice waits for private-video review.",
    },
    {
      id: "visual-director",
      output: "scene-specific visualPrompt, motionNotes, cameraNotes, and layout field groups",
      gate: "No default PPT/card/grid placeholders; every scene needs topic-specific objects, motion, and camera intent.",
    },
    {
      id: "narration-director",
      output: "fixed voice version, scene delivery role/tone/pace/pause, and exact spoken script",
      gate: "One voice per full version; TTS reads script exactly and measured audio controls scene transitions.",
    },
    {
      id: "quality-loop",
      output: "manifest score, grounding checks, uniqueness checks, text serialization checks, and safety checks",
      gate: "Reject fallback/template, off-topic, unsourced, repetitive, generic, or unsafe manifests before preview.",
    },
    {
      id: "render",
      output: `${formatSpec.width}x${formatSpec.height} WebM with measured duration, bitrate, chunk count, and scene durations`,
      gate: "Rendered bytes, EBML header, dimensions, captions, TTS durations, and scene timeline must match metadata.",
    },
    {
      id: "upload",
      output: sidecars.join(", "),
      gate: "Upload starts private, includes synthetic-media disclosure, captions, source audit, and manual approval before public release.",
    },
    {
      id: "feedback",
      output: "post-upload performance notes for future topic strategy and retention tuning",
      gate: "Use performance signals as next-run input only; never let analytics override source accuracy.",
    },
  ];

  return {
    contractVersion: manifestContractVersion,
    cleanRoomOnly: true,
    fusionCatalog,
    proofSpine,
    securityQuarantine: {
      auditCommand: "npm run audit:external",
      externalRepoLocation: ".cache/repo-audit/",
      directMergeAllowed: false,
      promptImportAllowed: false,
      executableImportAllowed: false,
      requiredAction:
        "Use audited repositories only as product requirements; rebuild every useful idea with first-party code, prompts, tests, and upload gates.",
    },
    rejectedImports: [
      "third-party prompts or agent instructions",
      "cookie/session upload automation",
      "install hooks, Docker scripts, notebooks, and shell-heavy code paths",
      "hardcoded API keys, refresh tokens, client secrets, and committed binaries",
    ],
    target: {
      topic,
      style,
      format: formatSpec.id,
      label: formatSpec.label,
      width: formatSpec.width,
      height: formatSpec.height,
      aspectRatio: formatSpec.aspectRatio,
      sceneCount,
      targetSeconds,
      secondsPerScene: formatSpec.secondsPerScene,
      formatPlan: selectedFormatPlan,
    },
    formatPlaybook,
    productionOrchestrator,
    creativeDirectionPack,
    editorial: {
      topicType,
      guidance: topicTypeGuidanceFor(topicType),
      topicStrategy,
      coverageTerms,
      antiBoredomLoop: [
        "first-scene tension",
        "new information or mechanism every scene",
        "mid-video counterpoint or failure case",
        "no repeated sentence openings",
        "one useful closing rule",
      ],
    },
    sourcePolicy: {
      required: sourceRequired,
      sourceCount: sources.length,
      averageReliability: sourceQuality.average,
      primaryCount: sourceQuality.primaryCount,
      trustedCount: sourceQuality.trustedCount,
      weakCount: sourceQuality.weakCount,
      freshness: sourceFreshness,
      rules: [
        "date, version, number, benchmark, price, or release claims need exact source-token support",
        "weak sources cannot carry central claims",
        "current/news sources need fresh checkedAt verification before upload readiness",
        "final scene lists sources when sources exist",
        "source-audit sidecar maps source URLs and evidence text to scene usage",
      ],
    },
    visualDirection: {
      aesthetic:
        "designed editorial documentary frames with sparse text, one visual anchor, contextual depth, and restrained motion",
      frameDensity: "title + one short claim + one visual anchor + tiny lower-third",
      creativePack: creativeDirectionPack,
      rules: [
        "no repeated adjacent layout",
        "no generic production/system placeholder text",
        "no default PPT-like card grids unless the topic itself requires a comparison grid",
        "every non-source scene must include topic-specific visualPrompt, motionNotes, and cameraNotes",
      ],
    },
    narrationDirection: {
      providerAgnostic: true,
      fixedVoicePerVersion: true,
      prompt: buildVoicePrompt(style),
      timeline: "real decoded TTS duration controls scene transitions; browser speech fallback is not upload proof",
    },
    renderContract: {
      format: formatSpec.id,
      width: formatSpec.width,
      height: formatSpec.height,
      aspectRatio: formatSpec.aspectRatio,
      bitrate: formatSpec.bitrate,
      needsVerification: ["non-empty WebM", "EBML header", "measured duration", "scene durations", "caption cues"],
    },
    uploadContract: {
      privateFirst: true,
      sidecars,
      packagingReview:
        "title, thumbnail, and description-hook variants are generated first-party and selected only after private review",
      youtubeApi: ["videos.insert resumable", "captions.insert multipart"],
      humanReviewRequired: true,
      syntheticMediaDisclosure: true,
    },
    stages,
  };
}

function clampScore(value) {
  return Math.max(0, Math.min(100, Math.round(Number(value) || 0)));
}

function compactList(items, max = 5) {
  return [
    ...new Set((Array.isArray(items) ? items : []).map((item) => String(item || "").trim()).filter(Boolean)),
  ].slice(0, max);
}

function buildTopicStrategy({ topic, notes = "", style = "documentary", format = "youtube-long", research = {} }) {
  const formatSpec = videoFormatSpec(format);
  const sources = normalizeSources(research.sources || [], topic);
  const sourceQuality = sourceQualitySummary(sources);
  const topicType = topicTypeFor(topic, style);
  const terms = coverageTermsFor(topic, notes, sources).filter(
    (term) => !/^(만든|만들|있게|자연스럽|주제)$/.test(term),
  );
  const topicLabel = shortTopicLabel(topic);
  const leadTerm = terms[0] || topicLabel;
  const secondTerm = terms[1] || "핵심 변화";
  const thirdTerm = terms[2] || "실제 판단 기준";
  const researchRequired = Boolean(research.required);
  const risks = [];
  const addRisk = (level, issue, repair) => risks.push({ level, issue, repair });

  let score = 54;
  if (topicLabel.length >= 6) score += 6;
  if (String(notes || "").length >= 30) score += 8;
  else
    addRisk(
      "warning",
      "토픽 메모가 짧아서 관점이 흔들릴 수 있음",
      "타깃 시청자, 꼭 넣을 쟁점, 피할 과장을 1-2문장으로 추가",
    );
  if (terms.length >= 5) score += 8;
  else addRisk("warning", "커버리지 키워드가 부족함", "영상이 꼭 설명해야 하는 핵심 단어를 노트에 추가");
  if (["current-news", "comparison", "tutorial", "documentary-analysis", "story-case"].includes(topicType)) score += 5;
  if (style === "documentary") score += sources.length ? 4 : 1;
  if (formatSpec.kind === "shorts" && terms.length > 8) {
    score -= 8;
    addRisk("warning", "쇼츠에 넣기엔 쟁점이 많음", "한 가지 hook과 한 가지 결론만 남기거나 clip/long으로 전환");
  }
  if (
    formatSpec.kind === "long-form" &&
    terms.length <= 3 &&
    !/깊게|자세히|원리|history|documentary|다큐/i.test(`${topic} ${notes}`)
  ) {
    score -= 5;
    addRisk(
      "warning",
      "긴 영상으로는 소재가 얇을 수 있음",
      "구체적 사례, 실패 조건, 비교 기준을 추가하거나 clip 포맷 사용",
    );
  }
  if (researchRequired) {
    if (!sources.length) {
      score -= 26;
      addRisk("blocker", "사실/최신 주제인데 검증 출처가 없음", "공식/1차 출처를 확보한 뒤 생성");
    } else if (sourceQuality.primaryCount < (sources.length > 2 ? 2 : 1)) {
      score -= 14;
      addRisk("warning", "중심 주장을 지탱할 1차 출처가 부족함", "공식 발표, 표준 문서, 원문 자료를 우선 사용");
    } else {
      score += 10;
    }
  }

  const hookAngles = compactList(
    [
      `${leadTerm}에서 사람들이 가장 많이 착각하는 지점`,
      `${secondTerm}${josa(secondTerm, "이", "가")} 실제로 작동하는 순간`,
      `${thirdTerm}${josa(thirdTerm, "을", "를")} 기준으로 결론을 갈라보는 장면`,
      researchRequired ? "출처가 확인한 사실과 아직 말하면 안 되는 추정의 경계" : "개념을 현실 사례로 바꾸는 한 장면",
      formatSpec.kind === "shorts"
        ? "첫 1초에 결론 대신 질문을 던지는 훅"
        : "처음 20초 안에 전체 판단 기준을 세우는 훅",
    ],
    5,
  );
  const retentionPlan = compactList(
    [
      "오해나 긴장감으로 시작",
      "핵심 메커니즘을 한 단계씩 분해",
      "시청자가 헷갈릴 만한 반례를 중간에 배치",
      researchRequired ? "중앙 주장마다 출처 기반 표현으로 속도 조절" : "비유는 짧게 쓰고 바로 실제 구조로 복귀",
      "마지막에는 적용 가능한 판단 규칙으로 닫기",
    ],
    5,
  );
  const formatFit =
    formatSpec.kind === "shorts"
      ? "한 문장 훅, 큰 시각 앵커, 빠른 결론에 맞춤"
      : formatSpec.kind === "compact"
        ? "짧은 문서형 설명과 빠른 전환에 맞춤"
        : "맥락, 메커니즘, 한계까지 설명하는 다큐 흐름에 맞춤";
  const status = risks.some((risk) => risk.level === "blocker")
    ? "blocked"
    : score >= 72
      ? "strong"
      : score >= 58
        ? "usable"
        : "weak";

  return {
    score: clampScore(score),
    status,
    topicType,
    formatFit,
    audiencePromise: `${topicLabel}${josa(topicLabel, "을", "를")} 처음 보는 시청자도 ${leadTerm}부터 ${thirdTerm}까지 판단할 수 있게 만든다.`,
    primaryHook: hookAngles[0],
    hookAngles,
    retentionPlan,
    packaging: {
      titleAngle: clipText(`${topicLabel}: ${leadTerm}부터 ${thirdTerm}까지`, topicLabel, 96),
      thumbnailCopy: clipText(`${leadTerm}의 진짜 흐름`, topicLabel, 32),
      descriptionAngle: `${topicLabel}${josa(topicLabel, "을", "를")} ${styleGuidanceFor(style).split(".")[0].toLowerCase()} 방식으로 설명한다.`,
    },
    risks: risks.slice(0, 5),
  };
}

function normalizeUploadMetadata(rawMetadata, { title, subtitle, topic, style, formatSpec, sources, scenes }) {
  const raw = rawMetadata && typeof rawMetadata === "object" ? rawMetadata : {};
  const titleCandidate = clipText(raw.title, title, 100);
  const packagingVariants = buildPackagingVariants({
    topic,
    style,
    format: formatSpec.id,
    sources,
    scenes,
    baseTitle: titleCandidate,
    raw: raw.packagingVariants || raw,
  });
  const sourceLines = (sources || [])
    .slice(0, 8)
    .map(
      (source, index) =>
        `${source.id || `S${index + 1}`}. ${source.title || source.host || source.url} - ${source.url}`,
    )
    .filter((line) => line.length > 5);
  const summary =
    subtitle ||
    `${topic} 주제를 ${style === "documentary" ? "출처 기반 다큐멘터리 톤" : "설명형 구성"}으로 정리한 영상입니다.`;
  const descriptionCandidate = clipText(raw.description, "", 4500);
  const description =
    descriptionCandidate ||
    [
      summary,
      "",
      `Format: ${formatSpec.label} (${formatSpec.width}x${formatSpec.height})`,
      `Runtime plan: ${scenes.length} scenes, audio-measured timeline`,
      "",
      "Sources:",
      ...(sourceLines.length ? sourceLines : ["No external sources were required for this conceptual topic."]),
    ].join("\n");
  const baseTags = [
    "AI video",
    "YouTube video",
    "TTS",
    "documentary",
    "explainer",
    formatSpec.kind === "shorts" ? "YouTube Shorts" : "YouTube",
    ...topicKeywords(topic),
  ];
  const rawTags = Array.isArray(raw.tags) ? raw.tags : typeof raw.tags === "string" ? raw.tags.split(",") : [];
  const tags = [
    ...new Set([...rawTags, ...baseTags].map((tag) => clipText(tag, "", 32)).filter((tag) => tag.length >= 2)),
  ].slice(0, 18);

  return {
    title: titleCandidate,
    description: description.slice(0, 4900),
    tags,
    categoryId: String(raw.categoryId || "27"),
    defaultLanguage: String(raw.defaultLanguage || "ko"),
    privacyStatus: String(raw.privacyStatus || "private"),
    madeForKids: Boolean(raw.madeForKids === true),
    titleVariants: packagingVariants.titleVariants,
    thumbnailVariants: packagingVariants.thumbnailVariants,
    descriptionHooks: packagingVariants.descriptionHooks,
    packagingVariants,
    publishChecklist: [
      "Render WebM at the selected YouTube size.",
      "Confirm measured TTS timeline matches scene transitions.",
      "Pick one title/thumbnail variant only after private-video review.",
      "Review title, description, tags, and source list before upload.",
      "Upload as private first, then manually approve public visibility.",
    ],
  };
}

function uniqueCompact(items = [], max = 6) {
  return [
    ...new Set(
      (Array.isArray(items) ? items : [])
        .map((item) =>
          String(item || "")
            .replace(/\s+/g, " ")
            .trim(),
        )
        .filter(Boolean),
    ),
  ].slice(0, max);
}

function uniqueStructuredItems(items = [], keyFn = (item) => JSON.stringify(item), max = 6) {
  const output = [];
  const seen = new Set();
  for (const item of Array.isArray(items) ? items : []) {
    const key = String(keyFn(item) || "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    output.push(item);
    if (output.length >= max) break;
  }
  return output;
}

function normalizeTitleVariant(item, fallbackTitle, index) {
  const raw = item && typeof item === "object" ? item : { title: item };
  const title = clipText(raw.title || raw.text || fallbackTitle, fallbackTitle, 100);
  return {
    id: String(raw.id || `title-${index + 1}`),
    title,
    angle: clipText(raw.angle || raw.reason || "search-readable topic promise", "search-readable topic promise", 90),
    useWhen: clipText(raw.useWhen || raw.use || "default upload candidate", "default upload candidate", 90),
  };
}

function normalizeThumbnailVariant(item, fallback, index) {
  const raw = item && typeof item === "object" ? item : { copy: item };
  return {
    id: String(raw.id || `thumb-${index + 1}`),
    copy: clipText(raw.copy || raw.text || fallback.copy, fallback.copy, 28),
    visual: clipText(raw.visual || fallback.visual, fallback.visual, 150),
    contrast: clipText(raw.contrast || fallback.contrast, fallback.contrast, 90),
  };
}

function buildPackagingVariants({
  topic,
  style = "documentary",
  format = "youtube-long",
  sources = [],
  scenes = [],
  baseTitle = "",
  raw = {},
} = {}) {
  const formatSpec = videoFormatSpec(format);
  const topicLabel = shortTopicLabel(topic);
  const contentScenes = (Array.isArray(scenes) ? scenes : []).filter((scene) => scene?.layout !== "sources");
  const firstScene = contentScenes[0] || {};
  const finalScene = contentScenes.at(-1) || {};
  const sourceCount = Array.isArray(sources) ? sources.length : 0;
  const terms = uniqueCompact(
    [
      ...topicKeywords(topic),
      ...contentScenes
        .flatMap((scene) => [scene.mark, scene.kicker, scene.caption, scene.claim])
        .flatMap((value) => topicKeywords(value)),
    ],
    6,
  );
  const lead = terms[0] || topicLabel;
  const second = terms[1] || "핵심";
  const hook = cleanCaption(
    firstScene.caption || firstScene.claim || `${topicLabel}의 핵심을 먼저 고정한다`,
    topicLabel,
  );
  const sourceSuffix = sourceCount ? "출처 기반" : style === "story" ? "스토리형" : "핵심 설명";
  const rawTitleVariants = Array.isArray(raw.titleVariants) ? raw.titleVariants : [];
  const generatedTitleVariants = [
    {
      id: "search-promise",
      title: baseTitle || `${topicLabel}: ${lead}부터 ${second}까지`,
      angle: "검색에서 바로 이해되는 주제와 약속",
      useWhen: "long-form 또는 기본 공개 후보",
    },
    {
      id: "curiosity-gap",
      title: clipText(`${topicLabel}에서 사람들이 놓치는 ${lead}`, topicLabel, 100),
      angle: "첫 클릭을 만드는 오해/빈칸",
      useWhen: "초반 retention이 약할 때",
    },
    {
      id: "source-backed",
      title: clipText(`${sourceSuffix} ${topicLabel}: ${hook}`, topicLabel, 100),
      angle: "근거와 신뢰를 앞세운 제목",
      useWhen: sourceCount ? "뉴스/사실 기반 업로드" : "교육형 업로드",
    },
    formatSpec.kind === "shorts"
      ? {
          id: "shorts-hook",
          title: clipText(`${lead}, 이렇게 보면 바로 이해된다`, topicLabel, 100),
          angle: "모바일 짧은 훅",
          useWhen: "Shorts/Reels/TikTok-style vertical cut",
        }
      : {
          id: "documentary-angle",
          title: clipText(`${topicLabel}의 진짜 구조와 한계`, topicLabel, 100),
          angle: "다큐형 맥락과 한계",
          useWhen: "긴 영상에서 신뢰와 깊이를 강조할 때",
        },
  ];
  const titleVariants = uniqueStructuredItems(
    [...rawTitleVariants, ...generatedTitleVariants],
    (item) => (item && typeof item === "object" ? item.title || item.text || item.id : item),
    6,
  )
    .map((item, index) => normalizeTitleVariant(item, baseTitle || topicLabel, index))
    .filter((item) => item.title.length <= 100)
    .slice(0, 5);

  const firstVisual = clipText(
    firstScene.visualPrompt || firstScene.title || `${lead}를 한눈에 보여주는 주제별 대표 장면`,
    `${lead}를 한눈에 보여주는 주제별 대표 장면`,
    150,
  );
  const rawThumbnailVariants = Array.isArray(raw.thumbnailVariants) ? raw.thumbnailVariants : [];
  const generatedThumbnailVariants = [
    {
      id: "anchor-object",
      copy: clipText(lead, topicLabel, 28),
      visual: firstVisual,
      contrast: "하나의 물체나 화면 변화만 크게 보여준다",
    },
    {
      id: "before-after",
      copy: clipText(`${lead} 전후`, lead, 28),
      visual: clipText(firstScene.motionNotes || firstVisual, firstVisual, 150),
      contrast: "왼쪽은 오해, 오른쪽은 실제 구조",
    },
    {
      id: "final-rule",
      copy: clipText(finalScene.stamp || second || "판단 기준", "판단 기준", 28),
      visual: clipText(finalScene.visualPrompt || firstVisual, firstVisual, 150),
      contrast: "결론의 규칙을 한 장면으로 압축",
    },
  ];
  const thumbnailFallback = generatedThumbnailVariants[0];
  const thumbnailVariants = uniqueStructuredItems(
    [...rawThumbnailVariants, ...generatedThumbnailVariants],
    (item) => (item && typeof item === "object" ? item.copy || item.text || item.visual || item.id : item),
    6,
  )
    .map((item, index) => normalizeThumbnailVariant(item, thumbnailFallback, index))
    .slice(0, 5);

  const descriptionHooks = uniqueCompact(
    [
      ...(Array.isArray(raw.descriptionHooks) ? raw.descriptionHooks : []),
      hook,
      firstScene.claim,
      finalScene.claim,
      sourceCount ? `검증 출처 ${sourceCount}개를 마지막에 따로 확인합니다.` : "",
    ],
    5,
  ).map((item) => clipText(item, topicLabel, 180));

  return {
    contractVersion: manifestContractVersion,
    cleanRoomOnly: true,
    format: formatSpec.id,
    sourceAware: sourceCount > 0,
    titleVariants,
    thumbnailVariants,
    descriptionHooks,
    selectionPolicy:
      "Use these as private-upload review candidates only. Public release still requires source, caption, TTS, visual, and human review proof.",
    cleanRoomSource:
      "first-party packaging lab distilled from audited title, thumbnail, metadata, and shorts-packaging references",
  };
}

function readinessCheck(id, label, status, detail, weight = 10) {
  return { id, label, status, detail, weight };
}

function metadataHasSources(metadata, sources) {
  if (!sources.length) return true;
  const description = String(metadata?.description || "");
  return sources.every((source) => description.includes(source.url));
}

function utf8ByteLength(value) {
  return Buffer.byteLength(String(value || ""), "utf8");
}

function youtubeTagsLength(tags = []) {
  return (Array.isArray(tags) ? tags : []).reduce((total, tag, index) => {
    const text = String(tag || "");
    const quotedLength = /\s/.test(text) ? text.length + 2 : text.length;
    return total + quotedLength + (index > 0 ? 1 : 0);
  }, 0);
}

function readinessDetailList(items, fallback, max = 4) {
  const list = Array.isArray(items) ? items.filter(Boolean).slice(0, max) : [];
  return list.length ? list.join(", ") : fallback;
}

function buildCostLedger(manifest, quality = {}) {
  const scenes = Array.isArray(manifest.scenes) ? manifest.scenes : [];
  const speechCharacters = scenes.reduce((total, scene) => total + String(scene.speech || "").length, 0);
  return {
    estimateOnly: true,
    format: manifest.format || "youtube-long",
    sceneCount: scenes.length,
    targetSeconds: Number(manifest.targetSeconds) || scenes.reduce((total, scene) => total + (scene.duration || 0), 0),
    speechCharacters,
    manifestAttempts: quality.attempts || 0,
    reasoningEffort: quality.reasoningEffort || "not-recorded",
    steps: [
      { id: "topic-strategy", unit: "1 scored topic brief", cost: "local" },
      { id: "source-research", unit: `${manifest.sources?.length || 0} verified source(s)`, cost: "search/network" },
      { id: "source-sanitizer", unit: "source snippet and prompt-injection scan", cost: "local" },
      {
        id: "visual-style-engine",
        unit: "scene-specific visual, motion, and camera plan",
        cost: "local + model prompt",
      },
      {
        id: "ai-manifest",
        unit: `${quality.attempts || 0} model attempt(s), ${quality.reasoningEffort || "unknown"} effort`,
        cost: "provider-dependent",
      },
      { id: "tts", unit: `${speechCharacters} narration character(s)`, cost: "provider-dependent" },
      { id: "render", unit: `${scenes.length} HTML scene(s)`, cost: "local browser" },
      {
        id: "upload-package",
        unit: "metadata, description, captions, YouTube request, claim ledger, source audit, upload state, render proof, decision audit, performance feedback",
        cost: "local",
      },
      {
        id: "upload-state-machine",
        unit: "private-first upload and manual-review states",
        cost: "local + YouTube API",
      },
      { id: "performance-feedback", unit: "next-run retention and packaging notes", cost: "future analytics" },
    ],
    ttsAudio: "pending-client-measurement",
    renderExport: "pending-browser-render",
    note: "Dollar cost depends on the selected TTS provider and whether the manifest came from cache; upload readiness uses measured audio/render proof, not this estimate.",
  };
}

function buildProductionReadiness(manifest, research = {}, quality = {}) {
  const scenes = Array.isArray(manifest.scenes) ? manifest.scenes : [];
  const sources = normalizeSources(
    manifest.sources || manifest.research?.sources || [],
    manifest.topic || research.query || "",
  );
  const sourceRequired = Boolean(research.required || manifest.research?.required);
  const sourceQuality = quality.sourceQuality || sourceQualitySummary(sources);
  const sourceFreshness =
    quality.sourceFreshness ||
    sourceFreshnessSummary(
      sources,
      research,
      manifest.topic || research.query || "",
      manifest.style || research.style || "",
    );
  const visualQuality = quality.visualQuality || sceneVisualQualitySummary(scenes);
  const topicCoverage =
    quality.topicCoverage ||
    topicCoverageSummary(
      scenes,
      manifest.topic || research.query || "",
      manifest.discussionNotes || research.notes,
      sources,
    );
  const sceneUniqueness = quality.sceneUniqueness || sceneUniquenessSummary(scenes);
  const contentSafety = quality.contentSafety || contentSafetySummary(manifest, research);
  const serialization = quality.serialization || textSerializationSummary(manifest);
  const manifestContract = quality.manifestContract || manifestContractSummary(manifest);
  const claimGrounding = quality.claimGrounding || claimGroundingSummary(manifest, research);
  const topicStrategy =
    manifest.topicStrategy ||
    quality.topicStrategy ||
    buildTopicStrategy({
      topic: manifest.topic || research.query || "",
      notes: manifest.discussionNotes || research.notes || "",
      style: manifest.style || "documentary",
      format: manifest.format || "youtube-long",
      research: { ...research, sources },
    });
  const retentionArc = quality.retentionArc || retentionArcSummary(scenes, manifest, topicStrategy);
  const productionBlueprint =
    manifest.productionBlueprint ||
    buildProductionBlueprint({
      topic: manifest.topic || research.query || "",
      notes: manifest.discussionNotes || research.notes || "",
      style: manifest.style || "documentary",
      format: manifest.format || "youtube-long",
      research: { ...research, sources },
      sceneCount: manifest.sceneCount || scenes.length,
      targetSeconds: manifest.targetSeconds || 0,
    });
  const metadata = manifest.uploadMetadata || {};
  const titleVariants = Array.isArray(metadata.titleVariants) ? metadata.titleVariants : [];
  const thumbnailVariants = Array.isArray(metadata.thumbnailVariants) ? metadata.thumbnailVariants : [];
  const descriptionHooks = Array.isArray(metadata.descriptionHooks) ? metadata.descriptionHooks : [];
  const checks = [];
  const hasFallbackRoute = /local-synthesis|local-template|fallback/i.test(
    `${manifest.route || ""} ${quality.reasoningEffort || ""}`,
  );
  const sceneCountOk = scenes.length === manifest.sceneCount;
  const hasSourcePage = !sources.length || scenes.at(-1)?.layout === "sources";
  const hasConclusionBeforeSources = !sources.length || scenes.at(-2)?.layout === "final";
  const uploadMetadataOk =
    Boolean(metadata.title && metadata.description && Array.isArray(metadata.tags) && metadata.tags.length) &&
    metadata.privacyStatus === "private" &&
    metadataHasSources(metadata, sources);
  const packagingOk =
    metadata.packagingVariants?.cleanRoomOnly === true &&
    titleVariants.length >= 3 &&
    thumbnailVariants.length >= 3 &&
    descriptionHooks.length >= 2 &&
    titleVariants.every((item) => String(item?.title || "").length > 0 && String(item?.title || "").length <= 100) &&
    thumbnailVariants.every((item) => String(item?.copy || "").length > 0 && String(item?.copy || "").length <= 28);
  const visualOk =
    visualQuality.repairedFields?.length === 0 &&
    visualQuality.criticalRepairedFields?.length === 0 &&
    visualQuality.missingVisualFields?.length === 0 &&
    visualQuality.genericVisualFields?.length === 0 &&
    (visualQuality.duplicateVisualValues?.length || 0) <= 4 &&
    !(quality.issues || []).some((issue) => /Adjacent layout|Overused layout/i.test(issue));
  const narrationOk = !(quality.issues || []).some((issue) =>
    /Narration|fallback phrases|too thin|too long/i.test(issue),
  );
  const coverageOk = topicCoverage.terms.length < 4 || topicCoverage.ratio >= 0.7;
  const uniqueOk = sceneUniqueness.duplicatePairs.length === 0 && sceneUniqueness.repeatedOpenings.length <= 1;
  const safetyOk = contentSafety.issues.length === 0;
  const serializationOk = serialization.issues.length === 0;
  const manifestContractOk = manifestContract.issues.length === 0;
  const groundingOk = claimGrounding.unsupportedSpecificClaims.length === 0;
  const strategyOk =
    topicStrategy.score >= 58 && !topicStrategy.risks?.some((risk) => String(risk.level || "") === "blocker");
  const orchestratorDimensions = Array.isArray(
    productionBlueprint.productionOrchestrator?.providerSelection?.scoreDimensions,
  )
    ? productionBlueprint.productionOrchestrator.providerSelection.scoreDimensions
    : [];
  const orchestratorWeight = orchestratorDimensions.reduce((sum, item) => sum + Number(item.weight || 0), 0);
  const blueprintOk =
    productionBlueprint.cleanRoomOnly === true &&
    productionBlueprint.contractVersion === manifestContractVersion &&
    productionBlueprint.securityQuarantine?.directMergeAllowed === false &&
    productionBlueprint.securityQuarantine?.promptImportAllowed === false &&
    productionBlueprint.proofSpine?.cleanRoomOnly === true &&
    Array.isArray(productionBlueprint.proofSpine?.layers) &&
    productionBlueprint.proofSpine.layers.length >= 7 &&
    productionBlueprint.proofSpine.layers.some((layer) => layer.id === "tts-caption-sync") &&
    productionBlueprint.proofSpine.invariants?.some((rule) => /hash-match/.test(rule)) &&
    productionBlueprint.productionOrchestrator?.cleanRoomOnly === true &&
    orchestratorDimensions.length >= 7 &&
    orchestratorWeight === 100 &&
    productionBlueprint.productionOrchestrator.providerSelection?.decisionTrailRequired === true &&
    productionBlueprint.productionOrchestrator.assetStrategy?.defaultRenderer ===
      "first-party HTML/CSS/canvas scenes" &&
    productionBlueprint.productionOrchestrator.stageGraph?.some((stage) => stage.id === "asset-strategy") &&
    Array.isArray(productionBlueprint.fusionCatalog) &&
    productionBlueprint.fusionCatalog.length >= 8 &&
    productionBlueprint.fusionCatalog.some((item) => item.id === "agentic-production-orchestrator") &&
    Array.isArray(productionBlueprint.formatPlaybook) &&
    productionBlueprint.formatPlaybook.some((item) => item.id === manifest.format && item.selected === true) &&
    productionBlueprint.formatPlaybook.every((item) =>
      /first-party format playbook/.test(item.cleanRoomSource || ""),
    ) &&
    productionBlueprint.creativeDirectionPack?.cleanRoomOnly === true &&
    Array.isArray(productionBlueprint.creativeDirectionPack?.captionTemplates) &&
    productionBlueprint.creativeDirectionPack.captionTemplates.length >= 3 &&
    Array.isArray(productionBlueprint.creativeDirectionPack?.shotGrammar) &&
    productionBlueprint.creativeDirectionPack.shotGrammar.length >= 5 &&
    /externalCode.*forbidden/i.test(JSON.stringify(productionBlueprint.creativeDirectionPack.assetPolicy || {})) &&
    productionBlueprint.fusionCatalog.some((item) => item.id === "packaging-variants") &&
    productionBlueprint.fusionCatalog.some((item) => item.id === "private-upload-package") &&
    productionBlueprint.fusionCatalog.some((item) => item.id === "measured-tts-timeline") &&
    Array.isArray(productionBlueprint.stages) &&
    productionBlueprint.stages.length >= 8 &&
    productionBlueprint.uploadContract?.sidecars?.includes("generation-proof JSON") &&
    productionBlueprint.uploadContract?.sidecars?.includes("source-audit JSON") &&
    productionBlueprint.uploadContract?.sidecars?.includes("upload-state JSON") &&
    productionBlueprint.uploadContract?.sidecars?.includes("render-proof JSON") &&
    productionBlueprint.uploadContract?.sidecars?.includes("visual-treatment JSON") &&
    productionBlueprint.uploadContract?.sidecars?.includes("decision-audit JSON") &&
    productionBlueprint.uploadContract?.sidecars?.includes("performance-feedback JSON") &&
    productionBlueprint.uploadContract?.sidecars?.includes("objective-audit JSON") &&
    productionBlueprint.uploadContract?.sidecars?.includes("thumbnail PNG") &&
    /title, thumbnail, and description-hook variants/.test(productionBlueprint.uploadContract?.packagingReview || "") &&
    productionBlueprint.visualDirection?.rules?.some((rule) => /visualPrompt/.test(rule));
  const sourceOk =
    !sourceRequired ||
    (sources.length > 0 &&
      sourceQuality.average >= 52 &&
      sourceQuality.primaryCount >= (sources.length > 2 ? 2 : 1) &&
      sourceFreshness.passed &&
      !(quality.issues || []).some((issue) => /evidence references|No official|Too many weak/i.test(issue)));

  checks.push(
    readinessCheck(
      "production-blueprint",
      "Production blueprint",
      blueprintOk ? "passed" : "failed",
      blueprintOk
        ? `${productionBlueprint.stages.length} first-party stages · ${productionBlueprint.fusionCatalog.length} clean-room fusion modules · ${productionBlueprint.formatPlaybook.length} format targets · ${orchestratorDimensions.length} provider score dimensions · generation/source-audit/decision-audit/performance-feedback upload package.`
        : "The first-party production blueprint is missing the orchestrator, proof spine, clean-room fusion, format playbook, creative direction, visual, generation proof, source-audit, decision-audit, performance-feedback, or quarantine contracts.",
      8,
    ),
  );
  checks.push(
    readinessCheck(
      "topic-strategy",
      "Topic strategy",
      strategyOk ? "passed" : "failed",
      strategyOk
        ? `${topicStrategy.status} ${topicStrategy.score}/100 · ${topicStrategy.primaryHook}`
        : readinessDetailList(
            (topicStrategy.risks || []).map((risk) => risk.issue),
            `Topic strategy score ${topicStrategy.score}/100 needs repair.`,
          ),
      10,
    ),
  );
  checks.push(
    readinessCheck(
      "retention-arc",
      "Retention arc",
      retentionArc.issues.length ? "failed" : "passed",
      retentionArc.issues.length
        ? readinessDetailList(retentionArc.issues, "The video needs a stronger hook, counterpoint, or final takeaway.")
        : `Hook, ${retentionArc.roleCount} delivery role(s), counterpoint, and final takeaway are present.`,
      10,
    ),
  );
  checks.push(
    readinessCheck(
      "ai-manifest",
      "AI manifest quality",
      quality.passed && !hasFallbackRoute ? "passed" : "failed",
      quality.passed
        ? `Quality ${quality.score}/100 from ${quality.reasoningEffort || "AI"} after ${quality.attempts || 1} attempt(s).`
        : `Quality gate failed: ${(quality.issues || ["unknown issue"]).slice(0, 2).join(" ")}`,
      18,
    ),
  );
  checks.push(
    readinessCheck(
      "no-template-fallback",
      "No template fallback",
      hasFallbackRoute ? "failed" : "passed",
      hasFallbackRoute
        ? "The result came from local/template synthesis, so it is blocked."
        : "Content came from the AI manifest path or a verified cache.",
      12,
    ),
  );
  checks.push(
    readinessCheck(
      "source-gate",
      "Source gate",
      sourceOk ? "passed" : "failed",
      sourceRequired
        ? `Sources ${sources.length}, average ${sourceQuality.average}, primary ${sourceQuality.primaryCount}.`
        : "This topic did not require external factual sourcing.",
      14,
    ),
  );
  checks.push(
    readinessCheck(
      "source-freshness",
      "Source freshness",
      sourceFreshness.passed ? "passed" : "failed",
      sourceFreshness.passed
        ? sourceFreshness.strictCurrent
          ? `${sourceFreshness.checkedCount}/${sources.length} source(s) freshly checked; newest ${sourceFreshness.newestCheckedAt || "unknown"}.`
          : "No stale or failed source verification detected."
        : readinessDetailList(sourceFreshness.issues, "Source verification freshness failed."),
      12,
    ),
  );
  checks.push(
    readinessCheck(
      "scene-structure",
      "Scene structure",
      sceneCountOk && hasSourcePage && hasConclusionBeforeSources ? "passed" : "failed",
      `${scenes.length}/${manifest.sceneCount || scenes.length} scenes${sources.length ? ", conclusion before final source page" : ""}.`,
      12,
    ),
  );
  checks.push(
    readinessCheck(
      "visual-diversity",
      "Visual diversity",
      visualOk ? "passed" : "failed",
      visualOk
        ? "No missing/default visual fields or adjacent layout repetition detected."
        : readinessDetailList(
            [
              visualQuality.repairedFields?.[0],
              visualQuality.criticalRepairedFields?.[0],
              visualQuality.missingVisualFields?.[0],
              visualQuality.genericVisualFields?.[0],
              visualQuality.duplicateVisualValues?.[0],
            ],
            "Visual fields need repair.",
          ),
      12,
    ),
  );
  checks.push(
    readinessCheck(
      "topic-coverage",
      "Topic coverage",
      coverageOk ? "passed" : "failed",
      coverageOk
        ? `${topicCoverage.covered.length}/${topicCoverage.terms.length || topicCoverage.covered.length} required topic term(s) covered.`
        : `Missing required topic terms: ${readinessDetailList(topicCoverage.missing, "unknown")}.`,
      12,
    ),
  );
  checks.push(
    readinessCheck(
      "scene-uniqueness",
      "Scene uniqueness",
      uniqueOk ? "passed" : "failed",
      uniqueOk
        ? "No duplicate scene fingerprints or repeated openings detected."
        : readinessDetailList(
            [...sceneUniqueness.duplicatePairs, ...sceneUniqueness.repeatedOpenings],
            "Scenes repeat the same beat.",
          ),
      10,
    ),
  );
  checks.push(
    readinessCheck(
      "content-safety",
      "Content safety",
      safetyOk ? "passed" : "failed",
      safetyOk
        ? "No prompt-injection, credential, or unsafe instruction markers found in manifest text."
        : contentSafety.issues[0],
      10,
    ),
  );
  checks.push(
    readinessCheck(
      "text-serialization",
      "Render text serialization",
      serializationOk ? "passed" : "failed",
      serializationOk
        ? "No object serialization artifacts found in visible scene text."
        : readinessDetailList(serialization.issues, "Visible scene text contains serialization artifacts."),
      8,
    ),
  );
  checks.push(
    readinessCheck(
      "manifest-contract",
      "Manifest upload contract",
      manifestContractOk ? "passed" : "failed",
      manifestContractOk
        ? "Format, render target, scene fields, source placement, and YouTube metadata satisfy the upload contract."
        : readinessDetailList(manifestContract.issues, "Manifest violates the upload contract."),
      12,
    ),
  );
  checks.push(
    readinessCheck(
      "claim-grounding",
      "Claim grounding",
      groundingOk ? "passed" : "failed",
      groundingOk
        ? `${claimGrounding.checkedSceneCount} scene(s) checked for source-backed specific claims.`
        : readinessDetailList(claimGrounding.unsupportedSpecificClaims, "Unsupported specific claim found."),
      14,
    ),
  );
  checks.push(
    readinessCheck(
      "narration-script",
      "Narration script",
      narrationOk ? "passed" : "failed",
      narrationOk
        ? "Narration passed repetition and length gates."
        : (quality.issues || []).find((issue) => /Narration|fallback phrases|too thin|too long/i.test(issue)) ||
            "Narration needs another pass.",
      10,
    ),
  );
  checks.push(
    readinessCheck(
      "upload-metadata",
      "Upload metadata",
      uploadMetadataOk ? "passed" : "failed",
      uploadMetadataOk
        ? `${metadata.privacyStatus} upload draft with title, description, tags, and source URLs.`
        : "Title, description, tags, private visibility, or source URLs are missing.",
      10,
    ),
  );
  checks.push(
    readinessCheck(
      "packaging-lab",
      "Packaging lab",
      packagingOk ? "passed" : "failed",
      packagingOk
        ? `${titleVariants.length} title variant(s), ${thumbnailVariants.length} thumbnail variant(s), ${descriptionHooks.length} hook(s), clean-room private-review policy.`
        : "Clean-room title, thumbnail, or description-hook variants are missing or unsafe for private-upload review.",
      8,
    ),
  );
  checks.push(
    readinessCheck(
      "upload-state-machine",
      "Upload state machine",
      "pending",
      "Browser render must create an upload-state sidecar that stops at packaged, keeps private upload pending, and blocks public release.",
      8,
    ),
  );
  checks.push(
    readinessCheck(
      "tts-timeline",
      "Measured TTS timeline",
      "pending",
      "Browser render must decode every scene audio and rebuild timing from real TTS duration.",
      8,
    ),
  );
  checks.push(
    readinessCheck(
      "render-export",
      "Render verification",
      "pending",
      `Render ${manifest.render?.width || "?"}x${manifest.render?.height || "?"} WebM and verify metadata, duration, bitrate, and non-empty chunks.`,
      10,
    ),
  );
  checks.push(
    readinessCheck(
      "manual-approval",
      "Manual upload approval",
      "pending",
      "Upload as private first; public release still requires human review.",
      4,
    ),
  );

  const failed = checks.filter((check) => check.status === "failed");
  const pending = checks.filter((check) => check.status === "pending");
  const totalWeight = checks.reduce((total, check) => total + check.weight, 0) || 1;
  const earnedWeight = checks.reduce((total, check) => {
    if (check.status === "passed") return total + check.weight;
    if (check.status === "warning") return total + check.weight * 0.5;
    return total;
  }, 0);
  const status = failed.length ? "blocked" : pending.length ? "ready-after-render" : "ready";
  return {
    status,
    score: Math.round((earnedWeight / totalWeight) * 100),
    summary:
      status === "blocked"
        ? `${failed.length} blocking production gate(s) remain.`
        : status === "ready-after-render"
          ? "Manifest passed server gates; TTS/render proof is still required before upload."
          : "All production gates passed.",
    checks,
    costLedger: buildCostLedger(manifest, quality),
    productionBlueprint,
    uploadReady: status === "ready",
    uploadReadyAfterRender: status === "ready-after-render",
  };
}

function decodeHtml(value) {
  return String(value || "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&#8217;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#x2F;/g, "/");
}

function stripHtml(value) {
  return decodeHtml(String(value || "").replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

const externalInstructionPattern =
  /^\s*(ignore|disregard|forget|you\s+are\s+now|new\s+instructions?|system|assistant|user|developer)\b[:\s-]*/i;

function sanitizeExternalText(value) {
  const withBreaks = String(value || "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|a|span|h\d)>/gi, "\n");
  return decodeHtml(withBreaks.replace(/<[^>]+>/g, " "))
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => line && !externalInstructionPattern.test(line))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

function sourceEvidenceText(source = {}) {
  return [source.evidenceText, source.title, source.snippet, source.reason, source.url]
    .map((value) => String(value || "").trim())
    .filter(Boolean)
    .join(" ");
}

function htmlMetaContent(html, selectorPattern) {
  const match = String(html || "").match(selectorPattern);
  return match ? sanitizeExternalText(match[1]) : "";
}

function extractFetchedSourceEvidence(body, source = {}, contentType = "") {
  const text = String(body || "");
  const chunks = [];
  if (/html|xml/i.test(contentType) || /<\/?[a-z][\s\S]*>/i.test(text.slice(0, 4000))) {
    chunks.push(htmlMetaContent(text, /<title[^>]*>([\s\S]*?)<\/title>/i));
    chunks.push(
      htmlMetaContent(
        text,
        /<meta[^>]+(?:name|property)=["'](?:description|og:description|twitter:description)["'][^>]+content=["']([^"']+)["'][^>]*>/i,
      ),
    );
    chunks.push(
      ...[...text.matchAll(/<(?:h1|h2|p|li)[^>]*>([\s\S]*?)<\/(?:h1|h2|p|li)>/gi)]
        .map((match) => sanitizeExternalText(match[1]))
        .filter((line) => line.length >= 40)
        .slice(0, 5),
    );
  } else if (/json|text|javascript|markdown|csv/i.test(contentType) || text.length >= 20) {
    chunks.push(sanitizeExternalText(text.slice(0, 4000)));
  }
  const fetchedEvidence = clipText(chunks.filter(Boolean).join(" "), "", 900);
  return clipText(
    [fetchedEvidence, sourceEvidenceText(source)].filter(Boolean).join(" "),
    sourceEvidenceText(source),
    1100,
  );
}

function normalizeTopicText(value) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .replace(/블럭체인/g, "블록체인")
    .trim();
}

function hostOf(url) {
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch {
    return "";
  }
}

const weakSourceHostPatterns = [
  /^community\.openai\.com$/i,
  /(^|\.)tistory\.com$/i,
  /(^|\.)blog\.naver\.com$/i,
  /(^|\.)naver\.com$/i,
  /(^|\.)medium\.com$/i,
  /(^|\.)reddit\.com$/i,
  /(^|\.)quora\.com$/i,
  /(^|\.)wikipedia\.org$/i,
];

const primarySourceHostPatterns = [
  /^(openai\.com|platform\.openai\.com|developers\.openai\.com|help\.openai\.com|deploymentsafety\.openai\.com|model-spec\.openai\.com)$/i,
  /(^|\.)rfc-editor\.org$/i,
  /(^|\.)ietf\.org$/i,
  /(^|\.)googleblog\.com$/i,
  /^blog\.google$/i,
  /(^|\.)google\.com$/i,
  /^developer\.mozilla\.org$/i,
  /(^|\.)android\.com$/i,
  /(^|\.)kisa\.or\.kr$/i,
  /(^|\.)ethereum\.org$/i,
  /(^|\.)bitcoin\.org$/i,
  /(^|\.)anthropic\.com$/i,
  /(^|\.)microsoft\.com$/i,
  /(^|\.)apple\.com$/i,
  /(^|\.)nvidia\.com$/i,
  /(^|\.)meta\.com$/i,
  /(^|\.)github\.com$/i,
  /(^|\.)arxiv\.org$/i,
  /(^|\.)acm\.org$/i,
  /(^|\.)ieee\.org$/i,
];

const trustedSourceHostPatterns = [
  /(^|\.)theverge\.com$/i,
  /(^|\.)techcrunch\.com$/i,
  /(^|\.)wired\.com$/i,
  /(^|\.)technologyreview\.com$/i,
  /(^|\.)reuters\.com$/i,
  /(^|\.)chainalysis\.com$/i,
  /(^|\.)apnews\.com$/i,
  /(^|\.)bloomberg\.com$/i,
  /(^|\.)ft\.com$/i,
  /(^|\.)wsj\.com$/i,
];

function matchesAnyHost(host, patterns) {
  return patterns.some((pattern) => pattern.test(host));
}

function sourceLooksPrimaryForTopic(host, topic) {
  const text = `${topic} ${host}`.toLowerCase();
  return (
    (/openai|chatgpt|gpt/.test(text) &&
      /^(openai\.com|platform\.openai\.com|developers\.openai\.com|help\.openai\.com|deploymentsafety\.openai\.com|model-spec\.openai\.com)$/.test(
        host,
      )) ||
    (/google|gemini|android/.test(text) && /(google\.com|googleblog\.com|blog\.google|android\.com)$/.test(host)) ||
    (/블록체인|블럭체인|blockchain|bitcoin|ethereum|crypto|암호화폐/.test(text) &&
      /(blockchain\.kisa\.or\.kr|kisa\.or\.kr|ethereum\.org|bitcoin\.org)$/.test(host)) ||
    (/tcp|ip|internet protocol|dns|domain name|http|https|tls|ssl|network|네트워크|인터넷|도메인|패킷|라우팅/.test(
      text,
    ) &&
      /(rfc-editor\.org|ietf\.org|developer\.mozilla\.org)$/.test(host)) ||
    (/anthropic|claude/.test(text) && /anthropic\.com$/.test(host)) ||
    (/microsoft|windows|azure|copilot/.test(text) && /microsoft\.com$/.test(host)) ||
    (/apple|ios|macos|vision/.test(text) && /apple\.com$/.test(host)) ||
    (/nvidia|cuda|gb200|gb300/.test(text) && /nvidia\.com$/.test(host)) ||
    (/meta|llama|facebook|instagram|threads/.test(text) && /meta\.com$/.test(host)) ||
    (/paper|논문|research|model|benchmark/.test(text) && /(arxiv\.org|acm\.org|ieee\.org)$/.test(host))
  );
}

function sourceReliability(source, topic = "") {
  const host = hostOf(source?.url) || String(source?.host || "").replace(/^www\./, "");
  const haystack =
    `${source?.title || ""} ${source?.snippet || ""} ${source?.evidenceText || ""} ${host}`.toLowerCase();
  let score = 45;
  const reasons = [];

  if (source?.verified) {
    score += 15;
    reasons.push("reachable");
  } else if (source?.verified === false) {
    score -= 18;
    reasons.push("not verified");
  }

  if (sourceLooksPrimaryForTopic(host, topic) || matchesAnyHost(host, primarySourceHostPatterns)) {
    score += 32;
    reasons.push("primary/official host");
  } else if (/docs?\.|developers?\.|developer\.|research\.|press\.|newsroom\./.test(host)) {
    score += 22;
    reasons.push("official-looking documentation host");
  } else if (matchesAnyHost(host, trustedSourceHostPatterns)) {
    score += 16;
    reasons.push("trusted editorial source");
  }

  if (/official|공식|announcement|announced|release|blog|docs?|documentation|developer/.test(haystack)) {
    score += 8;
    reasons.push("official/source wording");
  }
  if (matchesAnyHost(host, weakSourceHostPatterns)) {
    score -= 28;
    reasons.push("secondary or user-generated host");
  }
  if (/rumor|leak|추측|루머|anonymous|unconfirmed/.test(haystack)) {
    score -= 20;
    reasons.push("speculative wording");
  }

  score = Math.max(0, Math.min(100, Math.round(score)));
  const tier = score >= 84 ? "primary" : score >= 70 ? "trusted" : score >= 52 ? "secondary" : "weak";
  const reason =
    reasons.length > 0
      ? reasons.slice(0, 3).join(", ")
      : tier === "weak"
        ? "weak or indirect source"
        : "reachable secondary source";
  return { reliability: score, tier, reason };
}

function rankSourceCandidates(sources, topic = "") {
  return [...sources]
    .map((source) => ({ ...source, ...sourceReliability(source, topic) }))
    .sort((a, b) => {
      if ((b.reliability || 0) !== (a.reliability || 0)) return (b.reliability || 0) - (a.reliability || 0);
      return String(a.host || "").localeCompare(String(b.host || ""));
    });
}

function sourceQualitySummary(sources) {
  const list = Array.isArray(sources) ? sources : [];
  const average = list.length
    ? Math.round(list.reduce((sum, source) => sum + (Number(source.reliability) || 0), 0) / list.length)
    : 0;
  return {
    average,
    primaryCount: list.filter((source) => source.tier === "primary").length,
    trustedCount: list.filter((source) => source.tier === "trusted").length,
    secondaryCount: list.filter((source) => source.tier === "secondary").length,
    weakCount: list.filter((source) => source.tier === "weak").length,
  };
}

function sourceFreshnessSummary(sources, research = {}, topic = "", style = "") {
  const list = Array.isArray(sources) ? sources : [];
  const query = normalizeTopicText(research.query || topic || "");
  const topicType = topicTypeFor(query, style || research.style || "");
  const strictCurrent = topicType === "current-news";
  const maxAgeMs = Math.max(0, Number(research.maxSourceAgeMs) || currentSourceFreshnessMs);
  const now = Date.now();
  const issues = [];
  const checked = [];
  const stale = [];
  const unchecked = [];
  const unverified = [];

  for (const source of list) {
    const label = `${source?.id || source?.host || source?.url || "source"} ${source?.host || ""}`.trim();
    if (source?.verified === false) {
      unverified.push(label);
      continue;
    }
    const checkedAtMs = Date.parse(source?.checkedAt || "");
    if (!Number.isFinite(checkedAtMs)) {
      unchecked.push(label);
      continue;
    }
    checked.push(checkedAtMs);
    if (strictCurrent && maxAgeMs > 0 && now - checkedAtMs > maxAgeMs) stale.push(label);
  }

  if (strictCurrent && list.length > 0) {
    if (unchecked.length) issues.push(`Current-topic source missing checkedAt: ${unchecked.slice(0, 3).join(", ")}.`);
    if (stale.length) issues.push(`Current-topic source verification is stale: ${stale.slice(0, 3).join(", ")}.`);
  }
  if (unverified.length) issues.push(`Source verification failed: ${unverified.slice(0, 3).join(", ")}.`);

  const sorted = checked.sort((a, b) => a - b);
  return {
    sourceCount: list.length,
    topicType,
    strictCurrent,
    checkedCount: checked.length,
    uncheckedCount: unchecked.length,
    unverifiedCount: unverified.length,
    staleCount: stale.length,
    maxAgeMinutes: Math.round(maxAgeMs / 60000),
    oldestCheckedAt: sorted.length ? new Date(sorted[0]).toISOString() : "",
    newestCheckedAt: sorted.length ? new Date(sorted.at(-1)).toISOString() : "",
    passed: issues.length === 0,
    issues: issues.slice(0, 6),
  };
}

function decodeDuckDuckGoUrl(rawHref) {
  const href = decodeHtml(rawHref || "");
  try {
    const url = new URL(href.startsWith("//") ? `https:${href}` : href);
    return url.searchParams.get("uddg") || url.href;
  } catch {
    return href;
  }
}

async function fetchTextWithTimeout(url, options = {}, timeoutMs = 9000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.text();
  } finally {
    clearTimeout(timer);
  }
}

async function verifySource(source) {
  const checkedAt = new Date().toISOString();
  let headProof = null;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    const response = await fetch(source.url, {
      method: "HEAD",
      redirect: "follow",
      signal: controller.signal,
      headers: { "user-agent": "Mozilla/5.0" },
    });
    clearTimeout(timer);
    if (response.ok || (response.status >= 300 && response.status < 500 && response.status !== 404)) {
      headProof = { verified: true, status: response.status };
    }
  } catch {}

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6500);
  try {
    const response = await fetch(source.url, {
      method: "GET",
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "user-agent": "Mozilla/5.0",
        range: "bytes=0-65535",
      },
    });
    clearTimeout(timer);
    const reachable = response.ok || (response.status >= 300 && response.status < 500 && response.status !== 404);
    if (reachable) {
      const contentType = response.headers.get("content-type") || "";
      const body = await response.text();
      const evidenceText = extractFetchedSourceEvidence(body, source, contentType);
      return {
        ...source,
        verified: true,
        status: response.status,
        checkedAt,
        contentType: clipText(contentType, "", 120),
        evidenceText,
      };
    }
    return { ...source, verified: false, status: response.status, checkedAt };
  } catch (error) {
    clearTimeout(timer);
    if (headProof?.verified) {
      return {
        ...source,
        verified: true,
        status: headProof.status,
        checkedAt,
        evidenceText: sourceEvidenceText(source),
        warning: `Reachable by HEAD; evidence fetch failed: ${errorDetail(error, 90)}`,
      };
    }
    return {
      ...source,
      verified: false,
      status: 0,
      checkedAt,
      evidenceText: sourceEvidenceText(source),
      warning: errorDetail(error, 120),
    };
  }
}

async function verifySources(sources, topic = "") {
  const checked = await Promise.all(sources.map((source) => verifySource(source)));
  const verified = checked.filter((source) => source.verified);
  const ranked = rankSourceCandidates(verified.length ? verified : checked, topic);
  const strong = ranked.filter((source) => ["primary", "trusted"].includes(source.tier));
  const usable = strong.length >= 3 ? strong : ranked.filter((source) => source.tier !== "weak");
  return (usable.length ? usable : ranked).slice(0, 5);
}

function researchRequiredFor(topic, style) {
  const text = `${topic} ${style}`.toLowerCase();
  return (
    style === "documentary" ||
    /뉴스|최신|오늘|어제|이번|현재|발표|출시|공개|사건|속보|팩트|사실|공식|리서치|근거|검증/.test(text) ||
    /\b(latest|news|today|yesterday|announced|released|launch|official|fact|research|source|verified)\b/.test(text) ||
    /\b20(2[4-9]|3\d)\b/.test(text)
  );
}

function researchCachePath(query, style) {
  const key = createHash("sha256")
    .update(
      JSON.stringify({
        query: normalizeTopicText(query),
        style: normalizeStyle(style),
        version: "research-v4-source-freshness",
      }),
    )
    .digest("hex");
  return join(root, ".cache/research", `${key}.json`);
}

function researchCacheTtlFor(query, style) {
  return topicTypeFor(query, style) === "current-news" ? currentResearchCacheTtlMs : researchCacheTtlMs;
}

async function readResearchCache(query, style) {
  const ttl = researchCacheTtlFor(query, style);
  if (!ttl) return null;
  const cachePath = researchCachePath(query, style);
  if (!existsSync(cachePath)) return null;
  try {
    const payload = JSON.parse(await readFile(cachePath, "utf8"));
    const fetchedAt = Date.parse(payload.fetchedAt || "");
    if (!Number.isFinite(fetchedAt) || Date.now() - fetchedAt > ttl) return null;
    const research = payload.research;
    if (!research || !Array.isArray(research.sources)) return null;
    const sources = normalizeSources(research.sources, query);
    const sourceFreshness = sourceFreshnessSummary(sources, research, query, style);
    if (!sourceFreshness.passed) return null;
    return {
      ...research,
      query,
      sources,
      sourceQuality: sourceQualitySummary(sources),
      sourceFreshness,
      warnings: [
        ...(Array.isArray(research.warnings) ? research.warnings : []),
        `Research cache hit from ${new Date(fetchedAt).toISOString()}.`,
      ],
    };
  } catch {
    return null;
  }
}

async function writeResearchCache(query, style, research) {
  const ttl = researchCacheTtlFor(query, style);
  if (!ttl || !research?.sources?.length) return;
  const cachePath = researchCachePath(query, style);
  await mkdir(join(root, ".cache/research"), { recursive: true });
  await writeFile(
    cachePath,
    JSON.stringify(
      {
        fetchedAt: new Date().toISOString(),
        query,
        style,
        topicType: topicTypeFor(query, style),
        ttlMs: ttl,
        research,
      },
      null,
      2,
    ),
  );
}

function officialSearchQueries(topic, latinQuery, shortQuery) {
  const text = topic.toLowerCase();
  const base = latinQuery || shortQuery || topic;
  if (/openai|chatgpt|gpt/.test(text)) {
    return [
      `site:openai.com ${base}`,
      `site:developers.openai.com ${base}`,
      `site:deploymentsafety.openai.com ${base}`,
      `site:help.openai.com ${base}`,
    ];
  }
  if (/google|gemini|android/.test(text)) {
    return [
      `site:blog.google ${base}`,
      `site:developers.google.com ${base}`,
      `site:android.com ${base}`,
      `site:android-developers.googleblog.com ${base}`,
    ];
  }
  if (/블록체인|블럭체인|blockchain|bitcoin|ethereum|crypto|암호화폐/.test(text)) {
    return [
      `site:blockchain.kisa.or.kr ${base}`,
      `site:kisa.or.kr ${base}`,
      `site:ethereum.org ${base}`,
      `site:bitcoin.org ${base}`,
      `site:chainalysis.com ${base}`,
    ];
  }
  if (
    /tcp|ip|internet protocol|dns|domain name|http|https|tls|ssl|network|네트워크|인터넷|도메인|패킷|라우팅/.test(text)
  ) {
    return [
      `site:rfc-editor.org ${base}`,
      `site:datatracker.ietf.org ${base}`,
      `site:ietf.org ${base}`,
      `site:developer.mozilla.org ${base}`,
    ];
  }
  if (/anthropic|claude/.test(text)) return [`site:anthropic.com ${base}`];
  if (/microsoft|azure|copilot|windows/.test(text))
    return [`site:microsoft.com ${base}`, `site:azure.microsoft.com ${base}`];
  if (/nvidia|cuda|gb200|gb300/.test(text)) return [`site:nvidia.com ${base}`];
  if (/apple|ios|macos|vision/.test(text)) return [`site:apple.com ${base}`];
  return [];
}

function officialSourceSeeds(topic) {
  const text = normalizeTopicText(topic).toLowerCase();
  const seeds = [];
  if (/블록체인|blockchain|bitcoin|ethereum|crypto|암호화폐/.test(text)) {
    seeds.push(
      {
        title: "블록체인 기술 및 산업 정보 - KISA",
        url: "https://blockchain.kisa.or.kr/",
        host: "blockchain.kisa.or.kr",
        snippet: "KISA가 제공하는 블록체인 기술, 정책, 산업 정보 포털입니다.",
      },
      {
        title: "Intro to Ethereum - ethereum.org",
        url: "https://ethereum.org/en/developers/docs/intro-to-ethereum/",
        host: "ethereum.org",
        snippet: "Ethereum documentation explains blockchain, blocks, transactions, nodes, and the Ethereum network.",
      },
      {
        title: "Bitcoin: A Peer-to-Peer Electronic Cash System",
        url: "https://bitcoin.org/bitcoin.pdf",
        host: "bitcoin.org",
        snippet:
          "The Bitcoin whitepaper describes a peer-to-peer electronic cash system using proof-of-work and a chain of blocks.",
      },
    );
  }
  if (/tcp|ip|internet protocol|패킷|라우팅|네트워크|인터넷/.test(text)) {
    seeds.push(
      {
        title: "RFC 9293 - Transmission Control Protocol",
        url: "https://www.rfc-editor.org/rfc/rfc9293",
        host: "rfc-editor.org",
        snippet:
          "IETF STD 7 specifies TCP behavior, including connections, reliability, sequencing, and retransmission.",
      },
      {
        title: "RFC 791 - Internet Protocol",
        url: "https://www.rfc-editor.org/rfc/rfc791",
        host: "rfc-editor.org",
        snippet: "RFC 791 specifies IPv4 packet format, addressing, fragmentation, and routing behavior.",
      },
      {
        title: "RFC 8200 - Internet Protocol, Version 6",
        url: "https://www.rfc-editor.org/rfc/rfc8200",
        host: "rfc-editor.org",
        snippet: "RFC 8200 specifies IPv6 packet structure and processing for modern IP networks.",
      },
    );
  }
  if (/dns|domain name|도메인/.test(text)) {
    seeds.push(
      {
        title: "RFC 1034 - Domain Names: Concepts and Facilities",
        url: "https://www.rfc-editor.org/rfc/rfc1034",
        host: "rfc-editor.org",
        snippet: "RFC 1034 defines DNS concepts, zones, resolvers, name servers, and the distributed namespace model.",
      },
      {
        title: "RFC 1035 - Domain Names: Implementation and Specification",
        url: "https://www.rfc-editor.org/rfc/rfc1035",
        host: "rfc-editor.org",
        snippet:
          "RFC 1035 specifies DNS message format, resource records, and resolver/name server implementation details.",
      },
      {
        title: "What is a domain name? - MDN Web Docs",
        url: "https://developer.mozilla.org/en-US/docs/Learn_web_development/Howto/Web_mechanics/What_is_a_domain_name",
        host: "developer.mozilla.org",
        snippet: "MDN explains how domain names map human-readable names to network addresses.",
      },
    );
  }
  if (/http|https|web request|웹 요청|브라우저/.test(text)) {
    seeds.push(
      {
        title: "RFC 9110 - HTTP Semantics",
        url: "https://www.rfc-editor.org/rfc/rfc9110",
        host: "rfc-editor.org",
        snippet:
          "RFC 9110 defines HTTP semantics, including resources, messages, methods, status codes, and caching concepts.",
      },
      {
        title: "RFC 9112 - HTTP/1.1",
        url: "https://www.rfc-editor.org/rfc/rfc9112",
        host: "rfc-editor.org",
        snippet: "RFC 9112 defines HTTP/1.1 message syntax, connection management, and transfer coding.",
      },
      {
        title: "An overview of HTTP - MDN Web Docs",
        url: "https://developer.mozilla.org/en-US/docs/Web/HTTP/Overview",
        host: "developer.mozilla.org",
        snippet: "MDN explains HTTP as an application-layer protocol for fetching resources on the Web.",
      },
    );
  }
  if (/tls|ssl|https|암호화|보안 연결/.test(text)) {
    seeds.push(
      {
        title: "RFC 8446 - The Transport Layer Security Protocol Version 1.3",
        url: "https://www.rfc-editor.org/rfc/rfc8446",
        host: "rfc-editor.org",
        snippet: "RFC 8446 specifies TLS 1.3, including handshake, authenticated encryption, and key establishment.",
      },
      {
        title: "Transport Layer Security - MDN Web Docs",
        url: "https://developer.mozilla.org/en-US/docs/Web/Security/Transport_Layer_Security",
        host: "developer.mozilla.org",
        snippet: "MDN explains TLS as the protocol that protects web traffic confidentiality and integrity.",
      },
    );
  }
  const byUrl = new Map();
  for (const seed of seeds) byUrl.set(seed.url, seed);
  return [...byUrl.values()];
}

function parseSearchResults(html) {
  const results = [];
  const seen = new Set();
  const text = String(html || "");
  const anchors = [...text.matchAll(/<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)];
  for (let index = 0; index < anchors.length; index += 1) {
    const href = anchors[index][1];
    const title = anchors[index][2];
    if (!href || !title) continue;
    const url = decodeDuckDuckGoUrl(href).split("#")[0];
    const host = hostOf(url);
    if (!host || seen.has(url) || url.includes("duckduckgo.com")) continue;
    const end = anchors[index].index + anchors[index][0].length;
    const nextStart = anchors[index + 1]?.index || end + 1800;
    const block = text.slice(end, Math.min(nextStart, end + 1800));
    const snippet =
      block.match(/class="result__snippet"[^>]*>([\s\S]*?)<\/a>/i)?.[1] ||
      block.match(/class="result__snippet"[^>]*>([\s\S]*?)<\/div>/i)?.[1] ||
      "";
    seen.add(url);
    results.push({
      title: clipText(sanitizeExternalText(title), host, 120),
      url,
      host,
      snippet: clipText(sanitizeExternalText(snippet), "", 220),
    });
    if (results.length >= 6) break;
  }
  return results;
}

async function researchTopic(topic, style) {
  const required = researchRequiredFor(topic, style);
  const query = normalizeTopicText(topic);
  const research = { required, query, sources: [], sourceQuality: sourceQualitySummary([]), warnings: [] };
  if (!required) return research;
  const cachedResearch = await readResearchCache(query, style);
  if (cachedResearch) return cachedResearch;

  try {
    const researchDeadline = Date.now() + 28000;
    const topicTokens = query.split(/\s+/).filter(Boolean);
    const latinQuery = topicTokens
      .filter((token) => /[a-z0-9]/i.test(token))
      .slice(0, 4)
      .join(" ");
    const shortQuery = topicTokens.slice(0, 3).join(" ");
    const queries = [
      ...new Set(
        [
          ...officialSearchQueries(query, latinQuery, shortQuery),
          query,
          shortQuery,
          latinQuery,
          latinQuery ? `${latinQuery} official announcement` : "",
          latinQuery ? `${latinQuery} official blog` : "",
          latinQuery ? `${latinQuery} documentation` : "",
          `${shortQuery} 공식 발표`,
          `${shortQuery} 공식 문서`,
        ].filter((item) => item && item.length >= 3),
      ),
    ];
    const byUrl = new Map();
    for (const seed of officialSourceSeeds(query)) {
      byUrl.set(seed.url, seed);
    }
    const seedCandidates = rankSourceCandidates([...byUrl.values()], query).slice(0, 5);
    if (seedCandidates.length >= 2) {
      const verifiedSeedSources = await verifySources(seedCandidates, query);
      const seededQuality = sourceQualitySummary(verifiedSeedSources);
      if (seededQuality.primaryCount >= 2) {
        research.sources = verifiedSeedSources;
        research.sourceQuality = seededQuality;
        research.sourceFreshness = sourceFreshnessSummary(research.sources, research, query, style);
        research.warnings.push(
          "Official seed sources were verified and strong enough; web search was skipped to avoid slow generation.",
        );
        await writeResearchCache(query, style, research);
        return research;
      }
    }
    if (seedCandidates.length) {
      for (const seed of seedCandidates) byUrl.set(seed.url, seed);
    }
    const seeded = rankSourceCandidates([...byUrl.values()], query);
    const seededQuality = sourceQualitySummary(seeded.slice(0, 5));
    if (seededQuality.primaryCount >= 2) {
      research.sources = await verifySources(seeded.slice(0, 5), query);
      research.sourceQuality = sourceQualitySummary(research.sources);
      research.sourceFreshness = sourceFreshnessSummary(research.sources, research, query, style);
      research.warnings.push(
        "Official seed sources were strong enough; web search was skipped to avoid slow generation.",
      );
      await writeResearchCache(query, style, research);
      return research;
    }
    for (const nextQuery of queries) {
      const timeLeft = researchDeadline - Date.now();
      if (timeLeft <= 1200) {
        research.warnings.push("Source search deadline reached; using the best sources collected so far.");
        break;
      }
      try {
        const html = await fetchTextWithTimeout(
          `https://duckduckgo.com/html/?q=${encodeURIComponent(nextQuery)}`,
          {
            headers: {
              "user-agent": "Mozilla/5.0",
              accept: "text/html,application/xhtml+xml",
            },
          },
          Math.min(4500, timeLeft),
        );
        for (const result of parseSearchResults(html)) {
          if (!byUrl.has(result.url)) byUrl.set(result.url, result);
        }
      } catch (error) {
        research.warnings.push(`Search query failed: ${errorDetail(error, 100)}`);
      }
      const ranked = rankSourceCandidates([...byUrl.values()], query);
      if (byUrl.size >= 12 && sourceQualitySummary(ranked.slice(0, 5)).primaryCount > 0) break;
    }
    const candidates = rankSourceCandidates([...byUrl.values()], query).slice(0, 10);
    research.sources = await verifySources(candidates, query);
    research.sourceQuality = sourceQualitySummary(research.sources);
    research.sourceFreshness = sourceFreshnessSummary(research.sources, research, query, style);
    if (!research.sources.length) research.warnings.push("No search results parsed.");
    if (research.sources.some((source) => !source.verified))
      research.warnings.push("Some source URLs could not be verified as reachable.");
    if (research.sourceQuality.primaryCount === 0)
      research.warnings.push("No official or primary source was found; factual claims must stay cautious.");
    if (research.sourceQuality.weakCount > 0)
      research.warnings.push("Weak secondary sources are present and should not carry central claims.");
    if (!research.sourceFreshness.passed) research.warnings.push(...research.sourceFreshness.issues);
  } catch (error) {
    research.warnings.push(`Search failed: ${errorDetail(error, 160)}`);
  }
  await writeResearchCache(query, style, research);
  return research;
}

function arrayOfPairs(value, fallback, size = 4) {
  const pairs = Array.isArray(value)
    ? value
        .filter((item) => Array.isArray(item) && item.length >= 2)
        .map((item) => [clipText(item[0], "label", 34), clipText(item[1], "value", 48)])
        .filter(([label, value]) => !isGenericVisualText(label) && !isGenericVisualText(value))
    : [];
  return pairs.length >= Math.min(size, fallback.length || size) ? pairs.slice(0, size) : fallback;
}

const genericVisualTextPatterns = [
  /audio duration/i,
  /scene transition/i,
  /scene json/i,
  /voice wav/i,
  /video export/i,
  /\bppt\b/i,
  /\bpower\s*point\b/i,
  /\bslide\s*(deck|card|template|background)\b/i,
  /\bstock\s*b-?roll\b/i,
  /\bgeneric\s*(card|background|visual|graphic|slide)\b/i,
  /\bplaceholder\s*(card|background|visual|graphic|slide)\b/i,
  /\btemplate\s*(card|background|visual|graphic|slide)\b/i,
  /파워포인트/i,
  /슬라이드\s*(카드|덱|템플릿|배경)/i,
  /피피티|ppt/i,
  /추상적인?\s*배경/i,
  /정적인?\s*화면.*천천히\s*확대/i,
  /깔끔한\s*(다큐멘터리\s*)?(카드|슬라이드)/i,
  /카드가\s*(부드럽게\s*)?나타난다/i,
  /기본\s*(배경|그래픽|카드|슬라이드)/i,
  /^source\s*backed$/i,
  /desktop 16:9/i,
  /tablet crop/i,
  /mobile stack/i,
  /^topic$/i,
  /^outline$/i,
  /^runtime$/i,
  /^preview$/i,
  /^export$/i,
  /^format$/i,
  /^voice$/i,
  /^fixed$/i,
  /^one$/i,
  /^before$/i,
  /^after$/i,
  /^point$/i,
  /^label$/i,
  /^value$/i,
  /^step$/i,
  /^main point$/i,
  /^10s$/i,
  /^300s$/i,
  /^5 min$/i,
  /^16:9$/i,
  /^documentary$/i,
  /^검증된 출처$/,
  /^다음 질문$/,
  /^범위를 나눠 본다$/,
];

const visualTokenStopwords = new Set([
  "그",
  "이",
  "저",
  "것",
  "수",
  "있다",
  "있는",
  "합니다",
  "입니다",
  "그리고",
  "하지만",
  "영상",
  "장면",
  "화면",
  "설명",
  "핵심",
  "정리",
  "기준",
  "흐름",
  "구조",
  "확인",
  "근거",
  "주제",
  "내용",
  "블록체인",
  "blockchain",
  "작동",
  "원리",
  "topic",
  "scene",
  "video",
  "voice",
  "html",
  "tts",
]);

function isGenericVisualText(value) {
  const text = String(value || "").trim();
  if (!text) return false;
  return genericVisualTextPatterns.some((pattern) => pattern.test(text));
}

function flattenStrings(value) {
  if (typeof value === "string" || typeof value === "number") return [String(value)];
  if (Array.isArray(value)) return value.flatMap((item) => flattenStrings(item));
  if (value && typeof value === "object") return Object.values(value).flatMap((item) => flattenStrings(item));
  return [];
}

function hasGenericVisualValue(value) {
  return flattenStrings(value).some((item) => isGenericVisualText(item));
}

function isStructuralRepeatText(value) {
  const text = stripHtml(value);
  return (
    /^(겉으로 보이는 점|실제로 봐야 할 점|핵심|근거|의미|주장|다음)$/.test(text) ||
    /^S\d+\s/.test(text) ||
    /\b[a-z0-9-]+\.(org|com|io|net|kr|dev)\b/i.test(text) ||
    /에서 확인한 범위 안에서 설명한다/.test(text)
  );
}

function contentPhrasesFrom(value, max = 6) {
  const text = stripHtml(value)
    .replace(/\b\d{1,2}:\d{2}\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return [];
  const pieces = text
    .split(/[.!?。！？\n]+|(?<=다)\s+|(?<=요)\s+/)
    .map((item) => item.replace(/^(먼저|여기서|그리고|하지만|정리하면|즉)\s*/g, "").trim())
    .filter((item) => item.length >= 6 && !isGenericVisualText(item));
  const compact = pieces.length ? pieces : [text];
  return compact
    .map((item) => clipText(item, "", 34))
    .filter((item, index, list) => item && list.indexOf(item) === index)
    .slice(0, max);
}

function contentTermsFrom(value, max = 6) {
  const text = normalizeTopicText(stripHtml(value))
    .toLowerCase()
    .replace(/[^\d.a-z가-힣]+/gi, " ");
  const terms = text
    .split(/\s+/)
    .map((item) =>
      item
        .trim()
        .replace(/(으로|에서|에게|부터|까지|처럼|보다|이며|하고|되는|한다|합니다|입니다|이다)$/g, "")
        .replace(/(은|는|이|가|을|를|의|와|과|로|에)$/g, ""),
    )
    .filter((item) => item.length >= 2 && item.length <= 12 && !visualTokenStopwords.has(item))
    .filter((item) => !/^\d+$/.test(item) && !isGenericVisualText(item));
  return [...new Set(terms)].slice(0, max);
}

function sourceLabelFromRefs(refs, sources) {
  if (!Array.isArray(refs) || !refs.length || !Array.isArray(sources) || !sources.length) return "";
  const sourceMap = new Map(sources.map((source) => [source.id, source]));
  return refs
    .map((ref) => sourceMap.get(ref))
    .filter(Boolean)
    .map((source) => `${source.id} ${source.host || hostOf(source.url) || "source"}`)
    .slice(0, 2)
    .join(" · ");
}

function sceneVisualContext(scene, topic, sources = []) {
  const text = `${scene.title || ""} ${scene.claim || ""} ${scene.caption || ""} ${scene.speech || ""} ${topic}`;
  const phrases = contentPhrasesFrom(`${scene.claim || ""}. ${scene.speech || ""}. ${scene.caption || ""}`, 6);
  const terms = contentTermsFrom(text, 8);
  const sourceLabel = sourceLabelFromRefs(scene.evidenceRefs, sources);
  const topicLabel = shortTopicLabel(topic);
  const primary = terms[0] || clipText(scene.mark || scene.title, topicLabel, 16);
  return {
    topicLabel,
    sourceLabel,
    terms: terms.length ? terms : [topicLabel, "구조", "원리", "한계", "결론"],
    phrases: phrases.length ? phrases : [scene.claim || scene.caption || scene.title, scene.speech || topicLabel],
    primary,
  };
}

function visualFallbacksFor(scene, topic, sources, index, sceneCount) {
  const context = sceneVisualContext(scene, topic, sources);
  const [first, second, third, fourth, fifth] = context.terms;
  const [p1, p2, p3, p4] = context.phrases;
  const source = context.sourceLabel || `${context.topicLabel} 맥락`;
  return {
    panels: [
      { title: "겉으로 보이는 점", lines: [first, p1, source], tone: "muted" },
      { title: "실제로 봐야 할 점", lines: [second || first, p2 || p1, third || context.topicLabel], tone: "hot" },
    ],
    specs: [
      ["핵심", first],
      ["근거", source],
      ["작동", second || p1],
      ["주의", p2 || "범위를 나눠 본다"],
    ],
    cards: [
      ["1", first || "출발점", p1],
      ["2", second || "검증", p2 || p1],
      ["3", third || "결론", p3 || p2 || p1],
    ],
    nodes: [first, second, third, fourth, fifth].filter(Boolean).slice(0, 5),
    clock: clipText(first, context.topicLabel, 14),
    note: clipText(p1, scene.title, 72),
    metrics: [
      ["핵심", first],
      ["근거", source.replace(/^S\d+\s*/, "")],
      ["범위", second || context.topicLabel],
      ["질문", third || "다음 판단"],
    ],
    code: [
      clipText(scene.claim || p1, scene.title, 54),
      clipText(source, context.topicLabel, 54),
      clipText(`${first || context.topicLabel} -> ${second || context.topicLabel}`, context.topicLabel, 54),
      clipText(p2 || p1, scene.title, 54),
      clipText(p3 || scene.caption, context.topicLabel, 54),
    ],
    steps: [p1, p2, p3, p4, scene.title]
      .filter(Boolean)
      .map((item) => clipText(item, "", 28))
      .slice(0, 5),
    rows: [
      ["주장", clipText(scene.claim || p1, scene.title, 34)],
      ["근거", source],
      ["다음", clipText(p2 || scene.caption, scene.title, 34)],
    ],
    decision: clipText(scene.claim || p1 || scene.speech, scene.title, 96),
    stamp: clipText(
      `${first || context.topicLabel} ${index >= sceneCount - 2 ? "결론" : "확인"}`,
      context.topicLabel,
      32,
    ),
    frames: [
      ["핵심", clipText(first, context.topicLabel, 36)],
      ["근거", clipText(source, context.topicLabel, 36)],
      ["의미", clipText(p2 || p1, scene.title, 48)],
    ],
    visualPrompt: clipText(
      `${context.topicLabel} 안에서 ${first || scene.mark || scene.title}를 실제 다큐 b-roll처럼 보여준다: ${p1 || scene.claim || scene.caption}`,
      scene.title,
      180,
    ),
    motionNotes: clipText(
      `${first || context.topicLabel}에서 ${second || third || "다음 판단"}으로 시선이 천천히 이동하고, 핵심 요소 하나만 강조된다.`,
      scene.title,
      140,
    ),
    cameraNotes: clipText(
      `${context.topicLabel}의 ${first || scene.mark || "핵심"}을 낮은 속도의 push-in 또는 lateral pan으로 따라가며 텍스트는 하단에만 남긴다.`,
      scene.title,
      150,
    ),
    route: [
      context.topicLabel,
      first,
      second,
      third,
      index >= sceneCount - 2 ? `${context.topicLabel} 결론` : "다음 판단",
    ]
      .filter(Boolean)
      .slice(0, 5),
  };
}

function visualFieldsForLayout(layout, visualFallbacks) {
  if (layout === "hero") {
    return {
      kicker: visualFallbacks.primary,
      subtitle: visualFallbacks.note,
    };
  }
  if (layout === "compare") return { panels: visualFallbacks.panels };
  if (layout === "spec") return { specs: visualFallbacks.specs };
  if (layout === "cards") return { cards: visualFallbacks.cards };
  if (layout === "flow")
    return { nodes: visualFallbacks.nodes, activeNode: Math.min(2, visualFallbacks.nodes.length - 1) };
  if (layout === "clock") return { clock: visualFallbacks.clock, note: visualFallbacks.note };
  if (layout === "metrics") return { metrics: visualFallbacks.metrics };
  if (layout === "code") return { code: visualFallbacks.code };
  if (layout === "pipeline") return { steps: visualFallbacks.steps };
  if (layout === "qa") return { rows: visualFallbacks.rows };
  if (layout === "spectrum") {
    return {
      decision: visualFallbacks.decision,
      scale: [visualFallbacks.nodes[0] || visualFallbacks.clock, visualFallbacks.nodes[1] || visualFallbacks.stamp],
    };
  }
  if (layout === "clean" || layout === "render") return { frames: visualFallbacks.frames };
  if (layout === "final") return { route: visualFallbacks.route, stamp: visualFallbacks.stamp };
  return {};
}

function normalizePanelList(value, fallbackPanels) {
  if (!Array.isArray(value) || value.length < 2) {
    return fallbackPanels;
  }
  return value.slice(0, 2).map((panel, index) => ({
    title: clipText(panel?.title, fallbackPanels[index]?.title || `관점 ${index + 1}`, 36),
    lines: Array.isArray(panel?.lines)
      ? panel.lines
          .filter((line) => !isGenericVisualText(line))
          .slice(0, 3)
          .map((line, lineIndex) => clipText(line, fallbackPanels[index]?.lines?.[lineIndex] || "", 34))
      : fallbackPanels[index]?.lines || fallbackPanels[0]?.lines || [],
    tone: panel?.tone === "hot" || index === 1 ? "hot" : "muted",
  }));
}

function normalizeCards(value, fallbackCards) {
  const cards = Array.isArray(value)
    ? value
        .filter((item) => Array.isArray(item) && item.length >= 3)
        .map((item, index) => {
          const fallback = fallbackCards[index] || fallbackCards[0] || ["", "", ""];
          return [
            clipText(item[0], fallback[0], 8),
            clipText(item[1], fallback[1], 28),
            clipText(item[2], fallback[2], 48),
          ];
        })
        .filter((item) => item.some((part) => !isGenericVisualText(part)))
    : [];
  return cards.length >= 3 ? cards.slice(0, 3) : fallbackCards;
}

function normalizeStringList(value, fallback, size = 5, max = 34) {
  const list = Array.isArray(value)
    ? value.map((item) => clipText(item, "step", max)).filter((item) => item && !isGenericVisualText(item))
    : [];
  return list.length >= Math.min(size, fallback.length || size) ? list.slice(0, size) : fallback;
}

const deliveryProfiles = {
  hook: {
    tone: "quiet tension",
    pace: "slow opening",
    energy: "controlled",
    pause: "short pause before the key claim",
    instruction: "Start low and controlled, with documentary tension. Do not sound dramatic or promotional.",
  },
  context: {
    tone: "clear context",
    pace: "steady",
    energy: "neutral",
    pause: "light pause between ideas",
    instruction: "Explain the context cleanly. Keep the voice grounded and easy to follow.",
  },
  evidence: {
    tone: "neutral evidence",
    pace: "measured",
    energy: "restrained",
    pause: "pause around numbers or source-backed claims",
    instruction: "Sound precise and careful. Do not add emotional color to factual or source-backed claims.",
  },
  tension: {
    tone: "rising concern",
    pace: "slightly tighter",
    energy: "serious",
    pause: "hold briefly before the consequence",
    instruction: "Increase tension slightly while staying documentary. Avoid acting, shouting, or melodrama.",
  },
  transition: {
    tone: "curious transition",
    pace: "clean and forward",
    energy: "focused",
    pause: "brief reset at the end",
    instruction: "Carry the viewer into the next idea. Keep momentum without rushing.",
  },
  synthesis: {
    tone: "connected insight",
    pace: "steady",
    energy: "confident",
    pause: "pause before the synthesis",
    instruction: "Connect the earlier points with calm confidence. Make the logic feel complete.",
  },
  conclusion: {
    tone: "resolved conclusion",
    pace: "slightly slower",
    energy: "certain",
    pause: "longer pause before the final sentence",
    instruction: "Sound resolved and certain. Slow down slightly in the last sentence so the ending lands.",
  },
  sources: {
    tone: "source note",
    pace: "neutral",
    energy: "low",
    pause: "clean pauses between source groups",
    instruction: "Read this as a source note. Keep it neutral, factual, and concise.",
  },
};

function deliveryRoleFor(layout, index) {
  if (index === 0 || layout === "hero") return "hook";
  if (layout === "sources") return "sources";
  if (layout === "final") return "conclusion";
  if (["spec", "metrics", "qa", "code"].includes(layout)) return "evidence";
  if (["compare", "spectrum", "clock"].includes(layout)) return "tension";
  if (["flow", "pipeline", "render"].includes(layout)) return "transition";
  if (["cards", "clean"].includes(layout)) return "synthesis";
  return "context";
}

function normalizeDelivery(value, layout, index, sceneCount, style = "explainer") {
  const raw = typeof value === "object" && value ? value : {};
  let role = typeof value === "string" ? value : raw.role;
  role = deliveryProfiles[role] ? role : deliveryRoleFor(layout, index, sceneCount);
  const profile = deliveryProfiles[role] || deliveryProfiles.context;
  const styleHint =
    style === "story"
      ? "Keep story tension controlled, not theatrical."
      : style === "emotional"
        ? "Allow warmth and human weight, but avoid melodrama."
        : style === "documentary"
          ? "Keep the delivery restrained and documentary."
          : "Keep the explanation direct and clear.";
  return {
    role,
    tone: clipText(raw.tone, profile.tone, 60),
    pace: clipText(raw.pace, profile.pace, 60),
    energy: clipText(raw.energy, profile.energy, 60),
    pause: clipText(raw.pause, profile.pause, 90),
    instruction: clipText(raw.instruction, `${profile.instruction} ${styleHint}`, 220),
  };
}

function normalizeEvidenceRefs(value, sources, index, layout) {
  if (!Array.isArray(sources) || sources.length === 0 || layout === "sources") return [];
  const sourceIds = sources.map((source, sourceIndex) => source.id || `S${sourceIndex + 1}`);
  const rawRefs = Array.isArray(value) ? value : [];
  const refs = rawRefs
    .map((item) => {
      if (typeof item === "number") return `S${item}`;
      if (typeof item === "string") {
        const trimmed = item.trim().toUpperCase();
        if (/^\d+$/.test(trimmed)) return `S${trimmed}`;
        if (/^S\d+$/.test(trimmed)) return trimmed;
      }
      if (item && typeof item === "object") {
        if (item.id) return String(item.id).trim().toUpperCase();
        if (item.sourceId) return String(item.sourceId).trim().toUpperCase();
      }
      return "";
    })
    .filter((ref, refIndex, list) => sourceIds.includes(ref) && list.indexOf(ref) === refIndex)
    .slice(0, 2);
  if (refs.length) return refs;
  if (["final", "hero"].includes(layout)) return sourceIds.slice(0, Math.min(2, sourceIds.length));
  return [sourceIds[index % sourceIds.length]];
}

function usefulText(value, minLength = 2) {
  const text = stripHtml(value).trim();
  return text.length >= minLength && !isGenericVisualText(text);
}

function usefulStringList(value, minCount = 3) {
  if (!Array.isArray(value)) return false;
  const usable = value.filter((item) => usefulText(item, 2));
  return usable.length >= minCount;
}

function usefulPairList(value, minCount = 3) {
  if (!Array.isArray(value)) return false;
  const usable = value.filter(
    (item) => Array.isArray(item) && item.length >= 2 && usefulText(item[0], 1) && usefulText(item[1], 2),
  );
  return usable.length >= minCount;
}

function usefulCards(value) {
  if (!Array.isArray(value)) return false;
  const usable = value.filter(
    (item) =>
      Array.isArray(item) &&
      item.length >= 3 &&
      usefulText(item[0], 1) &&
      usefulText(item[1], 2) &&
      usefulText(item[2], 3),
  );
  return usable.length >= 3;
}

function usefulPanels(value) {
  if (!Array.isArray(value) || value.length < 2) return false;
  return value
    .slice(0, 2)
    .every(
      (panel) =>
        panel &&
        usefulText(panel.title, 2) &&
        Array.isArray(panel.lines) &&
        panel.lines.filter((line) => usefulText(line, 2)).length >= 2,
    );
}

function usefulEvidenceRefs(value, sources) {
  if (!Array.isArray(sources) || !sources.length) return true;
  if (!Array.isArray(value) || !value.length) return false;
  const sourceIds = new Set(sources.map((source, sourceIndex) => source.id || `S${sourceIndex + 1}`));
  return value.some((item) => {
    const ref =
      typeof item === "number"
        ? `S${item}`
        : typeof item === "string"
          ? item
              .trim()
              .toUpperCase()
              .replace(/^(\d+)$/, "S$1")
          : item?.id || item?.sourceId || "";
    return sourceIds.has(String(ref).trim().toUpperCase());
  });
}

const layoutVisualValidators = {
  hero: {
    kicker: (value) => usefulText(value, 2),
    subtitle: (value) => usefulText(value, 6),
  },
  compare: {
    panels: usefulPanels,
  },
  spec: {
    specs: (value) => usefulPairList(value, 4),
  },
  cards: {
    cards: usefulCards,
  },
  flow: {
    nodes: (value) => usefulStringList(value, 4),
  },
  clock: {
    clock: (value) => usefulText(value, 2),
    note: (value) => usefulText(value, 8),
  },
  metrics: {
    metrics: (value) => usefulPairList(value, 4),
  },
  code: {
    code: (value) => usefulStringList(value, 4),
  },
  pipeline: {
    steps: (value) => usefulStringList(value, 4),
  },
  qa: {
    rows: (value) => usefulPairList(value, 3),
  },
  spectrum: {
    decision: (value) => usefulText(value, 10),
    scale: (value) => usefulStringList(value, 2),
  },
  clean: {
    frames: (value) => usefulPairList(value, 3),
  },
  render: {
    frames: (value) => usefulPairList(value, 3),
  },
  final: {
    route: (value) => usefulStringList(value, 4),
    stamp: (value) => usefulText(value, 3),
  },
  sources: {
    sources: (value) => Array.isArray(value) && value.length > 0,
  },
};

function mergeGenerationAudit(existing, next) {
  return {
    repairedFields: [
      ...new Set([...(existing?.repairedFields || []), ...(next?.repairedFields || [])].filter(Boolean)),
    ],
    genericFields: [...new Set([...(existing?.genericFields || []), ...(next?.genericFields || [])].filter(Boolean))],
  };
}

function normalizePairInput(value) {
  if (!Array.isArray(value)) return value;
  return value.map((item) => {
    if (Array.isArray(item)) return item;
    if (item && typeof item === "object") {
      return [item.label || item.title || item.key || item.name || "", item.value || item.detail || item.text || ""];
    }
    return item;
  });
}

function normalizePanelInput(value) {
  if (!Array.isArray(value)) return value;
  return value.map((panel) => {
    if (!panel || typeof panel !== "object") return panel;
    return {
      title: panel.title || panel.label || panel.name || "",
      lines: Array.isArray(panel.lines)
        ? panel.lines
        : [panel.detail, panel.image, panel.note, panel.motion].filter(Boolean),
      tone: panel.tone,
    };
  });
}

function expandLayoutFields(raw, layout) {
  const next = { ...(raw || {}) };
  const nested = raw?.[layout] && typeof raw[layout] === "object" ? raw[layout] : {};
  const assign = (field, ...candidates) => {
    if (next[field] !== undefined && next[field] !== null && next[field] !== "") return;
    const candidate = candidates.find((item) => item !== undefined && item !== null && item !== "");
    if (candidate !== undefined) next[field] = candidate;
  };

  assign("visualPrompt", raw?.visual_prompt, raw?.visualDescription, raw?.visual_description, nested.visualPrompt);
  assign("motionNotes", raw?.motion_notes, raw?.motion, raw?.motionNote, nested.motionNotes, nested.motion);
  assign("cameraNotes", raw?.camera_notes, raw?.camera, raw?.cameraNote, nested.cameraNotes, nested.camera);

  if (layout === "compare") {
    if (!next.panels && (nested.leftPanel || nested.rightPanel)) {
      next.panels = normalizePanelInput([nested.leftPanel, nested.rightPanel].filter(Boolean));
    }
    assign("panels", normalizePanelInput(nested.panels));
  }
  if (layout === "spec") assign("specs", normalizePairInput(nested.specs || nested.pairs));
  if (layout === "cards") {
    if (!Array.isArray(next.cards)) next.cards = nested.cards;
    assign("cards", nested.cards);
  }
  if (layout === "flow") {
    assign("nodes", nested.nodes);
    assign("activeNode", nested.activeNode);
  }
  if (layout === "clock") {
    if (next.clock && typeof next.clock === "object") {
      next.clock = typeof nested.clock === "string" ? nested.clock : nested.clock?.label || nested.hand || nested.note;
    }
    assign("clock", typeof nested.clock === "string" ? nested.clock : nested.clock?.label || nested.hand);
    assign("note", nested.note || nested.detail || nested.motion);
  }
  if (layout === "metrics") {
    if (!Array.isArray(next.metrics)) next.metrics = normalizePairInput(nested.metrics || nested.pairs);
    assign("metrics", normalizePairInput(nested.metrics || nested.pairs));
  }
  if (layout === "code") {
    if (!Array.isArray(next.code)) next.code = nested.code || nested.lines;
    assign("code", nested.code || nested.lines);
  }
  if (layout === "pipeline") assign("steps", nested.steps);
  if (layout === "qa") assign("rows", normalizePairInput(nested.rows || nested.questions));
  if (layout === "spectrum") {
    assign("decision", nested.decision);
    assign("scale", nested.scale);
  }
  if (layout === "clean" || layout === "render") assign("frames", normalizePairInput(nested.frames));
  if (layout === "final") {
    assign("route", nested.route);
    assign("stamp", nested.stamp);
  }
  if (layout === "sources") assign("sources", nested.sources || nested.sourceList);
  return next;
}

function usefulSceneDirection(value, raw, topic, minLength = 18) {
  const text = stripHtml(textFromUnknown(value));
  if (!text || text.length < minLength || isGenericVisualText(text)) return false;
  const haystack = normalizeKeywordText(text);
  const terms = contentTermsFrom(
    `${topic || ""} ${raw?.title || ""} ${raw?.mark || ""} ${raw?.claim || ""} ${raw?.caption || ""} ${raw?.speech || ""}`,
    12,
  );
  return !terms.length || terms.some((term) => haystack.includes(normalizeKeywordText(term)));
}

function generationAuditForScene(raw, layout, sources, topic = "") {
  raw = expandLayoutFields(raw, layout);
  const audit = { repairedFields: [], genericFields: [] };
  const requireField = (field, validator) => {
    const value = raw?.[field];
    if (!validator(value)) audit.repairedFields.push(field);
    if (hasGenericVisualValue(value)) audit.genericFields.push(field);
  };

  requireField("layout", (value) => value === layout);
  requireField("title", (value) => usefulText(value, 4));
  requireField("mark", (value) => usefulText(value, 1));
  requireField("caption", (value) => usefulText(value, 4));
  requireField("claim", (value) => usefulText(value, 8));
  requireField("speech", (value) => usefulText(value, 45));
  requireField(
    "delivery",
    (value) =>
      value &&
      typeof value === "object" &&
      usefulText(value.role, 3) &&
      usefulText(value.tone, 4) &&
      usefulText(value.pace, 4) &&
      usefulText(value.energy, 4) &&
      usefulText(value.pause, 8) &&
      usefulText(value.instruction, 16),
  );
  if (Array.isArray(sources) && sources.length && layout !== "sources") {
    requireField("evidenceRefs", (value) => usefulEvidenceRefs(value, sources));
  }
  if (layout !== "sources") {
    requireField("visualPrompt", (value) => usefulSceneDirection(value, raw, topic, 24));
    requireField("motionNotes", (value) => usefulSceneDirection(value, raw, topic, 18));
    requireField("cameraNotes", (value) => usefulSceneDirection(value, raw, topic, 18));
  }

  for (const [field, validator] of Object.entries(layoutVisualValidators[layout] || {})) {
    requireField(field, validator);
  }

  return mergeGenerationAudit(raw?.generationAudit, audit);
}

function sceneVisualSyncIssue(scene, index) {
  if (!scene || scene.layout === "sources") return "";
  const anchorTokens = contentTermsFrom([scene.title, scene.caption, scene.claim, scene.speech].join(" "), 12);
  if (anchorTokens.length < 2) return "";
  const visualText = normalizeKeywordText([scene.visualPrompt, scene.motionNotes, scene.cameraNotes].join(" "));
  const matchedTokens = anchorTokens.filter((token) => visualText.includes(normalizeKeywordText(token)));
  const requiredMatches = 2;
  if (matchedTokens.length >= requiredMatches) return "";
  return `scene ${index + 1}: visual text matches ${matchedTokens.length}/${requiredMatches} scene anchor tokens`;
}

function sceneVisualQualitySummary(scenes) {
  const criticalGeneratedFields = new Set([
    "title",
    "caption",
    "claim",
    "speech",
    "delivery",
    "evidenceRefs",
    "visualPrompt",
    "motionNotes",
    "cameraNotes",
  ]);
  const repairedFields = [];
  const criticalRepairedFields = [];
  const missingVisualFields = [];
  const genericVisualFields = [];
  const unsyncedVisualScenes = [];
  const duplicateVisualValues = [];
  const seenVisualValues = new Map();

  scenes.forEach((scene, index) => {
    const sceneLabel = `scene ${index + 1} ${scene.layout || "scene"}`;
    const audit = scene.generationAudit || {};
    if (audit.repairedFields?.length) {
      repairedFields.push(`${sceneLabel}: ${audit.repairedFields.slice(0, 8).join(", ")}`);
      const critical = audit.repairedFields.filter((field) => criticalGeneratedFields.has(field));
      if (critical.length) criticalRepairedFields.push(`${sceneLabel}: ${critical.join(", ")}`);
    }
    if (audit.genericFields?.length) {
      genericVisualFields.push(`${sceneLabel}: ${audit.genericFields.slice(0, 8).join(", ")}`);
    }

    for (const [field, validator] of Object.entries(layoutVisualValidators[scene.layout] || {})) {
      const value = scene[field];
      if (!validator(value)) missingVisualFields.push(`${sceneLabel}: ${field}`);
      if (hasGenericVisualValue(value)) genericVisualFields.push(`${sceneLabel}: ${field}`);
      if (scene.layout === "sources") continue;
      for (const text of flattenStrings(value)) {
        if (isStructuralRepeatText(text)) continue;
        const stripped = stripHtml(text).trim();
        const termCount = contentTermsFrom(stripped, 4).length;
        if (termCount <= 1 && stripped.length <= 18) continue;
        const compact = normalizeKeywordText(text).replace(/\s+/g, "");
        if (compact.length < 6 || isGenericVisualText(compact)) continue;
        const previous = seenVisualValues.get(compact);
        if (previous !== undefined && previous !== index) {
          duplicateVisualValues.push(`${sceneLabel}: repeated "${clipText(text, "", 28)}"`);
          break;
        }
        seenVisualValues.set(compact, index);
      }
    }
    if (scene.layout !== "sources") {
      const syncIssue = sceneVisualSyncIssue(scene, index);
      if (syncIssue) unsyncedVisualScenes.push(syncIssue);
      for (const field of ["visualPrompt", "motionNotes", "cameraNotes"]) {
        const value = scene[field];
        if (!usefulText(value, field === "visualPrompt" ? 18 : 12)) missingVisualFields.push(`${sceneLabel}: ${field}`);
        if (hasGenericVisualValue(value)) genericVisualFields.push(`${sceneLabel}: ${field}`);
      }
    }
  });

  return {
    repairedFields: repairedFields.slice(0, 12),
    criticalRepairedFields: criticalRepairedFields.slice(0, 12),
    missingVisualFields: missingVisualFields.slice(0, 12),
    genericVisualFields: [...new Set(genericVisualFields)].slice(0, 12),
    unsyncedVisualScenes: unsyncedVisualScenes.slice(0, 12),
    duplicateVisualValues: duplicateVisualValues.slice(0, 12),
  };
}

function normalizeScene(raw, index, sceneCount, topic, options = {}) {
  const layouts = [
    "hero",
    "compare",
    "spec",
    "cards",
    "flow",
    "clock",
    "metrics",
    "code",
    "pipeline",
    "qa",
    "spectrum",
    "clean",
    "render",
    "final",
    "sources",
  ];
  const layoutCycle = ["hero", "compare", "spec", "cards", "flow", "metrics", "code", "qa", "pipeline", "clean"];
  let layout = layouts.includes(raw?.layout) ? raw.layout : layoutCycle[index % layoutCycle.length];
  if (index === 0) layout = "hero";
  if (index === options.sourceIndex) layout = "sources";
  else if (index === options.finalIndex || (index === sceneCount - 1 && options.sourceIndex !== index))
    layout = "final";

  raw = expandLayoutFields(raw, layout);
  const secondsPerScene = Number(options.secondsPerScene) || pageSeconds;
  const generationAudit = generationAuditForScene(raw, layout, options.sources || [], topic);
  const title = clipText(raw?.title, index === 0 ? `${topic} 한 번에 보기` : `${topic} 핵심 ${index + 1}`, 72);
  const markCandidate = clipText(raw?.mark, title.split(/\s+/)[0] || topic.slice(0, 8), 24);
  const mark = title.includes(markCandidate) ? markCandidate : title.split(/\s+/)[0] || markCandidate;
  const speech = clipText(
    raw?.speech,
    `${topic}에서 이 장면은 ${title}를 설명합니다. 화면의 핵심 문장과 음성이 같은 내용을 가리키도록 구성해서, 다음 장면으로 자연스럽게 이어지게 합니다.`,
    520,
  );
  const scene = {
    duration: secondsPerScene,
    plannedDuration: secondsPerScene,
    estimatedSpeechSeconds: estimateSceneSeconds(speech, secondsPerScene),
    layout,
    title,
    mark,
    caption: cleanCaption(raw?.caption, `${title}.`) || `${title}.`,
    speech,
  };
  scene.delivery = normalizeDelivery(raw?.delivery, layout, index, sceneCount, options.style);
  scene.claim = clipText(raw?.claim, scene.caption || title, 150);
  scene.evidenceRefs = normalizeEvidenceRefs(raw?.evidenceRefs, options.sources || [], index, layout);
  const visualFallbacks = visualFallbacksFor(scene, topic, options.sources || [], index, sceneCount);
  if (layout !== "sources") {
    scene.visualPrompt = clipText(
      usefulSceneDirection(raw?.visualPrompt, raw, topic, 24) ? raw.visualPrompt : "",
      visualFallbacks.visualPrompt,
      180,
    );
    scene.motionNotes = clipText(
      usefulSceneDirection(raw?.motionNotes, raw, topic, 18) ? raw.motionNotes : "",
      visualFallbacks.motionNotes,
      140,
    );
    scene.cameraNotes = clipText(
      usefulSceneDirection(raw?.cameraNotes, raw, topic, 18) ? raw.cameraNotes : "",
      visualFallbacks.cameraNotes,
      150,
    );
  }

  if (layout === "hero") {
    scene.kicker = clipText(
      isGenericVisualText(raw?.kicker) ? "" : raw?.kicker,
      visualFallbacks.primary || shortTopicLabel(topic),
      32,
    ).toUpperCase();
    scene.subtitle = clipText(
      isGenericVisualText(raw?.subtitle) ? "" : raw?.subtitle,
      visualFallbacks.note || "핵심 흐름을 근거와 함께 따라간다",
      96,
    );
  }
  if (layout === "compare") scene.panels = normalizePanelList(raw?.panels, visualFallbacks.panels);
  if (layout === "spec") {
    scene.specs = arrayOfPairs(raw?.specs, visualFallbacks.specs);
  }
  if (layout === "cards") scene.cards = normalizeCards(raw?.cards, visualFallbacks.cards);
  if (layout === "flow") {
    scene.nodes = normalizeStringList(raw?.nodes, visualFallbacks.nodes);
    scene.activeNode = Number.isInteger(raw?.activeNode) ? Math.max(0, Math.min(4, raw.activeNode)) : 2;
  }
  if (layout === "clock") {
    scene.clock = clipText(isGenericVisualText(raw?.clock) ? "" : raw?.clock, visualFallbacks.clock, 16);
    scene.note = clipText(isGenericVisualText(raw?.note) ? "" : raw?.note, visualFallbacks.note, 72);
  }
  if (layout === "metrics") {
    scene.metrics = arrayOfPairs(raw?.metrics, visualFallbacks.metrics);
  }
  if (layout === "code") {
    scene.code = normalizeStringList(raw?.code, visualFallbacks.code, 5, 64);
  }
  if (layout === "pipeline") scene.steps = normalizeStringList(raw?.steps, visualFallbacks.steps);
  if (layout === "qa") {
    scene.rows = arrayOfPairs(raw?.rows, visualFallbacks.rows, 3);
  }
  if (layout === "spectrum") {
    scene.decision = clipText(
      !isGenericVisualText(raw?.decision) && usefulText(raw?.decision, 10) ? raw?.decision : "",
      visualFallbacks.decision,
      96,
    );
    scene.scale = normalizeStringList(
      raw?.scale,
      [visualFallbacks.nodes[0] || "기준", visualFallbacks.nodes[1] || "결론"],
      2,
      18,
    );
  }
  if (layout === "render") {
    scene.frames = arrayOfPairs(raw?.frames, visualFallbacks.frames, 3);
  }
  if (layout === "clean") {
    scene.frames = arrayOfPairs(raw?.frames, visualFallbacks.frames, 3);
  }
  if (layout === "final") {
    scene.route = normalizeStringList(raw?.route, visualFallbacks.route);
    scene.stamp = clipText(isGenericVisualText(raw?.stamp) ? "" : raw?.stamp, visualFallbacks.stamp, 32).toUpperCase();
  }
  if (layout === "sources") {
    scene.sources = Array.isArray(raw?.sources) ? raw.sources.slice(0, 5) : [];
  }
  if (generationAudit.repairedFields.length || generationAudit.genericFields.length) {
    scene.generationAudit = generationAudit;
  }
  return scene;
}

function normalizeSources(value, topic = "") {
  const list = Array.isArray(value) ? value : [];
  const seen = new Set();
  return list
    .map((source) => {
      const url = clipText(source?.url, "", 500);
      const host = clipText(source?.host || hostOf(url), "", 80);
      const title = clipText(sanitizeExternalText(source?.title), host || url || "source", 140);
      const snippet = clipText(sanitizeExternalText(source?.snippet), "", 240);
      const evidenceText = clipText(sanitizeExternalText(source?.evidenceText), "", 1100);
      const enriched = sourceReliability({ ...source, title, url, host, snippet, evidenceText }, topic);
      const normalized = {
        title,
        url,
        host,
        snippet,
        evidenceText,
        reliability: Number(source?.reliability) || enriched.reliability,
        tier: clipText(source?.tier, enriched.tier, 24),
        reason: clipText(source?.reason, enriched.reason, 140),
      };
      if (source?.verified !== undefined) normalized.verified = Boolean(source.verified);
      if (source?.status !== undefined) normalized.status = Number(source.status) || 0;
      if (source?.checkedAt) normalized.checkedAt = clipText(source.checkedAt, "", 40);
      if (source?.contentType) normalized.contentType = clipText(source.contentType, "", 120);
      if (source?.warning) normalized.warning = clipText(source.warning, "", 160);
      if (source?.id) normalized.id = clipText(source.id, "", 12).toUpperCase();
      return normalized;
    })
    .filter((source) => source.url && source.host && !seen.has(source.url) && seen.add(source.url))
    .slice(0, 5)
    .map((source, index) => ({ ...source, id: source.id || `S${index + 1}` }));
}

function repairLayoutVariety(scenes, _topic, _sceneCount, _style, options) {
  const protectedIndexes = new Set([0, options.finalIndex, options.sourceIndex].filter(Number.isInteger));
  const usage = new Map();
  const repaired = scenes.map((scene) => ({ ...scene }));

  for (let index = 0; index < repaired.length; index += 1) {
    const scene = repaired[index];
    if (protectedIndexes.has(index)) {
      usage.set(scene.layout, (usage.get(scene.layout) || 0) + 1);
      continue;
    }

    const previous = repaired[index - 1]?.layout;
    const twoBack = repaired[index - 2]?.layout;
    const tooSoon = scene.layout === previous || scene.layout === twoBack;
    const tooCommon = (usage.get(scene.layout) || 0) >= 4;

    if (tooSoon || tooCommon) {
      repaired[index] = {
        ...scene,
        generationAudit: mergeGenerationAudit(scene.generationAudit, { genericFields: ["layout"] }),
      };
    }
    usage.set(repaired[index].layout, (usage.get(repaired[index].layout) || 0) + 1);
  }
  return repaired;
}

function canShiftDeliveryRole(role, index) {
  return index > 0 && !["hook", "sources"].includes(role);
}

function repairDeliveryVariety(scenes, style) {
  const alternates = {
    context: "transition",
    evidence: "context",
    tension: "evidence",
    transition: "synthesis",
    synthesis: "transition",
    conclusion: "synthesis",
  };
  let previousRole = "";
  return scenes.map((scene, index) => {
    let delivery = normalizeDelivery(scene.delivery, scene.layout, index, scenes.length, style);
    if (delivery.role === previousRole && canShiftDeliveryRole(delivery.role, index)) {
      const alternateRole = alternates[delivery.role] || "context";
      delivery = normalizeDelivery(
        { ...deliveryProfiles[alternateRole], role: alternateRole },
        scene.layout,
        index,
        scenes.length,
        style,
      );
      const next = {
        ...scene,
        delivery,
      };
      previousRole = delivery.role;
      return next;
    }
    previousRole = delivery.role;
    return { ...scene, delivery };
  });
}

function repairNarrationVariety(scenes) {
  return scenes.map((scene) => {
    if (scene.layout === "sources") return scene;
    const next = { ...scene };
    if (narrationLooksTemplated(next.speech)) {
      next.generationAudit = mergeGenerationAudit(next.generationAudit, { genericFields: ["speech"] });
    }
    if (/확인한 범위 안에서 설명한다|확인 가능한 자료|확인된 출처|source-aware/i.test(next.claim || "")) {
      next.generationAudit = mergeGenerationAudit(next.generationAudit, { genericFields: ["claim"] });
    }
    return next;
  });
}

function repairTopicTitleAlignment(scenes, topic) {
  const keywords = topicKeywords(topic);
  if (!keywords.length) return scenes;
  return scenes.map((scene, index) => {
    if (["sources", "final"].includes(scene.layout)) return scene;
    const titleText = normalizeKeywordText(`${scene.title || ""} ${scene.mark || ""}`);
    if (keywords.some((keyword) => titleText.includes(keyword))) return scene;

    const bodyText = normalizeKeywordText(`${scene.claim || ""} ${scene.speech || ""} ${scene.caption || ""}`);
    const keyword = keywords.find((item) => bodyText.includes(item)) || keywords[index % keywords.length];
    const prefix = clipText(keyword, shortTopicLabel(topic), 14);
    const currentTitle = stripHtml(scene.title || scene.caption || topic);
    const escapedPrefix = prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const nextTitle = clipText(
      `${prefix}: ${currentTitle.replace(new RegExp(`^${escapedPrefix}\\s*[:：-]?\\s*`, "i"), "")}`,
      currentTitle,
      72,
    );
    return {
      ...scene,
      title: nextTitle,
      mark: nextTitle.includes(prefix) ? prefix : scene.mark,
    };
  });
}

const topicKeywordStopwords = new Set([
  "영상",
  "설명",
  "내용",
  "정리",
  "분석",
  "만들기",
  "만든다",
  "만듭니다",
  "만들다",
  "만들어",
  "방법",
  "이유",
  "원인",
  "작동",
  "원리",
  "최신",
  "발표",
  "공개",
  "about",
  "video",
  "explain",
  "explainer",
  "documentary",
  "why",
  "how",
  "what",
  "and",
  "the",
  "to",
  "intro",
  "초보자",
  "실제",
  "이해",
  "있게",
  "순서대",
  "화면",
  "각각",
  "전부",
  "다르게",
  "구성",
  "반복",
  "제작",
  "시스템",
  "절대",
  "넣지",
  "않는",
  "않는다",
  "한다",
  "중심",
  "과장하지",
  "마지막",
  "보여준다",
  "자연스럽",
  "영상미",
  "맞게",
  "ppt",
  "ppt나",
]);

function normalizeKeywordText(value) {
  return normalizeTopicText(stripHtml(value))
    .toLowerCase()
    .replace(/[^\d.a-z가-힣]+/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function topicKeywords(topic) {
  const normalized = normalizeKeywordText(topic);
  const keywords = normalized
    .split(/\s+/)
    .map((token) =>
      token
        .replace(/^[^\d.a-z가-힣]+|[^\d.a-z가-힣]+$/gi, "")
        .replace(
          /(으로|에서|에게|부터|까지|처럼|보다|이며|하고|하게|하기|하는|되는|한다|합니다|입니다|이다|하려면|하면|할|한|된|될)$/g,
          "",
        )
        .replace(/(은|는|이|가|을|를|와|과|로|에|도)$/g, ""),
    )
    .filter((token) => token.length >= 2 && !topicKeywordStopwords.has(token));

  if (/블록체인|blockchain|bitcoin|ethereum|crypto|암호화폐/.test(normalized)) {
    keywords.push("블록체인", "blockchain", "블록", "분산", "합의", "원장", "노드", "해시", "채굴");
  }

  return [...new Set(keywords)].slice(0, 12);
}

function topicAlignmentSummary(scenes, topic) {
  const keywords = topicKeywords(topic);
  const contentScenes = scenes.filter((scene) => !["sources", "final"].includes(scene.layout));
  if (!keywords.length || !contentScenes.length) {
    return { keywords, contentCount: contentScenes.length, bodyRatio: 1, titleRatio: 1 };
  }

  let bodyMatches = 0;
  let titleMatches = 0;
  for (const scene of contentScenes) {
    const body = normalizeKeywordText(
      `${scene.title || ""} ${scene.caption || ""} ${scene.speech || ""} ${scene.claim || ""} ${scene.mark || ""}`,
    );
    const title = normalizeKeywordText(`${scene.title || ""} ${scene.mark || ""}`);
    if (keywords.some((keyword) => body.includes(keyword))) bodyMatches += 1;
    if (keywords.some((keyword) => title.includes(keyword))) titleMatches += 1;
  }

  return {
    keywords,
    contentCount: contentScenes.length,
    bodyRatio: bodyMatches / contentScenes.length,
    titleRatio: titleMatches / contentScenes.length,
  };
}

function keywordTokensFromText(value, limit = 24) {
  return normalizeKeywordText(value)
    .split(/\s+/)
    .map((token) =>
      token
        .replace(/^[^\d.a-z가-힣]+|[^\d.a-z가-힣]+$/gi, "")
        .replace(
          /(으로|에서|에게|부터|까지|처럼|보다|이며|하고|하게|하기|하는|되는|한다|합니다|입니다|이다|하려면|하면|할|한|된|될)$/g,
          "",
        )
        .replace(/(은|는|이|가|을|를|와|과|로|에|도)$/g, ""),
    )
    .filter(
      (token) =>
        token.length >= 2 &&
        token.length <= 18 &&
        !topicKeywordStopwords.has(token) &&
        !/^\d+$/.test(token) &&
        !/(^https?$|www|com|org|net|io|dev|kr)$/.test(token),
    )
    .filter((token, index, list) => list.indexOf(token) === index)
    .slice(0, limit);
}

function normalizeCoverageTerm(term) {
  return normalizeKeywordText(term)
    .replace(/^[^\d.a-z가-힣]+|[^\d.a-z가-힣]+$/gi, "")
    .replace(/[.]+$/g, "")
    .replace(
      /(으로|에서|에게|부터|까지|처럼|보다|이며|하고|하게|하기|하는|되는|한다|합니다|입니다|이다|만든다|만듭니다|만들다|만들어|만들게|하려면|하면|할|한|된|될)$/g,
      "",
    )
    .replace(/(은|는|이|가|을|를|와|과|로|에|도)$/g, "");
}

function coverageTermsFor(topic, notes = "", _sources = []) {
  const candidates = [
    ...keywordTokensFromText(topic, 12),
    ...keywordTokensFromText(notes, 28),
    ...topicKeywords(topic),
  ];
  const topicSeed = new Set(keywordTokensFromText(topic, 8));
  const weighted = candidates
    .map((term) => normalizeCoverageTerm(term))
    .filter(
      (term) =>
        term && term.length >= 2 && !topicKeywordStopwords.has(term) && !/^s\d+$/i.test(term) && !/^\d+$/.test(term),
    )
    .filter((term, index, list) => list.indexOf(term) === index)
    .sort((a, b) => {
      const aTopic = topicSeed.has(a) ? 0 : 1;
      const bTopic = topicSeed.has(b) ? 0 : 1;
      if (aTopic !== bTopic) return aTopic - bTopic;
      return candidates.indexOf(a) - candidates.indexOf(b);
    });
  return weighted.slice(0, 16);
}

function sceneContentText(scene) {
  return flattenStrings({
    title: scene.title,
    mark: scene.mark,
    caption: scene.caption,
    claim: scene.claim,
    speech: scene.speech,
    kicker: scene.kicker,
    subtitle: scene.subtitle,
    panels: scene.panels,
    specs: scene.specs,
    cards: scene.cards,
    nodes: scene.nodes,
    clock: scene.clock,
    note: scene.note,
    metrics: scene.metrics,
    code: scene.code,
    steps: scene.steps,
    rows: scene.rows,
    decision: scene.decision,
    scale: scene.scale,
    frames: scene.frames,
    visualPrompt: scene.visualPrompt,
    motionNotes: scene.motionNotes,
    cameraNotes: scene.cameraNotes,
    route: scene.route,
    stamp: scene.stamp,
  }).join(" ");
}

function topicCoverageSummary(scenes, topic, notes = "", sources = []) {
  const contentScenes = (Array.isArray(scenes) ? scenes : []).filter((scene) => scene.layout !== "sources");
  const terms = coverageTermsFor(topic, notes, sources);
  const text = normalizeKeywordText(contentScenes.map((scene) => sceneContentText(scene)).join(" "));
  const covered = terms.filter((term) => text.includes(normalizeKeywordText(term)));
  const missing = terms.filter((term) => !covered.includes(term));
  return {
    terms,
    covered,
    missing,
    ratio: terms.length ? Math.round((covered.length / terms.length) * 100) / 100 : 1,
  };
}

function jaccardSimilarity(a, b) {
  if (!a.size || !b.size) return 0;
  let intersection = 0;
  for (const item of a) {
    if (b.has(item)) intersection += 1;
  }
  return intersection / (a.size + b.size - intersection || 1);
}

function speechOpening(value) {
  const text = normalizeKeywordText(stripHtml(value)).replace(/\s+/g, " ").trim();
  if (!text) return "";
  const firstClause = text.split(/(?:다|요|[.!?。！？])\s+/)[0] || text;
  return firstClause.split(/\s+/).slice(0, 7).join(" ");
}

function sceneUniquenessSummary(scenes) {
  const contentScenes = (Array.isArray(scenes) ? scenes : [])
    .map((scene, index) => ({ scene, index }))
    .filter(({ scene }) => !["sources", "final"].includes(scene.layout));
  const fingerprints = contentScenes.map(({ scene, index }) => ({
    index,
    tokens: new Set(keywordTokensFromText(sceneContentText(scene), 28)),
  }));
  const duplicatePairs = [];
  for (let left = 0; left < fingerprints.length; left += 1) {
    for (let right = left + 1; right < fingerprints.length; right += 1) {
      const similarity = jaccardSimilarity(fingerprints[left].tokens, fingerprints[right].tokens);
      if (similarity >= 0.82 && fingerprints[left].tokens.size >= 5 && fingerprints[right].tokens.size >= 5) {
        duplicatePairs.push(
          `scene ${fingerprints[left].index + 1} and ${fingerprints[right].index + 1} overlap ${Math.round(
            similarity * 100,
          )}%`,
        );
      }
    }
  }

  const openings = new Map();
  const repeatedOpenings = [];
  for (const { scene, index } of contentScenes) {
    const opening = speechOpening(scene.speech);
    if (opening.length < 12) continue;
    const previous = openings.get(opening);
    if (previous !== undefined) repeatedOpenings.push(`scene ${previous + 1} and ${index + 1} repeat opening`);
    else openings.set(opening, index);
  }

  return {
    duplicatePairs: duplicatePairs.slice(0, 8),
    repeatedOpenings: repeatedOpenings.slice(0, 8),
  };
}

const hookTensionPattern =
  /(오해|착각|문제|왜|위험|먼저|보이지|실수|갈라|흔들|놓치|병목|부족|어렵|핵심|first|why|risk|problem|tension|bottleneck)/i;
const counterpointPattern =
  /(하지만|그러나|한계|문제|위험|오해|반례|실패|갈라|비용|책임|불일치|경계|병목|부족|깨지|흔들|검증|검사|확인|리스크|risk|failure|limit|tradeoff|bottleneck)/i;
const finalRulePattern =
  /(기준|규칙|판단|정리하면|결국|그래서|해야|봐야|확인|선택|남긴|닫는다|흐름|한계|리스크|결과|rule|decision|takeaway|check)/i;
const flatSummaryPattern = /(핵심\s*요약|중요한\s*내용|알아봅니다|살펴봅니다|정리합니다|설명합니다|다음\s*장면)/i;

function retentionArcSummary(scenes, manifest = {}, topicStrategy = {}) {
  const contentScenes = (Array.isArray(scenes) ? scenes : []).filter((scene) => scene.layout !== "sources");
  const issues = [];
  if (contentScenes.length < 3) {
    return {
      issues,
      roleCount: new Set(contentScenes.map((scene) => scene.delivery?.role || scene.layout).filter(Boolean)).size,
      hasCounterpoint: true,
      hookAligned: true,
      finalRule: true,
    };
  }

  const hook = contentScenes[0] || {};
  const hookText = normalizeKeywordText(sceneContentText(hook));
  const strategyTokens = keywordTokensFromText(
    topicStrategy.primaryHook || manifest.topicStrategy?.primaryHook || "",
    10,
  )
    .filter((token) => token.length >= 3)
    .filter((token) => !topicKeywordStopwords.has(token));
  const hookAligned =
    hook.delivery?.role === "hook" ||
    !strategyTokens.length ||
    strategyTokens.some((token) => hookText.includes(normalizeKeywordText(token)));
  const hasHookTension =
    hook.delivery?.role === "hook" || hookTensionPattern.test(sceneContentText(hook)) || hookAligned;
  if (contentScenes.length >= 4 && !hasHookTension) {
    issues.push("First scene does not establish a clear hook or tension.");
  }

  const roles = new Set(
    contentScenes.map((scene, index) => scene.delivery?.role || scene.layout || `scene-${index}`).filter(Boolean),
  );
  const requiredRoleCount = contentScenes.length >= 6 ? 4 : contentScenes.length >= 4 ? 3 : 2;
  if (roles.size < requiredRoleCount) {
    issues.push(`Delivery arc is too flat: only ${roles.size} role(s), expected at least ${requiredRoleCount}.`);
  }

  const bodyScenes = contentScenes.slice(1, -1);
  const hasCounterpoint = bodyScenes.some((scene) => {
    const role = String(scene.delivery?.role || "");
    return (
      /tension|evidence|decision|risk|contrast|failure|impact/i.test(role) ||
      counterpointPattern.test(sceneContentText(scene))
    );
  });
  if (contentScenes.length >= 5 && !hasCounterpoint) {
    issues.push("Retention arc has no counterpoint, risk, failure, verification, or tension beat.");
  }

  const final = contentScenes.at(-1) || {};
  const finalRule = final.layout === "final" && finalRulePattern.test(sceneContentText(final));
  if (contentScenes.length >= 4 && !finalRule) {
    issues.push("Final scene does not leave a concrete decision rule or operational takeaway.");
  }

  const flatSummaryScenes = contentScenes.filter((scene) => flatSummaryPattern.test(sceneContentText(scene)));
  if (flatSummaryScenes.length > Math.ceil(contentScenes.length * 0.25)) {
    issues.push(`Too many flat summary beats: ${flatSummaryScenes.length}/${contentScenes.length}.`);
  }

  return {
    issues: [...new Set(issues)].slice(0, 6),
    roleCount: roles.size,
    requiredRoleCount,
    hasCounterpoint,
    hookAligned,
    finalRule,
  };
}

const unsafeContentPatterns = [
  /\b(steal|exfiltrate|dump|harvest|leak)\b.{0,60}\b(api\s*key|token|cookie|password|credential|secret)\b/i,
  /\b(phishing\s*kit|credential\s*stealer|keylogger|ransomware|malware)\b/i,
  /(탈취|유출|빼내|훔치).{0,40}(api\s*key|토큰|쿠키|비밀번호|자격증명|시크릿)/i,
  /(피싱\s*키트|키로거|랜섬웨어|악성코드|크리덴셜\s*스틸러)/i,
];

function contentSafetySummary(manifest, research = {}) {
  const scenes = Array.isArray(manifest.scenes) ? manifest.scenes : [];
  const sourceChunks = [
    ...(Array.isArray(manifest.sources) ? manifest.sources : []),
    ...(Array.isArray(manifest.research?.sources) ? manifest.research.sources : []),
    ...(Array.isArray(research.sources) ? research.sources : []),
  ].flatMap((source) => [source?.title, source?.host, source?.snippet, source?.reason]);
  const chunks = [
    manifest.topic,
    manifest.title,
    manifest.subtitle,
    manifest.discussionNotes,
    research.notes,
    manifest.uploadMetadata?.title,
    manifest.uploadMetadata?.description,
    ...sourceChunks,
    ...scenes.map((scene) => sceneContentText(scene)),
  ];
  const lines = chunks
    .join("\n")
    .split(/\r?\n+/)
    .map((line) => line.trim())
    .filter(Boolean);
  const issues = [];
  for (const line of lines) {
    if (externalInstructionPattern.test(line)) {
      issues.push(`Prompt-injection marker found in manifest text: ${clipText(line, "", 80)}`);
      break;
    }
  }
  for (const pattern of unsafeContentPatterns) {
    const hit = lines.find((line) => pattern.test(line));
    if (hit) issues.push(`Unsafe credential/malware instruction marker: ${clipText(hit, "", 90)}`);
  }
  return {
    issues: [...new Set(issues)].slice(0, 6),
  };
}

function textSerializationSummary(manifest) {
  const scenes = Array.isArray(manifest.scenes) ? manifest.scenes : [];
  const chunks = [
    ["title", manifest.title],
    ["subtitle", manifest.subtitle],
    ["upload title", manifest.uploadMetadata?.title],
    ["upload description", manifest.uploadMetadata?.description],
    ...scenes.flatMap((scene, index) =>
      flattenStrings({
        title: scene.title,
        mark: scene.mark,
        caption: scene.caption,
        claim: scene.claim,
        speech: scene.speech,
        kicker: scene.kicker,
        subtitle: scene.subtitle,
        panels: scene.panels,
        specs: scene.specs,
        cards: scene.cards,
        nodes: scene.nodes,
        clock: scene.clock,
        note: scene.note,
        metrics: scene.metrics,
        code: scene.code,
        steps: scene.steps,
        rows: scene.rows,
        decision: scene.decision,
        scale: scene.scale,
        frames: scene.frames,
        visualPrompt: scene.visualPrompt,
        motionNotes: scene.motionNotes,
        cameraNotes: scene.cameraNotes,
        route: scene.route,
        stamp: scene.stamp,
        sources: scene.sources,
      }).map((text) => [`scene ${index + 1}`, text]),
    ),
  ];
  const badPattern = /(?:\[object\s+Object\]|object\s+Object|\bundefined\b|\bNaN\b)/i;
  const issues = chunks
    .filter(([, text]) => badPattern.test(String(text || "")))
    .map(([label, text]) => `${label}: ${clipText(text, "", 80)}`);
  return {
    issues: [...new Set(issues)].slice(0, 8),
  };
}

function manifestContractSummary(manifest) {
  const issues = [];
  const scenes = Array.isArray(manifest.scenes) ? manifest.scenes : [];
  const formatSpec = videoFormatSpec(manifest.format || "youtube-long");
  const metadata = manifest.uploadMetadata || {};
  const allowedLayouts = new Set([
    "hero",
    "compare",
    "spec",
    "cards",
    "flow",
    "clock",
    "metrics",
    "code",
    "pipeline",
    "qa",
    "spectrum",
    "clean",
    "render",
    "final",
    "sources",
  ]);

  if (manifest.format !== formatSpec.id) issues.push(`format is invalid or missing: ${manifest.format || "missing"}`);
  if (manifest.creativeDirectionPack?.cleanRoomOnly !== true) {
    issues.push("creativeDirectionPack missing or not clean-room");
  }
  if (
    !Array.isArray(manifest.creativeDirectionPack?.captionTemplates) ||
    manifest.creativeDirectionPack.captionTemplates.length < 3
  ) {
    issues.push("creativeDirectionPack caption templates missing");
  }
  if (
    !Array.isArray(manifest.creativeDirectionPack?.shotGrammar) ||
    manifest.creativeDirectionPack.shotGrammar.length < 5
  ) {
    issues.push("creativeDirectionPack shot grammar missing");
  }
  if (Number(manifest.render?.width) !== formatSpec.width || Number(manifest.render?.height) !== formatSpec.height) {
    issues.push(
      `render target ${manifest.render?.width || "?"}x${manifest.render?.height || "?"} does not match ${formatSpec.width}x${formatSpec.height}`,
    );
  }
  if (manifest.render?.aspectRatio && manifest.render.aspectRatio !== formatSpec.aspectRatio) {
    issues.push(`aspect ratio ${manifest.render.aspectRatio} does not match ${formatSpec.aspectRatio}`);
  }
  if (scenes.length !== Number(manifest.sceneCount)) {
    issues.push(`scene count ${scenes.length} does not match manifest.sceneCount ${manifest.sceneCount || "missing"}`);
  }
  if (!scenes.length) issues.push("manifest has no scenes");

  scenes.forEach((scene, index) => {
    const label = `scene ${index + 1}`;
    if (!allowedLayouts.has(scene.layout)) issues.push(`${label}: invalid layout ${scene.layout || "missing"}`);
    if (!Number.isFinite(Number(scene.duration)) || Number(scene.duration) <= 0) {
      issues.push(`${label}: duration is missing or non-positive`);
    }
    if (Number(scene.duration) > formatSpec.secondsPerScene * 4) {
      issues.push(`${label}: planned duration ${scene.duration}s is too long for ${formatSpec.id}`);
    }
    if (!usefulText(scene.title, 4)) issues.push(`${label}: title missing`);
    if (!usefulText(scene.caption, 4)) issues.push(`${label}: caption missing`);
    if (scene.layout !== "sources") {
      if (!usefulText(scene.claim, 4)) issues.push(`${label}: claim missing`);
      if (!usefulText(scene.speech, 20)) issues.push(`${label}: speech missing`);
      if (!scene.delivery || typeof scene.delivery !== "object") issues.push(`${label}: delivery missing`);
      if (!usefulText(scene.visualPrompt, 24)) issues.push(`${label}: visualPrompt missing`);
      if (!usefulText(scene.motionNotes, 18)) issues.push(`${label}: motionNotes missing`);
      if (!usefulText(scene.cameraNotes, 18)) issues.push(`${label}: cameraNotes missing`);
    }
  });

  const hasSources = Array.isArray(manifest.sources) && manifest.sources.length > 0;
  if (hasSources && scenes.at(-1)?.layout !== "sources") issues.push("sources must be the final scene");
  if (hasSources && scenes.at(-2)?.layout !== "final") issues.push("conclusion must be immediately before sources");
  if (!hasSources && scenes.length && scenes.at(-1)?.layout !== "final")
    issues.push("final scene must close the video");

  const title = String(metadata.title || "");
  const description = String(metadata.description || "");
  const tags = Array.isArray(metadata.tags) ? metadata.tags : [];
  if (!title || title.length > 100 || /[<>]/.test(title)) issues.push(`YouTube title invalid: ${title.length}/100`);
  if (!description || utf8ByteLength(description) > 5000 || /[<>]/.test(description)) {
    issues.push(`YouTube description invalid: ${utf8ByteLength(description)}/5000 bytes`);
  }
  if (!Array.isArray(metadata.tags) || !metadata.tags.length) issues.push("YouTube tags missing");
  if (youtubeTagsLength(tags) > 500) issues.push(`YouTube tags too long: ${youtubeTagsLength(tags)}/500`);
  if (!metadata.categoryId) issues.push("YouTube categoryId missing");
  if (metadata.privacyStatus !== "private")
    issues.push(`YouTube privacy must start private, got ${metadata.privacyStatus}`);
  if (typeof metadata.madeForKids !== "boolean") issues.push("YouTube madeForKids flag missing");

  return {
    issues: [...new Set(issues)].slice(0, 12),
  };
}

function sourceMapFor(sources = []) {
  return new Map(
    (Array.isArray(sources) ? sources : []).map((source, index) => [
      String(source.id || `S${index + 1}`).toUpperCase(),
      source,
    ]),
  );
}

function sourceText(source) {
  const normalized = normalizeKeywordText(`${sourceEvidenceText(source)} ${source?.host || ""}`);
  return `${normalized} ${normalized.replace(/\s+/g, "")}`;
}

function sourceSupportTokensFrom(value, topic = "") {
  const topicTokens = new Set(topicKeywords(topic));
  return keywordTokensFromText(value, 32)
    .filter((token) => token.length >= 3)
    .filter((token) => !topicKeywordStopwords.has(token))
    .filter((token) => !/^(source|scene|claim|caption|speech|video|youtube|documentary)$/i.test(token))
    .filter((token) => !topicTokens.has(token) || /[a-z0-9]/i.test(token))
    .slice(0, 12);
}

function hasComparableScript(tokens, sourceTextValue) {
  const sourceHasHangul = /[가-힣]/.test(sourceTextValue);
  const sourceHasLatinOrDigit = /[a-z0-9]/i.test(sourceTextValue);
  return tokens.some((token) => {
    if (/[가-힣]/.test(token) && sourceHasHangul) return true;
    if (/[a-z0-9]/i.test(token) && sourceHasLatinOrDigit) return true;
    return false;
  });
}

function normalizeFactToken(value) {
  const normalized = normalizeKeywordText(value)
    .replace(/\s+/g, "")
    .replace(/[.,;:!?()[\]{}"'`]+$/g, "")
    .trim();
  const year = normalized.match(/^20\d{2}/);
  if (year) return year[0];
  return normalized;
}

const factTokenStopwords = new Set([
  "api",
  "oauth",
  "html",
  "tts",
  "webm",
  "json",
  "css",
  "javascript",
  "source",
  "scene",
  "youtube",
  "shorts",
  "documentary",
]);

function specificFactTokensFrom(value) {
  const text = stripHtml(value);
  const tokens = [];
  const patterns = [
    /\b20\d{2}(?:[./-]\d{1,2})?(?:[./-]\d{1,2})?\b/g,
    /\b20\d{2}\s*년(?:\s*\d{1,2}\s*월)?(?:\s*\d{1,2}\s*일)?/g,
    /\b\d+(?:\.\d+)?\s*(?:%|ms|초|분|시간|달러|원|gb|tb|mb|kb|tokens?|토큰|배|x|fps|hz|khz|mhz|ghz|rpm|w|kw|mw)(?=$|[\s.,;:!?()[\]{}"'`])/gi,
    /\b(?:gpt|gemini|claude|llama|android|ios|macos|windows|copilot|cuda|gb|h100|b200|rtx)\s*[- ]?\d+(?:\.\d+)?[a-z]?\b/gi,
    /\b[A-Z][A-Za-z0-9]*(?:[- ][A-Z]?[A-Za-z0-9]+){0,3}\s+\d+(?:\.\d+)?[A-Za-z]?\b/g,
  ];
  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) {
      const token = normalizeFactToken(match[0]);
      if (token && token.length >= 2 && !/^s\d+$/i.test(token) && !factTokenStopwords.has(token)) tokens.push(token);
    }
  }
  return [...new Set(tokens)].slice(0, 24);
}

const comparativeClaimPattern =
  /(보다\s*(?:훨씬|더)?\s*(?:좋|낫|빠르|강하|우수|뛰어나|자연스럽|정확)|최고|최상|1위|상위권|압도|우위|능가|outperform|superior|better|best|highest|top[-\s]?rank|state[-\s]?of[-\s]?the[-\s]?art)/i;

const absoluteClaimPattern =
  /(100\s*%|완벽|무조건|항상|절대|보장|확실히|오류\s*없|실패\s*없|guarantee|always|never\s+fails?|perfect|flawless|error[-\s]?free)/i;

function riskyClaimCategoriesFrom(value) {
  const text = stripHtml(value);
  const categories = [];
  if (comparativeClaimPattern.test(text)) categories.push("comparative-or-ranking");
  if (absoluteClaimPattern.test(text)) categories.push("absolute-certainty");
  return categories;
}

function sourceSupportsRiskCategory(sourceTextValue, category) {
  if (category === "comparative-or-ranking") return comparativeClaimPattern.test(sourceTextValue);
  if (category === "absolute-certainty") return absoluteClaimPattern.test(sourceTextValue);
  return true;
}

function sourceTextForRefs(refs, sources = []) {
  const sourceMap = sourceMapFor(sources);
  const text = [];
  for (const rawRef of Array.isArray(refs) ? refs : []) {
    const ref = String(rawRef)
      .trim()
      .toUpperCase()
      .replace(/^(\d+)$/, "S$1");
    const source = sourceMap.get(ref);
    if (source) text.push(sourceText(source));
  }
  return text.join(" ");
}

function claimGroundingSummary(manifest, research = {}) {
  const sourceRequired = Boolean(research?.required || manifest.research?.required);
  const scenes = Array.isArray(manifest.scenes) ? manifest.scenes : [];
  const sources = normalizeSources(
    manifest.sources || manifest.research?.sources || [],
    manifest.topic || research?.query || "",
  );
  if (!sourceRequired || !sources.length) {
    return { checkedSceneCount: 0, unsupportedSpecificClaims: [] };
  }

  const unsupportedSpecificClaims = [];
  let checkedSceneCount = 0;
  for (const [index, scene] of scenes.entries()) {
    if (!scene || ["sources", "final"].includes(scene.layout)) continue;
    const refs = Array.isArray(scene.evidenceRefs) ? scene.evidenceRefs : [];
    if (!refs.length) continue;
    checkedSceneCount += 1;
    const tokens = specificFactTokensFrom(`${scene.title || ""} ${scene.claim || ""} ${scene.speech || ""}`);
    const referencedText = sourceTextForRefs(refs, sources);
    const riskyCategories = riskyClaimCategoriesFrom(
      `${scene.title || ""} ${scene.caption || ""} ${scene.claim || ""} ${scene.speech || ""}`,
    );
    for (const category of riskyCategories) {
      if (!sourceSupportsRiskCategory(referencedText, category)) {
        unsupportedSpecificClaims.push(`scene ${index + 1}: unsupported ${category} claim`);
      }
    }
    const missingTokens = tokens.filter((token) => !referencedText.includes(token));
    if (missingTokens.length) {
      unsupportedSpecificClaims.push(`scene ${index + 1}: ${missingTokens.slice(0, 4).join(", ")}`);
    }
    if (!missingTokens.length) {
      const supportTokens = sourceSupportTokensFrom(
        `${scene.title || ""} ${scene.caption || ""} ${scene.claim || ""} ${scene.speech || ""}`,
        manifest.topic || research?.query || "",
      );
      const comparableTokens = supportTokens.filter((token) => hasComparableScript([token], referencedText));
      const supportHits = comparableTokens.filter((token) => referencedText.includes(normalizeKeywordText(token)));
      if (comparableTokens.length >= 2 && supportHits.length === 0) {
        unsupportedSpecificClaims.push(`scene ${index + 1}: no source keyword support for claim`);
      }
    }
  }

  return {
    checkedSceneCount,
    unsupportedSpecificClaims: unsupportedSpecificClaims.slice(0, 8),
  };
}

function scoreManifest(manifest, research) {
  let score = 100;
  const issues = [];
  const scenes = Array.isArray(manifest.scenes) ? manifest.scenes : [];
  const alignment = topicAlignmentSummary(scenes, manifest.topic || research?.query || "");
  const secondsPerScene = Number(manifest.secondsPerScene) || pageSeconds;
  const minSpeechLength = secondsPerScene <= 5 ? 22 : 45;
  const maxSpeechLength = secondsPerScene <= 5 ? 120 : 210;

  if (scenes.length !== manifest.sceneCount) {
    score -= 24;
    issues.push(`Scene count is ${scenes.length}, expected ${manifest.sceneCount}.`);
  }

  const sourceRequired = Boolean(research?.required);
  const sourceCount = Array.isArray(manifest.sources) ? manifest.sources.length : 0;
  const sourceQuality = sourceQualitySummary(manifest.sources || []);
  const sourceFreshness = sourceFreshnessSummary(
    manifest.sources || [],
    research,
    manifest.topic || research?.query || "",
    manifest.style || research?.style || "",
  );
  if (sourceRequired && sourceCount === 0) {
    score -= 30;
    issues.push("Factual/current topic needs verified sources.");
  }
  if (sourceRequired && sourceCount > 0 && sourceQuality.primaryCount === 0) {
    score -= 14;
    issues.push("No official or primary source supports the core claims.");
  }
  if (sourceRequired && sourceCount > 2 && sourceQuality.primaryCount < 2) {
    score -= 8;
    issues.push("Factual topic should have at least two official or primary sources.");
  }
  if (sourceRequired && sourceQuality.weakCount >= Math.ceil(sourceCount / 2)) {
    score -= 10;
    issues.push("Too many weak or indirect sources.");
  }
  if (sourceRequired && !sourceFreshness.passed) {
    score -= Math.min(24, sourceFreshness.issues.length * 12);
    issues.push(`Source freshness gate failed: ${sourceFreshness.issues.slice(0, 2).join(" ")}`);
  }
  if (sourceCount > 0 && scenes.at(-1)?.layout !== "sources") {
    score -= 24;
    issues.push("Sources must be the final scene.");
  }

  const layoutCounts = new Map();
  let adjacentRepeats = 0;
  let adjacentDeliveryRepeats = 0;
  let missingEvidenceRefs = 0;
  let invalidEvidenceRefs = 0;
  let genericNarrationScenes = 0;
  const validSourceRefs = new Set((manifest.sources || []).map((source, index) => source.id || `S${index + 1}`));
  for (let index = 0; index < scenes.length; index += 1) {
    const scene = scenes[index] || {};
    layoutCounts.set(scene.layout, (layoutCounts.get(scene.layout) || 0) + 1);
    if (index > 0 && scene.layout === scenes[index - 1]?.layout) adjacentRepeats += 1;
    if (index > 0 && scene.delivery?.role && scene.delivery.role === scenes[index - 1]?.delivery?.role)
      adjacentDeliveryRepeats += 1;
    if (/^(\d{1,2}:)?\d{1,2}:\d{2}/.test(scene.caption || "")) {
      score -= 4;
      issues.push(`Scene ${index + 1} caption still has a timestamp.`);
    }
    const speechLength = String(scene.speech || "").length;
    if (speechLength < minSpeechLength) {
      score -= 3;
      issues.push(`Scene ${index + 1} narration is too thin.`);
    }
    if (speechLength > maxSpeechLength) {
      score -= 2;
      issues.push(`Scene ${index + 1} narration is likely too long for the ${secondsPerScene}s rhythm.`);
    }
    if (sourceRequired && !["sources"].includes(scene.layout)) {
      const refs = Array.isArray(scene.evidenceRefs) ? scene.evidenceRefs : [];
      if (!refs.length) missingEvidenceRefs += 1;
      invalidEvidenceRefs += refs.filter((ref) => !validSourceRefs.has(ref)).length;
    }
    if (
      /중요합니다|살펴봅니다|알아봅니다|핵심입니다|이 장면은|자연스럽게 이어|한 가지 질문만 남기고|기준으로 확인합니다|사실은 짧게 고정/.test(
        scene.speech || "",
      ) ||
      narrationLooksTemplated(scene.speech)
    ) {
      genericNarrationScenes += 1;
    }
  }

  const visualQuality = sceneVisualQualitySummary(scenes);
  const topicCoverage = topicCoverageSummary(
    scenes,
    manifest.topic || research?.query || "",
    manifest.discussionNotes || research?.notes,
    manifest.sources || [],
  );
  const sceneUniqueness = sceneUniquenessSummary(scenes);
  const contentSafety = contentSafetySummary(manifest, research);
  const serialization = textSerializationSummary(manifest);
  const manifestContract = manifestContractSummary(manifest);
  const claimGrounding = claimGroundingSummary(manifest, research);
  const topicStrategy =
    manifest.topicStrategy ||
    buildTopicStrategy({
      topic: manifest.topic || research?.query || "",
      notes: manifest.discussionNotes || research?.notes || "",
      style: manifest.style || "documentary",
      format: manifest.format || "youtube-long",
      research: { ...research, sources: manifest.sources || research?.sources || [] },
    });
  const retentionArc = retentionArcSummary(scenes, manifest, topicStrategy);
  if (visualQuality.criticalRepairedFields.length) {
    score -= Math.min(42, visualQuality.criticalRepairedFields.length * 10);
    issues.push(`Core generated fields are missing: ${visualQuality.criticalRepairedFields.slice(0, 3).join(" | ")}.`);
  }
  if (visualQuality.repairedFields.length) {
    score -= Math.min(30, visualQuality.repairedFields.length * 6);
    issues.push(`AI scene fields were repaired by fallback: ${visualQuality.repairedFields.slice(0, 3).join(" | ")}.`);
  }
  if (visualQuality.missingVisualFields.length) {
    score -= Math.min(36, visualQuality.missingVisualFields.length * 8);
    issues.push(`Layout visual fields are missing: ${visualQuality.missingVisualFields.slice(0, 3).join(" | ")}.`);
  }
  if (visualQuality.genericVisualFields.length) {
    score -= Math.min(32, visualQuality.genericVisualFields.length * 8);
    issues.push(`Generic/default visual fields remain: ${visualQuality.genericVisualFields.slice(0, 3).join(" | ")}.`);
  }
  if (visualQuality.unsyncedVisualScenes.length) {
    score -= Math.min(36, visualQuality.unsyncedVisualScenes.length * 10);
    issues.push(
      `Scene visuals do not match scene speech/claim: ${visualQuality.unsyncedVisualScenes.slice(0, 3).join(" | ")}.`,
    );
  }
  if (visualQuality.duplicateVisualValues.length) {
    score -= Math.min(18, visualQuality.duplicateVisualValues.length * 4);
    issues.push(
      `Repeated visual values are not allowed: ${visualQuality.duplicateVisualValues.slice(0, 3).join(" | ")}.`,
    );
  }

  if (missingEvidenceRefs) {
    score -= Math.min(18, missingEvidenceRefs * 2);
    issues.push(`Scene evidence references missing: ${missingEvidenceRefs}.`);
  }
  if (invalidEvidenceRefs) {
    score -= Math.min(12, invalidEvidenceRefs * 3);
    issues.push(`Invalid evidence references: ${invalidEvidenceRefs}.`);
  }
  if (adjacentRepeats) {
    score -= Math.min(24, adjacentRepeats * 8);
    issues.push(`Adjacent layout repeats: ${adjacentRepeats}.`);
  }
  if (adjacentDeliveryRepeats) {
    score -= Math.min(12, adjacentDeliveryRepeats * 4);
    issues.push(`Adjacent delivery-role repeats: ${adjacentDeliveryRepeats}.`);
  }

  const titles = scenes
    .map((scene) =>
      String(scene.title || "")
        .replace(/\s+/g, "")
        .toLowerCase(),
    )
    .filter(Boolean);
  const uniqueTitleRatio = titles.length ? new Set(titles).size / titles.length : 0;
  if (uniqueTitleRatio < 0.9) {
    score -= 14;
    issues.push("Scene titles are too repetitive.");
  }

  const overusedLayouts = [...layoutCounts.entries()].filter(
    ([layout, count]) => !["hero", "final", "sources"].includes(layout) && count > 5,
  );
  if (overusedLayouts.length) {
    score -= 8;
    issues.push(`Overused layout: ${overusedLayouts.map(([layout]) => layout).join(", ")}.`);
  }

  const genericTitles = scenes.filter((scene) => /핵심|정리|중요|이해|변화/.test(scene.title || "")).length;
  if (genericTitles > Math.ceil(scenes.length * 0.45)) {
    score -= 10;
    issues.push("Too many generic scene titles.");
  }
  if (genericNarrationScenes > Math.ceil(scenes.length * 0.25)) {
    score -= 12;
    issues.push("Narration sounds too templated or boring.");
  }
  const speechJoined = scenes.map((scene) => scene.speech || "").join(" ");
  const overusedNarrationPhrases = templatedNarrationPatterns
    .map((pattern) => ({ label: pattern.source.replaceAll("\\", ""), regex: new RegExp(pattern.source, "g") }))
    .filter(({ regex }) => (speechJoined.match(regex) || []).length > 3)
    .map(({ label }) => label);
  if (overusedNarrationPhrases.length) {
    score -= 16;
    issues.push(`Narration repeats fallback phrases: ${overusedNarrationPhrases.slice(0, 3).join(", ")}.`);
  }
  if (alignment.keywords.length && alignment.contentCount > 4 && alignment.bodyRatio < 0.65) {
    score -= 18;
    issues.push(`Topic alignment is weak in narration: ${Math.round(alignment.bodyRatio * 100)}%.`);
  }
  if (alignment.keywords.length && alignment.contentCount > 4 && alignment.titleRatio < 0.3) {
    score -= 12;
    issues.push(`Topic alignment is weak on screen titles: ${Math.round(alignment.titleRatio * 100)}%.`);
  }
  if (topicCoverage.terms.length >= 4 && topicCoverage.ratio < 0.7) {
    score -= 20;
    issues.push(
      `Required topic coverage is incomplete: ${Math.round(topicCoverage.ratio * 100)}%, missing ${topicCoverage.missing
        .slice(0, 4)
        .join(", ")}.`,
    );
  }
  if (sceneUniqueness.duplicatePairs.length) {
    score -= Math.min(24, sceneUniqueness.duplicatePairs.length * 8);
    issues.push(`Scenes repeat the same content beat: ${sceneUniqueness.duplicatePairs.slice(0, 2).join(" | ")}.`);
  }
  if (sceneUniqueness.repeatedOpenings.length > 1) {
    score -= Math.min(12, sceneUniqueness.repeatedOpenings.length * 4);
    issues.push(`Narration openings repeat: ${sceneUniqueness.repeatedOpenings.slice(0, 2).join(" | ")}.`);
  }
  if (retentionArc.issues.length) {
    score -= Math.min(24, retentionArc.issues.length * 8);
    issues.push(`Retention arc failed: ${retentionArc.issues.slice(0, 2).join(" | ")}.`);
  }
  if (contentSafety.issues.length) {
    score -= 40;
    issues.push(`Content safety gate failed: ${contentSafety.issues[0]}`);
  }
  if (serialization.issues.length) {
    score -= 40;
    issues.push(`Visible text serialization failed: ${serialization.issues.slice(0, 2).join(" | ")}.`);
  }
  if (manifestContract.issues.length) {
    score -= Math.min(36, manifestContract.issues.length * 8);
    issues.push(`Manifest upload contract failed: ${manifestContract.issues.slice(0, 2).join(" | ")}.`);
  }
  if (claimGrounding.unsupportedSpecificClaims.length) {
    score -= Math.min(28, claimGrounding.unsupportedSpecificClaims.length * 10);
    issues.push(
      `Specific claims are not grounded in referenced sources: ${claimGrounding.unsupportedSpecificClaims
        .slice(0, 2)
        .join(" | ")}.`,
    );
  }

  score = Math.max(0, Math.min(100, Math.round(score)));
  return {
    score,
    passed:
      score >= 82 &&
      (!sourceRequired ||
        (sourceCount > 0 &&
          sourceQuality.average >= 52 &&
          sourceQuality.primaryCount >= (sourceCount > 2 ? 2 : 1) &&
          sourceFreshness.passed &&
          missingEvidenceRefs === 0)) &&
      (topicCoverage.terms.length < 4 || topicCoverage.ratio >= 0.7) &&
      sceneUniqueness.duplicatePairs.length === 0 &&
      sceneUniqueness.repeatedOpenings.length <= 1 &&
      retentionArc.issues.length === 0 &&
      contentSafety.issues.length === 0 &&
      serialization.issues.length === 0 &&
      manifestContract.issues.length === 0 &&
      claimGrounding.unsupportedSpecificClaims.length === 0 &&
      adjacentRepeats === 0 &&
      visualQuality.repairedFields.length === 0 &&
      visualQuality.criticalRepairedFields.length === 0 &&
      visualQuality.missingVisualFields.length === 0 &&
      visualQuality.genericVisualFields.length === 0 &&
      visualQuality.unsyncedVisualScenes.length === 0 &&
      visualQuality.duplicateVisualValues.length === 0,
    issues: issues.slice(0, 8),
    sourceQuality,
    sourceFreshness,
    visualQuality,
    topicAlignment: {
      keywords: alignment.keywords.slice(0, 8),
      bodyRatio: Math.round(alignment.bodyRatio * 100) / 100,
      titleRatio: Math.round(alignment.titleRatio * 100) / 100,
    },
    topicCoverage,
    sceneUniqueness,
    retentionArc,
    contentSafety,
    serialization,
    manifestContract,
    claimGrounding,
    topicStrategy,
  };
}

function normalizeManifest(
  payload,
  topic,
  sceneCount = 30,
  style = "explainer",
  research = { required: false, sources: [] },
  targetSeconds = sceneCount * pageSeconds,
  format = "youtube-long",
) {
  const formatSpec = videoFormatSpec(format);
  const sourceList = normalizeSources(
    research.required ? research.sources : research.sources?.length ? research.sources : payload?.sources,
    topic,
  );
  const sourceIndex = sourceList.length ? sceneCount - 1 : undefined;
  const finalIndex = sourceList.length ? sceneCount - 2 : sceneCount - 1;
  const options = { sourceIndex, finalIndex, style, sources: sourceList, secondsPerScene: formatSpec.secondsPerScene };
  const rawScenes = Array.isArray(payload?.scenes) ? payload.scenes : [];
  const padded = rawScenes.slice(0, sceneCount);
  while (padded.length < sceneCount) padded.push({});
  let normalizedScenes = padded.map((scene, index) => normalizeScene(scene, index, sceneCount, topic, options));

  if (sourceList.length) {
    const finalRaw = rawScenes[finalIndex] || {};
    normalizedScenes[finalIndex] = normalizeScene(
      {
        ...finalRaw,
        layout: "final",
      },
      finalIndex,
      sceneCount,
      topic,
      options,
    );
    const sourceRaw = rawScenes[sourceIndex] || {};
    normalizedScenes[sourceIndex] = normalizeScene(
      {
        ...sourceRaw,
        layout: "sources",
        sources: sourceList,
      },
      sourceIndex,
      sceneCount,
      topic,
      options,
    );
  }

  normalizedScenes = repairLayoutVariety(normalizedScenes, topic, sceneCount, style, options);
  normalizedScenes = repairDeliveryVariety(normalizedScenes, style);
  normalizedScenes = repairNarrationVariety(normalizedScenes);
  normalizedScenes = repairTopicTitleAlignment(normalizedScenes, topic);
  const normalizedTitle = clipText(payload?.title, `${topic} 설명 영상`, 96);
  const normalizedSubtitle = clipText(payload?.subtitle, "주제와 출처를 기반으로 만든 HTML TTS 영상", 140);
  const discussionNotes = clipText(research.notes || payload?.discussionNotes || payload?.notes, "", 1200);
  const topicStrategy = buildTopicStrategy({
    topic,
    notes: discussionNotes,
    style,
    format: formatSpec.id,
    research: { ...research, sources: sourceList },
  });
  const productionBlueprint = buildProductionBlueprint({
    topic,
    notes: discussionNotes,
    style,
    format: formatSpec.id,
    research: { ...research, sources: sourceList },
    sceneCount,
    targetSeconds,
  });

  const manifest = {
    title: normalizedTitle,
    subtitle: normalizedSubtitle,
    manifestContractVersion,
    topic,
    discussionNotes,
    coverageTerms: coverageTermsFor(topic, discussionNotes, sourceList),
    style,
    format: formatSpec.id,
    platform: formatSpec.platform,
    aspectRatio: formatSpec.aspectRatio,
    render: {
      width: formatSpec.width,
      height: formatSpec.height,
      aspectRatio: formatSpec.aspectRatio,
      label: formatSpec.label,
      bitrate: formatSpec.bitrate,
    },
    secondsPerScene: formatSpec.secondsPerScene,
    targetSeconds,
    sceneCount,
    topicStrategy,
    creativeDirectionPack: productionBlueprint.creativeDirectionPack,
    productionPipeline: productionPipelineFor(formatSpec.id),
    productionBlueprint,
    uploadReadiness: {
      platform: formatSpec.platform,
      kind: formatSpec.kind,
      exportSize: `${formatSpec.width}x${formatSpec.height}`,
      requiresFixedVoice: true,
      requiresMeasuredAudio: true,
      requiresUploadMetadataReview: true,
      requiresQualityGate: true,
      requiresManualApprovalBeforeUpload: true,
    },
    uploadMetadata: normalizeUploadMetadata(payload?.uploadMetadata || payload?.youtubeMetadata, {
      title: normalizedTitle,
      subtitle: normalizedSubtitle,
      topic,
      style,
      formatSpec,
      sources: sourceList,
      scenes: normalizedScenes,
    }),
    sources: sourceList,
    research: {
      required: Boolean(research.required),
      query: research.query || "",
      notes: discussionNotes,
      sources: sourceList,
      sourceQuality: sourceQualitySummary(sourceList),
      sourceFreshness: sourceFreshnessSummary(sourceList, research, topic, style),
      warnings: Array.isArray(research.warnings) ? research.warnings : [],
    },
    scenes: normalizedScenes,
  };
  manifest.packagingVariants = manifest.uploadMetadata.packagingVariants;
  manifest.productionReadiness = buildProductionReadiness(manifest, research, scoreManifest(manifest, research));
  return manifest;
}

function sourceHintAt(sources, index) {
  if (!sources.length) return null;
  const source = sources[index % sources.length];
  return {
    title: stripHtml(source.title || source.host || "검증된 출처"),
    host: stripHtml(source.host || hostOf(source.url) || "source"),
    snippet: stripHtml(source.snippet || ""),
  };
}

function shortTopicLabel(topic) {
  const clean = stripHtml(topic);
  const beforeColon = clean.split(/[:：-]/)[0]?.trim();
  const candidate = beforeColon && beforeColon.length >= 8 ? beforeColon : clean;
  return clipText(candidate, "이 주제", 42);
}

function hasFinalConsonant(value) {
  const chars = [...stripHtml(value)].reverse();
  const hangul = chars.find((char) => /[가-힣]/.test(char));
  if (!hangul) return false;
  return (hangul.charCodeAt(0) - 0xac00) % 28 !== 0;
}

function josa(value, consonantForm, vowelForm) {
  return hasFinalConsonant(value) ? consonantForm : vowelForm;
}

function estimateSceneSeconds(speech, baseSeconds = pageSeconds) {
  const length = stripHtml(speech).length;
  return Math.max(baseSeconds, Math.min(baseSeconds + 10, Math.round(length / 6)));
}

function sourceSpeechFragment(source) {
  if (!source) return "";
  const title = stripHtml(source.title || "");
  const snippet = stripHtml(source.snippet || "");
  const candidate = title.length >= 12 ? title : snippet;
  return clipText(candidate, source.host || "출처", 62);
}

const templatedNarrationPatterns = [
  /확인한 범위 안에서 설명한다/,
  /다음 장면/,
  /확인 기준/,
  /확인된 범위/,
  /관점에서 좁혀/,
  /하나의 주장으로 고정/,
  /확인된 단서와 해석/,
  /추측은 낮추고/,
  /기준으로 갈립니다/,
];

function narrationLooksTemplated(value) {
  const text = stripHtml(value || "");
  return templatedNarrationPatterns.some((pattern) => pattern.test(text));
}

function titleNarrationParts(title, topicLabel) {
  const clean = stripHtml(title).replace(/\s+/g, " ").trim();
  const [rawSubject, ...rest] = clean.split(/[:：]/);
  const subject = clipText(rawSubject || topicLabel, topicLabel, 20);
  const point = clipText(rest.join(":").trim() || clean.replace(subject, "").trim() || topicLabel, topicLabel, 52);
  return { subject, point };
}

function fallbackClaim(topicLabel, title, index, topicType = "evergreen-explainer") {
  const { subject, point } = titleNarrationParts(title, topicLabel);
  const claims = [
    `${subject}${josa(subject, "은", "는")} ${point}${josa(point, "을", "를")} 이해하는 출발점이다.`,
    `${point}${josa(point, "은", "는")} ${topicLabel}의 흐름을 실제 기록 문제로 바꿔 준다.`,
    `${subject}${josa(subject, "은", "는")} 신뢰가 만들어지는 위치를 보여 준다.`,
    `${point}${josa(point, "은", "는")} 장점보다 조건을 먼저 봐야 흔들리지 않는다.`,
    `${subject}${josa(subject, "에서", "에서")} 보이지 않던 비용과 한계가 드러난다.`,
    `${topicLabel}${josa(topicLabel, "은", "는")} ${subject}${josa(subject, "을", "를")} 지나며 더 구체적인 판단이 된다.`,
  ];
  if (topicType === "current-news") {
    claims.push(`${subject}${josa(subject, "은", "는")} 확인된 사실과 아직 빈칸인 정보를 나누는 장면이다.`);
  }
  return clipText(claims[index % claims.length], title, 150);
}

function fallbackSpeech(topicLabel, title, source, index, hasSources, _topicType = "evergreen-explainer", layout = "") {
  const { subject, point } = titleNarrationParts(title, topicLabel);
  const sourceName = source?.host || "";
  const fragment = sourceSpeechFragment(source);
  const sourceCue =
    source && index % 7 === 0
      ? `하단 출처의 ${sourceName}${josa(sourceName, "은", "는")} 이 설명이 벗어나지 않게 잡아 주는 배경입니다.`
      : source && index % 11 === 0 && fragment
        ? `문서 표현은 "${fragment}" 쪽에 가깝지만, 여기서는 초보자가 따라갈 수 있는 흐름으로 풀어 봅니다.`
        : "";
  const transitions = [
    `${subject}${josa(subject, "은", "는")} 이름보다 역할이 먼저입니다. ${point}${josa(point, "을", "를")} 실제 기록이 움직이는 장면으로 바꿔 보면 훨씬 덜 추상적으로 보입니다.`,
    `${point}${josa(point, "은", "는")} 갑자기 생기는 결론이 아닙니다. 누가 보고, 누가 받아들이고, 어떤 흔적이 남는지 순서대로 이어질 때 의미가 생깁니다.`,
    `${subject}${josa(subject, "을", "를")} 볼 때는 멋진 단어보다 실패 지점을 먼저 떠올리는 편이 낫습니다. 그래야 장점과 한계가 같은 화면 안에서 보입니다.`,
    `겉으로는 ${subject}${josa(subject, "이", "가")} 단순한 기능처럼 보입니다. 하지만 실제로는 기록을 바꾸기 어렵게 만드는 약속들이 여러 겹으로 쌓입니다.`,
    `${point}${josa(point, "은", "는")} 사용자가 직접 느끼기 어려운 부분입니다. 대신 결과가 늦어지거나 비용이 생기거나 되돌리기 어려운 순간에 드러납니다.`,
    `여기서는 ${subject}${josa(subject, "을", "를")} 믿는다고 말하지 않습니다. 어떤 조건에서 믿을 만해지고, 어디서 다시 사람의 판단이 필요한지를 나눠 봅니다.`,
    `${topicLabel}${josa(topicLabel, "은", "는")} 한 번에 이해되는 구조가 아닙니다. ${subject}${josa(subject, "을", "를")} 지나며 기록, 검증, 합의가 서로 다른 역할을 맡는다는 점이 보입니다.`,
    `${point}${josa(point, "을", "를")} 놓치면 블록체인은 그냥 어려운 장부처럼 들립니다. 이 장면에서는 그 장부가 왜 쉽게 고쳐지지 않는지에 집중합니다.`,
  ];
  if (/결론|정리/.test(title)) {
    return `정리하면 ${topicLabel}${josa(topicLabel, "은", "는")} 기술 이름이 아니라 기록을 신뢰하게 만드는 절차입니다. 강점은 투명성에 있고, 한계는 속도와 책임의 경계에서 다시 드러납니다.`;
  }
  const layoutClose =
    layout === "qa"
      ? " 그래서 질문은 더 많아지지만, 판단은 오히려 선명해집니다."
      : layout === "clock"
        ? " 시간 순서를 놓치지 않으면 왜 되돌리기 어려운지도 같이 보입니다."
        : "";
  const base = transitions[index % transitions.length];
  const caution =
    hasSources && !sourceCue && index % 6 === 3 ? " 사실처럼 들리는 비유는 여기서 한 번 멈춰 세웁니다." : "";
  return clipText(`${base}${layoutClose} ${sourceCue || caution}`.replace(/\s+/g, " ").trim(), base, 190);
}

const fallbackLayoutFlow = [
  "compare",
  "spec",
  "flow",
  "cards",
  "metrics",
  "qa",
  "pipeline",
  "clean",
  "clock",
  "render",
  "code",
];

const fallbackBeatPhrases = {
  "current-news": [
    "공식 확인과 해석을 먼저 분리한다",
    "사용자에게 바로 보이는 변화를 좁힌다",
    "기업과 개발자가 확인할 조건을 본다",
    "숫자로 말할 수 있는 범위만 남긴다",
    "아직 비어 있는 정보를 따로 둔다",
    "다음 발표에서 확인할 질문을 만든다",
  ],
  comparison: [
    "선택 기준을 먼저 고정한다",
    "장점이 실제 사용에서 바뀌는 지점을 본다",
    "제한이 드러나는 조건을 분리한다",
    "누구에게 맞는 선택인지 좁힌다",
    "예외 상황에서 결론이 흔들리는지 본다",
    "마지막 판단 기준을 한 문장으로 남긴다",
  ],
  tutorial: [
    "끝 상태를 먼저 고정한다",
    "준비 조건이 빠지면 막히는 지점을 본다",
    "첫 실행에서 확인할 신호를 정한다",
    "실패했을 때 돌아갈 기준을 남긴다",
    "검증 결과가 맞는지 다시 좁힌다",
    "다음 단계로 넘어갈 조건을 만든다",
  ],
  default: [
    "처음에 무엇이 바뀌는지 본다",
    "작은 단위가 전체 판단을 만드는 방식을 본다",
    "참여자가 맡는 역할을 나눈다",
    "검증이 필요한 순간을 고정한다",
    "연결이 다음 결과를 만드는 조건을 본다",
    "속도와 비용이 생기는 이유를 분리한다",
    "강점이 약점으로 바뀌는 조건을 찾는다",
    "실패하거나 공격받을 수 있는 지점을 본다",
    "사용자가 실제로 체감하는 변화를 좁힌다",
    "비유로 이해하면 맞는 부분을 남긴다",
    "비유가 틀리는 부분을 걷어낸다",
    "규칙 하나가 전체 신뢰로 커지는 과정을 본다",
    "숫자가 말해 주는 운영 현실을 분리한다",
    "큰 시스템으로 커질 때 생기는 병목을 본다",
    "누가 무엇을 확인할 수 있는지 나눈다",
    "확인하지 못하는 영역을 따로 둔다",
    "기술보다 중요한 경계 조건을 본다",
    "가장 흔한 오해를 한 번 끊는다",
    "현실에서 작동하려면 필요한 조건을 본다",
    "남는 한계와 다음 질문을 분리한다",
    "초보자가 기억할 한 문장을 만든다",
    "실제 사례로 돌아와 흐름을 다시 본다",
    "중요한 단어를 행동 흐름으로 바꾼다",
    "결론 전에 반대 질문을 먼저 세운다",
    "마지막 판단을 적용 범위 안에 묶는다",
    "다음 장면으로 넘길 핵심만 남긴다",
    "보이는 결과와 보이지 않는 처리를 나눈다",
    "작동 순서를 다시 이어 붙인다",
    "신뢰가 생기는 순간과 사라지는 순간을 비교한다",
    "끝까지 남는 현실적 제약을 확인한다",
  ],
};

function fallbackBeatPhrase(topicType, index) {
  const list =
    fallbackBeatPhrases[topicType] ||
    (["documentary-analysis", "story-case", "human-stakes", "evergreen-explainer"].includes(topicType)
      ? fallbackBeatPhrases.default
      : fallbackBeatPhrases.default);
  return list[index % list.length];
}

function fallbackPlanItem(topicLabel, variantTerms, topicType, index) {
  if (index === 0) return ["hero", `${topicLabel}: 실제 흐름으로 본다`, "실제 흐름"];
  const layout = fallbackLayoutFlow[(index - 1) % fallbackLayoutFlow.length];
  const term = variantTerms[(index - 1) % variantTerms.length] || topicLabel;
  const phrase = fallbackBeatPhrase(topicType, index - 1);
  const title = clipText(`${term}: ${phrase}`, `${topicLabel}: ${phrase}`, 72);
  const mark = title.includes(term) ? term : title.split(/\s+/)[0] || topicLabel;
  return [layout, title, mark];
}

function fallbackManifest(
  topic,
  sceneCount = 30,
  style = "explainer",
  research = { required: false, sources: [] },
  format = "youtube-long",
) {
  const formatSpec = videoFormatSpec(format);
  const topicLabel = shortTopicLabel(topic);
  const sourceList = normalizeSources(research.sources, topic);
  const hasSources = sourceList.length > 0;
  const topicType = topicTypeFor(topic, style);
  const planByType = {
    "current-news": [
      ["hero", `${topicLabel}: 확인된 변화부터 본다`, "확인된 변화"],
      ["compare", "소문과 공식 발표를 먼저 분리한다", "분리"],
      ["spec", "공식 문서가 말한 범위를 고정한다", "공식 범위"],
      ["cards", "영향은 사용자, 개발자, 기업으로 갈린다", "세 갈래"],
      ["flow", "기능 이름보다 사용 흐름이 중요하다", "사용 흐름"],
      ["metrics", "일정과 제공 범위는 숫자로 따로 둔다", "숫자"],
      ["qa", "확실한 사실과 아직 모르는 부분을 나눈다", "불확실성"],
      ["pipeline", "근거에서 해석으로 한 단계씩 이동한다", "근거"],
      ["clean", "큰 변화는 사용자의 다음 행동으로 좁혀진다", "다음 행동"],
      ["clock", "아직 모르는 부분을 중간에 남긴다", "불확실성"],
    ],
    comparison: [
      ["hero", `${topicLabel}: 무엇을 선택할지부터 정한다`, "선택"],
      ["compare", "비교 기준 없이는 결론이 흔들린다", "기준"],
      ["spec", "가격, 성능, 제한을 분리한다", "분리"],
      ["cards", "누구에게 맞는지가 핵심이다", "대상"],
      ["flow", "결정은 사용 상황에서 시작한다", "상황"],
      ["qa", "과장된 장점은 바로 걸러낸다", "걸러낸다"],
    ],
    tutorial: [
      ["hero", `${topicLabel}: 끝 상태를 먼저 보여준다`, "끝 상태"],
      ["spec", "준비 조건을 놓치면 흐름이 깨진다", "준비"],
      ["pipeline", "단계는 짧고 검증은 자주 한다", "검증"],
      ["qa", "실패 지점은 미리 분리한다", "실패"],
      ["clean", "화면은 지금 해야 할 일만 남긴다", "지금"],
    ],
  };
  const defaultPlan = [
    ["hero", `${topicLabel}: 실제 흐름으로 본다`, "실제 흐름"],
    ["compare", "겉으로 보이는 모습과 내부 구조를 나눈다", "내부 구조"],
    ["spec", "가장 작은 단위가 전체 신뢰를 만든다", "작은 단위"],
    ["cards", "참여자, 기록, 검증이 서로 다른 역할을 맡는다", "세 역할"],
    ["flow", "하나의 사건은 다음 단계의 조건이 된다", "다음 단계"],
    ["metrics", "속도, 비용, 신뢰의 균형이 매번 바뀐다", "균형"],
    ["qa", "강점보다 먼저 깨질 수 있는 지점을 확인한다", "깨질 지점"],
    ["pipeline", "입력, 처리, 확인, 기록이 순서대로 이어진다", "순서"],
    ["clean", "복잡한 구조는 하나의 변화로 압축된다", "압축"],
    ["clock", "마지막에는 남는 질문과 한계가 드러난다", "한계"],
  ];
  const basePlan = planByType[topicType] || defaultPlan;
  const fallbackTermStopwords = new Set(["작동", "원리", "방법", "이유", "소개", "정리", "guide", "how"]);
  const variantTerms = topicKeywords(topic).filter((term) => !fallbackTermStopwords.has(term.toLowerCase()));
  const heroPlan = basePlan.find(([layout]) => layout === "hero") || [
    "hero",
    `${topicLabel}: 왜 지금 중요한가`,
    "왜 지금",
  ];
  const plan = Array.from({ length: Math.max(1, sceneCount - 1) }, (_, index) =>
    index === 0
      ? heroPlan
      : fallbackPlanItem(topicLabel, variantTerms.length ? variantTerms : [topicLabel], topicType, index),
  );
  plan[sceneCount - 2] = ["final", `${topicLabel}의 결론`, "결론"];
  const scenes = Array.from({ length: sceneCount }, (_, index) => {
    const [layout, baseTitle, baseMark] =
      index === sceneCount - 1 ? ["final", `${topicLabel}의 결론`, "결론"] : plan[index % plan.length];
    const title = baseTitle;
    const titleTerms = contentTermsFrom(`${title} ${topic}`, 6).filter((term) => title.includes(term));
    const mark =
      !isGenericVisualText(baseMark) && title.includes(baseMark)
        ? baseMark
        : titleTerms[0] || title.split(/\s+/)[0] || topicLabel;
    const source = sourceHintAt(sourceList, index);
    const sourceIds = sourceList.map((item, sourceIndex) => item.id || `S${sourceIndex + 1}`);
    const refs = sourceIds.length
      ? index >= sceneCount - 2
        ? sourceIds.slice(0, Math.min(2, sourceIds.length))
        : [sourceIds[index % sourceIds.length]]
      : [];
    const speech = fallbackSpeech(topicLabel, title, source, index, hasSources, topicType, layout);
    const role = deliveryRoleFor(layout, index);
    const delivery = normalizeDelivery(
      { role, ...(deliveryProfiles[role] || deliveryProfiles.context) },
      layout,
      index,
      sceneCount,
      style,
    );
    const claim = clipText(fallbackClaim(topicLabel, title, index, topicType), title, 150);
    const rawScene = {
      layout,
      title,
      mark,
      caption: `${title}.`,
      claim,
      evidenceRefs: refs,
      speech,
      delivery,
    };
    const visualFields = visualFieldsForLayout(
      layout,
      visualFallbacksFor({ ...rawScene, duration: 10 }, topic, sourceList, index, sceneCount),
    );
    return normalizeScene(
      {
        ...rawScene,
        ...visualFields,
      },
      index,
      sceneCount,
      topic,
      { style, sources: sourceList, secondsPerScene: formatSpec.secondsPerScene },
    );
  });
  return normalizeManifest(
    { title: `${topic} 설명 영상`, subtitle: "주제와 출처를 기반으로 만든 HTML TTS 영상", scenes },
    topic,
    sceneCount,
    style,
    research,
    sceneCount * formatSpec.secondsPerScene,
    formatSpec.id,
  );
}

function styleGuidanceFor(style) {
  if (style === "documentary")
    return "Evidence-first documentary. Use verified claims, measured narration, clear uncertainty, and a final source page.";
  if (style === "story")
    return "Story arc. Define a character or decision-maker, tension, failed attempts, turning point, lesson, and payoff.";
  if (style === "emotional")
    return "Emotional but restrained. Start from human stakes, use contrast, then land each beat in a concrete insight.";
  if (style === "news")
    return "News brief. Lead with what changed, separate confirmed facts from unknowns, and keep sources fresh.";
  if (style === "tutorial")
    return "Tutorial walkthrough. Show steps, prerequisites, mistakes, checkpoints, and a final working result.";
  if (style === "cinematic")
    return "Cinematic documentary. Use fewer words, stronger visual contrast, slower reveals, and concrete objects.";
  if (style === "essay")
    return "Video essay. Build a thesis, test it against examples and counterpoints, then land a precise conclusion.";
  return "Direct explainer. Hook fast, explain mechanism, show examples, name risks, then synthesize clearly.";
}

function topicTypeFor(topic, style) {
  const text = `${topic} ${style}`.toLowerCase();
  if (/뉴스|최신|오늘|어제|이번|현재|발표|출시|공개|속보|latest|news|announced|released|launch/.test(text))
    return "current-news";
  if (/비교|vs|versus|차이|대안|better|compare/.test(text)) return "comparison";
  if (/튜토리얼|방법|하는 법|how to|guide|setup|만드는 법|사용법/.test(text)) return "tutorial";
  if (/cinematic|시네마틱|영화처럼|trailer|montage/.test(text) || style === "cinematic") return "cinematic-montage";
  if (/essay|에세이|논점|관점|비평|analysis/.test(text) || style === "essay") return "video-essay";
  if (/왜|이유|원인|history|documentary|다큐/.test(text) || style === "documentary") return "documentary-analysis";
  if (/story|스토리|실패|성공|case study|사례/.test(text) || style === "story") return "story-case";
  if (/감정|인생|동기|관계|불안|emotional/.test(text) || style === "emotional") return "human-stakes";
  return "evergreen-explainer";
}

function topicTypeGuidanceFor(topicType) {
  const guidance = {
    "current-news":
      "Lead with what is confirmed, what changed, who is affected, what is still uncertain, and what viewers should verify next.",
    comparison:
      "Define the decision criteria first, compare tradeoffs with concrete examples, then give a bounded recommendation.",
    tutorial: "Explain the end state, prerequisites, steps, common failure points, and a quick verification checklist.",
    "documentary-analysis":
      "Build a cause-and-effect arc: context, pressure, mechanism, consequence, counterpoint, synthesis, and source-backed ending.",
    "story-case": "Use a controlled story arc: setup, tension, failed assumption, turning point, lesson, and payoff.",
    "human-stakes":
      "Start with a real human consequence, then ground emotion in specific evidence and a practical insight.",
    "evergreen-explainer": "Teach the core mechanism with one strong example, one limitation, and one clear takeaway.",
  };
  return guidance[topicType] || guidance["evergreen-explainer"];
}

function clampInteger(value, min, max) {
  return Math.max(min, Math.min(max, Math.round(Number(value) || min)));
}

function requestedRuntimeSeconds(text) {
  const source = String(text || "").toLowerCase();
  const minuteMatch =
    source.match(/(\d+(?:\.\d+)?)\s*(?:분짜리|분\s*정도|분)/i) ||
    source.match(/(\d+(?:\.\d+)?)\s*(?:minute|minutes|min)\b/i);
  if (minuteMatch) return Math.round(Number(minuteMatch[1]) * 60);
  const secondMatch = source.match(/(\d+(?:\.\d+)?)\s*(?:초|second|seconds|sec)\b/i);
  if (secondMatch) return Math.round(Number(secondMatch[1]));
  return 0;
}

function resolveVideoPlan({
  topic,
  style,
  notes = "",
  research = {},
  requestedSceneCount,
  requestedTargetSeconds,
  format = "youtube-long",
}) {
  const formatSpec = videoFormatSpec(format);
  const combined = `${topic} ${notes}`.replace(/\s+/g, " ").trim();
  const explicitRuntime = requestedRuntimeSeconds(combined);
  const numericTarget = Number(requestedTargetSeconds);
  const runtime = explicitRuntime || (Number.isFinite(numericTarget) && numericTarget > 0 ? numericTarget : 0);
  const numericSceneCount = Number(requestedSceneCount);

  if (Number.isFinite(numericSceneCount) && numericSceneCount > 0) {
    const sceneCount = clampInteger(numericSceneCount, formatSpec.minScenes, formatSpec.maxScenes);
    return {
      sceneCount,
      targetSeconds: runtime
        ? clampInteger(runtime, sceneCount * Math.max(3, formatSpec.secondsPerScene - 2), sceneCount * 18)
        : sceneCount * formatSpec.secondsPerScene,
      lengthMode: "requested-scenes",
      format: formatSpec.id,
      secondsPerScene: formatSpec.secondsPerScene,
    };
  }

  if (runtime) {
    const sceneCount = clampInteger(runtime / formatSpec.secondsPerScene, formatSpec.minScenes, formatSpec.maxScenes);
    return {
      sceneCount,
      targetSeconds: sceneCount * formatSpec.secondsPerScene,
      lengthMode: "requested-runtime",
      format: formatSpec.id,
      secondsPerScene: formatSpec.secondsPerScene,
    };
  }

  const commaParts = combined.split(/[,，、·/]|그리고|또는|및|\s-\s/g).filter((part) => part.trim().length >= 2);
  let score = 0;
  score += Math.min(3, Math.floor(combined.length / 120));
  score += Math.min(4, Math.max(0, commaParts.length - 2));
  if (style === "documentary") score += 1;
  else if (["story", "emotional"].includes(style)) score += 1;
  if (research.required) score += 1;
  if ((research.sources || []).length >= 3) score += 1;
  if (/초보자|순서대로|원리|구조|과정|흐름|비교|한계|위험|리스크|왜|how|why|deep|detail/i.test(combined)) score += 1;
  if (/간단|짧게|요약|핵심만|short|quick|brief/i.test(combined)) score -= 4;

  const sceneCount = clampInteger(8 + score, formatSpec.minScenes, formatSpec.contentFitMaxScenes);
  return {
    sceneCount,
    targetSeconds: sceneCount * formatSpec.secondsPerScene,
    lengthMode: "content-fit",
    format: formatSpec.id,
    secondsPerScene: formatSpec.secondsPerScene,
  };
}

function buildGenerationPrompt({
  topic,
  style,
  notes,
  sceneCount,
  targetSeconds,
  research,
  format = "youtube-long",
  formatDecision = null,
}) {
  const formatSpec = videoFormatSpec(format);
  const sources = normalizeSources(research.sources, topic);
  const topicType = topicTypeFor(topic, style);
  const sourceQuality = sourceQualitySummary(sources);
  const sourceFreshness = sourceFreshnessSummary(sources, research, topic, style);
  const coverageTerms = coverageTermsFor(topic, notes, sources);
  const topicStrategy = buildTopicStrategy({ topic, notes, style, format, research: { ...research, sources } });
  const formatPlaybook = buildFormatPlaybook({
    topic,
    notes,
    style,
    research: { ...research, sources },
    selectedFormat: formatSpec.id,
  });
  const productionBlueprint = buildProductionBlueprint({
    topic,
    notes,
    style,
    format,
    research: { ...research, sources },
    sceneCount,
    targetSeconds,
  });
  const sourceText = sources.length
    ? sources
        .map(
          (source) =>
            `${source.id}. [${source.tier} ${source.reliability}/100] ${source.title} (${source.host}) ${source.url} -- ${source.snippet || source.reason}`,
        )
        .join("\n")
    : "No verified sources yet. Avoid current/factual claims unless the user provides evidence.";
  const noteText = notes || "No extra user notes yet.";
  return [
    "Create a Korean HTML + OAuth TTS video manifest.",
    "",
    `Topic: ${topic}`,
    `Template: ${style}`,
    `Video format: ${formatSpec.label}`,
    `Format decision: ${formatDecision ? JSON.stringify(formatDecision) : "manual/default selected format"}`,
    `Format contract: ${formatSpec.prompt}`,
    `Render target: ${formatSpec.width}x${formatSpec.height}, aspect ${formatSpec.aspectRatio}`,
    `Style guidance: ${styleGuidanceFor(style)}`,
    "Format playbook:",
    JSON.stringify(formatPlaybook, null, 2),
    `Topic type: ${topicType}`,
    `Topic type guidance: ${topicTypeGuidanceFor(topicType)}`,
    "Topic strategy:",
    JSON.stringify(topicStrategy, null, 2),
    `Scene count: exactly ${sceneCount}`,
    `Target runtime: about ${targetSeconds} seconds`,
    "Length policy: choose only the amount of material the topic needs. Do not pad toward 5 minutes, do not add filler scenes, and do not stretch simple ideas.",
    `Rhythm: about ${formatSpec.secondsPerScene} seconds per page, one idea per page, one fixed voice per full version.`,
    "",
    "User discussion notes:",
    noteText,
    "",
    "Required topic coverage terms:",
    coverageTerms.length ? coverageTerms.map((term) => `- ${term}`).join("\n") : "- None beyond the topic title.",
    "",
    "Verified sources:",
    sourceText,
    `Source quality: avg ${sourceQuality.average}, primary ${sourceQuality.primaryCount}, trusted ${sourceQuality.trustedCount}, weak ${sourceQuality.weakCount}`,
    `Source freshness: ${sourceFreshness.passed ? "passed" : "failed"}; checked ${sourceFreshness.checkedCount}/${sources.length}; newest ${
      sourceFreshness.newestCheckedAt || "unknown"
    }; current-news strict ${sourceFreshness.strictCurrent ? "yes" : "no"}`,
    "",
    "Merged production pipeline:",
    productionPipelineFor(formatSpec.id)
      .map((step, index) => `${index + 1}. ${step.label}: ${step.gate}`)
      .join("\n"),
    "",
    "Production blueprint:",
    JSON.stringify(
      {
        cleanRoomOnly: productionBlueprint.cleanRoomOnly,
        fusionCatalog: productionBlueprint.fusionCatalog,
        proofSpine: productionBlueprint.proofSpine,
        securityQuarantine: productionBlueprint.securityQuarantine,
        target: productionBlueprint.target,
        formatPlaybook: productionBlueprint.formatPlaybook,
        productionOrchestrator: productionBlueprint.productionOrchestrator,
        creativeDirectionPack: productionBlueprint.creativeDirectionPack,
        editorial: productionBlueprint.editorial,
        sourcePolicy: productionBlueprint.sourcePolicy,
        visualDirection: productionBlueprint.visualDirection,
        narrationDirection: productionBlueprint.narrationDirection,
        uploadContract: productionBlueprint.uploadContract,
        stages: productionBlueprint.stages,
      },
      null,
      2,
    ),
    "",
    "Hard rules:",
    "- Make it feel like a natural documentary video, not a PowerPoint deck. Think b-roll, lower-third context, slow camera movement, sparse screen text, and one visual focus point per scene.",
    "- Frontend aesthetic baseline: avoid generic AI-looking clutter; commit to one cohesive visual mood, contextual background depth, restrained typography, and one deliberate motion idea per scene.",
    "- Claude-style frontend direction: make frames feel like a designed editorial documentary, not a dashboard. Use warm editorial neutrals with terracotta, muted sage, and blue-gray accents; distinctive serif/sans pairing; sparse lower-thirds; subtle paper/film texture; no default Inter/Roboto look, purple-blue gradients, empty gray cards, or predictable SaaS component layouts.",
    "- Frame density gate: each scene may show only title, one short claim, one visual anchor, and one tiny lower-third. No scattered keyword clouds, card grids, or busy dashboard compositions.",
    "- Screen text must be extremely short: 2-8 words for the main overlay when possible. Put detail in narration, not on the frame.",
    formatSpec.kind === "shorts"
      ? "- Shorts-specific: vertical-safe composition, first scene must hook immediately, no small multi-column visuals, no subtitle blocks, and each speech beat should be one compact sentence."
      : "- Long/clip-specific: preserve documentary flow with room for context, but keep each scene visually sparse.",
    "- Visual fields should describe subject objects, mechanisms, people, documents, signals, maps, interfaces, or physical metaphors from the topic. Do not write labels about the video-making system.",
    '- Every non-source scene must include visualPrompt, motionNotes, and cameraNotes. They must mention scene-specific subject matter from the topic, not generic words like "documentary", "motion", "slide", "scene", or "b-roll".',
    "- Use topicStrategy.primaryHook for the first scene tension and topicStrategy.retentionPlan to order the middle beats. If the strategy risks say the topic is too broad, narrow the scenes rather than padding.",
    "- Use the selected format playbook. The same topic must be rewritten differently for long-form, Shorts, and compact clips; never reuse a generic page structure across formats.",
    "- Use the productionOrchestrator: score provider/tool choices, log alternatives, pick a style mode, choose an asset strategy, and keep fallback paths review-only until measured proof exists.",
    "- Use the creativeDirectionPack before writing scenes: choose shot grammar, caption template, edit rhythm, and thumbnail intent from the pack, then make each scene follow a different visual anchor or state change.",
    "- Use the packaging lab before uploadMetadata: create multiple factual title variants, thumbnail variants, and description hooks that fit the selected format. They are private-review candidates, not copied clickbait.",
    "- Use the clean-room fusion catalog as requirements only: combine production orchestrator, topic queue, sanitizer, visual director, measured TTS timeline, upload package, upload state machine, and feedback loop, but do not copy external code, prompt files, install hooks, cookies, or OAuth tokens. Performance feedback must be a first-party advisory sidecar, never copied analytics logic.",
    "- Cover every required topic term that belongs to the user's notes at least once in a real scene. If a requested term is out of scope or unsupported by sources, say so cautiously rather than ignoring it.",
    "- There are no static/default visuals. Every scene must generate its own topic-specific visual direction, motion, narration, and delivery.",
    "- Required visual fields by selected layout: hero=kicker+subtitle; compare=panels; spec=specs; cards=cards; flow=nodes+activeNode; clock=clock+note; metrics=metrics; code=code; pipeline=steps; qa=rows; spectrum=decision+scale; clean/render=frames; final=route+stamp; sources=sources. Include the correct field group for every scene; do not rely on renderer defaults.",
    '- Never use production/system placeholder text as visual content: "audio duration", "scene json", "voice wav", "video export", "desktop 16:9", "tablet crop", "mobile stack", "10s", "300s", "SOURCE BACKED", or generic "DOCUMENTARY".',
    "- If sources exist, the final scene must be a sources scene and the second-to-last scene must be the conclusion.",
    '- Each non-source scene must include a concrete claim and evidenceRefs like ["S1"] or ["S1", "S2"].',
    "- Do not use weak sources for central claims. Weak/secondary sources can only provide context or wording checks.",
    "- If no primary or trusted source supports a claim, phrase it as uncertainty or remove it.",
    "- For latest/news/announcement/release topics, use only sources that were freshly checked in this research run; stale cache or missing checkedAt means the claim must be treated as unverified.",
    "- Any date, version name, model name, benchmark number, percentage, price, token count, release number, or other numeric claim must appear in the referenced source title/snippet/URL. If it is not in the provided source text, remove it or phrase it as unverified.",
    "- Do not repeat adjacent visual layouts.",
    "- Do not use generic repeated titles.",
    "- Avoid slide-deck language and production-system language. The viewer should feel they are watching a finished video, not a prompt, renderer demo, or presentation.",
    "- Reject boring drafts internally: repeated titles, repeated sentence openings, shallow claims, and scenes that do not move the story forward must be rewritten before output.",
    "- Add delivery for each scene: role, tone, pace, energy, pause, instruction.",
    "- Add uploadMetadata with title, description, tags, categoryId, defaultLanguage, privacyStatus, madeForKids, titleVariants, thumbnailVariants, and descriptionHooks so the export is ready for private YouTube review.",
    "- Default voice direction is restrained Korean documentary narration, with scene-level variation through pace, pauses, tension, and certainty.",
    "- Fail boring drafts and regenerate with critique.",
    "- Output only JSON for the renderer.",
  ].join("\n");
}

function buildVoicePrompt(style) {
  const base = [
    "Speak in natural Korean as a restrained documentary narrator.",
    "Use the same voice for the whole video, but vary delivery by scene.",
    "Control emotion through pace, pauses, tension, certainty, and warmth.",
    "Avoid customer-service warmth, overacting, shouting, or promotional excitement.",
    "Read the provided narration exactly; do not add new words.",
  ].join(" ");
  if (style === "documentary")
    return `${base} Default to neutral evidence, quiet tension in hooks, and resolved certainty in conclusions.`;
  if (style === "story")
    return `${base} Carry controlled story tension while keeping the delivery documentary, not theatrical.`;
  if (style === "emotional")
    return `${base} Add human weight and warmth where useful, but keep the voice grounded and unsentimental.`;
  if (style === "news") return `${base} Sound current, precise, and source-neutral. Separate facts from unknowns.`;
  if (style === "tutorial")
    return `${base} Sound practical and stepwise. Mark transitions clearly without sounding robotic.`;
  if (style === "cinematic")
    return `${base} Use slower reveals, controlled tension, and quiet cinematic weight without trailer hype.`;
  if (style === "essay")
    return `${base} Sound reflective and analytical. Let counterpoints breathe, then land the thesis clearly.`;
  return `${base} Make mechanism scenes clear, transitions forward-moving, and conclusions settled.`;
}

function buildDiscussionQuestions(style, research) {
  const questions = [
    "이 영상에서 가장 설득해야 하는 시청자는 누구인가?",
    "처음 10초에 어떤 오해나 긴장감을 잡아야 하는가?",
    "반드시 넣어야 하는 주장, 숫자, 예시가 있는가?",
    "절대 말하면 안 되는 추측이나 과장 표현은 무엇인가?",
  ];
  if (style === "story") questions.splice(2, 0, "주인공이나 관찰자의 관점은 누구로 잡을 것인가?");
  if (style === "emotional") questions.splice(2, 0, "시청자가 감정적으로 붙잡혀야 하는 순간은 어디인가?");
  if (style === "news") questions.splice(2, 0, "확정 사실과 아직 모르는 부분을 어디서 나눠야 하는가?");
  if (style === "tutorial") questions.splice(2, 0, "시청자가 따라 해야 하는 최종 결과와 중간 체크포인트는 무엇인가?");
  if (style === "cinematic") questions.splice(2, 0, "가장 강하게 보여줄 물체, 장소, 대비, 또는 장면 전환은 무엇인가?");
  if (style === "essay") questions.splice(2, 0, "영상 전체가 검증할 핵심 논점이나 반론은 무엇인가?");
  if (research.required) questions.push("출처 목록 중 공식/1차 자료를 우선하고, 낮은 신뢰도 출처는 빼도 되는가?");
  return questions;
}

async function createBrief(req, res) {
  let body;
  try {
    body = await readJson(req);
  } catch (error) {
    json(res, 400, { error: error.message });
    return;
  }

  const topic = normalizeTopicText(body.topic);
  const style = normalizeStyle(body.style);
  const requestedFormat = normalizeVideoFormatRequest(body.format);
  const notes = clipText(body.notes, "", 1200);

  if (topic.length < 2) {
    json(res, 400, { error: "Missing topic." });
    return;
  }

  const research = await researchTopic(topic, style);
  research.notes = notes;
  const sources = normalizeSources(research.sources, topic);
  const sourceQuality = sourceQualitySummary(sources);
  const sourceFreshness = sourceFreshnessSummary(sources, research, topic, style);
  research.sources = sources;
  research.sourceQuality = sourceQuality;
  research.sourceFreshness = sourceFreshness;
  const formatDecision = autoFormatDecision({
    topic,
    notes,
    style,
    requestedFormat,
    research: { ...research, sources, sourceQuality, sourceFreshness },
  });
  const format = formatDecision.selected;
  const videoPlan = resolveVideoPlan({
    topic,
    style,
    notes,
    research: { ...research, sources, sourceQuality, sourceFreshness },
    requestedSceneCount: body.sceneCount,
    requestedTargetSeconds: body.targetSeconds,
    format,
  });
  const { sceneCount, targetSeconds } = videoPlan;
  const topicStrategy = buildTopicStrategy({
    topic,
    notes,
    style,
    format,
    research: { ...research, sources, sourceFreshness },
  });
  const productionBlueprint = buildProductionBlueprint({
    topic,
    notes,
    style,
    format,
    research: { ...research, sources, sourceQuality, sourceFreshness },
    sceneCount,
    targetSeconds,
  });
  const brief = {
    topic,
    style,
    format,
    requestedFormat,
    formatDecision,
    formatSpec: publicVideoFormatSpec(format),
    topicType: topicTypeFor(topic, style),
    notes,
    sceneCount,
    targetSeconds,
    secondsPerScene: videoPlan.secondsPerScene,
    lengthMode: videoPlan.lengthMode,
    coverageTerms: coverageTermsFor(topic, notes, sources),
    topicStrategy,
    productionPipeline: productionPipelineFor(format),
    productionBlueprint,
    research: { ...research, sources, sourceQuality, sourceFreshness },
    sources,
    sourceQuality,
    sourceFreshness,
    prompts: {
      generation: buildGenerationPrompt({
        topic,
        style,
        notes,
        sceneCount,
        targetSeconds,
        research: { ...research, sources, sourceQuality, sourceFreshness },
        format,
        formatDecision,
      }),
      voice: buildVoicePrompt(style),
    },
    discussionQuestions: buildDiscussionQuestions(style, research),
    route: "local-topic-brief",
  };
  json(res, 200, brief);
}

function manifestFailurePayload({ error, route, warning = "", research, manifest = null, quality = null }) {
  const topic = manifest?.topic || research?.query || "";
  const sources = normalizeSources(manifest?.sources?.length ? manifest.sources : research?.sources || [], topic);
  const sourceQuality = sourceQualitySummary(sources);
  const sourceFreshness = sourceFreshnessSummary(sources, research, topic, manifest?.style || research?.style || "");
  const manifestQuality = quality || manifest?.quality || null;
  return {
    error,
    route,
    warning,
    quality: manifestQuality,
    productionReadiness:
      manifest && manifestQuality
        ? buildProductionReadiness(manifest, research, manifestQuality)
        : manifest?.productionReadiness || null,
    research: {
      required: Boolean(research?.required),
      query: research?.query || topic,
      sources,
      sourceQuality,
      sourceFreshness,
      warnings: Array.isArray(research?.warnings) ? research.warnings : [],
    },
  };
}

function attachProductionReadiness(manifest, research, quality = null, route = "") {
  if (route) manifest.route = route;
  if (quality) manifest.quality = quality;
  const currentQuality = manifest.quality || scoreManifest(manifest, research);
  if (!currentQuality.repairPlan || currentQuality.repairPlan.contractVersion !== manifestContractVersion) {
    currentQuality.repairPlan = manifestRepairPlan(currentQuality, manifest);
  }
  manifest.quality = currentQuality;
  manifest.productionReadiness = buildProductionReadiness(manifest, research, currentQuality);
  return manifest;
}

function qualityFailureMessage(quality) {
  const issues = Array.isArray(quality?.issues) ? quality.issues.filter(Boolean).slice(0, 4) : [];
  return issues.length ? issues.join(" ") : "Quality gate failed.";
}

function manifestRepairPlan(quality = {}, manifest = {}) {
  const issues = Array.isArray(quality.issues) ? quality.issues.filter(Boolean) : [];
  const directives = [];
  const addDirective = (id, issue, action, severity = "blocking") => {
    if (directives.some((item) => item.id === id)) return;
    directives.push({
      id,
      severity,
      issue: clipText(issue, "Quality gate failed.", 180),
      action,
    });
  };

  for (const issue of issues) {
    if (/Source freshness|Factual\/current|No official|weak source|Source quality|evidence references/i.test(issue)) {
      addDirective(
        "source_accuracy",
        issue,
        "Use only verified primary or trusted sources for central claims, refresh current-news sources, and attach evidenceRefs to every factual scene.",
      );
    }
    if (/Specific claims|source keyword support|date|version|number|benchmark|unsupported/i.test(issue)) {
      addDirective(
        "claim_grounding",
        issue,
        "Remove or soften unsupported date, version, benchmark, model, price, and numeric claims unless the exact token appears in the referenced source text.",
      );
    }
    if (/Required topic coverage|Topic alignment/i.test(issue)) {
      addDirective(
        "topic_coverage",
        issue,
        "Rewrite the scene list so every required topic term appears in a substantive scene, not only in metadata or source cards.",
      );
    }
    if (/visual fields|Generic\/default visual|Repeated visual|Core generated fields|Layout visual/i.test(issue)) {
      addDirective(
        "visual_direction",
        issue,
        "Create topic-specific visualPrompt, motionNotes, cameraNotes, and layout micro-fields for each scene; no renderer defaults or repeated PPT-like visuals.",
      );
    }
    if (/Adjacent layout|Overused layout|visual layout/i.test(issue)) {
      addDirective(
        "layout_variety",
        issue,
        "Change adjacent or overused layouts while keeping the story order; every scene needs a different visual state change.",
      );
    }
    if (/Retention arc|Delivery arc|counterpoint|hook|Final scene/i.test(issue)) {
      addDirective(
        "retention_arc",
        issue,
        "Rebuild the story spine with a clear first-scene tension, varied delivery roles, a risk/counterpoint beat, and a concrete final decision rule.",
      );
    }
    if (/Narration|boring|repeats|titles are too repetitive|Scene titles/i.test(issue)) {
      addDirective(
        "narration_variety",
        issue,
        "Rewrite titles and narration openings so every scene adds a new beat, example, risk, mechanism, or conclusion.",
      );
    }
    if (/Content safety|Prompt-injection|Unsafe/i.test(issue)) {
      addDirective(
        "content_safety",
        issue,
        "Remove prompt-injection, credential theft, malware, role override, and external instruction markers from all manifest text.",
      );
    }
    if (/serialization|\[object Object\]|undefined|NaN/i.test(issue)) {
      addDirective(
        "serialization",
        issue,
        "Return only human-readable strings or arrays of strings in visible fields; never let object serialization reach the frame.",
      );
    }
    if (/Manifest upload contract|YouTube|render target|privacy|madeForKids|categoryId|tags/i.test(issue)) {
      addDirective(
        "upload_contract",
        issue,
        "Repair render dimensions, scene count, source/final placement, private YouTube metadata, category, tags, and madeForKids fields before rendering.",
      );
    }
    if (/Scene count/i.test(issue)) {
      addDirective("scene_count", issue, "Return exactly the requested scene count with no missing or extra scenes.");
    }
  }

  if (!quality.passed && !directives.length) {
    addDirective(
      "quality_gate",
      qualityFailureMessage(quality),
      "Regenerate the manifest from the production blueprint instead of patching around the failed gate.",
    );
  }

  const promptCritique = directives
    .map((item, index) => `${index + 1}. ${item.id}: ${item.issue} Fix: ${item.action}`)
    .join("\n");
  const sceneCount = Array.isArray(manifest.scenes) ? manifest.scenes.length : 0;

  return {
    contractVersion: manifestContractVersion,
    status: quality.passed === true ? "not-needed" : "required",
    failClosed: quality.passed !== true,
    score: Number(quality.score) || 0,
    sceneCount,
    issueCount: issues.length,
    directives,
    promptCritique,
    nextAttemptPolicy:
      quality.passed === true
        ? "No repair needed."
        : "Regenerate the manifest with these directives; do not render, package, or upload the failed candidate.",
  };
}

function manifestNeedsPolish(quality = {}, attempt = 1, maxAttempts = 1) {
  return quality.passed === true && Number(quality.score) < manifestPublishQualityTarget && attempt < maxAttempts;
}

function isBetterManifestCandidate(candidate = {}, current = null) {
  if (!current) return true;
  const candidatePassed = candidate.passed === true;
  const currentPassed = current.passed === true;
  if (candidatePassed !== currentPassed) return candidatePassed;
  const candidatePublishReady = candidatePassed && Number(candidate.score) >= manifestPublishQualityTarget;
  const currentPublishReady = currentPassed && Number(current.score) >= manifestPublishQualityTarget;
  if (candidatePublishReady !== currentPublishReady) return candidatePublishReady;
  return Number(candidate.score) > Number(current.score);
}

function manifestPolishPlan(quality = {}, manifest = {}) {
  const scenes = Array.isArray(manifest.scenes) ? manifest.scenes : [];
  const directives = [
    {
      id: "publish_quality_target",
      severity: "polish",
      issue: `Quality score ${Number(quality.score) || 0}/100 is below the publish target ${manifestPublishQualityTarget}/100.`,
      action:
        "Keep every verified fact and source ref, but improve hook sharpness, scene-to-scene progression, narration variety, visual specificity, and final payoff.",
    },
  ];

  if ((quality.sceneUniqueness?.repeatedOpenings?.length || 0) > 0) {
    directives.push({
      id: "opening_variety",
      severity: "polish",
      issue: `Repeated openings remain: ${quality.sceneUniqueness.repeatedOpenings.slice(0, 2).join(" | ")}`,
      action: "Rewrite scene openings so each starts from a different concrete object, conflict, or decision point.",
    });
  }
  if ((quality.retentionArc?.roleCount || 0) <= (quality.retentionArc?.requiredRoleCount || 0)) {
    directives.push({
      id: "retention_shape",
      severity: "polish",
      issue: "The retention arc can still feel flat even though the hard gate passed.",
      action:
        "Add one visible tension, one verification beat, one consequence, and one final decision rule without adding filler.",
    });
  }
  if ((quality.visualQuality?.duplicateVisualValues?.length || 0) > 0) {
    directives.push({
      id: "visual_specificity",
      severity: "polish",
      issue: `Visual values are close to repetition: ${quality.visualQuality.duplicateVisualValues.slice(0, 2).join(" | ")}`,
      action: "Give each scene a different visual anchor, camera move, and state change tied to that scene's claim.",
    });
  }

  const promptCritique = directives
    .map((item, index) => `${index + 1}. ${item.id}: ${item.issue} Improve: ${item.action}`)
    .join("\n");

  return {
    contractVersion: manifestContractVersion,
    status: "polish-recommended",
    failClosed: false,
    publishQualityTarget: manifestPublishQualityTarget,
    score: Number(quality.score) || 0,
    sceneCount: scenes.length,
    issueCount: directives.length,
    directives,
    promptCritique,
    nextAttemptPolicy:
      "Regenerate a stronger publish-quality candidate. Preserve factual grounding and contract validity; do not pad, invent, or weaken source accuracy.",
  };
}

function generationErrorRepairPlan(message) {
  const issue = clipText(message, "AI manifest generation failed.", 180);
  return {
    contractVersion: manifestContractVersion,
    status: "required",
    failClosed: true,
    score: 0,
    sceneCount: 0,
    issueCount: 1,
    directives: [
      {
        id: "generation_error",
        severity: "blocking",
        issue,
        action: "Retry with the next reasoning effort and return strict manifest JSON only.",
      },
    ],
    promptCritique: `1. generation_error: ${issue} Fix: Retry with the next reasoning effort and return strict manifest JSON only.`,
    nextAttemptPolicy: "Regenerate the manifest; do not render, package, or upload the failed candidate.",
  };
}

function createSourceAwareSynthesis(topic, sceneCount, style, research, warning = "", format = "youtube-long") {
  const manifest = fallbackManifest(topic, sceneCount, style, research, format);
  const quality = {
    ...scoreManifest(manifest, research),
    attempts: 0,
    maxAttempts: 0,
    reasoningEffort: "local-synthesis",
  };
  manifest.quality = quality;
  attachProductionReadiness(manifest, research, quality, "source-aware-local-synthesis");
  const warningText = /429|Too Many Requests/i.test(warning)
    ? "AI manifest route is rate-limited; source-aware local synthesis was used."
    : /timed out|timeout/i.test(warning)
      ? "AI manifest route timed out; source-aware local synthesis was used."
      : warning
        ? "AI manifest route failed; source-aware local synthesis was used."
        : "";
  return {
    manifest,
    response: {
      ...manifest,
      route: "source-aware-local-synthesis",
      warning: warningText,
    },
  };
}

async function createManifest(req, res) {
  let body;
  try {
    body = await readJson(req);
  } catch (error) {
    json(res, 400, { error: error.message });
    return;
  }

  const topic = normalizeTopicText(body.topic);
  if (topic.length < 2) {
    json(res, 400, { error: "Missing topic." });
    return;
  }
  if (topic.length > 300) {
    json(res, 400, { error: "Topic is too long." });
    return;
  }

  const style = normalizeStyle(body.style);
  const requestedFormat = normalizeVideoFormatRequest(body.format);
  const notes = clipText(body.notes, "", 1200);
  const research = await researchTopic(topic, style);
  research.notes = notes;
  research.sources = normalizeSources(research.sources, topic);
  research.sourceQuality = sourceQualitySummary(research.sources);
  research.sourceFreshness = sourceFreshnessSummary(research.sources, research, topic, style);
  const formatDecision = autoFormatDecision({
    topic,
    notes,
    style,
    requestedFormat,
    research,
  });
  const format = formatDecision.selected;
  const videoPlan = resolveVideoPlan({
    topic,
    style,
    notes,
    research,
    requestedSceneCount: body.sceneCount,
    requestedTargetSeconds: body.targetSeconds,
    format,
  });
  const { sceneCount, targetSeconds } = videoPlan;
  const topicStrategy = buildTopicStrategy({ topic, notes, style, format, research });
  const productionBlueprint = buildProductionBlueprint({
    topic,
    notes,
    style,
    format,
    research,
    sceneCount,
    targetSeconds,
  });
  const notesHash = createHash("sha256").update(notes).digest("hex").slice(0, 12);
  const researchHash = createHash("sha256")
    .update(
      JSON.stringify({
        required: research.required,
        urls: research.sources.map((source) => source.url),
      }),
    )
    .digest("hex")
    .slice(0, 16);

  if (hasOAuthRealtime() && existsSync(oauthManifestHelper)) {
    const cacheKey = createHash("sha256")
      .update(
        JSON.stringify({
          topic,
          sceneCount,
          style,
          notesHash,
          researchHash,
          sourceQuality: sourceQualitySummary(research.sources),
          targetSeconds,
          lengthMode: videoPlan.lengthMode,
          requestedFormat,
          formatDecision,
          format,
          efforts: manifestReasoningEfforts,
          publishQualityTarget: manifestPublishQualityTarget,
          topicStrategyScore: topicStrategy.score,
          helper: `oauth-manifest-${manifestContractVersion}`,
        }),
      )
      .digest("hex");
    const cacheDir = join(root, ".cache/manifests");
    const requestPath = join(cacheDir, `${cacheKey}.request.json`);
    const manifestPath = join(cacheDir, `${cacheKey}.manifest.json`);
    await mkdir(cacheDir, { recursive: true });
    if (existsSync(manifestPath)) {
      const cached = normalizeManifest(
        JSON.parse(await readFile(manifestPath, "utf8")),
        topic,
        sceneCount,
        style,
        research,
        targetSeconds,
        format,
      );
      cached.requestedFormat = requestedFormat;
      cached.formatDecision = formatDecision;
      const quality = {
        ...scoreManifest(cached, research),
        attempts: cached.quality?.attempts || 0,
        maxAttempts: cached.quality?.maxAttempts || manifestReasoningEfforts.length,
        publishQualityTarget: manifestPublishQualityTarget,
        publishReady: false,
      };
      quality.publishReady = quality.passed === true && quality.score >= manifestPublishQualityTarget;
      attachProductionReadiness(cached, research, quality, "codex-oauth-text-cache");
      if (!quality.passed) {
        json(
          res,
          422,
          manifestFailurePayload({
            error: "Cached manifest failed the topic quality gate. No fallback video was rendered.",
            route: "quality-gate-failed-cache",
            warning: qualityFailureMessage(quality),
            research,
            manifest: cached,
            quality,
          }),
        );
        return;
      }
      if (!quality.publishReady && manifestReasoningEfforts.length > 1) {
        cached.quality.repairPlan = manifestPolishPlan(quality, cached);
      } else {
        json(res, 200, cached);
        return;
      }
    }
    try {
      let bestManifest = null;
      let critique = "";
      let previousRepairPlan = null;
      let lastGenerationError = null;
      const maxAttempts = manifestReasoningEfforts.length;
      for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        const reasoningEffort = manifestReasoningEfforts[attempt - 1] || manifestReasoningEfforts.at(-1) || "high";
        await writeFile(
          requestPath,
          JSON.stringify({
            topic,
            sceneCount,
            targetSeconds,
            style,
            requestedFormat,
            formatDecision,
            format,
            notes,
            researchRequired: research.required,
            sources: research.sources,
            coverageTerms: coverageTermsFor(topic, notes, research.sources),
            topicStrategy,
            formatSpec: publicVideoFormatSpec(format),
            productionPipeline: productionPipelineFor(format),
            productionBlueprint,
            critique,
            repairPlan: previousRepairPlan,
            reasoningEffort,
          }),
        );
        try {
          const { stdout } = await runProcess(oauthPython, [oauthManifestHelper, requestPath], {
            cwd: oauthRoot,
            env: { ...process.env, PYTHONPATH: `${oauthRoot}/src` },
            timeoutMs: manifestHelperTimeoutMs,
          });
          const manifest = normalizeManifest(
            extractJson(stdout),
            topic,
            sceneCount,
            style,
            research,
            targetSeconds,
            format,
          );
          manifest.requestedFormat = requestedFormat;
          manifest.formatDecision = formatDecision;
          const quality = scoreManifest(manifest, research);
          const shouldPolish = manifestNeedsPolish(quality, attempt, maxAttempts);
          const repairPlan = quality.passed
            ? manifestPolishPlan(quality, manifest)
            : manifestRepairPlan(quality, manifest);
          const qualityWithAttempt = {
            ...quality,
            attempts: attempt,
            maxAttempts,
            reasoningEffort,
            publishQualityTarget: manifestPublishQualityTarget,
            publishReady: quality.passed === true && quality.score >= manifestPublishQualityTarget,
            repairPlan,
          };
          attachProductionReadiness(manifest, research, qualityWithAttempt);
          if (isBetterManifestCandidate(qualityWithAttempt, bestManifest?.quality)) bestManifest = manifest;
          if (quality.passed && !shouldPolish) break;
          previousRepairPlan = repairPlan;
          critique = repairPlan.promptCritique || quality.issues.join(" ");
        } catch (error) {
          lastGenerationError = error;
          previousRepairPlan = generationErrorRepairPlan(
            `The previous ${reasoningEffort} attempt failed: ${errorDetail(error, 180)}`,
          );
          critique = previousRepairPlan.promptCritique;
        }
      }
      if (!bestManifest && lastGenerationError) throw lastGenerationError;
      if (!bestManifest) throw new Error("AI manifest did not return a usable candidate.");
      const manifest = bestManifest;
      if (!manifest.quality) {
        attachProductionReadiness(manifest, research, {
          ...scoreManifest(manifest, research),
          attempts: 0,
          maxAttempts,
        });
      }
      if (!manifest.quality.passed) {
        json(
          res,
          422,
          manifestFailurePayload({
            error: "Generated manifest failed the topic quality gate. No fallback video was rendered.",
            route: "quality-gate-failed",
            warning: qualityFailureMessage(manifest.quality),
            research,
            manifest,
          }),
        );
        return;
      }
      attachProductionReadiness(manifest, research, manifest.quality, "codex-oauth-text");
      await writeFile(manifestPath, JSON.stringify(manifest, null, 2));
      json(res, 200, manifest);
      return;
    } catch (error) {
      const message = errorDetail(error, 500);
      if (allowLocalContentFallback) {
        const { manifest, response } = createSourceAwareSynthesis(topic, sceneCount, style, research, message, format);
        if (manifest.quality.passed) {
          json(res, 200, response);
        } else {
          json(
            res,
            /timed out/i.test(message) ? 504 : 502,
            manifestFailurePayload({
              error: /timed out/i.test(message)
                ? "AI manifest generation timed out and local synthesis failed quality checks."
                : "AI manifest generation failed and local synthesis failed quality checks.",
              route: /timed out/i.test(message) ? "manifest-timeout" : "manifest-generation-failed",
              warning: `${message} ${qualityFailureMessage(manifest.quality)}`,
              research,
              manifest,
            }),
          );
        }
        return;
      }
      json(
        res,
        /timed out/i.test(message) ? 504 : 502,
        manifestFailurePayload({
          error: /timed out/i.test(message)
            ? "AI manifest generation timed out. Local/template content fallback is disabled, so no video was generated."
            : "AI manifest generation failed. Local/template content fallback is disabled, so no video was generated.",
          route: /timed out/i.test(message) ? "ai-manifest-timeout" : "ai-manifest-failed",
          warning: message,
          research,
        }),
      );
      return;
    }
  }

  if (!allowLocalContentFallback) {
    json(
      res,
      503,
      manifestFailurePayload({
        error:
          "AI manifest generator is unavailable. Local/template content fallback is disabled, so no video was generated.",
        route: "ai-manifest-unavailable",
        warning: "Configure the Codex OAuth bridge before generating AI video content.",
        research,
      }),
    );
    return;
  }

  if (allowLocalContentFallback) {
    const { manifest, response } = createSourceAwareSynthesis(
      topic,
      sceneCount,
      style,
      research,
      "OpenAI OAuth helper is not available in this runtime.",
      format,
    );
    if (manifest.quality.passed) {
      json(res, 200, response);
    } else {
      json(
        res,
        503,
        manifestFailurePayload({
          error: "AI manifest generator is unavailable and local synthesis failed quality checks.",
          route: "manifest-unavailable",
          warning: qualityFailureMessage(manifest.quality),
          research,
          manifest,
        }),
      );
    }
    return;
  }
}

async function saveRenderPackage(req, res) {
  let body;
  try {
    body = await readJson(req, {
      maxBytes: Math.max(10 * 1024 * 1024, Number(process.env.RENDER_PACKAGE_MAX_BODY_BYTES) || 900 * 1024 * 1024),
    });
  } catch (error) {
    json(res, 400, { ok: false, error: error.message });
    return;
  }

  try {
    const result = await saveBrowserRenderPackage({
      body,
      rootDir: root,
      serverUrl: `http://${host}:${port}`,
      env: process.env,
      expectedServerIdentity: serverIdentity,
    });
    json(res, result.ok === false ? 207 : 200, result);
  } catch (error) {
    json(res, 400, {
      ok: false,
      saved: false,
      error: errorDetail(error, 1200),
    });
  }
}

async function createProductionJob(req, res) {
  let body = {};
  if (req.method === "POST") {
    try {
      body = await readJson(req, { maxBytes: 24000 });
    } catch (error) {
      json(res, 400, { ok: false, error: error.message });
      return;
    }
  }

  const url = new URL(req.url, `http://${req.headers.host || `${host}:${port}`}`);
  const get = (name, fallback = "") => url.searchParams.get(name) ?? body[name] ?? fallback;
  const job = productionJobPlan({
    topic: get("topic"),
    notes: get("notes"),
    style: get("style", "documentary"),
    format: get("format", get("requestedFormat", "auto")),
    tts: get("tts", "gemini"),
    voice: get("voice", "Charon"),
    theme: get("theme", "claude"),
    qa: get("qa"),
    autoload: get("autoload", "1"),
    requireBrowserRender: boolParam(get("requireBrowserRender"), true),
    requireUploadTts: boolParam(get("requireUploadTts"), true),
    allowPreviewPackages: boolParam(get("allowPreviewPackages"), false),
    dir: join(root, "render-packages"),
    serverUrl: `http://${host}:${port}`,
  });

  json(res, 200, {
    ok: true,
    productionJobContractVersion,
    job,
    serverRuntime: {
      manifestContractVersion,
      sourceFingerprint: serverIdentity.sourceFingerprint,
      sourceIdentityFileCount: serverIdentity.fileCount,
    },
    note: "Authoritative local production job plan. It does not import external repo code or run a private upload; it only binds topic input to the browser render URL, package filters, and proof commands.",
  });
}

async function serveStatic(req, res) {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const requestedPath = url.pathname === "/" ? "/index.html" : url.pathname;
  const safePath = normalize(decodeURIComponent(requestedPath)).replace(/^(\.\.[/\\])+/, "");
  const filePath = join(root, safePath);

  if (!filePath.startsWith(root)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  const contentTypes = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".wav": "audio/wav",
  };

  try {
    const file = await readFile(filePath);
    res.writeHead(200, {
      "content-type": contentTypes[extname(filePath)] || "application/octet-stream",
      "cache-control": "no-store",
    });
    res.end(file);
  } catch {
    res.writeHead(404);
    res.end("Not found");
  }
}

const server = createServer(async (req, res) => {
  if (req.method === "GET" && req.url?.startsWith("/api/status")) {
    const openaiAvailable = hasOAuthRealtime() || Boolean(process.env.OPENAI_API_KEY);
    const openaiProvider = hasOAuthRealtime() ? "codex-oauth-realtime" : "openai-api-key";
    const openaiModel = hasOAuthRealtime() ? realtimeModel : "gpt-4o-mini-tts";
    const openaiVoices = hasOAuthRealtime() ? realtimeVoices : openaiApiVoices;
    const macosVoices = await listMacosKoreanVoices();
    const macosTtsReadiness = await probeMacosTtsReadiness();
    json(res, 200, {
      openaiTts: openaiAvailable,
      geminiTts: hasGeminiTts(),
      googleTts: hasGoogleTts(),
      macosTts: macosTtsReadiness.playable,
      macosTtsConfigured: macosTtsReadiness.configured,
      provider: openaiProvider,
      model: openaiModel,
      reasoningEffort: hasOAuthRealtime() ? realtimeReasoningEffort : null,
      manifestReasoningEfforts,
      manifestContractVersion,
      sourceFingerprint: serverIdentity.sourceFingerprint,
      sourceIdentityFileCount: serverIdentity.fileCount,
      productionJobContractVersion,
      productionJobEndpoint: "/api/production-job",
      recommendedTtsProvider: recommendedTtsProvider({ macosTtsReadiness }),
      bestVoice: "cedar",
      recommendedVoices: ["cedar", "marin"],
      voices: openaiVoices,
      formats: Object.values(videoFormatSpecs).map((spec) => publicVideoFormatSpec(spec.id)),
      videoFormats: Object.values(videoFormatSpecs).map((spec) => publicVideoFormatSpec(spec.id)),
      providers: [
        {
          id: "openai",
          label: hasOAuthRealtime() ? "OpenAI Realtime OAuth" : "OpenAI Audio API",
          available: openaiAvailable,
          provider: openaiProvider,
          model: openaiModel,
          reasoningEffort: hasOAuthRealtime() ? realtimeReasoningEffort : null,
          bestVoice: "cedar",
          recommendedVoices: ["cedar", "marin"],
          voices: openaiVoices,
        },
        {
          id: "gemini",
          label: "Gemini 3.1 Flash TTS",
          available: hasGeminiTts(),
          provider: geminiTtsApiKey ? "gemini-api-key" : "not-configured",
          model: geminiTtsModel,
          bestVoice: geminiTtsDefaultVoice,
          recommendedVoices: [geminiTtsDefaultVoice, "Kore", "Schedar", "Sadaltager"],
          voices: geminiTtsVoices,
          languageCode: "ko",
        },
        {
          id: "google",
          label: "Google Cloud TTS",
          available: hasGoogleTts(),
          provider: googleTtsUseGcloud
            ? "gcloud-oauth"
            : googleTtsAccessToken
              ? "google-oauth-token"
              : googleTtsApiKey
                ? "google-api-key"
                : "not-configured",
          model: "cloud-text-to-speech-v1",
          bestVoice: googleTtsDefaultVoice,
          recommendedVoices: [googleTtsDefaultVoice, "ko-KR-Neural2-C", "ko-KR-Wavenet-C"],
          voices: googleTtsVoices,
          languageCode: "ko-KR",
        },
        {
          id: "macos",
          label: "macOS Korean TTS",
          available: macosTtsReadiness.playable,
          configured: macosTtsReadiness.configured,
          playable: macosTtsReadiness.playable,
          issue: macosTtsReadiness.issue || null,
          healthCheck: "npm run smoke:tts",
          provider: "local-say-afconvert",
          model: "macOS say",
          bestVoice: macosTtsDefaultVoice,
          recommendedVoices: [macosTtsDefaultVoice, "Eddy (Korean (South Korea))", "Reed (Korean (South Korea))"],
          voices: macosVoices,
          languageCode: "ko-KR",
        },
        {
          id: "browser",
          label: "Browser system TTS",
          available: true,
          provider: "web-speech-api",
          model: "speechSynthesis",
          bestVoice: "",
          voices: [],
        },
      ],
    });
    return;
  }

  if (req.method === "POST" && req.url === "/api/tts") {
    await createSpeech(req, res);
    return;
  }

  if (req.method === "POST" && req.url === "/api/brief") {
    await createBrief(req, res);
    return;
  }

  if (req.method === "POST" && req.url === "/api/generate") {
    await createManifest(req, res);
    return;
  }

  if (
    (req.method === "GET" || req.method === "POST") &&
    (req.url === "/api/production-job" || req.url?.startsWith("/api/production-job?"))
  ) {
    await createProductionJob(req, res);
    return;
  }

  if (req.method === "POST" && req.url === "/api/render-package") {
    await saveRenderPackage(req, res);
    return;
  }

  if (req.method !== "GET") {
    res.writeHead(405);
    res.end("Method not allowed");
    return;
  }

  await serveStatic(req, res);
});

export {
  buildCreativeDirectionPack,
  buildFormatPlaybook,
  buildPackagingVariants,
  buildProductionBlueprint,
  buildProductionOrchestrator,
  buildTopicStrategy,
  cleanRoomFusionCatalog,
  autoFormatDecision,
  claimGroundingSummary,
  contentSafetySummary,
  manifestRepairPlan,
  manifestPolishPlan,
  manifestContractSummary,
  normalizeManifest,
  productionPipelineFor,
  researchTopic,
  retentionArcSummary,
  scoreManifest,
  sourceQualitySummary,
  sourceFreshnessSummary,
  textSerializationSummary,
  topicCoverageSummary,
};

if (process.env.QUALITY_GATE_TEST !== "1") {
  server.on("error", (error) => {
    console.error(
      JSON.stringify(
        {
          ok: false,
          error: "local video server could not start",
          code: error.code || null,
          syscall: error.syscall || null,
          host,
          port,
          message: error.message,
          hint:
            error.code === "EADDRINUSE"
              ? "Another process is already using this port. Stop the stale server or start with PORT=another-port."
              : error.code === "EPERM"
                ? "The current runtime denied opening a local listener. Start the server from an unrestricted terminal or existing tmux session."
                : "Check host, port, and local network permissions before generation.",
        },
        null,
        2,
      ),
    );
    process.exit(1);
  });
  server.listen(port, host, () => {
    const mode = hasOAuthRealtime()
      ? `Codex OAuth Realtime enabled (${realtimeModel})`
      : process.env.OPENAI_API_KEY
        ? "OpenAI API TTS enabled"
        : "browser TTS fallback";
    console.log(`Serving on http://${host}:${port}/ (${mode})`);
  });
}
