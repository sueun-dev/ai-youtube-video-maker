#!/usr/bin/env node

import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const proofVersion = "tts-provider-live-proof-v1";

function parseArgs(argv = []) {
  const args = {
    provider: "auto",
    output: path.join(root, ".cache/tts/latest-live-proof.json"),
    audioDir: path.join(root, ".cache/tts"),
    dryRun: false,
    timeoutMs: 0,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const item = argv[index];
    if (item === "--dry-run") args.dryRun = true;
    else if (item.startsWith("--") && item.includes("=")) {
      const [key, ...valueParts] = item.slice(2).split("=");
      assignArg(args, key, valueParts.join("="));
    } else if (item.startsWith("--")) {
      const key = item.slice(2);
      const next = argv[index + 1];
      if (!next || next.startsWith("--")) assignArg(args, key, true);
      else {
        assignArg(args, key, next);
        index += 1;
      }
    }
  }
  args.output = path.resolve(String(args.output));
  args.audioDir = path.resolve(String(args.audioDir));
  return args;
}

function assignArg(args, key, value) {
  const normalized = key === "audio-dir" ? "audioDir" : key === "timeout-ms" ? "timeoutMs" : key;
  if (normalized === "provider") args.provider = String(value || "auto").toLowerCase();
  else if (normalized === "output") args.output = String(value);
  else if (normalized === "audioDir") args.audioDir = String(value);
  else if (normalized === "timeoutMs") args.timeoutMs = Math.max(0, Number(value) || 0);
  else args[normalized] = value;
}

function clip(value, max = 900) {
  const text = String(value || "")
    .replace(/\s+/g, " ")
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [REDACTED]")
    .replace(/\b(?:sk|rk|AIza)[A-Za-z0-9._-]{12,}/g, "[REDACTED_TOKEN]")
    .replace(
      /\b(api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret)=([A-Za-z0-9._~+/=-]+)/gi,
      "$1=[REDACTED]",
    )
    .trim();
  return text.length > max ? `${text.slice(0, max)}...` : text;
}

function parseJson(text) {
  const raw = String(text || "").trim();
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {}
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  try {
    return JSON.parse(raw.slice(start, end + 1));
  } catch {
    return null;
  }
}

function providersFor(args) {
  if (args.provider === "gemini") return ["gemini"];
  if (args.provider === "openai") return ["openai"];
  return ["gemini", "openai"];
}

function smokeCommand(provider, args) {
  const audioPath = path.join(args.audioDir, `${provider}-live-proof.wav`);
  const script =
    provider === "gemini" ? "scripts/gemini_tts_live_smoke.mjs" : "scripts/openai_realtime_tts_live_smoke.mjs";
  const commandArgs = [script, "--output", audioPath];
  if (args.timeoutMs) commandArgs.push("--timeoutMs", String(args.timeoutMs));
  return {
    provider,
    script,
    audioPath,
    command: [process.execPath, ...commandArgs],
  };
}

function runCommand(command, { timeoutMs = 180000 } = {}) {
  return new Promise((resolve) => {
    const startedAt = Date.now();
    const child = spawn(command[0], command.slice(1), {
      cwd: root,
      env: process.env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    const timeout = setTimeout(() => {
      child.kill("SIGTERM");
      stderr += `\nTimed out after ${timeoutMs}ms`;
    }, timeoutMs);
    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", (error) => {
      clearTimeout(timeout);
      resolve({
        ok: false,
        code: null,
        durationMs: Date.now() - startedAt,
        stdout,
        stderr: String(error.message || error),
        json: null,
      });
    });
    child.on("close", (code) => {
      clearTimeout(timeout);
      resolve({
        ok: code === 0,
        code,
        durationMs: Date.now() - startedAt,
        stdout,
        stderr,
        json: parseJson(stdout || stderr),
      });
    });
  });
}

async function hashFile(filePath) {
  const bytes = await readFile(filePath);
  return {
    sha256: createHash("sha256").update(bytes).digest("hex"),
    bytes: bytes.length,
  };
}

async function attemptProvider(provider, args) {
  const plan = smokeCommand(provider, args);
  const run = await runCommand(plan.command, {
    timeoutMs: args.timeoutMs || (provider === "openai" ? 180000 : 90000),
  });
  const payload = run.json || {};
  if (!run.ok || payload.ok !== true) {
    return {
      provider,
      ok: false,
      durationMs: run.durationMs,
      error: clip(payload.error || run.stderr || run.stdout),
      hint: payload.hint || "",
      diagnostic: payload.diagnostic || null,
    };
  }
  const audioPath = payload.outputPath || plan.audioPath;
  const audioHash = existsSync(audioPath) ? await hashFile(audioPath) : null;
  return {
    provider,
    ok: true,
    durationMs: run.durationMs,
    route: payload.route || "",
    model: payload.model || "",
    reasoningEffort: payload.reasoningEffort || "",
    voice: payload.voice || "",
    mimeType: payload.mimeType || "audio/wav",
    sampleRate: payload.sampleRate || null,
    channels: payload.channels || null,
    bitsPerSample: payload.bitsPerSample || null,
    dataBytes: payload.dataBytes || null,
    durationSeconds: payload.durationSeconds || null,
    audioPath,
    audioSha256: audioHash?.sha256 || payload.sha256 || "",
    audioBytes: audioHash?.bytes || payload.bytes || 0,
    transcriptChars: payload.transcriptChars || null,
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const plans = providersFor(args).map((provider) => smokeCommand(provider, args));
  if (args.dryRun) {
    console.log(
      JSON.stringify(
        {
          ok: true,
          dryRun: true,
          proofVersion,
          output: args.output,
          commands: plans.map((plan) => ({
            provider: plan.provider,
            command: plan.command.join(" "),
            audioPath: plan.audioPath,
          })),
          note: "Dry-run only. No TTS provider is called and no proof file is written.",
        },
        null,
        2,
      ),
    );
    return;
  }

  await mkdir(args.audioDir, { recursive: true });
  const attempts = [];
  let winner = null;
  for (const provider of providersFor(args)) {
    const attempt = await attemptProvider(provider, args);
    attempts.push(attempt);
    if (attempt.ok) {
      winner = attempt;
      break;
    }
  }

  const proof = {
    ok: Boolean(winner),
    proofVersion,
    generatedAt: new Date().toISOString(),
    provider: winner?.provider || "",
    route: winner?.route || "",
    model: winner?.model || "",
    reasoningEffort: winner?.reasoningEffort || "",
    voice: winner?.voice || "",
    mimeType: winner?.mimeType || "",
    sampleRate: winner?.sampleRate || null,
    channels: winner?.channels || null,
    bitsPerSample: winner?.bitsPerSample || null,
    dataBytes: winner?.dataBytes || null,
    durationSeconds: winner?.durationSeconds || null,
    audioPath: winner?.audioPath || "",
    audioSha256: winner?.audioSha256 || "",
    audioBytes: winner?.audioBytes || 0,
    transcriptChars: winner?.transcriptChars || null,
    attempts,
    note: winner
      ? "Live TTS proof passed and was saved. The proof contains no API keys or OAuth tokens."
      : "Live TTS proof failed for every requested provider. No secrets were printed.",
  };

  await mkdir(path.dirname(args.output), { recursive: true });
  await writeFile(args.output, `${JSON.stringify(proof, null, 2)}\n`);
  const output = { ...proof, outputPath: args.output };
  if (!proof.ok) {
    console.error(JSON.stringify(output, null, 2));
    process.exit(1);
  }
  console.log(JSON.stringify(output, null, 2));
}

main().catch((error) => {
  console.error(
    JSON.stringify(
      {
        ok: false,
        proofVersion,
        error: clip(error.message || error),
        note: "Live TTS proof failed before provider execution completed. No secrets were printed.",
      },
      null,
      2,
    ),
  );
  process.exit(1);
});
