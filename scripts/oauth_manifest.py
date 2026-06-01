from __future__ import annotations

import json
import os
import sys
from pathlib import Path

import httpx

BRIDGE_ROOT = Path(os.environ.get("OPENAI_OAUTH_ROOT") or Path(__file__).resolve().parents[2] / "openao-oauth-access")
BRIDGE_SRC = BRIDGE_ROOT / "src"
sys.path.insert(0, str(BRIDGE_SRC))

from codex_oauth import (  # noqa: E402
    CODEX_BASE_URL,
    DEFAULT_CODEX_MODEL,
    choose_runtime_source,
    codex_headers,
    fetch_codex_models,
    load_sources,
)


def topic_type_for(topic: str, style: str) -> str:
    text = f"{topic} {style}".lower()
    if any(key in text for key in ["뉴스", "최신", "오늘", "어제", "이번", "현재", "발표", "출시", "공개", "latest", "news", "announced", "released", "launch"]):
        return "current-news"
    if any(key in text for key in ["비교", "차이", "vs", "versus", "compare", "better"]):
        return "comparison"
    if any(key in text for key in ["튜토리얼", "방법", "하는 법", "how to", "guide", "setup", "사용법"]):
        return "tutorial"
    if style == "cinematic" or any(key in text for key in ["cinematic", "시네마틱", "영화처럼", "trailer", "montage"]):
        return "cinematic-montage"
    if style == "essay" or any(key in text for key in ["essay", "에세이", "논점", "관점", "비평", "analysis"]):
        return "video-essay"
    if style == "story" or any(key in text for key in ["story", "스토리", "사례", "case study"]):
        return "story-case"
    if style == "emotional" or any(key in text for key in ["감정", "인생", "불안", "관계", "emotional"]):
        return "human-stakes"
    if style == "documentary" or any(key in text for key in ["왜", "이유", "원인", "documentary", "다큐"]):
        return "documentary-analysis"
    return "evergreen-explainer"


def topic_type_guidance(topic_type: str) -> str:
    return {
        "current-news": "Lead with confirmed facts, separate uncertainty, name who is affected, and end with source-backed next checks.",
        "comparison": "Define decision criteria, compare tradeoffs, give bounded judgment.",
        "tutorial": "Show end state, prerequisites, steps, failure points, verification.",
        "documentary-analysis": "Build cause and effect: context, pressure, mechanism, consequence, counterpoint, synthesis.",
        "story-case": "Use setup, tension, failed assumption, turning point, lesson, payoff.",
        "human-stakes": "Start from human consequence, then ground emotion in concrete evidence.",
        "cinematic-montage": "Use strong visual contrast, fewer words, slow reveals, concrete objects, and no trailer hype.",
        "video-essay": "State a thesis, test it against examples and counterpoints, and land a precise conclusion.",
        "evergreen-explainer": "Teach mechanism with one strong example, one limitation, and one takeaway.",
    }.get(topic_type, "Teach mechanism with one strong example, one limitation, and one takeaway.")


def format_spec_for(format_id: str) -> dict:
    specs = {
        "youtube-long": {
            "id": "youtube-long",
            "label": "YouTube Long 16:9",
            "kind": "long-form",
            "width": 1920,
            "height": 1080,
            "aspectRatio": "16 / 9",
            "secondsPerScene": 10,
            "speechChars": "70-130 Korean characters",
            "rule": "Horizontal documentary/explainer pacing with room for context, sparse lower-thirds, and source-backed scene flow.",
        },
        "youtube-shorts": {
            "id": "youtube-shorts",
            "label": "YouTube Shorts 9:16",
            "kind": "shorts",
            "width": 1080,
            "height": 1920,
            "aspectRatio": "9 / 16",
            "secondsPerScene": 4,
            "speechChars": "24-70 Korean characters",
            "rule": "Vertical Shorts pacing: first-second hook, very large visual anchors, no dense text, one compact sentence per scene.",
        },
        "youtube-clip": {
            "id": "youtube-clip",
            "label": "YouTube Clip 16:9",
            "kind": "compact",
            "width": 1920,
            "height": 1080,
            "aspectRatio": "16 / 9",
            "secondsPerScene": 6,
            "speechChars": "40-95 Korean characters",
            "rule": "Compact horizontal pacing: quicker than long-form but still explanatory and source-aware.",
        },
    }
    return specs.get(format_id, specs["youtube-long"])


def pipeline_lines(pipeline: object) -> str:
    if not isinstance(pipeline, list) or not pipeline:
        return "1. Topic Brief -> 2. Source Research -> 3. AI Manifest -> 4. Quality Loop -> 5. TTS Timeline -> 6. Render Export"
    lines = []
    for index, step in enumerate(pipeline[:8], 1):
        if not isinstance(step, dict):
            continue
        label = str(step.get("label") or step.get("id") or f"step {index}").strip()
        gate = str(step.get("gate") or "").strip()
        lines.append(f"{index}. {label}: {gate}")
    return "\n".join(lines)


def strategy_lines(strategy: object) -> str:
    if not isinstance(strategy, dict) or not strategy:
        return "No topic strategy was provided. Infer a strong hook, audience promise, retention beats, and risks from the topic."
    risks = strategy.get("risks") if isinstance(strategy.get("risks"), list) else []
    hooks = strategy.get("hookAngles") if isinstance(strategy.get("hookAngles"), list) else []
    retention = strategy.get("retentionPlan") if isinstance(strategy.get("retentionPlan"), list) else []
    parts = [
        f"score: {strategy.get('score', '?')} / status: {strategy.get('status', '?')}",
        f"audiencePromise: {strategy.get('audiencePromise', '')}",
        f"primaryHook: {strategy.get('primaryHook', '')}",
        "hookAngles: " + " | ".join(str(item).strip() for item in hooks[:5] if str(item).strip()),
        "retentionPlan: " + " | ".join(str(item).strip() for item in retention[:5] if str(item).strip()),
        "risks: "
        + " | ".join(
            f"{risk.get('level', 'risk')}: {risk.get('issue', '')} -> {risk.get('repair', '')}"
            for risk in risks[:5]
            if isinstance(risk, dict)
        ),
    ]
    return "\n".join(part for part in parts if part.strip() and not part.endswith(": "))


def repair_plan_lines(repair_plan: object) -> str:
    if not isinstance(repair_plan, dict) or not repair_plan:
        return ""
    directives = repair_plan.get("directives") if isinstance(repair_plan.get("directives"), list) else []
    if not directives:
        prompt_critique = str(repair_plan.get("promptCritique") or "").strip()
        return prompt_critique
    lines = []
    for index, directive in enumerate(directives[:8], 1):
        if not isinstance(directive, dict):
            continue
        directive_id = str(directive.get("id") or f"repair_{index}").strip()
        issue = str(directive.get("issue") or "").strip()
        action = str(directive.get("action") or "").strip()
        severity = str(directive.get("severity") or "blocking").strip()
        lines.append(f"{index}. [{severity}] {directive_id}: {issue} -> {action}")
    policy = str(repair_plan.get("nextAttemptPolicy") or "").strip()
    if policy:
        lines.append(f"Policy: {policy}")
    return "\n".join(line for line in lines if line.strip())


def response_text_from_payload(payload: object) -> str:
    if not isinstance(payload, dict):
        return ""
    output_text = payload.get("output_text")
    if isinstance(output_text, str) and output_text.strip():
        return output_text.strip()

    chunks: list[str] = []
    for item in payload.get("output") or []:
        if not isinstance(item, dict):
            continue
        for content in item.get("content") or []:
            if not isinstance(content, dict):
                continue
            text = content.get("text")
            if isinstance(text, str):
                chunks.append(text)
    return "\n".join(chunks).strip()


def stream_response_text(access_token: str, payload: dict) -> str:
    chunks: list[str] = []
    completed_text = ""
    headers = {**codex_headers(access_token), "content-type": "application/json"}
    timeout = httpx.Timeout(connect=30.0, read=240.0, write=30.0, pool=30.0)
    with httpx.Client(timeout=timeout) as client:
        with client.stream("POST", f"{CODEX_BASE_URL}/responses", headers=headers, json=payload) as response:
            try:
                response.raise_for_status()
            except httpx.HTTPStatusError as exc:
                response.read()
                detail = response.text[:1200].replace("\n", " ")
                raise RuntimeError(f"Manifest API HTTP {response.status_code}: {detail}") from exc
            for raw_line in response.iter_lines():
                line = raw_line.decode("utf-8") if isinstance(raw_line, bytes) else raw_line
                if not line or not line.startswith("data:"):
                    continue
                data = line[5:].strip()
                if data == "[DONE]":
                    break
                try:
                    event = json.loads(data)
                except json.JSONDecodeError:
                    continue
                event_type = str(event.get("type") or "")
                delta = event.get("delta")
                if event_type.endswith("output_text.delta") and isinstance(delta, str):
                    chunks.append(delta)
                    continue
                if event_type == "response.completed":
                    completed_text = response_text_from_payload(event.get("response"))
    return ("".join(chunks).strip() or completed_text).strip()


def strip_json_fence(text: str) -> str:
    stripped = str(text or "").strip()
    if stripped.startswith("```"):
        lines = stripped.splitlines()
        if lines and lines[0].strip().startswith("```"):
            lines = lines[1:]
        if lines and lines[-1].strip() == "```":
            lines = lines[:-1]
        stripped = "\n".join(lines).strip()
    return stripped


def extract_json_candidate(text: str) -> str:
    stripped = strip_json_fence(text)
    try:
        json.loads(stripped)
        return stripped
    except json.JSONDecodeError:
        pass

    start = stripped.find("{")
    end = stripped.rfind("}")
    if start == -1 or end == -1 or end <= start:
        raise ValueError("manifest response did not contain a JSON object")
    return stripped[start : end + 1]


def canonical_manifest_json(text: str) -> str:
    candidate = extract_json_candidate(text)
    return json.dumps(json.loads(candidate), ensure_ascii=False, separators=(",", ":"))


def repair_manifest_json(
    access_token: str,
    model: str,
    raw_text: str,
    error: Exception,
    scene_count: int,
    reasoning_effort: str,
) -> str:
    repair_effort = reasoning_effort if reasoning_effort in {"high", "xhigh"} else "high"
    repair_prompt = f"""
The previous model output was intended to be a video manifest JSON object, but JSON parsing failed:
{error}

Repair syntax only. Preserve the original Korean wording, scene order, source URLs, uploadMetadata, and field names.
Do not invent new facts, scenes, sources, or narration.
The top-level value must be one JSON object.
The scenes field must be an array with exactly {scene_count} scene objects if the source output contains that many scenes.
If the source output has a dangling, duplicated, or incomplete fragment at the end, remove only that invalid fragment.
Return only valid JSON. No markdown fences. No comments.

Invalid output:
{raw_text[:90000]}
""".strip()
    repaired = stream_response_text(
        access_token,
        {
            "model": model,
            "store": False,
            "stream": True,
            "reasoning": {"effort": repair_effort},
            "instructions": "You are a strict JSON repair tool. Output only valid JSON and never add commentary.",
            "input": [
                {
                    "type": "message",
                    "role": "user",
                    "content": [{"type": "input_text", "text": repair_prompt}],
                }
            ],
        },
    )
    return canonical_manifest_json(repaired)


def valid_or_repaired_manifest_json(
    access_token: str,
    model: str,
    text: str,
    scene_count: int,
    reasoning_effort: str,
) -> str:
    try:
        return canonical_manifest_json(text)
    except Exception as first_error:
        print(f"manifest JSON parse failed; running repair pass: {first_error}", file=sys.stderr)
        try:
            return repair_manifest_json(access_token, model, text, first_error, scene_count, reasoning_effort)
        except Exception as repair_error:
            raise RuntimeError(f"Manifest JSON repair failed after initial parse error: {first_error}; {repair_error}") from repair_error


def main() -> int:
    if len(sys.argv) != 2:
        print("usage: oauth_manifest.py request.json", file=sys.stderr)
        return 2

    request = json.loads(Path(sys.argv[1]).read_text())
    topic = str(request.get("topic") or "").strip()
    scene_count = int(request.get("sceneCount") or 18)
    target_seconds = int(request.get("targetSeconds") or scene_count * 10)
    style = str(request.get("style") or "explainer").strip().lower()
    requested_format = str(request.get("requestedFormat") or request.get("format") or "youtube-long").strip().lower()
    format_decision = request.get("formatDecision") if isinstance(request.get("formatDecision"), dict) else {}
    format_id = str(request.get("format") or "youtube-long").strip().lower()
    format_spec = request.get("formatSpec") if isinstance(request.get("formatSpec"), dict) else format_spec_for(format_id)
    if not format_spec.get("id"):
        format_spec = format_spec_for(format_id)
    format_id = str(format_spec.get("id") or format_id)
    notes = str(request.get("notes") or "").strip()
    sources = request.get("sources") if isinstance(request.get("sources"), list) else []
    coverage_terms = [str(item).strip() for item in request.get("coverageTerms") or [] if str(item).strip()]
    topic_strategy = request.get("topicStrategy") if isinstance(request.get("topicStrategy"), dict) else {}
    production_pipeline = request.get("productionPipeline")
    production_blueprint = request.get("productionBlueprint") if isinstance(request.get("productionBlueprint"), dict) else {}
    production_orchestrator = (
        production_blueprint.get("productionOrchestrator")
        if isinstance(production_blueprint.get("productionOrchestrator"), dict)
        else {}
    )
    research_required = bool(request.get("researchRequired"))
    critique = str(request.get("critique") or "").strip()
    repair_plan = request.get("repairPlan") if isinstance(request.get("repairPlan"), dict) else {}
    reasoning_effort = str(
        request.get("reasoningEffort") or os.environ.get("OPENAI_MANIFEST_REASONING_EFFORT") or "low"
    ).strip()
    if reasoning_effort == "minimal":
        reasoning_effort = "low"
    if reasoning_effort not in {"none", "low", "medium", "high", "xhigh"}:
        reasoning_effort = "low"
    if not topic:
        raise ValueError("topic is empty")

    style_guidance = {
        "explainer": "Direct explainer. Clear hook, context, mechanism, examples, risks, synthesis, conclusion.",
        "documentary": "Documentary. Evidence first, sober narration, timeline logic, explicit uncertainty, source-backed claims.",
        "story": "Story. Follow a problem, tension, attempts, turning point, practical lesson, and payoff.",
        "emotional": "Emotional. Human stakes, contrast, sensory but restrained language, then concrete insight.",
        "news": "News brief. Lead with what changed, separate confirmed facts from unknowns, keep sources fresh.",
        "tutorial": "Tutorial. Show end state, prerequisites, steps, mistakes, checkpoints, and final verification.",
        "cinematic": "Cinematic documentary. Fewer words, stronger visual contrast, slower reveals, concrete objects.",
        "essay": "Video essay. Build a thesis, test examples and counterpoints, then land a precise conclusion.",
    }.get(style, "Direct explainer. Clear hook, context, mechanism, examples, risks, synthesis, conclusion.")
    topic_type = topic_type_for(topic, style)

    source_lines = []
    for index, source in enumerate(sources[:6], 1):
        source_id = str(source.get("id") or f"S{index}").strip()
        title = str(source.get("title") or source.get("host") or source.get("url") or "source").strip()
        url = str(source.get("url") or "").strip()
        host = str(source.get("host") or "").strip()
        snippet = str(source.get("snippet") or "").strip()
        tier = str(source.get("tier") or "secondary").strip()
        reliability = source.get("reliability") or "?"
        reason = str(source.get("reason") or "").strip()
        source_lines.append(f"{source_id} [{tier} {reliability}/100] {title} | {host} | {url} | {snippet or reason}")
    source_text = "\n".join(source_lines) if source_lines else "No verified web sources were provided."
    source_rule = (
        "Sources are provided. Use them for factual/current claims. Do not add specific dates, numbers, product claims, or benchmarks unless they are supported by these sources. "
        "Prefer primary/trusted source IDs for central claims. Weak sources can only support context. "
        "The final scene must be layout \"sources\" and list the same source objects. The second-to-last scene must be the conclusion."
        if source_lines
        else "No sources are provided. Avoid claims that sound like recent verified news. Keep wording conceptual unless the user topic itself provides the facts."
    )
    repair_plan_text = repair_plan_lines(repair_plan)
    critique_rule = ""
    if repair_plan_text:
        repair_status = str(repair_plan.get("status") or "").strip()
        repair_intro = (
            "Previous attempt passed the hard gates but needs a stronger publish-quality rewrite."
            if repair_status == "polish-recommended"
            else "Previous attempt failed the production quality gates."
        )
        critique_rule = (
            f"\n{repair_intro} Fix every structured repair directive below. "
            "Do not paraphrase the failed draft; regenerate the manifest so these gates pass:\n"
            f"{repair_plan_text}\n"
        )
    elif critique:
        critique_rule = f"\nPrevious attempt failed quality checks. Fix this specifically: {critique}\n"

    instructions = """
You are a senior Korean producer for HTML + TTS explainer videos.
Return only valid JSON. No markdown fences. No comments.
The video must feel like a finished Korean documentary video, not a PowerPoint deck or renderer demo.
Do not invent private facts. If the topic is factual or current, stay source-bounded and use cautious wording.
""".strip()

    prompt = f"""
Create a complete Korean HTML+TTS video manifest.

Topic: {topic}
Template style: {style}
Video format: {format_spec.get("label")}
Requested format: {requested_format}
Format decision: {json.dumps(format_decision, ensure_ascii=False) if format_decision else "manual/default"}
Render target: {format_spec.get("width")}x{format_spec.get("height")}, aspect {format_spec.get("aspectRatio")}
Format rule: {format_spec.get("rule")}
Style guidance: {style_guidance}
Topic type: {topic_type}
Topic type guidance: {topic_type_guidance(topic_type)}
User discussion notes:
{notes if notes else "No extra user notes were provided."}
Target runtime: about {target_seconds} seconds. Do not pad to a fixed 5-minute runtime.
Scene count: exactly {scene_count}.
Rhythm: one page every about {format_spec.get("secondsPerScene", 10)} seconds, one idea per page.
Voice rule: a whole rendered version uses one fixed voice.
Research required: {research_required}
Source rule: {source_rule}
Sources:
{source_text}
Required topic coverage terms:
{", ".join(coverage_terms) if coverage_terms else "None beyond the topic title."}
Topic strategy:
{strategy_lines(topic_strategy)}
{critique_rule}
Merged production pipeline:
{pipeline_lines(production_pipeline)}
Production orchestrator:
{json.dumps(production_orchestrator, ensure_ascii=False, indent=2) if production_orchestrator else "missing"}

Return this compact JSON shape. The renderer rejects generic placeholders and can only synthesize small visual micro-fields from your own scene claim, title, and speech, so every scene must be specific and dense:
{{
  "title": "short Korean video title",
  "subtitle": "short Korean subtitle",
  "topic": "{topic}",
  "style": "{style}",
  "topicStrategy": {{
    "primaryHook": "the exact first-scene tension",
    "audiencePromise": "what the viewer can understand or decide after watching",
    "retentionPlan": ["beat 1", "beat 2", "beat 3"]
  }},
  "sources": [{{"title":"source title","url":"https://...","host":"example.com","snippet":"short evidence note"}}],
  "uploadMetadata": {{
    "title": "YouTube title under 100 chars",
    "description": "YouTube description with a concise summary and source list",
    "tags": ["topic tag", "YouTube Shorts"],
    "categoryId": "27",
    "defaultLanguage": "ko",
    "privacyStatus": "private",
    "madeForKids": false
  }},
  "scenes": [
    {{
      "duration": {format_spec.get("secondsPerScene", 10)},
      "layout": "hero | compare | spec | cards | flow | clock | metrics | code | pipeline | qa | spectrum | clean | render | final | sources",
      "kicker": "short topic-specific label for hero",
      "title": "short Korean screen title",
      "mark": "one exact substring from title to highlight",
      "subtitle": "only for hero",
      "caption": "short Korean timeline caption, no timestamp",
      "claim": "one concrete claim this scene makes",
      "evidenceRefs": ["S1"],
      "speech": "Korean narration, 1 compact beat, about {format_spec.get("speechChars", "70-130 Korean characters")}, matched 1:1 with this page",
      "visualPrompt": "topic-specific b-roll, object, interface, document, physical metaphor, or mechanism to render",
      "motionNotes": "one concrete motion or state change that happens during this scene",
      "cameraNotes": "one concrete camera/composition direction, e.g. slow push-in, lateral pan, rack focus",
      "delivery": {{
        "role": "hook | context | evidence | tension | transition | synthesis | conclusion | sources",
        "tone": "short voice tone, e.g. quiet tension or neutral evidence",
        "pace": "slow opening | steady | measured | slightly tighter | clean and forward | slightly slower",
        "energy": "controlled | neutral | restrained | serious | focused | confident | certain",
        "pause": "short pause guidance for this page",
        "instruction": "one short English TTS direction for gpt-realtime-2"
      }},
      "stamp": "short topic-specific closing stamp",
      "sources": [{{"title":"source title","url":"https://...","host":"example.com"}}]
    }}
  ]
}}

Required layout visual fields: compare panels, spec/metrics pairs, cards, flow nodes, clock clock/note, code lines, pipeline steps, qa rows, spectrum decision/scale, clean/render frames, final route/stamp, sources source list. Include the correct visual field group for every selected layout; every value must be topic-specific. Never use production/system placeholders.

Rules:
- Make it feel like natural documentary video: b-roll logic, lower-third context, slow camera movement, sparse text, one visual focus point, and scene-to-scene camera rhythm.
- Frontend aesthetic baseline: avoid generic AI-looking clutter; commit to one cohesive visual mood, contextual background depth, restrained typography, and one deliberate motion idea per scene.
- Claude-style frontend direction: make frames feel like a designed editorial documentary, not a dashboard. Use warm editorial neutrals with terracotta, muted sage, and blue-gray accents; distinctive serif/sans pairing; sparse lower-thirds; subtle paper/film texture; no default Inter/Roboto look, purple-blue gradients, empty gray cards, or predictable SaaS component layouts.
- Use the production orchestrator: follow its selectedMode, provider scorecard, stage graph, asset strategy, and review-only fallback policy. Do not invent external tools or unproven assets.
- Frame density gate: each scene may show only title, one short claim, one visual anchor, and one tiny lower-third. No scattered keyword clouds, card grids, or busy dashboard compositions.
- Screen text must be extremely short: 2-8 words for the main overlay when possible. Put detail in narration, not on the frame.
- If the format is YouTube Shorts 9:16, every scene must be vertical-safe: one large anchor, no multi-column detail, no tiny text, no table-like source clutter except the final source card.
- Visual fields should describe subject objects, mechanisms, people, documents, signals, maps, interfaces, or physical metaphors from the topic. Do not write labels about the video-making system.
- Every non-source scene must include visualPrompt, motionNotes, and cameraNotes. They must mention scene-specific subject matter from the topic, not generic words like "documentary", "motion", "slide", "scene", or "b-roll".
- Use Topic strategy.primaryHook as the first scene tension, then follow the retentionPlan through the middle scenes. Repair any listed strategy risk by narrowing or grounding the video instead of padding it.
- Cover every required topic coverage term that belongs to the user's notes at least once in a real scene. If a requested term is unsupported by sources, state that uncertainty cautiously instead of silently skipping it.
- Use only the visual field group for the selected layout when you include visual fields; make each value content-specific.
- Every scene must include duration, layout, title, mark, caption, claim, evidenceRefs when sources exist, speech, visualPrompt, motionNotes, cameraNotes, and delivery. These core fields cannot be generic or missing.
- Scene duration should equal the selected format rhythm ({format_spec.get("secondsPerScene", 10)} seconds). The app will replace this with measured audio duration after TTS decoding.
- Include uploadMetadata for YouTube review. Keep title under 100 characters, include sources in the description, and default privacyStatus to private.
- Do not use renderer/system production language as visual content: no "audio duration", "scene transition", "scene json", "voice wav", "video export", "desktop 16:9", "tablet crop", "mobile stack", "10s", "300s", "5 min", "SOURCE BACKED", or generic "DOCUMENTARY" labels.
- Every non-source scene should include claim and evidenceRefs. Use source IDs like S1 and S2 from the source list.
- Do not use weak sources for central claims. If a claim has only weak support, phrase it cautiously or remove it.
- Any date, model/version name, benchmark, percentage, price, token count, release number, or other numeric claim must appear in the referenced source title, snippet, or URL. If it is not present in the provided source text, remove it or phrase it as unverified.
- The first scene must be hero.
- If sources were provided, the last scene must be sources and the second-to-last scene must be final. If no sources were provided, the last scene must be final.
- Do not repeat the same visual layout in adjacent scenes. Do not let any normal layout dominate the video.
- Do not write slide-deck or production-system language. No prompt, renderer, scene JSON, export, or template talk inside the video.
- Screen text must be short. Put details in speech, not huge captions.
- Captions must not include timecodes like 0:10 or 00:10.
- Speech must not be a title repeat. It should explain, transition, and make the next page feel natural, but stay inside the requested format speech length.
- Delivery must default to a restrained Korean documentary narrator. Vary emotion through pace, pauses, quiet tension, source-neutral precision, and resolved certainty. Do not write theatrical acting directions.
- Every scene needs a specific angle. Avoid generic repeated titles like "핵심 정리", "중요한 변화", or "이해하기" unless the wording is made specific.
- Internally reject boring drafts before final output: repeated sentence openings, vague claims, repeated visual logic, and low-density filler must be rewritten.
- Make the flow feel like a real YouTube documentary video: hook, context, rising questions, evidence or examples, tension, synthesis, conclusion, then sources when available. Do not pad the runtime.
""".strip()

    source = choose_runtime_source(load_sources())
    models = fetch_codex_models(source.access_token or "")
    model = DEFAULT_CODEX_MODEL if DEFAULT_CODEX_MODEL in models or not models else models[0]
    text = stream_response_text(
        source.access_token or "",
        {
            "model": model,
            "store": False,
            "stream": True,
            "reasoning": {"effort": reasoning_effort},
            "instructions": instructions,
            "input": [
                {
                    "type": "message",
                    "role": "user",
                    "content": [{"type": "input_text", "text": prompt}],
                }
            ],
        },
    )
    if not text:
        raise RuntimeError("Manifest helper returned no output text.")
    print(valid_or_repaired_manifest_json(source.access_token or "", model, text, scene_count, reasoning_effort))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
