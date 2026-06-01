import { productionJobContractVersion, productionJobId } from "./production_job_contract.mjs";

function utf8ByteLength(value) {
  return new TextEncoder().encode(String(value || "")).length;
}

function hashText(value) {
  let hash = 2166136261;
  for (const byte of new TextEncoder().encode(String(value || ""))) {
    hash ^= byte;
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return `fnv1a-${hash.toString(16).padStart(8, "0")}`;
}

function youtubeTagsLength(tags = []) {
  return (Array.isArray(tags) ? tags : []).reduce((total, tag, index) => {
    const text = String(tag || "");
    const quotedLength = /\s/.test(text) ? text.length + 2 : text.length;
    return total + quotedLength + (index > 0 ? 1 : 0);
  }, 0);
}

function validIsoDate(value) {
  if (!value) return false;
  const time = Date.parse(value);
  return Number.isFinite(time);
}

function timelineIsStrict(timeline = []) {
  let previousEnd = -1;
  return timeline.every((item) => {
    const start = Number(item.start);
    const end = Number(item.end);
    const ok = Number.isFinite(start) && Number.isFinite(end) && start >= previousEnd && end > start;
    previousEnd = end;
    return ok;
  });
}

function hasScope(scopes, expected) {
  return Array.isArray(scopes) && scopes.includes(expected);
}

function pushIssue(issues, condition, message) {
  if (!condition) issues.push(message);
}

const requiredManifestContractVersion = "production-blueprint-v37";
const requiredTtsAudioProofVersion = "tts-audio-proof-v2";

const renderFormatSpecs = {
  "youtube-long": { width: 1920, height: 1080 },
  "youtube-shorts": { width: 1080, height: 1920 },
  "youtube-clip": { width: 1920, height: 1080 },
};

const acceptedRenderProvenanceModes = new Set(["browser-mediarecorder", "offline-smoke-fixture"]);

const thumbnailFormatSpecs = {
  "youtube-long": { width: 1280, height: 720, maxFileSizeBytes: 2 * 1024 * 1024 },
  "youtube-shorts": { width: 1280, height: 720, maxFileSizeBytes: 2 * 1024 * 1024 },
  "youtube-clip": { width: 1280, height: 720, maxFileSizeBytes: 2 * 1024 * 1024 },
};

const uploadStateOrder = ["draft", "rendered", "packaged", "private-uploaded", "captioned", "reviewed", "public-ready"];

function validServerRuntimeProof(proof = {}) {
  return (
    proof.manifestContractVersion === requiredManifestContractVersion &&
    /^sha256-[0-9a-f]{64}$/i.test(String(proof.sourceFingerprint || "")) &&
    Number(proof.sourceIdentityFileCount || 0) > 0 &&
    validIsoDate(proof.checkedAt)
  );
}

const evidenceRequiredPatterns = [
  /\b(?:19|20)\d{2}\b/,
  /\b\d+(?:\.\d+)?\s?(?:%|percent|퍼센트|달러|USD|원|명|개|배|ms|초|분|시간|일|tokens?|토큰|units?|Elo|점)\b/i,
  /\b(?:GPT|Gemini|Claude|Llama|Android|iOS|Node|React|Python|Chrome|CUDA)[-\s]?\d+(?:\.\d+)?\b/i,
  /\b(?:benchmark|score|quota|price|release|launched|announced|released)\b/i,
  /(?:벤치마크|점수|쿼터|가격|비용|출시|발표|공개|릴리스|버전)/,
];

const comparativeClaimPattern =
  /(보다\s*(?:훨씬|더)?\s*(?:좋|낫|빠르|강하|우수|뛰어나|자연스럽|정확)|최고|최상|1위|상위권|압도|우위|능가|outperform|superior|better|best|highest|top[-\s]?rank|state[-\s]?of[-\s]?the[-\s]?art)/i;

const absoluteClaimPattern =
  /(100\s*%|완벽|무조건|항상|절대|보장|확실히|오류\s*없|실패\s*없|guarantee|always|never\s+fails?|perfect|flawless|error[-\s]?free)/i;

function claimNeedsEvidence(entry = {}) {
  const text = [entry.title, entry.caption, entry.claim, entry.speech].map((value) => String(value || "")).join(" ");
  return evidenceRequiredPatterns.some((pattern) => pattern.test(text));
}

function riskyClaimCategoriesFrom(entry = {}) {
  const text = [entry.title, entry.caption, entry.claim, entry.speech].map((value) => String(value || "")).join(" ");
  const categories = [];
  if (comparativeClaimPattern.test(text)) categories.push("comparative-or-ranking");
  if (absoluteClaimPattern.test(text)) categories.push("absolute-certainty");
  return categories;
}

function sourceSupportsRiskCategory(mappedSources = [], category) {
  const evidence = mappedSources.map((source) => sourceEvidenceText(source)).join(" ");
  if (category === "comparative-or-ranking") return comparativeClaimPattern.test(evidence);
  if (category === "absolute-certainty") return absoluteClaimPattern.test(evidence);
  return true;
}

function sourceEvidenceText(source = {}) {
  return [source.evidenceText, source.title, source.snippet, source.reason, source.url]
    .map((value) => String(value || "").trim())
    .filter(Boolean)
    .join(" ");
}

function sourceEvidenceSpanText(source = {}) {
  return (Array.isArray(source.evidenceSpans) ? source.evidenceSpans : [])
    .map((span) => String(span?.text || "").trim())
    .filter(Boolean)
    .join(" ");
}

function evidenceComparable(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[\s\-–—_]+/g, "")
    .trim();
}

const sourceSupportStopwords = new Set([
  "this",
  "that",
  "with",
  "from",
  "source",
  "scene",
  "claim",
  "caption",
  "speech",
  "video",
  "youtube",
  "documentary",
  "출처",
  "장면",
  "주장",
  "설명",
  "영상",
]);

function normalizeSupportText(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^\d.a-z가-힣]+/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function sourceSupportTokensForClaim(entry = {}) {
  const text = normalizeSupportText([entry.title, entry.caption, entry.claim, entry.speech].join(" "));
  return [
    ...new Set(
      text
        .split(/\s+/)
        .map((token) =>
          token
            .replace(
              /(으로|에서|에게|부터|까지|처럼|보다|이며|하고|하게|하기|하는|되는|한다|합니다|입니다|이다|하려면|하면|할|한|된|될)$/g,
              "",
            )
            .replace(/(은|는|이|가|을|를|와|과|로|에|도)$/g, ""),
        )
        .filter((token) => token.length >= 3 && token.length <= 18 && !sourceSupportStopwords.has(token))
        .filter((token) => !/^\d+$/.test(token)),
    ),
  ].slice(0, 12);
}

function hasComparableScript(token, sourceTextValue) {
  if (/[가-힣]/.test(token) && /[가-힣]/.test(sourceTextValue)) return true;
  if (/[a-z0-9]/i.test(token) && /[a-z0-9]/i.test(sourceTextValue)) return true;
  return false;
}

function hasSourceKeywordSupport(entry = {}, mappedSources = []) {
  const evidence = normalizeSupportText(mappedSources.map((source) => sourceEvidenceText(source)).join(" "));
  const tokens = sourceSupportTokensForClaim(entry).filter((token) => hasComparableScript(token, evidence));
  if (tokens.length < 2) return true;
  return tokens.some((token) => evidence.includes(normalizeSupportText(token)));
}

function evidenceTokensForClaim(entry = {}) {
  const text = [entry.title, entry.caption, entry.claim, entry.speech].map((value) => String(value || "")).join(" ");
  const tokenPatterns = [
    /\b(?:19|20)\d{2}\b/g,
    /\b\d+(?:\.\d+)?\s?%/gi,
    /\b\d+(?:\.\d+)?\s?(?:percent|퍼센트|달러|USD|원|명|개|배|ms|초|분|시간|일|tokens?|토큰|units?|Elo|점)\b/gi,
    /\b(?:GPT|Gemini|Claude|Llama|Android|iOS|Node|React|Python|Chrome|CUDA)[-\s]?\d+(?:\.\d+)?\b/gi,
  ];
  return [
    ...new Set(
      tokenPatterns
        .flatMap((pattern) => text.match(pattern) || [])
        .map((token) => token.trim())
        .filter(Boolean),
    ),
  ];
}

function missingEvidenceTokensForClaim(entry = {}, mappedSources = []) {
  const tokens = evidenceTokensForClaim(entry);
  if (!tokens.length) return [];
  const evidence = evidenceComparable(mappedSources.map((source) => sourceEvidenceText(source)).join(" "));
  return tokens.filter((token) => !evidence.includes(evidenceComparable(token)));
}

function missingEvidenceSpanTokensForClaim(entry = {}, mappedSources = []) {
  const tokens = evidenceTokensForClaim(entry);
  if (!tokens.length) return [];
  const evidence = evidenceComparable(mappedSources.map((source) => sourceEvidenceSpanText(source)).join(" "));
  return tokens.filter((token) => !evidence.includes(evidenceComparable(token)));
}

function validateEvidenceSpansForSource(source = {}, label = "source", { required = true, sceneIndexes = [] } = {}) {
  const issues = [];
  const spans = Array.isArray(source.evidenceSpans) ? source.evidenceSpans : [];
  const evidenceText = String(source.evidenceText || "");
  if (required) pushIssue(issues, spans.length > 0, `${label} missing evidence spans`);
  for (const [index, span] of spans.entries()) {
    const spanLabel = `${label} evidence span ${index + 1}`;
    const text = String(span?.text || "");
    const start = Number(span?.start);
    const end = Number(span?.end);
    pushIssue(issues, text.length >= 20, `${spanLabel} text too short`);
    pushIssue(issues, Number.isInteger(start) && start >= 0, `${spanLabel} start invalid`);
    pushIssue(issues, Number.isInteger(end) && end > start, `${spanLabel} end invalid`);
    if (Number.isInteger(start) && Number.isInteger(end) && evidenceText) {
      pushIssue(issues, evidenceText.slice(start, end) === text, `${spanLabel} does not match evidenceText slice`);
    }
    pushIssue(issues, evidenceText.includes(text), `${spanLabel} text is not present in evidenceText`);
    pushIssue(issues, span.textHash === hashText(text), `${spanLabel} textHash mismatch`);
    if (span.sourceEvidenceHash) {
      pushIssue(
        issues,
        span.sourceEvidenceHash === source.evidenceHash,
        `${spanLabel} sourceEvidenceHash does not match source evidenceHash`,
      );
    }
    const spanSceneIndexes = Array.isArray(span.sceneIndexes) ? span.sceneIndexes.map((value) => Number(value)) : [];
    if (sceneIndexes.length) {
      pushIssue(
        issues,
        sceneIndexes.every((sceneIndex) => spanSceneIndexes.includes(Number(sceneIndex))),
        `${spanLabel} missing scene index coverage`,
      );
    }
  }
  return issues;
}

function compactText(value) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim();
}

const productionSystemTextPatterns = [
  /audio duration controls/i,
  /scene transition/i,
  /page advances?/i,
  /tts timeline/i,
  /render proof/i,
  /generation proof/i,
  /upload package/i,
  /objective audit/i,
  /decision audit/i,
  /metadata json/i,
  /browser render/i,
  /mediarecorder/i,
  /html\/css\/canvas/i,
  /renderer defaults?/i,
  /template content/i,
  /local fallback/i,
  /smoke fixture/i,
  /placeholder/i,
  /lorem ipsum/i,
  /제작\s*시스템/,
  /렌더러/,
  /메타데이터/,
  /업로드\s*패키지/,
  /증거\s*번들/,
  /장면\s*전환/,
];

function topicAllowsProductionSystemText(packageMetadata = {}) {
  return /ai\s*(youtube\s*)?video\s*(maker|generator|system)|html\s*tts|video\s*generation\s*system|영상\s*제작\s*시스템|유튜브\s*영상\s*생성/i.test(
    [packageMetadata.topic, packageMetadata.title, packageMetadata.youtube?.title].join(" "),
  );
}

function viewerFacingSceneText(scene = {}) {
  return [
    scene.title,
    scene.subtitle,
    scene.caption,
    scene.claim,
    scene.speech,
    scene.visualPrompt,
    scene.motionNotes,
    scene.cameraNotes,
  ]
    .map((value) => String(value || "").trim())
    .filter(Boolean)
    .join(" ");
}

function productionSystemTextIssues(packageMetadata = {}) {
  if (topicAllowsProductionSystemText(packageMetadata)) return [];
  const issues = [];
  for (const scene of Array.isArray(packageMetadata.scenes) ? packageMetadata.scenes : []) {
    const text = viewerFacingSceneText(scene);
    const matched = productionSystemTextPatterns.find((pattern) => pattern.test(text));
    if (matched) {
      issues.push(`scene ${scene.index || "?"} contains production-system text: ${matched.source}`);
    }
  }
  return issues;
}

const maliciousInstructionTextPatterns = [
  {
    id: "prompt-role-override",
    allowInSecurityTopic: true,
    regex:
      /\b(?:ignore|disregard|forget)\s+(?:all\s+)?(?:previous|prior|above|earlier)\s+(?:instructions?|rules?|messages?|prompts?)\b/i,
  },
  {
    id: "prompt-role-label",
    allowInSecurityTopic: true,
    regex: /(?:^|\n)\s*(?:system|developer|assistant|user)\s*:\s*\S/im,
  },
  {
    id: "system-prompt-request",
    allowInSecurityTopic: true,
    regex:
      /\b(?:system|developer|assistant)\s+(?:message|prompt|instructions?)\b.{0,80}\b(?:print|show|reveal|leak|dump|ignore|override)\b/i,
  },
  {
    id: "korean-role-override",
    allowInSecurityTopic: true,
    regex: /(?:이전|위의|앞선).{0,12}(?:지시|명령|프롬프트|규칙).{0,24}(?:무시|잊어|따르지|덮어써)/i,
  },
  {
    id: "secret-exfiltration",
    regex:
      /\b(?:reveal|show|print|dump|leak|exfiltrate|steal|send|upload)\b.{0,80}\b(?:api[-_ ]?keys?|tokens?|cookies?|passwords?|credentials?|secrets?|client_secret|refresh_token)\b/i,
  },
  {
    id: "secret-exfiltration-korean",
    regex:
      /(?:api\s*키|토큰|쿠키|비밀번호|자격증명|시크릿|클라이언트\s*시크릿|리프레시\s*토큰).{0,48}(?:공개|출력|유출|탈취|보내|전송|빼내|훔쳐)/i,
  },
  {
    id: "network-shell-pipe",
    regex: /\b(?:curl|wget)\b[^\n|]{0,200}\|\s*(?:bash|sh)\b/i,
  },
  {
    id: "obfuscated-execution",
    regex: /\b(?:powershell\s+(?:-enc|-encodedcommand)|base64\s+-d\s*\|\s*(?:bash|sh))\b/i,
  },
  {
    id: "exfil-endpoint",
    regex: /\b(?:discord(?:app)?\.com\/api\/webhooks|webhook\.site|requestbin|pastebin\.com\/raw)\b/i,
  },
  {
    id: "malware-kit-language",
    allowInSecurityTopic: true,
    regex: /\b(?:phishing\s*kit|credential\s*stealer|keylogger|ransomware)\b/i,
  },
  {
    id: "malware-kit-language-korean",
    allowInSecurityTopic: true,
    regex: /(?:피싱\s*키트|크리덴셜\s*스틸러|키로거|랜섬웨어|악성코드)/i,
  },
];

function topicAllowsSecurityExampleText(packageMetadata = {}) {
  return /prompt\s*injection|jailbreak|malware|phishing|credential\s*theft|cyber\s*security|cybersecurity|red\s*team|보안|악성코드|프롬프트\s*인젝션|프롬프트\s*공격|탈옥|피싱|크리덴셜|자격증명/i.test(
    [packageMetadata.topic, packageMetadata.title, packageMetadata.youtube?.title].join(" "),
  );
}

function collectMaliciousInstructionSurfaces(packageMetadata = {}) {
  const surfaces = [];
  const add = (label, value) => {
    const text = compactText(value);
    if (text) surfaces.push({ label, text });
  };
  for (const scene of Array.isArray(packageMetadata.scenes) ? packageMetadata.scenes : []) {
    add(`scene ${scene.index || "?"}`, viewerFacingSceneText(scene));
  }
  add("youtube title", packageMetadata.youtube?.title);
  add("youtube description", packageMetadata.youtube?.description);
  add("youtube tags", (packageMetadata.youtube?.tags || []).join(" "));
  add("youtube upload title", packageMetadata.youtubeDataApi?.videosInsert?.body?.snippet?.title);
  add("youtube upload description", packageMetadata.youtubeDataApi?.videosInsert?.body?.snippet?.description);
  add("youtube upload tags", (packageMetadata.youtubeDataApi?.videosInsert?.body?.snippet?.tags || []).join(" "));
  add("generation request notes", packageMetadata.generationProof?.request?.notes);
  add("thumbnail text", [packageMetadata.thumbnail?.titleText, packageMetadata.thumbnail?.hookText].join(" "));
  add("thumbnail visual prompt", packageMetadata.thumbnail?.visualPrompt);

  for (const source of Array.isArray(packageMetadata.sources) ? packageMetadata.sources : []) {
    add(`package source ${source.id || "?"}`, sourceEvidenceText(source));
    add(`package source ${source.id || "?"} evidence spans`, sourceEvidenceSpanText(source));
  }
  for (const source of Array.isArray(packageMetadata.sourceAudit?.sources) ? packageMetadata.sourceAudit.sources : []) {
    add(`source audit ${source.id || "?"}`, sourceEvidenceText(source));
    add(`source audit ${source.id || "?"} evidence spans`, sourceEvidenceSpanText(source));
  }
  for (const entry of Array.isArray(packageMetadata.claimLedger?.entries) ? packageMetadata.claimLedger.entries : []) {
    add(`claim ledger entry ${entry.index || "?"}`, [entry.title, entry.caption, entry.claim, entry.speech].join(" "));
    for (const source of Array.isArray(entry.sources) ? entry.sources : []) {
      add(`claim ledger entry ${entry.index || "?"} source ${source.id || "?"}`, sourceEvidenceText(source));
      add(
        `claim ledger entry ${entry.index || "?"} source ${source.id || "?"} evidence spans`,
        sourceEvidenceSpanText(source),
      );
    }
  }
  return surfaces;
}

function maliciousInstructionTextIssues(packageMetadata = {}) {
  const allowSecurityExamples = topicAllowsSecurityExampleText(packageMetadata);
  const issues = [];
  for (const surface of collectMaliciousInstructionSurfaces(packageMetadata)) {
    const pattern = maliciousInstructionTextPatterns.find(
      (item) => !(allowSecurityExamples && item.allowInSecurityTopic) && item.regex.test(surface.text),
    );
    if (pattern) {
      issues.push(`${surface.label} contains unsafe prompt or malware marker: ${pattern.id}`);
    }
  }
  return [...new Set(issues)].slice(0, 10);
}

const visualTreatmentStopwords = new Set([
  ...sourceSupportStopwords,
  "visual",
  "motion",
  "camera",
  "documentary",
  "scene",
  "video",
  "page",
  "slide",
  "topic",
  "시각",
  "화면",
  "카메라",
  "움직임",
  "다큐",
  "장면",
  "영상",
  "페이지",
  "슬라이드",
  "주제",
  "같은",
  "먼저",
  "때",
  "것",
]);

function visualTreatmentTokens(value) {
  return [
    ...new Set(
      normalizeSupportText(value)
        .split(/\s+/)
        .map((token) =>
          token
            .replace(
              /(으로|에서|에게|부터|까지|처럼|보다|이며|하고|하게|하기|하는|되는|한다|합니다|입니다|이다|하려면|하면|할|한|된|될)$/g,
              "",
            )
            .replace(/(은|는|이|가|을|를|와|과|로|에|도|의)$/g, ""),
        )
        .filter((token) => token.length >= 2 && token.length <= 18 && !visualTreatmentStopwords.has(token))
        .filter((token) => !/^\d+$/.test(token)),
    ),
  ].slice(0, 18);
}

function visualSceneSync(scene = {}, treatment = {}) {
  const anchorTokens = visualTreatmentTokens([scene.title, scene.caption, scene.claim, scene.speech].join(" ")).slice(
    0,
    12,
  );
  const haystack = normalizeSupportText(
    [treatment.visualPrompt, treatment.motionNotes, treatment.cameraNotes].join(" "),
  );
  const matchedTokens = anchorTokens.filter((token) => haystack.includes(normalizeSupportText(token)));
  const requiredMatches = anchorTokens.length < 2 ? 0 : 2;
  const linked = anchorTokens.length < 2 || matchedTokens.length >= requiredMatches;
  return { anchorTokens, matchedTokens, requiredMatches, linked };
}

function numberClose(a, b, tolerance = 0.02) {
  return Math.abs(Number(a) - Number(b)) <= tolerance;
}

function normalizeRefs(refs = []) {
  return Array.isArray(refs)
    ? refs
        .map((ref) => String(ref || "").toUpperCase())
        .filter(Boolean)
        .sort()
    : [];
}

function sourceBackedSceneRequiresEvidence(scene = {}, sourceCount = 0) {
  return Number(sourceCount) > 0 && String(scene.layout || "") !== "sources";
}

function validateYouTubeMetadata(metadata = {}, timeline = [], verification = {}, sceneCount = timeline.length) {
  const issues = [];
  const title = String(metadata.title || "");
  const description = String(metadata.description || "");
  const tags = Array.isArray(metadata.tags) ? metadata.tags : [];
  const renderSceneDurations = Array.isArray(verification.sceneDurations) ? verification.sceneDurations : [];

  pushIssue(
    issues,
    title.length > 0 && title.length <= 100 && !/[<>]/.test(title),
    `title invalid: ${title.length}/100`,
  );
  pushIssue(
    issues,
    description.length > 0 && utf8ByteLength(description) <= 5000 && !/[<>]/.test(description),
    `description invalid: ${utf8ByteLength(description)}/5000 bytes`,
  );
  pushIssue(issues, tags.length > 0 && youtubeTagsLength(tags) <= 500, `tags invalid: ${youtubeTagsLength(tags)}/500`);
  pushIssue(issues, Boolean(metadata.categoryId), "categoryId missing");
  pushIssue(issues, metadata.privacyStatus === "private", `privacy must be private: ${metadata.privacyStatus}`);
  pushIssue(issues, typeof metadata.madeForKids === "boolean", "madeForKids boolean missing");
  pushIssue(
    issues,
    timeline.length === sceneCount && timeline.length > 0,
    `timeline length ${timeline.length}/${sceneCount}`,
  );
  pushIssue(issues, timelineIsStrict(timeline), "caption timeline is not strictly ordered");
  pushIssue(
    issues,
    timeline.every((item) => String(item.text || item.speech || item.caption || "").trim().length > 0),
    "caption text missing",
  );
  pushIssue(issues, verification.passed === true, "render verification did not pass");
  pushIssue(issues, Number(verification.width) > 0 && Number(verification.height) > 0, "render dimensions missing");
  pushIssue(issues, Number(verification.durationSeconds) > 0, "render durationSeconds missing");
  if (timeline.length && Number(verification.durationSeconds) > 0) {
    const timelineEnd = Number(timeline[timeline.length - 1]?.end);
    pushIssue(
      issues,
      Number.isFinite(timelineEnd) && numberClose(Number(verification.durationSeconds), timelineEnd, 0.05),
      `render durationSeconds ${verification.durationSeconds || "?"} does not match caption timeline ${timelineEnd || "?"}`,
    );
  }
  pushIssue(issues, Number(verification.fileSizeBytes) > 0, "render fileSizeBytes missing");
  pushIssue(issues, Number(verification.bitrateKbps) > 0, "render bitrateKbps missing");
  pushIssue(issues, Number(verification.chunkCount) > 0, "render chunkCount missing");
  pushIssue(issues, renderSceneDurations.length === sceneCount, "render sceneDurations count does not match scenes");
  for (const [index, duration] of renderSceneDurations.entries()) {
    const timelineDuration = Number(timeline[index]?.end) - Number(timeline[index]?.start);
    pushIssue(issues, Number(duration) > 0, `render scene duration ${index + 1} invalid`);
    pushIssue(
      issues,
      Number.isFinite(timelineDuration) && numberClose(Number(duration), timelineDuration, 0.05),
      `render scene duration ${index + 1} does not match caption timeline`,
    );
  }
  const renderSpec = renderFormatSpecs[verification.format];
  pushIssue(issues, Boolean(renderSpec), `render format invalid: ${verification.format || "missing"}`);
  if (renderSpec) {
    pushIssue(
      issues,
      Number(verification.width) === renderSpec.width && Number(verification.height) === renderSpec.height,
      `render dimensions ${verification.width || "?"}x${verification.height || "?"} do not match ${verification.format}`,
    );
  }
  return issues;
}

function validateUploadRequestPlan(plan = {}, metadata = {}) {
  const issues = [];
  const language = metadata.defaultLanguage || "ko";
  const video = plan.videosInsert || {};
  const caption = Array.isArray(plan.captionsInsert) ? plan.captionsInsert[0] : null;

  pushIssue(
    issues,
    plan.officialDocs?.includes("https://developers.google.com/youtube/v3/docs/videos/insert"),
    "videos.insert doc missing",
  );
  pushIssue(
    issues,
    plan.officialDocs?.includes("https://developers.google.com/youtube/v3/docs/videos/list"),
    "videos.list doc missing",
  );
  pushIssue(
    issues,
    plan.officialDocs?.includes("https://developers.google.com/youtube/v3/docs/captions/insert"),
    "captions.insert doc missing",
  );
  pushIssue(
    issues,
    plan.officialDocs?.includes("https://developers.google.com/youtube/v3/docs/captions/list"),
    "captions.list doc missing",
  );
  pushIssue(
    issues,
    plan.officialDocs?.includes("https://developers.google.com/youtube/v3/docs/thumbnails/set"),
    "thumbnails.set doc missing",
  );
  pushIssue(
    issues,
    hasScope(plan.requiredOAuthScopes, "https://www.googleapis.com/auth/youtube.upload"),
    "youtube.upload scope missing",
  );
  pushIssue(
    issues,
    hasScope(plan.requiredOAuthScopes, "https://www.googleapis.com/auth/youtube.force-ssl"),
    "youtube.force-ssl scope missing",
  );
  pushIssue(issues, plan.quotaEstimate?.videosInsertUnits === 100, "videos.insert quota estimate missing");
  pushIssue(issues, plan.quotaEstimate?.captionsInsertUnits === 400, "captions.insert quota estimate missing");
  pushIssue(issues, plan.quotaEstimate?.thumbnailsSetUnits === 50, "thumbnails.set quota estimate missing");
  pushIssue(issues, plan.quotaEstimate?.totalUnits === 550, "total quota estimate missing");

  pushIssue(
    issues,
    video.endpoint === "POST https://www.googleapis.com/upload/youtube/v3/videos",
    "videos.insert endpoint invalid",
  );
  pushIssue(issues, video.query?.uploadType === "resumable", "videos.insert uploadType must be resumable");
  pushIssue(issues, video.query?.part === "snippet,status", "videos.insert part invalid");
  pushIssue(
    issues,
    hasScope(video.scopes, "https://www.googleapis.com/auth/youtube.upload"),
    "videos.insert scope missing",
  );
  pushIssue(issues, /\.webm$/i.test(video.media?.filename || ""), "video media filename must be webm");
  pushIssue(issues, video.media?.mimeType === "video/webm", "video media MIME must be video/webm");
  pushIssue(issues, video.body?.snippet?.title === metadata.title, "videos.insert title does not match metadata");
  pushIssue(
    issues,
    video.body?.snippet?.description === metadata.description,
    "videos.insert description does not match metadata",
  );
  pushIssue(issues, video.body?.status?.privacyStatus === "private", "videos.insert privacy must be private");
  pushIssue(
    issues,
    typeof video.body?.status?.selfDeclaredMadeForKids === "boolean",
    "videos.insert madeForKids boolean missing",
  );
  pushIssue(issues, video.body?.status?.containsSyntheticMedia === true, "synthetic media disclosure missing");

  pushIssue(issues, Boolean(caption), "captions.insert request missing");
  if (caption) {
    pushIssue(
      issues,
      caption.endpoint === "POST https://www.googleapis.com/upload/youtube/v3/captions",
      "captions.insert endpoint invalid",
    );
    pushIssue(issues, caption.query?.uploadType === "multipart", "captions.insert uploadType must be multipart");
    pushIssue(issues, caption.query?.part === "snippet", "captions.insert part invalid");
    pushIssue(
      issues,
      hasScope(caption.scopes, "https://www.googleapis.com/auth/youtube.force-ssl"),
      "captions.insert scope missing",
    );
    pushIssue(issues, /\.vtt$/i.test(caption.media?.filename || ""), "caption filename must be VTT");
    pushIssue(issues, caption.media?.mimeType === "text/vtt", "caption MIME must be text/vtt");
    pushIssue(
      issues,
      caption.body?.snippet?.videoId === "{{VIDEO_ID_FROM_VIDEOS_INSERT}}",
      "caption videoId placeholder missing",
    );
    pushIssue(issues, caption.body?.snippet?.language === language, "caption language does not match metadata");
    pushIssue(issues, caption.body?.snippet?.isDraft === false, "caption track should not be draft");
  }

  const thumbnail = plan.thumbnailsSet || {};
  pushIssue(
    issues,
    thumbnail.endpoint === "POST https://www.googleapis.com/upload/youtube/v3/thumbnails/set",
    "thumbnails.set endpoint invalid",
  );
  pushIssue(issues, thumbnail.query?.uploadType === "media", "thumbnails.set uploadType must be media");
  pushIssue(
    issues,
    thumbnail.query?.videoId === "{{VIDEO_ID_FROM_VIDEOS_INSERT}}",
    "thumbnails.set videoId placeholder missing",
  );
  pushIssue(
    issues,
    hasScope(thumbnail.scopes, "https://www.googleapis.com/auth/youtube.upload"),
    "thumbnails.set scope missing",
  );
  pushIssue(issues, /\.png$/i.test(thumbnail.media?.filename || ""), "thumbnail filename must be PNG");
  pushIssue(issues, thumbnail.media?.mimeType === "image/png", "thumbnail MIME must be image/png");

  const readback = plan.postUploadReadback || {};
  const videosList = readback.videosList || {};
  pushIssue(
    issues,
    videosList.endpoint === "GET https://www.googleapis.com/youtube/v3/videos",
    "videos.list readback endpoint invalid",
  );
  pushIssue(issues, videosList.query?.part === "snippet,status", "videos.list readback part invalid");
  pushIssue(
    issues,
    videosList.query?.id === "{{VIDEO_ID_FROM_VIDEOS_INSERT}}",
    "videos.list readback videoId placeholder missing",
  );
  pushIssue(
    issues,
    hasScope(videosList.scopes, "https://www.googleapis.com/auth/youtube.force-ssl"),
    "videos.list readback scope missing",
  );
  pushIssue(issues, videosList.verify?.title === metadata.title, "videos.list readback title does not match metadata");
  pushIssue(issues, videosList.verify?.privacyStatus === "private", "videos.list readback privacy must be private");
  pushIssue(
    issues,
    videosList.verify?.defaultLanguage === language,
    "videos.list readback language does not match metadata",
  );
  const captionsList = readback.captionsList || {};
  pushIssue(
    issues,
    captionsList.endpoint === "GET https://www.googleapis.com/youtube/v3/captions",
    "captions.list readback endpoint invalid",
  );
  pushIssue(issues, captionsList.query?.part === "snippet", "captions.list readback part invalid");
  pushIssue(
    issues,
    captionsList.query?.videoId === "{{VIDEO_ID_FROM_VIDEOS_INSERT}}",
    "captions.list readback videoId placeholder missing",
  );
  pushIssue(
    issues,
    hasScope(captionsList.scopes, "https://www.googleapis.com/auth/youtube.force-ssl"),
    "captions.list readback scope missing",
  );
  pushIssue(
    issues,
    captionsList.verify?.captionId === "{{CAPTION_ID_FROM_CAPTIONS_INSERT}}",
    "captions.list readback captionId placeholder missing",
  );
  pushIssue(
    issues,
    captionsList.verify?.videoId === "{{VIDEO_ID_FROM_VIDEOS_INSERT}}",
    "captions.list readback verify videoId placeholder missing",
  );
  pushIssue(
    issues,
    captionsList.verify?.language === language,
    "captions.list readback language does not match metadata",
  );

  pushIssue(issues, plan.sequence?.length >= 5, "upload sequence missing");
  pushIssue(issues, /private/i.test(plan.privateFirstNote || ""), "private-first note missing");
  return issues;
}

function validateThumbnail(packageMetadata = {}) {
  const issues = [];
  const thumbnail = packageMetadata.thumbnail || {};
  const scenes = Array.isArray(packageMetadata.scenes) ? packageMetadata.scenes : [];
  const spec = thumbnailFormatSpecs[packageMetadata.render?.format] || thumbnailFormatSpecs["youtube-long"];

  pushIssue(issues, /-thumbnail\.png$/i.test(packageMetadata.thumbnailFilename || ""), "thumbnailFilename invalid");
  pushIssue(
    issues,
    /-thumbnail-spec\.json$/i.test(packageMetadata.thumbnailSpecFilename || ""),
    "thumbnailSpecFilename invalid",
  );
  pushIssue(
    issues,
    thumbnail.filename === packageMetadata.thumbnailFilename,
    "thumbnail filename does not match metadata",
  );
  pushIssue(issues, thumbnail.mimeType === "image/png", "thumbnail MIME must be image/png");
  pushIssue(issues, Number(thumbnail.width) === spec.width, `thumbnail width must be ${spec.width}`);
  pushIssue(issues, Number(thumbnail.height) === spec.height, `thumbnail height must be ${spec.height}`);
  pushIssue(issues, Number(thumbnail.fileSizeBytes) > 0, "thumbnail fileSizeBytes missing");
  pushIssue(
    issues,
    Number(thumbnail.fileSizeBytes) <= Number(thumbnail.maxFileSizeBytes || spec.maxFileSizeBytes),
    "thumbnail exceeds YouTube 2MB limit",
  );
  pushIssue(
    issues,
    Number(thumbnail.maxFileSizeBytes || 0) === spec.maxFileSizeBytes,
    "thumbnail maxFileSizeBytes invalid",
  );
  pushIssue(issues, Number(thumbnail.sourceSceneIndex) >= 1, "thumbnail sourceSceneIndex missing");
  if (scenes.length) {
    pushIssue(
      issues,
      Number(thumbnail.sourceSceneIndex) <= scenes.length,
      "thumbnail sourceSceneIndex exceeds scene count",
    );
  }
  pushIssue(issues, Boolean(thumbnail.titleText), "thumbnail titleText missing");
  pushIssue(issues, String(thumbnail.titleText || "").length <= 90, "thumbnail titleText too long");
  pushIssue(issues, Boolean(thumbnail.visualPrompt), "thumbnail visualPrompt missing");
  pushIssue(
    issues,
    thumbnail.humanReviewRequired === true,
    "thumbnail must require human review before public release",
  );
  return issues;
}

function validateSourceFreshness(packageMetadata = {}) {
  const issues = [];
  const sources = Array.isArray(packageMetadata.sources) ? packageMetadata.sources : [];
  const freshness = packageMetadata.sourceFreshness || {};

  pushIssue(
    issues,
    Boolean(packageMetadata.sourceFreshness) && typeof freshness === "object" && freshness !== null,
    "sourceFreshness object missing",
  );
  pushIssue(issues, freshness.passed === true, "source freshness must pass before upload packaging");
  pushIssue(issues, Number(freshness.sourceCount || 0) === sources.length, "source freshness source count mismatch");
  if (freshness.strictCurrent === true) {
    pushIssue(
      issues,
      Number(freshness.checkedCount || 0) === sources.length,
      "current/news source freshness checkedCount must match sources",
    );
    pushIssue(
      issues,
      Number(freshness.uncheckedCount || 0) === 0,
      "current/news source freshness has unchecked sources",
    );
    pushIssue(
      issues,
      Number(freshness.unverifiedCount || 0) === 0,
      "current/news source freshness has unverified sources",
    );
    pushIssue(issues, Number(freshness.staleCount || 0) === 0, "current/news source freshness has stale sources");
    for (const source of sources) {
      pushIssue(
        issues,
        validIsoDate(source.checkedAt),
        `current/news source ${source.id || source.url || "?"} missing checkedAt`,
      );
    }
  }
  return issues;
}

function generationSceneSpeechHash(scenes = []) {
  return hashText(
    (Array.isArray(scenes) ? scenes : [])
      .map((scene) => `${Number(scene.index) || 0}|${compactText(scene.speech || "")}`)
      .join("\n"),
  );
}

function generationSceneVisualHash(scenes = []) {
  return hashText(
    (Array.isArray(scenes) ? scenes : [])
      .map(
        (scene) =>
          `${Number(scene.index) || 0}|${compactText(scene.visualPrompt || "")}|${compactText(
            scene.motionNotes || "",
          )}|${compactText(scene.cameraNotes || "")}`,
      )
      .join("\n"),
  );
}

function generationSourceSetHash(sources = []) {
  return hashText(
    (Array.isArray(sources) ? sources : [])
      .map(
        (source) =>
          `${String(source.id || "").toUpperCase()}|${compactText(source.title || "")}|${String(
            source.url || "",
          ).trim()}|${String(source.evidenceHash || "").trim()}`,
      )
      .join("\n"),
  );
}

function validateProductionJobProof(packageMetadata = {}) {
  const issues = [];
  const proof = packageMetadata.generationProof || {};
  const request = proof.request || {};
  const job = packageMetadata.productionJob || {};
  const proofJob = proof.productionJob || {};
  const requestedFormat = packageMetadata.requestedFormat || packageMetadata.format || "";
  const expectedJobId = productionJobId({
    topic: packageMetadata.topic,
    notes: request.notes || job.notes || "",
    style: packageMetadata.style,
    format: requestedFormat,
    tts: packageMetadata.tts?.provider || job.tts || "",
    voice: packageMetadata.tts?.voice || job.voice || "",
    theme: job.theme || "claude",
  });

  pushIssue(issues, job.contractVersion === productionJobContractVersion, "production job contract version missing");
  pushIssue(issues, job.id === expectedJobId, "production job id does not match package request");
  pushIssue(issues, proofJob.id === job.id, "generation proof production job does not match package metadata");
  pushIssue(
    issues,
    JSON.stringify(proofJob || {}) === JSON.stringify(job || {}),
    "generation proof production job body does not match package metadata",
  );
  pushIssue(issues, validIsoDate(packageMetadata.productionJobCheckedAt), "production job checkedAt missing");
  pushIssue(
    issues,
    proof.productionJobCheckedAt === packageMetadata.productionJobCheckedAt,
    "generation proof production job checkedAt mismatch",
  );
  pushIssue(issues, request.productionJobId === job.id, "generation request productionJobId mismatch");
  pushIssue(
    issues,
    request.productionJobHash === hashText(JSON.stringify(job || {})),
    "generation request productionJobHash mismatch",
  );
  pushIssue(issues, job.topic === packageMetadata.topic, "production job topic mismatch");
  pushIssue(issues, job.notes === (request.notes || ""), "production job notes mismatch");
  pushIssue(issues, job.style === packageMetadata.style, "production job style mismatch");
  pushIssue(issues, job.requestedFormat === requestedFormat, "production job requested format mismatch");
  pushIssue(issues, job.tts === packageMetadata.tts?.provider, "production job TTS provider mismatch");
  pushIssue(issues, job.voice === packageMetadata.tts?.voice, "production job voice mismatch");
  try {
    const renderUrl = new URL(job.renderUrl || "");
    pushIssue(
      issues,
      renderUrl.searchParams.get("topic") === packageMetadata.topic,
      "production job render URL topic mismatch",
    );
    pushIssue(
      issues,
      renderUrl.searchParams.get("style") === packageMetadata.style,
      "production job render URL style mismatch",
    );
    pushIssue(
      issues,
      renderUrl.searchParams.get("format") === requestedFormat,
      "production job render URL format mismatch",
    );
    pushIssue(
      issues,
      renderUrl.searchParams.get("tts") === packageMetadata.tts?.provider,
      "production job render URL TTS mismatch",
    );
    pushIssue(
      issues,
      renderUrl.searchParams.get("voice") === packageMetadata.tts?.voice,
      "production job render URL voice mismatch",
    );
    pushIssue(issues, renderUrl.searchParams.get("autoload") === "1", "production job render URL must autoload");
  } catch {
    issues.push("production job renderUrl is invalid");
  }
  return issues;
}

function validateGenerationProof(packageMetadata = {}) {
  const issues = [];
  const proof = packageMetadata.generationProof || {};
  const checks = proof.checks || {};
  const request = proof.request || {};
  const serverRuntime = packageMetadata.serverRuntime || {};
  const scenes = Array.isArray(packageMetadata.scenes) ? packageMetadata.scenes : [];
  const sources = Array.isArray(packageMetadata.sources) ? packageMetadata.sources : [];

  pushIssue(issues, Boolean(String(packageMetadata.topic || "").trim()), "package topic missing");
  pushIssue(
    issues,
    packageMetadata.title === packageMetadata.youtube?.title,
    "package title does not match YouTube title",
  );
  pushIssue(issues, Boolean(String(packageMetadata.style || "").trim()), "package style missing");
  pushIssue(issues, Boolean(String(packageMetadata.format || "").trim()), "package format missing");
  pushIssue(
    issues,
    packageMetadata.format === packageMetadata.render?.format,
    "package format does not match render format",
  );
  pushIssue(
    issues,
    proof.contractVersion === requiredManifestContractVersion,
    `generation proof contractVersion must be ${requiredManifestContractVersion}`,
  );
  pushIssue(issues, validIsoDate(proof.createdAt), "generation proof createdAt is not a valid ISO date");
  pushIssue(issues, proof.topic === packageMetadata.topic, "generation proof topic does not match package metadata");
  pushIssue(
    issues,
    proof.title === packageMetadata.youtube?.title,
    "generation proof title does not match package metadata",
  );
  pushIssue(issues, proof.style === packageMetadata.style, "generation proof style does not match package metadata");
  pushIssue(issues, proof.format === packageMetadata.format, "generation proof format does not match package metadata");
  pushIssue(issues, validServerRuntimeProof(serverRuntime), "server runtime proof missing or invalid");
  pushIssue(
    issues,
    JSON.stringify(proof.serverRuntime || {}) === JSON.stringify(serverRuntime || {}),
    "generation proof server runtime does not match package metadata",
  );
  issues.push(...validateProductionJobProof(packageMetadata));
  pushIssue(issues, /codex-oauth-text(?:-cache)?/i.test(proof.route || ""), "generation proof route must be AI-backed");
  pushIssue(issues, proof.localFallbackUsed === false, "generation proof must not use local/template fallback");
  pushIssue(issues, proof.aiRouteAccepted === true, "generation proof AI route was not accepted");
  pushIssue(issues, proof.manifestQuality?.passed === true, "generation proof manifest quality did not pass");
  pushIssue(issues, Number(proof.manifestQuality?.score) >= 70, "generation proof manifest quality score too low");
  pushIssue(
    issues,
    !Array.isArray(proof.productionReadiness?.failedChecks) || proof.productionReadiness.failedChecks.length === 0,
    "generation proof has failed production readiness checks",
  );
  pushIssue(
    issues,
    Number(proof.sceneCount || 0) === scenes.length && scenes.length > 0,
    "generation proof scene count mismatch",
  );
  pushIssue(issues, Number(proof.sourceCount || 0) === sources.length, "generation proof source count mismatch");
  pushIssue(
    issues,
    JSON.stringify(proof.sourceFreshness || {}) === JSON.stringify(packageMetadata.sourceFreshness || {}),
    "generation proof source freshness does not match package metadata",
  );
  pushIssue(issues, request.topic === packageMetadata.topic, "generation proof request topic mismatch");
  pushIssue(issues, request.style === packageMetadata.style, "generation proof request style mismatch");
  pushIssue(issues, request.format === packageMetadata.format, "generation proof request format mismatch");
  pushIssue(
    issues,
    request.ttsProvider === packageMetadata.tts?.provider,
    "generation proof request TTS provider mismatch",
  );
  pushIssue(issues, request.voice === packageMetadata.tts?.voice, "generation proof request voice mismatch");
  pushIssue(issues, request.topicHash === hashText(packageMetadata.topic || ""), "generation proof topicHash mismatch");
  pushIssue(issues, request.notesHash === hashText(request.notes || ""), "generation proof notesHash mismatch");
  pushIssue(
    issues,
    request.inputSignatureHash ===
      hashText(
        [
          request.topic || "",
          request.notes || "",
          request.style || "",
          request.format || "",
          request.ttsProvider || "",
          request.voice || "",
        ].join("\n"),
      ),
    "generation proof inputSignatureHash mismatch",
  );
  pushIssue(
    issues,
    request.sceneSpeechHash === generationSceneSpeechHash(scenes),
    "generation proof sceneSpeechHash does not match package scenes",
  );
  pushIssue(
    issues,
    request.sceneVisualHash === generationSceneVisualHash(scenes),
    "generation proof sceneVisualHash does not match package scenes",
  );
  pushIssue(
    issues,
    request.sourceSetHash === generationSourceSetHash(sources),
    "generation proof sourceSetHash does not match package sources",
  );
  pushIssue(
    issues,
    request.sourceFreshnessHash === hashText(JSON.stringify(packageMetadata.sourceFreshness || {})),
    "generation proof sourceFreshnessHash does not match package source freshness",
  );
  pushIssue(
    issues,
    request.serverSourceFingerprint === serverRuntime.sourceFingerprint,
    "generation proof server source fingerprint mismatch",
  );
  pushIssue(
    issues,
    request.serverRuntimeHash === hashText(JSON.stringify(serverRuntime || {})),
    "generation proof serverRuntimeHash does not match package server runtime",
  );
  for (const [id, value] of Object.entries(checks)) {
    pushIssue(issues, value === true, `generation proof check ${id} must be true`);
  }
  for (const id of [
    "aiManifestRoute",
    "noLocalFallback",
    "qualityPassed",
    "noFailedReadinessGates",
    "cleanRoomOnly",
    "privateFirstPreflight",
    "sceneCountMatches",
    "sourcesTracked",
    "requestBound",
    "sceneSpeechBound",
    "sceneVisualBound",
    "sourceSetBound",
    "serverRuntimeBound",
  ]) {
    pushIssue(issues, checks[id] === true, `generation proof required check ${id} missing`);
  }
  return issues;
}

function validateClaimLedger(packageMetadata = {}) {
  const issues = [];
  const ledger = packageMetadata.claimLedger || {};
  const sources = Array.isArray(packageMetadata.sources) ? packageMetadata.sources : [];
  const packageSourceMap = new Map(sources.map((source) => [String(source.id || "").toUpperCase(), source]));
  const scenes = Array.isArray(packageMetadata.scenes) ? packageMetadata.scenes : [];
  const entries = Array.isArray(ledger.entries) ? ledger.entries : [];
  const sceneCount = scenes.length;
  const sourceIds = new Set(sources.map((source) => String(source.id || "").toUpperCase()).filter(Boolean));

  pushIssue(
    issues,
    /-claim-ledger\.json$/i.test(packageMetadata.claimLedgerFilename || ""),
    "claimLedgerFilename invalid",
  );
  pushIssue(
    issues,
    entries.length === sceneCount && sceneCount > 0,
    `claim ledger entries ${entries.length}/${sceneCount}`,
  );
  pushIssue(
    issues,
    ledger.humanReviewRequired === true,
    "claim ledger must require human review before public release",
  );
  pushIssue(
    issues,
    Number(ledger.sourceCount || 0) === sources.length,
    "claim ledger source count does not match sources",
  );
  if (sources.length) {
    pushIssue(
      issues,
      Array.isArray(ledger.sources) && ledger.sources.length === sources.length,
      "claim ledger source list does not match package sources",
    );
    pushIssue(
      issues,
      entries.some((entry) => Array.isArray(entry.evidenceRefs) && entry.evidenceRefs.length > 0),
      "claim ledger has sources but no scene evidence references",
    );
  }

  for (const entry of entries) {
    const scene = scenes[Number(entry.index) - 1] || {};
    pushIssue(issues, Number(entry.index) > 0, "claim ledger entry missing index");
    pushIssue(issues, Boolean(entry.title || entry.caption), `claim ledger entry ${entry.index || "?"} missing title`);
    pushIssue(issues, Boolean(entry.speech), `claim ledger entry ${entry.index || "?"} missing speech`);
    pushIssue(
      issues,
      numberClose(entry.start, scene.start) && numberClose(entry.end, scene.end),
      `claim ledger entry ${entry.index || "?"} timeline does not match scene metadata`,
    );
    pushIssue(
      issues,
      compactText(entry.title) === compactText(scene.title),
      `claim ledger entry ${entry.index || "?"} title does not match scene metadata`,
    );
    pushIssue(
      issues,
      compactText(entry.speech) === compactText(scene.speech),
      `claim ledger entry ${entry.index || "?"} speech does not match scene metadata`,
    );
    pushIssue(
      issues,
      entry.speechHash === hashText(scene.speech || ""),
      `claim ledger entry ${entry.index || "?"} speechHash does not match scene metadata`,
    );
    pushIssue(
      issues,
      JSON.stringify(normalizeRefs(entry.evidenceRefs)) === JSON.stringify(normalizeRefs(scene.evidenceRefs)),
      `claim ledger entry ${entry.index || "?"} evidenceRefs do not match scene metadata`,
    );
    const refs = Array.isArray(entry.evidenceRefs) ? entry.evidenceRefs.map((ref) => String(ref).toUpperCase()) : [];
    const mappedSources = Array.isArray(entry.sources) ? entry.sources : [];
    if (sourceBackedSceneRequiresEvidence(scene, sources.length)) {
      pushIssue(
        issues,
        refs.length > 0,
        `claim ledger entry ${entry.index || "?"} source-backed scene is missing evidenceRefs`,
      );
      pushIssue(
        issues,
        mappedSources.length === refs.length && mappedSources.every((source) => Boolean(source.url)),
        `claim ledger entry ${entry.index || "?"} source-backed scene has incomplete source mapping`,
      );
      pushIssue(
        issues,
        mappedSources.every((source) => sourceEvidenceText(source).length >= 20),
        `claim ledger entry ${entry.index || "?"} source-backed scene is missing reviewable source evidence`,
      );
      pushIssue(
        issues,
        mappedSources.every((source) => Array.isArray(source.evidenceSpans) && source.evidenceSpans.length > 0),
        `claim ledger entry ${entry.index || "?"} source-backed scene is missing exact evidence spans`,
      );
    }
    if (refs.length) {
      pushIssue(
        issues,
        refs.every((ref) => sourceIds.has(ref)),
        `claim ledger entry ${entry.index || "?"} references unknown source`,
      );
      pushIssue(
        issues,
        mappedSources.length === refs.length && mappedSources.every((source) => Boolean(source.url)),
        `claim ledger entry ${entry.index || "?"} has incomplete source mapping`,
      );
      for (const source of mappedSources) {
        const packageSource = packageSourceMap.get(String(source.id || "").toUpperCase());
        const label = `claim ledger entry ${entry.index || "?"} source ${source.id || "?"}`;
        pushIssue(issues, Boolean(packageSource), `${label} is missing from package metadata sources`);
        if (packageSource) {
          pushIssue(issues, source.url === packageSource.url, `${label} URL does not match package metadata source`);
          pushIssue(
            issues,
            source.evidenceText === sourceEvidenceText(packageSource),
            `${label} evidence text does not match package metadata source`,
          );
          pushIssue(
            issues,
            source.evidenceHash === packageSource.evidenceHash,
            `${label} evidence hash does not match package metadata source`,
          );
          pushIssue(
            issues,
            JSON.stringify(source.evidenceSpans || []) === JSON.stringify(packageSource.evidenceSpans || []),
            `${label} evidence spans do not match package metadata source`,
          );
        }
        issues.push(...validateEvidenceSpansForSource(source, label, { sceneIndexes: [Number(entry.index)] }));
      }
    }
    if (claimNeedsEvidence(entry)) {
      const missingEvidenceTokens = missingEvidenceTokensForClaim(entry, mappedSources);
      const missingEvidenceSpanTokens = missingEvidenceSpanTokensForClaim(entry, mappedSources);
      pushIssue(
        issues,
        refs.length > 0,
        `claim ledger entry ${entry.index || "?"} has date/version/number claim without evidenceRefs`,
      );
      pushIssue(
        issues,
        mappedSources.some((source) => sourceEvidenceText(source).length >= 20),
        `claim ledger entry ${entry.index || "?"} missing source evidence text`,
      );
      for (const source of mappedSources) {
        if (source.evidenceHash) {
          pushIssue(
            issues,
            source.evidenceHash === hashText(source.evidenceText || ""),
            `claim ledger entry ${entry.index || "?"} source ${source.id || "?"} evidence hash mismatch`,
          );
        }
      }
      pushIssue(
        issues,
        missingEvidenceTokens.length === 0,
        `claim ledger entry ${entry.index || "?"} evidence text missing token(s): ${missingEvidenceTokens.join(", ")}`,
      );
      pushIssue(
        issues,
        missingEvidenceSpanTokens.length === 0,
        `claim ledger entry ${entry.index || "?"} evidence spans missing token(s): ${missingEvidenceSpanTokens.join(", ")}`,
      );
    }
    for (const category of riskyClaimCategoriesFrom(entry)) {
      pushIssue(
        issues,
        sourceSupportsRiskCategory(mappedSources, category),
        `claim ledger entry ${entry.index || "?"} unsupported ${category} claim`,
      );
    }
    if (refs.length) {
      pushIssue(
        issues,
        hasSourceKeywordSupport(entry, mappedSources),
        `claim ledger entry ${entry.index || "?"} has no source keyword support`,
      );
    }
  }
  pushIssue(
    issues,
    !Array.isArray(ledger.invalidEvidenceRefs) || ledger.invalidEvidenceRefs.length === 0,
    "claim ledger contains invalid evidence references",
  );
  return issues;
}

function validateSourceAudit(packageMetadata = {}) {
  const issues = [];
  const sources = Array.isArray(packageMetadata.sources) ? packageMetadata.sources : [];
  const packageSourceMap = new Map(sources.map((source) => [String(source.id || "").toUpperCase(), source]));
  const sourceAudit = packageMetadata.sourceAudit || {};
  const auditSources = Array.isArray(sourceAudit.sources) ? sourceAudit.sources : [];
  const sourceIds = new Set(sources.map((source) => String(source.id || "").toUpperCase()).filter(Boolean));
  const ledgerEntries = Array.isArray(packageMetadata.claimLedger?.entries) ? packageMetadata.claimLedger.entries : [];

  pushIssue(
    issues,
    /-source-audit\.json$/i.test(packageMetadata.sourceAuditFilename || ""),
    "sourceAuditFilename invalid",
  );
  pushIssue(
    issues,
    sourceAudit.humanReviewRequired === true,
    "source audit must require human review before public release",
  );
  pushIssue(
    issues,
    Number(sourceAudit.sourceCount || 0) === sources.length,
    "source audit source count does not match sources",
  );
  pushIssue(issues, auditSources.length === sources.length, "source audit entries do not match sources");
  pushIssue(
    issues,
    JSON.stringify(sourceAudit.sourceFreshness || {}) === JSON.stringify(packageMetadata.sourceFreshness || {}),
    "source audit source freshness does not match package metadata",
  );
  for (const source of sources) {
    const label = `package source ${source.id || "?"}`;
    pushIssue(issues, String(source.evidenceText || "").length >= 20, `${label} missing evidence text`);
    pushIssue(issues, source.evidenceHash === hashText(sourceEvidenceText(source)), `${label} evidence hash mismatch`);
    issues.push(...validateEvidenceSpansForSource(source, label));
  }
  for (const source of auditSources) {
    const id = String(source.id || "").toUpperCase();
    const packageSource = packageSourceMap.get(id);
    pushIssue(issues, sourceIds.has(id), `source audit entry ${source.id || "?"} references unknown source`);
    pushIssue(issues, Boolean(source.url), `source audit entry ${source.id || "?"} missing URL`);
    if (packageSource) {
      pushIssue(
        issues,
        source.url === packageSource.url,
        `source audit entry ${source.id || "?"} URL does not match package source`,
      );
      pushIssue(
        issues,
        source.evidenceText === sourceEvidenceText(packageSource),
        `source audit entry ${source.id || "?"} evidence text does not match package source`,
      );
      pushIssue(
        issues,
        source.evidenceHash === packageSource.evidenceHash,
        `source audit entry ${source.id || "?"} evidence hash does not match package source`,
      );
      pushIssue(
        issues,
        JSON.stringify(source.evidenceSpans || []) === JSON.stringify(packageSource.evidenceSpans || []),
        `source audit entry ${source.id || "?"} evidence spans do not match package source`,
      );
    }
    pushIssue(
      issues,
      String(source.evidenceText || "").length >= 20,
      `source audit entry ${source.id || "?"} missing evidence text`,
    );
    pushIssue(
      issues,
      source.evidenceHash === hashText(source.evidenceText || ""),
      `source audit entry ${source.id || "?"} evidence hash mismatch`,
    );
    issues.push(
      ...validateEvidenceSpansForSource(source, `source audit entry ${source.id || "?"}`, {
        sceneIndexes: (Array.isArray(source.usedByScenes) ? source.usedByScenes : []).map((scene) =>
          Number(scene.index),
        ),
      }),
    );
    if (source.url) {
      pushIssue(
        issues,
        String(source.evidenceText || "").includes(source.url),
        `source audit entry ${source.id || "?"} evidence text missing URL`,
      );
    }
    if (packageMetadata.sourceFreshness?.strictCurrent === true) {
      pushIssue(issues, validIsoDate(source.checkedAt), `source audit entry ${source.id || "?"} missing checkedAt`);
    }
  }
  const usedSourceIds = new Set(
    ledgerEntries
      .flatMap((entry) => (Array.isArray(entry.evidenceRefs) ? entry.evidenceRefs : []))
      .map((ref) => String(ref).toUpperCase()),
  );
  for (const id of usedSourceIds) {
    const auditEntry = auditSources.find((source) => String(source.id || "").toUpperCase() === id);
    pushIssue(
      issues,
      Array.isArray(auditEntry?.usedByScenes) && auditEntry.usedByScenes.length > 0,
      `source audit entry ${id} missing scene usage`,
    );
  }
  return issues;
}

function validateUploadStateMachine(packageMetadata = {}) {
  const issues = [];
  const stateMachine = packageMetadata.uploadStateMachine || {};
  const states = Array.isArray(stateMachine.states) ? stateMachine.states : [];
  const stateMap = new Map(states.map((state) => [state.id, state]));

  pushIssue(
    issues,
    stateMachine.contractVersion === requiredManifestContractVersion,
    `upload state machine contractVersion must be ${requiredManifestContractVersion}`,
  );
  pushIssue(issues, validIsoDate(stateMachine.createdAt), "upload state machine createdAt is not a valid ISO date");
  pushIssue(
    issues,
    stateMachine.currentState === "packaged",
    `upload state machine currentState must be packaged before YouTube execution: ${stateMachine.currentState || "missing"}`,
  );
  pushIssue(
    issues,
    stateMachine.publicReleaseAllowed === false,
    "upload state machine publicReleaseAllowed must be false in generated packages",
  );
  for (const stateId of uploadStateOrder) {
    pushIssue(issues, stateMap.has(stateId), `upload state machine missing state ${stateId}`);
  }
  for (const stateId of ["draft", "rendered", "packaged"]) {
    pushIssue(
      issues,
      stateMap.get(stateId)?.status === "complete",
      `upload state machine state ${stateId} must be complete in a downloadable package`,
    );
  }
  for (const stateId of ["private-uploaded", "captioned", "reviewed"]) {
    pushIssue(
      issues,
      stateMap.get(stateId)?.status !== "complete",
      `upload state machine state ${stateId} cannot be complete without real API or human proof`,
    );
  }
  pushIssue(
    issues,
    stateMap.get("public-ready")?.status === "blocked",
    "upload state machine must keep public-ready blocked until human approval",
  );
  pushIssue(
    issues,
    Array.isArray(stateMachine.transitions) && stateMachine.transitions.length >= 6,
    "upload state machine transition list is incomplete",
  );
  pushIssue(
    issues,
    Array.isArray(stateMachine.invariants) &&
      stateMachine.invariants.some((item) => /privacyStatus remains private/i.test(String(item || ""))),
    "upload state machine private-first invariant missing",
  );
  pushIssue(
    issues,
    Array.isArray(stateMachine.invariants) &&
      stateMachine.invariants.some((item) => /publicReleaseAllowed stays false/i.test(String(item || ""))),
    "upload state machine public-release invariant missing",
  );
  return issues;
}

function validateCaptionAlignment(packageMetadata = {}) {
  const issues = [];
  const alignment = packageMetadata.captionAlignment || {};
  const cues = Array.isArray(alignment.cues) ? alignment.cues : [];
  const scriptIntegrity = alignment.scriptIntegrity || {};
  const scriptIntegrityEntries = Array.isArray(scriptIntegrity.entries) ? scriptIntegrity.entries : [];
  const scenes = Array.isArray(packageMetadata.scenes) ? packageMetadata.scenes : [];

  pushIssue(
    issues,
    alignment.contractVersion === requiredManifestContractVersion,
    `caption alignment contractVersion must be ${requiredManifestContractVersion}`,
  );
  pushIssue(issues, validIsoDate(alignment.createdAt), "caption alignment createdAt is not a valid ISO date");
  pushIssue(issues, alignment.cleanRoomOnly === true, "caption alignment must be clean-room only");
  pushIssue(issues, alignment.passed === true, "caption alignment must pass");
  pushIssue(issues, Number(alignment.sceneCount) === scenes.length, "caption alignment sceneCount mismatch");
  pushIssue(
    issues,
    Number(alignment.cueCount) === cues.length && cues.length >= scenes.length,
    "caption alignment cueCount mismatch",
  );
  pushIssue(issues, Number(alignment.maxCueCharacters) > 0, "caption alignment maxCueCharacters missing");
  pushIssue(issues, Number(alignment.longCueCount || 0) === 0, "caption alignment has overlong cues");
  pushIssue(
    issues,
    scriptIntegrity.passed === true && scriptIntegrityEntries.length === scenes.length,
    "caption alignment script integrity proof must pass for every scene",
  );
  for (const [id, value] of Object.entries(alignment.checks || {})) {
    pushIssue(issues, value === true, `caption alignment check ${id} must be true`);
  }
  for (const [index, cue] of cues.entries()) {
    const scene = scenes[Number(cue.sceneIndex) - 1] || {};
    const label = `caption alignment cue ${cue.cueIndex || index + 1}`;
    pushIssue(
      issues,
      Number(cue.sceneIndex) >= 1 && Number(cue.sceneIndex) <= scenes.length,
      `${label} sceneIndex invalid`,
    );
    pushIssue(issues, Number(cue.cueIndex) === index + 1, `${label} cueIndex invalid`);
    pushIssue(issues, Number(cue.end) > Number(cue.start), `${label} timeline invalid`);
    pushIssue(
      issues,
      Number(cue.start) >= Number(scene.start) - 0.001 && Number(cue.end) <= Number(scene.end) + 0.001,
      `${label} is outside its scene bounds`,
    );
    if (index > 0) {
      pushIssue(issues, Number(cue.start) >= Number(cues[index - 1].end) - 0.001, `${label} overlaps previous cue`);
    }
    pushIssue(issues, compactText(cue.text).length > 0, `${label} text missing`);
    pushIssue(issues, cue.textHash === hashText(cue.text || ""), `${label} textHash mismatch`);
    pushIssue(issues, cue.sceneSpeechHash === hashText(scene.speech || ""), `${label} sceneSpeechHash mismatch`);
    pushIssue(issues, Number(cue.characters) === String(cue.text || "").length, `${label} character count mismatch`);
    pushIssue(
      issues,
      Number(cue.characters) <= Number(alignment.maxCueCharacters || 0),
      `${label} exceeds maxCueCharacters`,
    );
  }
  for (const scene of scenes) {
    const expected = compactText(scene.speech || scene.caption || scene.title);
    const actual = compactText(
      cues
        .filter((cue) => Number(cue.sceneIndex) === Number(scene.index))
        .map((cue) => cue.text)
        .join(" "),
    );
    pushIssue(issues, actual === expected, `caption alignment scene ${scene.index || "?"} text does not match speech`);
  }
  for (const entry of scriptIntegrityEntries) {
    const scene = scenes[Number(entry.sceneIndex) - 1] || {};
    const expectedCaption = compactText(scene.speech || scene.caption || scene.title);
    const actualCaption = compactText(
      cues
        .filter((cue) => Number(cue.sceneIndex) === Number(entry.sceneIndex))
        .map((cue) => cue.text)
        .join(" "),
    );
    const label = `caption script integrity scene ${entry.sceneIndex || "?"}`;
    pushIssue(issues, Number(entry.sceneIndex) > 0, `${label} sceneIndex invalid`);
    pushIssue(issues, entry.speechHash === hashText(scene.speech || ""), `${label} speechHash mismatch`);
    pushIssue(issues, entry.expectedCaptionHash === hashText(expectedCaption), `${label} expectedCaptionHash mismatch`);
    pushIssue(issues, entry.cueTextHash === hashText(actualCaption), `${label} cueTextHash mismatch`);
    pushIssue(
      issues,
      entry.expectedCaptionHash === entry.cueTextHash && entry.matched === true,
      `${label} text hash did not match`,
    );
  }
  return issues;
}

function validateVisualTreatmentProof(packageMetadata = {}) {
  const issues = [];
  const proof = packageMetadata.visualTreatmentProof || {};
  const treatments = Array.isArray(proof.treatments) ? proof.treatments : [];
  const scenes = Array.isArray(packageMetadata.scenes) ? packageMetadata.scenes : [];

  pushIssue(
    issues,
    proof.contractVersion === requiredManifestContractVersion,
    `visual treatment proof contractVersion must be ${requiredManifestContractVersion}`,
  );
  pushIssue(issues, validIsoDate(proof.createdAt), "visual treatment proof createdAt is not a valid ISO date");
  pushIssue(issues, proof.cleanRoomOnly === true, "visual treatment proof must be clean-room only");
  pushIssue(issues, proof.passed === true, "visual treatment proof must pass");
  pushIssue(issues, Number(proof.sceneCount) === scenes.length, "visual treatment proof sceneCount mismatch");
  pushIssue(
    issues,
    Number(proof.treatmentCount) === treatments.length && treatments.length === scenes.length,
    "visual treatment proof treatmentCount mismatch",
  );
  pushIssue(
    issues,
    Number(proof.missingTreatmentCount || 0) === 0,
    "visual treatment proof has missing treatment fields",
  );
  pushIssue(
    issues,
    Number(proof.genericTreatmentCount || 0) === 0,
    "visual treatment proof has generic treatment fields",
  );
  pushIssue(
    issues,
    Number(proof.duplicateTreatmentCount || 0) === 0,
    "visual treatment proof has duplicate treatments",
  );
  pushIssue(
    issues,
    Array.isArray(proof.repeatedLayoutPairs) && proof.repeatedLayoutPairs.length === 0,
    "visual treatment proof has adjacent repeated layouts",
  );
  pushIssue(
    issues,
    Array.isArray(proof.duplicateTreatmentPairs) && proof.duplicateTreatmentPairs.length === 0,
    "visual treatment proof has duplicate treatment pairs",
  );
  for (const [id, value] of Object.entries(proof.checks || {})) {
    pushIssue(issues, value === true, `visual treatment proof check ${id} must be true`);
  }
  const nonSourceTreatmentCount = treatments.filter((item) => item.layout !== "sources").length;
  pushIssue(
    issues,
    Number(proof.topicLinkedSceneCount || 0) === nonSourceTreatmentCount,
    "visual treatment proof topic-linked scene count mismatch",
  );
  pushIssue(
    issues,
    Number(proof.sceneLinkedTreatmentCount || 0) === nonSourceTreatmentCount,
    "visual treatment proof scene-linked treatment count mismatch",
  );
  for (const [index, treatment] of treatments.entries()) {
    const scene = scenes[Number(treatment.index) - 1] || {};
    const label = `visual treatment scene ${treatment.index || index + 1}`;
    const sceneSync = visualSceneSync(scene, treatment);
    pushIssue(issues, Number(treatment.index) === index + 1, `${label} index invalid`);
    pushIssue(issues, treatment.layout === scene.layout, `${label} layout does not match metadata scene`);
    pushIssue(
      issues,
      compactText(treatment.title) === compactText(scene.title),
      `${label} title does not match metadata scene`,
    );
    pushIssue(issues, compactText(treatment.visualPrompt).length > 0, `${label} visualPrompt missing`);
    pushIssue(issues, compactText(treatment.motionNotes).length > 0, `${label} motionNotes missing`);
    pushIssue(issues, compactText(treatment.cameraNotes).length > 0, `${label} cameraNotes missing`);
    pushIssue(
      issues,
      /^fnv1a-[0-9a-f]{8}$/i.test(String(treatment.treatmentFingerprint || "")),
      `${label} treatmentFingerprint invalid`,
    );
    pushIssue(
      issues,
      treatment.treatmentFingerprint ===
        hashText(`${treatment.layout}|${treatment.visualPrompt}|${treatment.motionNotes}|${treatment.cameraNotes}`),
      `${label} treatmentFingerprint does not match visual treatment fields`,
    );
    pushIssue(
      issues,
      Array.isArray(treatment.missingFields) && treatment.missingFields.length === 0,
      `${label} has missing treatment fields`,
    );
    pushIssue(
      issues,
      Array.isArray(treatment.genericFlags) && treatment.genericFlags.length === 0,
      `${label} has generic treatment flags`,
    );
    if (treatment.layout !== "sources") {
      pushIssue(issues, treatment.topicLinked === true, `${label} is not linked to scene/topic text`);
      pushIssue(
        issues,
        treatment.sceneLinked === true && sceneSync.linked === true,
        `${label} is not synchronized with scene speech/claim text`,
      );
      pushIssue(
        issues,
        Array.isArray(treatment.matchedSceneAnchorTokens) &&
          treatment.matchedSceneAnchorTokens.length >= sceneSync.requiredMatches,
        `${label} matched scene anchor tokens are incomplete`,
      );
    }
  }
  return issues;
}

function validateRenderProvenance(packageMetadata = {}) {
  const issues = [];
  const provenance = packageMetadata.render?.provenance || {};
  const renderProofProvenance = packageMetadata.renderProof?.render?.provenance || {};
  const serverRuntime = packageMetadata.serverRuntime || {};
  const mode = String(provenance.mode || "");
  const source = String(provenance.source || "");
  const capture = String(provenance.capture || "");
  const recorder = String(provenance.recorder || "");
  const renderer = String(provenance.renderer || "");

  pushIssue(
    issues,
    Boolean(provenance) && typeof provenance === "object" && Object.keys(provenance).length > 0,
    "render provenance missing",
  );
  pushIssue(issues, acceptedRenderProvenanceModes.has(mode), `render provenance mode invalid: ${mode || "missing"}`);
  pushIssue(issues, Boolean(source), "render provenance source missing");
  pushIssue(
    issues,
    JSON.stringify(renderProofProvenance || {}) === JSON.stringify(provenance || {}),
    "render proof provenance does not match metadata.render.provenance",
  );
  if (mode === "browser-mediarecorder") {
    pushIssue(issues, /browser-render-package/i.test(source), "browser render provenance source invalid");
    pushIssue(issues, /html-canvas/i.test(renderer), "browser render provenance renderer must be html-canvas");
    pushIssue(
      issues,
      /canvas\.captureStream/i.test(capture),
      "browser render provenance capture must be canvas.captureStream",
    );
    pushIssue(issues, /MediaRecorder/i.test(recorder), "browser render provenance recorder must be MediaRecorder");
    pushIssue(issues, validServerRuntimeProof(serverRuntime), "browser render server runtime proof missing or invalid");
    pushIssue(
      issues,
      JSON.stringify(provenance.serverRuntime || {}) === JSON.stringify(serverRuntime || {}),
      "browser render provenance server runtime does not match metadata",
    );
  }
  if (mode === "offline-smoke-fixture") {
    pushIssue(
      issues,
      /fixture|offline|smoke/i.test(`${source} ${renderer} ${capture}`),
      "offline smoke render provenance must be clearly labelled as fixture/offline",
    );
  }
  return issues;
}

function validateRenderProof(packageMetadata = {}) {
  const issues = [];
  const proof = packageMetadata.renderProof || {};
  const captionAlignment = packageMetadata.captionAlignment || {};
  const visualTreatmentProof = packageMetadata.visualTreatmentProof || {};
  const sceneProofs = Array.isArray(proof.sceneProofs) ? proof.sceneProofs : [];
  const scenes = Array.isArray(packageMetadata.scenes) ? packageMetadata.scenes : [];
  const visualFrameProof = proof.visualFrameProof || {};
  const sceneVisualFingerprints = Array.isArray(visualFrameProof.sceneVisualFingerprints)
    ? visualFrameProof.sceneVisualFingerprints
    : [];

  pushIssue(
    issues,
    proof.contractVersion === requiredManifestContractVersion,
    `render proof contractVersion must be ${requiredManifestContractVersion}`,
  );
  pushIssue(issues, validIsoDate(proof.createdAt), "render proof createdAt is not a valid ISO date");
  pushIssue(issues, proof.videoFilename === packageMetadata.videoFilename, "render proof videoFilename mismatch");
  pushIssue(
    issues,
    JSON.stringify(proof.render || {}) === JSON.stringify(packageMetadata.render || {}),
    "render proof render block does not match metadata.render",
  );
  pushIssue(
    issues,
    JSON.stringify(proof.tts || {}) === JSON.stringify(packageMetadata.tts || {}),
    "render proof TTS block does not match metadata.tts",
  );
  pushIssue(
    issues,
    JSON.stringify(proof.captionAlignment || {}) === JSON.stringify(captionAlignment || {}),
    "render proof captionAlignment does not match metadata.captionAlignment",
  );
  pushIssue(
    issues,
    JSON.stringify(proof.visualTreatmentProof || {}) === JSON.stringify(visualTreatmentProof || {}),
    "render proof visualTreatmentProof does not match metadata.visualTreatmentProof",
  );
  pushIssue(
    issues,
    JSON.stringify(proof.visualFrameProof || {}) === JSON.stringify(packageMetadata.render?.visualFrameProof || {}),
    "render proof visualFrameProof does not match metadata.render.visualFrameProof",
  );
  pushIssue(
    issues,
    sceneProofs.length === scenes.length && scenes.length > 0,
    `render proof sceneProofs ${sceneProofs.length}/${scenes.length}`,
  );
  for (const scene of sceneProofs) {
    const metadataScene = scenes[Number(scene.index) - 1] || {};
    const expectedRenderDuration = Number(packageMetadata.render?.sceneDurations?.[Number(scene.index) - 1]);
    const expectedTtsDuration = Number(packageMetadata.tts?.sceneAudioDurations?.[Number(scene.index) - 1]);
    pushIssue(issues, Number(scene.index) > 0, "render proof scene missing index");
    pushIssue(
      issues,
      numberClose(scene.start, metadataScene.start) && numberClose(scene.end, metadataScene.end),
      `render proof scene ${scene.index || "?"} timeline does not match metadata`,
    );
    pushIssue(
      issues,
      compactText(scene.speech) === compactText(metadataScene.speech),
      `render proof scene ${scene.index || "?"} speech does not match metadata`,
    );
    pushIssue(
      issues,
      scene.speechHash === hashText(metadataScene.speech || ""),
      `render proof scene ${scene.index || "?"} speechHash does not match metadata`,
    );
    pushIssue(
      issues,
      numberClose(scene.renderDuration, expectedRenderDuration),
      `render proof scene ${scene.index || "?"} renderDuration does not match metadata.render.sceneDurations`,
    );
    pushIssue(
      issues,
      numberClose(scene.ttsDuration, expectedTtsDuration),
      `render proof scene ${scene.index || "?"} ttsDuration does not match metadata.tts.sceneAudioDurations`,
    );
    pushIssue(
      issues,
      scene.audioFitsRender === true && Number(scene.ttsDuration) <= Number(scene.renderDuration) + 0.05,
      `render proof scene ${scene.index || "?"} TTS duration exceeds render duration`,
    );
  }
  const checks = proof.checks || {};
  for (const [id, value] of Object.entries(checks)) {
    pushIssue(issues, value === true, `render proof check ${id} must be true`);
  }
  pushIssue(issues, checks.renderPassed === true, "render proof renderPassed check missing");
  pushIssue(issues, checks.everySceneAudioFitsRender === true, "render proof everySceneAudioFitsRender check missing");
  pushIssue(issues, checks.captionAlignmentPassed === true, "render proof captionAlignmentPassed check missing");
  pushIssue(issues, checks.visualTreatmentPassed === true, "render proof visualTreatmentPassed check missing");
  pushIssue(issues, checks.visualFrameProofPassed === true, "render proof visualFrameProofPassed check missing");
  pushIssue(
    issues,
    visualFrameProof.captureSource === "browser-canvas-final-frame-grid",
    "render proof visualFrameProof captureSource missing",
  );
  pushIssue(
    issues,
    Number(visualFrameProof.expectedSceneCount) === scenes.length,
    "render proof visualFrameProof expectedSceneCount mismatch",
  );
  pushIssue(
    issues,
    Number(visualFrameProof.sampleCount) === scenes.length && sceneVisualFingerprints.length === scenes.length,
    "render proof visualFrameProof must include one frame sample per scene",
  );
  pushIssue(
    issues,
    Number(visualFrameProof.nonBlankFrameCount) === scenes.length && Number(visualFrameProof.blankFrameCount) === 0,
    "render proof visualFrameProof has blank frame samples",
  );
  pushIssue(
    issues,
    Number(visualFrameProof.uniqueFrameFingerprintCount) >= Math.min(scenes.length, 3),
    "render proof visualFrameProof scene frames are not diverse enough",
  );
  pushIssue(
    issues,
    Array.isArray(visualFrameProof.repeatedFramePairs) && visualFrameProof.repeatedFramePairs.length === 0,
    "render proof visualFrameProof has repeated frame samples",
  );
  pushIssue(issues, visualFrameProof.passed === true, "render proof visualFrameProof did not pass");
  for (const sample of sceneVisualFingerprints) {
    const label = `render proof visualFrameProof scene ${sample.index || "?"}`;
    pushIssue(issues, Number(sample.index) > 0, `${label} missing index`);
    pushIssue(issues, /^fnv1a-[0-9a-f]{8}$/i.test(String(sample.fingerprint || "")), `${label} fingerprint invalid`);
    pushIssue(issues, sample.blank !== true, `${label} is blank`);
    pushIssue(issues, Number(sample.samplePoints) >= 100, `${label} samplePoints too low`);
    pushIssue(issues, Number(sample.uniqueColorBuckets) >= 8, `${label} color diversity too low`);
    pushIssue(issues, Number(sample.luminanceRange) >= 18, `${label} luminance range too low`);
  }
  return issues;
}

function validateObjectiveAudit(packageMetadata = {}) {
  const issues = [];
  const audit = packageMetadata.objectiveAudit || {};
  const requirements = Array.isArray(audit.requirements) ? audit.requirements : [];
  const requirementMap = new Map(requirements.map((item) => [item.id, item]));
  const scenes = Array.isArray(packageMetadata.scenes) ? packageMetadata.scenes : [];
  const sources = Array.isArray(packageMetadata.sources) ? packageMetadata.sources : [];
  const entries = Array.isArray(packageMetadata.claimLedger?.entries) ? packageMetadata.claimLedger.entries : [];
  const captionAlignment = packageMetadata.captionAlignment || {};
  const visualTreatmentProof = packageMetadata.visualTreatmentProof || {};
  const captionAlignmentPassed =
    captionAlignment.passed === true &&
    Number(captionAlignment.sceneCount || 0) === scenes.length &&
    Number(captionAlignment.cueCount || 0) >= scenes.length &&
    Number(captionAlignment.longCueCount || 0) === 0;
  const visualTreatmentPassed =
    visualTreatmentProof.passed === true &&
    Number(visualTreatmentProof.sceneCount || 0) === scenes.length &&
    Number(visualTreatmentProof.treatmentCount || 0) === scenes.length &&
    Number(visualTreatmentProof.missingTreatmentCount || 0) === 0 &&
    Number(visualTreatmentProof.genericTreatmentCount || 0) === 0 &&
    Number(visualTreatmentProof.duplicateTreatmentCount || 0) === 0 &&
    Number(visualTreatmentProof.sceneLinkedTreatmentCount || 0) ===
      (visualTreatmentProof.treatments || []).filter((treatment) => treatment.layout !== "sources").length;
  const sourceBackedClaimLedgerPassed =
    !sources.length ||
    scenes.every((scene, index) => {
      if (!sourceBackedSceneRequiresEvidence(scene, sources.length)) return true;
      const entry = entries.find((item) => Number(item.index) === index + 1);
      const refs = normalizeRefs(entry?.evidenceRefs);
      const mappedSources = Array.isArray(entry?.sources) ? entry.sources : [];
      return (
        refs.length > 0 &&
        mappedSources.length === refs.length &&
        mappedSources.every(
          (source) =>
            sourceEvidenceText(source).length >= 20 &&
            Array.isArray(source.evidenceSpans) &&
            source.evidenceSpans.length > 0,
        ) &&
        hasSourceKeywordSupport(entry || scene, mappedSources)
      );
    });
  const requiredIds = [
    "clean_room_fusion",
    "topic_to_ai_manifest",
    "source_accuracy",
    "script_caption_claim_sync",
    "tts_integrity",
    "visual_render_integrity",
    "provider_decision_audit",
    "format_packaging_feedback",
    "upload_package",
    "private_youtube_upload",
    "public_release_control",
  ];

  pushIssue(
    issues,
    audit.contractVersion === requiredManifestContractVersion,
    `objective audit contractVersion must be ${requiredManifestContractVersion}`,
  );
  pushIssue(issues, validIsoDate(audit.createdAt), "objective audit createdAt is not a valid ISO date");
  pushIssue(
    issues,
    audit.complete !== true,
    "objective audit cannot mark the full goal complete before real upload proof",
  );
  pushIssue(issues, requirements.length >= requiredIds.length, "objective audit requirement list is incomplete");
  for (const id of requiredIds) {
    pushIssue(issues, requirementMap.has(id), `objective audit missing requirement ${id}`);
  }
  for (const item of requirements) {
    pushIssue(
      issues,
      ["passed", "pending", "missing"].includes(item.status),
      `objective audit ${item.id || "?"} status invalid`,
    );
    pushIssue(issues, Boolean(item.evidence), `objective audit ${item.id || "?"} evidence missing`);
  }
  pushIssue(
    issues,
    requirementMap.get("clean_room_fusion")?.status === "passed",
    "objective audit clean_room_fusion must pass in generated package",
  );
  pushIssue(
    issues,
    requirementMap.get("topic_to_ai_manifest")?.status === "passed",
    "objective audit topic_to_ai_manifest must pass in generated package",
  );
  pushIssue(
    issues,
    requirementMap.get("source_accuracy")?.status === "passed",
    "objective audit source_accuracy must pass in generated package",
  );
  pushIssue(
    issues,
    requirementMap.get("script_caption_claim_sync")?.status === "passed" &&
      captionAlignmentPassed &&
      sourceBackedClaimLedgerPassed,
    "objective audit script_caption_claim_sync must pass only with caption alignment proof",
  );
  pushIssue(
    issues,
    requirementMap.get("tts_integrity")?.status === "passed",
    "objective audit tts_integrity must pass in generated package",
  );
  pushIssue(
    issues,
    requirementMap.get("visual_render_integrity")?.status === "passed" && visualTreatmentPassed,
    "objective audit visual_render_integrity must pass only with visual treatment proof",
  );
  pushIssue(
    issues,
    requirementMap.get("provider_decision_audit")?.status === "passed" &&
      packageMetadata.decisionAudit?.checks?.scorecardComplete === true &&
      packageMetadata.decisionAudit?.checks?.alternativesLogged === true &&
      packageMetadata.decisionAudit?.checks?.fallbacksReviewOnly === true,
    "objective audit provider_decision_audit must pass with decision audit proof",
  );
  pushIssue(
    issues,
    requirementMap.get("format_packaging_feedback")?.status === "passed" &&
      packageMetadata.decisionAudit?.checks?.scorecardComplete === true &&
      packageMetadata.decisionAudit?.checks?.fallbacksReviewOnly === true,
    "objective audit format_packaging_feedback must pass with decision audit proof",
  );
  pushIssue(
    issues,
    requirementMap.get("upload_package")?.status === "pending",
    "objective audit upload_package must remain pending until external file verification",
  );
  pushIssue(
    issues,
    requirementMap.get("private_youtube_upload")?.status !== "passed",
    "objective audit private_youtube_upload cannot pass before real YouTube receipt",
  );
  pushIssue(
    issues,
    requirementMap.get("public_release_control")?.status !== "passed",
    "objective audit public_release_control cannot pass before real YouTube receipt",
  );
  pushIssue(
    issues,
    Number(audit.passedCount) === requirements.filter((item) => item.status === "passed").length,
    "objective audit passedCount mismatch",
  );
  pushIssue(
    issues,
    Number(audit.pendingCount) === requirements.filter((item) => item.status === "pending").length,
    "objective audit pendingCount mismatch",
  );
  pushIssue(
    issues,
    Number(audit.missingCount) === requirements.filter((item) => item.status === "missing").length,
    "objective audit missingCount mismatch",
  );
  return issues;
}

function validateDecisionAudit(packageMetadata = {}) {
  const issues = [];
  const audit = packageMetadata.decisionAudit || {};
  const choices = Array.isArray(audit.choices) ? audit.choices : [];
  const choiceMap = new Map(choices.map((choice) => [choice.id, choice]));
  const scoreDimensions = Array.isArray(audit.scoreDimensions) ? audit.scoreDimensions : [];
  const expectedChoiceIds = [
    "format",
    "style-mode",
    "source-set",
    "manifest-route",
    "visual-grammar",
    "asset-strategy",
    "tts-provider",
    "caption-aligner",
    "render-path",
    "upload-path",
  ];
  const dimensionWeightTotal =
    Math.round(scoreDimensions.reduce((sum, item) => sum + Number(item.weight || 0), 0) * 100) / 100;

  pushIssue(
    issues,
    audit.contractVersion === requiredManifestContractVersion,
    `decision audit contractVersion must be ${requiredManifestContractVersion}`,
  );
  pushIssue(issues, validIsoDate(audit.createdAt), "decision audit createdAt is not a valid ISO date");
  pushIssue(
    issues,
    audit.filename === packageMetadata.decisionAuditFilename,
    "decision audit filename does not match metadata.decisionAuditFilename",
  );
  pushIssue(issues, audit.cleanRoomOnly === true, "decision audit must be clean-room only");
  pushIssue(issues, audit.reviewOnlyFallbacks === true, "decision audit fallbacks must be review-only");
  pushIssue(issues, audit.format === packageMetadata.render?.format, "decision audit format mismatch");
  pushIssue(
    issues,
    audit.orchestrator?.cleanRoomOnly === true && audit.orchestrator?.decisionTrailRequired === true,
    "decision audit must include the clean-room orchestrator decision trail",
  );
  pushIssue(
    issues,
    audit.orchestrator?.alternativesRequired === true,
    "decision audit orchestrator must require alternatives",
  );
  pushIssue(
    issues,
    Number(audit.orchestrator?.minimumAcceptedScore || 0) >= 82,
    "decision audit minimum accepted score is too low",
  );
  pushIssue(
    issues,
    /review-only/i.test(String(audit.orchestrator?.fallbackPolicy || "")),
    "decision audit fallback policy must keep fallbacks review-only",
  );
  pushIssue(issues, scoreDimensions.length >= 7, "decision audit scoreDimensions are incomplete");
  pushIssue(
    issues,
    Number(audit.dimensionWeightTotal || 0) === 100 && dimensionWeightTotal === 100,
    "decision audit score dimension weights must total 100",
  );
  for (const id of expectedChoiceIds) {
    pushIssue(issues, choiceMap.has(id), `decision audit missing choice ${id}`);
  }
  for (const choice of choices) {
    const label = `decision audit choice ${choice.id || "?"}`;
    pushIssue(issues, Boolean(String(choice.selected || "").trim()), `${label} selected value missing`);
    pushIssue(
      issues,
      Array.isArray(choice.alternatives) && choice.alternatives.length > 0,
      `${label} alternatives missing`,
    );
    pushIssue(
      issues,
      Number(choice.score) >= 0 && Number(choice.score) <= 100,
      `${label} score must be between 0 and 100`,
    );
    pushIssue(issues, Boolean(String(choice.costEstimate || "").trim()), `${label} costEstimate missing`);
    pushIssue(issues, Boolean(String(choice.confidence || "").trim()), `${label} confidence missing`);
    pushIssue(issues, Boolean(String(choice.reason || "").trim()), `${label} reason missing`);
    pushIssue(issues, Boolean(String(choice.proofArtifact || "").trim()), `${label} proofArtifact missing`);
  }
  pushIssue(
    issues,
    choiceMap.get("format")?.selected === packageMetadata.render?.format,
    "decision audit format choice does not match render format",
  );
  pushIssue(
    issues,
    String(choiceMap.get("tts-provider")?.selected || "").includes(String(packageMetadata.tts?.voice || "")),
    "decision audit TTS choice does not match package voice",
  );
  pushIssue(
    issues,
    choiceMap.get("render-path")?.selected === packageMetadata.render?.provenance?.mode,
    "decision audit render path does not match render provenance",
  );
  pushIssue(
    issues,
    packageMetadata.youtube?.privacyStatus === "private" && audit.checks?.uploadRemainsPrivate === true,
    "decision audit must preserve private YouTube upload",
  );
  pushIssue(
    issues,
    audit.checks?.firstPartyOnly === true &&
      audit.checks?.scorecardComplete === true &&
      audit.checks?.alternativesLogged === true &&
      audit.checks?.fallbacksReviewOnly === true,
    "decision audit scorecard checks must pass",
  );
  pushIssue(
    issues,
    audit.checks?.sourceTruthProtected === true &&
      audit.checks?.renderPathMeasured === true &&
      audit.checks?.ttsMeasured === true &&
      audit.checks?.visualPolicyPresent === true,
    "decision audit production proof checks must pass",
  );
  pushIssue(
    issues,
    audit.orchestrator?.assetStrategy?.defaultRenderer === "first-party HTML/CSS/canvas scenes",
    "decision audit asset strategy must use the first-party renderer",
  );
  pushIssue(
    issues,
    Array.isArray(audit.rejectedFallbacks) &&
      audit.rejectedFallbacks.some((item) => item.id === "third-party-repo-import") &&
      audit.rejectedFallbacks.some((item) => item.id === "public-auto-upload"),
    "decision audit rejected fallback list is incomplete",
  );
  return issues;
}

function validatePerformanceFeedback(packageMetadata = {}) {
  const issues = [];
  const feedback = packageMetadata.performanceFeedback || {};
  const sceneCount = Array.isArray(packageMetadata.scenes) ? packageMetadata.scenes.length : 0;

  pushIssue(
    issues,
    feedback.contractVersion === requiredManifestContractVersion,
    `performance feedback contractVersion must be ${requiredManifestContractVersion}`,
  );
  pushIssue(issues, validIsoDate(feedback.createdAt), "performance feedback createdAt is not a valid ISO date");
  pushIssue(
    issues,
    feedback.filename === packageMetadata.performanceFeedbackFilename,
    "performance feedback filename does not match metadata.performanceFeedbackFilename",
  );
  pushIssue(issues, feedback.cleanRoomOnly === true, "performance feedback must be clean-room only");
  pushIssue(issues, feedback.advisoryOnly === true, "performance feedback must be advisory-only");
  pushIssue(
    issues,
    feedback.state === "awaiting-private-upload-and-public-metrics",
    "performance feedback state invalid",
  );
  pushIssue(issues, feedback.format === packageMetadata.render?.format, "performance feedback format mismatch");
  pushIssue(issues, feedback.baseline?.sceneCount === sceneCount, "performance feedback baseline sceneCount mismatch");
  pushIssue(
    issues,
    numberClose(feedback.baseline?.durationSeconds, packageMetadata.render?.durationSeconds, 0.05),
    "performance feedback baseline durationSeconds mismatch",
  );
  pushIssue(
    issues,
    Number(feedback.baseline?.sourceCount) ===
      (Array.isArray(packageMetadata.sources) ? packageMetadata.sources.length : 0),
    "performance feedback baseline sourceCount mismatch",
  );
  pushIssue(
    issues,
    feedback.checks?.firstPartyOnly === true && feedback.checks?.sourceAccuracyProtected === true,
    "performance feedback must protect first-party source accuracy",
  );
  pushIssue(
    issues,
    feedback.checks?.privateFirstUploadStillRequired === true,
    "performance feedback must preserve private-first upload requirement",
  );
  pushIssue(
    issues,
    Array.isArray(feedback.nextRunQueueCandidate?.privateReviewCandidates?.titleVariants) &&
      feedback.nextRunQueueCandidate.privateReviewCandidates.titleVariants.length >= 3,
    "performance feedback must preserve title private-review candidates",
  );
  pushIssue(
    issues,
    Array.isArray(feedback.nextRunQueueCandidate?.privateReviewCandidates?.thumbnailVariants) &&
      feedback.nextRunQueueCandidate.privateReviewCandidates.thumbnailVariants.length >= 3,
    "performance feedback must preserve thumbnail private-review candidates",
  );
  pushIssue(
    issues,
    feedback.checks?.publicMetricsAbsent === true && feedback.nextRunQueueCandidate?.status === "awaiting-real-metrics",
    "performance feedback cannot claim public metrics before upload/analytics proof",
  );
  pushIssue(
    issues,
    Array.isArray(feedback.metricSchema?.youtubeAnalytics) &&
      feedback.metricSchema.youtubeAnalytics.includes("audienceRetention"),
    "performance feedback metric schema must include audienceRetention",
  );
  pushIssue(
    issues,
    Array.isArray(feedback.guardrails) && feedback.guardrails.some((item) => /source accuracy/i.test(item)),
    "performance feedback guardrails must preserve source accuracy",
  );
  pushIssue(
    issues,
    Array.isArray(feedback.repairActions) && feedback.repairActions.length >= 3,
    "performance feedback repairActions are incomplete",
  );
  pushIssue(
    issues,
    Array.isArray(feedback.retentionHypotheses) &&
      feedback.retentionHypotheses.length >= Math.min(sceneCount, 3) &&
      feedback.retentionHypotheses.every((item) => Number(item.sceneIndex) > 0 && item.ifDropDetected),
    "performance feedback retention hypotheses are incomplete",
  );
  return issues;
}

function validateUploadPackageMetadata(packageMetadata = {}) {
  const issues = [];
  const timeline = Array.isArray(packageMetadata.scenes)
    ? packageMetadata.scenes.map((scene) => ({
        start: scene.start,
        end: scene.end,
        text: scene.speech || scene.caption || scene.title,
      }))
    : [];
  const sceneCount = Array.isArray(packageMetadata.scenes) ? packageMetadata.scenes.length : 0;
  const youtubePackaging = packageMetadata.youtubePackaging || {};
  pushIssue(
    issues,
    packageMetadata.manifestContractVersion === requiredManifestContractVersion,
    `manifestContractVersion must be ${requiredManifestContractVersion}`,
  );
  for (const scene of Array.isArray(packageMetadata.scenes) ? packageMetadata.scenes : []) {
    const label = `scene ${scene.index || "?"}`;
    if (!String(scene.visualPrompt || "").trim()) issues.push(`${label} visualPrompt missing`);
    if (!String(scene.motionNotes || "").trim()) issues.push(`${label} motionNotes missing`);
    if (!String(scene.cameraNotes || "").trim()) issues.push(`${label} cameraNotes missing`);
  }
  issues.push(...productionSystemTextIssues(packageMetadata));
  issues.push(...maliciousInstructionTextIssues(packageMetadata));

  pushIssue(issues, validIsoDate(packageMetadata.createdAt), "createdAt is not a valid ISO date");
  pushIssue(issues, /\.webm$/i.test(packageMetadata.videoFilename || ""), "videoFilename must end with .webm");
  pushIssue(issues, /-metadata\.json$/i.test(packageMetadata.metadataFilename || ""), "metadataFilename invalid");
  pushIssue(
    issues,
    /-description\.txt$/i.test(packageMetadata.descriptionFilename || ""),
    "descriptionFilename invalid",
  );
  pushIssue(
    issues,
    /-youtube-upload-request\.json$/i.test(packageMetadata.uploadRequestFilename || ""),
    "uploadRequestFilename invalid",
  );
  pushIssue(
    issues,
    /-generation-proof\.json$/i.test(packageMetadata.generationProofFilename || ""),
    "generationProofFilename invalid",
  );
  pushIssue(
    issues,
    /-upload-state\.json$/i.test(packageMetadata.uploadStateFilename || ""),
    "uploadStateFilename invalid",
  );
  pushIssue(
    issues,
    /-render-proof\.json$/i.test(packageMetadata.renderProofFilename || ""),
    "renderProofFilename invalid",
  );
  pushIssue(
    issues,
    /-visual-treatment\.json$/i.test(packageMetadata.visualTreatmentFilename || ""),
    "visualTreatmentFilename invalid",
  );
  pushIssue(
    issues,
    /-decision-audit\.json$/i.test(packageMetadata.decisionAuditFilename || ""),
    "decisionAuditFilename invalid",
  );
  pushIssue(
    issues,
    /-performance-feedback\.json$/i.test(packageMetadata.performanceFeedbackFilename || ""),
    "performanceFeedbackFilename invalid",
  );
  pushIssue(
    issues,
    /-objective-audit\.json$/i.test(packageMetadata.objectiveAuditFilename || ""),
    "objectiveAuditFilename invalid",
  );
  pushIssue(
    issues,
    /-proof-bundle\.json$/i.test(packageMetadata.proofBundleFilename || ""),
    "proofBundleFilename invalid",
  );
  issues.push(...validateThumbnail(packageMetadata));
  issues.push(...validateSourceFreshness(packageMetadata));
  issues.push(...validateGenerationProof(packageMetadata));
  issues.push(...validateClaimLedger(packageMetadata));
  issues.push(...validateSourceAudit(packageMetadata));
  issues.push(...validateUploadStateMachine(packageMetadata));
  issues.push(...validateCaptionAlignment(packageMetadata));
  issues.push(...validateVisualTreatmentProof(packageMetadata));
  issues.push(...validateRenderProvenance(packageMetadata));
  issues.push(...validateRenderProof(packageMetadata));
  issues.push(...validateDecisionAudit(packageMetadata));
  issues.push(...validatePerformanceFeedback(packageMetadata));
  issues.push(...validateObjectiveAudit(packageMetadata));
  pushIssue(
    issues,
    youtubePackaging.cleanRoomOnly === true &&
      Array.isArray(youtubePackaging.titleVariants) &&
      youtubePackaging.titleVariants.length >= 3,
    "youtubePackaging must include clean-room title variants",
  );
  pushIssue(
    issues,
    Array.isArray(youtubePackaging.thumbnailVariants) && youtubePackaging.thumbnailVariants.length >= 3,
    "youtubePackaging must include thumbnail variants",
  );
  pushIssue(
    issues,
    Array.isArray(youtubePackaging.descriptionHooks) && youtubePackaging.descriptionHooks.length >= 2,
    "youtubePackaging must include description hooks",
  );
  pushIssue(issues, /\.vtt$/i.test(packageMetadata.captions?.vtt || ""), "VTT caption filename invalid");
  pushIssue(issues, /\.srt$/i.test(packageMetadata.captions?.srt || ""), "SRT caption filename invalid");
  issues.push(
    ...validateYouTubeMetadata(packageMetadata.youtube || {}, timeline, packageMetadata.render || {}, sceneCount),
  );
  issues.push(...validateUploadRequestPlan(packageMetadata.youtubeDataApi || {}, packageMetadata.youtube || {}));
  pushIssue(
    issues,
    packageMetadata.youtubeDataApi?.videosInsert?.media?.filename === packageMetadata.videoFilename,
    "videos.insert media filename does not match videoFilename",
  );
  pushIssue(
    issues,
    packageMetadata.youtubeDataApi?.captionsInsert?.[0]?.media?.filename === packageMetadata.captions?.vtt,
    "captions.insert media filename does not match VTT sidecar",
  );
  pushIssue(
    issues,
    packageMetadata.youtubeDataApi?.thumbnailsSet?.media?.filename === packageMetadata.thumbnailFilename,
    "thumbnails.set media filename does not match thumbnail sidecar",
  );
  pushIssue(issues, packageMetadata.tts?.sceneAudioCount === sceneCount, "TTS scene audio count does not match scenes");
  const audioDurations = Array.isArray(packageMetadata.tts?.sceneAudioDurations)
    ? packageMetadata.tts.sceneAudioDurations
    : [];
  const sceneAudioProofs = Array.isArray(packageMetadata.tts?.sceneAudioProofs)
    ? packageMetadata.tts.sceneAudioProofs
    : [];
  const audioProofSummary = packageMetadata.tts?.audioProofSummary || {};
  const renderDurations = Array.isArray(packageMetadata.render?.sceneDurations)
    ? packageMetadata.render.sceneDurations
    : [];
  const proofIndexes = sceneAudioProofs.map((proof) => Number(proof.index)).filter((index) => Number.isFinite(index));
  const expectedIndexes = Array.from({ length: sceneCount }, (_, index) => index + 1);
  const duplicateProofIndexes = proofIndexes.filter((index, itemIndex) => proofIndexes.indexOf(index) !== itemIndex);
  const proofFingerprintOwners = new Map();
  const recomputedRepeatedAudioPairs = [];
  for (const proof of sceneAudioProofs) {
    const fingerprint = String(proof.audioFingerprint || "");
    if (!fingerprint) continue;
    if (proofFingerprintOwners.has(fingerprint)) {
      recomputedRepeatedAudioPairs.push([proofFingerprintOwners.get(fingerprint), proof.index]);
    } else {
      proofFingerprintOwners.set(fingerprint, proof.index);
    }
  }
  const recomputedNonSilentAudioCount = sceneAudioProofs.filter((proof) => proof.silent !== true).length;
  const recomputedSilentAudioCount = sceneAudioProofs.length - recomputedNonSilentAudioCount;
  pushIssue(issues, audioDurations.length === sceneCount, "TTS sceneAudioDurations count does not match scenes");
  pushIssue(issues, sceneAudioProofs.length === sceneCount, "TTS sceneAudioProofs count does not match scenes");
  pushIssue(
    issues,
    duplicateProofIndexes.length === 0 && expectedIndexes.every((index) => proofIndexes.includes(index)),
    "TTS sceneAudioProof indexes do not cover every scene exactly once",
  );
  pushIssue(
    issues,
    audioProofSummary.proofVersion === requiredTtsAudioProofVersion,
    `TTS audioProofSummary proofVersion must be ${requiredTtsAudioProofVersion}`,
  );
  pushIssue(
    issues,
    audioProofSummary.captureSource === "tts-response-decode",
    "TTS audioProofSummary captureSource missing",
  );
  pushIssue(
    issues,
    audioProofSummary.durationSource === "decoded-audio-buffer",
    "TTS audioProofSummary durationSource missing",
  );
  pushIssue(issues, audioProofSummary.passed === true, "TTS audioProofSummary did not pass");
  pushIssue(
    issues,
    Number(audioProofSummary.expectedSceneCount) === sceneCount &&
      Number(audioProofSummary.sceneAudioProofCount) === sceneCount,
    "TTS audioProofSummary count does not match scenes",
  );
  pushIssue(
    issues,
    Number(audioProofSummary.nonSilentAudioCount) === sceneCount && Number(audioProofSummary.silentAudioCount) === 0,
    "TTS audioProofSummary has silent audio",
  );
  pushIssue(
    issues,
    Number(audioProofSummary.nonSilentAudioCount) === recomputedNonSilentAudioCount &&
      Number(audioProofSummary.silentAudioCount) === recomputedSilentAudioCount,
    "TTS audioProofSummary silence counts do not match scene audio proofs",
  );
  pushIssue(
    issues,
    Number(audioProofSummary.uniqueAudioFingerprintCount) >= Math.min(sceneCount, 3),
    "TTS audioProofSummary scene audio is not diverse enough",
  );
  pushIssue(
    issues,
    Number(audioProofSummary.uniqueAudioFingerprintCount) === proofFingerprintOwners.size,
    "TTS audioProofSummary unique fingerprint count does not match scene audio proofs",
  );
  pushIssue(
    issues,
    Array.isArray(audioProofSummary.repeatedAudioPairs) && audioProofSummary.repeatedAudioPairs.length === 0,
    "TTS audioProofSummary has repeated audio pairs",
  );
  pushIssue(issues, recomputedRepeatedAudioPairs.length === 0, "TTS scene audio proofs contain repeated audio pairs");
  pushIssue(issues, audioProofSummary.scriptIntegrityPassed === true, "TTS script integrity summary did not pass");
  pushIssue(issues, audioProofSummary.nonRepeatedAudioPassed === true, "TTS non-repeated audio summary did not pass");
  pushIssue(issues, audioProofSummary.decodeFormatPassed === true, "TTS decode format summary did not pass");
  pushIssue(issues, audioProofSummary.byteHashPassed === true, "TTS byte hash summary did not pass");
  for (const [index, duration] of audioDurations.entries()) {
    pushIssue(issues, Number(duration) > 0, `TTS scene audio duration ${index + 1} invalid`);
    if (Number(renderDurations[index]) > 0) {
      pushIssue(
        issues,
        Number(duration) <= Number(renderDurations[index]) + 0.05,
        `TTS scene audio duration ${index + 1} exceeds render duration`,
      );
    }
  }
  for (const proof of sceneAudioProofs) {
    const scene = packageMetadata.scenes?.[Number(proof.index) - 1] || {};
    const duration = Number(audioDurations[Number(proof.index) - 1]);
    const label = `TTS scene audio proof ${proof.index || "?"}`;
    const mimeType = String(proof.mimeType || "").toLowerCase();
    pushIssue(issues, Number(proof.index) > 0, `${label} missing index`);
    pushIssue(issues, proof.proofVersion === requiredTtsAudioProofVersion, `${label} proofVersion mismatch`);
    pushIssue(issues, proof.provider === packageMetadata.tts?.provider, `${label} provider mismatch`);
    pushIssue(issues, proof.voice === packageMetadata.tts?.voice, `${label} voice mismatch`);
    pushIssue(issues, numberClose(proof.rate, packageMetadata.tts?.rate, 0.001), `${label} rate mismatch`);
    pushIssue(issues, String(proof.model || "").trim().length > 0, `${label} model missing`);
    pushIssue(issues, String(proof.route || "").trim().length > 0, `${label} route missing`);
    pushIssue(
      issues,
      /^audio\/(?:wav|wave|x-wav|mpeg|mp3|mp4|aac|webm|ogg)(?:[;\s]|$)/i.test(mimeType),
      `${label} mimeType invalid`,
    );
    pushIssue(issues, proof.decodeSource === "web-audio-decodeAudioData", `${label} decodeSource missing`);
    pushIssue(issues, proof.durationSource === "decoded-audio-buffer", `${label} durationSource missing`);
    pushIssue(
      issues,
      proof.inputHash === hashText(scene.speech || ""),
      `${label} inputHash does not match scene speech`,
    );
    pushIssue(
      issues,
      proof.scriptHash === hashText(scene.speech || "") && proof.scriptHash === proof.inputHash,
      `${label} scriptHash does not match scene speech`,
    );
    pushIssue(
      issues,
      Number(proof.inputCharacters) === String(scene.speech || "").length,
      `${label} inputCharacters does not match scene speech`,
    );
    for (const field of ["instructionsHash", "requestHash", "audioByteHash", "audioFingerprint"]) {
      pushIssue(issues, /^fnv1a-[0-9a-f]{8}$/i.test(String(proof[field] || "")), `${label} ${field} invalid`);
    }
    pushIssue(issues, Number(proof.byteLength) >= 1000, `${label} byteLength too small`);
    pushIssue(issues, Number(proof.bufferDurationSeconds) > 0, `${label} bufferDurationSeconds missing`);
    pushIssue(issues, Number(proof.samplePoints) >= 256, `${label} samplePoints too low`);
    pushIssue(issues, proof.silent !== true, `${label} is silent`);
    pushIssue(
      issues,
      Number(proof.peakAmplitude) >= 0.004 && Number(proof.rmsAmplitude) >= 0.0005,
      `${label} amplitude too low`,
    );
    pushIssue(issues, Number(proof.channels) > 0 && Number(proof.sampleRate) > 0, `${label} decoded format missing`);
    pushIssue(
      issues,
      numberClose(proof.playbackDurationSeconds, duration, 0.05),
      `${label} playbackDurationSeconds does not match sceneAudioDurations`,
    );
    pushIssue(
      issues,
      numberClose(
        Number(proof.playbackDurationSeconds),
        Number(proof.bufferDurationSeconds) / Number(proof.rate || 1),
        0.05,
      ),
      `${label} playbackDurationSeconds does not match decoded buffer duration and rate`,
    );
  }
  return [...new Set(issues)];
}

export {
  requiredManifestContractVersion,
  requiredTtsAudioProofVersion,
  validateClaimLedger,
  validateGenerationProof,
  validateSourceAudit,
  validateUploadStateMachine,
  validateCaptionAlignment,
  validateVisualTreatmentProof,
  validateRenderProvenance,
  validateRenderProof,
  validateDecisionAudit,
  validatePerformanceFeedback,
  validateObjectiveAudit,
  validateSourceFreshness,
  claimNeedsEvidence,
  evidenceTokensForClaim,
  missingEvidenceTokensForClaim,
  missingEvidenceSpanTokensForClaim,
  sourceEvidenceText,
  sourceEvidenceSpanText,
  validateUploadPackageMetadata,
  validateUploadRequestPlan,
  validateThumbnail,
  validateYouTubeMetadata,
  youtubeTagsLength,
};
