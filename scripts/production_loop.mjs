#!/usr/bin/env node

import { spawn, spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { productionJobPlan, productionPackageFilters } from "./production_job_contract.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));

function parseArgs(argv = []) {
  const args = {
    host: process.env.HOST || "127.0.0.1",
    port: Number(process.env.PORT || 5173),
    dir: path.join(root, "render-packages"),
    state: path.join(root, ".cache/render-package-watch-state.json"),
    intervalMs: 2500,
    maxPackages: 1,
    serverTimeoutMs: Math.max(2000, Number(process.env.SERVER_VERIFY_TIMEOUT_MS) || 12000),
    executePrivateUpload: false,
    notifySubscribers: false,
    requireBrowserRender: true,
    requireUploadTts: true,
    allowPreviewPackages: false,
    goalProof: true,
    collectEvidence: true,
    strictGoalProof: false,
    liveManifest: false,
    liveTts: false,
    liveYoutubeAuth: false,
    dryRun: false,
    once: false,
    noServer: false,
    noWatch: false,
    serverUrl: "",
  };
  for (let index = 0; index < argv.length; index += 1) {
    const item = argv[index];
    if (item === "--dry-run") args.dryRun = true;
    else if (item === "--once") args.once = true;
    else if (item === "--no-server") args.noServer = true;
    else if (item === "--no-watch") args.noWatch = true;
    else if (item === "--execute-private-upload" || item === "--execute-upload") args.executePrivateUpload = true;
    else if (item === "--notify-subscribers") args.notifySubscribers = true;
    else if (item === "--no-goal-proof") args.goalProof = false;
    else if (item === "--goal-proof") args.goalProof = true;
    else if (item === "--no-collect-evidence") args.collectEvidence = false;
    else if (item === "--collect-evidence") args.collectEvidence = true;
    else if (item === "--strict-goal-proof") args.strictGoalProof = true;
    else if (item === "--live-manifest") args.liveManifest = true;
    else if (item === "--live-tts") args.liveTts = true;
    else if (item === "--live-youtube-auth") args.liveYoutubeAuth = true;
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
  normalizeServerUrl(args);
  return args;
}

function assignArg(args, key, value) {
  const normalized =
    key === "server-timeout-ms"
      ? "serverTimeoutMs"
      : key === "interval-ms"
        ? "intervalMs"
        : key === "max-packages"
          ? "maxPackages"
          : key === "server-url"
            ? "serverUrl"
            : key === "require-browser-render"
              ? "requireBrowserRender"
              : key === "require-upload-tts"
                ? "requireUploadTts"
                : key === "allow-preview-packages"
                  ? "allowPreviewPackages"
                  : key === "goal-proof"
                    ? "goalProof"
                    : key === "collect-evidence"
                      ? "collectEvidence"
                      : key === "strict-goal-proof"
                        ? "strictGoalProof"
                        : key === "live-manifest"
                          ? "liveManifest"
                          : key === "live-tts"
                            ? "liveTts"
                            : key === "live-youtube-auth"
                              ? "liveYoutubeAuth"
                              : key;
  if (normalized === "host") args.host = String(value);
  else if (normalized === "port") args.port = Number(value) || args.port;
  else if (normalized === "dir") args.dir = path.resolve(String(value));
  else if (normalized === "state") args.state = path.resolve(String(value));
  else if (normalized === "intervalMs") args.intervalMs = Math.max(500, Number(value) || args.intervalMs);
  else if (normalized === "maxPackages") args.maxPackages = Math.max(1, Number(value) || args.maxPackages);
  else if (normalized === "serverTimeoutMs")
    args.serverTimeoutMs = Math.max(2000, Number(value) || args.serverTimeoutMs);
  else if (normalized === "serverUrl") args.serverUrl = String(value);
  else if (normalized === "requireBrowserRender") args.requireBrowserRender = value !== "false";
  else if (normalized === "requireUploadTts") args.requireUploadTts = value !== "false";
  else if (normalized === "allowPreviewPackages") {
    args.allowPreviewPackages = value !== "false";
    if (args.allowPreviewPackages) {
      args.requireBrowserRender = false;
      args.requireUploadTts = false;
    }
  } else if (
    normalized === "goalProof" ||
    normalized === "collectEvidence" ||
    normalized === "strictGoalProof" ||
    normalized === "liveManifest" ||
    normalized === "liveTts" ||
    normalized === "liveYoutubeAuth"
  ) {
    args[normalized] = value !== "false";
  } else args[normalized] = value;
}

function normalizeServerUrl(args) {
  if (!args.serverUrl) return;
  try {
    const parsed = new URL(args.serverUrl);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      args.host = parsed.hostname || args.host;
      args.port = Number(parsed.port || (parsed.protocol === "https:" ? 443 : 80)) || args.port;
      args.serverUrl = parsed.origin;
    }
  } catch {
    args.serverUrl = "";
  }
}

function serverUrl(args) {
  return args.serverUrl || `http://${args.host}:${args.port}`;
}

function packageFilterArgs(args = {}) {
  const output = [];
  const filters = productionPackageFilters(args);
  for (const key of ["topic", "style"]) {
    if (filters[key]) output.push(`--${key}`, String(filters[key]));
  }
  if (filters.format) output.push("--format", String(filters.format));
  if (filters.requireBrowserRender === true) {
    output.push("--require-browser-render");
  }
  if (filters.requireUploadTts === true) {
    output.push("--require-upload-tts");
  }
  if (filters.allowPreviewPackages === true) output.push("--allow-preview-packages");
  return output;
}

function commandPlan(args) {
  const url = serverUrl(args);
  const job = productionJobPlan(args);
  const server = args.noServer
    ? null
    : [
        process.execPath,
        "scripts/verified_server.mjs",
        "--host",
        args.host,
        "--port",
        String(args.port),
        "--timeout-ms",
        String(args.serverTimeoutMs),
        ...(args.once ? ["--once"] : []),
      ];
  const watcher = args.noWatch
    ? null
    : [
        process.execPath,
        "scripts/watch_render_packages.mjs",
        "--dir",
        args.dir,
        "--state",
        args.state,
        "--server-url",
        url,
        "--interval-ms",
        String(args.intervalMs),
        "--max-packages",
        String(args.maxPackages),
        ...packageFilterArgs(args),
        ...(args.once ? ["--once"] : []),
        ...(args.goalProof ? ["--goal-proof"] : ["--no-goal-proof"]),
        ...(args.collectEvidence ? ["--collect-evidence"] : ["--no-collect-evidence"]),
        ...(args.strictGoalProof ? ["--strict-goal-proof"] : []),
        ...(args.liveManifest ? ["--live-manifest"] : []),
        ...(args.liveTts ? ["--live-tts"] : []),
        ...(args.liveYoutubeAuth ? ["--live-youtube-auth"] : []),
        ...(args.executePrivateUpload ? ["--execute-private-upload"] : []),
        ...(args.notifySubscribers ? ["--notify-subscribers"] : []),
      ];
  return { server, watcher, serverUrl: url, job };
}

function commandDisplay(command) {
  return command ? command.map((item) => (/\s/.test(item) ? JSON.stringify(item) : item)).join(" ") : null;
}

function printJson(payload) {
  console.log(JSON.stringify(payload, null, 2));
}

function runSync(command, label) {
  if (!command) return { skipped: true };
  const result = spawnSync(command[0], command.slice(1), {
    cwd: root,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    maxBuffer: 8 * 1024 * 1024,
  });
  const stdout = String(result.stdout || "").trim();
  const stderr = String(result.stderr || "").trim();
  let parsed = null;
  if (stdout.startsWith("{")) {
    try {
      parsed = JSON.parse(stdout);
    } catch {}
  }
  return {
    ok: result.status === 0,
    label,
    status: result.status,
    signal: result.signal,
    stdout,
    stderr,
    parsed,
    error: result.error ? String(result.error.message || result.error) : null,
  };
}

function spawnManaged(command, label) {
  if (!command) return null;
  const child = spawn(command[0], command.slice(1), {
    cwd: root,
    stdio: ["ignore", "pipe", "pipe"],
  });
  const state = {
    label,
    child,
    stdout: "",
    stderr: "",
    startedAt: Date.now(),
    reusedExistingServer: false,
  };
  child.stdout.on("data", (chunk) => {
    const text = chunk.toString("utf8");
    state.stdout += text;
    if (/"reused"\s*:\s*true/.test(state.stdout)) state.reusedExistingServer = true;
    process.stdout.write(`[${label}] ${text}`);
  });
  child.stderr.on("data", (chunk) => {
    const text = chunk.toString("utf8");
    state.stderr += text;
    process.stderr.write(`[${label}] ${text}`);
  });
  return state;
}

function terminateChildren(children, signal = "SIGTERM") {
  for (const item of children) {
    if (item?.child && item.child.exitCode === null && !item.child.killed) {
      item.child.kill(signal);
    }
  }
}

async function runLongLived(plan, args) {
  const children = [spawnManaged(plan.server, "server"), spawnManaged(plan.watcher, "watcher")].filter(Boolean);
  if (!children.length) {
    printJson({
      ok: false,
      error: "Nothing to run. Remove --no-server or --no-watch.",
    });
    process.exit(1);
  }

  printJson({
    ok: true,
    running: true,
    serverUrl: plan.serverUrl,
    job: plan.job,
    executePrivateUpload: args.executePrivateUpload,
    note: args.executePrivateUpload
      ? "Running verified server/package watcher loop with explicit private upload execution enabled."
      : "Running verified server/package watcher loop. Private upload execution is disabled unless --execute-private-upload is passed.",
  });

  let shuttingDown = false;
  const shutdown = (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    terminateChildren(children, signal);
  };
  process.once("SIGINT", () => shutdown("SIGINT"));
  process.once("SIGTERM", () => shutdown("SIGTERM"));

  const exitCode = await new Promise((resolve) => {
    let active = children.length;
    for (const item of children) {
      item.child.on("exit", (code, signal) => {
        active -= 1;
        const runtimeMs = Date.now() - item.startedAt;
        const reusedServer = item.label === "server" && code === 0 && runtimeMs < 5000 && item.reusedExistingServer;
        if (shuttingDown) {
          if (active === 0) resolve(0);
          return;
        }
        if (reusedServer) {
          printJson({
            ok: true,
            reused: true,
            serverUrl: plan.serverUrl,
            job: plan.job,
            note: "A verified server was already running, so the production loop is keeping the package watcher active.",
          });
          if (active === 0) resolve(0);
          return;
        }
        const failed = code !== 0 || signal;
        if (failed || item.label !== "server") {
          terminateChildren(children);
          resolve(code || 1);
          return;
        }
        if (active === 0) resolve(code || 0);
      });
      item.child.on("error", () => {
        terminateChildren(children);
        resolve(1);
      });
    }
  });
  process.exit(exitCode);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const plan = commandPlan(args);
  if (args.dryRun) {
    printJson({
      ok: true,
      dryRun: true,
      serverUrl: plan.serverUrl,
      commands: {
        server: commandDisplay(plan.server),
        watcher: commandDisplay(plan.watcher),
      },
      job: plan.job,
      safety: {
        privateUploadExecutionRequiresFlag: true,
        executePrivateUpload: args.executePrivateUpload,
        productionPackageRequiresBrowserRender: args.requireBrowserRender === true,
        productionPackageRequiresUploadTts: args.requireUploadTts === true,
        allowPreviewPackages: args.allowPreviewPackages === true,
        watcherRunsGoalProof: args.goalProof === true,
        watcherCollectsEvidence: args.collectEvidence === true,
        strictGoalProof: args.strictGoalProof === true,
        liveManifest: args.liveManifest === true,
        liveTts: args.liveTts === true,
        liveYoutubeAuth: args.liveYoutubeAuth === true,
        noShell: true,
        serverFingerprintCheckedBy: "scripts/verified_server.mjs",
        packageIntakeCheckedBy: "scripts/watch_render_packages.mjs",
      },
    });
    return;
  }

  if (args.once) {
    const server = runSync(plan.server, "server");
    if (server.ok === false) {
      printJson({ ok: false, complete: false, server, watcher: { skipped: true } });
      process.exit(1);
    }
    const watcher = runSync(plan.watcher, "watcher");
    const ok = watcher.ok !== false;
    printJson({
      ok,
      complete: server.parsed?.ok === true && watcher.parsed?.complete === true,
      job: plan.job,
      server,
      watcher,
      note: "One-shot production loop completed. It verifies the server when enabled and runs package watcher intake once.",
    });
    if (!ok) process.exit(1);
    return;
  }

  await runLongLived(plan, args);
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
