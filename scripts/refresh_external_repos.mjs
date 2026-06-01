#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { externalRepoCandidates, repoUrl } from "./external_repo_candidates.mjs";

const AUDIT_ROOT = path.resolve(".cache/repo-audit");
const DEFAULT_TIMEOUT_MS = 120_000;

function parseArgs(argv = []) {
  const args = {
    dryRun: false,
    audit: false,
    json: false,
    limit: Infinity,
    repos: [],
  };
  for (let index = 0; index < argv.length; index += 1) {
    const item = argv[index];
    if (item === "--dry-run") args.dryRun = true;
    else if (item === "--audit") args.audit = true;
    else if (item === "--json") args.json = true;
    else if (item === "--repo") {
      const next = argv[index + 1];
      if (next) {
        args.repos.push(next);
        index += 1;
      }
    } else if (item.startsWith("--repo=")) {
      args.repos.push(item.slice("--repo=".length));
    } else if (item === "--limit") {
      args.limit = Math.max(0, Number(argv[index + 1]) || 0);
      index += 1;
    } else if (item.startsWith("--limit=")) {
      args.limit = Math.max(0, Number(item.slice("--limit=".length)) || 0);
    }
  }
  return args;
}

function safeGitEnv() {
  return {
    ...process.env,
    GCM_INTERACTIVE: "never",
    GIT_ASKPASS: "true",
    GIT_LFS_SKIP_SMUDGE: "1",
    GIT_TERMINAL_PROMPT: "0",
    HUSKY: "0",
    npm_config_ignore_scripts: "true",
  };
}

function candidateMatches(candidate, filters) {
  if (!filters.length) return true;
  return filters.includes(candidate.repo) || filters.includes(candidate.slug);
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: options.cwd || process.cwd(),
    env: safeGitEnv(),
    encoding: "utf8",
    timeout: options.timeoutMs || DEFAULT_TIMEOUT_MS,
    maxBuffer: 4 * 1024 * 1024,
  });
  return {
    ok: result.status === 0,
    status: result.status,
    signal: result.signal,
    stdout: String(result.stdout || "").trim(),
    stderr: String(result.stderr || "").trim(),
    error: result.error ? String(result.error.message || result.error) : null,
  };
}

function gitIdentity(repoPath) {
  if (!fs.existsSync(repoPath)) return { origin: null, head: null };
  const origin = run("git", ["-C", repoPath, "remote", "get-url", "origin"]);
  const head = run("git", ["-C", repoPath, "rev-parse", "--short", "HEAD"]);
  return {
    origin: origin.ok ? origin.stdout : null,
    head: head.ok ? head.stdout : null,
  };
}

function safeTarget(slug) {
  const normalized = String(slug || "")
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (!normalized) throw new Error("empty repository slug");
  const target = path.resolve(AUDIT_ROOT, normalized);
  if (!target.startsWith(`${AUDIT_ROOT}${path.sep}`)) {
    throw new Error(`unsafe target path for ${slug}`);
  }
  return target;
}

function cloneCandidate(candidate, args) {
  const target = safeTarget(candidate.slug);
  if (fs.existsSync(target)) {
    return {
      repo: candidate.repo,
      slug: candidate.slug,
      status: "skipped-existing",
      path: path.relative(process.cwd(), target),
      ...gitIdentity(target),
      use: candidate.use,
      trust: candidate.trust,
    };
  }

  const cloneArgs = [
    "clone",
    "--depth",
    "1",
    "--filter=blob:none",
    "--no-tags",
    "--no-recurse-submodules",
    "-c",
    "core.hooksPath=/dev/null",
    repoUrl(candidate.repo),
    target,
  ];

  if (args.dryRun) {
    return {
      repo: candidate.repo,
      slug: candidate.slug,
      status: "dry-run",
      path: path.relative(process.cwd(), target),
      command: ["git", ...cloneArgs].join(" "),
      use: candidate.use,
      trust: candidate.trust,
    };
  }

  fs.mkdirSync(AUDIT_ROOT, { recursive: true });
  const clone = run("git", cloneArgs, { timeoutMs: DEFAULT_TIMEOUT_MS });
  if (!clone.ok) {
    return {
      repo: candidate.repo,
      slug: candidate.slug,
      status: "failed",
      path: path.relative(process.cwd(), target),
      issue: clone.stderr || clone.error || clone.stdout || `git exited ${clone.status}`,
      use: candidate.use,
      trust: candidate.trust,
    };
  }

  return {
    repo: candidate.repo,
    slug: candidate.slug,
    status: "cloned",
    path: path.relative(process.cwd(), target),
    ...gitIdentity(target),
    use: candidate.use,
    trust: candidate.trust,
  };
}

function runAudit(args) {
  if (args.dryRun || !args.audit) return null;
  return run(process.execPath, ["scripts/audit_external_repos.mjs", "--gitleaks"], {
    timeoutMs: 180_000,
  });
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  fs.mkdirSync(AUDIT_ROOT, { recursive: true });
  const selected = externalRepoCandidates
    .filter((candidate) => candidateMatches(candidate, args.repos))
    .slice(0, args.limit);
  const results = selected.map((candidate) => cloneCandidate(candidate, args));
  const audit = runAudit(args);
  const payload = {
    ok: !results.some((result) => result.status === "failed") && (!audit || audit.ok),
    auditRoot: path.relative(process.cwd(), AUDIT_ROOT),
    dryRun: args.dryRun,
    selected: selected.length,
    cloned: results.filter((result) => result.status === "cloned").length,
    skippedExisting: results.filter((result) => result.status === "skipped-existing").length,
    failed: results.filter((result) => result.status === "failed").length,
    results,
    audit: audit
      ? {
          ok: audit.ok,
          status: audit.status,
          stdout: audit.stdout,
          stderr: audit.stderr,
        }
      : null,
    safety:
      "Repos are cloned only into ignored .cache/repo-audit with LFS smudge disabled, prompts disabled, no submodules, no hooks, and no install scripts.",
  };

  if (args.json) {
    console.log(JSON.stringify(payload, null, 2));
  } else {
    console.log(`# External Repo Refresh\n`);
    console.log(`Selected: ${payload.selected}`);
    console.log(`Cloned: ${payload.cloned}`);
    console.log(`Skipped existing: ${payload.skippedExisting}`);
    console.log(`Failed: ${payload.failed}`);
    console.log(`Audit root: ${payload.auditRoot}`);
    console.log("");
    for (const result of results) {
      const suffix = result.issue ? ` - ${result.issue.split(/\r?\n/)[0]}` : "";
      console.log(`- ${result.status}: ${result.repo} -> ${result.path}${suffix}`);
    }
    if (audit) {
      console.log("");
      console.log(`Audit: ${audit.ok ? "passed" : "failed"} (${audit.status})`);
      if (audit.stdout) console.log(audit.stdout);
      if (audit.stderr) console.error(audit.stderr);
    }
  }

  if (!payload.ok) process.exit(1);
}

main();
