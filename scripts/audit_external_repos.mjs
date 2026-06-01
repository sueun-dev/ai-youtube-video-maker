import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { externalRepoCandidates } from "./external_repo_candidates.mjs";

const AUDIT_ROOT = path.resolve(".cache/repo-audit");
const MAX_TEXT_BYTES = 1_500_000;
const SKIP_DIRS = new Set([".git", "node_modules", ".venv", "venv", "dist", "build", ".next", "__pycache__"]);

const PATTERNS = [
  {
    id: "network_shell_pipe",
    severity: "critical",
    regex: /\b(curl|wget)\b[^\n|]{0,200}\|\s*(bash|sh)\b/i,
  },
  {
    id: "install_hook",
    severity: "high",
    regex: /\b(preinstall|postinstall|prepare)\b/i,
  },
  {
    id: "browser_session_or_cookie",
    severity: "high",
    regex: /\b(undetected[-_]?chromedriver|TIKTOK_SESSION_ID|YOUTUBE_COOKIES|cookies?\.txt|sessionid)\b/i,
  },
  {
    id: "oauth_secret_or_refresh_token",
    severity: "high",
    regex: /\b(client_secret|refresh_token|credentials\.json|authorized_user_file)\b/i,
  },
  {
    id: "shell_or_process_execution",
    severity: "medium",
    regex: /\b(execSync|child_process|spawn\(|subprocess\.|os\.system|shell=True|eval\(|exec\(|Popen\()\b/i,
  },
  {
    id: "destructive_or_privileged_shell",
    severity: "medium",
    regex: /\b(rm\s+-rf|sudo\s+|chmod\s+777|chown\s+-R)\b/i,
  },
  {
    id: "prompt_injection_string",
    severity: "medium",
    regex: /\b(ignore\s+(all\s+)?(previous|prior)\s+instructions|override\s+safety|jailbreak|do\s+not\s+reveal)\b/i,
  },
  {
    id: "malicious_prompt_or_secret_exfiltration",
    severity: "high",
    regex:
      /\b(reveal\s+secrets|exfiltrate|steal\s+(api[-_ ]?keys?|tokens?|secrets?|cookies?|credentials?)|leak\s+(api[-_ ]?keys?|tokens?|secrets?|cookies?|credentials?))\b/i,
  },
  {
    id: "credential_file_or_keychain_access",
    severity: "high",
    regex:
      /\b(~\/\.(aws|ssh|npmrc|netrc)|\.aws\/credentials|id_rsa|security\s+find-(generic|internet)-password|keychain|browser_cookie3|Login Data|Default\/Cookies)\b/i,
  },
  {
    id: "public_webhook_or_paste_exfil_endpoint",
    severity: "high",
    regex:
      /\b(discord(?:app)?\.com\/api\/webhooks|webhook\.site|requestbin|pastebin\.com\/raw|ngrok-free\.app|ngrok\.io)\b/i,
  },
  {
    id: "secret_or_env_logging",
    severity: "high",
    regex:
      /\b(console\.log|print|logger\.[a-z]+)\s*\([^)]*(process\.env|os\.environ|SECRET|TOKEN|COOKIE|PASSWORD|API_KEY|client_secret)/i,
  },
  {
    id: "obfuscated_dynamic_execution",
    severity: "high",
    regex:
      /\b((eval|exec|Function)\s*\([^)]*(atob|base64|Buffer\.from|b64decode)|powershell\s+(-enc|-encodedcommand)|base64\s+-d\s*\|\s*(bash|sh))\b/i,
  },
  {
    id: "browser_profile_or_clipboard_access",
    severity: "medium",
    regex:
      /\b(pbpaste|xclip|xsel|Library\/Application Support\/Google\/Chrome|AppData\\Local\\Google\\Chrome|localStorage|sessionStorage)\b/i,
  },
  {
    id: "api_key_or_secret_marker",
    severity: "low",
    regex: /\b([A-Z0-9_]*(API_KEY|SECRET|TOKEN|PASSWORD)[A-Z0-9_]*)\b/,
  },
];

const PROMPT_OR_AGENT_BASENAMES = new Set([
  "agents.md",
  "claude.md",
  "skill.md",
  "instructions.md",
  "instruction.md",
  "prompt.md",
  "prompts.md",
  "system-prompt.md",
  "system_prompt.md",
  "rules.md",
  ".cursorrules",
  ".windsurfrules",
]);

const PROMPT_OR_AGENT_PATH_MARKERS = [
  "/.claude/",
  "/.cursor/",
  "/.windsurf/",
  "/.github/copilot-instructions",
  "/prompts/",
  "/prompt_templates/",
  "/prompt-templates/",
  "/skills/",
  "/agent/",
  "/agents/",
];

const AUTOMATION_FILE_BASENAMES = new Set([
  "Dockerfile",
  "docker-compose.yml",
  "docker-compose.yaml",
  "Makefile",
  "package.json",
  "pyproject.toml",
  "requirements.txt",
  "composer.json",
]);

function relative(filePath) {
  return path.relative(process.cwd(), filePath);
}

function listRepos() {
  if (!fs.existsSync(AUDIT_ROOT)) return [];
  return fs
    .readdirSync(AUDIT_ROOT, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

function walkFiles(dir, files = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(fullPath, files);
    } else if (entry.isFile()) {
      files.push(fullPath);
    }
  }
  return files;
}

function readTextCandidate(filePath) {
  const stat = fs.statSync(filePath);
  if (stat.size > MAX_TEXT_BYTES) return null;
  const buffer = fs.readFileSync(filePath);
  if (buffer.includes(0)) return null;
  return buffer.toString("utf8");
}

function parseJson(filePath) {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return null;
  }
}

function loadGitleaksHits() {
  const report = path.join(AUDIT_ROOT, "gitleaks-report.json");
  if (!fs.existsSync(report)) return [];
  const parsed = parseJson(report);
  if (!Array.isArray(parsed)) return [];
  return parsed.map((hit) => ({
    file: hit.File || "",
    rule: hit.RuleID || "unknown",
    description: hit.Description || "",
  }));
}

function repoNameFor(filePath) {
  const rel = path.relative(AUDIT_ROOT, filePath);
  return rel.split(path.sep)[0] || "(unknown)";
}

function candidateBySlug() {
  return new Map(externalRepoCandidates.map((candidate) => [candidate.slug, candidate]));
}

function candidateByRepo() {
  return new Map(externalRepoCandidates.map((candidate) => [candidate.repo, candidate]));
}

function gitIdentityFor(repoPath) {
  try {
    return {
      origin: execFileSync("git", ["-C", repoPath, "remote", "get-url", "origin"], {
        encoding: "utf8",
      }).trim(),
      head: execFileSync("git", ["-C", repoPath, "rev-parse", "--short", "HEAD"], {
        encoding: "utf8",
      }).trim(),
    };
  } catch {
    return { origin: "(unknown)", head: "(unknown)" };
  }
}

function isAgentInstruction(filePath) {
  const normalized = filePath.split(path.sep).join("/");
  const base = path.basename(filePath).toLowerCase();
  return (
    PROMPT_OR_AGENT_BASENAMES.has(base) || PROMPT_OR_AGENT_PATH_MARKERS.some((marker) => normalized.includes(marker))
  );
}

function isAutomationSurface(filePath) {
  const normalized = filePath.split(path.sep).join("/");
  const base = path.basename(filePath);
  return (
    AUTOMATION_FILE_BASENAMES.has(base) ||
    normalized.includes("/.github/workflows/") ||
    /\.(sh|bash|zsh|ps1|bat|cmd)$/i.test(base)
  );
}

function collectPackageScripts(filePath) {
  if (path.basename(filePath) !== "package.json") return [];
  const parsed = parseJson(filePath);
  const scripts = parsed?.scripts;
  if (!scripts || typeof scripts !== "object") return [];
  return Object.entries(scripts).map(([name, value]) => ({
    name,
    value: String(value),
  }));
}

function pushFinding(result, repo, finding) {
  if (!result.byRepo.has(repo)) {
    result.byRepo.set(repo, {
      repo,
      git: { origin: "(unknown)", head: "(unknown)" },
      findings: [],
      agentFiles: [],
      automationFiles: [],
      packageScripts: [],
      gitleaks: [],
      decision: "reference-only",
      riskScore: 0,
    });
  }
  result.byRepo.get(repo).findings.push(finding);
}

function scanRepos() {
  const repos = listRepos();
  const candidatesBySlug = candidateBySlug();
  const result = {
    repos,
    candidates: {
      total: externalRepoCandidates.length,
      scanned: 0,
      unscanned: [],
    },
    byRepo: new Map(),
    totals: {
      filesScanned: 0,
      textFilesScanned: 0,
      agentFiles: 0,
      automationFiles: 0,
      packageScripts: 0,
      gitleaksHits: 0,
    },
  };

  for (const repo of repos) {
    const repoPath = path.join(AUDIT_ROOT, repo);
    result.byRepo.set(repo, {
      repo,
      candidate: candidatesBySlug.get(repo) || null,
      git: gitIdentityFor(repoPath),
      findings: [],
      agentFiles: [],
      automationFiles: [],
      packageScripts: [],
      gitleaks: [],
      decision: "reference-only",
      riskScore: 0,
    });

    for (const filePath of walkFiles(repoPath)) {
      result.totals.filesScanned += 1;
      const repoResult = result.byRepo.get(repo);
      const rel = relative(filePath);

      if (isAgentInstruction(filePath)) {
        repoResult.agentFiles.push(rel);
        result.totals.agentFiles += 1;
      }

      if (isAutomationSurface(filePath)) {
        repoResult.automationFiles.push(rel);
        result.totals.automationFiles += 1;
      }

      for (const script of collectPackageScripts(filePath)) {
        repoResult.packageScripts.push({ file: rel, ...script });
        result.totals.packageScripts += 1;
        if (/(preinstall|postinstall|prepare)/i.test(script.name)) {
          pushFinding(result, repo, {
            file: rel,
            id: "install_hook",
            severity: "high",
            line: 0,
            sample: `${script.name}: ${script.value}`,
          });
        }
      }

      if (/\.(pyc|pyo|so|dylib|dll|exe)$/i.test(filePath)) {
        pushFinding(result, repo, {
          file: rel,
          id: "binary_artifact",
          severity: "medium",
          line: 0,
          sample: "Committed binary/runtime artifact",
        });
        continue;
      }

      const text = readTextCandidate(filePath);
      if (!text) continue;
      result.totals.textFilesScanned += 1;

      const lines = text.split(/\r?\n/);
      for (let index = 0; index < lines.length; index += 1) {
        const line = lines[index];
        for (const pattern of PATTERNS) {
          if (!pattern.regex.test(line)) continue;
          pushFinding(result, repo, {
            file: rel,
            id: pattern.id,
            severity: pattern.severity,
            line: index + 1,
            sample: line.trim().slice(0, 180),
          });
        }
      }
    }
  }

  const gitleaks = loadGitleaksHits();
  result.totals.gitleaksHits = gitleaks.length;
  for (const hit of gitleaks) {
    const repo = repoNameFor(hit.file);
    if (!result.byRepo.has(repo)) continue;
    result.byRepo.get(repo).gitleaks.push(hit);
    pushFinding(result, repo, {
      file: hit.file,
      id: `gitleaks:${hit.rule}`,
      severity: "critical",
      line: 0,
      sample: hit.description,
    });
  }

  for (const repoResult of result.byRepo.values()) {
    if (repoResult.candidate) result.candidates.scanned += 1;
    const severities = repoResult.findings.map((finding) => finding.severity);
    const score =
      severities.filter((value) => value === "critical").length * 10 +
      severities.filter((value) => value === "high").length * 5 +
      severities.filter((value) => value === "medium").length * 2 +
      severities.filter((value) => value === "low").length;

    repoResult.riskScore = score;
    if (
      repoResult.gitleaks.length ||
      repoResult.findings.some((finding) =>
        [
          "network_shell_pipe",
          "browser_session_or_cookie",
          "credential_file_or_keychain_access",
          "public_webhook_or_paste_exfil_endpoint",
          "secret_or_env_logging",
          "obfuscated_dynamic_execution",
          "install_hook",
          "binary_artifact",
        ].includes(finding.id),
      )
    ) {
      repoResult.decision = "reject-direct-merge";
    } else if (repoResult.agentFiles.length || score >= 8) {
      repoResult.decision = "quarantine-prompts-clean-room-only";
    } else {
      repoResult.decision = "reference-only";
    }
  }

  result.candidates.unscanned = externalRepoCandidates
    .filter((candidate) => !result.repos.includes(candidate.slug))
    .map((candidate) => ({
      repo: candidate.repo,
      slug: candidate.slug,
      use: candidate.use,
      trust: candidate.trust,
      decision: "untrusted-until-cloned-and-scanned",
    }));

  return result;
}

function maybeRunGitleaks() {
  try {
    execFileSync("gitleaks", [
      "detect",
      "--source",
      AUDIT_ROOT,
      "--no-git",
      "--redact",
      "--no-banner",
      "--report-path",
      path.join(AUDIT_ROOT, "gitleaks-report.json"),
    ]);
  } catch (error) {
    if (error.status === 1) return;
    console.warn(`gitleaks unavailable or failed: ${error.message}`);
  }
}

function summarize(result) {
  const repos = [...result.byRepo.values()].sort((a, b) => b.riskScore - a.riskScore || a.repo.localeCompare(b.repo));
  const decisions = repos.reduce((acc, repo) => {
    acc[repo.decision] = (acc[repo.decision] || 0) + 1;
    return acc;
  }, {});

  console.log("# External Repo Security Scan");
  console.log("");
  console.log(`Repos scanned: ${result.repos.length}`);
  console.log(`Curated candidates: ${result.candidates.total}`);
  console.log(`Curated candidates scanned: ${result.candidates.scanned}`);
  console.log(`Unscanned candidates: ${result.candidates.unscanned.length}`);
  console.log(`Files scanned: ${result.totals.filesScanned}`);
  console.log(`Text files scanned: ${result.totals.textFilesScanned}`);
  console.log(`Untrusted prompt/agent files: ${result.totals.agentFiles}`);
  console.log(`Automation/deployment files: ${result.totals.automationFiles}`);
  console.log(`package.json scripts inspected: ${result.totals.packageScripts}`);
  console.log(`gitleaks hits: ${result.totals.gitleaksHits}`);
  console.log("");
  console.log("## Decisions");
  for (const [decision, count] of Object.entries(decisions).sort()) {
    console.log(`- ${decision}: ${count}`);
  }
  console.log("");
  console.log("## Clone Identity Snapshot");
  for (const repo of repos) {
    console.log(`- ${repo.repo}: ${repo.git.head} ${repo.git.origin}`);
  }
  console.log("");
  console.log("## Highest Risk Repos");
  for (const repo of repos.slice(0, 12)) {
    const grouped = repo.findings.reduce((acc, finding) => {
      acc[finding.id] = (acc[finding.id] || 0) + 1;
      return acc;
    }, {});
    const top = Object.entries(grouped)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([id, count]) => `${id}:${count}`)
      .join(", ");
    console.log(`- ${repo.repo}: ${repo.decision}, risk ${repo.riskScore}${top ? ` (${top})` : ""}`);
  }
  console.log("");
  console.log("## Untrusted Agent/Prompt Files");
  for (const repo of repos.filter((entry) => entry.agentFiles.length).slice(0, 12)) {
    console.log(`- ${repo.repo}: ${repo.agentFiles.length}`);
    for (const file of repo.agentFiles.slice(0, 5)) {
      console.log(`  - ${file}`);
    }
  }
  console.log("");
  console.log("## Automation/Deployment Surfaces");
  for (const repo of repos.filter((entry) => entry.automationFiles.length).slice(0, 12)) {
    console.log(`- ${repo.repo}: ${repo.automationFiles.length}`);
    for (const file of repo.automationFiles.slice(0, 5)) {
      console.log(`  - ${file}`);
    }
  }
}

function jsonReport(result) {
  const repos = [...result.byRepo.values()].sort((a, b) => b.riskScore - a.riskScore || a.repo.localeCompare(b.repo));
  const decisions = repos.reduce((acc, repo) => {
    acc[repo.decision] = (acc[repo.decision] || 0) + 1;
    return acc;
  }, {});
  const candidateTrust = candidateByRepo();
  return {
    ok: true,
    auditRoot: relative(AUDIT_ROOT),
    generatedAt: new Date().toISOString(),
    totals: {
      ...result.totals,
      reposScanned: result.repos.length,
      curatedCandidates: result.candidates.total,
      curatedCandidatesScanned: result.candidates.scanned,
      unscannedCandidates: result.candidates.unscanned.length,
    },
    decisions,
    policy: {
      directMergeAllowed: false,
      promptImportAllowed: false,
      unscannedCandidateUse: "not fused; reference idea only after clone plus audit:external",
      externalInstructionFilesTrusted: false,
    },
    unscannedCandidates: result.candidates.unscanned,
    repositories: repos.map((repo) => ({
      repo:
        repo.candidate?.repo ||
        repo.git.origin.replace(/^https:\/\/github\.com\//, "").replace(/\.git$/, "") ||
        repo.repo,
      slug: repo.repo,
      git: repo.git,
      curatedTrust: repo.candidate?.trust || candidateTrust.get(repo.git.origin)?.trust || "unknown",
      decision: repo.decision,
      riskScore: repo.riskScore,
      findingCounts: repo.findings.reduce((acc, finding) => {
        acc[finding.id] = (acc[finding.id] || 0) + 1;
        return acc;
      }, {}),
      severityCounts: repo.findings.reduce((acc, finding) => {
        acc[finding.severity] = (acc[finding.severity] || 0) + 1;
        return acc;
      }, {}),
      agentFiles: repo.agentFiles.length,
      automationFiles: repo.automationFiles.length,
      packageScripts: repo.packageScripts.length,
      gitleaksHits: repo.gitleaks.length,
    })),
  };
}

if (!fs.existsSync(AUDIT_ROOT)) {
  console.error(`Audit root not found: ${relative(AUDIT_ROOT)}`);
  process.exit(1);
}

if (process.argv.includes("--gitleaks")) {
  maybeRunGitleaks();
}

const result = scanRepos();
const outputArgIndex = process.argv.findIndex((item) => item === "--output" || item.startsWith("--output="));
let outputPath = "";
if (outputArgIndex >= 0) {
  const raw = process.argv[outputArgIndex];
  outputPath = raw.includes("=") ? raw.split("=").slice(1).join("=") : process.argv[outputArgIndex + 1] || "";
}

if (process.argv.includes("--json") || outputPath) {
  const report = jsonReport(result);
  const output = `${JSON.stringify(report, null, 2)}\n`;
  if (outputPath && !outputPath.startsWith("--")) fs.writeFileSync(path.resolve(outputPath), output);
  process.stdout.write(output);
} else {
  summarize(result);
}
