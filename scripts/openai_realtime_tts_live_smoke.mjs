#!/usr/bin/env node

import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
loadDotEnv();

function parseArgs(argv = []) {
  const args = {
    write: true,
    output: "",
    timeoutMs: Math.max(20000, Number(process.env.OPENAI_REALTIME_TTS_TIMEOUT_MS) || 120000),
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

function runProcess(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: root, stdio: ["ignore", "pipe", "pipe"], env: process.env });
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
      else reject(new Error((stderr || stdout || `${command} exited ${code}`).slice(0, 1500)));
    });
  });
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

function pcmInfo(pcm, sampleRate = 24000, channels = 1) {
  const durationSeconds = pcm.length / (sampleRate * channels * 2);
  let peak = 0;
  let nonZeroSamples = 0;
  for (let offset = 0; offset + 1 < pcm.length; offset += 2) {
    const sample = pcm.readInt16LE(offset);
    const amplitude = Math.abs(sample);
    if (amplitude > peak) peak = amplitude;
    if (sample !== 0) nonZeroSamples += 1;
  }
  return {
    sampleRate,
    channels,
    bitsPerSample: 16,
    dataBytes: pcm.length,
    durationSeconds,
    peakAmplitude: peak,
    nonZeroSamples,
  };
}

function clip(value, max = 700) {
  const text = String(value || "")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > max ? `${text.slice(0, max)}...` : text;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const oauthRoot = process.env.OPENAI_OAUTH_ROOT || path.join(root, "../openao-oauth-access");
  const oauthPython = path.join(oauthRoot, ".venv/bin/python");
  const oauthHelper = path.join(root, "scripts/oauth_realtime_tts.py");
  const model = args.model || process.env.OPENAI_REALTIME_MODEL || "gpt-realtime-2";
  const reasoningEffort = args.reasoningEffort || process.env.OPENAI_REALTIME_REASONING_EFFORT || "xhigh";
  const voice = args.voice || process.env.OPENAI_REALTIME_VOICE || "cedar";
  const transcript =
    args.text ||
    process.env.OPENAI_REALTIME_TTS_SMOKE_TEXT ||
    "이 문장은 업로드 전에 오픈에이아이 실시간 음성이 실제 오디오로 생성되는지 확인하기 위한 짧은 한국어 다큐멘터리 내레이션입니다.";
  const instructions =
    args.instructions ||
    "Speak in natural Korean as a calm documentary narrator. Keep it clear, restrained, and precise.";

  if (!existsSync(oauthPython) || !existsSync(oauthHelper)) {
    throw new Error("OpenAI OAuth realtime helper is not configured.");
  }

  const tmpDir = await mkdtemp(path.join(os.tmpdir(), "ai-youtube-openai-tts-"));
  const requestPath = path.join(tmpDir, "request.json");
  const pcmPath = path.join(tmpDir, "output.pcm");
  try {
    await writeFile(
      requestPath,
      `${JSON.stringify(
        {
          input: transcript,
          model,
          reasoningEffort,
          voice,
          instructions,
        },
        null,
        2,
      )}\n`,
    );
    const run = await runProcess(oauthPython, [oauthHelper, requestPath, pcmPath], {
      timeoutMs: Number(args.timeoutMs),
    });
    const helperPayload = JSON.parse((run.stdout || "{}").trim());
    const pcm = await readFile(pcmPath);
    const info = pcmInfo(pcm, Number(helperPayload.rate) || 24000, 1);
    if (pcm.length < 1000) throw new Error(`PCM output is too small: ${pcm.length} bytes`);
    if (info.durationSeconds < 1) throw new Error(`PCM duration is too short: ${info.durationSeconds.toFixed(3)}s`);
    if (info.peakAmplitude < 100 || info.nonZeroSamples < 100) {
      throw new Error(`PCM output appears silent: peak ${info.peakAmplitude}, nonzero ${info.nonZeroSamples}`);
    }

    const wav = pcm16ToWav(pcm, info.sampleRate, info.channels);
    const outputPath =
      args.output ||
      path.join(
        root,
        ".cache/tts",
        `openai-realtime-live-smoke-${createHash("sha256")
          .update(`${model}:${voice}:${transcript}`)
          .digest("hex")
          .slice(0, 12)}.wav`,
      );
    if (args.write !== false) {
      await mkdir(path.dirname(outputPath), { recursive: true });
      await writeFile(outputPath, wav);
    }

    console.log(
      JSON.stringify(
        {
          ok: true,
          provider: "openai",
          route: helperPayload.route || "codex_oauth_realtime",
          model,
          reasoningEffort,
          voice,
          mimeType: "audio/pcm;rate=24000",
          bytes: wav.length,
          pcmBytes: pcm.length,
          sha256: createHash("sha256").update(wav).digest("hex"),
          ...info,
          durationSeconds: Number(info.durationSeconds.toFixed(3)),
          transcriptChars: transcript.length,
          outputPath: args.write === false ? null : outputPath,
          note: "Live OpenAI OAuth Realtime TTS smoke passed: OAuth helper returned PCM audio, the output was normalized to WAV, and the PCM samples are non-silent.",
        },
        null,
        2,
      ),
    );
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(
    JSON.stringify(
      {
        ok: false,
        provider: "openai",
        route: "codex_oauth_realtime",
        error: clip(error.message || error),
        note: "Live OpenAI OAuth Realtime TTS smoke failed. This checks the real OAuth Realtime path and does not print secrets.",
      },
      null,
      2,
    ),
  );
  process.exit(1);
});
