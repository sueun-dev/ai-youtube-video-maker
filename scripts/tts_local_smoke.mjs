#!/usr/bin/env node

import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const sayPath = process.env.MACOS_SAY_PATH || "/usr/bin/say";
const afconvertPath = process.env.MACOS_AFCONVERT_PATH || "/usr/bin/afconvert";
const preferredVoice = process.env.MACOS_TTS_VOICE || "Yuna";
const rate = String(Number(process.env.MACOS_TTS_RATE || 170) || 170);
const transcript =
  process.env.TTS_SMOKE_TEXT ||
  "블록체인은 돈보다 기록의 구조로 먼저 이해해야 합니다. 여러 노드가 같은 장부를 확인할 때, 신뢰는 말이 아니라 검증 절차에서 만들어집니다.";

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
      ["-v", voice, "-r", rate, "-o", wavPath, "--file-format=WAVE", "--data-format=LEI16@24000", transcript],
      { timeoutMs: 120000 },
    );
    const [wav, stats] = await Promise.all([readFile(wavPath), stat(wavPath)]);
    const info = wavInfo(wav);
    return { wav, stats, info, route: "say-direct-wave", attempts };
  } catch (error) {
    attempts.push({
      route: "say-direct-wave",
      error: String(error.message || error),
    });
  }

  try {
    await runProcess(sayPath, ["-v", voice, "-r", rate, "-o", aiffPath, transcript], { timeoutMs: 120000 });
    await runProcess(afconvertPath, ["-f", "WAVE", "-d", "LEI16@24000", aiffPath, wavPath], {
      timeoutMs: 120000,
    });
    const [wav, stats] = await Promise.all([readFile(wavPath), stat(wavPath)]);
    const info = wavInfo(wav);
    return { wav, stats, info, route: "say-afconvert", attempts };
  } catch (error) {
    attempts.push({
      route: "say-afconvert",
      error: String(error.message || error),
    });
    const summary = attempts.map((attempt) => `${attempt.route}: ${attempt.error}`).join(" | ");
    throw new Error(`macOS TTS did not produce playable WAV audio. ${summary}`);
  }
}

async function koreanVoices() {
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

async function main() {
  if (!existsSync(sayPath) || !existsSync(afconvertPath)) {
    console.log(
      JSON.stringify(
        {
          ok: true,
          skipped: true,
          provider: "macos",
          reason: "macOS say or afconvert is unavailable in this runtime",
        },
        null,
        2,
      ),
    );
    return;
  }

  const voices = await koreanVoices();
  const voice = voices.includes(preferredVoice) ? preferredVoice : voices[0] || preferredVoice;
  const dir = await mkdtemp(path.join(os.tmpdir(), "ai-youtube-tts-smoke-"));
  try {
    const { stats, info, route, attempts } = await synthesizeMacosWav({ voice, dir });
    if (stats.size < 1000) throw new Error(`WAV file is too small: ${stats.size} bytes`);
    if (info.durationSeconds < 1) throw new Error(`WAV duration is too short: ${info.durationSeconds.toFixed(3)}s`);
    console.log(
      JSON.stringify(
        {
          ok: true,
          provider: "macos",
          route,
          voice,
          rate: Number(rate),
          bytes: stats.size,
          ...info,
          durationSeconds: Number(info.durationSeconds.toFixed(3)),
          transcriptChars: transcript.length,
          fallbackAttempts: attempts,
          note: "Local TTS smoke passed: macOS say generated playable WAV audio and duration was measured from the WAV data chunk.",
        },
        null,
        2,
      ),
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(
    JSON.stringify(
      {
        ok: false,
        provider: "macos",
        route: "say-afconvert",
        error: String(error.message || error),
        note: "Local TTS smoke failed. This usually means macOS say created a container without playable audio data in the current runtime.",
      },
      null,
      2,
    ),
  );
  process.exit(1);
});
