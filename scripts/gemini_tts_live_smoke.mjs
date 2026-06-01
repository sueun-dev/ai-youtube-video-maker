#!/usr/bin/env node

import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
loadDotEnv();

function parseArgs(argv = []) {
  const args = {
    write: true,
    output: "",
    timeoutMs: Math.max(10000, Number(process.env.TTS_REQUEST_TIMEOUT_MS) || 45000),
  };
  for (let index = 0; index < argv.length; index += 1) {
    const item = argv[index];
    if (item === "--no-write") {
      args.write = false;
    } else if (item.startsWith("--") && item.includes("=")) {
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

function wavInfo(buffer) {
  if (buffer.subarray(0, 4).toString("ascii") !== "RIFF" || buffer.subarray(8, 12).toString("ascii") !== "WAVE") {
    throw new Error("expected RIFF/WAVE audio");
  }
  let offset = 12;
  let sampleRate = 0;
  let channels = 0;
  let bitsPerSample = 0;
  let dataBytes = 0;
  while (offset + 8 <= buffer.length) {
    const id = buffer.subarray(offset, offset + 4).toString("ascii");
    const size = buffer.readUInt32LE(offset + 4);
    const start = offset + 8;
    if (id === "fmt " && start + 16 <= buffer.length) {
      channels = buffer.readUInt16LE(start + 2);
      sampleRate = buffer.readUInt32LE(start + 4);
      bitsPerSample = buffer.readUInt16LE(start + 14);
    }
    if (id === "data") dataBytes = size;
    offset = start + size + (size % 2);
  }
  if (!sampleRate || !channels || !bitsPerSample || !dataBytes) {
    throw new Error("WAV header is missing fmt or data chunks");
  }
  const durationSeconds = dataBytes / (sampleRate * channels * (bitsPerSample / 8));
  return { sampleRate, channels, bitsPerSample, dataBytes, durationSeconds };
}

function sampleRateFromMime(mimeType) {
  const match = String(mimeType || "").match(/(?:rate|sample_rate)=?(\d{4,6})/i);
  return match ? Number(match[1]) : 24000;
}

function toValidatedWav(audio, mimeType) {
  const maybeWav = audio.subarray(0, 4).toString("ascii") === "RIFF" ? audio : null;
  const wav = maybeWav || pcm16ToWav(audio, sampleRateFromMime(mimeType), 1);
  const info = wavInfo(wav);
  if (wav.length < 1000) throw new Error(`WAV file is too small: ${wav.length} bytes`);
  if (info.durationSeconds < 1) throw new Error(`WAV duration is too short: ${info.durationSeconds.toFixed(3)}s`);
  return { wav, info };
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

function liveTtsHint(diagnostic = {}) {
  if (diagnostic.code === "EPERM") return "The runtime blocked outbound network access before Gemini could be reached.";
  if (diagnostic.timeout) return "The Gemini TTS request timed out before audio was returned.";
  if (diagnostic.code === "ENOTFOUND" || diagnostic.code === "EAI_AGAIN") {
    return "DNS/network lookup failed before Gemini could be reached.";
  }
  if (diagnostic.networkRestricted) return "The Gemini TTS request failed at the network layer, not at audio decoding.";
  return "Check Gemini API access, model availability, and network connectivity.";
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

async function fetchWithTimeout(url, options, timeoutMs) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_GEMINI_API_KEY || "";
  const model = process.env.GEMINI_TTS_MODEL || "gemini-3.1-flash-tts-preview";
  const voice = args.voice || process.env.GEMINI_TTS_VOICE || "Charon";
  const endpoint =
    process.env.GEMINI_TTS_ENDPOINT ||
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  const transcript =
    args.text ||
    process.env.GEMINI_TTS_SMOKE_TEXT ||
    "이 문장은 영상 업로드 전에 제미나이 음성이 실제 오디오로 생성되는지 확인하기 위한 짧은 다큐멘터리 내레이션입니다.";
  const instructions =
    args.instructions ||
    "Documentary tone. Speak clearly in natural Korean, with restrained emotion and no exaggerated acting.";

  if (!apiKey) {
    throw new Error("GEMINI_API_KEY or GOOGLE_GEMINI_API_KEY is not configured.");
  }

  const response = await fetchWithTimeout(
    endpoint,
    {
      method: "POST",
      headers: {
        "content-type": "application/json; charset=utf-8",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        contents: [{ parts: [{ text: geminiTtsPrompt(transcript, instructions) }] }],
        generationConfig: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: voice },
            },
          },
        },
        model,
      }),
    },
    Number(args.timeoutMs) || 45000,
  );

  const raw = await response.text();
  let payload;
  try {
    payload = raw ? JSON.parse(raw) : {};
  } catch {
    payload = { error: { message: raw } };
  }
  const inlineData = payload.candidates?.[0]?.content?.parts?.find((part) => part.inlineData)?.inlineData;
  if (!response.ok || !inlineData?.data) {
    const block = payload.promptFeedback?.blockReason ? `Blocked: ${payload.promptFeedback.blockReason}. ` : "";
    throw new Error(block + (payload.error?.message || `Gemini TTS HTTP ${response.status}`));
  }

  const audio = Buffer.from(inlineData.data, "base64");
  const { wav, info } = toValidatedWav(audio, inlineData.mimeType);
  const outputPath =
    args.output ||
    path.join(
      root,
      ".cache/tts",
      `gemini-live-smoke-${createHash("sha256").update(`${model}:${voice}:${transcript}`).digest("hex").slice(0, 12)}.wav`,
    );
  if (args.write !== false) {
    await mkdir(path.dirname(outputPath), { recursive: true });
    await writeFile(outputPath, wav);
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        provider: "gemini",
        route: "gemini-generateContent-audio",
        model,
        voice,
        mimeType: inlineData.mimeType || "unknown",
        bytes: wav.length,
        ...info,
        durationSeconds: Number(info.durationSeconds.toFixed(3)),
        transcriptChars: transcript.length,
        outputPath: args.write === false ? null : outputPath,
        note: "Live Gemini TTS smoke passed: API returned audio, the output was normalized to WAV, and duration was measured from the WAV data chunk.",
      },
      null,
      2,
    ),
  );
}

main().catch((error) => {
  const diagnostic = networkDiagnostic(error);
  console.error(
    JSON.stringify(
      {
        ok: false,
        provider: "gemini",
        route: "gemini-generateContent-audio",
        error: String(error.message || error),
        diagnostic,
        hint: liveTtsHint(diagnostic),
        note: "Live Gemini TTS smoke failed. This checks the real Gemini API path and does not print secrets.",
      },
      null,
      2,
    ),
  );
  process.exit(1);
});
