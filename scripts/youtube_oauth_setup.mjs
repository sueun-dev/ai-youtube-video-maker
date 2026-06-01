#!/usr/bin/env node

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const authorizationEndpoint =
  process.env.YOUTUBE_AUTHORIZATION_ENDPOINT || "https://accounts.google.com/o/oauth2/v2/auth";
const tokenEndpoint = process.env.YOUTUBE_TOKEN_ENDPOINT || "https://oauth2.googleapis.com/token";
const requiredScopes = [
  "https://www.googleapis.com/auth/youtube.upload",
  "https://www.googleapis.com/auth/youtube.force-ssl",
];

loadDotEnv();

function parseArgs(argv = []) {
  const args = {
    redirectUri: process.env.YOUTUBE_REDIRECT_URI || "http://127.0.0.1:8080/oauth2callback",
    timeoutMs: Math.max(10000, Number(process.env.YOUTUBE_OAUTH_SETUP_TIMEOUT_MS) || 20000),
  };
  for (let index = 0; index < argv.length; index += 1) {
    const item = argv[index];
    if (item.startsWith("--") && item.includes("=")) {
      const [key, ...valueParts] = item.slice(2).split("=");
      args[key === "redirect-uri" ? "redirectUri" : key] = valueParts.join("=");
    } else if (item.startsWith("--")) {
      const key = item.slice(2);
      const normalized = key === "redirect-uri" ? "redirectUri" : key;
      const next = argv[index + 1];
      if (!next || next.startsWith("--")) args[normalized] = true;
      else {
        args[normalized] = next;
        index += 1;
      }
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

function redact(value) {
  const text = String(value || "");
  if (!text) return "";
  if (text.length <= 10) return "***";
  return `${text.slice(0, 4)}...${text.slice(-4)}`;
}

function clipIssue(value, max = 700) {
  const text = String(value || "")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > max ? `${text.slice(0, max)}...` : text;
}

function clientConfig() {
  return {
    clientId: process.env.YOUTUBE_CLIENT_ID || process.env.GOOGLE_CLIENT_ID || "",
    clientSecret: process.env.YOUTUBE_CLIENT_SECRET || process.env.GOOGLE_CLIENT_SECRET || "",
  };
}

function requireClientId(config) {
  if (!config.clientId) {
    throw new Error("Missing YOUTUBE_CLIENT_ID or GOOGLE_CLIENT_ID.");
  }
}

function authUrl({ clientId, redirectUri }) {
  const url = new URL(authorizationEndpoint);
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", requiredScopes.join(" "));
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("include_granted_scopes", "true");
  return url.toString();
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

async function fetchWithTimeout(url, options, timeoutMs) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

async function exchangeCode({ code, clientId, clientSecret, redirectUri, timeoutMs }) {
  if (!clientSecret) throw new Error("Missing YOUTUBE_CLIENT_SECRET or GOOGLE_CLIENT_SECRET.");
  if (!code || code === true) throw new Error("Pass --code <authorization-code> after approving the consent URL.");

  const body = new URLSearchParams({
    code,
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: redirectUri,
    grant_type: "authorization_code",
  });
  const response = await fetchWithTimeout(
    tokenEndpoint,
    {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body,
    },
    timeoutMs,
  );
  const raw = await response.text();
  let payload;
  try {
    payload = raw ? JSON.parse(raw) : {};
  } catch {
    payload = { error_description: raw };
  }
  if (!response.ok || !payload.access_token) {
    throw new Error(payload.error_description || payload.error || `OAuth code exchange HTTP ${response.status}`);
  }
  return payload;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const config = clientConfig();
  requireClientId(config);
  const url = authUrl({ clientId: config.clientId, redirectUri: args.redirectUri });

  if (!args.code) {
    console.log(
      JSON.stringify(
        {
          ok: true,
          mode: "authorization-url",
          provider: "youtube-oauth",
          authorizationUrl: url,
          redirectUri: args.redirectUri,
          requiredScopes,
          clientId: redact(config.clientId),
          nextStep:
            "Open authorizationUrl, approve access, copy the code from the redirected URL, then run npm run setup:youtube-oauth -- --code <code>.",
          note: "This prints no secrets. The loopback redirect may show a browser connection error; the URL bar should still contain the authorization code.",
        },
        null,
        2,
      ),
    );
    return;
  }

  const token = await exchangeCode({
    code: args.code,
    clientId: config.clientId,
    clientSecret: config.clientSecret,
    redirectUri: args.redirectUri,
    timeoutMs: Number(args.timeoutMs) || 20000,
  });
  const scopes = String(token.scope || "")
    .split(/\s+/)
    .filter(Boolean);
  const missingScopes = requiredScopes.filter((scope) => !new Set(scopes).has(scope));
  if (missingScopes.length) {
    throw new Error(`Token exchange succeeded but required scope(s) are missing: ${missingScopes.join(", ")}`);
  }
  if (!token.refresh_token) {
    throw new Error("OAuth response did not include refresh_token. Re-run the authorization URL with prompt=consent.");
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        mode: "code-exchange",
        provider: "youtube-oauth",
        token: redact(token.access_token),
        refreshToken: redact(token.refresh_token),
        expiresIn: token.expires_in || null,
        scopeCount: scopes.length,
        requiredScopes,
        missingScopes: [],
        envKeysToSet: ["YOUTUBE_CLIENT_ID", "YOUTUBE_CLIENT_SECRET", "YOUTUBE_REFRESH_TOKEN"],
        nextStep: "Put the refresh token in .env, then run npm run smoke:youtube-auth.",
        note: "Token exchange passed and required YouTube upload/caption scopes are present. Secrets are redacted in this output.",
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
        provider: "youtube-oauth",
        error: clipIssue(error.message || error),
        diagnostic,
        requiredScopes,
        note: "YouTube OAuth setup failed. This script prints authorization URLs and redacted token status only; it does not upload a video.",
      },
      null,
      2,
    ),
  );
  process.exit(1);
});
