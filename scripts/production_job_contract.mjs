import { createHash } from "node:crypto";
import path from "node:path";

const productionJobContractVersion = "production-job-v1";

function cleanProductionJobString(value) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim();
}

function productionServerUrl(args = {}) {
  const explicit = cleanProductionJobString(args.serverUrl);
  if (explicit) {
    try {
      const parsed = new URL(explicit);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") return parsed.origin;
    } catch {}
  }
  const host = cleanProductionJobString(args.host || "127.0.0.1");
  const port = Number(args.port || 5173);
  return `http://${host}:${port}`;
}

function cleanProductionJobInput(args = {}) {
  const requestedFormat = cleanProductionJobString(args.format || args.requestedFormat || "auto");
  return {
    topic: cleanProductionJobString(args.topic),
    notes: cleanProductionJobString(args.notes),
    style: cleanProductionJobString(args.style || "documentary"),
    requestedFormat,
    format: requestedFormat,
    tts: cleanProductionJobString(args.tts || "gemini"),
    voice: cleanProductionJobString(args.voice || "Charon"),
    theme: cleanProductionJobString(args.theme || "claude"),
    autoload: args.autoload === false || args.autoload === "0" ? "0" : "1",
    qa: cleanProductionJobString(args.qa),
    serverUrl: productionServerUrl(args),
  };
}

function productionJobId(args = {}) {
  const input = cleanProductionJobInput(args);
  const signature = JSON.stringify({
    topic: input.topic,
    notes: input.notes,
    style: input.style,
    format: input.requestedFormat,
    tts: input.tts,
    voice: input.voice,
    theme: input.theme,
  });
  return createHash("sha256").update(signature).digest("hex").slice(0, 12);
}

function productionRenderUrl(args = {}) {
  const input = cleanProductionJobInput(args);
  const id = productionJobId(args);
  const params = new URLSearchParams();
  params.set("tts", input.tts);
  params.set("voice", input.voice);
  params.set("style", input.style);
  params.set("theme", input.theme);
  params.set("format", input.requestedFormat);
  params.set("autoload", input.autoload);
  params.set("qa", input.qa || `production-job-${id}`);
  if (input.topic) params.set("topic", input.topic);
  if (input.notes) params.set("notes", input.notes);
  return `${input.serverUrl}/?${params.toString()}`;
}

function shellQuote(value) {
  const text = String(value || "");
  return /^[A-Za-z0-9_./:=@-]+$/.test(text) ? text : JSON.stringify(text);
}

function productionPackageFilters(args = {}) {
  const input = cleanProductionJobInput(args);
  return {
    topic: input.topic,
    style: input.style,
    format: input.requestedFormat === "auto" ? "" : input.requestedFormat,
    requireBrowserRender: args.requireBrowserRender === true,
    requireUploadTts: args.requireUploadTts === true,
    allowPreviewPackages: args.allowPreviewPackages === true,
  };
}

function productionJobPlan(args = {}) {
  const input = cleanProductionJobInput(args);
  const id = productionJobId(input);
  const packageDirRoot = args.dir ? String(args.dir) : "render-packages";
  const metadataPlaceholder = path.join(packageDirRoot, `<${id}>`, "video-metadata.json");
  const receiptPlaceholder = path.join(packageDirRoot, `<${id}>`, "youtube-upload-receipt.json");
  const topicArg = input.topic ? ` --topic ${shellQuote(input.topic)}` : "";
  const styleArg = input.style ? ` --style ${shellQuote(input.style)}` : "";
  const formatArg =
    input.requestedFormat && input.requestedFormat !== "auto" ? ` --format ${input.requestedFormat}` : "";
  return {
    contractVersion: productionJobContractVersion,
    id,
    topic: input.topic,
    notes: input.notes,
    style: input.style,
    requestedFormat: input.requestedFormat,
    tts: input.tts,
    voice: input.voice,
    theme: input.theme,
    renderUrl: productionRenderUrl(input),
    expectedPackageFilters: productionPackageFilters(args),
    operatorSteps: [
      "Start this production loop.",
      "Open renderUrl in the browser and let the topic discussion/generation finish.",
      "Render WebM from the browser so the package is saved under render-packages/.",
      "Watcher runs intake, proof-bundle creation, production preflight, objective audit, goal evidence collection, and writes a watcher-proof receipt.",
      "Run proveGoalStrict after a metadata path exists; execute private upload only when ready.",
    ],
    commands: {
      openRenderUrl: productionRenderUrl(input),
      proveGoalStrict: `npm run prove:goal -- --metadata ${shellQuote(metadataPlaceholder)}${topicArg}${styleArg}${formatArg} --live-youtube-auth --strict`,
      executePrivateUpload: `npm run prove:goal -- --metadata ${shellQuote(metadataPlaceholder)} --execute-private-upload --live-youtube-auth`,
      collectEvidence: `npm run collect:evidence -- --metadata ${shellQuote(metadataPlaceholder)} --receipt ${shellQuote(receiptPlaceholder)} --live`,
      doctor: `npm run doctor:goal${topicArg}${styleArg}${formatArg}`,
    },
  };
}

export {
  cleanProductionJobInput,
  cleanProductionJobString,
  productionJobContractVersion,
  productionJobId,
  productionJobPlan,
  productionPackageFilters,
  productionRenderUrl,
  productionServerUrl,
  shellQuote,
};
