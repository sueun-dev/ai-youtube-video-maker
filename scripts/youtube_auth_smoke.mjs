#!/usr/bin/env node

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { getAccessToken } from "./youtube_private_upload.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const requiredScopes = [
  "https://www.googleapis.com/auth/youtube.upload",
  "https://www.googleapis.com/auth/youtube.force-ssl",
];

loadDotEnv();

function parseArgs(argv = []) {
  const args = {
    timeoutMs: Math.max(10000, Number(process.env.YOUTUBE_AUTH_SMOKE_TIMEOUT_MS) || 20000),
  };
  for (let index = 0; index < argv.length; index += 1) {
    const item = argv[index];
    if (item.startsWith("--") && item.includes("=")) {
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

function clipIssue(value, max = 700) {
  const text = String(value || "")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > max ? `${text.slice(0, max)}...` : text;
}

function parseScopes(value) {
  return String(value || "")
    .split(/\s+/)
    .map((scope) => scope.trim())
    .filter(Boolean);
}

function missingRequiredScopes(scopes) {
  const scopeSet = new Set(scopes);
  return requiredScopes.filter((scope) => !scopeSet.has(scope));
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

async function tokenInfo({ accessToken, timeoutMs }) {
  const endpoint = process.env.YOUTUBE_TOKENINFO_ENDPOINT || "https://oauth2.googleapis.com/tokeninfo";
  const url = new URL(endpoint);
  url.searchParams.set("access_token", accessToken);
  const response = await fetchWithTimeout(url, { headers: { accept: "application/json" } }, timeoutMs);
  const text = await response.text();
  let payload;
  try {
    payload = text ? JSON.parse(text) : {};
  } catch {
    payload = { error_description: text };
  }
  if (!response.ok) {
    throw new Error(payload.error_description || payload.error || `tokeninfo HTTP ${response.status}`);
  }
  return payload;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const token = await getAccessToken();
  let scopes = parseScopes(token.scope);
  let tokenInfoPayload = null;
  let tokenInfoChecked = false;
  if (!scopes.length || token.source === "access-token") {
    tokenInfoPayload = await tokenInfo({ accessToken: token.accessToken, timeoutMs: Number(args.timeoutMs) || 20000 });
    tokenInfoChecked = true;
    scopes = parseScopes(tokenInfoPayload.scope);
  }
  const missing = missingRequiredScopes(scopes);
  if (missing.length) {
    throw new Error(`YouTube OAuth token is missing required scope(s): ${missing.join(", ")}`);
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        provider: "youtube-oauth",
        tokenSource: token.source,
        token: token.redacted,
        tokenInfoChecked,
        scopeCount: scopes.length,
        requiredScopes,
        missingScopes: [],
        expiresIn: token.expiresIn || tokenInfoPayload?.expires_in || null,
        audience: tokenInfoPayload?.aud || null,
        note: "YouTube OAuth smoke passed: token was obtained and required upload/caption scopes are present. No video upload was attempted.",
      },
      null,
      2,
    ),
  );
}

main().catch((error) => {
  console.error(
    JSON.stringify(
      {
        ok: false,
        provider: "youtube-oauth",
        error: clipIssue(error.message || error),
        requiredScopes,
        note: "YouTube OAuth smoke failed. This checks token availability and scopes only; it does not upload video or print secrets.",
      },
      null,
      2,
    ),
  );
  process.exit(1);
});
