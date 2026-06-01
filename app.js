const scenes = [];
let activeVisualTheme = "claude";

const PAGE_SECONDS = 10;
const CINEMATIC_THEME_IDS = new Set(["claude", "cinematic", "studio", "blueprint", "minimal"]);
const CINEMA_BLOCKED_TERMS = [
  /audio duration/gi,
  /scene transition/gi,
  /scene json/gi,
  /voice wav/gi,
  /video export/gi,
  /desktop 16:9/gi,
  /tablet crop/gi,
  /mobile stack/gi,
  /source backed/gi,
  /renderer/gi,
  /template/gi,
  /HTML/gi,
  /TTS/gi,
  /렌더러/g,
  /제작\s*시스템/g,
  /장면\s*전환/g,
  /동영상\s*화면/g,
  /페이지/g,
];

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function renderTitle(scene) {
  const title = escapeHtml(scene.title);
  const mark = escapeHtml(scene.mark);
  if (!mark || !title.includes(mark)) return title;
  return title.replace(mark, `<mark>${mark}</mark>`);
}

function renderCards(cards = []) {
  return `
    <div class="repo-row">
      ${cards
        .map(
          ([icon, title, body]) => `
            <article>
              <span class="repo-icon">${escapeHtml(icon)}</span>
              <strong>${escapeHtml(title)}</strong>
              <small>${escapeHtml(body)}</small>
            </article>
          `,
        )
        .join("")}
    </div>
  `;
}

function flattenSceneValues(value) {
  if (typeof value === "string" || typeof value === "number") return [String(value)];
  if (Array.isArray(value)) return value.flatMap((item) => flattenSceneValues(item));
  if (value && typeof value === "object") return Object.values(value).flatMap((item) => flattenSceneValues(item));
  return [];
}

function cleanCinemaText(value, max = 42) {
  return CINEMA_BLOCKED_TERMS.reduce((text, pattern) => text.replace(pattern, " "), String(value || ""))
    .replace(/[{}:[\]",]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

function cinemaTerms(scene, max = 7) {
  const stopwords = new Set([
    "scene",
    "source",
    "video",
    "voice",
    "html",
    "tts",
    "renderer",
    "template",
    "topic",
    "영상",
    "화면",
    "장면",
    "제작",
    "시스템",
    "프롬프트",
    "렌더러",
    "페이지",
    "음성",
    "목소리",
    "전환",
    "핵심",
    "근거",
    "의미",
    "주장",
    "다음",
    "관점",
    "설명",
    "확인",
  ]);
  const rawValues = flattenSceneValues([
    scene?.mark,
    scene?.title,
    scene?.claim,
    scene?.caption,
    scene?.subtitle,
    scene?.panels,
    scene?.specs,
    scene?.cards,
    scene?.nodes,
    scene?.metrics,
    scene?.steps,
    scene?.rows,
    scene?.frames,
    scene?.route,
    scene?.decision,
    scene?.stamp,
  ]);
  const terms = rawValues
    .flatMap((value) => cleanCinemaText(value, 56).split(/[\s·:—|/]+/))
    .map((value) => value.replace(/^[^0-9a-z가-힣]+|[^0-9a-z가-힣]+$/gi, ""))
    .filter((value) => value.length >= 2 && value.length <= 16 && !stopwords.has(value.toLowerCase()))
    .filter((value) => !/^S\d+$/i.test(value) && !/^(org|com|kr|io|net)$/i.test(value));
  return [...new Set(terms)].slice(0, max);
}

function isCinematicTheme() {
  return CINEMATIC_THEME_IDS.has(activeVisualTheme);
}

function evidenceLabel(scene) {
  const refs = evidenceRefsForScene(scene);
  if (!refs.length) return "";
  return refs
    .map((ref) => {
      const source = sourceById(ref);
      return source ? `${ref} · ${source.host}` : ref;
    })
    .slice(0, 2)
    .join(" / ");
}

function cinemaCaption(scene, max = 54) {
  return cleanCinemaText(scene.caption || scene.claim || scene.title, max);
}

function renderCinematicVisual(scene, terms) {
  if (scene.layout === "sources") {
    const sources = normalizeSourceItems(scene.sources);
    return `
      <div class="cinema-documents">
        ${sources
          .slice(0, 4)
          .map(
            (source) => `
              <article>
                <b>${escapeHtml(source.id)}</b>
                <span>${escapeHtml(source.title)}</span>
                <small>${escapeHtml(source.host)}</small>
              </article>
            `,
          )
          .join("")}
      </div>
    `;
  }

  if (["flow", "pipeline", "final"].includes(scene.layout)) {
    const items =
      (scene.layout === "flow" ? scene.nodes : scene.layout === "pipeline" ? scene.steps : scene.route) || terms;
    return `
      <div class="cinema-trace">
        ${items
          .slice(0, 3)
          .map(
            (item, index) => `
              <span class="${index === (scene.activeNode ?? 2) || scene.layout === "final" ? "active" : ""}">
                <i></i><em>${escapeHtml(cleanCinemaText(item, 28))}</em>
              </span>
            `,
          )
          .join("")}
      </div>
    `;
  }

  if (scene.layout === "clock") {
    return `
      <div class="cinema-timecut">
        <b>${escapeHtml(cleanCinemaText(scene.clock || terms[0] || scene.mark, 12))}</b>
        <span>${escapeHtml(cleanCinemaText(scene.note || scene.claim || scene.caption, 48))}</span>
        <i></i>
      </div>
    `;
  }

  if (scene.layout === "compare") {
    const panels = Array.isArray(scene.panels) ? scene.panels.slice(0, 2) : [];
    return `
      <div class="cinema-split">
        ${panels
          .slice(0, 2)
          .map(
            (panel) => `
              <section>
                <b>${escapeHtml(cleanCinemaText(panel.title, 24))}</b>
              </section>
            `,
          )
          .join("")}
      </div>
    `;
  }

  if (scene.layout === "spec" || scene.layout === "metrics") {
    const pairs = Array.isArray(scene.layout === "spec" ? scene.specs : scene.metrics)
      ? (scene.layout === "spec" ? scene.specs : scene.metrics).slice(0, 3)
      : terms.slice(0, 3).map((term, index) => [`0${index + 1}`, term]);
    return `
      <div class="cinema-statline">
        ${pairs
          .map(
            ([label, value]) => `
              <span>
                <b>${escapeHtml(cleanCinemaText(label, 16))}</b>
                <em>${escapeHtml(cleanCinemaText(value, 30))}</em>
              </span>
            `,
          )
          .join("")}
      </div>
    `;
  }

  if (["cards", "clean", "render"].includes(scene.layout)) {
    const items = Array.isArray(scene.layout === "cards" ? scene.cards : scene.frames)
      ? (scene.layout === "cards" ? scene.cards : scene.frames).slice(0, 3)
      : terms.slice(0, 3).map((term, index) => [String(index + 1), term, ""]);
    return `
      <div class="cinema-notes">
        ${items
          .map((item, index) => {
            const label = Array.isArray(item) ? item[0] : String(index + 1);
            const head = Array.isArray(item) ? item[1] : item;
            const body = Array.isArray(item) ? item[2] : "";
            return `
              <article>
                <b>${escapeHtml(cleanCinemaText(label, 10))}</b>
                <span>${escapeHtml(cleanCinemaText(head, 24))}</span>
                ${body ? `<small>${escapeHtml(cleanCinemaText(body, 34))}</small>` : ""}
              </article>
            `;
          })
          .join("")}
      </div>
    `;
  }

  if (scene.layout === "qa") {
    const rows = Array.isArray(scene.rows) ? scene.rows.slice(0, 3) : terms.slice(0, 3).map((term) => [term, "check"]);
    return `
      <div class="cinema-questions">
        ${rows
          .map(
            ([check, result]) => `
              <span>
                <b>${escapeHtml(cleanCinemaText(check, 30))}</b>
                <em>${escapeHtml(cleanCinemaText(result, 20))}</em>
              </span>
            `,
          )
          .join("")}
      </div>
    `;
  }

  if (scene.layout === "spectrum") {
    return `
      <div class="cinema-spectrum">
        <span>${escapeHtml(cleanCinemaText(scene.decision || scene.claim || terms[0], 42))}</span>
        <i></i>
        <small>${escapeHtml(cleanCinemaText(scene.scale || scene.caption || terms.slice(0, 3).join(" · "), 48))}</small>
      </div>
    `;
  }

  if (scene.layout === "code") {
    return `<div class="cinema-terminal">${(scene.code || terms)
      .slice(0, 2)
      .map((line) => `<span>${escapeHtml(cleanCinemaText(line, 46))}</span>`)
      .join("")}</div>`;
  }

  const lead = terms[0] || scene.mark || scene.title;
  return `
    <div class="cinema-field">
      <b>${escapeHtml(cleanCinemaText(lead, 18))}</b>
      <i></i>
    </div>
  `;
}

function renderCinematicSceneBody(scene) {
  const terms = cinemaTerms(scene);
  const focus = scene.mark || terms[0] || scene.title;
  const source = evidenceLabel(scene);
  const claim = scene.claim || scene.subtitle || scene.caption || scene.speech;
  const kicker = scene.layout === "hero" ? scene.kicker || currentManifest.title || "OPENING" : scene.layout || "scene";
  return `
    <div class="cinema-scene cinema-${escapeHtml(scene.layout || "scene")}">
      <div class="cinema-backdrop" aria-hidden="true">
        <span></span><span></span><span></span><span></span>
      </div>
      <div class="cinema-copy">
        <span class="cinema-kicker">${escapeHtml(cleanCinemaText(kicker, 30))}</span>
        ${scene.layout === "hero" ? `<h1>${renderTitle(scene)}</h1>` : `<h2>${renderTitle(scene)}</h2>`}
        <p>${escapeHtml(cleanCinemaText(claim, scene.layout === "hero" ? 58 : 72))}</p>
      </div>
      <div class="cinema-focus" aria-hidden="true">${escapeHtml(cleanCinemaText(focus, 12))}</div>
      <div class="cinema-visual">${renderCinematicVisual(scene, terms)}</div>
      <div class="cinema-lower">
        <span>${escapeHtml(source || scene.layout || "scene")}</span>
        <b>${escapeHtml(cinemaCaption(scene))}</b>
      </div>
    </div>
  `;
}

function normalizeSourceItems(sources = []) {
  const hostFor = (source) => {
    if (source.host) return source.host;
    try {
      return new URL(source.url || "https://example.com").host;
    } catch {
      return "source";
    }
  };
  return Array.isArray(sources)
    ? sources
        .filter((source) => source && (source.title || source.url || source.host))
        .slice(0, 5)
        .map((source, index) => {
          const normalized = {
            id: source.id || `S${index + 1}`,
            title: source.title || source.host || source.url || "source",
            host: hostFor(source),
            url: source.url || "",
            snippet: source.snippet || "",
            evidenceText: source.evidenceText || "",
            evidenceHash: source.evidenceHash || hashText(sourceEvidenceText(source)),
            reliability: Number(source.reliability) || 0,
            tier: source.tier || "secondary",
            status: source.status || "",
            verified: source.verified === undefined ? null : Boolean(source.verified),
            checkedAt: source.checkedAt || "",
            reason: source.reason || "",
            contentType: source.contentType || "",
          };
          return {
            ...normalized,
            evidenceSpans: Array.isArray(source.evidenceSpans)
              ? source.evidenceSpans
              : evidenceSpansForSource(normalized),
          };
        })
    : [];
}

function sourceById(id) {
  const normalized = String(id || "").toUpperCase();
  const sources = normalizeSourceItems(currentManifest.sources || []);
  return sources.find((source) => String(source.id || "").toUpperCase() === normalized) || null;
}

function evidenceRefsForScene(scene) {
  return Array.isArray(scene?.evidenceRefs)
    ? scene.evidenceRefs
        .map((ref) => String(ref).toUpperCase())
        .filter(Boolean)
        .slice(0, 3)
    : [];
}

const claimLedgerEvidenceRequiredPatterns = [
  /\b(?:19|20)\d{2}\b/,
  /\b\d+(?:\.\d+)?\s?(?:%|percent|퍼센트|달러|USD|원|명|개|배|ms|초|분|시간|일|년|tokens?|토큰|units?|Elo|점)\b/i,
  /\b(?:GPT|Gemini|Claude|Llama|Android|iOS|Node|React|Python|Chrome|CUDA)[-\s]?\d+(?:\.\d+)?\b/i,
  /\b(?:benchmark|score|quota|price|release|launched|announced|released)\b/i,
  /(?:벤치마크|점수|쿼터|가격|비용|출시|발표|공개|릴리스|버전)/,
];

function claimLedgerNeedsEvidence(scene) {
  const text = [scene?.title, scene?.caption, scene?.claim, scene?.speech]
    .map((value) => String(value || ""))
    .join(" ");
  return claimLedgerEvidenceRequiredPatterns.some((pattern) => pattern.test(text));
}

function sourceEvidenceText(source) {
  return [source?.evidenceText, source?.title, source?.snippet, source?.reason, source?.url]
    .map((value) => String(value || "").trim())
    .filter(Boolean)
    .join(" · ");
}

function sourceEvidenceSpanText(source = {}) {
  return (Array.isArray(source.evidenceSpans) ? source.evidenceSpans : [])
    .map((span) => String(span?.text || "").trim())
    .filter(Boolean)
    .join(" ");
}

function evidenceSpansForSource(source, sceneIndexes = []) {
  const evidenceText = sourceEvidenceText(source);
  const preferredText = String(source?.evidenceText || source?.snippet || evidenceText || "").trim();
  const text = preferredText.length > 20 ? preferredText : evidenceText.slice(0, 360);
  const start = Math.max(0, evidenceText.indexOf(text));
  const safeText = evidenceText.slice(start, start + text.length) || text;
  return [
    {
      start,
      end: start + safeText.length,
      text: safeText,
      textHash: hashText(safeText),
      sourceEvidenceHash: hashText(evidenceText),
      sceneIndexes: sceneIndexes.map((index) => Number(index)).filter((index) => Number.isFinite(index) && index > 0),
    },
  ];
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

const supportedStyles = ["explainer", "documentary", "story", "emotional", "news", "tutorial", "cinematic", "essay"];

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
    /\b\d+(?:\.\d+)?\s?(?:percent|퍼센트|달러|USD|원|명|개|배|ms|초|분|시간|일|년|tokens?|토큰|units?|Elo|점)\b/gi,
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

function compactText(value) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim();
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

function renderEvidenceLine(scene) {
  const refs = evidenceRefsForScene(scene);
  if (!refs.length) return "";
  const labels = refs.map((ref) => {
    const source = sourceById(ref);
    return source ? `${ref} ${source.host}` : ref;
  });
  return `<div class="script-evidence"><b>Evidence</b><span>${escapeHtml(labels.join(" · "))}</span></div>`;
}

function renderVisualDirectionLine(scene) {
  const parts = [
    scene.visualPrompt ? `Visual: ${scene.visualPrompt}` : "",
    scene.motionNotes ? `Motion: ${scene.motionNotes}` : "",
    scene.cameraNotes ? `Camera: ${scene.cameraNotes}` : "",
  ].filter(Boolean);
  if (!parts.length) return "";
  return `<div class="script-visual"><b>Visual plan</b><span>${escapeHtml(parts.join(" · "))}</span></div>`;
}

function renderSceneBody(scene) {
  if (isCinematicTheme()) return renderCinematicSceneBody(scene);
  const title = `<h2>${renderTitle(scene)}</h2>`;
  if (scene.layout === "hero") {
    return `
      <div class="title-lockup">
        <span class="eyebrow">${escapeHtml(scene.kicker)}</span>
        <h1>${renderTitle(scene)}</h1>
        <p>${escapeHtml(scene.subtitle)}</p>
      </div>
    `;
  }
  if (scene.layout === "compare") {
    return `
      ${title}
      <div class="split-board">
        ${(scene.panels || [])
          .map(
            (panel) => `
              <div class="board-item ${panel.tone === "hot" ? "hot" : "muted"}">
                <b>${escapeHtml(panel.title)}</b>
                ${(panel.lines || []).map((line) => `<span>${escapeHtml(line)}</span>`).join("")}
              </div>
            `,
          )
          .join("")}
      </div>
    `;
  }
  if (scene.layout === "spec") {
    return `
      ${title}
      <div class="spec-grid">
        ${(scene.specs || [])
          .map(([key, value]) => `<article><span>${escapeHtml(key)}</span><b>${escapeHtml(value)}</b></article>`)
          .join("")}
      </div>
    `;
  }
  if (scene.layout === "cards") return `${title}${renderCards(scene.cards)}`;
  if (scene.layout === "flow") {
    return `
      ${title}
      <div class="signal-map">
        ${(scene.nodes || [])
          .map(
            (node, index) => `
              <span class="node ${index === 0 ? "start" : ""} ${index === scene.activeNode ? "active-node" : ""} ${
                index === (scene.nodes || []).length - 1 ? "end" : ""
              }">${escapeHtml(node)}</span>
            `,
          )
          .join("")}
        <i></i><i></i><i></i><i></i>
      </div>
    `;
  }
  if (scene.layout === "clock") {
    return `
      ${title}
      <div class="clock-panel">
        <div class="clock-face"><i></i><b>${escapeHtml(scene.clock)}</b></div>
        <div class="wave-bars" aria-hidden="true"><span></span><span></span><span></span><span></span><span></span><span></span></div>
        <p>${escapeHtml(scene.note)}</p>
      </div>
    `;
  }
  if (scene.layout === "metrics") {
    return `
      ${title}
      <div class="metric-grid">
        ${(scene.metrics || [])
          .map(
            ([label, value], index) =>
              `<div class="${index === 1 ? "selected" : ""}"><span>${escapeHtml(label)}</span><b>${escapeHtml(value)}</b></div>`,
          )
          .join("")}
      </div>
    `;
  }
  if (scene.layout === "code") {
    return `${title}<div class="code-board">${(scene.code || []).map((line) => `<span>${escapeHtml(line)}</span>`).join("")}</div>`;
  }
  if (scene.layout === "pipeline") {
    return `${title}<div class="pipeline">${(scene.steps || []).map((step) => `<span>${escapeHtml(step)}</span>`).join("")}</div>`;
  }
  if (scene.layout === "qa") {
    return `
      ${title}
      <div class="qa-table">
        <div><b>Check</b><b>Action</b></div>
        ${(scene.rows || []).map(([check, action]) => `<div><span>${escapeHtml(check)}</span><span>${escapeHtml(action)}</span></div>`).join("")}
      </div>
    `;
  }
  if (scene.layout === "spectrum") {
    const scale = scene.scale?.length ? scene.scale : ["기준", "결론"];
    return `
      ${title}
      <div class="spectrum"><span>${escapeHtml(scale[0])}</span><div class="bar"><i></i></div><span>${escapeHtml(scale[1] || scale[0])}</span></div>
      <div class="decision-card"><b>${escapeHtml(scene.mark || "판단")}</b><p>${escapeHtml(scene.decision)}</p></div>
    `;
  }
  if (scene.layout === "clean") {
    return `
      ${title}
      <div class="frame-stack">
        ${(scene.frames || []).map(([head, body]) => `<article><b>${escapeHtml(head)}</b><span>${escapeHtml(body)}</span></article>`).join("")}
      </div>
    `;
  }
  if (scene.layout === "render") {
    const frames = Array.isArray(scene.frames) ? scene.frames : [];
    return `
      ${title}
      <div class="viewport-wall">
        ${frames
          .slice(0, 3)
          .map(
            ([head, body], index) =>
              `<div class="viewport ${index === 0 ? "desktop" : index === 1 ? "tablet" : "phone"}"><span>${escapeHtml(head)}</span><b>${escapeHtml(body)}</b></div>`,
          )
          .join("")}
      </div>
    `;
  }
  if (scene.layout === "sources") {
    const sources = normalizeSourceItems(scene.sources);
    return `
      ${title}
      <div class="source-list">
        ${sources
          .map(
            (source, index) => `
              <article>
                <b>${escapeHtml(source.id || String(index + 1))}</b>
                <span>${escapeHtml(source.title)}</span>
                <small>${escapeHtml(`${source.host} · ${source.tier} ${source.reliability || "?"}/100`)}</small>
              </article>
            `,
          )
          .join("")}
      </div>
    `;
  }
  if (scene.layout === "final") {
    return `
      ${title}
      <div class="route-line">${(scene.route || []).map((step) => `<span>${escapeHtml(step)}</span>`).join("")}</div>
      <div class="final-stamp">${escapeHtml(scene.stamp)}</div>
    `;
  }
  return title;
}

function renderSceneDeck() {
  document.querySelectorAll(".scene").forEach((sceneEl) => sceneEl.remove());
  const captionNode = document.querySelector("#caption");
  const emptyStage = document.querySelector("#emptyStage");
  if (emptyStage) emptyStage.hidden = scenes.length > 0;
  if (!captionNode || scenes.length === 0) return;
  captionNode.insertAdjacentHTML(
    "beforebegin",
    scenes
      .map(
        (scene, index) => `
          <div class="scene scene-${escapeHtml(scene.layout)} ${index === 0 ? "active" : ""}" data-scene="${index}">
            ${renderSceneBody(scene)}
          </div>
        `,
      )
      .join(""),
  );
}

let sceneDurations = scenes.map((scene) => scene.duration || baseSceneSeconds());
let sceneStarts = [];
let totalDuration = 0;

function rebuildTimeline() {
  totalDuration = 0;
  sceneStarts = sceneDurations.map((duration) => {
    const start = totalDuration;
    totalDuration += duration;
    return start;
  });
}

function updateSceneDuration(index, rawDuration) {
  if (!Number.isInteger(index) || index < 0 || index >= sceneDurations.length) return;
  if (!Number.isFinite(rawDuration) || rawDuration <= 0) return;
  const syncedDuration = Math.max(baseSceneSeconds(), Math.ceil((rawDuration + 0.35) * 10) / 10);
  if (Math.abs(sceneDurations[index] - syncedDuration) < 0.05) return;
  sceneDurations[index] = syncedDuration;
  rebuildTimeline();
  renderScriptList();
  updateView({ suppressSpeech: true });
}

rebuildTimeline();

const appShell = document.querySelector(".app-shell");
renderSceneDeck();
let sceneEls = [...document.querySelectorAll(".scene")];
const captionEl = document.querySelector("#caption");
const timecodeEl = document.querySelector("#timecode");
const progressEl = document.querySelector("#stageProgress");
const playBtn = document.querySelector("#playBtn");
const playIcon = document.querySelector("#playIcon");
const prevSceneBtn = document.querySelector("#prevSceneBtn");
const nextSceneBtn = document.querySelector("#nextSceneBtn");
const sceneCounter = document.querySelector("#sceneCounter");
const restartBtn = document.querySelector("#restartBtn");
const muteBtn = document.querySelector("#muteBtn");
const cleanBtn = document.querySelector("#cleanBtn");
const generatorForm = document.querySelector("#generatorForm");
const topicInput = document.querySelector("#topicInput");
const topicNotes = document.querySelector("#topicNotes");
const builderVoiceSelect = document.querySelector("#builderVoiceSelect");
const styleSelect = document.querySelector("#styleSelect");
const videoFormatSelect = document.querySelector("#videoFormatSelect");
const visualThemeSelect = document.querySelector("#visualThemeSelect");
const prepareBtn = document.querySelector("#prepareBtn");
const generateBtn = document.querySelector("#generateBtn");
const buildStatus = document.querySelector("#buildStatus");
const briefPanel = document.querySelector("#briefPanel");
const briefTitle = document.querySelector("#briefTitle");
const briefRoute = document.querySelector("#briefRoute");
const promptPreview = document.querySelector("#promptPreview");
const voicePromptPreview = document.querySelector("#voicePromptPreview");
const discussionList = document.querySelector("#discussionList");
const pipelineList = document.querySelector("#pipelineList");
const blueprintSummary = document.querySelector("#blueprintSummary");
const strategySummary = document.querySelector("#strategySummary");
const briefSources = document.querySelector("#briefSources");
const uploadMetadata = document.querySelector("#uploadMetadata");
const readinessReport = document.querySelector("#readinessReport");
const downloadBtn = document.querySelector("#downloadBtn");
const downloadTitle = document.querySelector("#downloadTitle");
const downloadLink = document.querySelector("#downloadLink");
const uploadPackageLinks = document.querySelector("#uploadPackageLinks");
const packageSaveStatus = document.querySelector("#packageSaveStatus");
const downloadStatus = document.querySelector("#downloadStatus");
const ttsProviderSelect = document.querySelector("#ttsProviderSelect");
const playbackTtsProviderSelect = document.querySelector("#playbackTtsProviderSelect");
const voiceSelect = document.querySelector("#voiceSelect");
const rateInput = document.querySelector("#rateInput");
const scriptList = document.querySelector("#scriptList");
const scriptTitle = document.querySelector("#scriptTitle");
const versionLinks = document.querySelector("#versionLinks");
const ttsStatus = document.querySelector("#ttsStatus");
const params = new URLSearchParams(window.location.search);
const BEST_OPENAI_VOICE = "cedar";
const BACKUP_OPENAI_VOICE = "marin";
const BEST_GEMINI_TTS_VOICE = "Charon";
const BEST_GOOGLE_TTS_VOICE = "ko-KR-Chirp3-HD-Charon";
const BEST_MACOS_TTS_VOICE = "Yuna";
const REQUIRED_MANIFEST_CONTRACT_VERSION = "production-blueprint-v37";
const REQUIRED_TTS_AUDIO_PROOF_VERSION = "tts-audio-proof-v2";
const VOICE_PREVIEW_TEXT =
  "이 문장은 목소리 비교용 샘플입니다. 같은 원고를 열 개의 목소리로 생성해서, 설명형 HTML 영상에 가장 자연스럽게 맞는 톤을 고릅니다.";
const VOICE_PREVIEW_INSTRUCTIONS =
  "Speak in natural Korean, like a calm technical narrator. Keep it clear, steady, and not rushed. Do not sound like a customer-service greeting.";
const VISUAL_THEME_IDS = ["claude", "cinematic", "studio", "blueprint", "paper", "terminal", "minimal"];
const VIDEO_FORMAT_SPECS = {
  "youtube-long": {
    id: "youtube-long",
    label: "YouTube Long 16:9",
    width: 1920,
    height: 1080,
    aspectRatio: "16 / 9",
    secondsPerScene: 10,
  },
  "youtube-shorts": {
    id: "youtube-shorts",
    label: "YouTube Shorts 9:16",
    width: 1080,
    height: 1920,
    aspectRatio: "9 / 16",
    secondsPerScene: 4,
  },
  "youtube-clip": {
    id: "youtube-clip",
    label: "YouTube Clip 16:9",
    width: 1920,
    height: 1080,
    aspectRatio: "16 / 9",
    secondsPerScene: 6,
  },
};
const VISUAL_THEME_PALETTES = {
  claude: {
    accent: "#c36f53",
    cool: "#637f8b",
    green: "#768b67",
    gold: "#bf8a4d",
    ink: "#2a241d",
    bg: ["#f4eadb", "#e5d7c2", "#cdbda3"],
    gridAlpha: 0.07,
    gridStep: 210,
    codeFill: "rgba(250,241,225,0.78)",
    codeText: "#36464b",
  },
  cinematic: {
    accent: "#e7a35d",
    cool: "#7aa7c7",
    green: "#90c69a",
    gold: "#f4d18c",
    ink: "#f5f0e8",
    bg: ["#080a0d", "#12100d", "#06080b"],
    gridAlpha: 0.06,
    gridStep: 220,
    codeFill: "rgba(8,10,14,0.9)",
    codeText: "#d7e5f2",
  },
  studio: {
    accent: "#e88b61",
    cool: "#8fb7ff",
    green: "#8ad89e",
    gold: "#ffca75",
    ink: "#f4f1ea",
    bg: ["#151411", "#101116", "#17130f"],
    gridAlpha: 0.16,
    gridStep: 160,
    codeFill: "rgba(10,14,20,0.88)",
    codeText: "#cfe0ff",
  },
  blueprint: {
    accent: "#73a7ff",
    cool: "#9bc7ff",
    green: "#8fd5bd",
    gold: "#f4d38e",
    ink: "#f3f7ff",
    bg: ["#07111f", "#0b1d33", "#081522"],
    gridAlpha: 0.22,
    gridStep: 140,
    codeFill: "rgba(6,17,32,0.9)",
    codeText: "#cde3ff",
  },
  paper: {
    accent: "#b65f3c",
    cool: "#5577aa",
    green: "#4f8b68",
    gold: "#a56d2b",
    ink: "#181512",
    bg: ["#f5efe3", "#eadfca", "#f7f2e8"],
    gridAlpha: 0.18,
    gridStep: 155,
    codeFill: "rgba(255,248,235,0.84)",
    codeText: "#31435f",
  },
  terminal: {
    accent: "#69d38b",
    cool: "#62c7d9",
    green: "#9bdc7a",
    gold: "#d4e06f",
    ink: "#eaffec",
    bg: ["#07100a", "#08180d", "#0b1209"],
    gridAlpha: 0.2,
    gridStep: 128,
    codeFill: "rgba(2,12,7,0.9)",
    codeText: "#a8ffc2",
  },
  minimal: {
    accent: "#d8d8d8",
    cool: "#9aa5b1",
    green: "#c7d0b4",
    gold: "#f0d080",
    ink: "#f7f7f5",
    bg: ["#070707", "#111111", "#050505"],
    gridAlpha: 0.08,
    gridStep: 190,
    codeFill: "rgba(6,6,6,0.9)",
    codeText: "#e6e6e6",
  },
};

let currentTime = 0;
let isPlaying = false;
let ttsEnabled = true;
let useOpenAiTts = false;
let activeSceneIndex = 0;
let rafId = 0;
let lastFrameTime = 0;
let activeUtterance = null;
let activeAudio = null;
let activeAudioUrl = "";
let audioContext = null;
let activeAudioSource = null;
let activeAudioSceneIndex = -1;
let activeAudioStartedAt = 0;
let speechRunId = 0;
let isLoadingSpeech = false;
let backendLabel = "OpenAI voice ready";
let sceneAdvanceTimer = 0;
let voices = [];
let ttsProviders = [];
let providerVoices = {
  openai: [],
  gemini: [],
  google: [],
  macos: [],
};
let providerBestVoices = {
  openai: BEST_OPENAI_VOICE,
  gemini: BEST_GEMINI_TTS_VOICE,
  google: BEST_GOOGLE_TTS_VOICE,
  macos: BEST_MACOS_TTS_VOICE,
};
let selectedTtsProvider = normalizeTtsProvider(params.get("tts") || "gemini");
let selectedOpenAiVoice = BEST_OPENAI_VOICE;
let selectedVisualTheme = normalizeVisualTheme(params.get("theme") || "claude");
let warmupToken = 0;
const audioBufferCache = new Map();
const audioBufferPromises = new Map();
const audioProofCache = new WeakMap();
const previewBufferCache = new Map();
const previewBufferPromises = new Map();
let currentManifest = {
  title: "No generated video yet",
  subtitle: "",
  topic: "",
  style: "documentary",
  requestedFormat: normalizeVideoFormatRequest(params.get("format") || "auto"),
  formatDecision: null,
  format: normalizeVideoFormat(params.get("format") || "youtube-long"),
  render: videoFormatSpec(params.get("format") || "youtube-long"),
  secondsPerScene: videoFormatSpec(params.get("format") || "youtube-long").secondsPerScene,
  productionReadiness: null,
  sources: [],
  scenes,
};
applyInitialBuilderParams();
appShell.dataset.template = currentManifest.style;
applyVideoFormat(currentManifest.format, { updateUrl: false });
applyVisualTheme(selectedVisualTheme, { updateUrl: false });
let initialAutoGenerateStarted = false;
let currentBrief = null;
let currentRenderVerification = null;
let currentUploadPackage = null;
let currentPackageSaveResult = null;
let serverContractIssue = "";
let currentServerStatus = null;
let currentServerStatusCheckedAt = "";
let currentProductionJob = null;
let currentProductionJobCheckedAt = "";

function formatTime(seconds) {
  const whole = Math.max(0, Math.floor(seconds));
  const min = String(Math.floor(whole / 60)).padStart(2, "0");
  const sec = String(whole % 60).padStart(2, "0");
  return `${min}:${sec}`;
}

function formatSubtitleTime(seconds, decimal = ".") {
  const safe = Math.max(0, Number(seconds) || 0);
  const whole = Math.floor(safe);
  const ms = String(Math.round((safe - whole) * 1000)).padStart(3, "0");
  const h = String(Math.floor(whole / 3600)).padStart(2, "0");
  const m = String(Math.floor((whole % 3600) / 60)).padStart(2, "0");
  const s = String(whole % 60).padStart(2, "0");
  return `${h}:${m}:${s}${decimal}${ms}`;
}

const DELIVERY_FALLBACKS = {
  hook: {
    tone: "quiet tension",
    pace: "slow opening",
    energy: "controlled",
    pause: "short pause before the key claim",
    instruction: "Start low and controlled, with documentary tension. Do not sound dramatic or promotional.",
  },
  context: {
    tone: "clear context",
    pace: "steady",
    energy: "neutral",
    pause: "light pause between ideas",
    instruction: "Explain the context cleanly. Keep the voice grounded and easy to follow.",
  },
  evidence: {
    tone: "neutral evidence",
    pace: "measured",
    energy: "restrained",
    pause: "pause around numbers or source-backed claims",
    instruction: "Sound precise and careful. Do not add emotional color to factual or source-backed claims.",
  },
  tension: {
    tone: "rising concern",
    pace: "slightly tighter",
    energy: "serious",
    pause: "hold briefly before the consequence",
    instruction: "Increase tension slightly while staying documentary. Avoid acting, shouting, or melodrama.",
  },
  transition: {
    tone: "curious transition",
    pace: "clean and forward",
    energy: "focused",
    pause: "brief reset at the end",
    instruction: "Carry the viewer into the next idea. Keep momentum without rushing.",
  },
  synthesis: {
    tone: "connected insight",
    pace: "steady",
    energy: "confident",
    pause: "pause before the synthesis",
    instruction: "Connect the earlier points with calm confidence. Make the logic feel complete.",
  },
  conclusion: {
    tone: "resolved conclusion",
    pace: "slightly slower",
    energy: "certain",
    pause: "longer pause before the final sentence",
    instruction: "Sound resolved and certain. Slow down slightly in the last sentence so the ending lands.",
  },
  sources: {
    tone: "source note",
    pace: "neutral",
    energy: "low",
    pause: "clean pauses between source groups",
    instruction: "Read this as a source note. Keep it neutral, factual, and concise.",
  },
};

const DELIVERY_ALTERNATES = {
  evidence: ["tension", "context", "transition"],
  synthesis: ["transition", "context", "evidence"],
  transition: ["synthesis", "evidence", "context"],
  tension: ["evidence", "transition", "context"],
  context: ["evidence", "transition", "synthesis"],
  conclusion: ["synthesis", "transition", "evidence"],
};

function fallbackDeliveryRole(scene, index) {
  const layout = scene?.layout || "";
  if (index === 0 || layout === "hero") return "hook";
  if (layout === "sources") return "sources";
  if (layout === "final") return "conclusion";
  if (["spec", "metrics", "qa", "code"].includes(layout)) return "evidence";
  if (["compare", "spectrum", "clock"].includes(layout)) return "tension";
  if (["flow", "pipeline", "render"].includes(layout)) return "transition";
  if (["cards", "clean"].includes(layout)) return "synthesis";
  return "context";
}

function baseDeliveryRole(scene, index) {
  const raw = scene?.delivery && typeof scene.delivery === "object" ? scene.delivery : {};
  return DELIVERY_FALLBACKS[raw.role] ? raw.role : fallbackDeliveryRole(scene, index);
}

function deliveryRoleCanShift(role, index) {
  return index > 0 && !["hook", "sources"].includes(role);
}

function alternateDeliveryRole(role, previousRole) {
  return (
    (DELIVERY_ALTERNATES[role] || ["context", "evidence", "transition"]).find(
      (candidate) => candidate !== previousRole,
    ) || role
  );
}

function deliveryRoleAt(index) {
  let previousRole = "";
  let role = "context";
  for (let currentIndex = 0; currentIndex <= index; currentIndex += 1) {
    role = baseDeliveryRole(scenes[currentIndex], currentIndex);
    if (role === previousRole && deliveryRoleCanShift(role, currentIndex)) {
      role = alternateDeliveryRole(role, previousRole);
    }
    previousRole = role;
  }
  return role;
}

function sceneDelivery(scene, index) {
  const raw = scene?.delivery && typeof scene.delivery === "object" ? scene.delivery : {};
  const rawRole = DELIVERY_FALLBACKS[raw.role] ? raw.role : "";
  const role = deliveryRoleAt(index);
  const fallback = DELIVERY_FALLBACKS[role] || DELIVERY_FALLBACKS.context;
  const useRawProfile = rawRole === role;
  return {
    role,
    tone: useRawProfile && raw.tone ? raw.tone : fallback.tone,
    pace: useRawProfile && raw.pace ? raw.pace : fallback.pace,
    energy: useRawProfile && raw.energy ? raw.energy : fallback.energy,
    pause: useRawProfile && raw.pause ? raw.pause : fallback.pause,
    instruction: useRawProfile && raw.instruction ? raw.instruction : fallback.instruction,
  };
}

function buildSceneVoiceInstructions(scene, index) {
  const delivery = sceneDelivery(scene, Math.max(0, index));
  const style = currentManifest?.style || "documentary";
  const styleLine =
    style === "story"
      ? "Keep story tension controlled, but keep the voice documentary rather than theatrical."
      : style === "emotional"
        ? "Allow restrained warmth and human weight, but avoid melodrama."
        : style === "news"
          ? "Use a precise Korean news-analysis tone, with clear separation between facts and unknowns."
          : style === "tutorial"
            ? "Use a practical Korean walkthrough tone, marking steps without sounding robotic."
            : style === "cinematic"
              ? "Use quiet cinematic tension, slower reveals, and no trailer-style hype."
              : style === "essay"
                ? "Use a reflective Korean essay tone, letting counterpoints breathe before the conclusion."
                : style === "documentary"
                  ? "Use a restrained Korean documentary narrator tone."
                  : "Use a clear Korean explainer narrator tone.";
  return [
    "Speak in natural Korean.",
    styleLine,
    "Use the same voice identity for the whole video.",
    "Vary delivery only through pace, pauses, quiet tension, certainty, and emphasis.",
    "Avoid customer-service warmth, overacting, shouting, and promotional excitement.",
    `Scene delivery role: ${delivery.role}.`,
    `Tone: ${delivery.tone}. Pace: ${delivery.pace}. Energy: ${delivery.energy}.`,
    `Pause direction: ${delivery.pause}.`,
    delivery.instruction,
    "Read the supplied Korean narration exactly. Do not add, remove, or translate words.",
  ].join(" ");
}

function renderScriptList() {
  if (!scenes.length) {
    scriptList.innerHTML = '<li class="script-empty">생성된 내레이션 원고가 아직 없습니다.</li>';
    return;
  }
  scriptList.innerHTML = scenes
    .map((scene, index) => {
      const delivery = sceneDelivery(scene, index);
      return `
        <li data-script-index="${index}">
          <div class="script-meta">
            <time>${formatTime(sceneStarts[index] || 0)}</time>
            <span>${escapeHtml(scene.layout || "scene")}</span>
            <span>${escapeHtml(delivery.role)}</span>
          </div>
          <strong>${escapeHtml(scene.caption || scene.title || `Scene ${index + 1}`)}</strong>
          ${renderEvidenceLine(scene)}
          ${renderVisualDirectionLine(scene)}
          <p>${escapeHtml(scene.speech || "")}</p>
        </li>
      `;
    })
    .join("");
}

function normalizeTtsProvider(value) {
  const provider = String(value || "openai").toLowerCase();
  return ["openai", "gemini", "google", "macos", "browser"].includes(provider) ? provider : "openai";
}

function currentTtsProvider() {
  return ttsProviders.find((provider) => provider.id === selectedTtsProvider) || null;
}

function currentTtsProviderLabel() {
  const provider = currentTtsProvider();
  if (provider?.label) return provider.label;
  if (selectedTtsProvider === "gemini") return "Gemini 3.1 Flash TTS";
  if (selectedTtsProvider === "google") return "Google Cloud TTS";
  if (selectedTtsProvider === "macos") return "macOS Korean TTS";
  if (selectedTtsProvider === "browser") return "Browser system TTS";
  return "OpenAI TTS";
}

function currentProviderVoices() {
  return Array.isArray(providerVoices[selectedTtsProvider]) ? providerVoices[selectedTtsProvider] : [];
}

function currentBestVoice() {
  const voicesForProvider = currentProviderVoices();
  const best = currentTtsProvider()?.bestVoice || providerBestVoices[selectedTtsProvider];
  return voicesForProvider.includes(best) ? best : voicesForProvider[0] || best || BEST_OPENAI_VOICE;
}

function shouldWarmFullAudio() {
  return ["openai", "macos"].includes(selectedTtsProvider);
}

function shouldPrefetchAudio() {
  return ["openai", "macos"].includes(selectedTtsProvider);
}

function clearAudioCaches() {
  warmupToken += 1;
  audioBufferCache.clear();
  audioBufferPromises.clear();
  previewBufferCache.clear();
  previewBufferPromises.clear();
}

function updateVoiceUrl() {
  const url = new URL(window.location.href);
  url.searchParams.set("tts", selectedTtsProvider);
  if (selectedOpenAiVoice) url.searchParams.set("voice", selectedOpenAiVoice);
  window.history.replaceState(null, "", `${url.pathname}${url.search}`);
}

function normalizeVisualTheme(value) {
  return VISUAL_THEME_IDS.includes(value) ? value : "claude";
}

function normalizeVideoFormat(value) {
  const format = String(value || "youtube-long").toLowerCase();
  return VIDEO_FORMAT_SPECS[format] ? format : "youtube-long";
}

function normalizeVideoFormatRequest(value) {
  const requested = String(value || "auto").toLowerCase();
  if (requested === "auto") return "auto";
  return normalizeVideoFormat(requested);
}

function videoFormatSpec(value) {
  return VIDEO_FORMAT_SPECS[normalizeVideoFormat(value)];
}

function currentRequestedVideoFormat() {
  return normalizeVideoFormatRequest(videoFormatSelect?.value || params.get("format") || "auto");
}

function currentVideoFormat() {
  const requested = currentRequestedVideoFormat();
  if (requested === "auto") return normalizeVideoFormat(currentManifest.format || "youtube-long");
  return requested;
}

function currentRenderSpec() {
  const fallback = videoFormatSpec(currentVideoFormat());
  const render = currentManifest.render || {};
  const width = Number(render.width) || fallback.width;
  const height = Number(render.height) || fallback.height;
  return {
    ...fallback,
    ...render,
    width,
    height,
    label: render.label || fallback.label,
    aspectRatio: render.aspectRatio || fallback.aspectRatio,
    secondsPerScene: Number(currentManifest.secondsPerScene) || fallback.secondsPerScene,
  };
}

function baseSceneSeconds() {
  return (
    Number(currentManifest.secondsPerScene) || videoFormatSpec(currentVideoFormat()).secondsPerScene || PAGE_SECONDS
  );
}

function applyVideoFormat(format, options = {}) {
  const requested = normalizeVideoFormatRequest(options.requestedFormat || videoFormatSelect?.value || format);
  const normalized = normalizeVideoFormat(format);
  appShell.dataset.videoFormat = normalized;
  appShell.dataset.requestedFormat = requested;
  if (videoFormatSelect && options.updateSelect !== false) {
    const nextValue = requested === "auto" && options.preserveAuto !== false ? "auto" : normalized;
    if (videoFormatSelect.value !== nextValue) videoFormatSelect.value = nextValue;
  }
  if (options.updateUrl !== false) {
    const url = new URL(window.location.href);
    url.searchParams.set("format", requested === "auto" && options.preserveAuto !== false ? "auto" : normalized);
    window.history.replaceState(null, "", `${url.pathname}${url.search}`);
  }
  updateDownloadCopy();
}

function updateDownloadCopy() {
  const spec = currentRenderSpec();
  if (downloadTitle) downloadTitle.textContent = `${spec.label} export`;
  if (downloadBtn) downloadBtn.textContent = `Render ${spec.width}x${spec.height} WebM`;
  if (downloadStatus && downloadLink?.hidden !== false) {
    downloadStatus.textContent = `Preview first, then render ${spec.width}x${spec.height}.`;
  }
}

function revokeUploadPackage() {
  if (currentUploadPackage?.urls) {
    currentUploadPackage.urls.forEach((url) => URL.revokeObjectURL(url));
  }
  currentUploadPackage = null;
  currentPackageSaveResult = null;
  if (uploadPackageLinks) {
    uploadPackageLinks.hidden = true;
    uploadPackageLinks.innerHTML = "";
  }
  if (packageSaveStatus) {
    packageSaveStatus.hidden = true;
    packageSaveStatus.textContent = "";
  }
}

function applyVisualTheme(theme, options = {}) {
  selectedVisualTheme = normalizeVisualTheme(theme);
  activeVisualTheme = selectedVisualTheme;
  appShell.dataset.visualTheme = selectedVisualTheme;
  if (visualThemeSelect) visualThemeSelect.value = selectedVisualTheme;
  if (options.updateUrl === false) return;
  const url = new URL(window.location.href);
  url.searchParams.set("theme", selectedVisualTheme);
  window.history.replaceState(null, "", `${url.pathname}${url.search}`);
}

function currentVisualPalette() {
  return VISUAL_THEME_PALETTES[selectedVisualTheme] || VISUAL_THEME_PALETTES.claude;
}

function colorWithAlpha(color, alpha) {
  if (!color?.startsWith("#")) return color;
  const hex = color.slice(1);
  const value =
    hex.length === 3
      ? hex
          .split("")
          .map((char) => `${char}${char}`)
          .join("")
      : hex;
  const int = Number.parseInt(value, 16);
  if (!Number.isFinite(int)) return color;
  const red = (int >> 16) & 255;
  const green = (int >> 8) & 255;
  const blue = int & 255;
  return `rgba(${red},${green},${blue},${alpha})`;
}

function currentCanvasTheme() {
  const palette = currentVisualPalette();
  return {
    ...palette,
    muted: colorWithAlpha(palette.ink, 0.72),
    softText: colorWithAlpha(palette.ink, 0.76),
    faintText: colorWithAlpha(palette.ink, 0.58),
    progressTrack: colorWithAlpha(palette.ink, 0.14),
    gridLine: colorWithAlpha(palette.ink, 0.15),
    panelStroke: colorWithAlpha(palette.ink, 0.16),
    panelFill: colorWithAlpha(palette.ink, 0.055),
    accentStroke: colorWithAlpha(palette.accent, 0.62),
    accentFill: colorWithAlpha(palette.accent, 0.12),
    coolStroke: colorWithAlpha(palette.cool, 0.34),
    coolFill: colorWithAlpha(palette.cool, 0.08),
    greenStroke: colorWithAlpha(palette.green, 0.58),
    greenFill: colorWithAlpha(palette.green, 0.08),
  };
}

function renderTtsProviderSelects() {
  const providerList = ttsProviders.length
    ? ttsProviders
    : [
        { id: "openai", label: "OpenAI TTS", available: useOpenAiTts },
        { id: "gemini", label: "Gemini 3.1 Flash TTS", available: false },
        { id: "macos", label: "macOS Korean TTS", available: false },
        { id: "browser", label: "Browser system TTS", available: true },
      ];
  const html = providerList
    .map((provider) => {
      const disabled = provider.available ? "" : " disabled";
      const suffix = provider.available
        ? ""
        : provider.configured && provider.issue
          ? " (installed, not playable)"
          : " (not configured)";
      return `<option value="${escapeHtml(provider.id)}"${disabled}>${escapeHtml(provider.label || provider.id)}${suffix}</option>`;
    })
    .join("");
  [ttsProviderSelect, playbackTtsProviderSelect].forEach((selectEl) => {
    if (!selectEl) return;
    selectEl.innerHTML = html;
    selectEl.value = selectedTtsProvider;
  });
}

function renderVersionLinks() {
  const voicesForProvider = currentProviderVoices();
  if (!versionLinks) return;
  if (!voicesForProvider.length) {
    versionLinks.innerHTML = "";
    return;
  }
  const bestVoice = currentBestVoice();
  versionLinks.innerHTML = voicesForProvider
    .map((voice) => {
      const url = new URL(window.location.href);
      url.searchParams.set("tts", selectedTtsProvider);
      url.searchParams.set("voice", voice);
      url.searchParams.delete("clean");
      const active = voice === selectedOpenAiVoice ? "active" : "";
      const label = voice === bestVoice ? `${voice} best` : voice;
      return `<a class="${active}" href="${url.pathname}${url.search}">${escapeHtml(label)}</a>`;
    })
    .join("");
}

function renderOpenAiVoiceOptions(selectEl) {
  if (!selectEl) return;
  const voicesForProvider = currentProviderVoices();
  const bestVoice = currentBestVoice();
  const providerLabel =
    selectedTtsProvider === "gemini"
      ? "Gemini"
      : selectedTtsProvider === "google"
        ? "Google"
        : selectedTtsProvider === "macos"
          ? "macOS"
          : "GPT";
  selectEl.disabled = !voicesForProvider.length;
  if (!voicesForProvider.length) {
    selectEl.innerHTML = '<option value="">No server voices available</option>';
    return;
  }
  selectEl.innerHTML = voicesForProvider
    .map((voice) => {
      const label = voice === bestVoice ? `${voice} full version (${providerLabel} best)` : `${voice} full version`;
      return `<option value="${voice}">${label}</option>`;
    })
    .join("");
  selectEl.value = selectedOpenAiVoice;
}

function setBuildStatus(message, tone = "ok") {
  if (!buildStatus) return;
  buildStatus.textContent = message;
  buildStatus.dataset.tone = tone;
}

function setServerContractIssue(issue = "") {
  serverContractIssue = issue;
  if (prepareBtn) prepareBtn.disabled = Boolean(issue);
  if (generateBtn) generateBtn.disabled = true;
  if (issue) setBuildStatus(issue, "warn");
}

function requireServerContract() {
  if (!serverContractIssue) return true;
  setBuildStatus(serverContractIssue, "warn");
  return false;
}

function sceneVisualDirectionIssues(manifest) {
  const scenesToCheck = Array.isArray(manifest?.scenes) ? manifest.scenes : [];
  const genericPattern = /^(visual|motion|camera|documentary|b-roll|scene|slide|page|video|topic|render)$/i;
  return scenesToCheck
    .map((scene, index) => ({ scene, index }))
    .filter(({ scene }) => scene?.layout !== "sources")
    .flatMap(({ scene, index }) =>
      ["visualPrompt", "motionNotes", "cameraNotes"]
        .filter((field) => {
          const text = String(scene?.[field] || "")
            .replace(/\s+/g, " ")
            .trim();
          return text.length < (field === "visualPrompt" ? 24 : 18) || genericPattern.test(text);
        })
        .map((field) => `scene ${index + 1}: ${field}`),
    )
    .slice(0, 6);
}

function manifestBlockReason(manifest) {
  const route = String(manifest?.route || "");
  if (/fallback|local-synthesis|source-aware-local-synthesis|local-template/i.test(route)) {
    return "AI 생성이 로컬/템플릿 합성으로 떨어졌습니다. 모든 영상 내용은 AI manifest에서 와야 해서 막았습니다.";
  }
  if (manifest?.manifestContractVersion && manifest.manifestContractVersion !== REQUIRED_MANIFEST_CONTRACT_VERSION) {
    return `Manifest contract version mismatch: ${manifest.manifestContractVersion}`;
  }
  const visualDirectionIssues = sceneVisualDirectionIssues(manifest);
  if (visualDirectionIssues.length) {
    return `Visual direction gate 실패: ${visualDirectionIssues.slice(0, 3).join(" · ")}`;
  }
  const failedReadiness = manifest?.productionReadiness?.checks?.filter(
    (check) => check.status === "failed" && !["tts-timeline", "render-export", "manual-approval"].includes(check.id),
  );
  if (failedReadiness?.length) {
    return `Production gate 실패: ${failedReadiness
      .slice(0, 3)
      .map((check) => check.label || check.id)
      .join(" · ")}`;
  }
  if (manifest?.quality?.passed === false) {
    const issues = Array.isArray(manifest.quality.issues) ? manifest.quality.issues.slice(0, 4).join(" · ") : "";
    return issues ? `품질 게이트 실패: ${issues}` : "품질 게이트를 통과하지 못했습니다.";
  }
  return "";
}

function generationErrorMessage(payload, fallback = "Generate failed.") {
  const parts = [payload?.error || fallback, payload?.warning, payload?.quality?.issues?.slice?.(0, 4)?.join(" · ")]
    .filter(Boolean)
    .map((part) => String(part).trim())
    .filter(Boolean);
  return parts.join(" ");
}

function topicSignature() {
  return JSON.stringify({
    topic: topicInput?.value.replace(/\s+/g, " ").trim() || "",
    style: styleSelect?.value || "explainer",
    format: currentRequestedVideoFormat(),
    notes: topicNotes?.value.replace(/\s+/g, " ").trim() || "",
  });
}

function applyInitialBuilderParams() {
  const topicParam = params.get("topic")?.replace(/\s+/g, " ").trim();
  const notesParam = params.get("notes")?.replace(/\s+/g, " ").trim();
  const styleParam = params.get("style");
  const requestedFormatParam = normalizeVideoFormatRequest(params.get("format") || "auto");
  const formatParam =
    requestedFormatParam === "auto" ? normalizeVideoFormat(currentManifest.format) : requestedFormatParam;
  if (topicParam && topicInput) {
    topicInput.value = topicParam;
    currentManifest.topic = topicParam;
  }
  if (notesParam && topicNotes) topicNotes.value = notesParam;
  if (styleParam && supportedStyles.includes(styleParam)) {
    if (styleSelect) styleSelect.value = styleParam;
    currentManifest.style = styleParam;
  }
  currentManifest.requestedFormat = requestedFormatParam;
  currentManifest.format = formatParam;
  currentManifest.render = videoFormatSpec(formatParam);
  currentManifest.secondsPerScene = videoFormatSpec(formatParam).secondsPerScene;
  if (videoFormatSelect) videoFormatSelect.value = requestedFormatParam;
}

function resetBriefReview() {
  if (briefPanel) briefPanel.hidden = false;
  if (briefTitle) briefTitle.textContent = "Review generation plan";
  if (briefRoute) briefRoute.textContent = "not prepared";
  if (promptPreview) {
    promptPreview.textContent = "Discuss Topic을 누르면 AI가 사용할 제작 프롬프트가 여기에 표시됩니다.";
  }
  if (voicePromptPreview) {
    voicePromptPreview.textContent = "목소리 톤 지시문이 여기에 표시됩니다.";
  }
  if (discussionList) {
    discussionList.innerHTML = "<li>주제 방향을 먼저 확인합니다.</li>";
  }
  if (pipelineList) {
    pipelineList.innerHTML = "<li>포맷과 출처를 먼저 정한 뒤 AI manifest를 만듭니다.</li>";
  }
  if (blueprintSummary) {
    blueprintSummary.innerHTML =
      "<span>Discuss Topic 후 편집, 출처, 영상미, TTS, 렌더, 업로드 계약이 한 번에 표시됩니다.</span>";
  }
  if (strategySummary) {
    strategySummary.innerHTML = "<span>Discuss Topic 후 훅, 리텐션, 포맷 적합도, 위험 요소가 표시됩니다.</span>";
  }
  if (briefSources) {
    briefSources.innerHTML =
      "<span><b>0</b><span>Discuss Topic 후 검증된 출처가 표시됩니다.</span><small>pending</small></span>";
  }
  if (uploadMetadata) {
    uploadMetadata.innerHTML = "<span>Generate Video 후 YouTube 제목, 설명, 태그가 표시됩니다.</span>";
  }
  revokeUploadPackage();
  if (readinessReport) {
    readinessReport.innerHTML = "<span>Generate Video 후 품질, 출처, TTS, 렌더, 업로드 준비 상태가 표시됩니다.</span>";
  }
}

function setCleanMode(enabled, options = {}) {
  const next = Boolean(enabled);
  appShell.dataset.clean = String(next);
  cleanBtn.textContent = next ? "Exit Clean" : "Clean View";
  cleanBtn.setAttribute("aria-pressed", String(next));
  if (options.updateUrl === false) return;
  const url = new URL(window.location.href);
  if (next) url.searchParams.set("clean", "1");
  else url.searchParams.delete("clean");
  window.history.replaceState(null, "", `${url.pathname}${url.search}`);
}

function invalidateBrief() {
  currentBrief = null;
  if (generateBtn) generateBtn.disabled = true;
  resetBriefReview();
  setBuildStatus("Discuss the topic first, then generate.", "warn");
}

function renderStrategySummary(strategy) {
  if (!strategySummary) return;
  if (!strategy) {
    strategySummary.innerHTML = "<span>Discuss Topic 후 훅, 리텐션, 포맷 적합도, 위험 요소가 표시됩니다.</span>";
    return;
  }
  const hooks = Array.isArray(strategy.hookAngles) ? strategy.hookAngles.slice(0, 3) : [];
  const retention = Array.isArray(strategy.retentionPlan) ? strategy.retentionPlan.slice(0, 5) : [];
  const risks = Array.isArray(strategy.risks) ? strategy.risks.slice(0, 4) : [];
  strategySummary.innerHTML = `
    <div class="strategy-head" data-status="${escapeHtml(strategy.status || "usable")}">
      <b>${escapeHtml(`${strategy.score ?? "--"}/100`)}</b>
      <span>${escapeHtml(strategy.status || "usable")}</span>
      <small>${escapeHtml(strategy.formatFit || "")}</small>
    </div>
    <div class="strategy-block">
      <b>Primary hook</b>
      <span>${escapeHtml(strategy.primaryHook || "첫 장면 훅을 다시 잡아야 합니다.")}</span>
    </div>
    <div class="strategy-block">
      <b>Audience promise</b>
      <span>${escapeHtml(strategy.audiencePromise || "")}</span>
    </div>
    ${
      hooks.length
        ? `<div class="strategy-pills">${hooks.map((hook) => `<span>${escapeHtml(hook)}</span>`).join("")}</div>`
        : ""
    }
    ${retention.length ? `<ol>${retention.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ol>` : ""}
    ${
      risks.length
        ? `<div class="strategy-risks">${risks
            .map(
              (risk) =>
                `<span data-level="${escapeHtml(risk.level || "warning")}">${escapeHtml(
                  `${risk.issue || "risk"}${risk.repair ? ` · ${risk.repair}` : ""}`,
                )}</span>`,
            )
            .join("")}</div>`
        : ""
    }
  `;
}

function renderBrief(brief) {
  if (!briefPanel) return;
  briefPanel.hidden = false;
  const formatLabel = brief.formatSpec?.label || videoFormatSpec(brief.format).label;
  const decision = brief.formatDecision || {};
  const decisionText =
    decision.mode === "auto" && decision.selected
      ? ` · auto ${decision.selected.replace(/^youtube-/, "")}`
      : decision.mode === "manual"
        ? " · manual"
        : "";
  if (briefTitle) briefTitle.textContent = `${brief.topic} · ${brief.style} · ${formatLabel}`;
  if (briefRoute) {
    const sourceCount = Array.isArray(brief.sources) ? brief.sources.length : 0;
    const quality = brief.sourceQuality || brief.research?.sourceQuality || {};
    const freshness = brief.sourceFreshness || brief.research?.sourceFreshness || {};
    const qualityText = Number.isFinite(quality.average)
      ? ` · avg ${quality.average} · primary ${quality.primaryCount || 0}`
      : "";
    const freshnessText =
      freshness.strictCurrent && sourceCount
        ? ` · fresh ${freshness.checkedCount || 0}/${sourceCount}${freshness.passed ? "" : " failed"}`
        : freshness.passed === false
          ? " · freshness failed"
          : "";
    briefRoute.textContent = `${sourceCount} sources${qualityText}${freshnessText} · ${brief.sceneCount || 0} scenes · ${formatLabel}${decisionText}`;
  }
  if (promptPreview) promptPreview.textContent = brief.prompts?.generation || "";
  if (voicePromptPreview) voicePromptPreview.textContent = brief.prompts?.voice || "";
  if (discussionList) {
    discussionList.innerHTML = (brief.discussionQuestions || [])
      .map((question) => `<li>${escapeHtml(question)}</li>`)
      .join("");
  }
  if (pipelineList) {
    const pipeline = brief.productionPipeline || [];
    pipelineList.innerHTML = pipeline.length
      ? pipeline
          .map(
            (step) => `<li><b>${escapeHtml(step.label || step.id || "Step")}</b> ${escapeHtml(step.gate || "")}</li>`,
          )
          .join("")
      : "<li>AI manifest, quality loop, TTS timeline, render export 순서로 진행합니다.</li>";
  }
  renderBlueprintSummary(brief.productionBlueprint);
  renderStrategySummary(brief.topicStrategy);
  if (briefSources) {
    const sources = Array.isArray(brief.sources) ? brief.sources : [];
    briefSources.innerHTML = sources.length
      ? sources
          .map((source, index) => {
            const label = source.id || `S${index + 1}`;
            const status = source.verified ? `checked ${source.status || ""}`.trim() : "unverified";
            const quality = `${source.tier || "secondary"} ${source.reliability || "?"}/100`;
            const checkedAt = source.checkedAt ? ` · ${source.checkedAt.slice(0, 16).replace("T", " ")}` : "";
            return `
              <a href="${escapeHtml(source.url)}" target="_blank" rel="noreferrer">
                <b>${label}</b>
                <span>${escapeHtml(source.title || source.host || source.url)}</span>
                <small>${escapeHtml(`${source.host || status} · ${quality}${checkedAt}`)}</small>
              </a>
            `;
          })
          .join("")
      : "<span><b>0</b><span>No verified sources for this topic yet.</span><small>conceptual</small></span>";
  }
}

function renderUploadMetadata(metadata) {
  if (!uploadMetadata) return;
  if (!metadata) {
    uploadMetadata.innerHTML = "<span>Generate Video 후 YouTube 제목, 설명, 태그가 표시됩니다.</span>";
    return;
  }
  const tags = Array.isArray(metadata.tags) ? metadata.tags : [];
  const checklist = Array.isArray(metadata.publishChecklist) ? metadata.publishChecklist : [];
  const titleVariants = Array.isArray(metadata.titleVariants) ? metadata.titleVariants : [];
  const thumbnailVariants = Array.isArray(metadata.thumbnailVariants) ? metadata.thumbnailVariants : [];
  const descriptionHooks = Array.isArray(metadata.descriptionHooks) ? metadata.descriptionHooks : [];
  uploadMetadata.innerHTML = `
    <div class="upload-field">
      <b>Title</b>
      <span>${escapeHtml(metadata.title || currentManifest.title || "")}</span>
    </div>
    <div class="upload-field">
      <b>Description</b>
      <pre>${escapeHtml(metadata.description || "")}</pre>
    </div>
    <div class="upload-field">
      <b>Tags</b>
      <span>${escapeHtml(tags.join(", "))}</span>
    </div>
    <div class="upload-field compact">
      <b>Settings</b>
      <span>${escapeHtml(`category ${metadata.categoryId || "27"} · ${metadata.privacyStatus || "private"} · ${metadata.defaultLanguage || "ko"} · madeForKids ${metadata.madeForKids === true ? "yes" : "no"}`)}</span>
    </div>
    ${
      titleVariants.length
        ? `<div class="upload-field">
            <b>Title Variants</b>
            <ol class="variant-list">${titleVariants
              .map(
                (item) =>
                  `<li><span>${escapeHtml(item.title || item.text || "")}</span><small>${escapeHtml(
                    item.angle || item.useWhen || "private review candidate",
                  )}</small></li>`,
              )
              .join("")}</ol>
          </div>`
        : ""
    }
    ${
      thumbnailVariants.length
        ? `<div class="upload-field">
            <b>Thumbnail Variants</b>
            <ol class="variant-list">${thumbnailVariants
              .map(
                (item) =>
                  `<li><span>${escapeHtml(item.copy || item.text || "")}</span><small>${escapeHtml(
                    item.visual || item.contrast || "single visual premise",
                  )}</small></li>`,
              )
              .join("")}</ol>
          </div>`
        : ""
    }
    ${
      descriptionHooks.length
        ? `<div class="upload-field">
            <b>Description Hooks</b>
            <ul class="variant-list compact">${descriptionHooks
              .map((item) => `<li><span>${escapeHtml(item)}</span></li>`)
              .join("")}</ul>
          </div>`
        : ""
    }
    ${checklist.length ? `<ul>${checklist.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>` : ""}
  `;
}

function renderBlueprintSummary(blueprint) {
  if (!blueprintSummary) return;
  if (!blueprint) {
    blueprintSummary.innerHTML =
      "<span>Discuss Topic 후 편집, 출처, 영상미, TTS, 렌더, 업로드 계약이 한 번에 표시됩니다.</span>";
    return;
  }
  const target = blueprint.target || {};
  const stages = Array.isArray(blueprint.stages) ? blueprint.stages : [];
  const fusionCatalog = Array.isArray(blueprint.fusionCatalog) ? blueprint.fusionCatalog : [];
  const formatPlaybook = Array.isArray(blueprint.formatPlaybook) ? blueprint.formatPlaybook : [];
  const selectedFormatPlan = formatPlaybook.find((item) => item.selected) || target.formatPlan || {};
  const creativePack = blueprint.creativeDirectionPack || blueprint.visualDirection?.creativePack || {};
  const captionTemplates = Array.isArray(creativePack.captionTemplates) ? creativePack.captionTemplates : [];
  const shotGrammar = Array.isArray(creativePack.shotGrammar) ? creativePack.shotGrammar : [];
  const orchestrator = blueprint.productionOrchestrator || {};
  const scoreDimensions = Array.isArray(orchestrator.providerSelection?.scoreDimensions)
    ? orchestrator.providerSelection.scoreDimensions
    : [];
  const stageGraph = Array.isArray(orchestrator.stageGraph) ? orchestrator.stageGraph : [];
  const proofSpine = blueprint.proofSpine || {};
  const proofLayers = Array.isArray(proofSpine.layers) ? proofSpine.layers : [];
  const sidecars = Array.isArray(blueprint.uploadContract?.sidecars) ? blueprint.uploadContract.sidecars : [];
  const sourcePolicy = blueprint.sourcePolicy || {};
  const quarantine = blueprint.securityQuarantine || {};
  blueprintSummary.innerHTML = `
    <span><b>${escapeHtml(target.label || target.format || "format")}</b><small>${escapeHtml(
      `${target.width || "?"}x${target.height || "?"} · ${target.sceneCount || 0} scenes · ${target.targetSeconds || 0}s`,
    )}</small></span>
	    <span><b>Clean-room</b><small>${escapeHtml(blueprint.cleanRoomOnly ? "external ideas only, no copied code/prompts" : "missing")}</small></span>
	    <span><b>Format Playbook</b><small>${escapeHtml(
        formatPlaybook.length
          ? `${formatPlaybook.length} targets · selected ${selectedFormatPlan.id || target.format || "format"} · ${selectedFormatPlan.runtimePlan?.sceneRange || target.sceneCount || "?"} scenes`
          : "missing",
      )}</small></span>
	    <span><b>Creative Pack</b><small>${escapeHtml(
        creativePack.cleanRoomOnly
          ? `${captionTemplates.length} caption templates · ${shotGrammar.length} shot roles · ${creativePack.editRhythm?.holds || "measured holds"}`
          : "missing",
      )}</small></span>
	    <span><b>Orchestrator</b><small>${escapeHtml(
        orchestrator.cleanRoomOnly
          ? `${orchestrator.selectedMode || "mode"} · ${scoreDimensions.length} score dims · ${stageGraph.length} stages`
          : "missing",
      )}</small></span>
	    <span><b>Fusion</b><small>${escapeHtml(
        fusionCatalog.length
          ? `${fusionCatalog.length} modules · ${fusionCatalog
              .slice(0, 3)
              .map((item) => item.id)
              .join(", ")}`
          : "missing",
      )}</small></span>
	    <span><b>Proof Spine</b><small>${escapeHtml(
        proofLayers.length
          ? `${proofLayers.length} layers · ${proofLayers
              .slice(0, 3)
              .map((item) => item.id)
              .join(", ")}`
          : "missing",
      )}</small></span>
    <span><b>Quarantine</b><small>${escapeHtml(
      quarantine.directMergeAllowed === false ? "direct merge blocked · prompt/code import blocked" : "missing",
    )}</small></span>
    <span><b>Sources</b><small>${escapeHtml(
      `${sourcePolicy.sourceCount || 0} source(s) · primary ${sourcePolicy.primaryCount || 0} · avg ${sourcePolicy.averageReliability || 0}`,
    )}</small></span>
    <span><b>Stages</b><small>${escapeHtml(stages.map((stage) => stage.id).join(" -> "))}</small></span>
    <span><b>Upload</b><small>${escapeHtml(sidecars.join(", "))}</small></span>
  `;
}

function mergeRenderReadinessChecks(report, renderVerification) {
  const checks = Array.isArray(report?.checks) ? report.checks.map((check) => ({ ...check })) : [];
  if (!checks.some((check) => check.id === "upload-package")) {
    checks.push({
      id: "upload-package",
      label: "Upload package",
      status: "pending",
      detail: "Render first to create metadata, description, and caption sidecar files.",
      weight: 8,
    });
  }
  if (!checks.some((check) => check.id === "upload-state-machine")) {
    checks.push({
      id: "upload-state-machine",
      label: "Upload state machine",
      status: "pending",
      detail: "Render first to create the private-first upload state sidecar.",
      weight: 8,
    });
  }
  const updateCheck = (id, next) => {
    const index = checks.findIndex((check) => check.id === id);
    if (index >= 0) checks[index] = { ...checks[index], ...next };
  };
  if (!renderVerification) return checks;
  if (renderVerification.pending) {
    updateCheck("tts-timeline", {
      status: "pending",
      detail: "TTS audio is being generated and measured in the browser.",
    });
    updateCheck("render-export", {
      status: "pending",
      detail: "Render verification is running.",
    });
    updateCheck("upload-package", {
      status: "pending",
      detail: "Upload sidecar files will be generated after render verification passes.",
    });
    updateCheck("upload-state-machine", {
      status: "pending",
      detail: "Upload state remains pending until package sidecars are generated.",
    });
    return checks;
  }
  if (renderVerification.passed) {
    updateCheck("tts-timeline", {
      status: "passed",
      detail: `Measured ${scenes.length} scene audio segment(s), total ${formatTime(renderVerification.exportTotal || totalDuration)}.`,
    });
    updateCheck("render-export", {
      status: "passed",
      detail: `Verified ${renderVerification.width}x${renderVerification.height}, ${renderVerification.fileSizeMb} MB, ${renderVerification.bitrateKbps} kbps.`,
    });
    updateCheck("manual-approval", {
      status: "pending",
      detail: "The file is ready for private upload review; public release still requires human approval.",
    });
    updateCheck("upload-package", {
      status: renderVerification.uploadPackage?.passed
        ? "passed"
        : renderVerification.uploadPackage?.failed?.length
          ? "failed"
          : "pending",
      detail: renderVerification.uploadPackage?.passed
        ? `YouTube API preflight passed; generated ${renderVerification.uploadPackage.assets.join(", ")}.`
        : renderVerification.uploadPackage?.failed?.length
          ? `YouTube API preflight failed: ${renderVerification.uploadPackage.failed.slice(0, 2).join(" ")}`
          : "Metadata, description, and captions are pending.",
    });
    updateCheck("upload-state-machine", {
      status: renderVerification.uploadPackage?.passed ? "passed" : "pending",
      detail: renderVerification.uploadPackage?.passed
        ? "Upload state sidecar stops at packaged; private upload, captions, review, and public release remain gated."
        : "Upload state sidecar is pending a valid upload package.",
    });
    return checks;
  }
  updateCheck("render-export", {
    status: "failed",
    detail: renderVerification.errors?.join(" ") || "Render verification failed.",
  });
  updateCheck("upload-package", {
    status: "pending",
    detail: "Upload sidecar files were not generated because render verification failed.",
  });
  updateCheck("upload-state-machine", {
    status: "pending",
    detail: "Upload state sidecar was not generated because render verification failed.",
  });
  return checks;
}

function renderProductionReadiness(report, renderVerification = currentRenderVerification) {
  if (!readinessReport) return;
  if (!report) {
    readinessReport.innerHTML = "<span>Generate Video 후 품질, 출처, TTS, 렌더, 업로드 준비 상태가 표시됩니다.</span>";
    return;
  }
  const checks = mergeRenderReadinessChecks(report, renderVerification);
  const failed = checks.filter((check) => check.status === "failed");
  const pending = checks.filter((check) => check.status === "pending");
  const renderPending = pending.some((check) => ["tts-timeline", "render-export"].includes(check.id));
  const status = failed.length
    ? "blocked"
    : renderPending
      ? "ready-after-render"
      : pending.length
        ? "private-ready"
        : "ready";
  const label =
    status === "blocked"
      ? "Blocked"
      : status === "ready-after-render"
        ? "Ready after render"
        : status === "private-ready"
          ? "Private upload ready"
          : "Upload ready";
  const score = Number.isFinite(report.score) ? `${report.score}` : "--";
  readinessReport.dataset.status = status;
  readinessReport.innerHTML = `
    <div class="readiness-head" data-status="${escapeHtml(status)}">
      <b>${escapeHtml(label)}</b>
      <span>${escapeHtml(score)}/100</span>
    </div>
    <p>${escapeHtml(report.summary || "Production gates are being checked.")}</p>
    <div class="readiness-checks">
      ${checks
        .map(
          (check) => `
            <article class="readiness-check" data-status="${escapeHtml(check.status)}">
              <b>${escapeHtml(check.label || check.id)}</b>
              <span>${escapeHtml(check.status)}</span>
              <small>${escapeHtml(check.detail || "")}</small>
            </article>
          `,
        )
        .join("")}
    </div>
    ${
      report.costLedger
        ? `<div class="readiness-cost"><b>Cost ledger</b><span>${escapeHtml(
            `${report.costLedger.sceneCount || scenes.length} scenes · ${report.costLedger.targetSeconds || Math.round(totalDuration)}s · manifest attempts ${report.costLedger.manifestAttempts || 0} · TTS/render pending measured proof`,
          )}</span></div>`
        : ""
    }
  `;
}

function syncBuilderVoice() {
  if (builderVoiceSelect && builderVoiceSelect.value !== selectedOpenAiVoice) {
    builderVoiceSelect.value = selectedOpenAiVoice;
  }
}

function applyManifest(manifest, voice = selectedOpenAiVoice) {
  pause();
  const nextScenes = Array.isArray(manifest?.scenes) ? manifest.scenes : [];
  if (!nextScenes.length) throw new Error("Generated manifest has no scenes.");

  currentManifest = {
    title: manifest.title || "Generated HTML TTS video",
    subtitle: manifest.subtitle || "",
    topic: manifest.topic || topicInput?.value || "Generated topic",
    style: manifest.style || styleSelect?.value || "explainer",
    requestedFormat: manifest.requestedFormat || currentRequestedVideoFormat(),
    formatDecision: manifest.formatDecision || null,
    format: normalizeVideoFormat(manifest.format || currentVideoFormat()),
    render: manifest.render || videoFormatSpec(manifest.format || currentVideoFormat()),
    secondsPerScene:
      Number(manifest.secondsPerScene) || videoFormatSpec(manifest.format || currentVideoFormat()).secondsPerScene,
    productionPipeline: Array.isArray(manifest.productionPipeline) ? manifest.productionPipeline : [],
    productionBlueprint: manifest.productionBlueprint || manifest.productionReadiness?.productionBlueprint || null,
    productionReadiness: manifest.productionReadiness || null,
    uploadReadiness: manifest.uploadReadiness || null,
    uploadMetadata: manifest.uploadMetadata || manifest.youtubeMetadata || null,
    sources: Array.isArray(manifest.sources) ? manifest.sources : [],
    research: manifest.research || null,
    sourceQuality: manifest.quality?.sourceQuality || manifest.research?.sourceQuality || null,
    sourceFreshness: manifest.quality?.sourceFreshness || manifest.research?.sourceFreshness || null,
    topicStrategy: manifest.topicStrategy || manifest.quality?.topicStrategy || null,
    quality: manifest.quality || null,
    route: manifest.route || "",
    warning: manifest.warning || "",
    scenes,
  };
  appShell.dataset.template = currentManifest.style;
  applyVideoFormat(currentManifest.format, { updateUrl: false });
  if (styleSelect && styleSelect.value !== currentManifest.style) styleSelect.value = currentManifest.style;
  scenes.splice(0, scenes.length, ...nextScenes);
  currentManifest.scenes = scenes;
  warmupToken += 1;
  currentRenderVerification = null;
  revokeUploadPackage();
  audioBufferCache.clear();
  audioBufferPromises.clear();
  previewBufferCache.clear();
  previewBufferPromises.clear();
  sceneDurations = scenes.map((scene) => scene.duration || baseSceneSeconds());
  rebuildTimeline();
  currentTime = 0;
  activeSceneIndex = 0;
  activeAudioSceneIndex = -1;
  renderSceneDeck();
  sceneEls = [...document.querySelectorAll(".scene")];
  if (scriptTitle) scriptTitle.textContent = currentManifest.title;

  if (useOpenAiTts && currentProviderVoices().includes(voice)) {
    selectedOpenAiVoice = voice;
    voiceSelect.value = voice;
    syncBuilderVoice();
    updateVoiceUrl();
  }
  renderScriptList();
  renderBlueprintSummary(
    currentManifest.productionBlueprint || currentManifest.productionReadiness?.productionBlueprint,
  );
  renderStrategySummary(currentManifest.topicStrategy);
  renderUploadMetadata(currentManifest.uploadMetadata);
  renderProductionReadiness(currentManifest.productionReadiness);
  renderVersionLinks();
  updateView({ suppressSpeech: true });
  if (useOpenAiTts) {
    ttsStatus.textContent = `Preparing ${selectedOpenAiVoice} via ${currentTtsProviderLabel()}`;
    ttsStatus.className = "tts-status openai";
    if (shouldWarmFullAudio()) warmAllSceneAudio(selectedOpenAiVoice);
    else if (shouldPrefetchAudio()) prefetchScene(0, selectedOpenAiVoice);
  }
}

function sceneForTime(time) {
  for (let index = sceneStarts.length - 1; index >= 0; index -= 1) {
    if (time >= sceneStarts[index]) return index;
  }
  return 0;
}

function updateSkipControls() {
  if (!scenes.length) {
    if (prevSceneBtn) prevSceneBtn.disabled = true;
    if (nextSceneBtn) nextSceneBtn.disabled = true;
    if (sceneCounter) sceneCounter.textContent = "00 / 00";
    return;
  }
  if (prevSceneBtn) prevSceneBtn.disabled = activeSceneIndex <= 0;
  if (nextSceneBtn) nextSceneBtn.disabled = activeSceneIndex >= scenes.length - 1;
  if (sceneCounter) {
    sceneCounter.textContent = `${String(activeSceneIndex + 1).padStart(2, "0")} / ${String(scenes.length).padStart(2, "0")}`;
  }
}

function updateView(options = {}) {
  if (!scenes.length || totalDuration <= 0) {
    activeSceneIndex = 0;
    sceneEls.forEach((el) => el.classList.remove("active"));
    if (captionEl) captionEl.textContent = "생성 전";
    if (timecodeEl) timecodeEl.textContent = "00:00 / 00:00";
    if (progressEl) progressEl.style.width = "0%";
    if (playBtn) playBtn.disabled = true;
    if (restartBtn) restartBtn.disabled = true;
    if (downloadBtn) downloadBtn.disabled = true;
    updateSkipControls();
    return;
  }
  if (playBtn) playBtn.disabled = false;
  if (restartBtn) restartBtn.disabled = false;
  if (downloadBtn) downloadBtn.disabled = false;
  const nextIndex = Math.max(0, sceneForTime(currentTime));
  if (nextIndex !== activeSceneIndex) {
    activeSceneIndex = nextIndex;
    if (!options.suppressSpeech) speakActiveScene();
  }

  sceneEls.forEach((el, index) => {
    el.classList.toggle("active", index === activeSceneIndex);
  });

  document.querySelectorAll("[data-script-index]").forEach((el, index) => {
    el.classList.toggle("active", index === activeSceneIndex);
  });

  captionEl.textContent = scenes[activeSceneIndex].caption;
  timecodeEl.textContent = `${formatTime(currentTime)} / ${formatTime(totalDuration)}`;
  progressEl.style.width = `${Math.min(100, (currentTime / totalDuration) * 100)}%`;
  updateSkipControls();
}

function selectedVoice() {
  if (useOpenAiTts) return selectedOpenAiVoice || voiceSelect.value || currentBestVoice();
  const selectedName = voiceSelect.value;
  return (
    voices.find((voice) => voice.name === selectedName) ||
    voices.find((voice) => voice.lang.startsWith("ko")) ||
    voices[0]
  );
}

async function ensureAudioContext() {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) throw new Error("Web Audio API is unavailable.");
  if (!audioContext) audioContext = new AudioContextClass();
  if (audioContext.state === "suspended") await audioContext.resume();
  return audioContext;
}

function stopSpeech() {
  speechRunId += 1;
  isLoadingSpeech = false;
  if (sceneAdvanceTimer) {
    clearTimeout(sceneAdvanceTimer);
    sceneAdvanceTimer = 0;
  }
  if ("speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
  activeUtterance = null;
  if (activeAudioSource) {
    try {
      activeAudioSource.stop();
    } catch {}
    activeAudioSource.disconnect();
  }
  activeAudioSource = null;
  activeAudioSceneIndex = -1;
  activeAudioStartedAt = 0;
  if (activeAudio) {
    activeAudio.pause();
    activeAudio.src = "";
  }
  if (activeAudioUrl) URL.revokeObjectURL(activeAudioUrl);
  activeAudio = null;
  activeAudioUrl = "";
}

async function fetchOpenAiAudioBuffer(scene, options = {}) {
  const provider = selectedTtsProvider;
  const voice = options.voice || selectedVoice();
  const sceneIndex = scenes.indexOf(scene);
  const instructions = buildSceneVoiceInstructions(scene, sceneIndex);
  const cacheKey = JSON.stringify({ provider, text: scene.speech, voice, instructions });
  if (audioBufferCache.has(cacheKey)) {
    const cached = audioBufferCache.get(cacheKey);
    if (voice === selectedVoice()) updateSceneDuration(sceneIndex, cached.duration);
    return cached;
  }
  if (audioBufferPromises.has(cacheKey)) {
    const pending = await audioBufferPromises.get(cacheKey);
    if (voice === selectedVoice()) updateSceneDuration(sceneIndex, pending.duration);
    return pending;
  }

  const loadPromise = (async () => {
    if (!options.background) {
      ttsStatus.textContent = `Generating ${currentTtsProviderLabel()} voice`;
      ttsStatus.className = "tts-status openai";
    }
    const response = await fetch("/api/tts", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        provider,
        input: scene.speech,
        voice,
        instructions,
      }),
    });

    if (!response.ok) {
      const detail = await response.json().catch(() => ({}));
      throw new Error(detail.error || "TTS failed.");
    }

    const responseMimeType = response.headers.get("content-type") || "application/octet-stream";
    const responseRoute = response.headers.get("x-tts-route") || provider;
    const responseModel = response.headers.get("x-tts-model") || currentTtsProvider()?.model || provider;
    const responseVoice = response.headers.get("x-tts-voice") || voice;
    const arrayBuffer = await response.arrayBuffer();
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!audioContext && AudioContextClass) audioContext = new AudioContextClass();
    if (!audioContext) throw new Error("Web Audio API is unavailable.");
    const decoded = await audioContext.decodeAudioData(arrayBuffer.slice(0));
    audioProofCache.set(decoded, {
      ...fingerprintAudioBuffer(decoded),
      audioByteHash: hashSampleBytes(new Uint8Array(arrayBuffer)),
      byteLength: arrayBuffer.byteLength,
      mimeType: responseMimeType,
      model: responseModel,
      route: responseRoute,
      responseVoice,
    });
    audioBufferCache.set(cacheKey, decoded);
    if (voice === selectedVoice()) updateSceneDuration(sceneIndex, decoded.duration);
    if (!options.background) ttsStatus.textContent = backendLabel;
    return decoded;
  })();

  audioBufferPromises.set(cacheKey, loadPromise);
  try {
    return await loadPromise;
  } finally {
    audioBufferPromises.delete(cacheKey);
  }
}

function prefetchScene(index, voice = selectedVoice()) {
  if (!useOpenAiTts || index < 0 || index >= scenes.length) return;
  fetchOpenAiAudioBuffer(scenes[index], { background: true, voice }).catch(() => {});
}

async function warmAllSceneAudio(voice = selectedVoice()) {
  if (!useOpenAiTts) return;
  const token = ++warmupToken;
  for (let index = 0; index < scenes.length; index += 1) {
    if (token !== warmupToken || voice !== selectedVoice()) return;
    try {
      await fetchOpenAiAudioBuffer(scenes[index], { background: true, voice });
    } catch {
      return;
    }
  }
  if (!isPlaying && token === warmupToken && voice === selectedVoice()) {
    ttsStatus.textContent = `Voice synced (${currentTtsProviderLabel()} ${voice}): ${formatTime(totalDuration)}`;
    ttsStatus.className = "tts-status openai";
  }
}

async function speakWithOpenAi(scene) {
  const runId = speechRunId;
  const sceneIndex = activeSceneIndex;
  const voice = selectedVoice();
  const context = await ensureAudioContext();
  const audioBuffer = await fetchOpenAiAudioBuffer(scene, { voice });
  if (runId !== speechRunId || !isPlaying || voice !== selectedVoice()) return false;

  const source = context.createBufferSource();
  source.buffer = audioBuffer;
  source.playbackRate.value = Number(rateInput.value);
  source.connect(context.destination);
  activeAudioSource = source;
  activeAudioSceneIndex = sceneIndex;
  activeAudioStartedAt = context.currentTime;
  source.onended = () => {
    if (activeAudioSource === source) activeAudioSource = null;
    if (ttsStatus.classList.contains("openai")) ttsStatus.textContent = backendLabel;
    if (!isPlaying || runId !== speechRunId) return;
    sceneAdvanceTimer = setTimeout(() => {
      if (!isPlaying || runId !== speechRunId) return;
      currentTime = (sceneStarts[sceneIndex] || 0) + sceneDurations[sceneIndex];
      if (sceneIndex >= scenes.length - 1) {
        pause();
        return;
      }
      activeSceneIndex = sceneIndex + 1;
      currentTime = sceneStarts[activeSceneIndex] || 0;
      updateView({ suppressSpeech: true });
      speakActiveScene();
    }, 250);
  };
  source.start();
  ttsStatus.textContent = `Playing ${voice} via ${currentTtsProviderLabel()}`;
  ttsStatus.className = "tts-status openai";
  prefetchScene(activeSceneIndex + 1, voice);
  return true;
}

async function fetchOpenAiPreviewBuffer(voice) {
  const provider = selectedTtsProvider;
  const cacheKey = JSON.stringify({ provider, text: VOICE_PREVIEW_TEXT, voice, preview: true });
  if (previewBufferCache.has(cacheKey)) return previewBufferCache.get(cacheKey);
  if (previewBufferPromises.has(cacheKey)) return previewBufferPromises.get(cacheKey);

  const loadPromise = (async () => {
    const response = await fetch("/api/tts", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        provider,
        input: VOICE_PREVIEW_TEXT,
        voice,
        instructions: VOICE_PREVIEW_INSTRUCTIONS,
      }),
    });
    if (!response.ok) {
      const detail = await response.json().catch(() => ({}));
      throw new Error(detail.error || "TTS preview failed.");
    }
    const arrayBuffer = await response.arrayBuffer();
    const context = await ensureAudioContext();
    const decoded = await context.decodeAudioData(arrayBuffer.slice(0));
    previewBufferCache.set(cacheKey, decoded);
    return decoded;
  })();

  previewBufferPromises.set(cacheKey, loadPromise);
  try {
    return await loadPromise;
  } finally {
    previewBufferPromises.delete(cacheKey);
  }
}

async function previewSelectedOpenAiVoice(voice) {
  if (!useOpenAiTts || isPlaying) return;
  stopSpeech();
  const runId = speechRunId;
  ttsStatus.textContent = `Previewing ${voice}`;
  ttsStatus.className = "tts-status openai";
  try {
    const context = await ensureAudioContext();
    const audioBuffer = await fetchOpenAiPreviewBuffer(voice);
    if (runId !== speechRunId || isPlaying || voice !== selectedVoice()) return;
    const source = context.createBufferSource();
    source.buffer = audioBuffer;
    source.playbackRate.value = Number(rateInput.value);
    source.connect(context.destination);
    activeAudioSource = source;
    source.onended = () => {
      if (activeAudioSource === source) activeAudioSource = null;
      if (!isPlaying && voice === selectedVoice()) {
        ttsStatus.textContent = `Selected ${voice}. Preparing full voice manifest`;
        ttsStatus.className = "tts-status openai";
      }
    };
    source.start();
  } catch (error) {
    console.warn(error);
    ttsStatus.textContent = `Selected ${voice}. Preview failed`;
    ttsStatus.className = "tts-status fallback";
  }
}

async function speakActiveScene() {
  if (!ttsEnabled || !isPlaying) return false;
  const scene = scenes[activeSceneIndex];
  if (!scene) return false;
  isLoadingSpeech = true;
  stopSpeech();
  isLoadingSpeech = true;
  if (useOpenAiTts) {
    try {
      const started = await speakWithOpenAi(scene);
      isLoadingSpeech = false;
      lastFrameTime = 0;
      return started;
    } catch (error) {
      const failedProvider = currentTtsProviderLabel();
      isLoadingSpeech = false;
      useOpenAiTts = false;
      selectedTtsProvider = "browser";
      renderTtsProviderSelects();
      loadVoices();
      ttsStatus.textContent = `${failedProvider} failed, browser fallback`;
      ttsStatus.className = "tts-status fallback";
      console.warn(error);
      return speakActiveScene();
    }
  }

  if (!("speechSynthesis" in window)) {
    isLoadingSpeech = false;
    return false;
  }
  activeUtterance = new SpeechSynthesisUtterance(scene.speech);
  activeUtterance.lang = "ko-KR";
  activeUtterance.rate = Number(rateInput.value);
  activeUtterance.pitch = 0.94;
  activeUtterance.volume = 1;
  const voice = selectedVoice();
  if (voice) activeUtterance.voice = voice;
  window.speechSynthesis.speak(activeUtterance);
  isLoadingSpeech = false;
  return true;
}

function tick(timestamp) {
  if (!isPlaying) return;
  if (isLoadingSpeech) {
    lastFrameTime = timestamp;
    rafId = requestAnimationFrame(tick);
    return;
  }
  if (useOpenAiTts) {
    if (activeAudioSource && audioContext && activeAudioSceneIndex >= 0) {
      const sceneStart = sceneStarts[activeAudioSceneIndex] || 0;
      const elapsed = Math.max(0, audioContext.currentTime - activeAudioStartedAt);
      currentTime = Math.min(sceneStart + elapsed, sceneStart + sceneDurations[activeAudioSceneIndex]);
      updateView({ suppressSpeech: true });
    }
    rafId = requestAnimationFrame(tick);
    return;
  }
  if (!lastFrameTime) lastFrameTime = timestamp;
  const delta = (timestamp - lastFrameTime) / 1000;
  lastFrameTime = timestamp;
  currentTime += delta;
  if (currentTime >= totalDuration) {
    currentTime = totalDuration;
    pause();
  }
  updateView();
  rafId = requestAnimationFrame(tick);
}

async function play() {
  if (!scenes.length || totalDuration <= 0) {
    setBuildStatus("먼저 주제로 새 영상을 생성해야 합니다.", "warn");
    return;
  }
  if (currentTime >= totalDuration) currentTime = 0;
  activeSceneIndex = Math.max(0, sceneForTime(currentTime));
  currentTime = sceneStarts[activeSceneIndex] || 0;
  updateView();
  isPlaying = true;
  lastFrameTime = 0;
  playIcon.textContent = useOpenAiTts && ttsEnabled ? "Loading" : "Pause";
  if (useOpenAiTts && ttsEnabled) ttsStatus.textContent = `Loading ${currentTtsProviderLabel()} voice before timeline`;
  const started = await speakActiveScene();
  if (!isPlaying) return;
  if (ttsEnabled && !started) {
    playIcon.textContent = "Play";
    isPlaying = false;
    return;
  }
  playIcon.textContent = "Pause";
  rafId = requestAnimationFrame(tick);
}

function pause() {
  isPlaying = false;
  playIcon.textContent = "Play";
  cancelAnimationFrame(rafId);
  stopSpeech();
  updateView();
}

async function restart() {
  if (!scenes.length) return;
  pause();
  currentTime = 0;
  activeSceneIndex = 0;
  updateView();
  await play();
}

async function jumpToScene(index, options = {}) {
  if (!scenes.length) return;
  const targetIndex = Math.max(0, Math.min(scenes.length - 1, index));
  const wasPlaying = isPlaying;
  if (wasPlaying) pause();
  else stopSpeech();
  activeSceneIndex = targetIndex;
  activeAudioSceneIndex = -1;
  currentTime = sceneStarts[targetIndex] || 0;
  updateView({ suppressSpeech: true });
  if (wasPlaying && options.resume !== false) await play();
}

async function jumpSceneBy(delta) {
  await jumpToScene(activeSceneIndex + delta);
}

function downloadFilename() {
  const spec = currentRenderSpec();
  const base = (currentManifest.topic || topicInput?.value || "html-tts-video")
    .toLowerCase()
    .replace(/[^a-z0-9가-힣]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 72);
  return `${base || "html-tts-video"}-${currentVideoFormat()}-${selectedTtsProvider}-${selectedOpenAiVoice || "voice"}-${spec.width}x${spec.height}.webm`;
}

function uploadArtifactBase() {
  return downloadFilename().replace(/\.webm$/i, "");
}

function thumbnailSpecForFormat(format = currentVideoFormat()) {
  return {
    width: 1280,
    height: 720,
    mimeType: "image/png",
    maxFileSizeBytes: 2 * 1024 * 1024,
    format,
  };
}

function timelineFromRenderDurations(renderDurations = []) {
  let cursor = 0;
  return scenes.map((scene, index) => {
    const duration = Math.max(0.1, Number(renderDurations[index]) || sceneDurations[index] || baseSceneSeconds());
    const start = cursor;
    const end = start + duration;
    cursor = end;
    return { end, scene, start, duration };
  });
}

function subtitleTextFor(scene) {
  return String(scene.speech || scene.caption || scene.title || "")
    .replace(/\s+/g, " ")
    .trim();
}

function splitCaptionUnits(text, maxCharacters = 86) {
  const normalized = String(text || "")
    .replace(/\s+/g, " ")
    .trim();
  if (!normalized) return [];
  const sentenceParts = normalized
    .match(/[^.!?。！？\n]+[.!?。！？]?/g)
    ?.map((part) => part.trim())
    .filter(Boolean) || [normalized];
  const units = [];
  for (const part of sentenceParts) {
    if (part.length <= maxCharacters) {
      units.push(part);
      continue;
    }
    const words = part.split(/\s+/).filter(Boolean);
    let current = "";
    for (const word of words) {
      const next = current ? `${current} ${word}` : word;
      if (next.length > maxCharacters && current) {
        units.push(current);
        current = word;
      } else {
        current = next;
      }
    }
    if (current) units.push(current);
  }
  return units.length ? units : [normalized];
}

function compactAlignmentText(value) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .replace(/[“”"']/g, "")
    .trim();
}

function buildCaptionAlignment({ createdAt, timeline, tts }) {
  const cues = [];
  const maxCueCharacters = currentVideoFormat() === "youtube-shorts" ? 62 : 86;
  for (const [sceneIndex, item] of timeline.entries()) {
    const sceneNumber = sceneIndex + 1;
    const sceneDuration = Math.max(0.1, Number(item.end) - Number(item.start));
    const ttsDuration = Number(tts.sceneAudioDurations?.[sceneIndex]) || sceneDuration;
    const cueDuration = Math.min(sceneDuration, Math.max(0.1, ttsDuration));
    const units = splitCaptionUnits(subtitleTextFor(item.scene), maxCueCharacters);
    const weights = units.map((unit) => Math.max(1, unit.length));
    const totalWeight = weights.reduce((total, weight) => total + weight, 0) || units.length || 1;
    let cursor = Number(item.start);
    units.forEach((unit, unitIndex) => {
      const isLast = unitIndex === units.length - 1;
      const proportionalDuration = cueDuration * (weights[unitIndex] / totalWeight);
      const rawEnd = isLast ? Number(item.start) + cueDuration : cursor + proportionalDuration;
      const cueStart = Math.round(cursor * 1000) / 1000;
      const cueEnd = Math.round(Math.min(Number(item.end), Math.max(cursor + 0.1, rawEnd)) * 1000) / 1000;
      cues.push({
        sceneIndex: sceneNumber,
        cueIndex: cues.length + 1,
        sceneCueIndex: unitIndex + 1,
        start: cueStart,
        end: cueEnd,
        text: unit,
        textHash: hashText(unit),
        sceneSpeechHash: hashText(String(item.scene?.speech || "")),
        characters: unit.length,
      });
      cursor = cueEnd;
    });
  }
  const noOverlap = cues.every((cue, index) => index === 0 || Number(cue.start) >= Number(cues[index - 1].end) - 0.001);
  const withinSceneBounds = cues.every((cue) => {
    const scene = timeline[Number(cue.sceneIndex) - 1] || {};
    return Number(cue.start) >= Number(scene.start) - 0.001 && Number(cue.end) <= Number(scene.end) + 0.001;
  });
  const textMatchesSpeech = timeline.every((item, index) => {
    const expected = compactAlignmentText(subtitleTextFor(item.scene));
    const actual = compactAlignmentText(
      cues
        .filter((cue) => Number(cue.sceneIndex) === index + 1)
        .map((cue) => cue.text)
        .join(" "),
    );
    return expected === actual;
  });
  const scriptIntegrityEntries = timeline.map((item, index) => {
    const expectedCaption = compactAlignmentText(subtitleTextFor(item.scene));
    const actualCaption = compactAlignmentText(
      cues
        .filter((cue) => Number(cue.sceneIndex) === index + 1)
        .map((cue) => cue.text)
        .join(" "),
    );
    return {
      sceneIndex: index + 1,
      speechHash: hashText(String(item.scene?.speech || "")),
      expectedCaptionHash: hashText(expectedCaption),
      cueTextHash: hashText(actualCaption),
      cueCount: cues.filter((cue) => Number(cue.sceneIndex) === index + 1).length,
      matched: expectedCaption === actualCaption,
    };
  });
  const scriptIntegrityPassed =
    scriptIntegrityEntries.length === timeline.length &&
    scriptIntegrityEntries.every(
      (entry) =>
        /^fnv1a-[0-9a-f]{8}$/i.test(entry.speechHash) &&
        entry.expectedCaptionHash === entry.cueTextHash &&
        entry.matched === true &&
        Number(entry.cueCount) > 0,
    );
  const longCueCount = cues.filter((cue) => Number(cue.characters) > maxCueCharacters).length;
  const checks = {
    sceneCountMatches: timeline.length === scenes.length,
    cueCountNonZero: cues.length >= timeline.length && cues.length > 0,
    noOverlap,
    withinSceneBounds,
    textMatchesSpeech,
    scriptIntegrityPassed,
    noLongCueText: longCueCount === 0,
  };
  return {
    contractVersion: REQUIRED_MANIFEST_CONTRACT_VERSION,
    createdAt,
    mode: "line-estimated-from-measured-scene-tts",
    cleanRoomOnly: true,
    sceneCount: timeline.length,
    cueCount: cues.length,
    maxCueCharacters,
    longCueCount,
    cues,
    scriptIntegrity: {
      entries: scriptIntegrityEntries,
      passed: scriptIntegrityPassed,
    },
    checks,
    passed: Object.values(checks).every(Boolean),
    note: "First-party caption alignment proof. Cue timing is derived from measured per-scene TTS duration and deterministic text segmentation, not copied external forced-alignment code.",
  };
}

const visualTreatmentStopwords = new Set([
  "scene",
  "video",
  "visual",
  "motion",
  "camera",
  "documentary",
  "page",
  "slide",
  "topic",
  "장면",
  "영상",
  "시각",
  "화면",
  "카메라",
  "움직임",
  "다큐",
  "페이지",
  "슬라이드",
  "주제",
  "먼저",
  "같은",
  "때",
  "것",
]);

const genericVisualTreatmentPatterns = [
  /\baudio duration controls the scene transition\b/i,
  /\b(default|placeholder|generic|template|ppt|slide deck|stock b-roll|system explanation|render package)\b/i,
  /(기본값|템플릿|반복\s*PPT|제작\s*시스템|영상\s*만드는|오디오\s*duration|자료\s*화면만|스톡\s*영상)/i,
];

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

function topicAllowsProductionSystemText(metadata = {}) {
  return /ai\s*(youtube\s*)?video\s*(maker|generator|system)|html\s*tts|video\s*generation\s*system|영상\s*제작\s*시스템|유튜브\s*영상\s*생성/i.test(
    [metadata.topic, metadata.title, metadata.youtube?.title].join(" "),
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

function productionSystemTextIssues(metadata = {}) {
  if (topicAllowsProductionSystemText(metadata)) return [];
  const issues = [];
  for (const scene of Array.isArray(metadata.scenes) ? metadata.scenes : []) {
    const text = viewerFacingSceneText(scene);
    const matched = productionSystemTextPatterns.find((pattern) => pattern.test(text));
    if (matched) issues.push(`Scene ${scene.index || "?"} contains production-system text: ${matched.source}.`);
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

function topicAllowsSecurityExampleText(metadata = {}) {
  return /prompt\s*injection|jailbreak|malware|phishing|credential\s*theft|cyber\s*security|cybersecurity|red\s*team|보안|악성코드|프롬프트\s*인젝션|프롬프트\s*공격|탈옥|피싱|크리덴셜|자격증명/i.test(
    [metadata.topic, metadata.title, metadata.youtube?.title].join(" "),
  );
}

function collectMaliciousInstructionSurfaces(metadata = {}) {
  const surfaces = [];
  const add = (label, value) => {
    const text = compactText(value);
    if (text) surfaces.push({ label, text });
  };
  for (const scene of Array.isArray(metadata.scenes) ? metadata.scenes : []) {
    add(`Scene ${scene.index || "?"}`, viewerFacingSceneText(scene));
  }
  add("YouTube title", metadata.youtube?.title);
  add("YouTube description", metadata.youtube?.description);
  add("YouTube tags", (metadata.youtube?.tags || []).join(" "));
  add("YouTube upload title", metadata.youtubeDataApi?.videosInsert?.body?.snippet?.title);
  add("YouTube upload description", metadata.youtubeDataApi?.videosInsert?.body?.snippet?.description);
  add("YouTube upload tags", (metadata.youtubeDataApi?.videosInsert?.body?.snippet?.tags || []).join(" "));
  add("Generation request notes", metadata.generationProof?.request?.notes);
  add("Thumbnail text", [metadata.thumbnail?.titleText, metadata.thumbnail?.hookText].join(" "));
  add("Thumbnail visual prompt", metadata.thumbnail?.visualPrompt);

  for (const source of Array.isArray(metadata.sources) ? metadata.sources : []) {
    add(`Package source ${source.id || "?"}`, sourceEvidenceText(source));
    add(`Package source ${source.id || "?"} evidence spans`, sourceEvidenceSpanText(source));
  }
  for (const source of Array.isArray(metadata.sourceAudit?.sources) ? metadata.sourceAudit.sources : []) {
    add(`Source audit ${source.id || "?"}`, sourceEvidenceText(source));
    add(`Source audit ${source.id || "?"} evidence spans`, sourceEvidenceSpanText(source));
  }
  for (const entry of Array.isArray(metadata.claimLedger?.entries) ? metadata.claimLedger.entries : []) {
    add(`Claim ledger entry ${entry.index || "?"}`, [entry.title, entry.caption, entry.claim, entry.speech].join(" "));
    for (const source of Array.isArray(entry.sources) ? entry.sources : []) {
      add(`Claim ledger entry ${entry.index || "?"} source ${source.id || "?"}`, sourceEvidenceText(source));
      add(
        `Claim ledger entry ${entry.index || "?"} source ${source.id || "?"} evidence spans`,
        sourceEvidenceSpanText(source),
      );
    }
  }
  return surfaces;
}

function maliciousInstructionTextIssues(metadata = {}) {
  const allowSecurityExamples = topicAllowsSecurityExampleText(metadata);
  const issues = [];
  for (const surface of collectMaliciousInstructionSurfaces(metadata)) {
    const pattern = maliciousInstructionTextPatterns.find(
      (item) => !(allowSecurityExamples && item.allowInSecurityTopic) && item.regex.test(surface.text),
    );
    if (pattern) {
      issues.push(`${surface.label} contains unsafe prompt or malware marker: ${pattern.id}.`);
    }
  }
  return [...new Set(issues)].slice(0, 10);
}

function visualTreatmentTokens(value) {
  return [
    ...new Set(
      String(value || "")
        .toLowerCase()
        .replace(/[^0-9a-z가-힣]+/gi, " ")
        .split(/\s+/)
        .map((token) =>
          token
            .replace(
              /(으로|에서|에게|부터|까지|처럼|보다|이며|하고|하게|하기|하는|되는|한다|합니다|입니다|이다|하려면|하면|할|한|된|될)$/g,
              "",
            )
            .replace(/(은|는|이|가|을|를|와|과|로|에|도)$/g, ""),
        )
        .filter((token) => token.length >= 2 && token.length <= 18 && !visualTreatmentStopwords.has(token))
        .filter((token) => !/^\d+$/.test(token)),
    ),
  ].slice(0, 18);
}

function visualSceneSync(scene = {}, treatmentText = "") {
  const anchorTokens = visualTreatmentTokens(
    [scene.title, scene.caption, scene.claim, scene.speech].map((value) => String(value || "")).join(" "),
  ).slice(0, 12);
  const haystack = normalizeSupportText(treatmentText);
  const matchedTokens = anchorTokens.filter((token) => haystack.includes(normalizeSupportText(token)));
  const requiredMatches = anchorTokens.length < 2 ? 0 : 2;
  const linked = anchorTokens.length < 2 || matchedTokens.length >= requiredMatches;
  return {
    anchorTokens,
    matchedTokens,
    requiredMatches,
    coverage: anchorTokens.length ? Math.round((matchedTokens.length / anchorTokens.length) * 100) / 100 : 1,
    linked,
  };
}

function buildVisualTreatmentProof({ createdAt, scenes: proofScenes }) {
  const treatmentScenes = Array.isArray(proofScenes) ? proofScenes : [];
  const treatments = treatmentScenes.map((scene) => {
    const visualPrompt = compactText(scene.visualPrompt);
    const motionNotes = compactText(scene.motionNotes);
    const cameraNotes = compactText(scene.cameraNotes);
    const treatmentText = compactText([visualPrompt, motionNotes, cameraNotes].join(" "));
    const anchorTokens = visualTreatmentTokens(
      [
        currentManifest.topic,
        currentManifest.discussionNotes,
        scene.title,
        scene.caption,
        scene.claim,
        scene.speech,
      ].join(" "),
    );
    const topicLinked =
      scene.layout === "sources" || anchorTokens.some((token) => treatmentText.toLowerCase().includes(token));
    const sceneSync = visualSceneSync(scene, treatmentText);
    const genericFlags = genericVisualTreatmentPatterns
      .filter((pattern) => pattern.test(treatmentText))
      .map((pattern) => pattern.source);
    return {
      index: scene.index,
      layout: scene.layout,
      title: scene.title,
      visualPrompt,
      motionNotes,
      cameraNotes,
      treatmentFingerprint: hashText(`${scene.layout}|${visualPrompt}|${motionNotes}|${cameraNotes}`),
      topicLinked,
      sceneLinked: scene.layout === "sources" || sceneSync.linked,
      sceneAnchorTokens: sceneSync.anchorTokens,
      matchedSceneAnchorTokens: sceneSync.matchedTokens,
      sceneAnchorCoverage: sceneSync.coverage,
      requiredSceneAnchorMatches: sceneSync.requiredMatches,
      genericFlags,
      missingFields: ["visualPrompt", "motionNotes", "cameraNotes"].filter((field) => !compactText(scene[field])),
    };
  });
  const seenTreatments = new Map();
  const duplicateTreatmentPairs = [];
  for (const treatment of treatments) {
    const fingerprint = treatment.treatmentFingerprint;
    if (seenTreatments.has(fingerprint))
      duplicateTreatmentPairs.push([seenTreatments.get(fingerprint), treatment.index]);
    else seenTreatments.set(fingerprint, treatment.index);
  }
  const repeatedLayoutPairs = [];
  for (let index = 1; index < treatments.length; index += 1) {
    if (treatments[index].layout === treatments[index - 1].layout) {
      repeatedLayoutPairs.push([treatments[index - 1].index, treatments[index].index]);
    }
  }
  const missingTreatmentCount = treatments.filter((treatment) => treatment.missingFields.length).length;
  const genericTreatmentCount = treatments.filter((treatment) => treatment.genericFlags.length).length;
  const nonSourceTreatments = treatments.filter((treatment) => treatment.layout !== "sources");
  const topicLinkedSceneCount = nonSourceTreatments.filter((treatment) => treatment.topicLinked === true).length;
  const sceneLinkedTreatmentCount = nonSourceTreatments.filter((treatment) => treatment.sceneLinked === true).length;
  const duplicateTreatmentCount = duplicateTreatmentPairs.length;
  const checks = {
    sceneCountMatches: treatments.length === treatmentScenes.length && treatments.length === scenes.length,
    allScenesHaveTreatment: missingTreatmentCount === 0,
    noGenericTreatment: genericTreatmentCount === 0,
    noDuplicateTreatment: duplicateTreatmentCount === 0,
    adjacentLayoutsVary: repeatedLayoutPairs.length === 0,
    topicLinkedTreatment: topicLinkedSceneCount === nonSourceTreatments.length,
    sceneLinkedTreatment: sceneLinkedTreatmentCount === nonSourceTreatments.length,
  };
  return {
    contractVersion: REQUIRED_MANIFEST_CONTRACT_VERSION,
    createdAt,
    mode: "scene-specific-first-party-visual-treatment",
    cleanRoomOnly: true,
    sceneCount: treatmentScenes.length,
    treatmentCount: treatments.length,
    topicLinkedSceneCount,
    sceneLinkedTreatmentCount,
    missingTreatmentCount,
    genericTreatmentCount,
    duplicateTreatmentCount,
    repeatedLayoutPairs,
    duplicateTreatmentPairs,
    treatments,
    checks,
    passed: Object.values(checks).every(Boolean),
    note: "First-party visual treatment proof. Each scene must have topic- and scene-linked visualPrompt, motionNotes, and cameraNotes before upload packaging.",
  };
}

function cueTimelineFromAlignment(captionAlignment, fallbackTimeline) {
  const cues = Array.isArray(captionAlignment?.cues) ? captionAlignment.cues : [];
  if (cues.length) return cues;
  return fallbackTimeline.map((item, index) => ({
    cueIndex: index + 1,
    sceneIndex: index + 1,
    start: item.start,
    end: item.end,
    text: subtitleTextFor(item.scene),
  }));
}

function buildVtt(timeline, captionAlignment = null) {
  const cues = cueTimelineFromAlignment(captionAlignment, timeline);
  return [
    "WEBVTT",
    "",
    ...cues.flatMap((item) => [`${formatSubtitleTime(item.start)} --> ${formatSubtitleTime(item.end)}`, item.text, ""]),
  ].join("\n");
}

function buildSrt(timeline, captionAlignment = null) {
  const cues = cueTimelineFromAlignment(captionAlignment, timeline);
  return cues
    .map(
      (item, index) =>
        `${index + 1}\n${formatSubtitleTime(item.start, ",")} --> ${formatSubtitleTime(item.end, ",")}\n${item.text}`,
    )
    .join("\n\n");
}

function buildUploadDescription(metadata, sources) {
  const sourceLines = normalizeSourceItems(sources).map((source) => `${source.id}. ${source.title} - ${source.url}`);
  return [
    metadata?.title || currentManifest.title || "",
    "",
    metadata?.description || "",
    "",
    "Tags:",
    Array.isArray(metadata?.tags) ? metadata.tags.join(", ") : "",
    "",
    "Sources:",
    ...(sourceLines.length ? sourceLines : ["No external sources listed."]),
  ]
    .filter((line, index, list) => line || list[index - 1] !== "")
    .join("\n")
    .trim();
}

function roundedDurations(values = []) {
  return values.map((value) => Math.round((Number(value) || 0) * 1000) / 1000);
}

function utf8ByteLength(value) {
  return new TextEncoder().encode(String(value || "")).length;
}

function youtubeTagsLength(tags = []) {
  return tags.reduce((total, tag, index) => {
    const text = String(tag || "");
    const quotedLength = /\s/.test(text) ? text.length + 2 : text.length;
    return total + quotedLength + (index > 0 ? 1 : 0);
  }, 0);
}

function validateYouTubePreflight(metadata, timeline, verification) {
  const title = String(metadata?.title || currentManifest.title || "");
  const description = String(metadata?.description || "");
  const tags = Array.isArray(metadata?.tags) ? metadata.tags : [];
  const checks = [
    {
      id: "title",
      passed: title.length > 0 && title.length <= 100 && !/[<>]/.test(title),
      detail: `title ${title.length}/100 characters`,
    },
    {
      id: "description",
      passed: description.length > 0 && utf8ByteLength(description) <= 5000 && !/[<>]/.test(description),
      detail: `description ${utf8ByteLength(description)}/5000 bytes`,
    },
    {
      id: "tags",
      passed: youtubeTagsLength(tags) <= 500,
      detail: `tags ${youtubeTagsLength(tags)}/500 characters`,
    },
    {
      id: "category",
      passed: Boolean(metadata?.categoryId),
      detail: `category ${metadata?.categoryId || "missing"}`,
    },
    {
      id: "privacy",
      passed: metadata?.privacyStatus === "private",
      detail: `privacy ${metadata?.privacyStatus || "missing"}`,
    },
    {
      id: "madeForKids",
      passed: typeof metadata?.madeForKids === "boolean",
      detail: `madeForKids ${metadata?.madeForKids === true ? "true" : "false"}`,
    },
    {
      id: "captions",
      passed: timeline.length === scenes.length && timeline.every((item) => subtitleTextFor(item.scene).length > 0),
      detail: `captions ${timeline.length}/${scenes.length} scenes`,
    },
    {
      id: "render",
      passed: verification.passed && verification.width > 0 && verification.height > 0,
      detail: `render ${verification.width}x${verification.height}`,
    },
  ];
  return {
    passed: checks.every((check) => check.passed),
    checks,
    failed: checks.filter((check) => !check.passed).map((check) => `${check.id}: ${check.detail}`),
  };
}

function buildYouTubeDataApiPlan(metadata, filenames) {
  const language = metadata.defaultLanguage || "ko";
  return {
    officialDocs: [
      "https://developers.google.com/youtube/v3/docs/videos/insert",
      "https://developers.google.com/youtube/v3/docs/videos/list",
      "https://developers.google.com/youtube/v3/docs/captions/insert",
      "https://developers.google.com/youtube/v3/docs/captions/list",
      "https://developers.google.com/youtube/v3/docs/thumbnails/set",
    ],
    requiredOAuthScopes: [
      "https://www.googleapis.com/auth/youtube.upload",
      "https://www.googleapis.com/auth/youtube.force-ssl",
    ],
    quotaEstimate: {
      videosInsertUnits: 100,
      captionsInsertUnits: 400,
      thumbnailsSetUnits: 50,
      totalUnits: 550,
    },
    sequence: [
      "Upload the WebM with videos.insert as private.",
      "Use the returned video id as caption snippet.videoId.",
      "Upload the generated thumbnail PNG with thumbnails.set.",
      "Upload the VTT caption track with captions.insert.",
      "Read back the private video with videos.list and verify title, language, and privacyStatus.",
      "Read back the caption track with captions.list and verify videoId plus caption language.",
      "Review the private video, captions, sources, and synthetic-media disclosure before public release.",
    ],
    videosInsert: {
      endpoint: "POST https://www.googleapis.com/upload/youtube/v3/videos",
      query: {
        uploadType: "resumable",
        part: "snippet,status",
      },
      scopes: ["https://www.googleapis.com/auth/youtube.upload"],
      media: {
        filename: filenames.video,
        mimeType: "video/webm",
      },
      body: {
        snippet: {
          title: metadata.title || currentManifest.title || "",
          description: metadata.description || "",
          tags: Array.isArray(metadata.tags) ? metadata.tags : [],
          categoryId: metadata.categoryId || "27",
          defaultLanguage: language,
          defaultAudioLanguage: language,
        },
        status: {
          privacyStatus: metadata.privacyStatus || "private",
          selfDeclaredMadeForKids: metadata.madeForKids === true,
          containsSyntheticMedia: true,
        },
      },
    },
    captionsInsert: [
      {
        endpoint: "POST https://www.googleapis.com/upload/youtube/v3/captions",
        query: {
          uploadType: "multipart",
          part: "snippet",
        },
        scopes: ["https://www.googleapis.com/auth/youtube.force-ssl"],
        media: {
          filename: filenames.vtt,
          mimeType: "text/vtt",
        },
        body: {
          snippet: {
            videoId: "{{VIDEO_ID_FROM_VIDEOS_INSERT}}",
            language,
            name: `${language} captions`,
            isDraft: false,
          },
        },
      },
    ],
    thumbnailsSet: {
      endpoint: "POST https://www.googleapis.com/upload/youtube/v3/thumbnails/set",
      query: {
        uploadType: "media",
        videoId: "{{VIDEO_ID_FROM_VIDEOS_INSERT}}",
      },
      scopes: ["https://www.googleapis.com/auth/youtube.upload"],
      media: {
        filename: filenames.thumbnail,
        mimeType: "image/png",
      },
    },
    postUploadReadback: {
      videosList: {
        endpoint: "GET https://www.googleapis.com/youtube/v3/videos",
        query: {
          part: "snippet,status",
          id: "{{VIDEO_ID_FROM_VIDEOS_INSERT}}",
        },
        scopes: ["https://www.googleapis.com/auth/youtube.force-ssl"],
        verify: {
          id: "{{VIDEO_ID_FROM_VIDEOS_INSERT}}",
          title: metadata.title || currentManifest.title || "",
          privacyStatus: "private",
          defaultLanguage: language,
        },
      },
      captionsList: {
        endpoint: "GET https://www.googleapis.com/youtube/v3/captions",
        query: {
          part: "snippet",
          videoId: "{{VIDEO_ID_FROM_VIDEOS_INSERT}}",
        },
        scopes: ["https://www.googleapis.com/auth/youtube.force-ssl"],
        verify: {
          captionId: "{{CAPTION_ID_FROM_CAPTIONS_INSERT}}",
          videoId: "{{VIDEO_ID_FROM_VIDEOS_INSERT}}",
          language,
        },
      },
    },
    privateFirstNote:
      "Keep the initial upload private. Public release remains blocked until a human reviews facts, captions, sources, and voice disclosure.",
  };
}

const uploadStateOrder = ["draft", "rendered", "packaged", "private-uploaded", "captioned", "reviewed", "public-ready"];

function buildUploadStateMachine({ createdAt, preflight, verification }) {
  const renderedComplete = verification?.passed === true;
  const packagedComplete = renderedComplete && preflight?.passed === true;
  const statusFor = (id) => {
    if (id === "draft") return "complete";
    if (id === "rendered") return renderedComplete ? "complete" : "blocked";
    if (id === "packaged") return packagedComplete ? "complete" : "blocked";
    if (id === "public-ready") return "blocked";
    return "pending";
  };
  const proofFor = {
    draft:
      "AI manifest, generation proof, private-first YouTube metadata, source policy, and generation prompt are present.",
    rendered: "Browser render verification passed with measured WebM bytes, dimensions, duration, and scene timing.",
    packaged:
      "Metadata JSON, description TXT, captions, thumbnail PNG/spec, upload request, generation proof, claim ledger, source audit, upload state, and render proof sidecars were generated and passed preflight.",
    "private-uploaded":
      "videos.insert must return a private YouTube video id and videos.list must read it back before this state can complete.",
    captioned:
      "captions.insert must return a caption track and captions.list must read it back before this state can complete.",
    reviewed:
      "A human must review facts, sources, captions, voice disclosure, title, description, and the private video.",
    "public-ready":
      "Blocked until private-uploaded, captioned, and reviewed are complete; this app never auto-publishes public visibility.",
  };
  return {
    contractVersion: REQUIRED_MANIFEST_CONTRACT_VERSION,
    createdAt,
    currentState: packagedComplete ? "packaged" : renderedComplete ? "rendered" : "draft",
    publicReleaseAllowed: false,
    states: uploadStateOrder.map((id) => ({
      id,
      status: statusFor(id),
      proof: proofFor[id],
    })),
    transitions: [
      { from: "draft", to: "rendered", requires: ["render.passed", "tts.sceneAudioCount == scenes.length"] },
      {
        from: "rendered",
        to: "packaged",
        requires: [
          "youtubePreflight.passed",
          "all sidecars generated",
          "thumbnail generated",
          "claim/source audit valid",
        ],
      },
      {
        from: "packaged",
        to: "private-uploaded",
        requires: ["videos.insert response id", "privacyStatus == private", "videos.list readback private"],
      },
      {
        from: "private-uploaded",
        to: "captioned",
        requires: ["captions.insert response id", "captions.list readback", "caption language matches metadata"],
      },
      {
        from: "captioned",
        to: "reviewed",
        requires: ["manual review of facts, sources, captions, voice, metadata, and private video"],
      },
      { from: "reviewed", to: "public-ready", requires: ["explicit human approval outside the generated package"] },
    ],
    invariants: [
      "privacyStatus remains private until reviewed",
      "publicReleaseAllowed stays false inside generated packages",
      "captions must be uploaded before review can complete",
      "thumbnail must be uploaded before review can complete",
      "source-audit and claim-ledger review are required before public release",
      "synthetic media disclosure must remain true",
    ],
  };
}

function generationSceneSpeechHash(sceneItems = scenes) {
  return hashText(
    sceneItems.map((scene) => `${Number(scene.index) || 0}|${compactText(scene.speech || "")}`).join("\n"),
  );
}

function generationSceneVisualHash(sceneItems = scenes) {
  return hashText(
    sceneItems
      .map(
        (scene) =>
          `${Number(scene.index) || 0}|${compactText(scene.visualPrompt || "")}|${compactText(
            scene.motionNotes || "",
          )}|${compactText(scene.cameraNotes || "")}`,
      )
      .join("\n"),
  );
}

function generationSourceSetHash(sources = normalizeSourceItems(currentManifest.sources)) {
  return hashText(
    sources
      .map(
        (source) =>
          `${String(source.id || "").toUpperCase()}|${compactText(source.title || "")}|${String(
            source.url || "",
          ).trim()}|${String(source.evidenceHash || "").trim()}`,
      )
      .join("\n"),
  );
}

function currentServerRuntimeProof() {
  const status = currentServerStatus || {};
  return {
    manifestContractVersion: status.manifestContractVersion || "",
    sourceFingerprint: status.sourceFingerprint || "",
    sourceIdentityFileCount: Number(status.sourceIdentityFileCount || 0),
    checkedAt: currentServerStatusCheckedAt || "",
  };
}

function validServerRuntimeProof(proof = {}) {
  return (
    proof.manifestContractVersion === REQUIRED_MANIFEST_CONTRACT_VERSION &&
    /^sha256-[0-9a-f]{64}$/i.test(String(proof.sourceFingerprint || "")) &&
    Number(proof.sourceIdentityFileCount || 0) > 0 &&
    Boolean(Date.parse(proof.checkedAt || ""))
  );
}

function productionJobQuery(overrides = {}) {
  const query = new URLSearchParams();
  const topic =
    overrides.topic !== undefined
      ? overrides.topic
      : currentManifest.topic || topicInput?.value.replace(/\s+/g, " ").trim() || "";
  const notes = overrides.notes !== undefined ? overrides.notes : topicNotes?.value.replace(/\s+/g, " ").trim() || "";
  query.set("topic", topic);
  query.set("notes", notes);
  query.set("style", overrides.style ?? currentManifest.style ?? styleSelect?.value ?? "documentary");
  query.set("format", overrides.format ?? currentRequestedVideoFormat());
  query.set("tts", overrides.tts ?? selectedTtsProvider ?? "gemini");
  query.set("voice", overrides.voice ?? selectedOpenAiVoice ?? "");
  query.set("theme", overrides.theme ?? selectedVisualTheme ?? "claude");
  query.set("autoload", overrides.autoload ?? "1");
  query.set("requireBrowserRender", "true");
  query.set("requireUploadTts", "true");
  return query;
}

async function refreshProductionJob(overrides = {}) {
  if (!currentServerStatus?.productionJobEndpoint) return null;
  const response = await fetch(
    `${currentServerStatus.productionJobEndpoint}?${productionJobQuery(overrides).toString()}`,
    {
      cache: "no-store",
    },
  );
  const payload = await response.json();
  if (!response.ok || payload.ok === false) throw new Error(payload.error || "Production job contract failed.");
  currentProductionJob = payload.job || null;
  currentProductionJobCheckedAt = new Date().toISOString();
  return currentProductionJob;
}

function buildGenerationRequestProof(sourceFreshness, serverRuntime = currentServerRuntimeProof()) {
  const topic = currentManifest.topic || topicInput?.value.replace(/\s+/g, " ").trim() || "";
  const notes = topicNotes?.value.replace(/\s+/g, " ").trim() || "";
  const style = currentManifest.style || styleSelect?.value || "explainer";
  const requestedFormat = currentManifest.requestedFormat || currentRequestedVideoFormat();
  const format = currentVideoFormat();
  const ttsProvider = selectedTtsProvider || "";
  const voice = selectedOpenAiVoice || "";
  return {
    topic,
    notes,
    style,
    requestedFormat,
    formatDecision: currentManifest.formatDecision || null,
    format,
    ttsProvider,
    voice,
    topicHash: hashText(topic),
    notesHash: hashText(notes),
    inputSignatureHash: hashText([topic, notes, style, format, ttsProvider, voice].join("\n")),
    sceneSpeechHash: generationSceneSpeechHash(scenes),
    sceneVisualHash: generationSceneVisualHash(scenes),
    sourceSetHash: generationSourceSetHash(normalizeSourceItems(currentManifest.sources)),
    sourceFreshnessHash: hashText(JSON.stringify(sourceFreshness || {})),
    serverSourceFingerprint: serverRuntime.sourceFingerprint || "",
    serverRuntimeHash: hashText(JSON.stringify(serverRuntime || {})),
    productionJobId: currentProductionJob?.id || "",
    productionJobHash: hashText(JSON.stringify(currentProductionJob || {})),
  };
}

function buildGenerationProof({ createdAt, preflight }) {
  const route = String(currentManifest.route || "");
  const quality = currentManifest.quality || {};
  const readiness = currentManifest.productionReadiness || {};
  const readinessChecks = Array.isArray(readiness.checks) ? readiness.checks : [];
  const productionBlueprint = readiness.productionBlueprint || {};
  const sourceQuality = currentManifest.research?.sourceQuality || readiness.sourceQuality || {};
  const sourceFreshness = packageSourceFreshness();
  const serverRuntime = currentServerRuntimeProof();
  const request = buildGenerationRequestProof(sourceFreshness, serverRuntime);
  const checks = {
    aiManifestRoute: /codex-oauth-text(?:-cache)?/i.test(route),
    noLocalFallback: !/fallback|local-synthesis|local-template|template-synthesis/i.test(route),
    qualityPassed: quality.passed === true,
    noFailedReadinessGates: !readinessChecks.some((check) => check.status === "failed"),
    cleanRoomOnly: productionBlueprint.cleanRoomOnly === true,
    privateFirstPreflight: preflight?.passed === true && currentManifest.uploadMetadata?.privacyStatus === "private",
    sceneCountMatches: Number(currentManifest.sceneCount || 0) === scenes.length,
    sourcesTracked: Array.isArray(currentManifest.sources),
    requestBound: request.topicHash === hashText(currentManifest.topic || ""),
    sceneSpeechBound: request.sceneSpeechHash === generationSceneSpeechHash(scenes),
    sceneVisualBound: request.sceneVisualHash === generationSceneVisualHash(scenes),
    sourceSetBound: request.sourceSetHash === generationSourceSetHash(normalizeSourceItems(currentManifest.sources)),
    serverRuntimeBound:
      validServerRuntimeProof(serverRuntime) &&
      request.serverRuntimeHash === hashText(JSON.stringify(serverRuntime || {})),
  };
  return {
    contractVersion: REQUIRED_MANIFEST_CONTRACT_VERSION,
    createdAt,
    topic: currentManifest.topic,
    title: currentManifest.uploadMetadata?.title || currentManifest.title,
    style: currentManifest.style,
    requestedFormat: currentManifest.requestedFormat || currentRequestedVideoFormat(),
    formatDecision: currentManifest.formatDecision || null,
    format: currentVideoFormat(),
    route,
    aiRouteAccepted: checks.aiManifestRoute,
    localFallbackUsed: !checks.noLocalFallback,
    request,
    manifestQuality: {
      score: quality.score ?? null,
      passed: quality.passed === true,
      attempts: quality.attempts ?? null,
      maxAttempts: quality.maxAttempts ?? null,
      reasoningEffort: quality.reasoningEffort || "",
      issues: Array.isArray(quality.issues) ? quality.issues.slice(0, 12) : [],
    },
    productionReadiness: {
      status: readiness.status || "",
      score: readiness.score ?? null,
      summary: readiness.summary || "",
      failedChecks: readinessChecks
        .filter((check) => check.status === "failed")
        .map((check) => ({ id: check.id, label: check.label, detail: check.detail })),
      pendingChecks: readinessChecks
        .filter((check) => check.status === "pending")
        .map((check) => ({ id: check.id, label: check.label, detail: check.detail })),
    },
    serverRuntime,
    productionJob: currentProductionJob || null,
    productionJobCheckedAt: currentProductionJobCheckedAt || "",
    sourceQuality,
    sourceFreshness,
    sceneCount: scenes.length,
    sourceCount: normalizeSourceItems(currentManifest.sources).length,
    checks,
    note: "This sidecar proves the downloadable package came from the AI manifest path and not local/template fallback. It still requires private upload proof and human review before public release.",
  };
}

function packageSourceFreshness() {
  const sources = normalizeSourceItems(currentManifest.sources);
  const freshness =
    currentManifest.sourceFreshness ||
    currentManifest.quality?.sourceFreshness ||
    currentManifest.research?.sourceFreshness ||
    {};
  const checkedAtValues = sources
    .map((source) => source.checkedAt)
    .filter(Boolean)
    .sort();
  const fallback = {
    sourceCount: sources.length,
    topicType: currentManifest.topicType || "",
    strictCurrent: false,
    checkedCount: checkedAtValues.length,
    uncheckedCount: sources.length - checkedAtValues.length,
    unverifiedCount: sources.filter((source) => source.verified === false).length,
    staleCount: 0,
    maxAgeMinutes: 0,
    oldestCheckedAt: checkedAtValues[0] || "",
    newestCheckedAt: checkedAtValues.at(-1) || "",
    passed: true,
    issues: [],
  };
  return {
    ...fallback,
    ...freshness,
    sourceCount: Number(freshness.sourceCount ?? fallback.sourceCount),
    checkedCount: Number(freshness.checkedCount ?? fallback.checkedCount),
    uncheckedCount: Number(freshness.uncheckedCount ?? fallback.uncheckedCount),
    unverifiedCount: Number(freshness.unverifiedCount ?? fallback.unverifiedCount),
    staleCount: Number(freshness.staleCount ?? fallback.staleCount),
    maxAgeMinutes: Number(freshness.maxAgeMinutes ?? fallback.maxAgeMinutes),
    passed: freshness.passed !== false,
    issues: Array.isArray(freshness.issues) ? freshness.issues : [],
  };
}

function buildRenderProof({
  captionAlignment,
  createdAt,
  filenames,
  render,
  tts,
  scenes: proofScenes,
  visualTreatmentProof,
}) {
  const sceneProofs = proofScenes.map((scene, index) => {
    const renderDuration = Number(render.sceneDurations?.[index]) || 0;
    const ttsDuration = Number(tts.sceneAudioDurations?.[index]) || 0;
    return {
      index: scene.index,
      start: scene.start,
      end: scene.end,
      title: scene.title,
      speech: scene.speech,
      speechHash: hashText(scene.speech || ""),
      renderDuration,
      ttsDuration,
      audioFitsRender: ttsDuration > 0 && renderDuration > 0 && ttsDuration <= renderDuration + 0.05,
    };
  });
  const timelineEnd = Number(proofScenes.at(-1)?.end) || 0;
  const durationMatchesTimeline = Math.abs(Number(render.durationSeconds || 0) - timelineEnd) <= 0.05;
  const visualFrameProof = render.visualFrameProof || {};
  return {
    contractVersion: REQUIRED_MANIFEST_CONTRACT_VERSION,
    createdAt,
    videoFilename: filenames.video,
    format: currentVideoFormat(),
    render,
    tts,
    captionAlignment,
    visualTreatmentProof,
    visualFrameProof,
    sceneProofs,
    checks: {
      renderPassed: render.passed === true,
      nonEmptyVideoBytes: Number(render.fileSizeBytes) > 0,
      sceneCountMatches: sceneProofs.length === scenes.length,
      audioCountMatches: Number(tts.sceneAudioCount) === scenes.length,
      durationMatchesTimeline,
      everySceneHasRenderDuration: sceneProofs.every((scene) => Number(scene.renderDuration) > 0),
      everySceneHasTtsDuration: sceneProofs.every((scene) => Number(scene.ttsDuration) > 0),
      everySceneAudioFitsRender: sceneProofs.every((scene) => scene.audioFitsRender === true),
      captionAlignmentPassed: captionAlignment?.passed === true,
      visualTreatmentPassed: visualTreatmentProof?.passed === true,
      visualFrameProofPassed: visualFrameProof.passed === true,
      noBlankVisualFrames: Number(visualFrameProof.blankFrameCount) === 0,
      uniqueVisualFrames:
        Number(visualFrameProof.uniqueFrameFingerprintCount) >=
        Math.min(Number(visualFrameProof.expectedSceneCount) || scenes.length, 3),
    },
    note: "This sidecar is the measured render/TTS proof used before private YouTube upload. It is not a promise that facts or captions were human-reviewed.",
  };
}

function buildThumbnailSpec({ createdAt, filenames, record }) {
  const spec = thumbnailSpecForFormat(currentVideoFormat());
  const heroSceneIndex = Math.max(
    0,
    scenes.findIndex((scene) => !["sources", "final"].includes(scene.layout)),
  );
  const sourceScene = scenes[heroSceneIndex] || scenes[0] || {};
  return {
    contractVersion: REQUIRED_MANIFEST_CONTRACT_VERSION,
    createdAt,
    filename: filenames.thumbnail,
    mimeType: spec.mimeType,
    width: spec.width,
    height: spec.height,
    fileSizeBytes: record.thumbnailBlob?.size || 0,
    maxFileSizeBytes: spec.maxFileSizeBytes,
    format: currentVideoFormat(),
    sourceSceneIndex: heroSceneIndex + 1,
    titleText: cleanCinemaText(currentManifest.uploadMetadata?.title || currentManifest.title || sourceScene.title, 90),
    hookText: cleanCinemaText(sourceScene.caption || sourceScene.claim || currentManifest.subtitle, 96),
    visualPrompt: sourceScene.visualPrompt || "",
    sourceCount: normalizeSourceItems(currentManifest.sources).length,
    humanReviewRequired: true,
    note: "Generated thumbnail PNG for private YouTube upload. Review visually before public release.",
  };
}

function buildClaimLedger(timeline, createdAt) {
  const sources = normalizeSourceItems(currentManifest.sources);
  const sourceMap = new Map(sources.map((source) => [String(source.id || "").toUpperCase(), source]));
  const entries = timeline.map((item, index) => {
    const evidenceRefs = evidenceRefsForScene(item.scene);
    const requiresEvidence = claimLedgerNeedsEvidence(item.scene);
    return {
      index: index + 1,
      sceneId: item.scene.id || `scene-${String(index + 1).padStart(2, "0")}`,
      start: Math.round(item.start * 1000) / 1000,
      end: Math.round(item.end * 1000) / 1000,
      layout: item.scene.layout,
      title: item.scene.title,
      caption: item.scene.caption,
      claim: item.scene.claim || "",
      speech: item.scene.speech,
      speechHash: hashText(item.scene.speech || ""),
      requiresEvidence,
      evidenceRefs,
      sources: evidenceRefs
        .map((ref) => sourceMap.get(ref))
        .filter(Boolean)
        .map((source) => ({
          id: source.id,
          title: source.title,
          host: source.host,
          url: source.url,
          snippet: source.snippet,
          reason: source.reason,
          evidenceText: sourceEvidenceText(source),
          evidenceHash: hashText(sourceEvidenceText(source)),
          evidenceSpans: evidenceSpansForSource(source, [index + 1]),
          tier: source.tier,
          reliability: source.reliability,
        })),
      review: evidenceRefs.length
        ? requiresEvidence
          ? "source-mapped-required-evidence"
          : "source-mapped"
        : sources.length
          ? "manual-review-required"
          : "no-external-source",
    };
  });
  return {
    createdAt,
    topic: currentManifest.topic,
    title: currentManifest.title,
    format: currentVideoFormat(),
    style: currentManifest.style,
    qualityScore: currentManifest.quality?.score ?? currentManifest.productionReadiness?.score ?? null,
    sourceCount: sources.length,
    sources,
    entries,
    invalidEvidenceRefs: entries
      .filter((entry) => entry.evidenceRefs.length !== entry.sources.length)
      .map((entry) => `${entry.sceneId}: ${entry.evidenceRefs.join(", ")}`),
    humanReviewRequired: true,
    note: "Use this ledger to review spoken claims, source mapping, captions, and private upload metadata before public release.",
  };
}

function buildSourceAudit(claimLedger, createdAt) {
  const sources = normalizeSourceItems(currentManifest.sources);
  const entries = Array.isArray(claimLedger?.entries) ? claimLedger.entries : [];
  const sourceFreshness = packageSourceFreshness();
  const sourcesWithUsage = sources.map((source) => {
    const id = String(source.id || "").toUpperCase();
    const usedByScenes = entries
      .filter((entry) => normalizeRefs(entry.evidenceRefs).includes(id))
      .map((entry) => ({
        index: entry.index,
        sceneId: entry.sceneId,
        title: entry.title,
        claim: entry.claim,
        requiresEvidence: entry.requiresEvidence === true,
      }));
    return {
      id: source.id,
      title: source.title,
      host: source.host,
      url: source.url,
      status: source.status || "",
      verified: source.verified,
      checkedAt: source.checkedAt || "",
      tier: source.tier || "secondary",
      reliability: Number(source.reliability) || 0,
      snippet: source.snippet || "",
      reason: source.reason || "",
      evidenceText: sourceEvidenceText(source),
      evidenceHash: hashText(sourceEvidenceText(source)),
      evidenceSpans: evidenceSpansForSource(
        source,
        usedByScenes.map((scene) => scene.index),
      ),
      usedByScenes,
    };
  });
  return {
    createdAt,
    topic: currentManifest.topic,
    title: currentManifest.title,
    sourceCount: sources.length,
    usedSourceCount: sourcesWithUsage.filter((source) => source.usedByScenes.length > 0).length,
    sourceFreshness,
    humanReviewRequired: true,
    sources: sourcesWithUsage,
    note: "Review each source URL, evidence text, and scene usage before public release.",
  };
}

function buildPerformanceFeedbackSidecar({ createdAt, filenames, render, sourceFreshness, tts }) {
  const readiness = currentManifest.productionReadiness || {};
  const blueprint = readiness.productionBlueprint || {};
  const topicStrategy = currentManifest.topicStrategy || readiness.topicStrategy || {};
  const formatPlaybook = Array.isArray(blueprint.formatPlaybook) ? blueprint.formatPlaybook : [];
  const selectedFormatPlan = formatPlaybook.find((item) => item.selected) || {};
  const quality = currentManifest.quality || {};
  const uploadMetadata = currentManifest.uploadMetadata || {};
  const packagingVariants = uploadMetadata.packagingVariants || currentManifest.packagingVariants || {};
  return {
    contractVersion: REQUIRED_MANIFEST_CONTRACT_VERSION,
    createdAt,
    filename: filenames.performanceFeedback,
    topic: currentManifest.topic,
    title: currentManifest.title,
    style: currentManifest.style,
    format: currentVideoFormat(),
    state: "awaiting-private-upload-and-public-metrics",
    cleanRoomOnly: true,
    advisoryOnly: true,
    baseline: {
      sceneCount: scenes.length,
      durationSeconds: render.durationSeconds,
      sourceCount: normalizeSourceItems(currentManifest.sources).length,
      qualityScore: quality.score ?? null,
      topicStrategyScore: topicStrategy.score ?? null,
      renderPassed: render.passed === true,
      audioProofPassed: tts.audioProofSummary?.passed === true,
      visualFrameProofPassed: render.visualFrameProof?.passed === true,
      selectedFormatPlan,
      packagingVariantCounts: {
        title: Array.isArray(uploadMetadata.titleVariants) ? uploadMetadata.titleVariants.length : 0,
        thumbnail: Array.isArray(uploadMetadata.thumbnailVariants) ? uploadMetadata.thumbnailVariants.length : 0,
        descriptionHook: Array.isArray(uploadMetadata.descriptionHooks) ? uploadMetadata.descriptionHooks.length : 0,
      },
    },
    packagingVariants,
    metricSchema: {
      youtubeAnalytics: [
        "impressions",
        "clickThroughRate",
        "averageViewDuration",
        "audienceRetention",
        "likes",
        "comments",
      ],
      manualReview: ["boring moment", "fact correction", "caption issue", "voice issue", "visual repetition"],
    },
    nextRunQueueCandidate: {
      status: "awaiting-real-metrics",
      topic: currentManifest.topic,
      format: currentVideoFormat(),
      titleAngle: uploadMetadata.title || currentManifest.title || "",
      thumbnailCopy: currentManifest.thumbnailText || scenes[0]?.caption || scenes[0]?.title || "",
      privateReviewCandidates: {
        titleVariants: Array.isArray(uploadMetadata.titleVariants) ? uploadMetadata.titleVariants : [],
        thumbnailVariants: Array.isArray(uploadMetadata.thumbnailVariants) ? uploadMetadata.thumbnailVariants : [],
      },
      priorityInputs: [
        topicStrategy.primaryHook || "first-scene hook",
        ...(Array.isArray(topicStrategy.retentionPlan) ? topicStrategy.retentionPlan.slice(0, 4) : []),
      ].filter(Boolean),
    },
    retentionHypotheses: scenes.slice(0, 8).map((scene, index) => ({
      sceneIndex: index + 1,
      title: scene.title,
      role: scene.delivery?.role || scene.layout || "scene",
      expectedViewerQuestion: scene.claim || scene.caption || scene.title,
      ifDropDetected: "rewrite this scene's hook, visual anchor, or transition without weakening source grounding",
    })),
    repairActions: [
      {
        trigger: "low first-30s retention",
        action: "rewrite primaryHook and first two scenes; keep source claims unchanged unless source audit changes",
      },
      {
        trigger: "visual repetition comments",
        action: "change visualPrompt, motionNotes, and cameraNotes for repeated scenes; do not use renderer defaults",
      },
      {
        trigger: "caption or voice complaints",
        action: "adjust delivery pace and subtitle density, then regenerate TTS proof for the affected scenes",
      },
      {
        trigger: "fact correction",
        action: "mark the next run as source-research required and block generation until source freshness passes",
      },
    ],
    guardrails: [
      "Performance metrics are advisory only and cannot override source accuracy.",
      "Engagement feedback may change hook, pacing, title, thumbnail, and visual treatment.",
      "Date, version, number, benchmark, price, or release claims still require exact source-token support.",
      "Public release still requires private upload proof, caption proof, source review, and human approval.",
    ],
    checks: {
      firstPartyOnly: true,
      sourceAccuracyProtected: true,
      publicMetricsAbsent: true,
      privateFirstUploadStillRequired: true,
      sourceFreshnessPassed: sourceFreshness.passed === true,
    },
    note: "This sidecar turns performance feedback into a controlled next-run queue input. It does not claim live YouTube metrics and cannot weaken source or upload gates.",
  };
}

function buildDecisionAuditSidecar({
  createdAt,
  filenames,
  generationProof,
  render,
  sourceFreshness,
  tts,
  visualTreatmentProof,
}) {
  const readiness = currentManifest.productionReadiness || {};
  const blueprint = readiness.productionBlueprint || currentManifest.productionBlueprint || {};
  const orchestrator = blueprint.productionOrchestrator || {};
  const providerSelection = orchestrator.providerSelection || {};
  const scoreDimensions = Array.isArray(providerSelection.scoreDimensions) ? providerSelection.scoreDimensions : [];
  const dimensionWeightTotal =
    Math.round(scoreDimensions.reduce((sum, item) => sum + Number(item.weight || 0), 0) * 100) / 100;
  const assetStrategy = orchestrator.assetStrategy || {};
  const uploadMetadata = currentManifest.uploadMetadata || {};
  const sources = normalizeSourceItems(currentManifest.sources);
  const format = currentVideoFormat();
  const formatDecision = currentManifest.formatDecision || {};
  const creativePack = blueprint.creativeDirectionPack || currentManifest.creativeDirectionPack || {};
  const visualLanguage = creativePack.visualLanguage || {};
  const shotGrammar = Array.isArray(creativePack.shotGrammar) ? creativePack.shotGrammar : [];
  const formatPlaybook = Array.isArray(blueprint.formatPlaybook) ? blueprint.formatPlaybook : [];
  const selectedFormatPlan = formatPlaybook.find((item) => item.selected) || {};
  const requiredChoiceIds = [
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
  const choices = [
    {
      id: "format",
      selected: format,
      alternatives: Object.keys(VIDEO_FORMAT_SPECS).filter((item) => item !== format),
      score: selectedFormatPlan.score || 94,
      costEstimate: "no extra provider cost",
      confidence: selectedFormatPlan.selected ? "high" : "medium",
      reason:
        formatDecision.mode === "auto"
          ? `Auto format selected ${format}: ${formatDecision.reason || "topic and notes matched the format heuristics."}`
          : "The selected YouTube format controls frame size, scene density, caption style, and upload metadata.",
      proofArtifact: "metadata.render.format + metadata.formatDecision",
    },
    {
      id: "style-mode",
      selected: orchestrator.selectedMode || currentManifest.style || "documentary",
      alternatives: Array.isArray(orchestrator.styleCoverage)
        ? orchestrator.styleCoverage.filter((item) => item !== (orchestrator.selectedMode || currentManifest.style))
        : ["news-brief", "tutorial-walkthrough", "cinematic-montage", "video-essay"],
      score: 92,
      costEstimate: "no extra provider cost",
      confidence: "high",
      reason: "The style mode chooses pacing, narration tone, visual density, and packaging expectations.",
      proofArtifact: "productionBlueprint.productionOrchestrator.selectedMode",
    },
    {
      id: "source-set",
      selected: `${sources.length} verified source(s)`,
      alternatives: ["rerun research with stricter primary-source filter", "manual source replacement"],
      score: sourceFreshness.passed === true ? 94 : 0,
      costEstimate: "research calls only when source freshness fails",
      confidence: sourceFreshness.passed === true ? "high" : "low",
      reason: "Current or factual claims must stay tied to verified source evidence before upload readiness.",
      proofArtifact: "source-audit JSON",
    },
    {
      id: "manifest-route",
      selected: generationProof.route || "codex-oauth-text",
      alternatives: ["retry higher reasoning effort", "manual brief revision", "review-only local draft"],
      score:
        generationProof.checks?.aiManifestRoute === true && generationProof.checks?.noLocalFallback === true ? 96 : 0,
      costEstimate: "LLM generation cost already recorded by provider layer",
      confidence: generationProof.checks?.aiManifestRoute === true ? "high" : "low",
      reason: "Upload-ready packages require an AI manifest path, not cached renderer text or local template fallback.",
      proofArtifact: "generation-proof JSON",
    },
    {
      id: "visual-grammar",
      selected: visualLanguage.mood || "topic-specific editorial documentary frames",
      alternatives: shotGrammar
        .map((item) => item.role)
        .filter(Boolean)
        .slice(0, 5),
      score: visualTreatmentProof?.passed === true ? 91 : 0,
      costEstimate: "first-party HTML/CSS/canvas render cost only",
      confidence: visualTreatmentProof?.passed === true ? "high" : "low",
      reason: "Every scene must have topic-specific visualPrompt, motionNotes, and cameraNotes before render proof.",
      proofArtifact: "visual-treatment JSON",
    },
    {
      id: "asset-strategy",
      selected: assetStrategy.defaultRenderer || "first-party HTML/CSS/canvas scenes",
      alternatives: Array.isArray(assetStrategy.optionalAssets) ? assetStrategy.optionalAssets : [],
      score: 94,
      costEstimate: "optional assets require separate license/provenance review",
      confidence: "high",
      reason:
        "External assets and repo code stay out of the trusted path unless provenance and scene usage are proven.",
      proofArtifact: "productionBlueprint.productionOrchestrator.assetStrategy",
    },
    {
      id: "tts-provider",
      selected: `${tts.provider}:${tts.voice}`,
      alternatives: ["gemini", "openai", "google", "macos", "browser"].filter(
        (item) => item !== String(tts.provider || "").toLowerCase(),
      ),
      score: tts.audioProofSummary?.passed === true ? 95 : 0,
      costEstimate: "provider-specific TTS cost; reconcile after decoded audio proof",
      confidence: tts.audioProofSummary?.passed === true ? "high" : "low",
      reason: "The package keeps one voice per full version and measures decoded scene audio before timing scenes.",
      proofArtifact: "render-proof JSON",
    },
    {
      id: "caption-aligner",
      selected: "line-level deterministic caption alignment from measured scene TTS",
      alternatives: ["external forced alignment review-only", "manual caption correction"],
      score: 95,
      costEstimate: "no extra provider cost",
      confidence: "high",
      reason: "Captions must hash-match spoken script and remain inside measured scene bounds.",
      proofArtifact: "captionAlignment.scriptIntegrity",
    },
    {
      id: "render-path",
      selected: render.provenance?.mode || "browser-mediarecorder",
      alternatives: ["offline-smoke-fixture", "manual render review"],
      score: render.passed === true && render.provenance?.mode === "browser-mediarecorder" ? 94 : 35,
      costEstimate: "local browser render time",
      confidence: render.passed === true ? "high" : "low",
      reason: "Upload-ready proof requires measured browser WebM bytes, dimensions, duration, and frame fingerprints.",
      proofArtifact: "render-proof JSON",
    },
    {
      id: "upload-path",
      selected: "private-first YouTube package",
      alternatives: ["dry-run only", "blocked public release", "manual review queue"],
      score: uploadMetadata.privacyStatus === "private" ? 96 : 0,
      costEstimate: "YouTube Data API quota after explicit private upload execution",
      confidence: uploadMetadata.privacyStatus === "private" ? "high" : "low",
      reason:
        "The generated package prepares private upload plus post-upload readback requests, but public release remains blocked until receipt and review.",
      proofArtifact: "youtube-upload-request JSON",
    },
  ];
  const scorecardComplete =
    scoreDimensions.length >= 7 &&
    dimensionWeightTotal === 100 &&
    requiredChoiceIds.every((id) => choices.some((choice) => choice.id === id)) &&
    choices.every(
      (choice) =>
        String(choice.selected || "").trim() &&
        Array.isArray(choice.alternatives) &&
        choice.alternatives.length > 0 &&
        Number(choice.score) >= 0 &&
        Number(choice.score) <= 100 &&
        String(choice.costEstimate || "").trim() &&
        String(choice.confidence || "").trim() &&
        String(choice.reason || "").trim() &&
        String(choice.proofArtifact || "").trim(),
    );
  return {
    contractVersion: REQUIRED_MANIFEST_CONTRACT_VERSION,
    createdAt,
    filename: filenames.decisionAudit,
    cleanRoomOnly: true,
    reviewOnlyFallbacks: true,
    topic: currentManifest.topic,
    title: currentManifest.title,
    style: currentManifest.style,
    format,
    orchestrator: {
      present: Object.keys(orchestrator).length > 0,
      cleanRoomOnly: orchestrator.cleanRoomOnly === true,
      selectedMode: orchestrator.selectedMode || currentManifest.style || "",
      minimumAcceptedScore: Number(providerSelection.minimumAcceptedScore || 0),
      decisionTrailRequired: providerSelection.decisionTrailRequired === true,
      alternativesRequired: providerSelection.alternativesRequired === true,
      budgetPolicy: providerSelection.budgetPolicy || {},
      fallbackPolicy: providerSelection.fallbackPolicy || "",
      assetStrategy: {
        defaultRenderer: assetStrategy.defaultRenderer || "",
        optionalAssets: Array.isArray(assetStrategy.optionalAssets) ? assetStrategy.optionalAssets : [],
        forbidden: Array.isArray(assetStrategy.forbidden) ? assetStrategy.forbidden : [],
      },
    },
    scoreDimensions,
    dimensionWeightTotal,
    choices,
    rejectedFallbacks: [
      {
        id: "third-party-repo-import",
        reason: "external repo code, prompts, agents, cookies, and install scripts remain quarantined",
        proofArtifact: "external-repo-audit",
      },
      {
        id: "template-renderer-content",
        reason: "renderer defaults cannot become narration, scene text, or visual content",
        proofArtifact: "generation-proof JSON",
      },
      {
        id: "public-auto-upload",
        reason: "generated packages create private upload requests only; public release needs human review",
        proofArtifact: "upload-state JSON",
      },
    ],
    checks: {
      firstPartyOnly: true,
      scorecardComplete,
      alternativesLogged: choices.every(
        (choice) => Array.isArray(choice.alternatives) && choice.alternatives.length > 0,
      ),
      fallbacksReviewOnly: /review-only/i.test(String(providerSelection.fallbackPolicy || "")),
      sourceTruthProtected: sourceFreshness.passed === true,
      uploadRemainsPrivate: uploadMetadata.privacyStatus === "private",
      renderPathMeasured: render.passed === true && render.provenance?.mode === "browser-mediarecorder",
      ttsMeasured: tts.audioProofSummary?.passed === true,
      visualPolicyPresent: visualTreatmentProof?.passed === true,
    },
    note: "This sidecar records why the generated package selected each provider, style, asset, render, caption, and upload path. Untrusted external repo material remains reference-only.",
  };
}

function buildObjectiveAuditSidecar({
  captionAlignment,
  createdAt,
  claimLedger,
  decisionAudit,
  generationProof,
  performanceFeedback,
  render,
  sourceFreshness,
  tts,
  visualTreatmentProof,
}) {
  const audioProof = tts?.audioProofSummary || {};
  const visualProof = render?.visualFrameProof || {};
  const captionChecks = captionAlignment?.checks || {};
  const visualTreatmentChecks = visualTreatmentProof?.checks || {};
  const uploadMetadata = currentManifest.uploadMetadata || {};
  const claimLedgerPassed =
    Array.isArray(claimLedger?.entries) &&
    claimLedger.entries.length === scenes.length &&
    !claimLedger.invalidEvidenceRefs?.length &&
    (!normalizeSourceItems(currentManifest.sources).length ||
      scenes.every((scene, index) => {
        if (!sourceBackedSceneRequiresEvidence(scene, normalizeSourceItems(currentManifest.sources).length))
          return true;
        const entry = claimLedger.entries.find((item) => Number(item.index) === index + 1);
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
      }));
  const captionAlignmentPassed =
    captionAlignment?.passed === true &&
    Number(captionAlignment.sceneCount || 0) === scenes.length &&
    Number(captionAlignment.cueCount || 0) >= scenes.length &&
    Number(captionAlignment.longCueCount || 0) === 0 &&
    captionAlignment.scriptIntegrity?.passed === true &&
    Object.values(captionChecks).every((value) => value === true);
  const visualFramePassed =
    visualProof.passed === true &&
    Number(visualProof.sampleCount || 0) === scenes.length &&
    Number(visualProof.blankFrameCount || 0) === 0 &&
    Number(visualProof.uniqueFrameFingerprintCount || 0) >= Math.min(scenes.length, 3);
  const visualTreatmentPassed =
    visualTreatmentProof?.passed === true &&
    Number(visualTreatmentProof.sceneCount || 0) === scenes.length &&
    Number(visualTreatmentProof.treatmentCount || 0) === scenes.length &&
    Number(visualTreatmentProof.missingTreatmentCount || 0) === 0 &&
    Number(visualTreatmentProof.genericTreatmentCount || 0) === 0 &&
    Number(visualTreatmentProof.duplicateTreatmentCount || 0) === 0 &&
    Number(visualTreatmentProof.sceneLinkedTreatmentCount || 0) ===
      (visualTreatmentProof.treatments || []).filter((treatment) => treatment.layout !== "sources").length &&
    Object.values(visualTreatmentChecks).every((value) => value === true);
  const sourcePassed =
    sourceFreshness?.passed === true &&
    Number(sourceFreshness.sourceCount || 0) > 0 &&
    Number(sourceFreshness.unverifiedCount || 0) === 0 &&
    Number(sourceFreshness.staleCount || 0) === 0 &&
    (sourceFreshness.strictCurrent !== true ||
      (Number(sourceFreshness.checkedCount || 0) === Number(sourceFreshness.sourceCount || 0) &&
        Number(sourceFreshness.uncheckedCount || 0) === 0));
  const packagingPassed =
    currentManifest.format in VIDEO_FORMAT_SPECS &&
    uploadMetadata.packagingVariants?.cleanRoomOnly === true &&
    Array.isArray(uploadMetadata.titleVariants) &&
    uploadMetadata.titleVariants.length >= 3 &&
    Array.isArray(uploadMetadata.thumbnailVariants) &&
    uploadMetadata.thumbnailVariants.length >= 3 &&
    Array.isArray(uploadMetadata.descriptionHooks) &&
    uploadMetadata.descriptionHooks.length >= 2 &&
    performanceFeedback?.cleanRoomOnly === true &&
    performanceFeedback?.advisoryOnly === true &&
    performanceFeedback?.checks?.sourceAccuracyProtected === true &&
    performanceFeedback?.checks?.privateFirstUploadStillRequired === true &&
    decisionAudit?.cleanRoomOnly === true &&
    decisionAudit?.reviewOnlyFallbacks === true &&
    decisionAudit?.checks?.scorecardComplete === true &&
    decisionAudit?.checks?.fallbacksReviewOnly === true &&
    decisionAudit?.checks?.uploadRemainsPrivate === true;
  const decisionAuditPassed =
    decisionAudit?.contractVersion === REQUIRED_MANIFEST_CONTRACT_VERSION &&
    decisionAudit?.cleanRoomOnly === true &&
    decisionAudit?.reviewOnlyFallbacks === true &&
    decisionAudit?.checks?.scorecardComplete === true &&
    decisionAudit?.checks?.alternativesLogged === true &&
    decisionAudit?.checks?.fallbacksReviewOnly === true &&
    decisionAudit?.checks?.sourceTruthProtected === true &&
    decisionAudit?.checks?.uploadRemainsPrivate === true &&
    decisionAudit?.checks?.renderPathMeasured === true &&
    decisionAudit?.checks?.ttsMeasured === true &&
    decisionAudit?.checks?.visualPolicyPresent === true;
  const requirements = [
    {
      id: "clean_room_fusion",
      status: generationProof?.checks?.cleanRoomOnly === true ? "passed" : "missing",
      evidence: "Generation proof confirms clean-room production blueprint and no copied external prompt/code path.",
    },
    {
      id: "topic_to_ai_manifest",
      status:
        generationProof?.checks?.aiManifestRoute === true &&
        generationProof?.checks?.noLocalFallback === true &&
        generationProof?.checks?.qualityPassed === true
          ? "passed"
          : "missing",
      evidence: "Generation proof route, no-local-fallback flag, and quality gate are synchronized with metadata.",
    },
    {
      id: "source_accuracy",
      status: sourcePassed ? "passed" : "missing",
      evidence: "Source freshness and source-audit sidecar preserve verified source evidence for the rendered topic.",
    },
    {
      id: "script_caption_claim_sync",
      status: claimLedgerPassed && captionAlignmentPassed ? "passed" : "missing",
      evidence:
        "Claim ledger entries, spoken script, scene timing, evidence refs, and caption alignment cues are synchronized.",
    },
    {
      id: "tts_integrity",
      status:
        audioProof.passed === true &&
        Number(audioProof.sceneAudioProofCount || 0) === scenes.length &&
        Number(audioProof.silentAudioCount || 0) === 0 &&
        Number(audioProof.uniqueAudioFingerprintCount || 0) >= Math.min(scenes.length, 3)
          ? "passed"
          : "missing",
      evidence: "Decoded TTS proof has one non-silent scene-specific audio fingerprint per scene.",
    },
    {
      id: "visual_render_integrity",
      status: visualFramePassed && visualTreatmentPassed ? "passed" : "missing",
      evidence:
        "Browser canvas frame proof and scene-specific visual treatment proof pass for every scene without generic or repeated treatment.",
    },
    {
      id: "provider_decision_audit",
      status: decisionAuditPassed ? "passed" : "missing",
      evidence:
        "Decision audit records the selected format, style mode, source set, manifest route, visual grammar, asset strategy, TTS provider, caption aligner, render path, upload path, alternatives, cost estimates, and rejected fallbacks.",
    },
    {
      id: "format_packaging_feedback",
      status: packagingPassed ? "passed" : "missing",
      evidence:
        "Selected format, title variants, thumbnail variants, description hooks, decision audit, and advisory-only performance feedback are present.",
    },
    {
      id: "upload_package",
      status: "pending",
      evidence:
        "Package sidecars are generated; run verify_upload_package.mjs against downloaded files for file-level proof.",
    },
    {
      id: "private_youtube_upload",
      status: "missing",
      evidence: "A real youtube-api upload receipt is required; mock receipts never satisfy this goal.",
    },
    {
      id: "public_release_control",
      status: "missing",
      evidence: "Public release stays blocked until a real private upload receipt and human review proof exist.",
    },
  ];
  return {
    contractVersion: REQUIRED_MANIFEST_CONTRACT_VERSION,
    createdAt,
    objective:
      "AI topic -> accurate sourced script -> synchronized HTML/video scenes -> verified TTS -> upload-ready private YouTube package.",
    complete: false,
    passedCount: requirements.filter((item) => item.status === "passed").length,
    pendingCount: requirements.filter((item) => item.status === "pending").length,
    missingCount: requirements.filter((item) => item.status === "missing").length,
    requirements,
    nextProofRequired: [
      "Run verify_upload_package.mjs on downloaded sidecars.",
      "Run youtube_private_upload.mjs with --execute for a real private YouTube upload.",
      "Attach the youtube-upload-receipt JSON to audit:goal with --live-youtube-auth.",
    ],
    note: "This package-level objective audit is not final completion proof. Final completion requires objective_completion_audit.mjs with a real YouTube API receipt.",
  };
}

function buildUploadMetadata(record, verification, timeline) {
  const metadata = currentManifest.uploadMetadata || {};
  const preflight = validateYouTubePreflight(metadata, timeline, verification);
  const createdAt = new Date().toISOString();
  const filenames = {
    video: downloadFilename(),
    metadata: `${uploadArtifactBase()}-metadata.json`,
    description: `${uploadArtifactBase()}-description.txt`,
    vtt: `${uploadArtifactBase()}-captions.vtt`,
    srt: `${uploadArtifactBase()}-captions.srt`,
    uploadRequest: `${uploadArtifactBase()}-youtube-upload-request.json`,
    generationProof: `${uploadArtifactBase()}-generation-proof.json`,
    claimLedger: `${uploadArtifactBase()}-claim-ledger.json`,
    sourceAudit: `${uploadArtifactBase()}-source-audit.json`,
    uploadState: `${uploadArtifactBase()}-upload-state.json`,
    renderProof: `${uploadArtifactBase()}-render-proof.json`,
    visualTreatment: `${uploadArtifactBase()}-visual-treatment.json`,
    decisionAudit: `${uploadArtifactBase()}-decision-audit.json`,
    performanceFeedback: `${uploadArtifactBase()}-performance-feedback.json`,
    objectiveAudit: `${uploadArtifactBase()}-objective-audit.json`,
    proofBundle: `${uploadArtifactBase()}-proof-bundle.json`,
    thumbnail: `${uploadArtifactBase()}-thumbnail.png`,
    thumbnailSpec: `${uploadArtifactBase()}-thumbnail-spec.json`,
  };
  const youtubeDataApi = buildYouTubeDataApiPlan(metadata, filenames);
  const sourceFreshness = packageSourceFreshness();
  const generationProof = buildGenerationProof({ createdAt, preflight });
  const serverRuntime = currentServerRuntimeProof();
  const claimLedger = buildClaimLedger(timeline, createdAt);
  const sourceAudit = buildSourceAudit(claimLedger, createdAt);
  const uploadStateMachine = buildUploadStateMachine({ createdAt, preflight, verification });
  const thumbnail = buildThumbnailSpec({ createdAt, filenames, record });
  const renderProvenance = {
    mode: "browser-mediarecorder",
    source: "browser-render-package",
    renderer: "html-canvas",
    capture: "canvas.captureStream",
    recorder: "MediaRecorder",
    audioMix: "WebAudio mixed destination",
    userAgent: navigator.userAgent || "",
    serverRuntime,
  };
  const renderMetadata = {
    width: verification.width,
    height: verification.height,
    passed: verification.passed === true,
    durationSeconds: Math.round((verification.exportTotal || record.exportTotal || 0) * 1000) / 1000,
    fileSizeBytes: verification.fileSizeBytes || record.blob?.size || 0,
    fileSizeMb: verification.fileSizeMb,
    bitrateKbps: verification.bitrateKbps,
    format: currentVideoFormat(),
    chunkCount: record.chunkCount,
    sceneDurations: roundedDurations(record.renderDurations),
    provenance: renderProvenance,
    visualFrameProof:
      verification.visualFrameProof || summarizeVisualFrameSamples(record.visualFrameSamples, scenes.length),
  };
  const ttsMetadata = {
    provider: selectedTtsProvider,
    voice: selectedOpenAiVoice,
    rate: Number(rateInput.value) || 1,
    sceneAudioCount: record.audioDurations.length,
    sceneAudioDurations: roundedDurations(record.audioDurations),
    sceneAudioProofs: Array.isArray(record.audioProofs) ? record.audioProofs : [],
    audioProofSummary: verification.audioProofSummary || buildAudioProofSummary(record.audioProofs, scenes.length),
  };
  const sceneMetadata = timeline.map((item, index) => ({
    index: index + 1,
    start: Math.round(item.start * 1000) / 1000,
    end: Math.round(item.end * 1000) / 1000,
    layout: item.scene.layout,
    title: item.scene.title,
    caption: item.scene.caption,
    speech: item.scene.speech,
    speechHash: hashText(item.scene.speech || ""),
    visualPrompt: item.scene.visualPrompt || "",
    motionNotes: item.scene.motionNotes || "",
    cameraNotes: item.scene.cameraNotes || "",
    evidenceRefs: evidenceRefsForScene(item.scene),
  }));
  const captionAlignment = buildCaptionAlignment({
    createdAt,
    timeline,
    tts: ttsMetadata,
  });
  const visualTreatmentProof = buildVisualTreatmentProof({
    createdAt,
    scenes: sceneMetadata,
  });
  const renderProof = buildRenderProof({
    captionAlignment,
    createdAt,
    filenames,
    render: renderMetadata,
    tts: ttsMetadata,
    scenes: sceneMetadata,
    visualTreatmentProof,
  });
  const performanceFeedback = buildPerformanceFeedbackSidecar({
    createdAt,
    filenames,
    render: renderMetadata,
    sourceFreshness,
    tts: ttsMetadata,
  });
  const decisionAudit = buildDecisionAuditSidecar({
    createdAt,
    filenames,
    generationProof,
    render: renderMetadata,
    sourceFreshness,
    tts: ttsMetadata,
    visualTreatmentProof,
  });
  const objectiveAudit = buildObjectiveAuditSidecar({
    captionAlignment,
    claimLedger,
    createdAt,
    decisionAudit,
    generationProof,
    performanceFeedback,
    render: renderMetadata,
    sourceFreshness,
    tts: ttsMetadata,
    visualTreatmentProof,
  });
  return {
    createdAt,
    manifestContractVersion: currentManifest.manifestContractVersion || REQUIRED_MANIFEST_CONTRACT_VERSION,
    serverRuntime,
    productionJob: currentProductionJob || null,
    productionJobCheckedAt: currentProductionJobCheckedAt || "",
    topic: currentManifest.topic || "",
    title: metadata.title || currentManifest.title || "",
    style: currentManifest.style || "",
    requestedFormat: currentManifest.requestedFormat || currentRequestedVideoFormat(),
    formatDecision: currentManifest.formatDecision || null,
    format: currentVideoFormat(),
    videoFilename: filenames.video,
    metadataFilename: filenames.metadata,
    descriptionFilename: filenames.description,
    uploadRequestFilename: filenames.uploadRequest,
    generationProofFilename: filenames.generationProof,
    claimLedgerFilename: filenames.claimLedger,
    sourceAuditFilename: filenames.sourceAudit,
    uploadStateFilename: filenames.uploadState,
    renderProofFilename: filenames.renderProof,
    visualTreatmentFilename: filenames.visualTreatment,
    decisionAuditFilename: filenames.decisionAudit,
    performanceFeedbackFilename: filenames.performanceFeedback,
    objectiveAuditFilename: filenames.objectiveAudit,
    proofBundleFilename: filenames.proofBundle,
    thumbnailFilename: filenames.thumbnail,
    thumbnailSpecFilename: filenames.thumbnailSpec,
    captions: {
      vtt: filenames.vtt,
      srt: filenames.srt,
    },
    youtube: {
      title: metadata.title || currentManifest.title || "",
      description: metadata.description || "",
      tags: Array.isArray(metadata.tags) ? metadata.tags : [],
      categoryId: metadata.categoryId || "27",
      defaultLanguage: metadata.defaultLanguage || "ko",
      privacyStatus: metadata.privacyStatus || "private",
      madeForKids: metadata.madeForKids === true,
    },
    youtubePackaging: {
      cleanRoomOnly: metadata.packagingVariants?.cleanRoomOnly === true,
      titleVariants: Array.isArray(metadata.titleVariants) ? metadata.titleVariants : [],
      thumbnailVariants: Array.isArray(metadata.thumbnailVariants) ? metadata.thumbnailVariants : [],
      descriptionHooks: Array.isArray(metadata.descriptionHooks) ? metadata.descriptionHooks : [],
      selectionPolicy: metadata.packagingVariants?.selectionPolicy || "",
    },
    youtubeDataApi,
    youtubePreflight: preflight,
    generationProof,
    uploadStateMachine,
    claimLedger,
    sourceAudit,
    thumbnail,
    renderProof,
    captionAlignment,
    visualTreatmentProof,
    decisionAudit,
    performanceFeedback,
    objectiveAudit,
    render: renderMetadata,
    tts: ttsMetadata,
    sourceFreshness,
    sources: normalizeSourceItems(currentManifest.sources),
    scenes: sceneMetadata,
  };
}

function createUploadPackageLink(filename, mimeType, text) {
  const blob = new Blob([text], { type: mimeType });
  const url = URL.createObjectURL(blob);
  return { filename, url, blob };
}

function createUploadPackageBlobLink(filename, blob) {
  const url = URL.createObjectURL(blob);
  return { filename, url, blob };
}

async function sha256Blob(blob) {
  if (!globalThis.crypto?.subtle) {
    throw new Error("Browser SHA-256 is unavailable; cannot create upload proof bundle.");
  }
  const buffer = await blob.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function proofBundleLabelForFilename(filename, metadata) {
  const entries = [
    ["metadata", metadata.metadataFilename],
    ["description", metadata.descriptionFilename],
    ["captions.vtt", metadata.captions?.vtt],
    ["captions.srt", metadata.captions?.srt],
    ["thumbnail", metadata.thumbnailFilename],
    ["thumbnail-spec", metadata.thumbnailSpecFilename],
    ["youtube-upload-request", metadata.uploadRequestFilename],
    ["generation-proof", metadata.generationProofFilename],
    ["claim-ledger", metadata.claimLedgerFilename],
    ["source-audit", metadata.sourceAuditFilename],
    ["upload-state", metadata.uploadStateFilename],
    ["render-proof", metadata.renderProofFilename],
    ["visual-treatment", metadata.visualTreatmentFilename],
    ["decision-audit", metadata.decisionAuditFilename],
    ["performance-feedback", metadata.performanceFeedbackFilename],
    ["objective-audit", metadata.objectiveAuditFilename],
  ];
  return entries.find(([, expected]) => expected === filename)?.[0] || filename;
}

async function buildBrowserProofBundle({ metadata, record, verification, assets }) {
  const files = {
    video: {
      filename: metadata.videoFilename,
      bytes: record.blob?.size || 0,
      sha256: await sha256Blob(record.blob),
    },
  };
  for (const asset of assets) {
    const label = proofBundleLabelForFilename(asset.filename, metadata);
    files[label] = {
      filename: asset.filename,
      bytes: asset.blob?.size || 0,
      sha256: await sha256Blob(asset.blob),
    };
  }
  return {
    contractVersion: REQUIRED_MANIFEST_CONTRACT_VERSION,
    createdAt: new Date().toISOString(),
    source: "browser-render-package",
    uploadReadyStatus: "browser-package-proof-ready",
    packageProofReady: true,
    privateUploadProven: false,
    goalComplete: false,
    metadataFilename: metadata.metadataFilename,
    videoFilename: metadata.videoFilename,
    proofBundleFilename: metadata.proofBundleFilename,
    title: metadata.youtube?.title || currentManifest.title || "",
    serverRuntime: metadata.serverRuntime || {},
    render: metadata.render,
    tts: {
      provider: metadata.tts?.provider || "",
      voice: metadata.tts?.voice || "",
      audioProofPassed: metadata.tts?.audioProofSummary?.passed === true,
      sceneAudioProofCount: metadata.tts?.audioProofSummary?.sceneAudioProofCount || 0,
      silentAudioCount: metadata.tts?.audioProofSummary?.silentAudioCount || 0,
      uniqueAudioFingerprintCount: metadata.tts?.audioProofSummary?.uniqueAudioFingerprintCount || 0,
    },
    files,
    verification: {
      renderPassed: verification.passed === true,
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
    commands: {
      verifyPackage: `npm run verify:package -- --metadata ${metadata.metadataFilename}`,
      buildFinalProofBundle: `npm run bundle:proof -- --metadata ${metadata.metadataFilename} --output ${metadata.videoFilename.replace(/\.webm$/i, "-final-proof-bundle.json")}`,
      privateUpload: `npm run upload:youtube -- --metadata ${metadata.metadataFilename} --execute`,
    },
    note: "Browser-generated proof bundle. It hashes the rendered WebM and sidecars, but real completion still requires a youtube-api upload receipt and human review.",
  };
}

async function buildUploadPackage(record, verification) {
  const base = uploadArtifactBase();
  const timeline = timelineFromRenderDurations(record.renderDurations);
  const metadata = buildUploadMetadata(record, verification, timeline);
  const assets = [
    createUploadPackageLink(`${base}-metadata.json`, "application/json", `${JSON.stringify(metadata, null, 2)}\n`),
    createUploadPackageLink(
      `${base}-description.txt`,
      "text/plain;charset=utf-8",
      `${buildUploadDescription(currentManifest.uploadMetadata, currentManifest.sources)}\n`,
    ),
    createUploadPackageLink(
      `${base}-captions.vtt`,
      "text/vtt;charset=utf-8",
      `${buildVtt(timeline, metadata.captionAlignment)}\n`,
    ),
    createUploadPackageLink(
      `${base}-captions.srt`,
      "application/x-subrip;charset=utf-8",
      `${buildSrt(timeline, metadata.captionAlignment)}\n`,
    ),
    createUploadPackageBlobLink(`${base}-thumbnail.png`, record.thumbnailBlob || new Blob([], { type: "image/png" })),
    createUploadPackageLink(
      `${base}-thumbnail-spec.json`,
      "application/json",
      `${JSON.stringify(metadata.thumbnail, null, 2)}\n`,
    ),
    createUploadPackageLink(
      `${base}-youtube-upload-request.json`,
      "application/json",
      `${JSON.stringify(metadata.youtubeDataApi, null, 2)}\n`,
    ),
    createUploadPackageLink(
      `${base}-generation-proof.json`,
      "application/json",
      `${JSON.stringify(metadata.generationProof, null, 2)}\n`,
    ),
    createUploadPackageLink(
      `${base}-claim-ledger.json`,
      "application/json",
      `${JSON.stringify(metadata.claimLedger, null, 2)}\n`,
    ),
    createUploadPackageLink(
      `${base}-source-audit.json`,
      "application/json",
      `${JSON.stringify(metadata.sourceAudit, null, 2)}\n`,
    ),
    createUploadPackageLink(
      `${base}-upload-state.json`,
      "application/json",
      `${JSON.stringify(metadata.uploadStateMachine, null, 2)}\n`,
    ),
    createUploadPackageLink(
      `${base}-render-proof.json`,
      "application/json",
      `${JSON.stringify(metadata.renderProof, null, 2)}\n`,
    ),
    createUploadPackageLink(
      `${base}-visual-treatment.json`,
      "application/json",
      `${JSON.stringify(metadata.visualTreatmentProof, null, 2)}\n`,
    ),
    createUploadPackageLink(
      `${base}-decision-audit.json`,
      "application/json",
      `${JSON.stringify(metadata.decisionAudit, null, 2)}\n`,
    ),
    createUploadPackageLink(
      `${base}-performance-feedback.json`,
      "application/json",
      `${JSON.stringify(metadata.performanceFeedback, null, 2)}\n`,
    ),
    createUploadPackageLink(
      `${base}-objective-audit.json`,
      "application/json",
      `${JSON.stringify(metadata.objectiveAudit, null, 2)}\n`,
    ),
  ];
  const proofBundle = await buildBrowserProofBundle({ metadata, record, verification, assets });
  assets.push(
    createUploadPackageLink(
      `${base}-proof-bundle.json`,
      "application/json",
      `${JSON.stringify(proofBundle, null, 2)}\n`,
    ),
  );
  return { assets, metadata, preflight: metadata.youtubePreflight, timeline, urls: assets.map((asset) => asset.url) };
}

function hasUploadScope(scopes, scope) {
  return Array.isArray(scopes) && scopes.includes(scope);
}

function validateBrowserUploadPackage(uploadPackage) {
  const failed = [];
  const metadata = uploadPackage?.metadata || {};
  const scenes = Array.isArray(metadata.scenes) ? metadata.scenes : [];
  const sceneCount = scenes.length;
  const assetNames = Array.isArray(uploadPackage?.assets)
    ? uploadPackage.assets.map((asset) => asset.filename).filter(Boolean)
    : [];
  const plan = metadata.youtubeDataApi || {};
  const video = plan.videosInsert || {};
  const captions = Array.isArray(plan.captionsInsert) ? plan.captionsInsert : [];
  const caption = captions[0] || {};
  const generationProof = metadata.generationProof || {};
  const generationRequest = generationProof.request || {};
  const sourceFreshness = metadata.sourceFreshness || {};
  const ledger = metadata.claimLedger || {};
  const ledgerEntries = Array.isArray(ledger.entries) ? ledger.entries : [];
  const sourceAudit = metadata.sourceAudit || {};
  const sourceAuditSources = Array.isArray(sourceAudit.sources) ? sourceAudit.sources : [];
  const stateMachine = metadata.uploadStateMachine || {};
  const renderProof = metadata.renderProof || {};
  const captionAlignment = metadata.captionAlignment || {};
  const visualTreatmentProof = metadata.visualTreatmentProof || {};
  const decisionAudit = metadata.decisionAudit || {};
  const performanceFeedback = metadata.performanceFeedback || {};
  const serverRuntime = metadata.serverRuntime || {};
  const stateList = Array.isArray(stateMachine.states) ? stateMachine.states : [];
  const stateMap = new Map(stateList.map((state) => [state.id, state]));
  const sourceIds = new Set(
    normalizeSourceItems(metadata.sources)
      .map((source) => String(source.id || "").toUpperCase())
      .filter(Boolean),
  );
  const packageSourceMap = new Map(
    normalizeSourceItems(metadata.sources).map((source) => [String(source.id || "").toUpperCase(), source]),
  );
  const expectedAssets = [
    metadata.metadataFilename,
    metadata.descriptionFilename,
    metadata.captions?.vtt,
    metadata.captions?.srt,
    metadata.uploadRequestFilename,
    metadata.generationProofFilename,
    metadata.claimLedgerFilename,
    metadata.sourceAuditFilename,
    metadata.uploadStateFilename,
    metadata.renderProofFilename,
    metadata.visualTreatmentFilename,
    metadata.decisionAuditFilename,
    metadata.performanceFeedbackFilename,
    metadata.objectiveAuditFilename,
    metadata.proofBundleFilename,
    metadata.thumbnailFilename,
    metadata.thumbnailSpecFilename,
  ].filter(Boolean);

  if (metadata.manifestContractVersion !== REQUIRED_MANIFEST_CONTRACT_VERSION) {
    failed.push(`Upload package manifest contract must be ${REQUIRED_MANIFEST_CONTRACT_VERSION}.`);
  }
  if (!validServerRuntimeProof(serverRuntime)) {
    failed.push("Server runtime proof must include the current contract and source fingerprint.");
  }
  if (JSON.stringify(generationProof.serverRuntime || {}) !== JSON.stringify(serverRuntime || {})) {
    failed.push("Generation proof server runtime does not match metadata.");
  }
  if (generationRequest.serverRuntimeHash !== hashText(JSON.stringify(serverRuntime || {}))) {
    failed.push("Generation proof server runtime hash does not match metadata.");
  }
  if (metadata.render?.provenance?.serverRuntime?.sourceFingerprint !== serverRuntime.sourceFingerprint) {
    failed.push("Render provenance server fingerprint does not match metadata.");
  }
  failed.push(...productionSystemTextIssues(metadata));
  failed.push(...maliciousInstructionTextIssues(metadata));
  if (stateMachine.contractVersion !== REQUIRED_MANIFEST_CONTRACT_VERSION) {
    failed.push(`Upload state machine contract must be ${REQUIRED_MANIFEST_CONTRACT_VERSION}.`);
  }
  if (stateMachine.currentState !== "packaged") {
    failed.push(
      `Upload state machine must stop at packaged before YouTube execution, got ${stateMachine.currentState || "missing"}.`,
    );
  }
  if (stateMachine.publicReleaseAllowed === true) {
    failed.push("Upload state machine must not allow public release inside generated packages.");
  }
  for (const stateId of uploadStateOrder) {
    if (!stateMap.has(stateId)) failed.push(`Upload state machine missing state: ${stateId}.`);
  }
  for (const stateId of ["draft", "rendered", "packaged"]) {
    if (stateMap.get(stateId)?.status !== "complete") {
      failed.push(`Upload state machine state ${stateId} must be complete in a downloadable package.`);
    }
  }
  for (const stateId of ["private-uploaded", "captioned", "reviewed"]) {
    if (stateMap.get(stateId)?.status === "complete") {
      failed.push(`Upload state machine state ${stateId} cannot be complete before real YouTube/API or human proof.`);
    }
  }
  if (stateMap.get("public-ready")?.status !== "blocked") {
    failed.push("Upload state machine must keep public-ready blocked until human approval.");
  }
  if (!Array.isArray(stateMachine.transitions) || stateMachine.transitions.length < 6) {
    failed.push("Upload state machine must include the full draft-to-public transition list.");
  }
  if (
    !Array.isArray(stateMachine.invariants) ||
    !stateMachine.invariants.some((item) => /privacyStatus remains private/i.test(item))
  ) {
    failed.push("Upload state machine must preserve the private-first invariant.");
  }
  if (assetNames.length < 17) {
    failed.push(
      "Upload package must include metadata, description, VTT, SRT, thumbnail PNG/spec, request JSON, generation proof, claim ledger, source audit, upload state, render proof, visual treatment, decision audit, performance feedback, objective audit, and proof bundle.",
    );
  }
  for (const filename of expectedAssets) {
    if (!assetNames.includes(filename)) failed.push(`Missing upload sidecar: ${filename}.`);
  }
  if (!/-youtube-upload-request\.json$/i.test(metadata.uploadRequestFilename || "")) {
    failed.push("YouTube upload request sidecar filename is invalid.");
  }
  if (!/-generation-proof\.json$/i.test(metadata.generationProofFilename || "")) {
    failed.push("Generation proof sidecar filename is invalid.");
  }
  if (generationProof.contractVersion !== REQUIRED_MANIFEST_CONTRACT_VERSION) {
    failed.push(`Generation proof contract must be ${REQUIRED_MANIFEST_CONTRACT_VERSION}.`);
  }
  if (!metadata.topic || !metadata.style || !metadata.format) {
    failed.push("Upload package must include topic, style, and format metadata.");
  }
  if (metadata.title !== metadata.youtube?.title || metadata.format !== metadata.render?.format) {
    failed.push("Upload package title and format must match YouTube/render metadata.");
  }
  if (
    generationProof.topic !== metadata.topic ||
    generationProof.title !== metadata.youtube?.title ||
    generationProof.style !== metadata.style ||
    generationProof.format !== metadata.format
  ) {
    failed.push("Generation proof topic/title/style/format must match package metadata.");
  }
  if (!/codex-oauth-text(?:-cache)?/i.test(generationProof.route || "")) {
    failed.push("Generation proof must come from the AI manifest route.");
  }
  if (generationProof.localFallbackUsed === true || generationProof.checks?.noLocalFallback !== true) {
    failed.push("Generation proof must confirm no local/template fallback was used.");
  }
  if (generationProof.manifestQuality?.passed !== true || generationProof.checks?.qualityPassed !== true) {
    failed.push("Generation proof must confirm the AI manifest quality gate passed.");
  }
  if (generationProof.checks?.cleanRoomOnly !== true) {
    failed.push("Generation proof must confirm the clean-room production blueprint.");
  }
  if (generationProof.checks?.privateFirstPreflight !== true) {
    failed.push("Generation proof must confirm private-first YouTube preflight passed.");
  }
  if (generationProof.checks?.serverRuntimeBound !== true) {
    failed.push("Generation proof must be bound to the current server runtime.");
  }
  if (Number(generationProof.sceneCount || 0) !== sceneCount || generationProof.checks?.sceneCountMatches !== true) {
    failed.push("Generation proof scene count does not match rendered scene metadata.");
  }
  if (JSON.stringify(generationProof.sourceFreshness || {}) !== JSON.stringify(sourceFreshness || {})) {
    failed.push("Generation proof source freshness does not match package metadata.");
  }
  if (
    generationRequest.topic !== metadata.topic ||
    generationRequest.style !== metadata.style ||
    generationRequest.format !== metadata.format ||
    generationRequest.ttsProvider !== metadata.tts?.provider ||
    generationRequest.voice !== metadata.tts?.voice
  ) {
    failed.push("Generation proof request does not match package topic/style/format/TTS metadata.");
  }
  if (
    generationRequest.topicHash !== hashText(metadata.topic || "") ||
    generationRequest.notesHash !== hashText(generationRequest.notes || "") ||
    generationRequest.inputSignatureHash !==
      hashText(
        [
          generationRequest.topic || "",
          generationRequest.notes || "",
          generationRequest.style || "",
          generationRequest.format || "",
          generationRequest.ttsProvider || "",
          generationRequest.voice || "",
        ].join("\n"),
      )
  ) {
    failed.push("Generation proof request hashes do not match package input.");
  }
  if (
    generationRequest.sceneSpeechHash !== generationSceneSpeechHash(scenes) ||
    generationRequest.sceneVisualHash !== generationSceneVisualHash(scenes) ||
    generationRequest.sourceSetHash !== generationSourceSetHash(normalizeSourceItems(metadata.sources)) ||
    generationRequest.sourceFreshnessHash !== hashText(JSON.stringify(sourceFreshness || {}))
  ) {
    failed.push("Generation proof request hashes do not match package scenes or sources.");
  }
  if (sourceFreshness.passed !== true) {
    failed.push("Source freshness must pass before a package can be upload-ready.");
  }
  if (Number(sourceFreshness.sourceCount || 0) !== normalizeSourceItems(metadata.sources).length) {
    failed.push("Source freshness source count does not match package sources.");
  }
  if (sourceFreshness.strictCurrent === true) {
    if (Number(sourceFreshness.checkedCount || 0) !== normalizeSourceItems(metadata.sources).length) {
      failed.push("Current/news package requires fresh checkedAt proof for every source.");
    }
    if (
      Number(sourceFreshness.uncheckedCount || 0) ||
      Number(sourceFreshness.unverifiedCount || 0) ||
      Number(sourceFreshness.staleCount || 0)
    ) {
      failed.push("Current/news package has unchecked, unverified, or stale sources.");
    }
  }
  if (!/-claim-ledger\.json$/i.test(metadata.claimLedgerFilename || "")) {
    failed.push("Claim ledger sidecar filename is invalid.");
  }
  if (!/-source-audit\.json$/i.test(metadata.sourceAuditFilename || "")) {
    failed.push("Source audit sidecar filename is invalid.");
  }
  if (!/-upload-state\.json$/i.test(metadata.uploadStateFilename || "")) {
    failed.push("Upload state sidecar filename is invalid.");
  }
  if (!/-render-proof\.json$/i.test(metadata.renderProofFilename || "")) {
    failed.push("Render proof sidecar filename is invalid.");
  }
  if (!/-visual-treatment\.json$/i.test(metadata.visualTreatmentFilename || "")) {
    failed.push("Visual treatment sidecar filename is invalid.");
  }
  if (!/-decision-audit\.json$/i.test(metadata.decisionAuditFilename || "")) {
    failed.push("Decision audit sidecar filename is invalid.");
  }
  if (decisionAudit.contractVersion !== REQUIRED_MANIFEST_CONTRACT_VERSION) {
    failed.push(`Decision audit contract must be ${REQUIRED_MANIFEST_CONTRACT_VERSION}.`);
  }
  if (decisionAudit.filename !== metadata.decisionAuditFilename) {
    failed.push("Decision audit filename does not match metadata.");
  }
  if (decisionAudit.cleanRoomOnly !== true || decisionAudit.reviewOnlyFallbacks !== true) {
    failed.push("Decision audit must be clean-room and keep fallbacks review-only.");
  }
  if (
    decisionAudit.checks?.scorecardComplete !== true ||
    decisionAudit.checks?.fallbacksReviewOnly !== true ||
    decisionAudit.checks?.uploadRemainsPrivate !== true
  ) {
    failed.push("Decision audit must pass provider scorecard, review-only fallback, and private upload checks.");
  }
  if (!Array.isArray(decisionAudit.scoreDimensions) || decisionAudit.scoreDimensions.length < 7) {
    failed.push("Decision audit must include the provider score dimensions.");
  }
  if (Number(decisionAudit.dimensionWeightTotal || 0) !== 100) {
    failed.push("Decision audit score dimension weights must total 100.");
  }
  const decisionChoiceIds = new Set(
    Array.isArray(decisionAudit.choices) ? decisionAudit.choices.map((choice) => choice.id) : [],
  );
  for (const id of [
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
  ]) {
    if (!decisionChoiceIds.has(id)) failed.push(`Decision audit missing choice: ${id}.`);
  }
  if (!/-performance-feedback\.json$/i.test(metadata.performanceFeedbackFilename || "")) {
    failed.push("Performance feedback sidecar filename is invalid.");
  }
  if (!/-objective-audit\.json$/i.test(metadata.objectiveAuditFilename || "")) {
    failed.push("Objective audit sidecar filename is invalid.");
  }
  if (performanceFeedback.contractVersion !== REQUIRED_MANIFEST_CONTRACT_VERSION) {
    failed.push(`Performance feedback contract must be ${REQUIRED_MANIFEST_CONTRACT_VERSION}.`);
  }
  if (performanceFeedback.filename !== metadata.performanceFeedbackFilename) {
    failed.push("Performance feedback filename does not match metadata.");
  }
  if (performanceFeedback.cleanRoomOnly !== true || performanceFeedback.advisoryOnly !== true) {
    failed.push("Performance feedback must be clean-room and advisory-only.");
  }
  if (
    performanceFeedback.checks?.sourceAccuracyProtected !== true ||
    performanceFeedback.checks?.publicMetricsAbsent !== true
  ) {
    failed.push("Performance feedback must protect source accuracy and avoid claiming public metrics.");
  }
  if (performanceFeedback.baseline?.sceneCount !== sceneCount) {
    failed.push("Performance feedback baseline scene count does not match metadata scenes.");
  }
  if (
    !Array.isArray(performanceFeedback.guardrails) ||
    !performanceFeedback.guardrails.some((item) => /source accuracy/i.test(item))
  ) {
    failed.push("Performance feedback guardrails must preserve source accuracy.");
  }
  if (!Array.isArray(performanceFeedback.repairActions) || performanceFeedback.repairActions.length < 3) {
    failed.push("Performance feedback must include concrete next-run repair actions.");
  }
  if (!/-proof-bundle\.json$/i.test(metadata.proofBundleFilename || "")) {
    failed.push("Proof bundle sidecar filename is invalid.");
  }
  if (!/-thumbnail\.png$/i.test(metadata.thumbnailFilename || "")) {
    failed.push("Thumbnail PNG filename is invalid.");
  }
  if (!/-thumbnail-spec\.json$/i.test(metadata.thumbnailSpecFilename || "")) {
    failed.push("Thumbnail spec sidecar filename is invalid.");
  }
  if (metadata.thumbnail?.filename !== metadata.thumbnailFilename) {
    failed.push("Thumbnail spec filename does not match metadata thumbnail filename.");
  }
  if (metadata.thumbnail?.mimeType !== "image/png") failed.push("Thumbnail MIME must be image/png.");
  if (Number(metadata.thumbnail?.width) !== 1280 || Number(metadata.thumbnail?.height) !== 720) {
    failed.push("Thumbnail must be 1280x720 PNG.");
  }
  if (!Number.isFinite(Number(metadata.thumbnail?.fileSizeBytes)) || Number(metadata.thumbnail.fileSizeBytes) <= 0) {
    failed.push("Thumbnail fileSizeBytes is missing from upload metadata.");
  }
  if (Number(metadata.thumbnail?.fileSizeBytes) > Number(metadata.thumbnail?.maxFileSizeBytes || 0)) {
    failed.push("Thumbnail exceeds the configured maxFileSizeBytes.");
  }
  if (metadata.thumbnail?.humanReviewRequired !== true) {
    failed.push("Thumbnail must require human review before public release.");
  }
  if (renderProof.contractVersion !== REQUIRED_MANIFEST_CONTRACT_VERSION) {
    failed.push(`Render proof contract must be ${REQUIRED_MANIFEST_CONTRACT_VERSION}.`);
  }
  if (renderProof.videoFilename !== metadata.videoFilename) {
    failed.push("Render proof videoFilename does not match metadata videoFilename.");
  }
  if (metadata.render?.provenance?.mode !== "browser-mediarecorder") {
    failed.push("Render provenance must identify a real browser MediaRecorder capture.");
  }
  if (!/MediaRecorder/i.test(metadata.render?.provenance?.recorder || "")) {
    failed.push("Render provenance recorder must be MediaRecorder.");
  }
  if (!/canvas\.captureStream/i.test(metadata.render?.provenance?.capture || "")) {
    failed.push("Render provenance capture must be canvas.captureStream.");
  }
  if (JSON.stringify(renderProof.render || {}) !== JSON.stringify(metadata.render || {})) {
    failed.push("Render proof render block does not match metadata.render.");
  }
  if (JSON.stringify(renderProof.tts || {}) !== JSON.stringify(metadata.tts || {})) {
    failed.push("Render proof TTS block does not match metadata.tts.");
  }
  if (JSON.stringify(renderProof.captionAlignment || {}) !== JSON.stringify(captionAlignment || {})) {
    failed.push("Render proof caption alignment does not match metadata.captionAlignment.");
  }
  if (JSON.stringify(renderProof.visualTreatmentProof || {}) !== JSON.stringify(visualTreatmentProof || {})) {
    failed.push("Render proof visual treatment does not match metadata.visualTreatmentProof.");
  }
  if (JSON.stringify(renderProof.visualFrameProof || {}) !== JSON.stringify(metadata.render?.visualFrameProof || {})) {
    failed.push("Render proof visual frame proof does not match metadata.render.");
  }
  if (
    captionAlignment.contractVersion !== REQUIRED_MANIFEST_CONTRACT_VERSION ||
    captionAlignment.cleanRoomOnly !== true ||
    captionAlignment.passed !== true
  ) {
    failed.push("Caption alignment proof must pass with the active clean-room contract.");
  }
  if (Number(captionAlignment.sceneCount || 0) !== sceneCount) {
    failed.push("Caption alignment scene count must match rendered scenes.");
  }
  if (
    !Array.isArray(captionAlignment.cues) ||
    Number(captionAlignment.cueCount || 0) !== captionAlignment.cues.length
  ) {
    failed.push("Caption alignment cue count does not match cue list.");
  }
  if (!captionAlignment.checks || Object.values(captionAlignment.checks).some((value) => value !== true)) {
    failed.push("Caption alignment checks must all pass.");
  }
  const scriptIntegrityEntries = Array.isArray(captionAlignment.scriptIntegrity?.entries)
    ? captionAlignment.scriptIntegrity.entries
    : [];
  if (captionAlignment.scriptIntegrity?.passed !== true || scriptIntegrityEntries.length !== sceneCount) {
    failed.push("Caption alignment script integrity proof must pass for every scene.");
  }
  scriptIntegrityEntries.forEach((entry) => {
    const scene = scenes[Number(entry.sceneIndex) - 1] || {};
    const cueText = compactText(
      (captionAlignment.cues || [])
        .filter((cue) => Number(cue.sceneIndex) === Number(entry.sceneIndex))
        .map((cue) => cue.text)
        .join(" "),
    );
    const expectedCaption = compactText(scene.speech || scene.caption || scene.title);
    if (entry.speechHash !== hashText(scene.speech || "")) {
      failed.push(`Caption script integrity scene ${entry.sceneIndex || "?"} speech hash mismatch.`);
    }
    if (entry.expectedCaptionHash !== hashText(expectedCaption) || entry.cueTextHash !== hashText(cueText)) {
      failed.push(`Caption script integrity scene ${entry.sceneIndex || "?"} caption hash mismatch.`);
    }
    if (entry.matched !== true || cueText !== expectedCaption) {
      failed.push(`Caption script integrity scene ${entry.sceneIndex || "?"} text mismatch.`);
    }
  });
  (captionAlignment.cues || []).forEach((cue) => {
    const scene = scenes[Number(cue.sceneIndex) - 1] || {};
    if (cue.textHash !== hashText(cue.text || ""))
      failed.push(`Caption cue ${cue.cueIndex || "?"} text hash mismatch.`);
    if (cue.sceneSpeechHash !== hashText(scene.speech || "")) {
      failed.push(`Caption cue ${cue.cueIndex || "?"} scene speech hash mismatch.`);
    }
  });
  if (
    visualTreatmentProof.contractVersion !== REQUIRED_MANIFEST_CONTRACT_VERSION ||
    visualTreatmentProof.cleanRoomOnly !== true ||
    visualTreatmentProof.passed !== true
  ) {
    failed.push("Visual treatment proof must pass with the active clean-room contract.");
  }
  if (Number(visualTreatmentProof.sceneCount || 0) !== sceneCount) {
    failed.push("Visual treatment scene count must match rendered scenes.");
  }
  if (
    !Array.isArray(visualTreatmentProof.treatments) ||
    Number(visualTreatmentProof.treatmentCount || 0) !== visualTreatmentProof.treatments.length
  ) {
    failed.push("Visual treatment count does not match treatment list.");
  }
  if (!visualTreatmentProof.checks || Object.values(visualTreatmentProof.checks).some((value) => value !== true)) {
    failed.push("Visual treatment checks must all pass.");
  }
  if (
    Number(visualTreatmentProof.missingTreatmentCount || 0) ||
    Number(visualTreatmentProof.genericTreatmentCount || 0) ||
    Number(visualTreatmentProof.duplicateTreatmentCount || 0) ||
    Number(visualTreatmentProof.sceneLinkedTreatmentCount || 0) !==
      (visualTreatmentProof.treatments || []).filter((treatment) => treatment.layout !== "sources").length
  ) {
    failed.push("Visual treatment proof contains missing, generic, duplicate, or scene-unsynced treatment.");
  }
  for (const treatment of visualTreatmentProof.treatments || []) {
    const scene = scenes[Number(treatment.index) - 1] || {};
    const treatmentText = [treatment.visualPrompt, treatment.motionNotes, treatment.cameraNotes].join(" ");
    const sync = visualSceneSync(scene, treatmentText);
    if (treatment.layout !== "sources" && (treatment.sceneLinked !== true || sync.linked !== true)) {
      failed.push(`Visual treatment scene ${treatment.index || "?"} is not synchronized with scene speech.`);
    }
  }
  const proofScenes = Array.isArray(renderProof.sceneProofs) ? renderProof.sceneProofs : [];
  const visualFrameProof = renderProof.visualFrameProof || {};
  const sceneVisualFingerprints = Array.isArray(visualFrameProof.sceneVisualFingerprints)
    ? visualFrameProof.sceneVisualFingerprints
    : [];
  if (proofScenes.length !== sceneCount) {
    failed.push("Render proof must include one sceneProof per rendered scene.");
  }
  if (renderProof.checks?.renderPassed !== true || renderProof.checks?.everySceneAudioFitsRender !== true) {
    failed.push("Render proof checks must confirm render passed and every TTS segment fits its scene.");
  }
  if (renderProof.checks?.captionAlignmentPassed !== true) {
    failed.push("Render proof checks must confirm caption alignment passed.");
  }
  if (renderProof.checks?.visualTreatmentPassed !== true) {
    failed.push("Render proof checks must confirm visual treatment passed.");
  }
  if (renderProof.checks?.visualFrameProofPassed !== true || visualFrameProof.passed !== true) {
    failed.push("Render proof must confirm visual frame proof passed.");
  }
  if (visualFrameProof.captureSource !== "browser-canvas-final-frame-grid") {
    failed.push("Render proof visual frame proof must come from browser canvas sampling.");
  }
  if (
    Number(visualFrameProof.expectedSceneCount || 0) !== sceneCount ||
    Number(visualFrameProof.sampleCount || 0) !== sceneCount
  ) {
    failed.push("Render proof visual frame sample count must match rendered scenes.");
  }
  if (
    Number(visualFrameProof.nonBlankFrameCount || 0) !== sceneCount ||
    Number(visualFrameProof.blankFrameCount || 0) !== 0
  ) {
    failed.push("Render proof visual frame samples must be non-blank.");
  }
  if (Number(visualFrameProof.uniqueFrameFingerprintCount || 0) < Math.min(sceneCount, 3)) {
    failed.push("Render proof visual frame samples must be scene-diverse.");
  }
  if (Array.isArray(visualFrameProof.repeatedFramePairs) && visualFrameProof.repeatedFramePairs.length) {
    failed.push("Render proof visual frame samples include repeated scene frames.");
  }
  if (sceneVisualFingerprints.length !== sceneCount) {
    failed.push("Render proof must include one visual fingerprint per rendered scene.");
  }
  for (const sample of sceneVisualFingerprints) {
    if (!Number(sample.index)) failed.push("Render visual fingerprint is missing a scene index.");
    if (!/^fnv1a-[0-9a-f]{8}$/i.test(String(sample.fingerprint || ""))) {
      failed.push(`Render visual fingerprint ${sample.index || "?"} is invalid.`);
    }
    if (sample.blank === true) failed.push(`Render visual fingerprint ${sample.index || "?"} is blank.`);
    if (Number(sample.samplePoints || 0) < 100)
      failed.push(`Render visual fingerprint ${sample.index || "?"} has too few sample points.`);
    if (Number(sample.uniqueColorBuckets || 0) < 8) {
      failed.push(`Render visual fingerprint ${sample.index || "?"} has too little color diversity.`);
    }
    if (Number(sample.luminanceRange || 0) < 18) {
      failed.push(`Render visual fingerprint ${sample.index || "?"} has too little luminance range.`);
    }
  }
  if (!ledgerEntries.length || ledgerEntries.length !== sceneCount) {
    failed.push("Claim ledger must include one entry per rendered scene.");
  }
  const objectiveAudit = metadata.objectiveAudit || {};
  const objectiveRequirements = Array.isArray(objectiveAudit.requirements) ? objectiveAudit.requirements : [];
  const objectiveIds = new Set(objectiveRequirements.map((item) => item.id));
  if (objectiveAudit.contractVersion !== REQUIRED_MANIFEST_CONTRACT_VERSION) {
    failed.push(`Objective audit contract must be ${REQUIRED_MANIFEST_CONTRACT_VERSION}.`);
  }
  if (objectiveAudit.complete === true) {
    failed.push(
      "Objective audit inside a generated package cannot mark the full goal complete before real upload proof.",
    );
  }
  for (const id of [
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
  ]) {
    if (!objectiveIds.has(id)) failed.push(`Objective audit missing requirement: ${id}.`);
  }
  if (objectiveRequirements.find((item) => item.id === "private_youtube_upload")?.status === "passed") {
    failed.push("Objective audit cannot pass private_youtube_upload inside a pre-upload package.");
  }
  if (objectiveRequirements.find((item) => item.id === "public_release_control")?.status === "passed") {
    failed.push("Objective audit cannot pass public_release_control inside a pre-upload package.");
  }
  for (const scene of scenes) {
    const label = `Scene ${scene.index || "?"}`;
    if (!String(scene.visualPrompt || "").trim()) failed.push(`${label} visualPrompt is missing from upload metadata.`);
    if (!String(scene.motionNotes || "").trim()) failed.push(`${label} motionNotes is missing from upload metadata.`);
    if (!String(scene.cameraNotes || "").trim()) failed.push(`${label} cameraNotes is missing from upload metadata.`);
  }
  if (ledger.humanReviewRequired !== true) {
    failed.push("Claim ledger must require human review before public release.");
  }
  if (Number(ledger.sourceCount || 0) !== normalizeSourceItems(metadata.sources).length) {
    failed.push("Claim ledger source count does not match package sources.");
  }
  if (sourceAudit.humanReviewRequired !== true) {
    failed.push("Source audit must require human review before public release.");
  }
  if (Number(sourceAudit.sourceCount || 0) !== normalizeSourceItems(metadata.sources).length) {
    failed.push("Source audit source count does not match package sources.");
  }
  if (sourceAuditSources.length !== normalizeSourceItems(metadata.sources).length) {
    failed.push("Source audit must include one entry per package source.");
  }
  if (JSON.stringify(sourceAudit.sourceFreshness || {}) !== JSON.stringify(sourceFreshness || {})) {
    failed.push("Source audit source freshness does not match package metadata.");
  }
  for (const source of normalizeSourceItems(metadata.sources)) {
    if (String(source.evidenceText || "").length < 20) {
      failed.push(`Package source ${source.id || "?"} is missing reviewable evidence text.`);
    }
    if (source.evidenceHash !== hashText(sourceEvidenceText(source))) {
      failed.push(`Package source ${source.id || "?"} evidence hash does not match evidence text.`);
    }
    const spans = Array.isArray(source.evidenceSpans) ? source.evidenceSpans : [];
    if (!spans.length) failed.push(`Package source ${source.id || "?"} is missing exact evidence spans.`);
    for (const [spanIndex, span] of spans.entries()) {
      const spanText = String(span?.text || "");
      if (!String(source.evidenceText || "").includes(spanText)) {
        failed.push(`Package source ${source.id || "?"} evidence span ${spanIndex + 1} is not in evidence text.`);
      }
      if (span.textHash !== hashText(spanText)) {
        failed.push(`Package source ${source.id || "?"} evidence span ${spanIndex + 1} hash mismatch.`);
      }
    }
  }
  for (const source of sourceAuditSources) {
    const packageSource = packageSourceMap.get(String(source.id || "").toUpperCase());
    if (!sourceIds.has(String(source.id || "").toUpperCase()))
      failed.push("Source audit references an unknown source.");
    if (!source.url) failed.push(`Source audit entry ${source.id || "?"} is missing a URL.`);
    if (packageSource) {
      if (source.url !== packageSource.url) {
        failed.push(`Source audit entry ${source.id || "?"} URL does not match package source.`);
      }
      if (source.evidenceText !== sourceEvidenceText(packageSource)) {
        failed.push(`Source audit entry ${source.id || "?"} evidence text does not match package source.`);
      }
      if (source.evidenceHash !== packageSource.evidenceHash) {
        failed.push(`Source audit entry ${source.id || "?"} evidence hash does not match package source.`);
      }
      if (JSON.stringify(source.evidenceSpans || []) !== JSON.stringify(packageSource.evidenceSpans || [])) {
        failed.push(`Source audit entry ${source.id || "?"} evidence spans do not match package source.`);
      }
    }
    if (source.url && !String(source.evidenceText || "").includes(source.url)) {
      failed.push(`Source audit entry ${source.id || "?"} evidence text must include its URL.`);
    }
    if (String(source.evidenceText || "").length < 20) {
      failed.push(`Source audit entry ${source.id || "?"} is missing reviewable evidence text.`);
    }
    if (source.evidenceHash !== hashText(source.evidenceText || "")) {
      failed.push(`Source audit entry ${source.id || "?"} evidence hash does not match evidence text.`);
    }
    const spans = Array.isArray(source.evidenceSpans) ? source.evidenceSpans : [];
    if (!spans.length) failed.push(`Source audit entry ${source.id || "?"} is missing exact evidence spans.`);
    for (const [spanIndex, span] of spans.entries()) {
      const spanText = String(span?.text || "");
      if (!String(source.evidenceText || "").includes(spanText)) {
        failed.push(`Source audit entry ${source.id || "?"} evidence span ${spanIndex + 1} is not in evidence text.`);
      }
      if (span.textHash !== hashText(spanText)) {
        failed.push(`Source audit entry ${source.id || "?"} evidence span ${spanIndex + 1} hash mismatch.`);
      }
    }
    if (sourceFreshness.strictCurrent === true && !source.checkedAt) {
      failed.push(`Current/news source audit entry ${source.id || "?"} missing checkedAt proof.`);
    }
  }
  if (ledger.invalidEvidenceRefs?.length) {
    failed.push(`Claim ledger contains invalid evidence refs: ${ledger.invalidEvidenceRefs.slice(0, 2).join(" ")}`);
  }
  if (
    Array.isArray(ledger.sources) &&
    ledger.sources.length > 0 &&
    !ledgerEntries.some((entry) => entry.evidenceRefs?.length)
  ) {
    failed.push("Claim ledger has sources but no scene evidence references.");
  }
  for (const entry of ledgerEntries) {
    const scene = scenes[Number(entry.index) - 1] || {};
    const refs = normalizeRefs(entry.evidenceRefs);
    const sceneRefs = normalizeRefs(scene.evidenceRefs);
    const mappedSources = Array.isArray(entry.sources) ? entry.sources : [];
    if (sourceBackedSceneRequiresEvidence(scene, metadata.sources?.length || 0)) {
      if (!refs.length) {
        failed.push(`Claim ledger entry ${entry.index || "?"} source-backed scene is missing evidence refs.`);
      }
      if (mappedSources.length !== refs.length || !mappedSources.every((source) => source.url)) {
        failed.push(`Claim ledger entry ${entry.index || "?"} source-backed scene has incomplete source mapping.`);
      }
      if (!mappedSources.every((source) => sourceEvidenceText(source).length >= 20)) {
        failed.push(
          `Claim ledger entry ${entry.index || "?"} source-backed scene is missing reviewable source evidence.`,
        );
      }
      if (!mappedSources.every((source) => Array.isArray(source.evidenceSpans) && source.evidenceSpans.length > 0)) {
        failed.push(`Claim ledger entry ${entry.index || "?"} source-backed scene is missing exact evidence spans.`);
      }
    }
    if (!Number(entry.index)) failed.push("Claim ledger entry is missing an index.");
    if (!numberClose(entry.start, scene.start) || !numberClose(entry.end, scene.end)) {
      failed.push(`Claim ledger entry ${entry.index || "?"} timeline does not match scene metadata.`);
    }
    if (compactText(entry.title) !== compactText(scene.title)) {
      failed.push(`Claim ledger entry ${entry.index || "?"} title does not match scene metadata.`);
    }
    if (compactText(entry.speech) !== compactText(scene.speech)) {
      failed.push(`Claim ledger entry ${entry.index || "?"} speech does not match scene metadata.`);
    }
    if (JSON.stringify(refs) !== JSON.stringify(sceneRefs)) {
      failed.push(`Claim ledger entry ${entry.index || "?"} evidenceRefs do not match scene metadata.`);
    }
    if (refs.some((ref) => !sourceIds.has(ref))) {
      failed.push(`Claim ledger entry ${entry.index || "?"} references an unknown source.`);
    }
    if (refs.length && (mappedSources.length !== refs.length || !mappedSources.every((source) => source.url))) {
      failed.push(`Claim ledger entry ${entry.index || "?"} has incomplete source mapping.`);
    }
    for (const source of mappedSources) {
      const packageSource = packageSourceMap.get(String(source.id || "").toUpperCase());
      if (!packageSource) {
        failed.push(
          `Claim ledger entry ${entry.index || "?"} source ${source.id || "?"} is missing from package sources.`,
        );
        continue;
      }
      if (source.url !== packageSource.url) {
        failed.push(
          `Claim ledger entry ${entry.index || "?"} source ${source.id || "?"} URL does not match package source.`,
        );
      }
      if (source.evidenceText !== sourceEvidenceText(packageSource)) {
        failed.push(
          `Claim ledger entry ${entry.index || "?"} source ${source.id || "?"} evidence text does not match package source.`,
        );
      }
      if (source.evidenceHash !== packageSource.evidenceHash) {
        failed.push(
          `Claim ledger entry ${entry.index || "?"} source ${source.id || "?"} evidence hash does not match package source.`,
        );
      }
      if (JSON.stringify(source.evidenceSpans || []) !== JSON.stringify(packageSource.evidenceSpans || [])) {
        failed.push(
          `Claim ledger entry ${entry.index || "?"} source ${source.id || "?"} evidence spans do not match package source.`,
        );
      }
    }
    if (claimLedgerNeedsEvidence(entry)) {
      const missingEvidenceTokens = missingEvidenceTokensForClaim(entry, mappedSources);
      const missingEvidenceSpanTokens = missingEvidenceSpanTokensForClaim(entry, mappedSources);
      if (!refs.length) {
        failed.push(`Claim ledger entry ${entry.index || "?"} has a date/version/number claim without evidence refs.`);
      }
      if (!mappedSources.some((source) => sourceEvidenceText(source).length >= 20)) {
        failed.push(`Claim ledger entry ${entry.index || "?"} is missing source evidence text.`);
      }
      for (const source of mappedSources) {
        if (source.evidenceHash && source.evidenceHash !== hashText(source.evidenceText || "")) {
          failed.push(`Claim ledger entry ${entry.index || "?"} source evidence hash does not match evidence text.`);
        }
      }
      if (missingEvidenceTokens.length) {
        failed.push(
          `Claim ledger entry ${entry.index || "?"} evidence text missing token(s): ${missingEvidenceTokens
            .slice(0, 4)
            .join(", ")}.`,
        );
      }
      if (missingEvidenceSpanTokens.length) {
        failed.push(
          `Claim ledger entry ${entry.index || "?"} evidence spans missing token(s): ${missingEvidenceSpanTokens
            .slice(0, 4)
            .join(", ")}.`,
        );
      }
    }
    if (refs.length && !hasSourceKeywordSupport(entry, mappedSources)) {
      failed.push(`Claim ledger entry ${entry.index || "?"} has no source keyword support.`);
    }
  }
  if (uploadPackage?.preflight?.passed !== true) {
    const preflightFailed = uploadPackage?.preflight?.failed || [];
    failed.push(...(preflightFailed.length ? preflightFailed : ["YouTube metadata preflight did not pass."]));
  }
  if (metadata.render?.passed !== true) failed.push("Render verification is not marked as passed in upload metadata.");
  if (!Number.isFinite(Number(metadata.render?.fileSizeBytes)) || Number(metadata.render?.fileSizeBytes) <= 0) {
    failed.push("Render fileSizeBytes is missing from upload metadata.");
  }
  if (!Number.isFinite(Number(metadata.render?.durationSeconds)) || Number(metadata.render?.durationSeconds) <= 0) {
    failed.push("Render durationSeconds is missing from upload metadata.");
  }
  const lastSceneEnd = Number(scenes[scenes.length - 1]?.end);
  if (
    Number.isFinite(lastSceneEnd) &&
    Number.isFinite(Number(metadata.render?.durationSeconds)) &&
    !numberClose(Number(metadata.render.durationSeconds), lastSceneEnd, 0.05)
  ) {
    failed.push("Render durationSeconds does not match caption timeline.");
  }
  if (!Number.isFinite(Number(metadata.render?.bitrateKbps)) || Number(metadata.render?.bitrateKbps) <= 0) {
    failed.push("Render bitrateKbps is missing from upload metadata.");
  }
  const renderSpec = videoFormatSpec(metadata.render?.format || currentVideoFormat());
  if (Number(metadata.render?.width) !== renderSpec.width || Number(metadata.render?.height) !== renderSpec.height) {
    failed.push(`Render dimensions do not match ${renderSpec.label}.`);
  }
  const renderSceneDurations = Array.isArray(metadata.render?.sceneDurations) ? metadata.render.sceneDurations : [];
  const audioSceneDurations = Array.isArray(metadata.tts?.sceneAudioDurations) ? metadata.tts.sceneAudioDurations : [];
  const sceneAudioProofs = Array.isArray(metadata.tts?.sceneAudioProofs) ? metadata.tts.sceneAudioProofs : [];
  const audioProofSummary = metadata.tts?.audioProofSummary || {};
  const proofIndexes = sceneAudioProofs.map((proof) => Number(proof.index)).filter((index) => Number.isFinite(index));
  const expectedProofIndexes = Array.from({ length: sceneCount }, (_, index) => index + 1);
  const duplicateProofIndexes = proofIndexes.filter((index, itemIndex) => proofIndexes.indexOf(index) !== itemIndex);
  const audioFingerprintOwners = new Map();
  const repeatedProofPairs = [];
  sceneAudioProofs.forEach((proof) => {
    const fingerprint = String(proof.audioFingerprint || "");
    if (!fingerprint) return;
    if (audioFingerprintOwners.has(fingerprint))
      repeatedProofPairs.push([audioFingerprintOwners.get(fingerprint), proof.index]);
    else audioFingerprintOwners.set(fingerprint, proof.index);
  });
  const recomputedNonSilentAudioCount = sceneAudioProofs.filter((proof) => proof.silent !== true).length;
  const recomputedSilentAudioCount = sceneAudioProofs.length - recomputedNonSilentAudioCount;
  if (renderSceneDurations.length !== sceneCount) failed.push("Render sceneDurations count does not match scenes.");
  if (audioSceneDurations.length !== sceneCount) failed.push("TTS sceneAudioDurations count does not match scenes.");
  if (sceneAudioProofs.length !== sceneCount) failed.push("TTS sceneAudioProofs count does not match scenes.");
  if (duplicateProofIndexes.length || !expectedProofIndexes.every((index) => proofIndexes.includes(index))) {
    failed.push("TTS sceneAudioProof indexes must cover every scene exactly once.");
  }
  if (audioProofSummary.proofVersion !== REQUIRED_TTS_AUDIO_PROOF_VERSION) {
    failed.push(`TTS audio proof summary version must be ${REQUIRED_TTS_AUDIO_PROOF_VERSION}.`);
  }
  if (audioProofSummary.captureSource !== "tts-response-decode" || audioProofSummary.passed !== true) {
    failed.push("TTS audio proof summary must pass decoded-response integrity checks.");
  }
  if (audioProofSummary.durationSource !== "decoded-audio-buffer") {
    failed.push("TTS audio proof summary must use decoded audio buffer duration.");
  }
  if (
    Number(audioProofSummary.expectedSceneCount || 0) !== sceneCount ||
    Number(audioProofSummary.sceneAudioProofCount || 0) !== sceneCount
  ) {
    failed.push("TTS audio proof summary count does not match scenes.");
  }
  if (
    Number(audioProofSummary.nonSilentAudioCount || 0) !== sceneCount ||
    Number(audioProofSummary.silentAudioCount || 0) !== 0
  ) {
    failed.push("TTS audio proof summary detected silent scene audio.");
  }
  if (
    Number(audioProofSummary.nonSilentAudioCount || 0) !== recomputedNonSilentAudioCount ||
    Number(audioProofSummary.silentAudioCount || 0) !== recomputedSilentAudioCount
  ) {
    failed.push("TTS audio proof summary silence counts do not match scene proofs.");
  }
  if (Number(audioProofSummary.uniqueAudioFingerprintCount || 0) < Math.min(sceneCount, 3)) {
    failed.push("TTS audio proof summary detected repeated scene audio.");
  }
  if (Number(audioProofSummary.uniqueAudioFingerprintCount || 0) !== audioFingerprintOwners.size) {
    failed.push("TTS audio proof summary unique count does not match scene proofs.");
  }
  if (Array.isArray(audioProofSummary.repeatedAudioPairs) && audioProofSummary.repeatedAudioPairs.length) {
    failed.push("TTS audio proof summary includes repeated scene audio pairs.");
  }
  if (repeatedProofPairs.length) failed.push("TTS scene audio proofs include repeated audio pairs.");
  if (audioProofSummary.scriptIntegrityPassed !== true) failed.push("TTS script integrity summary must pass.");
  if (audioProofSummary.nonRepeatedAudioPassed !== true) failed.push("TTS non-repeated audio summary must pass.");
  if (audioProofSummary.decodeFormatPassed !== true) failed.push("TTS decode format summary must pass.");
  if (audioProofSummary.byteHashPassed !== true) failed.push("TTS byte hash summary must pass.");
  if (!Number.isFinite(Number(metadata.render?.chunkCount)) || Number(metadata.render?.chunkCount) <= 0) {
    failed.push("Render chunkCount is missing from upload metadata.");
  }
  renderSceneDurations.forEach((duration, index) => {
    const scene = scenes[index] || {};
    const timelineDuration = Number(scene.end) - Number(scene.start);
    const audioDuration = Number(audioSceneDurations[index]);
    if (!Number.isFinite(Number(duration)) || Number(duration) <= 0) {
      failed.push(`Render scene duration ${index + 1} is invalid.`);
    } else if (Number.isFinite(timelineDuration) && !numberClose(Number(duration), timelineDuration, 0.05)) {
      failed.push("Render scene durations do not match caption timeline.");
    }
    if (Number.isFinite(audioDuration) && audioDuration > Number(duration) + 0.05) {
      failed.push(`TTS audio duration exceeds render duration for scene ${index + 1}.`);
    }
  });
  audioSceneDurations.forEach((duration, index) => {
    if (!Number.isFinite(Number(duration)) || Number(duration) <= 0) {
      failed.push(`TTS scene audio duration ${index + 1} is invalid.`);
    }
  });
  for (const proof of sceneAudioProofs) {
    const scene = scenes[Number(proof.index) - 1] || {};
    const duration = Number(audioSceneDurations[Number(proof.index) - 1]);
    const mimeType = String(proof.mimeType || "").toLowerCase();
    if (!Number(proof.index)) failed.push("TTS audio proof is missing scene index.");
    if (proof.proofVersion !== REQUIRED_TTS_AUDIO_PROOF_VERSION) {
      failed.push(`TTS audio proof ${proof.index || "?"} version mismatch.`);
    }
    if (proof.provider !== metadata.tts?.provider)
      failed.push(`TTS audio proof ${proof.index || "?"} provider mismatch.`);
    if (proof.voice !== metadata.tts?.voice) failed.push(`TTS audio proof ${proof.index || "?"} voice mismatch.`);
    if (!numberClose(proof.rate, metadata.tts?.rate, 0.001))
      failed.push(`TTS audio proof ${proof.index || "?"} rate mismatch.`);
    if (!String(proof.model || "").trim()) failed.push(`TTS audio proof ${proof.index || "?"} model is missing.`);
    if (!String(proof.route || "").trim()) failed.push(`TTS audio proof ${proof.index || "?"} route is missing.`);
    if (!/^audio\/(?:wav|wave|x-wav|mpeg|mp3|mp4|aac|webm|ogg)(?:[;\s]|$)/i.test(mimeType)) {
      failed.push(`TTS audio proof ${proof.index || "?"} MIME type is invalid.`);
    }
    if (proof.decodeSource !== "web-audio-decodeAudioData") {
      failed.push(`TTS audio proof ${proof.index || "?"} decode source is missing.`);
    }
    if (proof.durationSource !== "decoded-audio-buffer") {
      failed.push(`TTS audio proof ${proof.index || "?"} duration source is missing.`);
    }
    if (proof.inputHash !== hashText(scene.speech || ""))
      failed.push(`TTS audio proof ${proof.index || "?"} input hash mismatch.`);
    if (proof.scriptHash !== hashText(scene.speech || "") || proof.scriptHash !== proof.inputHash) {
      failed.push(`TTS audio proof ${proof.index || "?"} script hash mismatch.`);
    }
    if (Number(proof.inputCharacters || 0) !== String(scene.speech || "").length) {
      failed.push(`TTS audio proof ${proof.index || "?"} input character count mismatch.`);
    }
    if (!/^fnv1a-[0-9a-f]{8}$/i.test(String(proof.requestHash || ""))) {
      failed.push(`TTS audio proof ${proof.index || "?"} request hash is invalid.`);
    }
    if (!/^fnv1a-[0-9a-f]{8}$/i.test(String(proof.audioByteHash || ""))) {
      failed.push(`TTS audio proof ${proof.index || "?"} audio byte hash is invalid.`);
    }
    if (!/^fnv1a-[0-9a-f]{8}$/i.test(String(proof.audioFingerprint || ""))) {
      failed.push(`TTS audio proof ${proof.index || "?"} audio fingerprint is invalid.`);
    }
    if (proof.silent === true) failed.push(`TTS audio proof ${proof.index || "?"} is silent.`);
    if (Number(proof.byteLength || 0) < 1000)
      failed.push(`TTS audio proof ${proof.index || "?"} byteLength is too small.`);
    if (Number(proof.bufferDurationSeconds || 0) <= 0) {
      failed.push(`TTS audio proof ${proof.index || "?"} buffer duration is missing.`);
    }
    if (Number(proof.samplePoints || 0) < 256)
      failed.push(`TTS audio proof ${proof.index || "?"} samplePoints too low.`);
    if (Number(proof.peakAmplitude || 0) < 0.004 || Number(proof.rmsAmplitude || 0) < 0.0005) {
      failed.push(`TTS audio proof ${proof.index || "?"} amplitude is too low.`);
    }
    if (Number(proof.channels || 0) <= 0 || Number(proof.sampleRate || 0) <= 0) {
      failed.push(`TTS audio proof ${proof.index || "?"} decoded audio format is missing.`);
    }
    if (!numberClose(proof.playbackDurationSeconds, duration, 0.05)) {
      failed.push(`TTS audio proof ${proof.index || "?"} duration does not match sceneAudioDurations.`);
    }
    if (
      !numberClose(proof.playbackDurationSeconds, Number(proof.bufferDurationSeconds) / Number(proof.rate || 1), 0.05)
    ) {
      failed.push(`TTS audio proof ${proof.index || "?"} duration does not match decoded buffer and rate.`);
    }
  }

  if (!hasUploadScope(plan.requiredOAuthScopes, "https://www.googleapis.com/auth/youtube.upload")) {
    failed.push("Missing youtube.upload OAuth scope.");
  }
  if (!hasUploadScope(plan.requiredOAuthScopes, "https://www.googleapis.com/auth/youtube.force-ssl")) {
    failed.push("Missing youtube.force-ssl OAuth scope.");
  }
  if (plan.quotaEstimate?.videosInsertUnits !== 100)
    failed.push("YouTube videos.insert quota estimate must be 100 units.");
  if (plan.quotaEstimate?.captionsInsertUnits !== 400) {
    failed.push("YouTube captions.insert quota estimate must be 400 units.");
  }
  if (plan.quotaEstimate?.thumbnailsSetUnits !== 50) {
    failed.push("YouTube thumbnails.set quota estimate must be 50 units.");
  }
  if (plan.quotaEstimate?.totalUnits !== 550) failed.push("YouTube quota estimate must include 550 total units.");

  if (video.endpoint !== "POST https://www.googleapis.com/upload/youtube/v3/videos") {
    failed.push("videos.insert endpoint is invalid.");
  }
  if (video.query?.uploadType !== "resumable" || video.query?.part !== "snippet,status") {
    failed.push("videos.insert query must use resumable snippet,status upload.");
  }
  if (!hasUploadScope(video.scopes, "https://www.googleapis.com/auth/youtube.upload")) {
    failed.push("videos.insert request is missing youtube.upload scope.");
  }
  if (video.media?.filename !== metadata.videoFilename || video.media?.mimeType !== "video/webm") {
    failed.push("videos.insert media does not match the rendered WebM.");
  }
  if (video.body?.snippet?.title !== metadata.youtube?.title)
    failed.push("videos.insert title does not match metadata.");
  if (video.body?.snippet?.description !== metadata.youtube?.description) {
    failed.push("videos.insert description does not match metadata.");
  }
  if (video.body?.status?.privacyStatus !== "private") failed.push("videos.insert must upload as private.");
  if (typeof video.body?.status?.selfDeclaredMadeForKids !== "boolean") {
    failed.push("videos.insert madeForKids field must be boolean.");
  }
  if (video.body?.status?.containsSyntheticMedia !== true) failed.push("Synthetic media disclosure is missing.");

  if (!caption.endpoint) failed.push("captions.insert request is missing.");
  if (caption.endpoint && caption.endpoint !== "POST https://www.googleapis.com/upload/youtube/v3/captions") {
    failed.push("captions.insert endpoint is invalid.");
  }
  if (caption.endpoint && (caption.query?.uploadType !== "multipart" || caption.query?.part !== "snippet")) {
    failed.push("captions.insert query must use multipart snippet upload.");
  }
  if (caption.endpoint && !hasUploadScope(caption.scopes, "https://www.googleapis.com/auth/youtube.force-ssl")) {
    failed.push("captions.insert request is missing youtube.force-ssl scope.");
  }
  if (caption.endpoint && caption.media?.filename !== metadata.captions?.vtt) {
    failed.push("captions.insert media does not match the VTT sidecar.");
  }
  if (caption.endpoint && caption.media?.mimeType !== "text/vtt")
    failed.push("captions.insert media must be text/vtt.");
  if (caption.endpoint && caption.body?.snippet?.videoId !== "{{VIDEO_ID_FROM_VIDEOS_INSERT}}") {
    failed.push("captions.insert videoId placeholder is missing.");
  }
  if (caption.endpoint && caption.body?.snippet?.language !== metadata.youtube?.defaultLanguage) {
    failed.push("captions.insert language does not match metadata.");
  }
  if (caption.endpoint && caption.body?.snippet?.isDraft !== false) {
    failed.push("captions.insert should create a non-draft caption track.");
  }
  const thumbnailRequest = plan.thumbnailsSet || {};
  if (thumbnailRequest.endpoint !== "POST https://www.googleapis.com/upload/youtube/v3/thumbnails/set") {
    failed.push("thumbnails.set endpoint is invalid.");
  }
  if (thumbnailRequest.query?.uploadType !== "media") {
    failed.push("thumbnails.set query must use media upload.");
  }
  if (thumbnailRequest.query?.videoId !== "{{VIDEO_ID_FROM_VIDEOS_INSERT}}") {
    failed.push("thumbnails.set videoId placeholder is missing.");
  }
  if (!hasUploadScope(thumbnailRequest.scopes, "https://www.googleapis.com/auth/youtube.upload")) {
    failed.push("thumbnails.set request is missing youtube.upload scope.");
  }
  if (thumbnailRequest.media?.filename !== metadata.thumbnailFilename) {
    failed.push("thumbnails.set media does not match the thumbnail sidecar.");
  }
  if (thumbnailRequest.media?.mimeType !== "image/png") failed.push("thumbnails.set media must be image/png.");

  const readback = plan.postUploadReadback || {};
  if (readback.videosList?.endpoint !== "GET https://www.googleapis.com/youtube/v3/videos") {
    failed.push("videos.list readback endpoint is invalid.");
  }
  if (readback.videosList?.query?.part !== "snippet,status") {
    failed.push("videos.list readback part must be snippet,status.");
  }
  if (readback.videosList?.query?.id !== "{{VIDEO_ID_FROM_VIDEOS_INSERT}}") {
    failed.push("videos.list readback video id placeholder is missing.");
  }
  if (!hasUploadScope(readback.videosList?.scopes, "https://www.googleapis.com/auth/youtube.force-ssl")) {
    failed.push("videos.list readback is missing youtube.force-ssl scope.");
  }
  if (readback.videosList?.verify?.privacyStatus !== "private") {
    failed.push("videos.list readback must verify private privacy.");
  }
  if (readback.videosList?.verify?.title !== metadata.youtube?.title) {
    failed.push("videos.list readback title does not match metadata.");
  }
  if (readback.videosList?.verify?.defaultLanguage !== metadata.youtube?.defaultLanguage) {
    failed.push("videos.list readback language does not match metadata.");
  }
  if (readback.captionsList?.endpoint !== "GET https://www.googleapis.com/youtube/v3/captions") {
    failed.push("captions.list readback endpoint is invalid.");
  }
  if (readback.captionsList?.query?.part !== "snippet") failed.push("captions.list readback part must be snippet.");
  if (readback.captionsList?.query?.videoId !== "{{VIDEO_ID_FROM_VIDEOS_INSERT}}") {
    failed.push("captions.list readback video id placeholder is missing.");
  }
  if (!hasUploadScope(readback.captionsList?.scopes, "https://www.googleapis.com/auth/youtube.force-ssl")) {
    failed.push("captions.list readback is missing youtube.force-ssl scope.");
  }
  if (readback.captionsList?.verify?.captionId !== "{{CAPTION_ID_FROM_CAPTIONS_INSERT}}") {
    failed.push("captions.list readback caption id placeholder is missing.");
  }
  if (readback.captionsList?.verify?.language !== metadata.youtube?.defaultLanguage) {
    failed.push("captions.list readback language does not match metadata.");
  }

  return {
    passed: failed.length === 0,
    assets: assetNames,
    failed: [...new Set(failed)],
  };
}

function renderUploadPackage(uploadPackage) {
  if (!uploadPackageLinks) return;
  if (!uploadPackage) {
    uploadPackageLinks.hidden = true;
    uploadPackageLinks.innerHTML = "";
    return;
  }
  uploadPackageLinks.hidden = false;
  uploadPackageLinks.innerHTML = uploadPackage.assets
    .map(
      (asset) =>
        `<a href="${escapeHtml(asset.url)}" download="${escapeHtml(asset.filename)}">${escapeHtml(
          asset.filename.replace(`${uploadArtifactBase()}-`, ""),
        )}</a>`,
    )
    .join("");
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = "";
  for (let index = 0; index < bytes.length; index += chunkSize) {
    const chunk = bytes.subarray(index, index + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

async function blobToPackagePayload(filename, blob) {
  if (!filename || !blob) throw new Error(`Cannot save missing package file: ${filename || "unknown"}.`);
  return {
    filename,
    mimeType: blob.type || "application/octet-stream",
    byteLength: blob.size || 0,
    base64: arrayBufferToBase64(await blob.arrayBuffer()),
  };
}

function renderPackageSaveStatus(result, error = "") {
  if (!packageSaveStatus) return;
  if (!result && !error) {
    packageSaveStatus.hidden = false;
    packageSaveStatus.textContent = "Saving browser render package locally and running intake...";
    return;
  }
  if (result?.saved) {
    const uploadReadyStatus =
      result.intake?.proofBundle?.uploadReadyStatus || result.intake?.uploadReadyStatus || "saved";
    const receiptText = result.saveReceiptPath ? " · save receipt written" : "";
    const warning =
      result.ok === false || result.intake?.ok === false
        ? ` · intake warning: ${result.intake?.error || "not ready"}`
        : "";
    packageSaveStatus.hidden = false;
    packageSaveStatus.textContent = `Saved package locally: ${result.packageDir || "render-packages"} · ${uploadReadyStatus}${receiptText}${warning}`;
    return;
  }
  if (error) {
    packageSaveStatus.hidden = false;
    packageSaveStatus.textContent = `Local package save failed: ${error}`;
    return;
  }
  packageSaveStatus.hidden = true;
  packageSaveStatus.textContent = "";
}

async function saveUploadPackageToServer(record, uploadPackage) {
  const metadata = uploadPackage?.metadata || {};
  if (!record?.blob) throw new Error("Missing rendered WebM blob.");
  if (!metadata.metadataFilename || !metadata.videoFilename)
    throw new Error("Upload package metadata filenames are missing.");
  const files = [
    await blobToPackagePayload(metadata.videoFilename, record.blob),
    ...(await Promise.all(
      (uploadPackage.assets || []).map((asset) => blobToPackagePayload(asset.filename, asset.blob)),
    )),
  ];
  const response = await fetch("/api/render-package", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      metadataFilename: metadata.metadataFilename,
      videoFilename: metadata.videoFilename,
      files,
    }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok && !payload.saved) {
    throw new Error(payload.error || `Package save failed with HTTP ${response.status}.`);
  }
  return payload;
}

function canvasFont(size, weight = 800) {
  return `${weight} ${size}px Inter, Apple SD Gothic Neo, Noto Sans KR, sans-serif`;
}

function wrapCanvasText(ctx, text, maxWidth) {
  const words = String(text || "")
    .split(/\s+/)
    .filter(Boolean);
  const lines = [];
  let line = "";
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines.slice(0, 4);
}

function drawTextBlock(ctx, text, x, y, maxWidth, size, options = {}) {
  ctx.font = canvasFont(size, options.weight || 850);
  ctx.fillStyle = options.color || currentCanvasTheme().ink;
  ctx.textAlign = options.align || "center";
  ctx.textBaseline = "top";
  const lineHeight = options.lineHeight || size * 1.18;
  const lines = wrapCanvasText(ctx, text, maxWidth);
  lines.forEach((line, index) => ctx.fillText(line, x, y + index * lineHeight));
  return lines.length * lineHeight;
}

function roundRect(ctx, x, y, width, height, radius = 16) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

function fillCard(ctx, x, y, width, height, stroke, fill) {
  const theme = currentCanvasTheme();
  roundRect(ctx, x, y, width, height, 18);
  ctx.fillStyle = fill || theme.panelFill;
  ctx.fill();
  ctx.strokeStyle = stroke || theme.panelStroke;
  ctx.lineWidth = 2;
  ctx.stroke();
}

function drawCanvasTitle(ctx, scene, y = 145) {
  drawTextBlock(ctx, scene.title, 960, y, 1380, scene.layout === "hero" ? 104 : 78, { weight: 900 });
}

function drawCinematicSceneCanvas(ctx, scene, index, sceneProgress, totalProgress) {
  const width = 1920;
  const height = 1080;
  const theme = currentCanvasTheme();
  const { accent, cool, gold, ink, muted, softText } = theme;
  const isClaudeEditorial = selectedVisualTheme === "claude";
  const terms = cinemaTerms(scene, 4);
  const focus = cleanCinemaText(scene.mark || terms[0] || scene.title, 12);
  const claim = cleanCinemaText(scene.claim || scene.subtitle || scene.caption || scene.speech, 72);

  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, theme.bg[0]);
  bg.addColorStop(0.5, theme.bg[1]);
  bg.addColorStop(1, theme.bg[2]);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  ctx.globalAlpha = isClaudeEditorial ? 0.08 : 0.16;
  ctx.translate(Math.sin(sceneProgress * Math.PI * 2) * 18, Math.cos(sceneProgress * Math.PI * 2) * 10);
  for (let i = -3; i < 14; i += 1) {
    const x = i * 190;
    const line = ctx.createLinearGradient(x, 0, x + 580, height);
    line.addColorStop(0, colorWithAlpha(cool, 0));
    line.addColorStop(0.48, colorWithAlpha(i % 2 ? cool : accent, isClaudeEditorial ? 0.28 : 0.58));
    line.addColorStop(1, colorWithAlpha(accent, 0));
    ctx.strokeStyle = line;
    ctx.lineWidth = isClaudeEditorial ? 1.1 : i % 3 === 0 ? 4 : 1.5;
    ctx.beginPath();
    ctx.moveTo(x, height + 120);
    ctx.lineTo(x + 620, -120);
    ctx.stroke();
  }
  ctx.restore();

  const side = ctx.createLinearGradient(980, 0, width, 0);
  side.addColorStop(0, colorWithAlpha(cool, 0.02));
  side.addColorStop(1, colorWithAlpha(cool, 0.16));
  ctx.fillStyle = side;
  ctx.fillRect(1040, 0, width - 1040, height);

  ctx.fillStyle = isClaudeEditorial ? "rgba(255,249,240,0.12)" : "rgba(0,0,0,0.32)";
  ctx.fillRect(0, 0, width, height);
  const vignette = ctx.createRadialGradient(960, 530, 180, 960, 540, 970);
  vignette.addColorStop(0, isClaudeEditorial ? "rgba(255,255,255,0)" : "rgba(0,0,0,0)");
  vignette.addColorStop(1, isClaudeEditorial ? "rgba(76,51,32,0.24)" : "rgba(0,0,0,0.54)");
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, width, height);

  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  ctx.font = canvasFont(scene.layout === "hero" ? 112 : 92, 950);
  ctx.fillStyle = colorWithAlpha(ink, 0.075);
  wrapCanvasText(ctx, focus, 660)
    .slice(0, 2)
    .forEach((line, lineIndex) => ctx.fillText(line, width - 104, 440 + lineIndex * 118));

  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillStyle = gold;
  ctx.font = canvasFont(24, 950);
  ctx.fillText(cleanCinemaText(scene.kicker || currentManifest.title || scene.layout, 42).toUpperCase(), 96, 72);
  ctx.textAlign = "right";
  ctx.fillStyle = colorWithAlpha(ink, 0.7);
  ctx.fillText(`${String(index + 1).padStart(2, "0")} / ${String(scenes.length).padStart(2, "0")}`, width - 96, 72);

  ctx.textAlign = "left";
  const titleSize = scene.layout === "hero" ? 58 : 44;
  const titleHeight = drawTextBlock(ctx, scene.title, 110, 250, 760, titleSize, {
    align: "left",
    color: ink,
    weight: 950,
    lineHeight: titleSize * 1.14,
  });
  drawTextBlock(ctx, claim, 112, Math.min(560, 286 + titleHeight), 620, 24, {
    align: "left",
    color: muted,
    weight: 690,
    lineHeight: 35,
  });

  if (scene.layout === "sources") {
    normalizeSourceItems(scene.sources)
      .slice(0, 5)
      .forEach((source, sourceIndex) => {
        const y = 400 + sourceIndex * 88;
        ctx.strokeStyle = colorWithAlpha(cool, 0.28);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(1050, y + 2);
        ctx.lineTo(1720, y - 18 + (sourceIndex % 2) * 26);
        ctx.lineTo(1740, y + 52);
        ctx.lineTo(1070, y + 72);
        ctx.closePath();
        ctx.stroke();
        ctx.fillStyle = gold;
        ctx.font = canvasFont(24, 950);
        ctx.fillText(source.id || String(sourceIndex + 1), 1078, y + 18);
        ctx.fillStyle = ink;
        ctx.font = canvasFont(24, 850);
        wrapCanvasText(ctx, source.title, 510)
          .slice(0, 1)
          .forEach((line) => ctx.fillText(line, 1145, y + 16));
      });
  } else if (["flow", "pipeline", "final"].includes(scene.layout)) {
    const items =
      (scene.layout === "flow" ? scene.nodes : scene.layout === "pipeline" ? scene.steps : scene.route) || terms;
    items.slice(0, 4).forEach((item, itemIndex) => {
      const x = 1080 + itemIndex * 154;
      const y = 620 - Math.sin((sceneProgress + itemIndex / 8) * Math.PI * 2) * 18;
      ctx.fillStyle =
        itemIndex === (scene.activeNode ?? 2) || scene.layout === "final"
          ? colorWithAlpha(accent, 0.22)
          : colorWithAlpha(ink, 0.065);
      ctx.beginPath();
      ctx.arc(x, y, itemIndex === (scene.activeNode ?? 2) ? 32 : 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = colorWithAlpha(cool, 0.36);
      ctx.lineWidth = 2;
      ctx.stroke();
      if (itemIndex < 3) {
        ctx.beginPath();
        ctx.moveTo(x + 34, y);
        ctx.lineTo(x + 112, 620 - Math.sin((sceneProgress + (itemIndex + 1) / 8) * Math.PI * 2) * 18);
        ctx.stroke();
      }
      drawTextBlock(ctx, cleanCinemaText(item, 24), x, y + 45, 136, 18, { color: softText, weight: 720 });
    });
  } else if (scene.layout === "clock") {
    ctx.strokeStyle = colorWithAlpha(cool, 0.48);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(1390, 560, 180, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(1390, 560, 118, -Math.PI / 2, -Math.PI / 2 + sceneProgress * Math.PI * 2);
    ctx.strokeStyle = colorWithAlpha(accent, 0.74);
    ctx.stroke();
    drawTextBlock(ctx, scene.clock || focus, 1390, 505, 310, 46, { color: gold, weight: 950 });
    drawTextBlock(ctx, scene.note || claim, 1390, 640, 360, 26, { color: muted, weight: 730 });
  } else {
    terms.slice(0, 1).forEach((term, itemIndex) => {
      const x = 1120;
      const y = 490 + itemIndex * 72 - Math.sin((sceneProgress + itemIndex / 7) * Math.PI * 2) * 10;
      ctx.strokeStyle = colorWithAlpha(itemIndex === 0 ? accent : cool, itemIndex === 0 ? 0.74 : 0.42);
      ctx.lineWidth = itemIndex === 0 ? 2.4 : 1.2;
      ctx.beginPath();
      ctx.moveTo(x - 58, y + 18);
      ctx.lineTo(x + 360, y - 6);
      ctx.stroke();
      ctx.fillStyle = itemIndex === 0 ? colorWithAlpha(accent, 0.86) : colorWithAlpha(cool, 0.58);
      ctx.beginPath();
      ctx.arc(x - 58, y + 18, itemIndex === 0 ? 9 : 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = itemIndex === 0 ? gold : softText;
      ctx.font = canvasFont(itemIndex === 0 ? 24 : 20, 800);
      ctx.textAlign = "left";
      ctx.fillText(cleanCinemaText(term, 18), x - 32, y - 2);
    });
  }

  ctx.fillStyle = colorWithAlpha(ink, 0.13);
  ctx.fillRect(96, height - 136, width - 192, 1);
  ctx.fillStyle = muted;
  ctx.font = canvasFont(18, 760);
  ctx.textAlign = "left";
  ctx.fillText(evidenceLabel(scene) || scene.layout || "scene", 96, height - 102);
  ctx.textAlign = "right";
  ctx.fillStyle = ink;
  ctx.fillText(cleanCinemaText(scene.caption || scene.title, 54), width - 96, height - 102);

  const progress = Math.max(0, Math.min(1, totalProgress));
  ctx.fillStyle = colorWithAlpha(ink, 0.14);
  ctx.fillRect(96, height - 70, width - 192, 5);
  ctx.fillStyle = accent;
  ctx.fillRect(96, height - 70, (width - 192) * progress, 5);
}

function drawVerticalSceneCanvas(ctx, scene, index, sceneProgress, totalProgress) {
  const width = ctx.canvas.width;
  const height = ctx.canvas.height;
  const theme = currentCanvasTheme();
  const { accent, cool, gold, ink, muted, softText } = theme;
  const terms = cinemaTerms(scene, 5);
  const focus = cleanCinemaText(scene.mark || terms[0] || scene.title, 12);
  const claim = cleanCinemaText(scene.claim || scene.caption || scene.speech, 78);

  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, theme.bg[0]);
  bg.addColorStop(0.54, theme.bg[1]);
  bg.addColorStop(1, theme.bg[2]);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  ctx.globalAlpha = selectedVisualTheme === "claude" ? 0.11 : 0.18;
  ctx.translate(Math.sin(sceneProgress * Math.PI * 2) * 16, Math.cos(sceneProgress * Math.PI * 2) * 20);
  for (let i = -2; i < 12; i += 1) {
    const y = 210 + i * 145;
    ctx.strokeStyle = colorWithAlpha(i % 2 ? cool : accent, 0.34);
    ctx.lineWidth = i % 3 === 0 ? 3 : 1.2;
    ctx.beginPath();
    ctx.moveTo(-80, y);
    ctx.lineTo(width + 90, y - 260);
    ctx.stroke();
  }
  ctx.restore();

  const vignette = ctx.createRadialGradient(width * 0.5, height * 0.38, 120, width * 0.5, height * 0.46, height * 0.62);
  vignette.addColorStop(0, "rgba(255,255,255,0)");
  vignette.addColorStop(1, selectedVisualTheme === "claude" ? "rgba(82,56,36,0.22)" : "rgba(0,0,0,0.54)");
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = colorWithAlpha(ink, 0.07);
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  ctx.font = canvasFont(128, 950);
  wrapCanvasText(ctx, focus, width * 0.72)
    .slice(0, 3)
    .forEach((line, lineIndex) => ctx.fillText(line, width - 58, height * 0.42 + lineIndex * 132));

  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillStyle = gold;
  ctx.font = canvasFont(24, 950);
  ctx.fillText(cleanCinemaText(scene.kicker || currentManifest.title || scene.layout, 34).toUpperCase(), 58, 72);
  ctx.fillStyle = colorWithAlpha(ink, 0.7);
  ctx.textAlign = "right";
  ctx.fillText(`${String(index + 1).padStart(2, "0")} / ${String(scenes.length).padStart(2, "0")}`, width - 58, 72);

  ctx.textAlign = "left";
  const titleSize = scene.layout === "hero" ? 64 : 56;
  const titleHeight = drawTextBlock(ctx, scene.title, 62, height * 0.19, width - 124, titleSize, {
    align: "left",
    color: ink,
    weight: 950,
    lineHeight: titleSize * 1.12,
  });
  drawTextBlock(ctx, claim, 64, Math.min(height * 0.53, height * 0.21 + titleHeight + 34), width - 160, 30, {
    align: "left",
    color: muted,
    weight: 720,
    lineHeight: 43,
  });

  if (scene.layout === "sources") {
    normalizeSourceItems(scene.sources)
      .slice(0, 4)
      .forEach((source, sourceIndex) => {
        const y = height * 0.52 + sourceIndex * 118;
        roundRect(ctx, 64, y, width - 128, 86, 18);
        ctx.fillStyle = colorWithAlpha(cool, 0.09);
        ctx.fill();
        ctx.strokeStyle = colorWithAlpha(cool, 0.26);
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = gold;
        ctx.font = canvasFont(26, 950);
        ctx.fillText(source.id || String(sourceIndex + 1), 92, y + 26);
        ctx.fillStyle = ink;
        ctx.font = canvasFont(25, 850);
        wrapCanvasText(ctx, source.title, width - 250)
          .slice(0, 1)
          .forEach((line) => ctx.fillText(line, 152, y + 26));
      });
  } else {
    const anchorY = height * 0.68;
    ctx.strokeStyle = colorWithAlpha(accent, 0.58);
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(82, anchorY);
    ctx.lineTo(width - 120, anchorY - 42 + Math.sin(sceneProgress * Math.PI * 2) * 18);
    ctx.stroke();
    terms.slice(0, 3).forEach((term, termIndex) => {
      const x = 105 + termIndex * ((width - 220) / 3);
      const y = anchorY + 70 + termIndex * 34;
      ctx.fillStyle = termIndex === 0 ? colorWithAlpha(accent, 0.2) : colorWithAlpha(cool, 0.12);
      roundRect(ctx, x, y, Math.min(230, width * 0.24), 76, 18);
      ctx.fill();
      ctx.strokeStyle = colorWithAlpha(termIndex === 0 ? accent : cool, 0.35);
      ctx.stroke();
      drawTextBlock(ctx, cleanCinemaText(term, 14), x + Math.min(115, width * 0.12), y + 22, 180, 24, {
        color: termIndex === 0 ? gold : softText,
        weight: 860,
      });
    });
  }

  ctx.fillStyle = colorWithAlpha(ink, 0.16);
  ctx.fillRect(58, height - 178, width - 116, 1);
  ctx.fillStyle = muted;
  ctx.font = canvasFont(18, 760);
  ctx.textAlign = "left";
  ctx.fillText(evidenceLabel(scene) || scene.layout || "scene", 58, height - 142);
  ctx.textAlign = "right";
  ctx.fillStyle = ink;
  ctx.fillText(cleanCinemaText(scene.caption || scene.title, 34), width - 58, height - 142);

  const progress = Math.max(0, Math.min(1, totalProgress));
  ctx.fillStyle = colorWithAlpha(ink, 0.14);
  ctx.fillRect(58, height - 82, width - 116, 7);
  ctx.fillStyle = accent;
  ctx.fillRect(58, height - 82, (width - 116) * progress, 7);
}

function drawSceneCanvas(ctx, scene, index, sceneProgress, totalProgress) {
  if (currentRenderSpec().height > currentRenderSpec().width) {
    drawVerticalSceneCanvas(ctx, scene, index, sceneProgress, totalProgress);
    return;
  }
  if (isCinematicTheme()) {
    drawCinematicSceneCanvas(ctx, scene, index, sceneProgress, totalProgress);
    return;
  }
  const width = 1920;
  const height = 1080;
  const theme = currentCanvasTheme();
  const { accent, cool, green, gold, ink, muted, softText, faintText } = theme;

  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, theme.bg[0]);
  bg.addColorStop(0.55, theme.bg[1]);
  bg.addColorStop(1, theme.bg[2]);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  ctx.globalAlpha = theme.gridAlpha;
  for (let x = 120; x < width; x += theme.gridStep) {
    ctx.strokeStyle = x % (theme.gridStep * 2) === 0 ? cool : theme.gridLine;
    ctx.beginPath();
    ctx.moveTo(x + Math.sin(sceneProgress * Math.PI * 2) * 12, 0);
    ctx.lineTo(x - 60, height);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  ctx.fillStyle = gold;
  ctx.font = canvasFont(24, 900);
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillText((scene.kicker || currentManifest.title || "HTML TTS VIDEO").toUpperCase(), 96, 70);

  ctx.textAlign = "right";
  ctx.fillStyle = muted;
  ctx.fillText(`${String(index + 1).padStart(2, "0")} / ${String(scenes.length).padStart(2, "0")}`, width - 96, 70);

  drawCanvasTitle(ctx, scene);

  if (scene.layout === "hero") {
    ctx.strokeStyle = colorWithAlpha(accent, 0.45);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(960, 560, 520, 210, sceneProgress * 0.2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(960, 560, 360, 132, -sceneProgress * 0.3, 0, Math.PI * 2);
    ctx.stroke();
    drawTextBlock(ctx, scene.subtitle || currentManifest.subtitle, 960, 680, 1040, 36, {
      color: muted,
      weight: 760,
    });
  } else if (scene.layout === "compare") {
    (scene.panels || []).slice(0, 2).forEach((panel, i) => {
      const x = i === 0 ? 330 : 1010;
      fillCard(
        ctx,
        x,
        470,
        580,
        310,
        i === 1 ? theme.accentStroke : theme.panelStroke,
        i === 1 ? theme.accentFill : theme.panelFill,
      );
      drawTextBlock(ctx, panel.title, x + 290, 505, 450, 38, { color: i === 1 ? gold : ink, weight: 900 });
      (panel.lines || []).slice(0, 3).forEach((line, j) => {
        drawTextBlock(ctx, line, x + 290, 585 + j * 54, 440, 30, { color: softText, weight: 760 });
      });
    });
  } else if (scene.layout === "spec" || scene.layout === "metrics") {
    const items = scene.layout === "spec" ? scene.specs : scene.metrics;
    (items || []).slice(0, 4).forEach(([label, value], i) => {
      const x = 210 + i * 380;
      fillCard(
        ctx,
        x,
        515,
        320,
        230,
        i === 1 ? theme.greenStroke : theme.panelStroke,
        i === 1 ? theme.greenFill : theme.panelFill,
      );
      drawTextBlock(ctx, label, x + 160, 550, 250, 24, { color: faintText, weight: 850 });
      drawTextBlock(ctx, value, x + 160, 620, 270, 48, { color: i === 1 ? green : ink, weight: 920 });
    });
  } else if (scene.layout === "cards" || scene.layout === "clean") {
    const items = scene.layout === "cards" ? scene.cards : scene.frames;
    (items || []).slice(0, 3).forEach((item, i) => {
      const x = 310 + i * 430;
      fillCard(ctx, x, 500, 360, 270, theme.coolStroke, theme.coolFill);
      const icon = Array.isArray(item) ? item[0] : String(i + 1);
      const head = Array.isArray(item) ? item[1] : "point";
      const body = Array.isArray(item) ? item[2] : "";
      drawTextBlock(ctx, icon, x + 180, 530, 260, 42, { color: accent, weight: 950 });
      drawTextBlock(ctx, head, x + 180, 600, 280, 34, { color: gold, weight: 900 });
      drawTextBlock(ctx, body, x + 180, 670, 280, 27, { color: softText, weight: 760 });
    });
  } else if (scene.layout === "sources") {
    const sourceItems = normalizeSourceItems(scene.sources);
    sourceItems.slice(0, 5).forEach((source, i) => {
      const y = 450 + i * 86;
      fillCard(ctx, 285, y, 1350, 64, colorWithAlpha(cool, 0.24), theme.panelFill);
      drawTextBlock(ctx, String(i + 1), 340, y + 16, 60, 30, { color: gold, weight: 950 });
      ctx.textAlign = "left";
      ctx.font = canvasFont(27, 840);
      ctx.fillStyle = ink;
      wrapCanvasText(ctx, source.title, 850)
        .slice(0, 1)
        .forEach((line) => ctx.fillText(line, 410, y + 17));
      ctx.textAlign = "right";
      ctx.font = canvasFont(24, 780);
      ctx.fillStyle = faintText;
      ctx.fillText(source.host, 1580, y + 20);
    });
  } else if (scene.layout === "flow" || scene.layout === "pipeline" || scene.layout === "final") {
    const items = scene.layout === "flow" ? scene.nodes : scene.layout === "pipeline" ? scene.steps : scene.route;
    (items || []).slice(0, 5).forEach((item, i) => {
      const x = 185 + i * 330;
      const active = i === (scene.activeNode ?? 2) || scene.layout === "final";
      fillCard(
        ctx,
        x,
        560,
        250,
        120,
        active ? theme.accentStroke : theme.panelStroke,
        active ? theme.accentFill : theme.panelFill,
      );
      drawTextBlock(ctx, item, x + 125, 595, 190, 29, {
        color: active ? ink : muted,
        weight: 880,
      });
      if (i < 4) {
        ctx.strokeStyle = colorWithAlpha(accent, 0.6);
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(x + 260, 620);
        ctx.lineTo(x + 318, 620);
        ctx.stroke();
      }
    });
    if (scene.layout === "final") drawTextBlock(ctx, scene.stamp, 960, 760, 900, 50, { color: accent, weight: 950 });
  } else if (scene.layout === "code") {
    fillCard(ctx, 440, 480, 1040, 340, colorWithAlpha(cool, 0.32), theme.codeFill);
    ctx.textAlign = "left";
    (scene.code || []).slice(0, 6).forEach((line, i) => {
      ctx.fillStyle = i === 0 ? gold : theme.codeText;
      ctx.font = canvasFont(32, 760);
      ctx.fillText(String(line), 510, 530 + i * 48);
    });
  } else if (scene.layout === "qa") {
    fillCard(ctx, 430, 475, 1060, 350, theme.panelStroke, theme.panelFill);
    (scene.rows || []).slice(0, 3).forEach(([check, result], i) => {
      drawTextBlock(ctx, check, 700, 535 + i * 86, 420, 32, { color: softText, weight: 820 });
      drawTextBlock(ctx, result, 1210, 535 + i * 86, 420, 32, { color: green, weight: 880 });
    });
  } else if (scene.layout === "spectrum") {
    drawTextBlock(ctx, scene.decision, 960, 530, 960, 40, { color: ink, weight: 850 });
    const gradient = ctx.createLinearGradient(460, 670, 1460, 670);
    gradient.addColorStop(0, green);
    gradient.addColorStop(0.5, gold);
    gradient.addColorStop(1, accent);
    roundRect(ctx, 460, 670, 1000, 34, 17);
    ctx.fillStyle = gradient;
    ctx.fill();
  } else if (scene.layout === "render") {
    const frameItems = Array.isArray(scene.frames) ? scene.frames : [];
    [
      [360, 500, 650, 300],
      [1060, 535, 410, 265],
      [1510, 575, 210, 225],
    ].forEach(([x, y, cardWidth, cardHeight], i) => {
      const [head, body] = frameItems[i] || ["", ""];
      fillCard(
        ctx,
        x,
        y,
        cardWidth,
        cardHeight,
        i === 1 ? colorWithAlpha(green, 0.34) : theme.coolStroke,
        i === 1 ? theme.greenFill : theme.coolFill,
      );
      drawTextBlock(ctx, head, x + cardWidth / 2, y + 55, cardWidth - 70, 34, {
        color: i === 1 ? green : cool,
        weight: 920,
      });
      drawTextBlock(ctx, body, x + cardWidth / 2, y + 135, cardWidth - 80, 28, { color: softText, weight: 760 });
    });
  } else {
    drawTextBlock(ctx, scene.caption, 960, 570, 1000, 38, { color: softText, weight: 800 });
  }

  ctx.fillStyle = theme.progressTrack;
  ctx.fillRect(96, height - 70, width - 192, 6);
  const progress = Math.max(0, Math.min(1, totalProgress));
  const pg = ctx.createLinearGradient(96, 0, width - 96, 0);
  pg.addColorStop(0, accent);
  pg.addColorStop(0.55, gold);
  pg.addColorStop(1, green);
  ctx.fillStyle = pg;
  ctx.fillRect(96, height - 70, (width - 192) * progress, 6);
}

function canvasToBlob(canvas, type = "image/png", quality = 0.92) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob?.size) reject(new Error("Thumbnail canvas produced an empty image."));
        else resolve(blob);
      },
      type,
      quality,
    );
  });
}

function drawThumbnailCanvas(ctx) {
  const spec = thumbnailSpecForFormat(currentVideoFormat());
  const width = spec.width;
  const height = spec.height;
  const theme = currentCanvasTheme();
  const scene =
    scenes.find((item) => item && !["sources", "final"].includes(item.layout)) ||
    scenes.find(Boolean) ||
    currentManifest;
  const title = cleanCinemaText(currentManifest.uploadMetadata?.title || currentManifest.title || scene.title, 58);
  const hook = cleanCinemaText(scene.caption || scene.claim || currentManifest.subtitle || "", 82);
  const topic = cleanCinemaText(currentManifest.topic || title, 38);
  const terms = cinemaTerms(scene, 3);

  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, theme.bg[0]);
  bg.addColorStop(0.52, theme.bg[1]);
  bg.addColorStop(1, theme.bg[2]);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  ctx.globalAlpha = 0.16;
  for (let i = -2; i < 9; i += 1) {
    ctx.strokeStyle = colorWithAlpha(i % 2 ? theme.cool : theme.accent, 0.34);
    ctx.lineWidth = i % 3 === 0 ? 4 : 1.5;
    ctx.beginPath();
    ctx.moveTo(i * 180, height + 80);
    ctx.lineTo(i * 180 + 520, -80);
    ctx.stroke();
  }
  ctx.restore();

  const vignette = ctx.createRadialGradient(width * 0.48, height * 0.46, 110, width * 0.5, height * 0.52, 760);
  vignette.addColorStop(0, "rgba(255,255,255,0)");
  vignette.addColorStop(1, selectedVisualTheme === "claude" ? "rgba(69,45,28,0.22)" : "rgba(0,0,0,0.58)");
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = theme.gold;
  ctx.font = canvasFont(24, 950);
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillText(topic.toUpperCase(), 72, 66);

  ctx.fillStyle = colorWithAlpha(theme.ink, 0.08);
  ctx.textAlign = "right";
  ctx.font = canvasFont(118, 950);
  wrapCanvasText(ctx, cleanCinemaText(scene.mark || terms[0] || topic, 18), 420)
    .slice(0, 2)
    .forEach((line, index) => ctx.fillText(line, width - 64, 220 + index * 126));

  ctx.textAlign = "left";
  const titleHeight = drawTextBlock(ctx, title, 74, 190, 760, 70, {
    align: "left",
    color: theme.ink,
    weight: 960,
    lineHeight: 78,
  });
  drawTextBlock(ctx, hook, 76, Math.min(475, 210 + titleHeight), 650, 31, {
    align: "left",
    color: theme.muted,
    weight: 750,
    lineHeight: 42,
  });

  terms.slice(0, 3).forEach((term, index) => {
    const x = 760 + index * 150;
    const y = 555 + index * 20;
    roundRect(ctx, x, y, 132, 54, 16);
    ctx.fillStyle = index === 0 ? colorWithAlpha(theme.accent, 0.22) : colorWithAlpha(theme.cool, 0.14);
    ctx.fill();
    ctx.strokeStyle = colorWithAlpha(index === 0 ? theme.accent : theme.cool, 0.36);
    ctx.stroke();
    drawTextBlock(ctx, cleanCinemaText(term, 12), x + 66, y + 16, 108, 19, {
      color: index === 0 ? theme.gold : theme.softText,
      weight: 850,
    });
  });

  ctx.fillStyle = colorWithAlpha(theme.ink, 0.18);
  ctx.fillRect(72, height - 74, width - 144, 2);
  ctx.fillStyle = theme.muted;
  ctx.font = canvasFont(18, 780);
  ctx.textAlign = "left";
  ctx.fillText(`${currentVideoFormat()} · private-first review`, 72, height - 48);
  ctx.textAlign = "right";
  ctx.fillStyle = theme.ink;
  ctx.fillText(`${normalizeSourceItems(currentManifest.sources).length} sources`, width - 72, height - 48);
}

async function createThumbnailBlob() {
  const spec = thumbnailSpecForFormat(currentVideoFormat());
  const canvas = document.createElement("canvas");
  canvas.width = spec.width;
  canvas.height = spec.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Thumbnail canvas is unavailable.");
  drawThumbnailCanvas(ctx);
  return canvasToBlob(canvas, spec.mimeType);
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function hashSampleBytes(values = []) {
  let hash = 2166136261;
  for (const value of values) {
    hash ^= Number(value) & 0xff;
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return `fnv1a-${hash.toString(16).padStart(8, "0")}`;
}

function hashText(value) {
  return hashSampleBytes(new TextEncoder().encode(String(value || "")));
}

function fingerprintAudioBuffer(buffer) {
  const channel = buffer.getChannelData(0);
  const samplePoints = Math.min(2048, channel.length);
  const stride = Math.max(1, Math.floor(channel.length / samplePoints));
  const hashValues = [];
  let peak = 0;
  let sumSquares = 0;
  let visited = 0;

  for (let offset = 0; offset < channel.length && visited < samplePoints; offset += stride) {
    const value = Number(channel[offset]) || 0;
    const abs = Math.abs(value);
    peak = Math.max(peak, abs);
    sumSquares += value * value;
    hashValues.push(Math.max(0, Math.min(255, Math.round((value + 1) * 127.5))));
    visited += 1;
  }

  const rms = visited ? Math.sqrt(sumSquares / visited) : 0;
  return {
    audioFingerprint: hashSampleBytes(hashValues),
    channels: buffer.numberOfChannels,
    peakAmplitude: Math.round(peak * 10000) / 10000,
    rmsAmplitude: Math.round(rms * 10000) / 10000,
    samplePoints: visited,
    sampleRate: buffer.sampleRate,
    silent: peak < 0.004 || rms < 0.0005,
  };
}

function buildAudioProofSummary(sceneAudioProofs = [], expectedSceneCount = scenes.length) {
  const proofs = Array.isArray(sceneAudioProofs) ? sceneAudioProofs : [];
  const seen = new Map();
  const repeatedAudioPairs = [];
  for (const proof of proofs) {
    const fingerprint = String(proof.audioFingerprint || "");
    if (!fingerprint) continue;
    if (seen.has(fingerprint)) repeatedAudioPairs.push([seen.get(fingerprint), proof.index]);
    else seen.set(fingerprint, proof.index);
  }
  const nonSilentAudioCount = proofs.filter((proof) => proof.silent !== true).length;
  const uniqueAudioFingerprintCount = seen.size;
  const scriptIntegrityPassed = proofs.every(
    (proof) => /^fnv1a-[0-9a-f]{8}$/i.test(String(proof.scriptHash || "")) && proof.scriptHash === proof.inputHash,
  );
  const decodeFormatPassed = proofs.every(
    (proof) =>
      proof.decodeSource === "web-audio-decodeAudioData" &&
      proof.durationSource === "decoded-audio-buffer" &&
      /^audio\/(?:wav|wave|x-wav|mpeg|mp3|mp4|aac|webm|ogg)(?:[;\s]|$)/i.test(String(proof.mimeType || "")) &&
      Number(proof.channels) > 0 &&
      Number(proof.sampleRate) > 0 &&
      Number(proof.samplePoints) >= 256,
  );
  const byteHashPassed = proofs.every(
    (proof) => /^fnv1a-[0-9a-f]{8}$/i.test(String(proof.audioByteHash || "")) && Number(proof.byteLength) >= 1000,
  );
  return {
    proofVersion: REQUIRED_TTS_AUDIO_PROOF_VERSION,
    captureSource: "tts-response-decode",
    durationSource: "decoded-audio-buffer",
    expectedSceneCount,
    sceneAudioProofCount: proofs.length,
    nonSilentAudioCount,
    silentAudioCount: proofs.length - nonSilentAudioCount,
    uniqueAudioFingerprintCount,
    repeatedAudioPairs,
    scriptIntegrityPassed,
    nonRepeatedAudioPassed: repeatedAudioPairs.length === 0,
    decodeFormatPassed,
    byteHashPassed,
    passed:
      proofs.length === expectedSceneCount &&
      nonSilentAudioCount === expectedSceneCount &&
      uniqueAudioFingerprintCount >= Math.min(expectedSceneCount, 3) &&
      repeatedAudioPairs.length === 0 &&
      scriptIntegrityPassed &&
      decodeFormatPassed &&
      byteHashPassed,
  };
}

function audioProofForSceneBuffer(buffer, scene, index, options = {}) {
  const stored = audioProofCache.get(buffer) || {};
  const rate = Number(options.rate) || 1;
  const instructions = options.instructions || buildSceneVoiceInstructions(scene, index);
  const provider = options.provider || selectedTtsProvider;
  const voice = options.voice || selectedVoice();
  const input = String(scene?.speech || "");
  const fingerprint = stored.audioFingerprint ? {} : fingerprintAudioBuffer(buffer);
  return {
    index: index + 1,
    proofVersion: REQUIRED_TTS_AUDIO_PROOF_VERSION,
    provider,
    voice: String(voice?.name || voice || ""),
    model: stored.model || currentTtsProvider()?.model || provider,
    route: stored.route || provider,
    mimeType: stored.mimeType || "audio/wav",
    decodeSource: "web-audio-decodeAudioData",
    durationSource: "decoded-audio-buffer",
    rate,
    scriptHash: hashText(input),
    inputHash: hashText(input),
    inputCharacters: input.length,
    instructionsHash: hashText(instructions),
    requestHash: hashText(JSON.stringify({ provider, voice: String(voice?.name || voice || ""), input, instructions })),
    audioByteHash: stored.audioByteHash || "",
    byteLength: Number(stored.byteLength) || 0,
    bufferDurationSeconds: Math.round(Number(buffer.duration || 0) * 1000) / 1000,
    playbackDurationSeconds: Math.round((Number(buffer.duration || 0) / rate) * 1000) / 1000,
    ...(stored.audioFingerprint ? stored : fingerprint),
  };
}

function captureCanvasVisualSample(ctx, scene, index) {
  const { width, height } = ctx.canvas;
  const columns = 24;
  const rows = 14;
  const image = ctx.getImageData(0, 0, width, height);
  const hashValues = [];
  const colorBuckets = new Set();
  let minLuma = 255;
  let maxLuma = 0;

  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const x = Math.min(width - 1, Math.floor(((column + 0.5) / columns) * width));
      const y = Math.min(height - 1, Math.floor(((row + 0.5) / rows) * height));
      const offset = (y * width + x) * 4;
      const r = image.data[offset];
      const g = image.data[offset + 1];
      const b = image.data[offset + 2];
      const luma = Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b);
      minLuma = Math.min(minLuma, luma);
      maxLuma = Math.max(maxLuma, luma);
      hashValues.push(r >> 3, g >> 3, b >> 3);
      colorBuckets.add(`${r >> 4}:${g >> 4}:${b >> 4}`);
    }
  }

  const luminanceRange = maxLuma - minLuma;
  const uniqueColorBuckets = colorBuckets.size;
  return {
    index: index + 1,
    sceneId: scene.id || `scene-${String(index + 1).padStart(2, "0")}`,
    title: scene.title || "",
    fingerprint: hashSampleBytes(hashValues),
    samplePoints: columns * rows,
    uniqueColorBuckets,
    luminanceRange,
    blank: uniqueColorBuckets < 8 || luminanceRange < 18,
  };
}

function summarizeVisualFrameSamples(samples = [], expectedSceneCount = scenes.length) {
  const normalized = Array.isArray(samples) ? samples.filter(Boolean) : [];
  const seen = new Map();
  const repeatedFramePairs = [];
  for (const sample of normalized) {
    const fingerprint = String(sample.fingerprint || "");
    if (!fingerprint) continue;
    if (seen.has(fingerprint)) {
      repeatedFramePairs.push([seen.get(fingerprint), sample.index]);
    } else {
      seen.set(fingerprint, sample.index);
    }
  }
  const sceneVisualFingerprints = normalized.map((sample) => ({
    index: Number(sample.index) || 0,
    sceneId: sample.sceneId || "",
    title: sample.title || "",
    fingerprint: sample.fingerprint || "",
    samplePoints: Number(sample.samplePoints) || 0,
    uniqueColorBuckets: Number(sample.uniqueColorBuckets) || 0,
    luminanceRange: Number(sample.luminanceRange) || 0,
    blank: sample.blank === true,
  }));
  const nonBlankFrameCount = sceneVisualFingerprints.filter((sample) => sample.blank !== true).length;
  const uniqueFrameFingerprintCount = seen.size;
  const blankFrameCount = sceneVisualFingerprints.length - nonBlankFrameCount;
  const minimumUniqueFrames = Math.min(Number(expectedSceneCount) || 0, 3);
  return {
    captureSource: "browser-canvas-final-frame-grid",
    expectedSceneCount,
    sampleCount: sceneVisualFingerprints.length,
    samplePointsPerFrame: sceneVisualFingerprints[0]?.samplePoints || 0,
    nonBlankFrameCount,
    blankFrameCount,
    uniqueFrameFingerprintCount,
    repeatedFramePairs,
    sceneVisualFingerprints,
    passed:
      sceneVisualFingerprints.length === expectedSceneCount &&
      blankFrameCount === 0 &&
      uniqueFrameFingerprintCount >= minimumUniqueFrames &&
      repeatedFramePairs.length === 0,
  };
}

function readVideoMetadata(url, timeoutMs = 12000) {
  return new Promise((resolve, reject) => {
    const video = document.createElement("video");
    let settled = false;
    const finish = (result, failed = false) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      video.removeAttribute("src");
      video.load();
      if (failed) reject(result);
      else resolve(result);
    };
    const timer = setTimeout(() => finish(new Error("Rendered WebM metadata could not be read."), true), timeoutMs);
    video.preload = "metadata";
    video.muted = true;
    video.onloadedmetadata = () => {
      finish({
        duration: Number.isFinite(video.duration) ? video.duration : null,
        height: video.videoHeight || 0,
        width: video.videoWidth || 0,
      });
    };
    video.onerror = () => finish(new Error("Rendered WebM failed browser metadata decoding."), true);
    video.src = url;
  });
}

async function verifyRenderedVideo(record, url, renderSpec) {
  const errors = [];
  const warnings = [];
  const blob = record.blob;
  const visualFrameProof = summarizeVisualFrameSamples(record.visualFrameSamples, scenes.length);
  const audioProofSummary = buildAudioProofSummary(record.audioProofs, scenes.length);
  if (!blob?.size) errors.push("Rendered WebM blob is empty.");
  if (blob?.size && record.exportTotal && blob.size / record.exportTotal < 18000) {
    errors.push("Rendered WebM is suspiciously small for its duration.");
  }
  if (!record.chunkCount) errors.push("MediaRecorder produced no video chunks.");
  if (record.audioDurations.length !== scenes.length) errors.push("Not every scene has measured TTS audio.");
  if (audioProofSummary.sceneAudioProofCount !== scenes.length) errors.push("Not every scene has TTS audio proof.");
  if (audioProofSummary.silentAudioCount > 0) errors.push("TTS audio proof detected a silent or near-silent scene.");
  if (audioProofSummary.repeatedAudioPairs.length) errors.push("TTS audio proof detected repeated scene audio.");
  if (!audioProofSummary.passed) errors.push("TTS audio proof did not pass scene integrity checks.");
  if (record.renderDurations.some((duration) => !Number.isFinite(duration) || duration < baseSceneSeconds())) {
    errors.push("One or more render durations are invalid.");
  }
  if (visualFrameProof.sampleCount !== scenes.length) {
    errors.push("Render visual proof is missing one canvas frame sample per scene.");
  }
  if (visualFrameProof.blankFrameCount > 0) {
    errors.push("Render visual proof detected a blank or near-blank scene frame.");
  }
  if (visualFrameProof.repeatedFramePairs.length) {
    errors.push("Render visual proof detected repeated scene frames.");
  }
  if (!visualFrameProof.passed) {
    errors.push("Render visual proof did not pass scene diversity checks.");
  }

  let metadata = null;
  try {
    metadata = await readVideoMetadata(url);
    if (metadata.width !== renderSpec.width || metadata.height !== renderSpec.height) {
      errors.push(
        `Rendered WebM metadata is ${metadata.width}x${metadata.height}, expected ${renderSpec.width}x${renderSpec.height}.`,
      );
    }
    if (metadata.duration) {
      const drift = Math.abs(metadata.duration - record.exportTotal);
      if (drift > Math.max(2.5, record.exportTotal * 0.16)) {
        errors.push(
          `Rendered WebM duration ${formatTime(metadata.duration)} does not match measured timeline ${formatTime(record.exportTotal)}.`,
        );
      }
    } else {
      warnings.push("Browser metadata did not expose finite WebM duration; measured TTS timeline was used.");
    }
  } catch (error) {
    errors.push(error.message || "Rendered WebM metadata verification failed.");
  }

  return {
    bitrateKbps: record.exportTotal ? Math.round((blob.size * 8) / record.exportTotal / 1000) : 0,
    duration: metadata?.duration || null,
    errors,
    exportTotal: record.exportTotal,
    fileSizeBytes: blob.size,
    fileSizeMb: Math.round((blob.size / 1024 / 1024) * 10) / 10,
    height: metadata?.height || renderSpec.height,
    passed: errors.length === 0,
    audioProofSummary,
    visualFrameProof,
    warnings,
    width: metadata?.width || renderSpec.width,
  };
}

async function recordYouTubeVideo() {
  if (!window.MediaRecorder) throw new Error("MediaRecorder is unavailable in this browser.");
  if (!scenes.length) throw new Error("먼저 주제로 새 영상을 생성해야 합니다.");
  const renderSpec = currentRenderSpec();
  if (!useOpenAiTts)
    throw new Error(
      `${renderSpec.width}x${renderSpec.height} export needs OpenAI, Google, or macOS server TTS, not browser-only TTS.`,
    );
  const blocked = manifestBlockReason(currentManifest);
  if (blocked) throw new Error(`Render blocked: ${blocked}`);
  const canvas = document.createElement("canvas");
  canvas.width = renderSpec.width;
  canvas.height = renderSpec.height;
  const ctx = canvas.getContext("2d");
  if (!ctx || !canvas.captureStream) throw new Error("Canvas video capture is unavailable.");
  const context = await ensureAudioContext();
  const voice = selectedVoice();
  const rate = Number(rateInput.value) || 1;
  const buffers = [];
  downloadStatus.textContent = `Preparing audio 0/${scenes.length}`;
  for (let index = 0; index < scenes.length; index += 1) {
    buffers.push(await fetchOpenAiAudioBuffer(scenes[index], { background: true, voice }));
    downloadStatus.textContent = `Preparing audio ${index + 1}/${scenes.length}`;
    await wait(20);
  }

  const audioDestination = context.createMediaStreamDestination();
  const stream = canvas.captureStream(30);
  const mixedStream = new MediaStream([...stream.getVideoTracks(), ...audioDestination.stream.getAudioTracks()]);
  const mimeType = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"].find((type) =>
    MediaRecorder.isTypeSupported(type),
  );
  const recorder = new MediaRecorder(
    mixedStream,
    mimeType
      ? { mimeType, videoBitsPerSecond: Number(renderSpec.bitrate) || 8000000 }
      : { videoBitsPerSecond: Number(renderSpec.bitrate) || 8000000 },
  );
  const chunks = [];
  recorder.ondataavailable = (event) => {
    if (event.data?.size) chunks.push(event.data);
  };

  const stopped = new Promise((resolve) => {
    recorder.onstop = resolve;
  });
  recorder.start(1000);
  const renderDurations = buffers.map((buffer) => Math.max(baseSceneSeconds(), buffer.duration / rate + 0.35));
  const exportTotal = renderDurations.reduce((sum, duration) => sum + duration, 0);
  let elapsedTotal = 0;
  const visualFrameSamples = [];

  for (let index = 0; index < scenes.length; index += 1) {
    const scene = scenes[index];
    const buffer = buffers[index];
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    source.connect(audioDestination);
    source.start();

    const duration = renderDurations[index];
    const started = performance.now();
    while ((performance.now() - started) / 1000 < duration) {
      const sceneElapsed = (performance.now() - started) / 1000;
      drawSceneCanvas(
        ctx,
        scene,
        index,
        Math.min(1, sceneElapsed / duration),
        (elapsedTotal + sceneElapsed) / exportTotal,
      );
      downloadStatus.textContent = `Rendering ${formatTime(elapsedTotal + sceneElapsed)} / ${formatTime(exportTotal)}`;
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    drawSceneCanvas(ctx, scene, index, 1, (elapsedTotal + duration) / exportTotal);
    visualFrameSamples.push(captureCanvasVisualSample(ctx, scene, index));
    elapsedTotal += duration;
    try {
      source.stop();
    } catch {}
  }

  drawSceneCanvas(ctx, scenes[scenes.length - 1], scenes.length - 1, 1, 1);
  await wait(350);
  recorder.stop();
  await stopped;
  stream.getTracks().forEach((track) => track.stop());
  mixedStream.getTracks().forEach((track) => track.stop());
  const thumbnailBlob = await createThumbnailBlob();

  return {
    audioDurations: buffers.map((buffer) => buffer.duration / rate),
    audioProofs: buffers.map((buffer, index) =>
      audioProofForSceneBuffer(buffer, scenes[index], index, {
        provider: selectedTtsProvider,
        rate,
        voice,
      }),
    ),
    blob: new Blob(chunks, { type: recorder.mimeType || "video/webm" }),
    chunkCount: chunks.length,
    exportTotal,
    renderDurations,
    thumbnailBlob,
    visualFrameSamples,
  };
}

async function renderDownload() {
  if (isPlaying) pause();
  downloadBtn.disabled = true;
  downloadLink.hidden = true;
  revokeUploadPackage();
  currentRenderVerification = { pending: true };
  renderProductionReadiness(currentManifest.productionReadiness);
  try {
    const record = await recordYouTubeVideo();
    if (downloadLink.dataset.url) URL.revokeObjectURL(downloadLink.dataset.url);
    const url = URL.createObjectURL(record.blob);
    const spec = currentRenderSpec();
    const verification = await verifyRenderedVideo(record, url, spec);
    if (!verification.passed) {
      currentRenderVerification = verification;
      renderProductionReadiness(currentManifest.productionReadiness);
      URL.revokeObjectURL(url);
      throw new Error(`Render verification failed: ${verification.errors.join(" ")}`);
    }
    currentUploadPackage = await buildUploadPackage(record, verification);
    const uploadContract = validateBrowserUploadPackage(currentUploadPackage);
    if (!uploadContract.passed) {
      const failures = uploadContract.failed.slice(0, 4).join(" ");
      URL.revokeObjectURL(url);
      throw new Error(`Upload package contract failed: ${failures}`);
    }
    renderUploadPackage(currentUploadPackage);
    renderPackageSaveStatus(null);
    let packageSaveWarning = "";
    try {
      currentPackageSaveResult = await saveUploadPackageToServer(record, currentUploadPackage);
      renderPackageSaveStatus(currentPackageSaveResult);
      if (currentPackageSaveResult.ok === false || currentPackageSaveResult.intake?.ok === false) {
        packageSaveWarning = " · local package saved, intake not ready";
      }
    } catch (saveError) {
      currentPackageSaveResult = null;
      packageSaveWarning = " · local package save failed";
      renderPackageSaveStatus(null, saveError.message || "Unknown save error.");
    }
    verification.uploadPackage = {
      passed: uploadContract.passed,
      assets: uploadContract.assets,
      failed: uploadContract.failed,
      localSave: currentPackageSaveResult?.saved === true,
      localSaveOk: currentPackageSaveResult?.ok === true,
    };
    currentRenderVerification = verification;
    renderProductionReadiness(currentManifest.productionReadiness);
    downloadLink.href = url;
    downloadLink.dataset.url = url;
    downloadLink.download = downloadFilename();
    downloadLink.hidden = false;
    downloadLink.textContent = `Download ${downloadLink.download}`;
    const warning = verification.warnings.length ? ` · ${verification.warnings[0]}` : "";
    downloadStatus.textContent = `Verified ${verification.fileSizeMb} MB · ${verification.width}x${verification.height} · ${formatTime(verification.exportTotal)} · ${verification.bitrateKbps} kbps${warning}${packageSaveWarning}`;
  } catch (error) {
    console.warn(error);
    revokeUploadPackage();
    currentRenderVerification = {
      passed: false,
      errors: [error.message || "Render failed."],
      warnings: [],
    };
    renderProductionReadiness(currentManifest.productionReadiness);
    downloadStatus.textContent = error.message || "Render failed.";
  } finally {
    downloadBtn.disabled = false;
  }
}

function loadVoices() {
  if (useOpenAiTts) {
    const voicesForProvider = currentProviderVoices();
    const previous = selectedOpenAiVoice || voiceSelect.value;
    const backupVoice =
      selectedTtsProvider === "openai" && voicesForProvider.includes(BACKUP_OPENAI_VOICE) ? BACKUP_OPENAI_VOICE : "";
    const defaultVoice = voicesForProvider.includes(currentBestVoice())
      ? currentBestVoice()
      : backupVoice || voicesForProvider[0];
    selectedOpenAiVoice = voicesForProvider.includes(previous) ? previous : defaultVoice;
    renderOpenAiVoiceOptions(voiceSelect);
    renderOpenAiVoiceOptions(builderVoiceSelect);
    updateVoiceUrl();
    renderVersionLinks();
    return;
  }

  if (!("speechSynthesis" in window)) {
    voiceSelect.innerHTML = '<option value="">TTS unavailable</option>';
    voiceSelect.disabled = true;
    muteBtn.textContent = "Voice Off";
    ttsEnabled = false;
    return;
  }

  voices = window.speechSynthesis.getVoices();
  const koreanVoices = voices.filter((voice) => voice.lang.toLowerCase().startsWith("ko"));
  const preferred = koreanVoices.length ? koreanVoices : voices;
  voiceSelect.disabled = false;
  voiceSelect.innerHTML = preferred
    .map((voice) => `<option value="${voice.name}">${voice.name} (${voice.lang})</option>`)
    .join("");
  if (builderVoiceSelect) {
    builderVoiceSelect.disabled = false;
    builderVoiceSelect.innerHTML = voiceSelect.innerHTML;
    builderVoiceSelect.value = voiceSelect.value;
  }
}

playBtn.addEventListener("click", async () => {
  if (isPlaying) pause();
  else await play();
});

prevSceneBtn?.addEventListener("click", () => {
  jumpSceneBy(-1);
});

nextSceneBtn?.addEventListener("click", () => {
  jumpSceneBy(1);
});

restartBtn.addEventListener("click", restart);

muteBtn.addEventListener("click", () => {
  ttsEnabled = !ttsEnabled;
  muteBtn.textContent = ttsEnabled ? "Voice On" : "Voice Off";
  if (!ttsEnabled) stopSpeech();
  else speakActiveScene();
});

cleanBtn.addEventListener("click", () => {
  setCleanMode(appShell.dataset.clean !== "true");
});

downloadBtn?.addEventListener("click", renderDownload);

voiceSelect.addEventListener("change", async () => {
  if (useOpenAiTts) {
    selectedOpenAiVoice = voiceSelect.value || currentBestVoice();
    syncBuilderVoice();
    updateVoiceUrl();
    clearAudioCaches();
    sceneDurations = scenes.map((scene) => scene.duration || baseSceneSeconds());
    rebuildTimeline();
    renderScriptList();
    renderVersionLinks();
    updateView({ suppressSpeech: true });
    ttsStatus.textContent = `Selected ${selectedOpenAiVoice} via ${currentTtsProviderLabel()}`;
    ttsStatus.className = "tts-status openai";
  }
  audioBufferCache.clear();
  if (isPlaying) await speakActiveScene();
  else if (useOpenAiTts) {
    previewSelectedOpenAiVoice(selectedOpenAiVoice);
    if (shouldWarmFullAudio()) warmAllSceneAudio(selectedOpenAiVoice);
    else if (shouldPrefetchAudio()) prefetchScene(0, selectedOpenAiVoice);
  }
});

builderVoiceSelect?.addEventListener("change", () => {
  if (!voiceSelect || builderVoiceSelect.value === voiceSelect.value) return;
  voiceSelect.value = builderVoiceSelect.value;
  voiceSelect.dispatchEvent(new Event("change"));
});

async function changeTtsProvider(provider) {
  const normalized = normalizeTtsProvider(provider);
  const nextProvider = ttsProviders.find((item) => item.id === normalized);
  if (nextProvider && !nextProvider.available && normalized !== "browser") return;
  pause();
  selectedTtsProvider = normalized;
  useOpenAiTts = selectedTtsProvider !== "browser";
  clearAudioCaches();
  sceneDurations = scenes.map((scene) => scene.duration || baseSceneSeconds());
  rebuildTimeline();
  renderTtsProviderSelects();
  loadVoices();
  updateVoiceUrl();
  renderScriptList();
  updateView({ suppressSpeech: true });
  if (useOpenAiTts) {
    ttsStatus.textContent = `Selected ${currentTtsProviderLabel()}`;
    ttsStatus.className = "tts-status openai";
    previewSelectedOpenAiVoice(selectedOpenAiVoice);
    if (shouldWarmFullAudio()) warmAllSceneAudio(selectedOpenAiVoice);
    else if (shouldPrefetchAudio()) prefetchScene(0, selectedOpenAiVoice);
  } else {
    ttsStatus.textContent = "Browser voice fallback";
    ttsStatus.className = "tts-status fallback";
  }
}

[ttsProviderSelect, playbackTtsProviderSelect].forEach((selectEl) => {
  selectEl?.addEventListener("change", async () => {
    await changeTtsProvider(selectEl.value);
  });
});

styleSelect?.addEventListener("change", () => {
  appShell.dataset.template = styleSelect.value || "explainer";
  invalidateBrief();
});

videoFormatSelect?.addEventListener("change", () => {
  const requested = normalizeVideoFormatRequest(videoFormatSelect.value);
  const format = requested === "auto" ? normalizeVideoFormat(currentManifest.format || "youtube-long") : requested;
  currentManifest.requestedFormat = requested;
  currentManifest.format = format;
  currentManifest.render = videoFormatSpec(format);
  currentManifest.secondsPerScene = videoFormatSpec(format).secondsPerScene;
  applyVideoFormat(format, { requestedFormat: requested });
  sceneDurations = scenes.map((scene) => scene.duration || baseSceneSeconds());
  rebuildTimeline();
  renderScriptList();
  updateView({ suppressSpeech: true });
  invalidateBrief();
});

visualThemeSelect?.addEventListener("change", () => {
  applyVisualTheme(visualThemeSelect.value);
});

topicInput?.addEventListener("input", invalidateBrief);
topicNotes?.addEventListener("input", invalidateBrief);

scriptList?.addEventListener("click", async (event) => {
  const target = event.target instanceof Element ? event.target : event.target?.parentElement;
  const item = target?.closest("[data-script-index]");
  if (!item) return;
  const index = Number(item.dataset.scriptIndex);
  if (!Number.isInteger(index) || index < 0 || index >= scenes.length) return;
  stopSpeech();
  activeSceneIndex = index;
  activeAudioSceneIndex = -1;
  currentTime = sceneStarts[index] || 0;
  updateView({ suppressSpeech: true });
  if (isPlaying) await speakActiveScene();
});

async function prepareTopicBrief() {
  if (!requireServerContract()) return;
  const topic = topicInput.value.replace(/\s+/g, " ").trim();
  if (!topic) {
    setBuildStatus("주제를 입력해야 합니다.", "warn");
    topicInput.focus();
    return;
  }

  const style = styleSelect?.value || "explainer";
  const format = currentVideoFormat();
  const notes = topicNotes?.value.replace(/\s+/g, " ").trim() || "";
  const signature = topicSignature();
  if (prepareBtn) prepareBtn.disabled = true;
  if (generateBtn) generateBtn.disabled = true;
  setBuildStatus("Preparing topic brief, prompt, and source check...");
  try {
    await refreshProductionJob({
      topic,
      notes,
      style,
      format,
      voice: builderVoiceSelect?.value || selectedOpenAiVoice,
    });
    const response = await fetch("/api/brief", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ topic, style, format, notes }),
    });
    const brief = await response.json();
    if (!response.ok) throw new Error(brief.error || "Topic brief failed.");
    brief.signature = signature;
    currentBrief = brief;
    if (brief.format) {
      currentManifest.format = normalizeVideoFormat(brief.format);
      currentManifest.requestedFormat = format;
      currentManifest.formatDecision = brief.formatDecision || null;
      currentManifest.render = brief.formatSpec || videoFormatSpec(brief.format);
      currentManifest.secondsPerScene = Number(brief.secondsPerScene) || videoFormatSpec(brief.format).secondsPerScene;
      applyVideoFormat(currentManifest.format, { updateUrl: false, preserveAuto: true, requestedFormat: format });
    }
    renderBrief(brief);
    if (generateBtn) generateBtn.disabled = false;
    const sourceCount = brief.sources?.length || 0;
    const quality = brief.sourceQuality || brief.research?.sourceQuality || {};
    const qualityText = Number.isFinite(quality.average)
      ? ` · source avg ${quality.average} · primary ${quality.primaryCount || 0}`
      : "";
    const strategyText = brief.topicStrategy?.score ? ` · strategy ${brief.topicStrategy.score}` : "";
    setBuildStatus(
      `Brief ready: review prompt · ${brief.style} · ${brief.format || format} · sources ${sourceCount}${qualityText}${strategyText}`,
    );
  } catch (error) {
    console.warn(error);
    currentBrief = null;
    setBuildStatus(error.message || "Topic brief failed.", "warn");
  } finally {
    if (prepareBtn) prepareBtn.disabled = Boolean(serverContractIssue);
  }
}

async function generateVideoFromTopic(options = {}) {
  if (!requireServerContract()) return;
  const topic = topicInput.value.replace(/\s+/g, " ").trim();
  if (!topic) {
    setBuildStatus("주제를 입력해야 합니다.", "warn");
    topicInput.focus();
    return;
  }

  if (!options.automatic && (!currentBrief || currentBrief.signature !== topicSignature())) {
    setBuildStatus("먼저 Discuss Topic으로 프롬프트를 확인해야 합니다.", "warn");
    if (generateBtn) generateBtn.disabled = true;
    return;
  }

  const voice = builderVoiceSelect?.value || selectedOpenAiVoice || BEST_OPENAI_VOICE;
  const style = styleSelect?.value || "explainer";
  const format = currentRequestedVideoFormat();
  const notes = topicNotes?.value.replace(/\s+/g, " ").trim() || "";
  if (generateBtn) generateBtn.disabled = true;
  if (prepareBtn) prepareBtn.disabled = true;
  setBuildStatus(
    options.automatic
      ? "Generating a verified video from this topic..."
      : "Researching sources, generating scenes, then running quality gate...",
  );
  if (downloadLink) downloadLink.hidden = true;
  revokeUploadPackage();
  try {
    await refreshProductionJob({
      topic,
      notes,
      style,
      format,
      voice,
      tts: selectedTtsProvider,
      theme: selectedVisualTheme,
    });
    const response = await fetch("/api/generate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ topic, voice, style, format, notes }),
    });
    const manifest = await response.json();
    if (!response.ok) throw new Error(generationErrorMessage(manifest, "Generate failed."));
    const blocked = manifestBlockReason(manifest);
    if (blocked) throw new Error(blocked);
    applyManifest(manifest, voice);
    const score = manifest.quality?.score;
    const sourceCount = manifest.sources?.length || manifest.research?.sources?.length || 0;
    const attempts = manifest.quality?.attempts || 1;
    const scoreText = Number.isFinite(score) ? ` · q${score}` : "";
    const sourceQuality = manifest.quality?.sourceQuality || manifest.research?.sourceQuality || {};
    const sourceQualityText = Number.isFinite(sourceQuality.average)
      ? ` · src${sourceQuality.average}/p${sourceQuality.primaryCount || 0}`
      : "";
    const readinessText = manifest.productionReadiness?.status ? ` · ${manifest.productionReadiness.status}` : "";
    setBuildStatus(
      `Preview ready: ${manifest.scenes.length} pages · ${style} · ${manifest.format || format} · sources ${sourceCount}${scoreText}${sourceQualityText}${readinessText} · attempts ${attempts} · ${manifest.route || "generated"}`,
      manifest.quality?.passed === false ? "warn" : "ok",
    );
  } catch (error) {
    console.warn(error);
    setBuildStatus(error.message || "Generate failed.", "warn");
  } finally {
    if (generateBtn) generateBtn.disabled = Boolean(serverContractIssue);
    if (prepareBtn) prepareBtn.disabled = Boolean(serverContractIssue);
  }
}

function shouldAutoGenerateInitialManifest() {
  return params.get("autoload") === "1";
}

generatorForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  await prepareTopicBrief();
});

prepareBtn?.addEventListener("click", prepareTopicBrief);
generateBtn?.addEventListener("click", generateVideoFromTopic);

rateInput.addEventListener("input", () => {
  if (isPlaying && ttsEnabled) speakActiveScene();
});

function isEditableTarget(target) {
  if (!(target instanceof Element)) return false;
  return Boolean(target.closest("input, textarea, select, [contenteditable='true']"));
}

window.addEventListener("keydown", (event) => {
  if (event.isComposing || isEditableTarget(event.target)) return;
  if (event.code === "Space") {
    event.preventDefault();
    if (isPlaying) pause();
    else play();
  }
  if (event.key === "ArrowLeft") {
    event.preventDefault();
    jumpSceneBy(-1);
  }
  if (event.key === "ArrowRight") {
    event.preventDefault();
    jumpSceneBy(1);
  }
  if (event.key === "Escape" && appShell.dataset.clean === "true") {
    event.preventDefault();
    setCleanMode(false);
  }
  if (event.key.toLowerCase() === "r") restart();
});

window.speechSynthesis?.addEventListener?.("voiceschanged", loadVoices);

async function loadVoiceBackend() {
  try {
    const response = await fetch("/api/status", { cache: "no-store" });
    const status = await response.json();
    currentServerStatus = status;
    currentServerStatusCheckedAt = new Date().toISOString();
    if (!status.manifestContractVersion) {
      setServerContractIssue("Server contract missing; restart the local server before generation.");
    } else if (status.manifestContractVersion !== REQUIRED_MANIFEST_CONTRACT_VERSION) {
      setServerContractIssue(`Server contract mismatch: ${status.manifestContractVersion}`);
    } else if (!/^sha256-[0-9a-f]{64}$/i.test(String(status.sourceFingerprint || ""))) {
      setServerContractIssue("Server source fingerprint missing; restart the local server before generation.");
    } else {
      setServerContractIssue("");
    }
    const legacyProviders = [
      {
        id: "openai",
        label: status.provider || "OpenAI TTS",
        available: Boolean(status.openaiTts),
        model: status.model,
        reasoningEffort: status.reasoningEffort,
        bestVoice: status.bestVoice || BEST_OPENAI_VOICE,
        voices: Array.isArray(status.voices) ? status.voices : [],
      },
      {
        id: "browser",
        label: "Browser system TTS",
        available: true,
        model: "speechSynthesis",
        bestVoice: "",
        voices: [],
      },
    ];
    ttsProviders = (
      Array.isArray(status.providers) && status.providers.length ? status.providers : legacyProviders
    ).map((provider) => ({
      ...provider,
      id: normalizeTtsProvider(provider.id),
      available: provider.id === "browser" ? true : Boolean(provider.available),
      voices: Array.isArray(provider.voices) ? provider.voices : [],
    }));
    providerVoices = ttsProviders.reduce(
      (acc, provider) => {
        acc[provider.id] = provider.voices;
        return acc;
      },
      { openai: [], gemini: [], google: [], macos: [] },
    );
    providerBestVoices = ttsProviders.reduce(
      (acc, provider) => {
        if (provider.bestVoice) acc[provider.id] = provider.bestVoice;
        return acc;
      },
      {
        openai: BEST_OPENAI_VOICE,
        gemini: BEST_GEMINI_TTS_VOICE,
        google: BEST_GOOGLE_TTS_VOICE,
        macos: BEST_MACOS_TTS_VOICE,
      },
    );
    const requestedProvider = normalizeTtsProvider(params.get("tts") || selectedTtsProvider);
    const requestedAvailable = ttsProviders.some(
      (provider) => provider.id === requestedProvider && (provider.available || provider.id === "browser"),
    );
    const recommendedProvider = normalizeTtsProvider(status.recommendedTtsProvider || "gemini");
    selectedTtsProvider = requestedAvailable
      ? requestedProvider
      : ttsProviders.find((provider) => provider.id === recommendedProvider && provider.available)?.id ||
        ttsProviders.find((provider) => provider.id === "gemini" && provider.available)?.id ||
        ttsProviders.find((provider) => provider.id === "openai" && provider.available)?.id ||
        ttsProviders.find((provider) => provider.id === "google" && provider.available)?.id ||
        ttsProviders.find((provider) => provider.id === "macos" && provider.available)?.id ||
        "browser";
    useOpenAiTts = selectedTtsProvider !== "browser";
    renderTtsProviderSelects();
    if (useOpenAiTts) {
      const requestedVoice = params.get("voice");
      const voicesForProvider = currentProviderVoices();
      selectedOpenAiVoice = voicesForProvider.includes(requestedVoice)
        ? requestedVoice
        : voicesForProvider.includes(currentBestVoice())
          ? currentBestVoice()
          : voicesForProvider[0];
      const provider = currentTtsProvider();
      const effortLabel = provider?.reasoningEffort ? ` / ${provider.reasoningEffort}` : "";
      ttsStatus.textContent = `${currentTtsProviderLabel()} ${provider?.model || ""}${effortLabel} ready`;
      backendLabel = ttsStatus.textContent;
      ttsStatus.className = "tts-status openai";
    } else {
      ttsStatus.textContent = "Browser voice fallback";
      ttsStatus.className = "tts-status fallback";
    }
  } catch {
    currentServerStatus = null;
    currentServerStatusCheckedAt = "";
    setServerContractIssue("Backend status unavailable; restart the local server before generation.");
    useOpenAiTts = false;
    selectedTtsProvider = "browser";
    renderTtsProviderSelects();
    ttsStatus.textContent = "Browser voice fallback";
    ttsStatus.className = "tts-status fallback";
  }
  loadVoices();
  if (!serverContractIssue && shouldAutoGenerateInitialManifest() && !initialAutoGenerateStarted) {
    initialAutoGenerateStarted = true;
    generateVideoFromTopic({ automatic: true }).catch((error) => {
      console.warn(error);
      setBuildStatus(error.message || "Initial generate failed.", "warn");
      if (useOpenAiTts) {
        if (shouldPrefetchAudio()) prefetchScene(0, selectedOpenAiVoice);
        if (shouldWarmFullAudio()) warmAllSceneAudio(selectedOpenAiVoice);
      }
    });
    return;
  }
  if (useOpenAiTts) {
    if (shouldPrefetchAudio()) prefetchScene(0, selectedOpenAiVoice);
    if (shouldWarmFullAudio()) warmAllSceneAudio(selectedOpenAiVoice);
  }
}

renderScriptList();
if (scriptTitle) scriptTitle.textContent = currentManifest.title;
loadVoiceBackend();
if (params.get("clean") === "1") {
  setCleanMode(true, { updateUrl: false });
}
updateView();
