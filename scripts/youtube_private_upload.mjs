import { createReadStream } from "node:fs";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { requiredManifestContractVersion, requiredTtsAudioProofVersion } from "./upload_package_contract.mjs";
import { verifyUploadPackageFiles } from "./verify_upload_package.mjs";

const DEFAULT_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const YOUTUBE_UPLOAD_SCOPE = "https://www.googleapis.com/auth/youtube.upload";
const YOUTUBE_CAPTION_SCOPE = "https://www.googleapis.com/auth/youtube.force-ssl";
const uploadReceiptSuffix = "-youtube-upload-receipt.json";

function parseArgs(argv = []) {
  const args = {
    execute: false,
    dryRun: true,
    notifySubscribers: false,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const item = argv[index];
    if (item === "--execute") {
      args.execute = true;
      args.dryRun = false;
    } else if (item === "--dry-run") {
      args.execute = false;
      args.dryRun = true;
    } else if (item === "--notify-subscribers") {
      args.notifySubscribers = true;
    } else if (item.startsWith("--") && item.includes("=")) {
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

function endpointUrl(endpoint, query = {}) {
  const url = new URL(String(endpoint || "").replace(/^POST\s+/i, ""));
  for (const [key, value] of Object.entries(query || {})) {
    if (value !== undefined && value !== null && value !== "") url.searchParams.set(key, String(value));
  }
  return url.toString();
}

function redact(value) {
  const text = String(value || "");
  if (!text) return "";
  if (text.length <= 10) return "***";
  return `${text.slice(0, 4)}...${text.slice(-4)}`;
}

function urlHost(value) {
  try {
    return new URL(String(value || "")).hostname;
  } catch {
    return "";
  }
}

function trustedYouTubeApiHost(host) {
  return (
    host === "www.googleapis.com" ||
    host === "youtube.googleapis.com" ||
    host === "upload.youtube.com" ||
    host.endsWith(".googleapis.com")
  );
}

function receiptFilenameFor(metadata = {}) {
  return String(metadata.videoFilename || "youtube-upload.webm").replace(/\.webm$/i, uploadReceiptSuffix);
}

function stateMapForReceipt() {
  return [
    {
      id: "draft",
      status: "complete",
      proof: "AI manifest, metadata, sidecars, and source policy were verified before upload.",
    },
    {
      id: "rendered",
      status: "complete",
      proof: "Rendered WebM, measured TTS timing, captions, and thumbnail were verified before upload.",
    },
    { id: "packaged", status: "complete", proof: "Upload package verifier passed before the YouTube API calls." },
    {
      id: "private-uploaded",
      status: "complete",
      proof: "videos.insert returned a YouTube video id with private visibility.",
    },
    {
      id: "captioned",
      status: "complete",
      proof: "captions.insert returned a caption track id for the private video.",
    },
    {
      id: "reviewed",
      status: "pending",
      proof: "A human still must review the private video, facts, captions, sources, metadata, and thumbnail.",
    },
    { id: "public-ready", status: "blocked", proof: "Blocked until human review explicitly approves public release." },
  ];
}

function buildUploadReceipt({
  metadata,
  validation,
  result,
  tokenSource,
  notifySubscribers = false,
  executionMode = "youtube-api",
}) {
  const states = stateMapForReceipt();
  const apiTrace = Array.isArray(result.apiTrace) ? result.apiTrace : [];
  const requiredApiStages = [
    "videos.insert.session",
    "videos.insert.upload",
    "thumbnails.set",
    "captions.insert",
    "videos.list.readback",
    "captions.list.readback",
  ];
  const completedStages = new Set(apiTrace.map((entry) => entry.stage));
  const apiTraceComplete = requiredApiStages.every((stage) => completedStages.has(stage));
  const apiTraceSuccessful =
    apiTrace.length >= requiredApiStages.length &&
    apiTrace.every((entry) => Number(entry.status) >= 200 && Number(entry.status) < 300);
  const apiTraceTrustedHosts =
    apiTrace.length >= requiredApiStages.length &&
    apiTrace.every((entry) => trustedYouTubeApiHost(entry.host || urlHost(entry.url)));
  return {
    contractVersion: requiredManifestContractVersion,
    createdAt: new Date().toISOString(),
    executionMode,
    apiTrace,
    apiProof: {
      requiredStages: requiredApiStages,
      traceCount: apiTrace.length,
      completedStages: [...completedStages],
      allRequiredStagesPresent: apiTraceComplete,
      allStatusesSuccessful: apiTraceSuccessful,
      allHostsTrusted: apiTraceTrustedHosts,
    },
    metadataFilename: metadata.metadataFilename || "",
    videoFilename: metadata.videoFilename || "",
    captionFilename: metadata.captions?.vtt || "",
    thumbnailFilename: metadata.thumbnailFilename || "",
    uploadRequestFilename: metadata.uploadRequestFilename || "",
    videoId: result.videoId || "",
    videoUrl: result.videoUrl || "",
    privacyStatus: result.privacyStatus || "",
    captionId: result.captionId || "",
    captionLanguage: result.captionLanguage || metadata.youtube?.defaultLanguage || "ko",
    thumbnailSet: result.thumbnailSet === true,
    thumbnailResponse: result.thumbnailResponse || {},
    postUploadReadback: result.postUploadReadback || {},
    packageHashProof: validation.packageHashProof || {},
    tokenSource,
    notifySubscribers: Boolean(notifySubscribers),
    fileSizes: validation.fileSizes || {},
    humanReviewRequired: true,
    publicReleaseAllowed: false,
    uploadState: {
      contractVersion: requiredManifestContractVersion,
      currentState: "captioned",
      publicReleaseAllowed: false,
      states,
      invariants: [
        "privacyStatus remains private until reviewed",
        "publicReleaseAllowed stays false inside upload receipts",
        "thumbnail and captions must be uploaded before review can complete",
        "source-audit and claim-ledger review are required before public release",
      ],
    },
    checks: {
      packageVerified: validation.passed === true,
      realYouTubeApiExecution: executionMode === "youtube-api",
      apiTraceComplete: executionMode === "youtube-api" && apiTraceComplete,
      apiTraceSuccessful: executionMode === "youtube-api" && apiTraceSuccessful,
      apiTraceTrustedHosts: executionMode === "youtube-api" && apiTraceTrustedHosts,
      videoUploaded: Boolean(result.videoId),
      privatePrivacy: result.privacyStatus === "private",
      thumbnailUploaded: result.thumbnailSet === true,
      captionUploaded: Boolean(result.captionId),
      postUploadReadbackPassed: result.postUploadReadback?.passed === true,
      readbackVideoFound: result.postUploadReadback?.video?.found === true,
      readbackVideoPrivate: result.postUploadReadback?.video?.privatePrivacy === true,
      readbackVideoTitleMatches: result.postUploadReadback?.video?.titleMatches === true,
      readbackCaptionFound: result.postUploadReadback?.captions?.captionFound === true,
      readbackCaptionLanguageMatches: result.postUploadReadback?.captions?.languageMatches === true,
      packageHashProofPresent: validation.packageHashProof?.algorithm === "sha256",
      captionLanguageMatches:
        (result.captionLanguage || metadata.youtube?.defaultLanguage || "ko") ===
        (metadata.youtube?.defaultLanguage || "ko"),
      publicReleaseBlocked: true,
      noSubscriberNotification: !notifySubscribers,
    },
    note:
      executionMode === "youtube-api"
        ? "Private upload receipt. It proves package verification, private YouTube upload execution, and post-upload YouTube API readback, but public release still requires human review."
        : "Mock upload receipt for local tests only. It must not be accepted as production upload proof.",
  };
}

function validateUploadReceipt(receipt = {}, metadata = {}) {
  const issues = [];
  const push = (condition, message) => {
    if (!condition) issues.push(message);
  };
  const states = Array.isArray(receipt.uploadState?.states) ? receipt.uploadState.states : [];
  const stateMap = new Map(states.map((state) => [state.id, state]));
  const apiTrace = Array.isArray(receipt.apiTrace) ? receipt.apiTrace : [];
  const requiredApiStages = [
    "videos.insert.session",
    "videos.insert.upload",
    "thumbnails.set",
    "captions.insert",
    "videos.list.readback",
    "captions.list.readback",
  ];
  const completedApiStages = new Set(apiTrace.map((entry) => entry.stage));
  push(
    receipt.contractVersion === requiredManifestContractVersion,
    `receipt contractVersion must be ${requiredManifestContractVersion}`,
  );
  push(["youtube-api", "mock"].includes(receipt.executionMode), "receipt executionMode must be youtube-api or mock");
  if (receipt.executionMode === "youtube-api") {
    push(
      requiredApiStages.every((stage) => completedApiStages.has(stage)),
      "receipt apiTrace missing required YouTube API stages",
    );
    push(
      apiTrace.every((entry) => Number(entry.status) >= 200 && Number(entry.status) < 300),
      "receipt apiTrace contains non-success status",
    );
    push(
      apiTrace.every((entry) => trustedYouTubeApiHost(entry.host || urlHost(entry.url))),
      "receipt apiTrace contains untrusted API host",
    );
    push(receipt.apiProof?.allRequiredStagesPresent === true, "receipt apiProof must confirm all required stages");
    push(receipt.apiProof?.allStatusesSuccessful === true, "receipt apiProof must confirm successful statuses");
    push(receipt.apiProof?.allHostsTrusted === true, "receipt apiProof must confirm trusted API hosts");
  }
  push(
    receipt.metadataFilename === metadata.metadataFilename,
    "receipt metadataFilename does not match package metadata",
  );
  push(receipt.videoFilename === metadata.videoFilename, "receipt videoFilename does not match package metadata");
  push(receipt.captionFilename === metadata.captions?.vtt, "receipt captionFilename does not match package metadata");
  push(
    receipt.thumbnailFilename === metadata.thumbnailFilename,
    "receipt thumbnailFilename does not match package metadata",
  );
  push(Boolean(receipt.videoId), "receipt videoId missing");
  push(/^https:\/\/www\.youtube\.com\/watch\?v=/.test(receipt.videoUrl || ""), "receipt videoUrl invalid");
  push(receipt.privacyStatus === "private", "receipt privacyStatus must be private");
  push(receipt.thumbnailSet === true, "receipt thumbnailSet must be true");
  push(Boolean(receipt.captionId), "receipt captionId missing");
  push(
    receipt.captionLanguage === (metadata.youtube?.defaultLanguage || "ko"),
    "receipt captionLanguage does not match metadata",
  );
  push(receipt.humanReviewRequired === true, "receipt must require human review");
  push(receipt.postUploadReadback?.passed === true, "receipt postUploadReadback must pass");
  push(receipt.postUploadReadback?.video?.found === true, "receipt videos.list readback did not find video");
  push(receipt.postUploadReadback?.video?.videoIdMatches === true, "receipt videos.list videoId mismatch");
  push(receipt.postUploadReadback?.video?.privatePrivacy === true, "receipt videos.list privacyStatus must be private");
  push(receipt.postUploadReadback?.video?.titleMatches === true, "receipt videos.list title mismatch");
  push(
    receipt.postUploadReadback?.video?.languageMatches === true,
    "receipt videos.list language does not match metadata",
  );
  push(receipt.postUploadReadback?.captions?.captionFound === true, "receipt captions.list did not find caption");
  push(receipt.postUploadReadback?.captions?.captionIdMatches === true, "receipt captions.list captionId mismatch");
  push(receipt.postUploadReadback?.captions?.videoIdMatches === true, "receipt captions.list videoId mismatch");
  push(
    receipt.postUploadReadback?.captions?.languageMatches === true,
    "receipt captions.list language does not match metadata",
  );
  push(
    receipt.packageHashProof?.contractVersion === requiredManifestContractVersion,
    "receipt packageHashProof contractVersion invalid",
  );
  push(receipt.packageHashProof?.algorithm === "sha256", "receipt packageHashProof algorithm must be sha256");
  for (const [label, expectedFilename] of [
    ["metadata", metadata.metadataFilename],
    ["video", metadata.videoFilename],
    ["captions.vtt", metadata.captions?.vtt],
    ["thumbnail", metadata.thumbnailFilename],
  ]) {
    const entry = receipt.packageHashProof?.files?.[label] || {};
    push(entry.filename === expectedFilename, `receipt packageHashProof ${label} filename mismatch`);
    push(Number(entry.bytes) > 0, `receipt packageHashProof ${label} bytes missing`);
    push(/^[0-9a-f]{64}$/i.test(String(entry.sha256 || "")), `receipt packageHashProof ${label} sha256 invalid`);
  }
  push(receipt.publicReleaseAllowed === false, "receipt publicReleaseAllowed must be false");
  push(
    receipt.uploadState?.contractVersion === requiredManifestContractVersion,
    "receipt uploadState contractVersion invalid",
  );
  push(receipt.uploadState?.currentState === "captioned", "receipt uploadState currentState must be captioned");
  push(receipt.uploadState?.publicReleaseAllowed === false, "receipt uploadState publicReleaseAllowed must be false");
  for (const stateId of [
    "draft",
    "rendered",
    "packaged",
    "private-uploaded",
    "captioned",
    "reviewed",
    "public-ready",
  ]) {
    push(stateMap.has(stateId), `receipt uploadState missing ${stateId}`);
  }
  for (const stateId of ["draft", "rendered", "packaged", "private-uploaded", "captioned"]) {
    push(stateMap.get(stateId)?.status === "complete", `receipt uploadState ${stateId} must be complete`);
  }
  push(stateMap.get("reviewed")?.status === "pending", "receipt uploadState reviewed must remain pending");
  push(stateMap.get("public-ready")?.status === "blocked", "receipt uploadState public-ready must remain blocked");
  for (const [id, value] of Object.entries(receipt.checks || {})) {
    if (
      receipt.executionMode === "mock" &&
      ["realYouTubeApiExecution", "apiTraceComplete", "apiTraceSuccessful", "apiTraceTrustedHosts"].includes(id)
    ) {
      push(value === false, `mock receipt ${id} must be false`);
      continue;
    }
    push(value === true, `receipt check ${id} must be true`);
  }
  return [...new Set(issues)];
}

async function validateUploadReceiptPackageHashes(receipt = {}, metadata = {}, options = {}) {
  const paths = resolveUploadPaths({
    metadataPath: options.metadataPath,
    metadata,
    videoPath: options.videoPath,
    vttPath: options.vttPath,
    thumbnailPath: options.thumbnailPath,
  });
  const currentProof = await buildPackageHashProof({ metadata, paths });
  const issues = [];
  for (const [label, current] of Object.entries(currentProof.files)) {
    const recorded = receipt.packageHashProof?.files?.[label] || {};
    if (recorded.filename !== current.filename) {
      issues.push(`receipt packageHashProof ${label} filename mismatch with current package`);
    }
    if (Number(recorded.bytes) !== Number(current.bytes)) {
      issues.push(`receipt packageHashProof ${label} byte size mismatch with current package`);
    }
    if (recorded.sha256 !== current.sha256) {
      issues.push(`receipt packageHashProof ${label} sha256 mismatch with current package`);
    }
  }
  return [...new Set(issues)];
}

function bearerHeaders(token, extra = {}) {
  return {
    Authorization: `Bearer ${token}`,
    ...extra,
  };
}

function requireFetch(fetchImpl) {
  const resolved = fetchImpl || globalThis.fetch;
  if (typeof resolved !== "function") throw new Error("fetch is unavailable in this Node runtime.");
  return resolved;
}

function accessTokenFromEnv(env = process.env) {
  return env.YOUTUBE_ACCESS_TOKEN || env.GOOGLE_YOUTUBE_ACCESS_TOKEN || env.GOOGLE_ACCESS_TOKEN || "";
}

function refreshConfigFromEnv(env = process.env) {
  return {
    clientId: env.YOUTUBE_CLIENT_ID || env.GOOGLE_CLIENT_ID || "",
    clientSecret: env.YOUTUBE_CLIENT_SECRET || env.GOOGLE_CLIENT_SECRET || "",
    refreshToken: env.YOUTUBE_REFRESH_TOKEN || env.GOOGLE_REFRESH_TOKEN || "",
    tokenEndpoint: env.GOOGLE_OAUTH_TOKEN_ENDPOINT || DEFAULT_TOKEN_ENDPOINT,
  };
}

async function refreshAccessToken({ fetchImpl, env = process.env } = {}) {
  const fetcher = requireFetch(fetchImpl);
  const config = refreshConfigFromEnv(env);
  if (!config.clientId || !config.clientSecret || !config.refreshToken) {
    throw new Error(
      "Missing YouTube OAuth credentials. Set YOUTUBE_ACCESS_TOKEN or YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET, and YOUTUBE_REFRESH_TOKEN.",
    );
  }
  const body = new URLSearchParams({
    client_id: config.clientId,
    client_secret: config.clientSecret,
    refresh_token: config.refreshToken,
    grant_type: "refresh_token",
  });
  const response = await fetcher(config.tokenEndpoint, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!response.ok) {
    throw new Error(`OAuth refresh failed: ${response.status} ${await response.text()}`);
  }
  const json = await response.json();
  if (!json.access_token) throw new Error("OAuth refresh response did not include access_token.");
  return {
    accessToken: json.access_token,
    source: "refresh-token",
    scope: json.scope || "",
    expiresIn: json.expires_in || null,
  };
}

async function getAccessToken({ accessToken, fetchImpl, env = process.env } = {}) {
  const direct = accessToken || accessTokenFromEnv(env);
  if (direct) return { accessToken: direct, source: "access-token", redacted: redact(direct) };
  const refreshed = await refreshAccessToken({ fetchImpl, env });
  return { ...refreshed, redacted: redact(refreshed.accessToken) };
}

async function readJson(filePath) {
  return JSON.parse(await readFile(filePath, "utf8"));
}

async function sha256File(filePath) {
  const hash = createHash("sha256");
  hash.update(await readFile(filePath));
  return hash.digest("hex");
}

async function statOrNull(filePath) {
  if (!filePath) return null;
  try {
    return await stat(filePath);
  } catch {
    return null;
  }
}

async function hashProofEntry({ filePath, filename }) {
  const stats = await statOrNull(filePath);
  return {
    filename: filename || path.basename(filePath || ""),
    bytes: stats?.size || 0,
    sha256: stats ? await sha256File(filePath) : "",
  };
}

async function buildPackageHashProof({ metadata = {}, paths = {} }) {
  const files = {
    metadata: await hashProofEntry({
      filePath: paths.metadataPath,
      filename: metadata.metadataFilename || path.basename(paths.metadataPath || ""),
    }),
    video: await hashProofEntry({ filePath: paths.videoPath, filename: metadata.videoFilename }),
    "captions.vtt": await hashProofEntry({ filePath: paths.vttPath, filename: metadata.captions?.vtt }),
    thumbnail: await hashProofEntry({ filePath: paths.thumbnailPath, filename: metadata.thumbnailFilename }),
  };
  return {
    contractVersion: requiredManifestContractVersion,
    algorithm: "sha256",
    files,
  };
}

function resolveUploadPaths({ metadataPath, metadata, videoPath, vttPath, thumbnailPath }) {
  const baseDir = metadataPath ? path.dirname(path.resolve(metadataPath)) : process.cwd();
  return {
    metadataPath: metadataPath ? path.resolve(metadataPath) : "",
    videoPath: path.resolve(videoPath || path.join(baseDir, metadata.videoFilename || "")),
    vttPath: path.resolve(vttPath || path.join(baseDir, metadata.captions?.vtt || "")),
    thumbnailPath: path.resolve(thumbnailPath || path.join(baseDir, metadata.thumbnailFilename || "")),
  };
}

async function loadUploadInputs({ metadataPath, videoPath, vttPath, thumbnailPath, metadata } = {}) {
  const resolvedMetadata = metadata || (await readJson(metadataPath));
  const paths = resolveUploadPaths({ metadataPath, metadata: resolvedMetadata, videoPath, vttPath, thumbnailPath });
  return { metadata: resolvedMetadata, paths };
}

async function validateUploadInputs({ metadata, paths }) {
  const verification = await verifyUploadPackageFiles({
    metadata,
    metadataPath: paths.metadataPath,
    videoPath: paths.videoPath,
    vttPath: paths.vttPath,
    thumbnailPath: paths.thumbnailPath,
  });
  const issues = [...verification.issues];
  if (issues.length) return { passed: false, issues: [...new Set(issues)] };
  const [video, vtt, thumbnail] = await Promise.all([
    stat(paths.videoPath),
    stat(paths.vttPath),
    stat(paths.thumbnailPath),
  ]);
  if (!video.size) issues.push("video file is empty");
  if (!vtt.size) issues.push("VTT caption file is empty");
  if (!thumbnail.size) issues.push("thumbnail file is empty");
  const packageHashProof = await buildPackageHashProof({ metadata, paths });
  return {
    passed: issues.length === 0,
    issues: [...new Set(issues)],
    fileSizes: {
      videoBytes: video.size,
      vttBytes: vtt.size,
      thumbnailBytes: thumbnail.size,
    },
    packageHashProof,
  };
}

function productionUploadProofIssues(metadata = {}) {
  const issues = [];
  const renderMode = metadata.render?.provenance?.mode || metadata.render?.provenance?.source || "";
  const ttsProvider = String(metadata.tts?.provider || "").toLowerCase();
  const ttsSummary = metadata.tts?.audioProofSummary || {};
  if (renderMode !== "browser-mediarecorder") {
    issues.push("private upload execution requires browser-mediarecorder render provenance");
  }
  if (ttsSummary.passed !== true || ttsSummary.proofVersion !== requiredTtsAudioProofVersion) {
    issues.push(`private upload execution requires ${requiredTtsAudioProofVersion} decoded audio proof`);
  }
  if (["", "browser", "web-speech", "preview"].includes(ttsProvider)) {
    issues.push("private upload execution requires upload-capable TTS, not browser or preview speech");
  }
  return issues;
}

function buildYouTubeUploadUrls(plan, notifySubscribers = false) {
  const videosInsert = plan.videosInsert || {};
  const captionsInsert = Array.isArray(plan.captionsInsert) ? plan.captionsInsert[0] : {};
  const videoQuery = {
    ...videosInsert.query,
    notifySubscribers: notifySubscribers ? "true" : "false",
  };
  return {
    videoSessionUrl: endpointUrl(videosInsert.endpoint, videoQuery),
    captionMultipartUrl: endpointUrl(captionsInsert.endpoint, captionsInsert.query),
    thumbnailSetUrl: endpointUrl(plan.thumbnailsSet?.endpoint, plan.thumbnailsSet?.query),
  };
}

function buildYouTubeReadbackUrls(videoId) {
  const encodedVideoId = String(videoId || "");
  const videosUrl = new URL("https://www.googleapis.com/youtube/v3/videos");
  videosUrl.searchParams.set("part", "snippet,status");
  videosUrl.searchParams.set("id", encodedVideoId);
  const captionsUrl = new URL("https://www.googleapis.com/youtube/v3/captions");
  captionsUrl.searchParams.set("part", "snippet");
  captionsUrl.searchParams.set("videoId", encodedVideoId);
  return {
    videosListUrl: videosUrl.toString(),
    captionsListUrl: captionsUrl.toString(),
  };
}

async function expectJsonResponse(response, label) {
  const text = await response.text();
  let json = null;
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
  }
  if (!response.ok) throw new Error(`${label} failed: ${response.status} ${text}`);
  return json || {};
}

async function expectJsonResponseWithStatus(response, label) {
  const json = await expectJsonResponse(response, label);
  return { json, status: response.status };
}

async function startResumableVideoSession({ metadata, paths, accessToken, fetchImpl, notifySubscribers = false }) {
  const fetcher = requireFetch(fetchImpl);
  const plan = metadata.youtubeDataApi || {};
  const video = plan.videosInsert || {};
  const { videoSessionUrl } = buildYouTubeUploadUrls(plan, notifySubscribers);
  const videoStats = await stat(paths.videoPath);
  const response = await fetcher(videoSessionUrl, {
    method: "POST",
    headers: bearerHeaders(accessToken, {
      "Content-Type": "application/json; charset=UTF-8",
      "X-Upload-Content-Length": String(videoStats.size),
      "X-Upload-Content-Type": video.media?.mimeType || "video/webm",
    }),
    body: JSON.stringify(video.body || {}),
  });
  if (!response.ok) throw new Error(`videos.insert session failed: ${response.status} ${await response.text()}`);
  const location = response.headers.get("location");
  if (!location) throw new Error("videos.insert session response did not include a Location header.");
  return {
    uploadUrl: location,
    size: videoStats.size,
    mimeType: video.media?.mimeType || "video/webm",
    apiTrace: {
      stage: "videos.insert.session",
      method: "POST",
      url: videoSessionUrl,
      host: urlHost(videoSessionUrl),
      status: response.status,
    },
  };
}

async function uploadVideoBytes({ uploadUrl, paths, accessToken, size, mimeType, fetchImpl }) {
  const fetcher = requireFetch(fetchImpl);
  const response = await fetcher(uploadUrl, {
    method: "PUT",
    headers: bearerHeaders(accessToken, {
      "Content-Length": String(size),
      "Content-Type": mimeType,
    }),
    body: createReadStream(paths.videoPath),
    duplex: "half",
  });
  const parsed = await expectJsonResponseWithStatus(response, "video byte upload");
  return {
    json: parsed.json,
    apiTrace: {
      stage: "videos.insert.upload",
      method: "PUT",
      url: uploadUrl,
      host: urlHost(uploadUrl),
      status: parsed.status,
    },
  };
}

async function buildCaptionMultipartBody({ captionRequest, captionText, videoId }) {
  const boundary = `ai_youtube_video_maker_${Date.now().toString(36)}`;
  const body = {
    ...(captionRequest.body || {}),
    snippet: {
      ...(captionRequest.body?.snippet || {}),
      videoId,
    },
  };
  const chunks = [
    `--${boundary}\r\n`,
    "Content-Type: application/json; charset=UTF-8\r\n\r\n",
    `${JSON.stringify(body)}\r\n`,
    `--${boundary}\r\n`,
    `Content-Type: ${captionRequest.media?.mimeType || "text/vtt"}\r\n\r\n`,
    captionText,
    `\r\n--${boundary}--\r\n`,
  ];
  return {
    boundary,
    body: Buffer.concat(chunks.map((chunk) => Buffer.from(chunk))),
  };
}

async function uploadCaptionTrack({ metadata, paths, accessToken, videoId, fetchImpl }) {
  const fetcher = requireFetch(fetchImpl);
  const plan = metadata.youtubeDataApi || {};
  const captionRequest = Array.isArray(plan.captionsInsert) ? plan.captionsInsert[0] : null;
  if (!captionRequest) throw new Error("captions.insert request is missing.");
  const { captionMultipartUrl } = buildYouTubeUploadUrls(plan);
  const captionText = await readFile(paths.vttPath, "utf8");
  const multipart = await buildCaptionMultipartBody({ captionRequest, captionText, videoId });
  const response = await fetcher(captionMultipartUrl, {
    method: "POST",
    headers: bearerHeaders(accessToken, {
      "Content-Type": `multipart/related; boundary=${multipart.boundary}`,
      "Content-Length": String(multipart.body.length),
    }),
    body: multipart.body,
  });
  const parsed = await expectJsonResponseWithStatus(response, "captions.insert");
  return {
    json: parsed.json,
    apiTrace: {
      stage: "captions.insert",
      method: "POST",
      url: captionMultipartUrl,
      host: urlHost(captionMultipartUrl),
      status: parsed.status,
    },
  };
}

async function uploadThumbnail({ metadata, paths, accessToken, videoId, fetchImpl }) {
  const fetcher = requireFetch(fetchImpl);
  const plan = metadata.youtubeDataApi || {};
  const request = plan.thumbnailsSet || {};
  if (!request.endpoint) throw new Error("thumbnails.set request is missing.");
  const thumbnailUrl = endpointUrl(request.endpoint, {
    ...(request.query || {}),
    videoId,
  });
  const response = await fetcher(thumbnailUrl, {
    method: "POST",
    headers: bearerHeaders(accessToken, {
      "Content-Type": request.media?.mimeType || "image/png",
    }),
    body: createReadStream(paths.thumbnailPath),
    duplex: "half",
  });
  const parsed = await expectJsonResponseWithStatus(response, "thumbnails.set");
  return {
    json: parsed.json,
    apiTrace: {
      stage: "thumbnails.set",
      method: "POST",
      url: thumbnailUrl,
      host: urlHost(thumbnailUrl),
      status: parsed.status,
    },
  };
}

async function readBackPrivateUpload({ metadata, accessToken, videoId, captionId, fetchImpl }) {
  const fetcher = requireFetch(fetchImpl);
  const urls = buildYouTubeReadbackUrls(videoId);
  const [videoResponse, captionsResponse] = await Promise.all([
    fetcher(urls.videosListUrl, {
      method: "GET",
      headers: bearerHeaders(accessToken),
    }),
    fetcher(urls.captionsListUrl, {
      method: "GET",
      headers: bearerHeaders(accessToken),
    }),
  ]);
  const [videoParsed, captionsParsed] = await Promise.all([
    expectJsonResponseWithStatus(videoResponse, "videos.list readback"),
    expectJsonResponseWithStatus(captionsResponse, "captions.list readback"),
  ]);
  const videoItem = (videoParsed.json.items || []).find((item) => item.id === videoId) || null;
  const captionItem = (captionsParsed.json.items || []).find((item) => item.id === captionId) || null;
  const expectedLanguage = metadata.youtube?.defaultLanguage || "ko";
  const expectedTitle = metadata.youtube?.title || "";
  const proof = {
    video: {
      found: Boolean(videoItem),
      id: videoItem?.id || "",
      videoIdMatches: videoItem?.id === videoId,
      privacyStatus: videoItem?.status?.privacyStatus || "",
      privatePrivacy: videoItem?.status?.privacyStatus === "private",
      title: videoItem?.snippet?.title || "",
      titleMatches: !expectedTitle || videoItem?.snippet?.title === expectedTitle,
      defaultLanguage: videoItem?.snippet?.defaultLanguage || "",
      defaultAudioLanguage: videoItem?.snippet?.defaultAudioLanguage || "",
      languageMatches:
        !expectedLanguage ||
        videoItem?.snippet?.defaultLanguage === expectedLanguage ||
        videoItem?.snippet?.defaultAudioLanguage === expectedLanguage,
    },
    captions: {
      itemCount: Array.isArray(captionsParsed.json.items) ? captionsParsed.json.items.length : 0,
      captionFound: Boolean(captionItem),
      captionId: captionItem?.id || "",
      captionIdMatches: captionItem?.id === captionId,
      language: captionItem?.snippet?.language || "",
      languageMatches: captionItem?.snippet?.language === expectedLanguage,
      videoId: captionItem?.snippet?.videoId || "",
      videoIdMatches: captionItem?.snippet?.videoId === videoId,
    },
  };
  return {
    passed:
      proof.video.found &&
      proof.video.videoIdMatches &&
      proof.video.privatePrivacy &&
      proof.video.titleMatches &&
      proof.video.languageMatches &&
      proof.captions.captionFound &&
      proof.captions.captionIdMatches &&
      proof.captions.languageMatches &&
      proof.captions.videoIdMatches,
    ...proof,
    apiTrace: [
      {
        stage: "videos.list.readback",
        method: "GET",
        url: urls.videosListUrl,
        host: urlHost(urls.videosListUrl),
        status: videoParsed.status,
      },
      {
        stage: "captions.list.readback",
        method: "GET",
        url: urls.captionsListUrl,
        host: urlHost(urls.captionsListUrl),
        status: captionsParsed.status,
      },
    ],
  };
}

async function executePrivateUpload({ metadata, paths, accessToken, fetchImpl, notifySubscribers = false }) {
  const session = await startResumableVideoSession({ metadata, paths, accessToken, fetchImpl, notifySubscribers });
  const videoUpload = await uploadVideoBytes({
    uploadUrl: session.uploadUrl,
    paths,
    accessToken,
    size: session.size,
    mimeType: session.mimeType,
    fetchImpl,
  });
  const video = videoUpload.json;
  if (!video.id) throw new Error("videos.insert response did not include a video id.");
  const thumbnailUpload = await uploadThumbnail({ metadata, paths, accessToken, videoId: video.id, fetchImpl });
  const captionUpload = await uploadCaptionTrack({ metadata, paths, accessToken, videoId: video.id, fetchImpl });
  const thumbnail = thumbnailUpload.json;
  const caption = captionUpload.json;
  const postUploadReadback = await readBackPrivateUpload({
    metadata,
    accessToken,
    videoId: video.id,
    captionId: caption.id,
    fetchImpl,
  });
  return {
    uploaded: true,
    videoId: video.id,
    videoUrl: `https://www.youtube.com/watch?v=${video.id}`,
    privacyStatus: video.status?.privacyStatus || metadata.youtube?.privacyStatus || "private",
    thumbnailSet: true,
    thumbnailResponse: thumbnail.items ? { itemCount: thumbnail.items.length } : {},
    captionId: caption.id || null,
    captionLanguage: caption.snippet?.language || metadata.youtube?.defaultLanguage || "ko",
    postUploadReadback,
    apiTrace: [
      session.apiTrace,
      videoUpload.apiTrace,
      thumbnailUpload.apiTrace,
      captionUpload.apiTrace,
      ...postUploadReadback.apiTrace,
    ],
  };
}

async function runYouTubePrivateUpload(options = {}) {
  const inputs = await loadUploadInputs(options);
  const validation = await validateUploadInputs(inputs);
  const productionProofIssues = productionUploadProofIssues(inputs.metadata);
  if (!validation.passed) {
    return {
      ok: false,
      dryRun: !options.execute,
      issues: validation.issues,
    };
  }
  const urls = buildYouTubeUploadUrls(inputs.metadata.youtubeDataApi || {}, Boolean(options.notifySubscribers));
  if (!options.execute) {
    return {
      ok: true,
      dryRun: true,
      executeRequired: "--execute",
      issues: [],
      productionProofReady: productionProofIssues.length === 0,
      productionProofIssues,
      paths: inputs.paths,
      fileSizes: validation.fileSizes,
      urls,
      requiredOAuthScopes: [YOUTUBE_UPLOAD_SCOPE, YOUTUBE_CAPTION_SCOPE],
      note: productionProofIssues.length
        ? "Dry run only. This package is not eligible for real private upload until production proof issues are fixed."
        : "Dry run only. Add --execute with YouTube OAuth credentials to upload privately.",
    };
  }
  if (productionProofIssues.length) {
    return {
      ok: false,
      dryRun: false,
      issues: productionProofIssues,
      productionProofReady: false,
    };
  }
  const token = await getAccessToken(options);
  const result = await executePrivateUpload({
    ...inputs,
    accessToken: token.accessToken,
    fetchImpl: options.fetchImpl,
    notifySubscribers: Boolean(options.notifySubscribers),
  });
  const receipt = buildUploadReceipt({
    metadata: inputs.metadata,
    validation,
    result,
    tokenSource: token.source,
    notifySubscribers: Boolean(options.notifySubscribers),
    executionMode: options.fetchImpl ? "mock" : "youtube-api",
  });
  const receiptIssues = validateUploadReceipt(receipt, inputs.metadata);
  if (receiptIssues.length) {
    return {
      ok: false,
      dryRun: false,
      issues: receiptIssues,
    };
  }
  const receiptPath = path.resolve(
    options.receiptPath || path.join(path.dirname(inputs.paths.metadataPath), receiptFilenameFor(inputs.metadata)),
  );
  await writeFile(receiptPath, `${JSON.stringify(receipt, null, 2)}\n`);
  return {
    ok: true,
    dryRun: false,
    tokenSource: token.source,
    token: token.redacted,
    receiptPath,
    receipt,
    ...result,
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.metadata) {
    console.error(
      "Usage: npm run upload:youtube -- --metadata path/to/video-metadata.json --video path/to/video.webm --vtt path/to/captions.vtt --thumbnail path/to/thumbnail.png [--execute]",
    );
    process.exit(2);
  }
  try {
    const result = await runYouTubePrivateUpload({
      metadataPath: args.metadata,
      videoPath: args.video,
      vttPath: args.vtt,
      thumbnailPath: args.thumbnail,
      receiptPath: args.receipt,
      execute: args.execute,
      notifySubscribers: args.notifySubscribers,
    });
    console.log(JSON.stringify(result, null, 2));
    if (!result.ok) process.exit(1);
  } catch (error) {
    console.error(error.message || error);
    process.exit(1);
  }
}

async function createFixtureUploadPackage(metadata) {
  const dir = await mkdtemp(path.join(os.tmpdir(), "ai-youtube-upload-"));
  const videoBytes = Math.max(1, Number(metadata.render?.fileSizeBytes) || Buffer.byteLength("fake-webm-bytes"));
  const metadataPath = path.join(dir, metadata.metadataFilename);
  const videoPath = path.join(dir, metadata.videoFilename);
  const descriptionPath = path.join(dir, metadata.descriptionFilename);
  const vttPath = path.join(dir, metadata.captions.vtt);
  const srtPath = path.join(dir, metadata.captions.srt);
  const thumbnailPath = path.join(dir, metadata.thumbnailFilename);
  const thumbnailSpecPath = path.join(dir, metadata.thumbnailSpecFilename);
  const uploadRequestPath = path.join(dir, metadata.uploadRequestFilename);
  const generationProofPath = path.join(dir, metadata.generationProofFilename);
  const claimLedgerPath = path.join(dir, metadata.claimLedgerFilename);
  const sourceAuditPath = path.join(dir, metadata.sourceAuditFilename);
  const uploadStatePath = path.join(dir, metadata.uploadStateFilename);
  const renderProofPath = path.join(dir, metadata.renderProofFilename);
  const visualTreatmentPath = path.join(dir, metadata.visualTreatmentFilename);
  const decisionAuditPath = path.join(dir, metadata.decisionAuditFilename);
  const performanceFeedbackPath = path.join(dir, metadata.performanceFeedbackFilename);
  const objectiveAuditPath = path.join(dir, metadata.objectiveAuditFilename);
  const proofBundlePath = path.join(dir, metadata.proofBundleFilename);
  const videoBuffer = Buffer.alloc(videoBytes, 0);
  Buffer.from([0x1a, 0x45, 0xdf, 0xa3]).copy(videoBuffer, 0);
  const thumbnailBuffer = createFixturePng(
    Number(metadata.thumbnail?.width) || 1280,
    Number(metadata.thumbnail?.height) || 720,
    Number(metadata.thumbnail?.fileSizeBytes) || 72,
  );
  await writeFile(metadataPath, `${JSON.stringify(metadata, null, 2)}\n`);
  await writeFile(videoPath, videoBuffer);
  await writeFile(
    descriptionPath,
    `${metadata.youtube.title}\n\n${metadata.youtube.description}\n\nSources:\n${(metadata.sources || [])
      .map((source) => `${source.id}. ${source.title} - ${source.url}`)
      .join("\n")}\n`,
  );
  const captionCues = fixtureCaptionCues(metadata);
  await writeFile(
    vttPath,
    [
      "WEBVTT",
      "",
      ...captionCues.flatMap((cue) => [
        `${formatFixtureTime(cue.start)} --> ${formatFixtureTime(cue.end)}`,
        cue.text,
        "",
      ]),
    ].join("\n"),
  );
  await writeFile(
    srtPath,
    captionCues
      .map(
        (cue, index) =>
          `${cue.cueIndex || index + 1}\n${formatFixtureTime(cue.start, ",")} --> ${formatFixtureTime(cue.end, ",")}\n${cue.text}`,
      )
      .join("\n\n"),
  );
  await writeFile(uploadRequestPath, `${JSON.stringify(metadata.youtubeDataApi, null, 2)}\n`);
  await writeFile(thumbnailPath, thumbnailBuffer);
  await writeFile(thumbnailSpecPath, `${JSON.stringify(metadata.thumbnail, null, 2)}\n`);
  await writeFile(generationProofPath, `${JSON.stringify(metadata.generationProof, null, 2)}\n`);
  await writeFile(claimLedgerPath, `${JSON.stringify(metadata.claimLedger, null, 2)}\n`);
  await writeFile(sourceAuditPath, `${JSON.stringify(metadata.sourceAudit, null, 2)}\n`);
  await writeFile(uploadStatePath, `${JSON.stringify(metadata.uploadStateMachine, null, 2)}\n`);
  await writeFile(renderProofPath, `${JSON.stringify(metadata.renderProof, null, 2)}\n`);
  await writeFile(visualTreatmentPath, `${JSON.stringify(metadata.visualTreatmentProof, null, 2)}\n`);
  await writeFile(decisionAuditPath, `${JSON.stringify(metadata.decisionAudit, null, 2)}\n`);
  await writeFile(performanceFeedbackPath, `${JSON.stringify(metadata.performanceFeedback, null, 2)}\n`);
  await writeFile(objectiveAuditPath, `${JSON.stringify(metadata.objectiveAudit, null, 2)}\n`);
  const proofBundleFiles = {
    video: [videoPath, metadata.videoFilename],
    metadata: [metadataPath, metadata.metadataFilename],
    description: [descriptionPath, metadata.descriptionFilename],
    "captions.vtt": [vttPath, metadata.captions.vtt],
    "captions.srt": [srtPath, metadata.captions.srt],
    thumbnail: [thumbnailPath, metadata.thumbnailFilename],
    "thumbnail-spec": [thumbnailSpecPath, metadata.thumbnailSpecFilename],
    "youtube-upload-request": [uploadRequestPath, metadata.uploadRequestFilename],
    "generation-proof": [generationProofPath, metadata.generationProofFilename],
    "claim-ledger": [claimLedgerPath, metadata.claimLedgerFilename],
    "source-audit": [sourceAuditPath, metadata.sourceAuditFilename],
    "upload-state": [uploadStatePath, metadata.uploadStateFilename],
    "render-proof": [renderProofPath, metadata.renderProofFilename],
    "visual-treatment": [visualTreatmentPath, metadata.visualTreatmentFilename],
    "decision-audit": [decisionAuditPath, metadata.decisionAuditFilename],
    "performance-feedback": [performanceFeedbackPath, metadata.performanceFeedbackFilename],
    "objective-audit": [objectiveAuditPath, metadata.objectiveAuditFilename],
  };
  const proofBundleSource =
    metadata.render?.provenance?.mode === "offline-smoke-fixture" ? "fixture-render-package" : "browser-render-package";
  const proofBundleUploadReadyStatus =
    proofBundleSource === "fixture-render-package" ? "fixture-package-proof-ready" : "browser-package-proof-ready";
  const proofBundle = {
    contractVersion: requiredManifestContractVersion,
    createdAt: new Date().toISOString(),
    source: proofBundleSource,
    uploadReadyStatus: proofBundleUploadReadyStatus,
    packageProofReady: true,
    privateUploadProven: false,
    goalComplete: false,
    metadataFilename: metadata.metadataFilename,
    videoFilename: metadata.videoFilename,
    proofBundleFilename: metadata.proofBundleFilename,
    title: metadata.youtube?.title || "",
    render: metadata.render || {},
    tts: {
      provider: metadata.tts?.provider || "",
      voice: metadata.tts?.voice || "",
      audioProofPassed: metadata.tts?.audioProofSummary?.passed === true,
      sceneAudioProofCount: metadata.tts?.audioProofSummary?.sceneAudioProofCount || 0,
      silentAudioCount: metadata.tts?.audioProofSummary?.silentAudioCount || 0,
      uniqueAudioFingerprintCount: metadata.tts?.audioProofSummary?.uniqueAudioFingerprintCount || 0,
    },
    files: Object.fromEntries(
      await Promise.all(
        Object.entries(proofBundleFiles).map(async ([label, [filePath, filename]]) => {
          const fileStat = await stat(filePath);
          return [
            label,
            {
              filename,
              bytes: fileStat.size,
              sha256: await sha256File(filePath),
            },
          ];
        }),
      ),
    ),
    verification: {
      renderPassed: metadata.render?.passed === true,
      uploadPreflightPassed: metadata.youtubePreflight?.passed === true,
      decisionAuditPassed: metadata.decisionAudit?.checks?.scorecardComplete === true,
      objectiveAuditComplete: metadata.objectiveAudit?.complete === true,
      objectiveAuditPassedCount: metadata.objectiveAudit?.passedCount || 0,
      objectiveAuditMissingCount: metadata.objectiveAudit?.missingCount || 0,
    },
    receipt: {
      present: false,
      productionProof: false,
    },
    note: "Fixture proof bundle for upload package verifier tests.",
  };
  await writeFile(proofBundlePath, `${JSON.stringify(proofBundle, null, 2)}\n`);
  return {
    dir,
    metadataPath,
    videoPath,
    descriptionPath,
    vttPath,
    srtPath,
    thumbnailPath,
    thumbnailSpecPath,
    uploadRequestPath,
    generationProofPath,
    claimLedgerPath,
    sourceAuditPath,
    uploadStatePath,
    renderProofPath,
    visualTreatmentPath,
    decisionAuditPath,
    performanceFeedbackPath,
    objectiveAuditPath,
    proofBundlePath,
    cleanup: () => rm(dir, { recursive: true, force: true }),
  };
}

function createFixturePng(width, height, targetSize = 72) {
  const size = Math.max(72, targetSize);
  const buffer = Buffer.alloc(size, 0);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buffer, 0);
  buffer.writeUInt32BE(13, 8);
  buffer.write("IHDR", 12, "ascii");
  buffer.writeUInt32BE(width, 16);
  buffer.writeUInt32BE(height, 20);
  buffer[24] = 8;
  buffer[25] = 2;
  buffer[26] = 0;
  buffer[27] = 0;
  buffer[28] = 0;
  buffer.writeUInt32BE(0, 29);
  buffer.writeUInt32BE(0, 33);
  buffer.write("IEND", 37, "ascii");
  buffer.writeUInt32BE(0, 41);
  return buffer;
}

function formatFixtureTime(seconds, decimal = ".") {
  const safe = Math.max(0, Number(seconds) || 0);
  const whole = Math.floor(safe);
  const ms = String(Math.round((safe - whole) * 1000)).padStart(3, "0");
  const h = String(Math.floor(whole / 3600)).padStart(2, "0");
  const m = String(Math.floor((whole % 3600) / 60)).padStart(2, "0");
  const s = String(whole % 60).padStart(2, "0");
  return `${h}:${m}:${s}${decimal}${ms}`;
}

function fixtureCaptionCues(metadata = {}) {
  const cues = Array.isArray(metadata.captionAlignment?.cues) ? metadata.captionAlignment.cues : [];
  if (cues.length) return cues;
  return (metadata.scenes || []).map((scene, index) => ({
    cueIndex: index + 1,
    start: scene.start,
    end: scene.end,
    text: scene.speech || scene.caption || scene.title,
  }));
}

const isCli = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isCli) await main();

export {
  buildCaptionMultipartBody,
  buildYouTubeUploadUrls,
  createFixtureUploadPackage,
  executePrivateUpload,
  getAccessToken,
  parseArgs,
  refreshAccessToken,
  receiptFilenameFor,
  runYouTubePrivateUpload,
  uploadThumbnail,
  validateUploadInputs,
  validateUploadReceipt,
  validateUploadReceiptPackageHashes,
};
