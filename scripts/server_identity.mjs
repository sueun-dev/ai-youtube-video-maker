import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const defaultRoot = fileURLToPath(new URL("..", import.meta.url));

const serverIdentityFiles = [
  "package.json",
  "server.js",
  "app.js",
  "index.html",
  "styles.css",
  "VIDEO_SYSTEM_PROMPT.md",
  "scripts/server_identity.mjs",
  "scripts/oauth_manifest.py",
  "scripts/upload_package_contract.mjs",
  "scripts/render_package_store.mjs",
  "scripts/package_intake.mjs",
  "scripts/build_proof_bundle.mjs",
  "scripts/verify_upload_package.mjs",
  "scripts/youtube_private_upload.mjs",
];

function fileHash(filePath) {
  const hash = createHash("sha256");
  const buffer = readFileSync(filePath);
  hash.update(buffer);
  return {
    bytes: buffer.length,
    sha256: hash.digest("hex"),
  };
}

function serverSourceIdentity({ rootDir = defaultRoot, contractVersion = "" } = {}) {
  const root = path.resolve(rootDir);
  const hash = createHash("sha256");
  const files = [];
  hash.update(`contractVersion\0${contractVersion}\0`);
  for (const relativePath of serverIdentityFiles) {
    const absolutePath = path.join(root, relativePath);
    if (!existsSync(absolutePath)) {
      hash.update(`${relativePath}\0missing\0`);
      files.push({ path: relativePath, missing: true, bytes: 0, sha256: null });
      continue;
    }
    const item = fileHash(absolutePath);
    hash.update(`${relativePath}\0${item.bytes}\0${item.sha256}\0`);
    files.push({ path: relativePath, ...item });
  }
  return {
    contractVersion,
    sourceFingerprint: `sha256-${hash.digest("hex")}`,
    fileCount: files.length,
    files,
  };
}

export { serverIdentityFiles, serverSourceIdentity };
