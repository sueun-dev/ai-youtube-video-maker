#!/usr/bin/env node

import net from "node:net";

import { serverSourceIdentity } from "./server_identity.mjs";
import { requiredManifestContractVersion } from "./upload_package_contract.mjs";

const DEFAULT_URL = "http://127.0.0.1:5173";
const baseUrl = String(process.argv[2] || process.env.AI_VIDEO_SERVER_URL || DEFAULT_URL).replace(/\/+$/, "");
const statusUrl = `${baseUrl}/api/status`;
const expectedIdentity = serverSourceIdentity({ contractVersion: requiredManifestContractVersion });

function tcpProbe(url) {
  return new Promise((resolve) => {
    let parsed;
    try {
      parsed = new URL(url);
    } catch (error) {
      resolve({ reachable: false, error: `invalid URL: ${error.message}` });
      return;
    }
    const host = parsed.hostname.replace(/^\[|\]$/g, "");
    const port = Number(parsed.port || (parsed.protocol === "https:" ? 443 : 80));
    const socket = net.createConnection({ host, port });
    const done = (payload) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve({ host, port, ...payload });
    };
    socket.setTimeout(1500);
    socket.once("connect", () => done({ reachable: true }));
    socket.once("timeout", () => done({ reachable: false, error: "tcp timeout" }));
    socket.once("error", (error) => done({ reachable: false, error: error.code || error.message }));
  });
}

async function fail(message, details = {}) {
  const tcp = await tcpProbe(baseUrl);
  console.error(
    JSON.stringify(
      {
        ok: false,
        statusUrl,
        expectedManifestContractVersion: requiredManifestContractVersion,
        expectedSourceFingerprint: expectedIdentity.sourceFingerprint,
        message,
        tcp,
        hint: tcp.reachable
          ? "TCP is open but /api/status failed. The running server may be stale or not this app."
          : "No reachable current server. Start or restart the app before browser generation.",
        ...details,
      },
      null,
      2,
    ),
  );
  process.exit(1);
}

try {
  const response = await fetch(statusUrl, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(4000),
  });
  if (!response.ok) await fail(`status endpoint returned HTTP ${response.status}`);

  const status = await response.json();
  const actual = status.manifestContractVersion || null;
  const actualSourceFingerprint = status.sourceFingerprint || null;
  if (!actual) {
    await fail("running server is stale: /api/status does not expose manifestContractVersion", { actual });
  }
  if (actual !== requiredManifestContractVersion) {
    await fail("running server contract does not match the current upload/render contract", { actual });
  }
  if (!actualSourceFingerprint) {
    await fail("running server is stale: /api/status does not expose sourceFingerprint", {
      actualSourceFingerprint,
    });
  }
  if (actualSourceFingerprint !== expectedIdentity.sourceFingerprint) {
    await fail("running server source fingerprint does not match the current worktree", {
      actualSourceFingerprint,
      expectedSourceFingerprint: expectedIdentity.sourceFingerprint,
      expectedSourceIdentityFileCount: expectedIdentity.fileCount,
      actualSourceIdentityFileCount: status.sourceIdentityFileCount || null,
    });
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        statusUrl,
        manifestContractVersion: actual,
        sourceFingerprint: actualSourceFingerprint,
        sourceIdentityFileCount: status.sourceIdentityFileCount || null,
        provider: status.provider || null,
        model: status.model || null,
        manifestReasoningEfforts: status.manifestReasoningEfforts || null,
        formats: Array.isArray(status.formats) ? status.formats.map((format) => format.id) : [],
      },
      null,
      2,
    ),
  );
} catch (error) {
  await fail("could not reach the local video server", { error: String(error.message || error) });
}
