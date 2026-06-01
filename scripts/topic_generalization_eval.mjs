#!/usr/bin/env node

import assert from "node:assert/strict";

process.env.QUALITY_GATE_TEST = "1";

const { normalizeManifest, scoreManifest, topicCoverageSummary } = await import("../server.js");

function delivery(role) {
  return {
    role,
    tone: role === "hook" ? "quiet tension" : role === "conclusion" ? "resolved documentary" : "clear evidence",
    pace: role === "hook" ? "measured opening" : "steady documentary pace",
    energy: "controlled focus",
    pause: "short pause after the key noun",
    instruction: `Read this ${role} beat with calm Korean documentary narration and no hype.`,
  };
}

function source(id, title, host, url, snippet) {
  return {
    id,
    title,
    host,
    url,
    snippet,
    tier: "primary",
    reliability: 90,
    verified: true,
    reason: "Primary or institutional source used by the topic generalization eval.",
  };
}

const fixtures = [
  {
    topic: "블록체인 작동 원리",
    notes: "초보자가 분산 원장, 블록, 해시, 노드, 합의, 검증, 보안 한계를 순서대로 이해하게 만든다.",
    sources: [
      source(
        "B1",
        "Bitcoin: A Peer-to-Peer Electronic Cash System",
        "bitcoin.org",
        "https://bitcoin.org/bitcoin.pdf",
        "The Bitcoin paper describes transactions, hash-based proof-of-work, nodes, blocks, and an ongoing chain.",
      ),
      source(
        "B2",
        "Intro to Ethereum",
        "ethereum.org",
        "https://ethereum.org/en/developers/docs/intro-to-ethereum/",
        "Ethereum documentation explains blocks, transactions, nodes, distributed state, and network validation.",
      ),
    ],
    terms: ["분산", "원장", "블록", "해시", "노드", "합의", "검증"],
    scenes: [
      {
        layout: "hero",
        title: "분산 원장을 먼저 본다",
        mark: "원장",
        caption: "블록체인은 돈보다 기록의 복제 구조다",
        claim: "블록체인은 여러 노드가 같은 분산 원장을 비교하며 기록을 검증하는 구조다.",
        speech:
          "블록체인은 코인 이름보다 장부 구조로 먼저 봐야 합니다. 여러 노드가 같은 분산 원장을 들고 있고, 새 기록이 들어오면 그 기록이 같은 장부에 들어갈 수 있는지 확인합니다.",
        visualPrompt: "블록체인 노드 화면 여러 개가 같은 분산 원장 사본을 열고 새 거래 줄을 동시에 강조하는 장면",
        motionNotes: "새 거래 줄이 한 노드에서 다른 노드의 원장 사본으로 순서대로 복제된다",
        cameraNotes: "분산 원장 사본 사이를 낮게 이동하다 같은 기록 줄에서 천천히 멈춘다",
        kicker: "분산 원장",
        subtitle: "기록이 여러 사본에서 같은지 본다",
        evidenceRefs: ["B1", "B2"],
        delivery: delivery("hook"),
      },
      {
        layout: "compare",
        title: "블록은 기록 묶음이다",
        mark: "블록",
        caption: "검증할 단위를 먼저 만든다",
        claim: "블록은 거래 기록을 묶어 해시와 검증 절차로 넘기는 단위다.",
        speech:
          "흩어진 거래만 있으면 어떤 기록을 비교할지 기준이 흐립니다. 블록은 거래를 하나의 묶음으로 만들고, 그 묶음이 다음 해시와 검증의 기준이 됩니다.",
        visualPrompt: "개별 거래 메모가 블록 폴더로 모이고 블록 헤더와 해시 칸이 나타나는 블록체인 검증 장면",
        motionNotes: "거래 메모가 블록 안으로 들어가고 해시 칸이 짧게 켜진다",
        cameraNotes: "거래 메모에서 블록 헤더로 가까이 들어간 뒤 해시 칸을 따라 이동한다",
        panels: [
          { title: "거래 조각", lines: ["사본 비교가 어려움", "검증 기준이 약함"], tone: "muted" },
          { title: "블록 묶음", lines: ["해시 기준 생성", "노드 검증 가능"], tone: "hot" },
        ],
        evidenceRefs: ["B1", "B2"],
        delivery: delivery("context"),
      },
      {
        layout: "flow",
        title: "해시와 노드가 불일치를 드러낸다",
        mark: "해시",
        caption: "바뀐 기록은 연결에서 티가 난다",
        claim: "해시와 노드 사본 비교는 과거 기록 변경으로 생기는 불일치를 드러낸다.",
        speech:
          "해시는 블록 내용을 짧은 지문처럼 남깁니다. 예전 블록을 바꾸면 해시가 바뀌고, 뒤에 이어진 블록과 다른 노드의 사본이 서로 맞지 않게 됩니다.",
        visualPrompt: "블록 해시 지문이 다음 블록으로 이어지고 한 노드의 수정된 사본만 붉게 어긋나는 장면",
        motionNotes: "해시 연결선이 순서대로 켜지다가 수정된 블록 뒤에서 흔들리며 끊긴다",
        cameraNotes: "해시 연결선을 따라 이동하다 불일치가 생긴 노드 사본을 정면으로 잡는다",
        nodes: ["거래", "블록", "해시", "노드 비교", "불일치"],
        activeNode: 3,
        evidenceRefs: ["B1", "B2"],
        delivery: delivery("evidence"),
      },
      {
        layout: "final",
        title: "합의는 기록을 고르는 절차다",
        mark: "합의",
        caption: "보안도 절차의 조건 안에서 판단한다",
        claim: "합의는 노드들이 받아들일 기록을 선택하는 절차이며 보안 한계도 그 조건 안에서 이해해야 한다.",
        speech:
          "정리하면 블록체인은 분산 원장, 블록, 해시, 노드, 합의가 이어지는 검증 절차입니다. 신뢰는 말로 생기지 않고, 같은 기록을 고르는 조건에서 만들어집니다.",
        visualPrompt: "분산 원장에서 블록 해시 노드 합의로 이어지는 검증 경로가 차례대로 켜지는 장면",
        motionNotes: "검증 경로가 원장부터 합의 지점까지 한 단계씩 켜지고 보안 한계 표시에서 멈춘다",
        cameraNotes: "노드 묶음에서 합의 지점으로 천천히 들어간 뒤 전체 경로를 다시 보여준다",
        route: ["분산 원장", "블록", "해시", "노드", "합의"],
        stamp: "검증 절차",
        evidenceRefs: ["B1", "B2"],
        delivery: delivery("conclusion"),
      },
      {
        layout: "sources",
        title: "검증 출처",
        mark: "출처",
        caption: "원문과 공식 문서를 마지막에 확인한다",
        claim: "출처 목록은 공개 전 사람이 다시 확인해야 한다.",
        speech:
          "출처는 비트코인 원문과 이더리움 공식 문서입니다. 공개 전에는 장면의 주장과 자막이 이 자료 범위를 넘지 않는지 다시 확인해야 합니다.",
        sources: [],
        delivery: delivery("sources"),
      },
    ],
  },
  {
    topic: "수면과 생체시계가 집중력에 미치는 영향",
    notes: "수면 부족, 생체시계, 멜라토닌, 빛 노출, 기억 정리, 집중력 저하를 과장 없이 설명한다.",
    sources: [
      source(
        "S1",
        "Sleep Deprivation and Deficiency",
        "nhlbi.nih.gov",
        "https://www.nhlbi.nih.gov/health/sleep-deprivation",
        "NIH material explains sleep deficiency, attention, memory, learning, and health effects.",
      ),
      source(
        "S2",
        "Circadian Rhythms",
        "nigms.nih.gov",
        "https://www.nigms.nih.gov/education/fact-sheets/Pages/circadian-rhythms.aspx",
        "NIGMS explains circadian rhythms, light exposure, melatonin, sleep timing, and the body clock.",
      ),
    ],
    terms: ["수면", "생체시계", "멜라토닌", "빛", "기억", "집중력"],
    scenes: [
      {
        layout: "hero",
        title: "집중력은 밤에 시작된다",
        mark: "수면",
        caption: "낮의 집중력은 전날 밤의 회복과 연결된다",
        claim: "수면 부족은 집중력과 기억 정리에 영향을 준다.",
        speech:
          "집중력이 떨어지는 순간을 낮의 의지 문제로만 보면 핵심을 놓칩니다. 수면 부족은 주의와 기억 정리에 영향을 주고, 그 결과가 다음 날 집중력으로 나타납니다.",
        visualPrompt: "수면 단계 그래프와 다음 날 책상 위 집중력 게이지가 연결되는 과학 다큐 장면",
        motionNotes: "밤 시간대 수면 단계가 지나간 뒤 낮의 집중력 게이지가 천천히 내려간다",
        cameraNotes: "어두운 침실의 수면 그래프에서 아침 책상 위 메모와 눈 움직임으로 부드럽게 전환한다",
        kicker: "수면",
        subtitle: "낮의 집중력은 밤의 회복에서 시작된다",
        evidenceRefs: ["S1", "S2"],
        delivery: delivery("hook"),
      },
      {
        layout: "compare",
        title: "생체시계는 빛을 읽는다",
        mark: "빛",
        caption: "빛 노출은 잠드는 시간을 흔든다",
        claim: "빛 노출과 생체시계는 멜라토닌과 수면 타이밍에 영향을 준다.",
        speech:
          "몸은 시간을 시계 숫자로만 읽지 않습니다. 빛 노출이 생체시계에 들어오면 멜라토닌과 잠드는 시간이 함께 흔들릴 수 있습니다.",
        visualPrompt: "저녁 스마트폰 빛과 생체시계 다이얼, 멜라토닌 곡선이 함께 보이는 수면 과학 장면",
        motionNotes: "푸른 빛이 생체시계 다이얼에 닿자 멜라토닌 곡선이 뒤로 밀린다",
        cameraNotes: "스마트폰 화면에서 눈, 생체시계 다이얼, 멜라토닌 곡선 순서로 이동한다",
        panels: [
          { title: "일정한 빛", lines: ["리듬 예측 가능", "잠드는 신호 안정"], tone: "muted" },
          { title: "늦은 강한 빛", lines: ["리듬 지연", "졸림 신호 약화"], tone: "hot" },
        ],
        evidenceRefs: ["S2"],
        delivery: delivery("context"),
      },
      {
        layout: "flow",
        title: "기억은 잠자는 동안 정리된다",
        mark: "기억",
        caption: "회복이 부족하면 다음 날 정보 처리도 흐려진다",
        claim: "수면은 학습과 기억 정리에 연결되고 부족하면 주의가 약해질 수 있다.",
        speech:
          "자는 동안 뇌는 하루의 정보를 조용히 정리합니다. 충분히 쉬지 못하면 새 정보를 붙잡는 힘과 오래 집중하는 힘이 함께 약해질 수 있습니다.",
        visualPrompt: "낮에 적은 학습 카드가 밤의 수면 단계 속에서 정리되고 아침 책상 위로 이동하는 장면",
        motionNotes: "학습 카드가 수면 단계별 선반에 정리된 뒤 아침 노트 위로 차분히 놓인다",
        cameraNotes: "기억 카드 가까이에서 시작해 수면 단계 전체를 보여주고 마지막에 아침 노트로 이동한다",
        nodes: ["학습", "수면", "기억 정리", "아침 주의", "집중 유지"],
        activeNode: 2,
        evidenceRefs: ["S1"],
        delivery: delivery("evidence"),
      },
      {
        layout: "final",
        title: "집중력 관리는 리듬 관리다",
        mark: "리듬",
        caption: "수면, 빛, 시간표를 함께 본다",
        claim: "집중력을 관리하려면 수면 시간, 빛 노출, 생체시계 리듬을 함께 봐야 한다.",
        speech:
          "결론은 단순합니다. 집중력은 의지만의 문제가 아니라 수면, 빛, 생체시계가 같이 만든 결과입니다. 밤의 리듬을 정돈해야 낮의 집중력도 안정됩니다.",
        visualPrompt: "수면 시간표, 빛 노출 창, 생체시계 다이얼, 집중력 그래프가 하나의 루틴 보드로 정렬되는 장면",
        motionNotes: "수면 시간표와 빛 노출 창이 맞물리자 집중력 그래프가 부드럽게 안정된다",
        cameraNotes: "루틴 보드의 세 요소를 차례로 훑고 마지막에 안정된 집중력 그래프를 잡는다",
        route: ["수면", "빛", "생체시계", "기억", "집중력"],
        stamp: "리듬 관리",
        evidenceRefs: ["S1", "S2"],
        delivery: delivery("conclusion"),
      },
      {
        layout: "sources",
        title: "검증 출처",
        mark: "출처",
        caption: "NIH 계열 자료를 마지막에 확인한다",
        claim: "출처 목록은 공개 전 사람이 다시 확인해야 한다.",
        speech:
          "출처는 NIH의 수면 부족 자료와 NIGMS의 생체시계 설명입니다. 공개 전에는 건강 관련 표현이 자료 범위를 넘지 않는지 확인해야 합니다.",
        sources: [],
        delivery: delivery("sources"),
      },
    ],
  },
  {
    topic: "EUV 반도체 공급망이 병목이 되는 이유",
    notes: "EUV 노광, 광원, 마스크, 포토레지스트, 장비 공급, 공정 병목, 고객 납기 리스크를 차분하게 설명한다.",
    sources: [
      source(
        "E1",
        "EUV lithography systems",
        "asml.com",
        "https://www.asml.com/en/products/euv-lithography-systems",
        "ASML describes EUV lithography systems, light source, optics, wafer patterning, and chip manufacturing.",
      ),
      source(
        "E2",
        "Semiconductor supply chains",
        "nist.gov",
        "https://www.nist.gov/semiconductors",
        "NIST discusses semiconductor manufacturing, supply chains, measurement, and manufacturing resilience.",
      ),
    ],
    terms: ["EUV", "노광", "광원", "마스크", "포토레지스트", "공급망", "병목"],
    scenes: [
      {
        layout: "hero",
        title: "EUV는 장비 하나가 아니다",
        mark: "EUV",
        caption: "노광 장비 뒤에는 긴 공급망이 있다",
        claim: "EUV 노광은 장비, 광원, 광학계, 소재, 공정 조건이 함께 맞아야 작동한다.",
        speech:
          "EUV를 한 대의 비싼 장비로만 보면 병목을 놓칩니다. 실제로는 광원, 광학계, 마스크, 포토레지스트, 공정 조건이 같은 시간표 안에서 맞아야 합니다.",
        visualPrompt: "EUV 노광 장비 내부의 광원, 반사 광학계, 마스크, 웨이퍼 경로가 레이어로 분해되는 장면",
        motionNotes: "EUV 장비가 층별로 열리며 광원에서 웨이퍼까지 빛 경로가 차례로 켜진다",
        cameraNotes: "장비 외형에서 내부 광원으로 들어가고 반사 광학계를 따라 웨이퍼까지 이동한다",
        kicker: "EUV 공급망",
        subtitle: "한 장비 안에 여러 병목이 겹친다",
        evidenceRefs: ["E1", "E2"],
        delivery: delivery("hook"),
      },
      {
        layout: "compare",
        title: "광원과 마스크가 속도를 정한다",
        mark: "노광",
        caption: "빛을 만드는 쪽과 패턴을 잡는 쪽이 동시에 어렵다",
        claim: "EUV 공정 병목은 광원, 마스크, 소재, 계측 조건이 함께 묶여 생긴다.",
        speech:
          "노광은 빛만 세게 쏘면 끝나는 일이 아닙니다. 광원이 안정되어야 하고, 마스크와 포토레지스트와 계측 조건이 맞아야 웨이퍼 위 패턴이 흔들리지 않습니다.",
        visualPrompt: "EUV 광원 안정성 패널과 마스크 결함 검사 패널이 웨이퍼 패턴 품질로 합쳐지는 장면",
        motionNotes: "광원 파형과 마스크 검사선이 동시에 움직이다 웨이퍼 패턴 품질 표시로 모인다",
        cameraNotes: "광원 패널에서 마스크 검사 화면으로 이동한 뒤 웨이퍼 패턴 단면을 보여준다",
        panels: [
          { title: "광원", lines: ["출력 안정", "장비 가동률"], tone: "hot" },
          { title: "마스크와 소재", lines: ["결함 관리", "패턴 정확도"], tone: "muted" },
        ],
        evidenceRefs: ["E1"],
        delivery: delivery("context"),
      },
      {
        layout: "flow",
        title: "공급망 병목은 단계마다 생긴다",
        mark: "병목",
        caption: "한 단계가 늦어지면 전체 납기가 흔들린다",
        claim: "EUV 공급망은 장비 공급, 소재 준비, 공정 검증, 고객 납기가 연결된 병목 구조다.",
        speech:
          "한 부품만 늦어져도 장비 납기와 공정 검증이 함께 밀릴 수 있습니다. 그래서 EUV 병목은 한 회사 문제가 아니라 공급망 전체의 시간 문제로 나타납니다.",
        visualPrompt:
          "EUV 장비 공급, 포토레지스트, 마스크 검사, 웨이퍼 공정, 고객 납기가 하나의 병목 파이프라인으로 이어지는 장면",
        motionNotes: "EUV 공급망 파이프라인의 한 병목 지점이 좁아지자 뒤 단계의 일정 막대가 순서대로 밀린다",
        cameraNotes: "공급망 파이프라인 전체를 위에서 본 뒤 좁아진 병목 지점으로 가까이 들어간다",
        nodes: ["장비 공급", "소재 준비", "마스크 검사", "공정 검증", "고객 납기"],
        activeNode: 3,
        evidenceRefs: ["E1", "E2"],
        delivery: delivery("evidence"),
      },
      {
        layout: "final",
        title: "병목은 기술과 운영이 겹친 결과다",
        mark: "운영",
        caption: "장비, 소재, 검증, 납기를 함께 봐야 한다",
        claim: "EUV 병목은 기술 난도와 공급망 운영 리스크가 겹친 결과다.",
        speech:
          "결론적으로 EUV 공급망은 기술 난도와 운영 리스크가 한 지점에 쌓인 구조입니다. 장비만 봐서는 부족하고, 광원부터 소재와 검증과 납기까지 함께 봐야 합니다.",
        visualPrompt: "EUV 광원, 마스크, 포토레지스트, 공정 검증, 납기 리스크가 하나의 리스크 맵으로 정렬되는 장면",
        motionNotes: "각 리스크 카드가 병목 지점 주변으로 모이고 마지막에 공급망 전체 경로가 밝아진다",
        cameraNotes: "리스크 카드들을 천천히 훑은 뒤 전체 EUV 공급망 지도로 빠져나온다",
        route: ["광원", "마스크", "포토레지스트", "공정 검증", "납기"],
        stamp: "공급망 병목",
        evidenceRefs: ["E1", "E2"],
        delivery: delivery("conclusion"),
      },
      {
        layout: "sources",
        title: "검증 출처",
        mark: "출처",
        caption: "장비사와 공공기관 자료를 마지막에 확인한다",
        claim: "출처 목록은 공개 전 사람이 다시 확인해야 한다.",
        speech:
          "출처는 ASML의 EUV 장비 설명과 NIST의 반도체 공급망 자료입니다. 공개 전에는 특정 회사나 납기 주장을 과장하지 않았는지 확인해야 합니다.",
        sources: [],
        delivery: delivery("sources"),
      },
    ],
  },
];

function buildManifest(fixture) {
  return normalizeManifest(
    {
      title: `${fixture.topic} 다큐 설명`,
      subtitle: fixture.notes,
      scenes: fixture.scenes,
      uploadMetadata: {
        title: `${fixture.topic} | AI documentary explainer`,
        description: `${fixture.notes}\n\nSources:\n${fixture.sources
          .map((item) => `${item.title}: ${item.url}`)
          .join("\n")}`,
        tags: fixture.terms.slice(0, 8),
        categoryId: "27",
        defaultLanguage: "ko",
        privacyStatus: "private",
        madeForKids: false,
      },
    },
    fixture.topic,
    fixture.scenes.length,
    "documentary",
    {
      required: true,
      query: fixture.topic,
      notes: fixture.notes,
      sources: fixture.sources,
    },
    fixture.scenes.length * 4,
    "youtube-shorts",
  );
}

function norm(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9가-힣]+/g, "");
}

function topicHitRatio(manifest, fixture) {
  const text = norm(
    manifest.scenes
      .filter((scene) => scene.layout !== "sources")
      .map((scene) => `${scene.title} ${scene.caption} ${scene.speech} ${scene.visualPrompt}`)
      .join(" "),
  );
  const hits = fixture.terms.filter((term) => text.includes(norm(term)));
  return { hits, ratio: hits.length / fixture.terms.length };
}

function visualFingerprints(manifest) {
  return manifest.scenes
    .filter((scene) => scene.layout !== "sources")
    .map((scene) =>
      norm(`${scene.layout}|${scene.title}|${scene.visualPrompt}|${scene.motionNotes}|${scene.cameraNotes}`),
    )
    .filter((value) => value.length > 20);
}

function openingFingerprint(scene) {
  return norm(String(scene.speech || "").split(/[.!?。！？\n]/)[0] || scene.speech).slice(0, 42);
}

const manifests = fixtures.map(buildManifest);

for (const [index, manifest] of manifests.entries()) {
  const fixture = fixtures[index];
  const quality = scoreManifest(manifest, {
    required: true,
    query: fixture.topic,
    notes: fixture.notes,
    sources: fixture.sources,
  });
  assert.equal(quality.passed, true, `${fixture.topic} should pass quality gates: ${quality.issues.join(" | ")}`);
  assert.equal(
    manifest.productionReadiness.status,
    "ready-after-render",
    `${fixture.topic} should be ready for browser render proof, got ${manifest.productionReadiness.status}`,
  );
  const hits = topicHitRatio(manifest, fixture);
  assert.equal(hits.ratio >= 0.75, true, `${fixture.topic} topic terms too weak: ${hits.hits.join(", ")}`);
  const coverage = topicCoverageSummary(manifest.scenes, fixture.topic, fixture.notes, fixture.sources);
  assert.equal(coverage.ratio >= 0.7, true, `${fixture.topic} coverage gate too weak`);
  const openings = manifest.scenes.filter((scene) => scene.layout !== "sources").map(openingFingerprint);
  assert.equal(new Set(openings).size, openings.length, `${fixture.topic} repeats narration openings`);
}

const ownerByVisual = new Map();
for (const [index, manifest] of manifests.entries()) {
  for (const fingerprint of visualFingerprints(manifest)) {
    const previous = ownerByVisual.get(fingerprint);
    assert.equal(
      previous,
      undefined,
      `visual fingerprint reused across topics: ${fixtures[previous]?.topic} and ${fixtures[index].topic}`,
    );
    ownerByVisual.set(fingerprint, index);
  }
}

const repeatedDeck = buildManifest({
  ...fixtures[1],
  scenes: fixtures[1].scenes.map((scene, index) =>
    scene.layout === "sources"
      ? scene
      : {
          ...scene,
          title: index === 0 ? "핵심 요약" : "다음 핵심 요약",
          caption: "중요한 내용을 한 장으로 정리한다",
          claim: "이 장면은 핵심을 요약한다.",
          speech: "이 장면은 중요한 핵심을 설명합니다. 그래서 다음 장면에서도 같은 방식으로 핵심을 다시 정리합니다.",
          visualPrompt: "깔끔한 다큐멘터리 슬라이드 카드와 추상적인 배경 그래픽",
          motionNotes: "슬라이드 카드가 부드럽게 나타난다",
          cameraNotes: "정적인 화면에서 천천히 확대한다",
        },
  ),
});
const repeatedDeckScore = scoreManifest(repeatedDeck, {
  required: true,
  query: fixtures[1].topic,
  notes: fixtures[1].notes,
  sources: fixtures[1].sources,
});
assert.equal(repeatedDeckScore.passed, false, "generic repeated deck visuals must fail");
assert.equal(
  repeatedDeckScore.visualQuality.genericVisualFields.length > 0 ||
    repeatedDeckScore.visualQuality.duplicateVisualValues.length > 0,
  true,
  "generic repeated deck failure must include visual-quality evidence",
);

const renamedSamePptVisuals = buildManifest({
  ...fixtures[0],
  scenes: fixtures[0].scenes.map((scene) =>
    scene.layout === "sources"
      ? scene
      : {
          ...scene,
          visualPrompt: "PPT 슬라이드 카드 위에 추상적인 배경 그래픽을 얹은 장면",
          motionNotes: "카드가 부드럽게 나타난다",
          cameraNotes: "정적인 화면에서 천천히 확대한다",
        },
  ),
});
const renamedSamePptScore = scoreManifest(renamedSamePptVisuals, {
  required: true,
  query: fixtures[0].topic,
  notes: fixtures[0].notes,
  sources: fixtures[0].sources,
});
assert.equal(renamedSamePptScore.passed, false, "renamed PPT-style repeated visuals must fail");
assert.equal(
  renamedSamePptScore.visualQuality.genericVisualFields.length > 0,
  true,
  "renamed PPT-style repeated visuals must be rejected as generic visual direction",
);

const mismatchedTopic = normalizeManifest(
  {
    title: "수면과 생체시계 설명",
    scenes: fixtures[0].scenes,
    uploadMetadata: {
      title: "수면과 생체시계 설명",
      description: `수면과 생체시계를 설명한다.\n\nSources:\n${fixtures[1].sources.map((item) => item.url).join("\n")}`,
      tags: ["수면", "생체시계", "집중력"],
      categoryId: "27",
      defaultLanguage: "ko",
      privacyStatus: "private",
    },
  },
  fixtures[1].topic,
  fixtures[0].scenes.length,
  "documentary",
  {
    required: true,
    query: fixtures[1].topic,
    notes: fixtures[1].notes,
    sources: fixtures[1].sources,
  },
  fixtures[0].scenes.length * 4,
  "youtube-shorts",
);
assert.equal(
  scoreManifest(mismatchedTopic, {
    required: true,
    query: fixtures[1].topic,
    notes: fixtures[1].notes,
    sources: fixtures[1].sources,
  }).passed,
  false,
  "topic-mismatched scenes must fail instead of becoming a plausible generic video",
);

console.log(
  JSON.stringify(
    {
      ok: true,
      topics: fixtures.map((fixture) => fixture.topic),
      evaluatedManifests: manifests.length,
      crossTopicVisualFingerprints: ownerByVisual.size,
      rejectedCases: ["generic repeated deck visuals", "renamed PPT-style repeated visuals", "topic-mismatched scenes"],
      note: "Topic generalization eval passed: different topics need different narration, visual direction, source grounding, and readiness evidence.",
    },
    null,
    2,
  ),
);
