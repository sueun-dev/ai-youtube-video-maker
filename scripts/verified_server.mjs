#!/usr/bin/env node

import { spawn } from "node:child_process";

import { serverSourceIdentity } from "./server_identity.mjs";
import { requiredManifestContractVersion } from "./upload_package_contract.mjs";

const expectedIdentity = serverSourceIdentity({ contractVersion: requiredManifestContractVersion });

function parseArgs(argv = []) {
  const args = {
    host: process.env.HOST || "127.0.0.1",
    port: Number(process.env.PORT || 5173),
    timeoutMs: Math.max(2000, Number(process.env.SERVER_VERIFY_TIMEOUT_MS) || 12000),
    once: false,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const item = argv[index];
    if (item === "--once") args.once = true;
    else if (item.startsWith("--") && item.includes("=")) {
      const [key, ...valueParts] = item.slice(2).split("=");
      const value = valueParts.join("=");
      if (key === "port") args.port = Number(value);
      else if (key === "host") args.host = value;
      else if (key === "timeout-ms") args.timeoutMs = Math.max(2000, Number(value) || args.timeoutMs);
      else args[key] = value;
    } else if (item.startsWith("--")) {
      const key = item.slice(2);
      const next = argv[index + 1];
      if (!next || next.startsWith("--")) args[key] = true;
      else {
        if (key === "port") args.port = Number(next);
        else if (key === "host") args.host = next;
        else if (key === "timeout-ms") args.timeoutMs = Math.max(2000, Number(next) || args.timeoutMs);
        else args[key] = next;
        index += 1;
      }
    }
  }
  return args;
}

function serverUrl(args) {
  return `http://${args.host}:${args.port}`;
}

async function checkStatus(url) {
  try {
    const response = await fetch(`${url}/api/status`, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(2000),
    });
    if (!response.ok) return { ok: false, issue: `status endpoint returned HTTP ${response.status}` };
    const status = await response.json();
    const actual = status.manifestContractVersion || null;
    const actualSourceFingerprint = status.sourceFingerprint || null;
    if (actual !== requiredManifestContractVersion) {
      return {
        ok: false,
        stale: Boolean(actual),
        actual,
        issue: actual
          ? `running server contract is ${actual}, expected ${requiredManifestContractVersion}`
          : "running server is stale: /api/status does not expose manifestContractVersion",
      };
    }
    if (!actualSourceFingerprint) {
      return {
        ok: false,
        stale: true,
        actual,
        issue: "running server is stale: /api/status does not expose sourceFingerprint",
      };
    }
    if (actualSourceFingerprint !== expectedIdentity.sourceFingerprint) {
      return {
        ok: false,
        stale: true,
        actual,
        actualSourceFingerprint,
        expectedSourceFingerprint: expectedIdentity.sourceFingerprint,
        issue: "running server source fingerprint does not match the current worktree",
      };
    }
    return {
      ok: true,
      manifestContractVersion: actual,
      sourceFingerprint: actualSourceFingerprint,
      sourceIdentityFileCount: status.sourceIdentityFileCount || null,
      provider: status.provider || null,
      model: status.model || null,
      formats: Array.isArray(status.formats) ? status.formats.map((format) => format.id) : [],
    };
  } catch (error) {
    return { ok: false, issue: String(error.message || error) };
  }
}

async function waitForVerifiedStatus(url, timeoutMs) {
  const start = Date.now();
  let last = null;
  while (Date.now() - start < timeoutMs) {
    last = await checkStatus(url);
    if (last.ok) return last;
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  return last || { ok: false, issue: "status check timed out" };
}

function parseServerError(text) {
  const raw = String(text || "").trim();
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start >= 0 && end > start) {
    try {
      return JSON.parse(raw.slice(start, end + 1));
    } catch {}
  }
  return raw ? { message: raw } : null;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const url = serverUrl(args);
  const existing = await checkStatus(url);
  if (existing.ok) {
    console.log(
      JSON.stringify(
        {
          ok: true,
          reused: true,
          url,
          ...existing,
          note: "A current server is already running.",
        },
        null,
        2,
      ),
    );
    return;
  }
  if (existing.stale) {
    console.error(
      JSON.stringify(
        {
          ok: false,
          reused: false,
          url,
          expectedManifestContractVersion: requiredManifestContractVersion,
          expectedSourceFingerprint: expectedIdentity.sourceFingerprint,
          issue: existing.issue,
          actualSourceFingerprint: existing.actualSourceFingerprint || null,
          hint: "Stop the stale server on this port or run with --port <free-port>.",
        },
        null,
        2,
      ),
    );
    process.exit(1);
  }

  const child = spawn(process.execPath, ["server.js"], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      HOST: args.host,
      PORT: String(args.port),
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => {
    stdout += chunk.toString("utf8");
    if (!args.once) process.stdout.write(chunk);
  });
  child.stderr.on("data", (chunk) => {
    stderr += chunk.toString("utf8");
    if (!args.once) process.stderr.write(chunk);
  });

  const exitPromise = new Promise((resolve) => {
    child.on("exit", (code) => resolve({ code }));
    child.on("error", (error) => resolve({ code: null, error }));
  });
  const statusPromise = waitForVerifiedStatus(url, args.timeoutMs).then((status) => ({ status }));
  const first = await Promise.race([exitPromise, statusPromise]);
  if (first.status?.ok) {
    const payload = {
      ok: true,
      reused: false,
      url,
      pid: child.pid,
      ...first.status,
      note: args.once
        ? "Started and verified the local server, then stopped because --once was passed."
        : "Started and verified the local server. Keep this process running while using the browser app.",
    };
    console.log(JSON.stringify(payload, null, 2));
    if (args.once) {
      child.kill("SIGTERM");
      return;
    }
    await exitPromise;
    return;
  }

  child.kill("SIGTERM");
  const serverError = parseServerError(stderr || stdout);
  console.error(
    JSON.stringify(
      {
        ok: false,
        reused: false,
        url,
        expectedManifestContractVersion: requiredManifestContractVersion,
        expectedSourceFingerprint: expectedIdentity.sourceFingerprint,
        issue: first.status?.issue || first.error?.message || "server exited before contract verification",
        serverError,
        hint:
          serverError?.code === "EPERM"
            ? "Run this command from an unrestricted terminal or existing tmux session."
            : serverError?.code === "EADDRINUSE"
              ? "Another process is using this port. Stop it or rerun with --port <free-port>."
              : "Check server.js output and local port permissions.",
      },
      null,
      2,
    ),
  );
  process.exit(1);
}

main().catch((error) => {
  console.error(
    JSON.stringify(
      {
        ok: false,
        error: String(error?.message || error),
      },
      null,
      2,
    ),
  );
  process.exit(1);
});
