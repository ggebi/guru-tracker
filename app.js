/* =========================================================
   GURU 13F — app.js
   data/portfolios.json 하나로 모든 화면을 그린다.
   ========================================================= */
(() => {
  "use strict";

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const ACTION = {
    NEW: { label: "신규", tag: "tag-new", dot: "#10b981" },
    ADD: { label: "추가", tag: "tag-add", dot: "#38bdf8" },
    HOLD: { label: "유지", tag: "tag-hold", dot: "#64748b" },
    REDUCE: { label: "축소", tag: "tag-reduce", dot: "#f59e0b" },
    SOLD: { label: "전량매도", tag: "tag-sold", dot: "#f43f5e" },
  };
  const TABS = [
    { key: "ALL", label: "전체 보유" },
    { key: "NEW", label: "신규 매수" },
    { key: "ADD", label: "비중 확대" },
    { key: "REDUCE", label: "비중 축소" },
    { key: "SOLD", label: "전량 매도" },
  ];
  /* 매매 강도 — 같은 거장이 여러 클래스로 나눠 담았을 때 대표 액션을 고르는 기준 */
  const ACTION_RANK = { NEW: 4, ADD: 3, HOLD: 2, REDUCE: 1, SOLD: 0 };
  /* 역추적 화면에서는 배지를 더 풀어 쓴다 */
  const REV_ACTION = { NEW: "신규 매수", ADD: "비중 확대", HOLD: "유지", REDUCE: "비중 축소", SOLD: "전량 매도" };
  /* 핵심 포지션 기준: 거장 포트폴리오의 0.3% 이상.
     브리지워터처럼 수백 개 초소형 포지션을 들고 있는 경우 0.01% 리밸런싱이
     핵심 매매와 똑같이 1표로 잡히는 노이즈를 걸러낸다. */
  const CORE_PCT = 0.3;
  const DONUT_COLORS = [
    "#4f9cf9", "#a78bfa", "#10b981", "#f59e0b", "#38bdf8",
    "#e8b44a", "#f472b6", "#34d399", "#818cf8", "#fb923c", "#64748b",
  ];

  /* 거장 투자 스타일 — 필터 칩·카드 배지·비교 셀렉트 그룹에 함께 쓴다.
     16명 확장(국민연금·PIF·알티미터·코투·ARK·르네상스)에 맞춰
     국부·연기금과 퀀트·행동주의 축을 더했다. 모든 거장은 한 스타일에 속한다. */
  const STYLES = [
    { key: "value", label: "가치·장기", cls: "sb-value", slugs: ["buffett", "klarman", "lilu", "smith", "hohn"] },
    { key: "growth", label: "테크·성장", cls: "sb-growth", slugs: ["coleman", "altimeter", "coatue", "ark"] },
    { key: "macro", label: "매크로·멀티", cls: "sb-macro", slugs: ["dalio", "druckenmiller", "tepper"] },
    { key: "sovereign", label: "국부·연기금", cls: "sb-sovereign", slugs: ["nps", "pif"] },
    { key: "quant", label: "퀀트·행동주의", cls: "sb-quant", slugs: ["rentech", "ackman"] },
  ];
  const styleOf = (slug) => STYLES.find((s) => s.slugs.includes(slug)) || null;

  /* 관심종목은 브라우저 localStorage에만 저장한다(개인 보유 정보 없음) */
  const WATCH_KEY = "guru13f_watchlist_v1";
  const DEFAULT_WATCH = ["NVDA", "GOOGL", "SNDK", "TSLA", "AAPL"];
  /* 관심종목 요약 바 접힘 여부도 브라우저에만 저장한다 */
  const BRIEF_KEY = "guru13f_brief_open_v1";

  /* 포트폴리오 집중도 유형 — 상위 5종목이 차지하는 비중(TOP5%)으로 가른다.
     같은 '매수'라도 초집중형 거장의 한 종목과 초분산형 거장의 한 종목은 무게가 다르다. */
  const CONC_CLASSES = [
    { key: "ultra", label: "초집중형", cls: "cc-ultra", min: 65, hint: "상위 5종목에 65% 이상 — 소수 종목에 크게 겁니다" },
    { key: "focus", label: "집중형", cls: "cc-focus", min: 48, hint: "상위 5종목에 48~65% — 핵심 종목 중심" },
    { key: "spread", label: "분산형", cls: "cc-spread", min: 30, hint: "상위 5종목에 30~48% — 여러 종목에 나눠 담음" },
    { key: "wide", label: "초분산형", cls: "cc-wide", min: -1, hint: "상위 5종목이 30% 미만 — 수십~수백 종목 초소형" },
  ];

  /* 종목 역추적 검색 바의 주요 종목 칩 (데이터에 있는 것만 그린다) */
  const QUICK_TICKERS = ["NVDA", "GOOGL", "AAPL", "MSFT", "AMZN", "TSLA", "META", "AVGO"];

  const state = {
    data: null,
    gurusBySlug: new Map(),
    stocks: [],
    stockByKey: new Map(),
    searchIndex: [],
    resultsBox: null,
    filter: "ALL",
    sort: "weight",
    drawerSlug: null,
    stockKey: null,
    minHolders: 2,
    shown: 24,
    activeResult: -1,
    results: [],
    watchlist: [],
    guruStyle: "all",
    compareA: "druckenmiller",
    compareB: "dalio",
    coreOnly: true,      // 컨센서스: 핵심 비중(≥0.3%)만 집계 (기본 ON)
    drawerCore: false,   // 거장 드로어: 소형 포지션 접기 (기본 OFF)
    drawerShown: 80,     // 거장 드로어: 한 번에 그리는 포지션 수 (수천 종목 펀드 대비)
    stocksOpen: false,   // 하단 종목 크로스체크 펼침 여부
    agg: [],             // 거장×종목 4분기 시계열(같은 종목 복수 클래스 합산)
    stockSort: "holders",
    conflictOpen: false, // 엇갈린 시선: 전체 펼침
    streakOpen: false,   // 연속 매집 레이더: 전체 펼침
    streakMin: 2,        // 연속 매집 최소 분기
    aggByKey: new Map(), // 종목 키 → 거장별 시계열 행 (연속 매집 계산용)
    briefOpen: true,     // 관심종목 요약 바 펼침
  };

  /* ---------------- 포맷 ---------------- */
  const nf0 = new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 0 });

  function fmtUsd(v, dash = "—") {
    if (v == null || !isFinite(v)) return dash;
    const a = Math.abs(v);
    if (a >= 1e12) return `$${(v / 1e12).toFixed(2)}T`;
    if (a >= 1e9) return `$${(v / 1e9).toFixed(a >= 1e10 ? 1 : 2)}B`;
    if (a >= 1e6) return `$${(v / 1e6).toFixed(a >= 1e8 ? 0 : 1)}M`;
    if (a >= 1e3) return `$${(v / 1e3).toFixed(0)}K`;
    return `$${nf0.format(v)}`;
  }
  const fmtShares = (v) => (v == null || !v ? "—" : nf0.format(Math.round(v)));
  function fmtPct(v, withSign = true) {
    if (v == null || !isFinite(v)) return "—";
    const s = withSign && v > 0 ? "+" : "";
    return `${s}${v.toFixed(Math.abs(v) >= 100 ? 0 : 1)}%`;
  }
  const esc = (s) =>
    String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    }[c]));

  function weightLabel(w) {
    if (!w) return "—";
    return w >= 10 ? `${w.toFixed(1)}%` : w >= 1 ? `${w.toFixed(2)}%` : `${w.toFixed(2)}%`;
  }
  function chgClass(v) {
    if (v == null || !isFinite(v) || Math.abs(v) < 0.05) return "flat";
    return v > 0 ? "up" : "down";
  }
  const initials = (name) => {
    const v = (name || "").trim();
    if (!v) return "?";
    return /[가-힣]/.test(v) ? v.slice(0, 1) : v.slice(0, 2).toUpperCase();
  };
  const displayName = (row) => row.name_ko || row.name;
  const subName = (row) =>
    row.name_ko ? row.name : (row.put_call ? `${row.put_call} 옵션` : "");

  /* ---------------- 데이터 ----------------
     data/portfolios.json 은 gurus[].holdings 를 단일 진실 원천으로 둔다.
     종목 관점(보유 거장·4분기 합산·거장별 시계열)은 여기서 1회 만들어
     중복 저장을 없앤다 (파일 1.43MB → 약 0.79MB).
     holdings.series 의 네 값은 그 거장의 quarterly_history 순서(오래된 → 최신)다. */
  async function load() {
    const res = await fetch("./data/portfolios.json", { cache: "no-cache" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    state.data = data;
    data.gurus.forEach((g) => state.gurusBySlug.set(g.slug, g));
    buildStockIndex(data);
    buildAnalytics();
    state.searchIndex = state.stocks.map((s) => ({
      key: s.key,
      ticker: (s.ticker || "").toUpperCase(),
      cusip: (s.cusip || "").toUpperCase(),
      option: !!s.put_call,
      name: s.name || "",
      nameKo: s.name_ko || "",
      holders: s.holder_count || 0,
      value: s.total_value || 0,
    }));
    return data;
  }

  function buildStockIndex(data) {
    const alias = data.meta.cusip_alias || {};
    const dates = (data.meta.quarterly_totals || []).map((q) => q.report_date);
    const qIndex = new Map(); // slug → (report_date → quarterly_history 인덱스)
    data.gurus.forEach((g) => {
      const m = new Map();
      (g.quarterly_history || []).forEach((q, i) => m.set(q.report_date, i));
      qIndex.set(g.slug, m);
    });

    const buckets = new Map(); // 종목 키 → { key, bySlug }
    data.gurus.forEach((g) => {
      const gi = qIndex.get(g.slug) || new Map();
      (g.holdings || []).forEach((h) => {
        const cusip = alias[h.cusip] || h.cusip;
        const key = cusip + (h.put_call ? `|${h.put_call}` : "");
        let b = buckets.get(key);
        if (!b) buckets.set(key, (b = { key, bySlug: new Map() }));
        let r = b.bySlug.get(g.slug);
        if (!r) {
          r = {
            slug: g.slug,
            guru: g.name_ko,
            guru_en: g.name_en,
            value: 0,
            weight: 0,
            shares: 0,
            prev_value: 0,
            prev_weight: 0,
            prev_shares: 0,
            action: "SOLD",
            change_pct: null,
            series: {
              shares: dates.map(() => 0),
              value: dates.map(() => 0),
              weight: dates.map(() => 0),
            },
          };
          b.bySlug.set(g.slug, r);
        }
        const rank = ACTION_RANK[h.action] == null ? 0 : ACTION_RANK[h.action];
        if (rank > (ACTION_RANK[r.action] == null ? 0 : ACTION_RANK[r.action])) {
          r.action = h.action;
          r.change_pct = h.change_pct;
        }
        r.value += h.value || 0;
        r.weight += h.weight || 0;
        r.shares += h.shares || 0;
        r.prev_value += h.prev_value || 0;
        r.prev_weight += h.prev_weight || 0;
        r.prev_shares += h.prev_shares || 0;
        const ser = h.series || {};
        dates.forEach((d, j) => {
          const k = gi.get(d);
          if (k == null) return;
          r.series.shares[j] += (ser.shares && ser.shares[k]) || 0;
          r.series.value[j] += (ser.value && ser.value[k]) || 0;
          r.series.weight[j] += (ser.weight && ser.weight[k]) || 0;
        });
      });
    });

    const byKey = new Map();
    buckets.forEach((b, key) => {
      const all = Array.from(b.bySlug.values());
      const holders = all.filter((r) => r.action !== "SOLD").sort((x, y) => y.value - x.value);
      const soldBy = all.filter((r) => r.action === "SOLD").sort((x, y) => y.prev_value - x.prev_value);
      const histHolders = all
        .map((r) => ({
          slug: r.slug,
          shares: r.series.shares,
          value: r.series.value,
          weight: r.series.weight.map((v) => Math.round(v * 100) / 100),
        }))
        .sort(
          (x, y) =>
            y.value[y.value.length - 1] - x.value[x.value.length - 1] ||
            y.shares[y.shares.length - 1] - x.shares[x.shares.length - 1]
        );
      const holderCounts = dates.map(
        (_, j) => histHolders.filter((r) => (r.shares[j] || 0) > 0).length
      );
      const totalValues = dates.map((_, j) =>
        Math.round(
          histHolders.reduce((a, r) => a + ((r.shares[j] || 0) > 0 ? r.value[j] || 0 : 0), 0)
        )
      );
      /* 비중(%p) 정렬용: 거장별 (최신 비중 - 직전 비중)을 합산·최대 변동으로 요약 */
      const moves = all.map((r) => ({ r, d: (r.weight || 0) - (r.prev_weight || 0) }));
      const upSum = moves.filter((m) => m.d > 0).reduce((a, m) => a + m.d, 0);
      const downSum = moves.filter((m) => m.d < 0).reduce((a, m) => a + m.d, 0);
      const mover = moves
        .slice()
        .sort((a, b) => Math.abs(b.d) - Math.abs(a.d))[0] || null;
      byKey.set(key, {
        holders,
        sold_by: soldBy,
        holder_count: holders.length,
        total_value: holders.reduce((a, r) => a + (r.value || 0), 0),
        weight_up: upSum,
        weight_down: downSum,
        mover: mover ? { slug: mover.r.slug, guru: mover.r.guru, delta: mover.d, weight: mover.r.weight, prev_weight: mover.r.prev_weight } : null,
        history: { holder_counts: holderCounts, total_values: totalValues, holders: histHolders },
      });
    });

    state.stocks = (data.stocks || []).map((meta) => {
      const b = byKey.get(meta.key);
      return {
        ...meta,
        holders: b ? b.holders : [],
        sold_by: b ? b.sold_by : [],
        holder_count: b ? b.holder_count : 0,
        total_value: b ? b.total_value : 0,
        weight_up: b ? b.weight_up : 0,
        weight_down: b ? b.weight_down : 0,
        mover: b ? b.mover : null,
        history: b ? b.history : { holder_counts: [], total_values: [], holders: [] },
      };
    });
    state.stocks.sort(
      (a, b) => b.holder_count - a.holder_count || b.total_value - a.total_value
    );
    state.stockByKey.clear();
    state.stocks.forEach((s) => state.stockByKey.set(s.key, s));
  }

  /* ---------------- 분석 뷰용 시계열 · 비중 변화 ----------------
     gurus[].holdings 는 한 거장이 같은 종목을 여러 클래스로 나눠 담을 수 있어
     (예: 알파벳 A/C) CUSIP alias 기준으로 한 줄로 합산한 4분기 시계열을 만든다.
     비중(weight)은 각 거장 운용자산 대비 비율이라 AUM 체급과 무관하게 비교된다. */
  function buildAnalytics() {
    const alias = state.data.meta.cusip_alias || {};
    const rows = [];
    state.data.gurus.forEach((g) => {
      const byKey = new Map();
      (g.holdings || []).forEach((h) => {
        const cusip = alias[h.cusip] || h.cusip;
        const key = cusip + (h.put_call ? `|${h.put_call}` : "");
        let r = byKey.get(key);
        if (!r) {
          const s = h.series || {};
          r = {
            key,
            slug: g.slug,
            guru: g.name_ko,
            fund: g.fund_ko,
            name: h.name,
            name_ko: h.name_ko || "",
            ticker: h.ticker || "",
            put_call: h.put_call || null,
            weight: 0,
            prev_weight: 0,
            value: 0,
            prev_value: 0,
            shares: 0,
            prev_shares: 0,
            action: null,
            series: {
              shares: (s.shares || []).map(() => 0),
              value: (s.value || []).map(() => 0),
              weight: (s.weight || []).map(() => 0),
            },
          };
          byKey.set(key, r);
        }
        r.weight += h.weight || 0;
        r.prev_weight += h.prev_weight || 0;
        r.value += h.value || 0;
        r.prev_value += h.prev_value || 0;
        r.shares += h.shares || 0;
        r.prev_shares += h.prev_shares || 0;
        if (!r.name_ko && h.name_ko) r.name_ko = h.name_ko;
        if (!r.ticker && h.ticker) r.ticker = h.ticker;
        const rank = ACTION_RANK[h.action] == null ? -1 : ACTION_RANK[h.action];
        const cur = r.action == null || ACTION_RANK[r.action] == null ? -1 : ACTION_RANK[r.action];
        if (rank > cur) r.action = h.action;
        const s = h.series || {};
        ["shares", "value", "weight"].forEach((f) => {
          (s[f] || []).forEach((v, i) => {
            if (i < r.series[f].length) r.series[f][i] += v || 0;
          });
        });
      });
      rows.push(...byKey.values());
    });
    state.agg = rows;
    state.aggByKey = new Map();
    rows.forEach((r) => {
      let list = state.aggByKey.get(r.key);
      if (!list) state.aggByKey.set(r.key, (list = []));
      list.push(r);
    });
  }

  /* ---------------- 집중도 · 스타일 ----------------
     TOP5 집중도는 각 거장 운용자산 안에서 가장 큰 5종목이 차지하는 비중이다.
     달리오(974종목)처럼 초분산형이면 한 종목의 매수 신호도 작게 읽어야 한다. */
  const concCache = new Map();
  function concentrationOf(g) {
    if (!g) return null;
    if (concCache.has(g.slug)) return concCache.get(g.slug);
    const ws = g.holdings
      .filter((h) => h.action !== "SOLD")
      .map((h) => Math.max(0, h.weight || 0))
      .sort((a, b) => b - a);
    const sumTop = (n) => ws.slice(0, n).reduce((a, b) => a + b, 0);
    const top5 = sumTop(5);
    const cls = CONC_CLASSES.find((c) => top5 >= c.min) || CONC_CLASSES[CONC_CLASSES.length - 1];
    const out = {
      top1: sumTop(1),
      top3: sumTop(3),
      top5,
      top10: sumTop(10),
      count: ws.length,
      cls,
    };
    concCache.set(g.slug, out);
    return out;
  }

  const concRankMap = () => {
    if (!state.data) return new Map();
    const list = state.data.gurus
      .map((g) => ({ slug: g.slug, top5: concentrationOf(g).top5 }))
      .sort((a, b) => b.top5 - a.top5 || a.slug.localeCompare(b.slug));
    return new Map(list.map((x, i) => [x.slug, i + 1]));
  };

  const concBadge = (c, extra = "") =>
    c
      ? `<span class="conc-badge ${c.cls.cls}${extra ? ` ${extra}` : ""}" title="${esc(c.cls.hint)}">${esc(
          c.cls.label
        )}</span>`
      : "";
  const concMeter = (c) =>
    `<span class="conc-meter" aria-hidden="true"><i style="width:${Math.max(
      2,
      Math.min(100, c ? c.top5 : 0)
    ).toFixed(1)}%"></i></span>`;

  const maxWeight = (r) => Math.max(r.weight || 0, r.prev_weight || 0);
  const aggName = (r) => r.name_ko || r.name || "";
  /* 비중 0은 '데이터 없음'이 아니라 '그 분기엔 없던 포지션'이라 0%로 보여준다 */
  const wLabel = (w) => (w > 0 ? weightLabel(w) : "0%");
  function fmtPp(v) {
    if (v == null || !isFinite(v)) return "—";
    const n = Math.abs(v) < 0.05 ? 0 : v;
    return `${n > 0 ? "+" : n < 0 ? "-" : ""}${Math.abs(n).toFixed(1)}%p`;
  }

  /* 4분기 주식수 시계열에서 최신 분기부터 거슬러 올라간 연속 증가/감소 분기 수 */
  function streakOf(r, dir) {
    const s = (r.series && r.series.shares) || [];
    let n = 0;
    for (let i = s.length - 1; i > 0; i--) {
      const moved = dir > 0 ? s[i] > s[i - 1] : s[i] > 0 && s[i] < s[i - 1];
      if (moved) n++;
      else break;
    }
    return n;
  }

  function radarBuckets() {
    const map = new Map();
    state.agg.forEach((r) => {
      let b = map.get(r.key);
      if (!b) map.set(r.key, (b = []));
      b.push(r);
    });
    return map;
  }

  /* 엇갈린 시선: 같은 분기에 누군가는 새로 담거나 비중을 키우고,
     누군가는 전량 팔거나 크게 줄인 종목 */
  function conflictRows() {
    const on = state.coreOnly;
    const minPos = on ? CORE_PCT : 0;
    const minMove = on ? 0.1 : 0.02;
    const minCut = on ? 0.3 : 0.05;
    const out = [];
    radarBuckets().forEach((list) => {
      const buys = list
        .filter(
          (r) =>
            (r.action === "NEW" || r.action === "ADD") &&
            maxWeight(r) >= minPos &&
            r.weight - r.prev_weight >= minMove
        )
        .sort((a, b) => b.weight - b.prev_weight - (a.weight - a.prev_weight));
      const cuts = list
        .filter(
          (r) =>
            (r.action === "SOLD" || r.action === "REDUCE") &&
            maxWeight(r) >= minPos &&
            r.weight - r.prev_weight <= -minCut
        )
        .sort((a, b) => a.weight - a.prev_weight - (b.weight - b.prev_weight));
      if (!buys.length || !cuts.length) return;
      const named = list.slice().sort((a, b) => b.weight - a.weight)[0] || buys[0];
      const conviction =
        buys.reduce((a, r) => a + Math.max(0, r.weight - r.prev_weight), 0) +
        cuts.reduce((a, r) => a + Math.abs(Math.min(0, r.weight - r.prev_weight)), 0);
      out.push({
        key: named.key,
        name: named.name_ko || named.name || "",
        ticker: named.ticker || "",
        buys,
        cuts,
        conviction,
      });
    });
    return out.sort((a, b) => b.conviction - a.conviction || a.name.localeCompare(b.name));
  }

  function cfSideHtml(list, kind) {
    const lead = list[0];
    const d = lead.weight - lead.prev_weight;
    const extra = list.length > 1 ? `<span class="cf-extra">외 ${list.length - 1}명</span>` : "";
    const money =
      lead.value > 0 ? `보유 ${fmtUsd(lead.value)}` : `직전 ${fmtUsd(lead.prev_value)}`;
    const tip = list
      .map((r) => `${r.guru} ${weightLabel(r.prev_weight)} → ${weightLabel(r.weight)} (${fmtPp(r.weight - r.prev_weight)})`)
      .join("\n");
    return `<span class="cf-side cf-${kind}" data-tip="${esc(tip)}">
      <span class="cf-label">${kind === "buy" ? "사는 쪽" : "파는 쪽"}</span>
      <span class="cf-body">
        <span class="cf-guru"><b>${esc(lead.guru)}</b>${extra}<em class="${d >= 0 ? "up" : "down"}">${fmtPp(d)}</em></span>
        <span class="cf-detail">${wLabel(lead.prev_weight)} → ${wLabel(lead.weight)} · ${money}</span>
      </span>
    </span>`;
  }

  function renderConflicts() {
    const grid = $("#conflictGrid");
    if (!grid) return;
    const rows = conflictRows();
    const note = $("#conflictNote");
    if (note) note.textContent = rows.length ? `${rows.length}개 종목 · 비중 급변 순` : "";
    const limit = state.conflictOpen ? rows.length : 6;
    grid.innerHTML =
      rows.slice(0, limit).map((row) => `<button class="cf-item" type="button" data-stock="${esc(row.key)}" aria-haspopup="dialog">
        <span class="cf-top">
          <span class="cf-name">${esc(row.name)}${row.ticker ? `<span class="tk">${esc(row.ticker)}</span>` : ""}</span>
          <span class="cf-count">매수 ${row.buys.length} · 매도 ${row.cuts.length}</span>
        </span>
        ${cfSideHtml(row.buys, "buy")}
        ${cfSideHtml(row.cuts, "sell")}
      </button>`).join("") ||
      `<p class="search-empty">${
        state.coreOnly
          ? "핵심 비중(0.3% 이상)에서는 엇갈린 종목이 없습니다. '전체 포지션'으로 바꿔 보세요."
          : "이번 분기에 엇갈린 종목이 없습니다."
      }</p>`;
    const more = $("#conflictMore");
    if (more) {
      more.hidden = rows.length <= 6;
      more.textContent = state.conflictOpen
        ? "접기"
        : `엇갈린 종목 ${rows.length}개 전체 보기`;
    }
  }

  function skItemHtml(s, dir) {
    const lead = s.rows
      .slice()
      .sort((a, b) => b.streak - a.streak || b.r.weight - a.r.weight)[0];
    const r = lead.r;
    const hist = r.series.weight || [];
    const wi = hist.length - 1 - lead.streak;
    const startW = wi >= 0 ? hist[wi] || 0 : 0;
    const delta = r.weight - startW;
    const others = s.rows.length > 1 ? ` · 외 ${s.rows.length - 1}명` : "";
    const tip = s.rows
      .map((x) => {
        const w = x.r.series.weight || [];
        const i = w.length - 1 - x.streak;
        return `${x.r.guru} ${x.streak}분기 연속 ${dir > 0 ? "매집" : "축소"} · ${weightLabel(
          i >= 0 ? w[i] || 0 : 0
        )} → ${weightLabel(x.r.weight)}`;
      })
      .join("\n");
    return `<li>
      <button class="sk-row" type="button" data-stock="${esc(s.key)}" data-tip="${esc(tip)}" aria-haspopup="dialog">
        <span class="sk-badge ${lead.streak >= 3 ? "is3" : ""}">${lead.streak}분기</span>
        <span class="sk-main">
          <span class="sk-name">${esc(s.named.name_ko || s.named.name)}${s.named.ticker ? `<span class="tk">${esc(s.named.ticker)}</span>` : ""}</span>
          <span class="sk-sub">${esc(r.guru)}${esc(others)} · ${wLabel(startW)} → ${wLabel(r.weight)}</span>
        </span>
        <span class="sk-delta ${delta >= 0 ? "up" : "down"}">${fmtPp(delta)}<small>현재 ${wLabel(r.weight)}</small></span>
      </button>
    </li>`;
  }

  function renderStreaks() {
    const upHost = $("#streakUpList");
    const downHost = $("#streakDownList");
    if (!upHost || !downHost) return;
    const on = state.coreOnly;
    const minStreak = state.streakMin;
    const up = [];
    const down = [];
    radarBuckets().forEach((list) => {
      const keep = list.filter((r) => !on || r.weight >= CORE_PCT);
      if (!keep.length) return;
      const ups = keep
        .map((r) => ({ r, streak: streakOf(r, 1) }))
        .filter((x) => x.streak >= minStreak);
      const dns = keep
        .map((r) => ({ r, streak: streakOf(r, -1) }))
        .filter((x) => x.streak >= minStreak && x.r.weight > 0);
      const named = keep.slice().sort((a, b) => b.weight - a.weight)[0];
      if (ups.length) up.push({ named, key: named.key, rows: ups });
      if (dns.length) down.push({ named, key: named.key, rows: dns });
    });
    const rank = (a, b) =>
      Math.max(...b.rows.map((x) => x.streak)) - Math.max(...a.rows.map((x) => x.streak)) ||
      b.rows.length - a.rows.length ||
      b.named.weight - a.named.weight;
    up.sort(rank);
    down.sort(rank);
    const limit = state.streakOpen ? up.length + down.length : 6;
    upHost.innerHTML =
      up.slice(0, limit).map((s) => skItemHtml(s, 1)).join("") ||
      `<li class="sk-empty">조건에 맞는 연속 매집 종목이 없습니다.</li>`;
    downHost.innerHTML =
      down.slice(0, limit).map((s) => skItemHtml(s, -1)).join("") ||
      `<li class="sk-empty">조건에 맞는 연속 축소 종목이 없습니다.</li>`;
    const upCount = $("#streakUpCount");
    if (upCount) upCount.textContent = `${up.length}종목`;
    const downCount = $("#streakDownCount");
    if (downCount) downCount.textContent = `${down.length}종목`;
    const more = $("#streakMore");
    if (more) {
      more.hidden = Math.max(up.length, down.length) <= 6;
      more.textContent = state.streakOpen
        ? "접기"
        : `연속 시그널 전체 보기 (매집 ${up.length} · 축소 ${down.length})`;
    }
  }

  function renderRadar() {
    renderConflicts();
    renderStreaks();
  }

  /* 거장별 진짜 승부수: 달러 금액 대신 포트폴리오 비중(%p) 변화 TOP 3.
     가격만 올라 비중이 커진 보유(HOLD)나 가격 급등 속 일부 매도는 '승부수'가
     아니므로, 실제로 사들인 종목(NEW·ADD)과 실제로 팔아낸 종목(REDUCE·SOLD)
     안에서만 고른다. 그래야 '줄였는데 확대 TOP' 같은 왜곡이 생기지 않는다. */
  function betsFor(g) {
    const rows = state.agg.filter((r) => r.slug === g.slug && maxWeight(r) >= CORE_PCT);
    const moves = rows.map((r) => ({ r, d: r.weight - r.prev_weight }));
    const bought = (r) => r.action === "NEW" || r.action === "ADD";
    const sold = (r) => r.action === "REDUCE" || r.action === "SOLD";
    return {
      up: moves
        .filter((m) => bought(m.r) && m.d > 0.05)
        .sort((a, b) => b.d - a.d)
        .slice(0, 3),
      down: moves
        .filter((m) => sold(m.r) && m.d < -0.05)
        .sort((a, b) => a.d - b.d)
        .slice(0, 3),
      buyCount: moves.filter((m) => bought(m.r)).length,
      sellCount: moves.filter((m) => sold(m.r)).length,
    };
  }

  function betCardHtml(g, up, down, counts) {
    const best = up[0] ? up[0].d : down[0] ? down[0].d : null;
    const row = ({ r, d }) => `<button class="bet-row" type="button" data-stock="${esc(r.key)}" aria-haspopup="dialog">
      <span class="br-name">${esc(aggName(r))}${r.ticker ? `<span class="tk">${esc(r.ticker)}</span>` : ""}${
        r.action === "NEW" ? `<span class="br-tag">신규</span>` : r.action === "SOLD" ? `<span class="br-tag is-out">전량</span>` : ""
      }</span>
      <span class="br-w">${wLabel(r.prev_weight)} → ${wLabel(r.weight)}</span>
      <span class="br-d ${d >= 0 ? "up" : "down"}">${fmtPp(d)}</span>
    </button>`;
    return `<article class="card bet-card">
      <header class="bet-head">
        <span class="avatar avatar--sm" aria-hidden="true">${esc(initials(g.name_ko))}</span>
        <span class="bet-id">
          <button class="bet-guru" type="button" data-guru="${esc(g.slug)}" aria-haspopup="dialog">${esc(g.name_ko)}</button>
          <small>${esc(g.fund_ko)} · ${fmtUsd(g.total_value)}</small>
        </span>
        <span class="bet-max">최대 ${best == null ? "—" : fmtPp(best)}</span>
      </header>
      <div class="bet-cols">
        <div class="bet-col">
          <h5>확대 TOP 3</h5>
          ${up.length ? up.map(row).join("") : `<p class="bet-empty">이번 분기 매수 없음</p>`}
          ${up.length && up.length < 3 ? `<p class="bet-empty">매수 ${counts.buyCount}건 · 나머지는 0.1%p 미만</p>` : ""}
        </div>
        <div class="bet-col">
          <h5>축소 TOP 3</h5>
          ${down.length ? down.map(row).join("") : `<p class="bet-empty">이번 분기 매도 없음</p>`}
          ${down.length && down.length < 3 ? `<p class="bet-empty">매도 ${counts.sellCount}건 · 나머지는 0.1%p 미만</p>` : ""}
        </div>
      </div>
    </article>`;
  }

  function renderBets() {
    const grid = $("#betGrid");
    if (!grid) return;
    const all = [];
    const cards = state.data.gurus.map((g) => {
      const b = betsFor(g);
      b.up.forEach((m) => all.push({ ...m, g }));
      return { g, up: b.up, down: b.down, buyCount: b.buyCount, sellCount: b.sellCount };
    });
    const top = all.slice().sort((a, b) => b.d - a.d).slice(0, 3);
    const cut = state.agg
      .filter((r) => maxWeight(r) >= CORE_PCT && (r.action === "REDUCE" || r.action === "SOLD"))
      .map((r) => ({ r, d: r.weight - r.prev_weight }))
      .sort((a, b) => a.d - b.d)[0];
    const hl = $("#betHighlight");
    if (hl) {
      hl.innerHTML = `<div class="bh-head">
          <span class="bh-title">이번 분기 최강 베팅</span>
          <span class="bh-sub">${esc(state.data.meta.quarter_ko)} · 포트폴리오 비중 변화 순</span>
        </div>
        <div class="bh-grid">
          ${top
            .map(
              (m, i) => `<button class="bh-card" type="button" data-stock="${esc(m.r.key)}" aria-haspopup="dialog">
            <span class="bh-rank">${i + 1}</span>
            <span class="bh-body">
              <span class="bh-stock">${esc(aggName(m.r))}${m.r.ticker ? `<span class="tk">${esc(m.r.ticker)}</span>` : ""}</span>
              <span class="bh-guru">${esc(m.g.name_ko)} · ${wLabel(m.r.prev_weight)} → ${wLabel(m.r.weight)}</span>
            </span>
            <span class="bh-val up">${fmtPp(m.d)}</span>
          </button>`
            )
            .join("")}
        </div>
        ${
          cut && cut.d < 0
            ? `<p class="bh-cut">가장 크게 던진 매도 · <b>${esc(aggName(cut.r))}</b> <span>${
                esc((state.gurusBySlug.get(cut.r.slug) || {}).name_ko || "")
              } ${wLabel(cut.r.prev_weight)} → ${wLabel(cut.r.weight)}</span> <em class="down">${fmtPp(cut.d)}</em></p>`
            : ""
        }`;
    }
    grid.innerHTML = cards
      .map(({ g, up, down, buyCount, sellCount }) =>
        betCardHtml(g, up, down, { buyCount, sellCount })
      )
      .join("");
    const foot = $("#betFoot");
    if (foot)
      foot.textContent = `최신 분기(${state.data.meta.quarter})와 직전 분기 비중 차이 · 포트폴리오 0.3% 이상 포지션만 · 같은 종목의 복수 클래스는 합산 · 실제로 사고판 종목(신규·추가·축소·전량)만 골라 가격만 오른 보유는 제외했습니다 · 비중은 각 거장 운용자산 대비 비율이라 AUM 체급과 무관합니다`;
  }

  /* 핵심 포지션 판정 — 전량 매도는 직전 분기 비중으로 본다 */
  const coreWeight = (h) => Math.max(h.weight || 0, h.prev_weight || 0);
  const isCore = (h) => coreWeight(h) >= CORE_PCT;

  /* ---------------- 최근 4분기 추이 차트 (외부 라이브러리 없는 순수 SVG) ---------------- */
  const quarters = () => (state.data && state.data.meta.quarterly_totals) || [];

  /* "2026 Q3" → "26Q3" (축 라벨용) */
  function qShort(t) {
    const p = String((t && t.report_date) || "").split("-");
    if (p.length < 2) return "";
    return `${p[0].slice(2)}Q${Math.ceil(Number(p[1]) / 3)}`;
  }

  const chartHosts = new WeakMap();
  const chartRO =
    typeof ResizeObserver === "function"
      ? new ResizeObserver((entries) => {
          entries.forEach((en) => {
            const draw = chartHosts.get(en.target);
            const w = Math.round(en.target.clientWidth);
            if (!draw || !w || en.target._cw === w) return;
            en.target._cw = w;
            draw();
          });
        })
      : null;

  function mountChart(host, draw) {
    if (!host) return;
    chartHosts.set(host, draw);
    if (chartRO && !host._observed) {
      chartRO.observe(host);
      host._observed = true;
    }
    host._cw = Math.round(host.clientWidth);
    draw();
  }

  const gid = (() => {
    let n = 0;
    return () => `g13f-grad-${++n}`;
  })();

  const tipText = (...lines) => lines.filter(Boolean).join("\n");

  /* 막대(값) + 라인(건수) 두 패널 차트 — 4분기 AUM·종목 수, 종목 평가액·보유 거장 수 */
  function dualPanelChart(host, opts) {
    const items = opts.items || [];
    if (!items.length) {
      host.innerHTML = "";
      return;
    }
    const W = Math.max(220, Math.round(host.clientWidth || 320));
    const H = opts.height || 196;
    const padL = 8;
    const padR = 8;
    const padT = 26;
    const padB = 22;
    const gap = 10;
    const innerW = W - padL - padR;
    const n = items.length;
    const step = innerW / n;
    const cx = (i) => padL + step * i + step / 2;
    const bw = Math.max(14, Math.min(54, step * 0.46));
    const zone = H - padT - padB - gap;
    const barH = Math.round(zone * 0.64);
    const lineH = zone - barH;
    const baseY = padT + barH;
    const vmax = Math.max(...items.map((d) => d.bar || 0), 1) * 1.12;
    const yBar = (v) => baseY - (Math.max(0, v) / vmax) * barH;
    const lvals = items.map((d) => d.line).filter((v) => v != null);
    const lmin = lvals.length ? Math.min(...lvals) : 0;
    const lmax = lvals.length ? Math.max(...lvals) : 1;
    const lineTop = baseY + gap;
    const yLine = (v) => {
      const t = lmax === lmin ? 0.5 : (v - lmin) / (lmax - lmin);
      return lineTop + 9 + (1 - t) * Math.max(4, lineH - 18);
    };
    const barFmt = opts.barFmt || ((v) => fmtUsd(v));

    const bars = items
      .map((d, i) => {
        const y = yBar(d.bar);
        return `<rect x="${(cx(i) - bw / 2).toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(
          1
        )}" height="${Math.max(2, baseY - y).toFixed(1)}" rx="5" class="c-bar${
          i === n - 1 ? " is-now" : ""
        }"/>`;
      })
      .join("");
    const barVals = items
      .map(
        (d, i) =>
          `<text x="${cx(i).toFixed(1)}" y="${(yBar(d.bar) - 7).toFixed(
            1
          )}" text-anchor="middle" class="c-val">${esc(barFmt(d.bar))}</text>`
      )
      .join("");
    const dots = items
      .map((d, i) => {
        const v = d.line == null ? 0 : d.line;
        const y = yLine(v);
        return `<circle cx="${cx(i).toFixed(1)}" cy="${y.toFixed(1)}" r="3.4" class="c-dot"/><text x="${cx(
          i
        ).toFixed(1)}" y="${(y - 8).toFixed(1)}" text-anchor="middle" class="c-lnum">${
          d.line == null ? "—" : esc(String(d.line))
        }</text>`;
      })
      .join("");
    const xLabels = items
      .map(
        (d, i) =>
          `<text x="${cx(i).toFixed(1)}" y="${H - 5}" text-anchor="middle" class="c-x${
            i === n - 1 ? " is-now" : ""
          }">${esc(d.label)}</text>`
      )
      .join("");
    const hits = items
      .map(
        (d, i) =>
          `<rect x="${(padL + step * i).toFixed(1)}" y="${padT - 14}" width="${step.toFixed(
            1
          )}" height="${H - padT + 14 - padB}" class="c-hit" data-tip="${esc(d.tip || "")}"/>`
      )
      .join("");

    host.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(
      opts.aria || "최근 4분기 추이"
    )}">
      <line x1="${padL}" x2="${W - padR}" y1="${baseY}" y2="${baseY}" class="c-axis"/>
      <line x1="${padL}" x2="${W - padR}" y1="${(lineTop + lineH / 2).toFixed(
        1
      )}" y2="${(lineTop + lineH / 2).toFixed(1)}" class="c-grid"/>
      <polyline class="c-line" points="${items
        .map((d, i) => `${cx(i).toFixed(1)},${yLine(d.line == null ? 0 : d.line).toFixed(1)}`)
        .join(" ")}"/>
      ${dots}${bars}${barVals}${xLabels}${hits}
    </svg>`;
  }

  /* 합산 AUM 추이 — 영역 + 라인 (0이 아닌 구간 축 + 축 눈금) */
  function areaChart(host, opts) {
    const items = opts.items || [];
    if (!items.length) {
      host.innerHTML = "";
      return;
    }
    const W = Math.max(240, Math.round(host.clientWidth || 320));
    const H = opts.height || 188;
    const padL = 46;
    const padR = 14;
    const padT = 30;
    const padB = 24;
    const iw = W - padL - padR;
    const ih = H - padT - padB;
    const n = items.length;
    const step = n > 1 ? iw / (n - 1) : 0;
    const cx = (i) => (n > 1 ? padL + step * i : padL + iw / 2);
    const vals = items.map((d) => d.value || 0);
    const vmax0 = Math.max(...vals);
    const vmin0 = Math.min(...vals);
    const span = vmax0 - vmin0;
    /* 값이 거의 같은 구간은 0이 아닌 구간으로 확대해 변화가 보이게 하고,
       왼쪽 눈금으로 실제 구간을 밝힌다 */
    const lo = span > 0 ? vmin0 - span * 0.45 : vmin0 * 0.96;
    const hi = span > 0 ? vmax0 + span * 0.2 : vmax0 * 1.04 || 1;
    const y = (v) => padT + ih - ((Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo)) * ih;
    const pts = items.map((d, i) => `${cx(i).toFixed(1)},${y(d.value).toFixed(1)}`);
    const grad = gid();
    const area = `M ${cx(0).toFixed(1)},${(padT + ih).toFixed(1)} L ${pts.join(" L ")} L ${cx(
      n - 1
    ).toFixed(1)},${(padT + ih).toFixed(1)} Z`;
    const gridVals = [hi, lo + (hi - lo) / 2, lo];
    const grid = gridVals
      .map(
        (gv) =>
          `<line class="c-grid" x1="${padL}" x2="${W - padR}" y1="${y(gv).toFixed(
            1
          )}" y2="${y(gv).toFixed(1)}"/><text class="c-y" x="${padL - 8}" y="${(y(gv) + 3.5).toFixed(
            1
          )}" text-anchor="end">${esc(opts.fmt(gv))}</text>`
      )
      .join("");
    const dots = items
      .map((d, i) => `<circle class="c-dot" cx="${cx(i).toFixed(1)}" cy="${y(d.value).toFixed(1)}" r="4"/>`)
      .join("");
    const labels = items
      .map((d, i) => {
        const lx = Math.min(Math.max(cx(i), padL + 26), W - padR - 26);
        return `<text class="c-val" x="${lx.toFixed(1)}" y="${(y(d.value) - 11).toFixed(
          1
        )}" text-anchor="middle">${esc(opts.fmt(d.value))}</text>`;
      })
      .join("");
    const xl = items
      .map(
        (d, i) =>
          `<text class="c-x${i === n - 1 ? " is-now" : ""}" x="${cx(i).toFixed(1)}" y="${
            H - 5
          }" text-anchor="${i === 0 ? "start" : i === n - 1 ? "end" : "middle"}">${esc(d.label)}</text>`
      )
      .join("");
    const hits = items
      .map((d, i) => {
        const w = n > 1 ? step : iw;
        const x = n > 1 ? Math.max(padL, cx(i) - w / 2) : padL;
        return `<rect class="c-hit" x="${x.toFixed(1)}" y="${padT - 16}" width="${Math.min(
          w,
          W - padR - x
        ).toFixed(1)}" height="${H - padT + 16 - padB}" data-tip="${esc(d.tip || "")}"/>`;
      })
      .join("");

    host.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(
      opts.aria || "합산 운용자산 추이"
    )}">
      <defs><linearGradient id="${grad}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="currentColor" stop-opacity="0.32"/>
        <stop offset="100%" stop-color="currentColor" stop-opacity="0"/>
      </linearGradient></defs>
      ${grid}
      <path d="${area}" fill="url(#${grad})"/>
      <polyline class="c-line" points="${pts.join(" ")}"/>
      ${dots}${labels}${xl}${hits}
    </svg>`;
  }

  /* 차트·도넛 공통 툴팁 */
  let tipEl = null;
  function ensureTip() {
    if (!tipEl) {
      tipEl = document.createElement("div");
      tipEl.className = "chart-tip";
      tipEl.setAttribute("role", "status");
      tipEl.hidden = true;
      document.body.appendChild(tipEl);
    }
    return tipEl;
  }
  function hideTip() {
    if (tipEl) tipEl.hidden = true;
  }
  function showTip(text, x, y) {
    if (!text) {
      hideTip();
      return;
    }
    const el = ensureTip();
    el.innerHTML = text
      .split("\n")
      .map((l, i) => `<span class="${i === 0 ? "tt-h" : "tt-r"}">${esc(l)}</span>`)
      .join("");
    el.hidden = false;
    const r = el.getBoundingClientRect();
    const left = Math.max(8, Math.min(x - r.width / 2, window.innerWidth - r.width - 8));
    const top = Math.max(8, Math.min(y - r.height - 12, window.innerHeight - r.height - 8));
    el.style.left = `${Math.round(left)}px`;
    el.style.top = `${Math.round(top)}px`;
  }

  /* 합산 AUM 4분기 추이 카드 */
  function renderAggregate() {
    const host = $("#aggTrendChart");
    if (!host) return;
    const qs = quarters();
    const kpis = $("#aggTrendKpis");
    const foot = $("#aggTrendFoot");
    if (!qs.length) {
      host.innerHTML = "";
      if (kpis) kpis.innerHTML = "";
      return;
    }
    const first = qs[0];
    const last = qs[qs.length - 1];
    const chg = first.total_value ? (last.total_value / first.total_value - 1) * 100 : null;
    const items = qs.map((q) => ({
      label: qShort(q),
      value: q.total_value,
      tip: tipText(
        `${q.quarter_ko} 공시 기준`,
        `합산 ${fmtUsd(q.total_value)}`,
        q.aum_change_pct != null ? `전분기 ${fmtPct(q.aum_change_pct)}` : "",
        `${nf0.format(q.position_count)}포지션 · 거장 ${q.gurus_count}명`
      ),
    }));
    if (kpis)
      kpis.innerHTML = `
        <span class="kpi"><span>최신 합산</span><strong class="num">${fmtUsd(last.total_value)}</strong></span>
        <span class="kpi"><span>4분기 변화</span><strong class="num chg ${chgClass(chg)}">${
        chg == null ? "—" : fmtPct(chg)
      }</strong></span>
        <span class="kpi"><span>최신 포지션</span><strong class="num">${nf0.format(
          last.position_count
        )}</strong></span>`;
    /* 공시 범위가 중간에 넓어진 거장(예: 신설 법인 전환)은 합산 증가분에 일부만 반영된다고 밝힌다 */
    const partial = (state.data.gurus || [])
      .map((g) => ({ g, h: g.quarterly_history || [] }))
      .filter(({ h }) => h.length > 1 && h[0].total_value > 0)
      .map(({ g, h }) => {
        for (let i = 1; i < h.length; i++) {
          if (h[i].total_value > h[i - 1].total_value * 3) return { g, q: h[i].quarter_ko };
        }
        return null;
      })
      .filter(Boolean);
    if (foot)
      foot.innerHTML =
        `<span>${esc(first.quarter)} → ${esc(last.quarter)}</span><span>분기말 보유분 · 13F는 분기 종료 후 45일 내 공시</span>` +
        partial
          .map(
            (p) =>
              `<span class="foot-note">※ ${esc(p.g.name_ko)}(${esc(
                p.g.fund_ko
              )})은 ${esc(p.q)} 공시부터 전 포트폴리오를 보고해 그 이전 분기 합산에는 일부만 반영됩니다.</span>`
          )
          .join("");
    mountChart(host, () =>
      areaChart(host, {
        items,
        height: 188,
        fmt: (v) => fmtUsd(v),
        aria: `거장 ${last.gurus_count}명 합산 운용자산 ${first.quarter}부터 ${last.quarter}까지 추이`,
      })
    );
  }

  /* 거장 드로어: 4분기 AUM·종목 수 추이 */
  function guruTrendHtml(g) {
    const hist = g.quarterly_history || [];
    if (hist.length < 2) return "";
    const first = hist[0];
    const last = hist[hist.length - 1];
    const aum4 = first.total_value ? (last.total_value / first.total_value - 1) * 100 : null;
    return `<div class="trend-block">
      <div class="trend-block-head">
        <p class="mini-section-title">최근 4분기 추이 <span>운용자산 · 보유 종목 수</span></p>
        <div class="chart-legend"><span class="cl cl-bar">운용자산</span><span class="cl cl-line">종목 수</span></div>
      </div>
      <div class="trend-chart" id="guruTrendChart"></div>
      <div class="qdelta">
        <span>${esc(first.quarter)} <b class="num">${fmtUsd(first.total_value)}</b></span>
        <span class="qd-arrow" aria-hidden="true">→</span>
        <span>${esc(last.quarter)} <b class="num">${fmtUsd(last.total_value)}</b>
          <span class="chg ${chgClass(aum4)}">${aum4 == null ? "" : fmtPct(aum4)}</span></span>
        <span class="qdelta-sub">보유 ${nf0.format(first.position_count)} → ${nf0.format(
      last.position_count
    )}종목</span>
      </div>
    </div>`;
  }

  function renderGuruTrend(g) {
    const host = $("#guruTrendChart");
    if (!host) return;
    const hist = g.quarterly_history || [];
    const items = hist.map((h) => ({
      label: qShort(h),
      bar: h.total_value,
      line: h.position_count,
      tip: tipText(
        `${h.quarter_ko} 말`,
        fmtUsd(h.total_value) + (h.aum_change_pct != null ? ` (전분기 ${fmtPct(h.aum_change_pct)})` : ""),
        `${nf0.format(h.position_count)}종목` +
          (h.counts
            ? ` · 신규 ${h.counts.NEW} · 추가 ${h.counts.ADD} · 축소 ${h.counts.REDUCE} · 전량매도 ${h.counts.SOLD}`
            : "")
      ),
    }));
    mountChart(host, () =>
      dualPanelChart(host, {
        items,
        height: 196,
        barFmt: (v) => fmtUsd(v),
        aria: `${g.name_ko} 최근 4분기 운용자산과 보유 종목 수 추이`,
      })
    );
  }

  /* 거장 드로어: 종목별 4분기 비중 변화 (확대/축소 TOP) */
  function weightShiftHtml(g) {
    const hist = g.quarterly_history || [];
    if (hist.length < 2) return "";
    const rows = g.holdings
      .map((h) => {
        const s = h.series;
        if (!s || !s.weight || s.weight.length < 2) return null;
        const delta = (s.weight[s.weight.length - 1] || 0) - (s.weight[0] || 0);
        return { h, s, delta };
      })
      .filter(Boolean);
    const up = rows.filter((r) => r.delta > 0.15).sort((a, b) => b.delta - a.delta).slice(0, 4);
    const down = rows.filter((r) => r.delta < -0.15).sort((a, b) => a.delta - b.delta).slice(0, 4);
    if (!up.length && !down.length) return "";

    const list = (arr, cls) =>
      arr
        .map(({ h, s, delta }) => {
          const w = s.weight;
          const max = Math.max(...w, 0.001);
          const bars = w
            .map(
              (v, i) =>
                `<i class="${i === w.length - 1 ? "is-now" : ""}" style="height:${Math.max(
                  v > 0 ? 10 : 3,
                  (v / max) * 100
                ).toFixed(0)}%"></i>`
            )
            .join("");
          const tip = tipText(
            displayName(h) + (h.ticker ? ` · ${h.ticker}` : ""),
            hist.map((q, i) => `${qShort(q)} ${weightLabel(w[i] || 0)}`).join(" · "),
            `주식수 ${(s.shares || []).map((v) => (v ? fmtShares(v) : "0")).join(" → ")}`
          );
          return `<li class="ws-row" data-tip="${esc(tip)}">
            <span class="ws-name">${esc(displayName(h))}${h.ticker ? `<span class="tk">${esc(h.ticker)}</span>` : ""}</span>
            <span class="spark" aria-hidden="true">${bars}</span>
            <span class="ws-delta ${cls}">${delta > 0 ? "+" : ""}${delta.toFixed(1)}pp</span>
          </li>`;
        })
        .join("");
    return `<div class="trend-block">
      <p class="mini-section-title">최근 4분기 비중 변화 <span>${esc(hist[0].quarter)} → ${esc(
      hist[hist.length - 1].quarter
    )} (비중 %p)</span></p>
      <div class="wshift">
        <div class="ws-col"><h4>비중 확대</h4><ul>${
          up.length ? list(up, "up") : `<li class="ws-empty">확대된 종목이 없습니다</li>`
        }</ul></div>
        <div class="ws-col"><h4>비중 축소</h4><ul>${
          down.length ? list(down, "down") : `<li class="ws-empty">축소된 종목이 없습니다</li>`
        }</ul></div>
      </div>
    </div>`;
  }

  /* 종목 모달: 4분기 보유 추이 차트 */
  function renderStockTrend(s) {
    const host = $("#stockTrendChart");
    if (!host) return;
    const hist = s.history || {};
    const qs = quarters();
    if (!qs.length || !hist.total_values) return;
    const items = qs.map((q, i) => ({
      label: qShort(q),
      bar: (hist.total_values || [])[i] || 0,
      line: (hist.holder_counts || [])[i] || 0,
      tip: tipText(
        `${q.quarter_ko} 공시 기준`,
        `합산 ${fmtUsd((hist.total_values || [])[i] || 0)}`,
        `보유 거장 ${(hist.holder_counts || [])[i] || 0}명`
      ),
    }));
    mountChart(host, () =>
      dualPanelChart(host, {
        items,
        height: 196,
        barFmt: (v) => fmtUsd(v),
        aria: `${displayName(s)} 최근 4분기 합산 평가액과 보유 거장 수 추이`,
      })
    );
  }

  /* 종목 모달: 거장별 분기 변화 표 */
  function stockQuarterTable(s) {
    const hist = s.history || {};
    const holders = hist.holders || [];
    const qs = quarters();
    const n = qs.length;
    if (!holders.length || n < 2) return "";
    const head = qs
      .map(
        (q, i) =>
          `<th class="num${i === n - 1 ? " is-now" : ""}" title="${esc(q.quarter_ko)}">${esc(
            qShort(q)
          )}</th>`
      )
      .join("");
    const rows = holders
      .map((h) => {
        const g = state.gurusBySlug.get(h.slug) || { name_ko: h.slug, fund_ko: "" };
        const w = h.weight || [];
        const v = h.value || [];
        const sh = h.shares || [];
        const delta = (w[n - 1] || 0) - (w[0] || 0);
        const cells = [];
        for (let i = 0; i < n; i++) {
          const on = (sh[i] || 0) > 0;
          const tip = tipText(
            `${g.name_ko} · ${qs[i].quarter_ko}`,
            on ? `${weightLabel(w[i])} · ${fmtUsd(v[i])} · ${fmtShares(sh[i])}주` : "보유 없음"
          );
          cells.push(
            `<td class="num${i === n - 1 ? " is-now" : ""}" data-tip="${esc(tip)}">${
              on ? weightLabel(w[i]) : "—"
            }</td>`
          );
        }
        return `<tr>
          <td class="qt-name"><button type="button" data-guru="${esc(h.slug)}">${esc(
          g.name_ko
        )}</button><small>${esc(g.fund_ko || "")}</small></td>
          ${cells.join("")}
          <td class="num chg ${chgClass(delta)}">${
          Math.abs(delta) < 0.05 ? "—" : `${delta > 0 ? "+" : ""}${delta.toFixed(1)}pp`
        }</td>
        </tr>`;
      })
      .join("");
    return `<div class="trend-block">
      <p class="mini-section-title">거장별 분기 변화 <span>비중(%) · 4분기 전 대비 %p</span></p>
      <div class="table-scroll">
        <table class="qtable">
          <thead><tr><th>거장</th>${head}<th class="num">4분기</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    </div>`;
  }

  /* ---------------- 상단 요약 ---------------- */
  function renderHero() {
    const { meta } = state.data;
    $("#heroGuruCount").textContent = meta.gurus_count;
    const rc = $("#reverseGuruCount");
    if (rc) rc.textContent = meta.gurus_count;
    const ag = $("#aggTrendN");
    if (ag) ag.textContent = `${meta.gurus_count}명`;
    $("#heroQuarter").textContent = `최신 공시 ${meta.quarter_ko}`;
    const d = new Date(meta.updated_at);
    const when = d.toLocaleString("ko-KR", {
      timeZone: "Asia/Seoul", month: "long", day: "numeric",
      hour: "2-digit", minute: "2-digit",
    });
    $("#heroUpdated").textContent = `데이터 갱신 ${when} KST`;

    const totalPositions = state.data.gurus.reduce((a, g) => a + (g.position_count || 0), 0);
    const stats = [
      { label: "추적 거장", value: `${meta.gurus_count}명`, sub: "SEC 13F-HR 제출 운용사" },
      { label: "주식 평가액 합계", value: fmtUsd(meta.total_value), sub: `${meta.quarter_ko} 공시 기준` },
      { label: "커버 종목", value: `${nf0.format(meta.stock_count)}`, sub: "티커·종목명으로 검색" },
      { label: "개별 포지션", value: `${nf0.format(totalPositions)}`, sub: "거장별 보유 종목 수 합계" },
    ];
    $("#statGrid").innerHTML = stats
      .map(
        (s) => `<div class="stat">
          <div class="stat-label">${esc(s.label)}</div>
          <div class="stat-value num">${esc(s.value)}</div>
          <div class="stat-sub">${esc(s.sub)}</div>
        </div>`
      )
      .join("");
  }

  /* ---------------- 관심종목 워치리스트 ---------------- */
  function loadWatchlist() {
    try {
      const raw = localStorage.getItem(WATCH_KEY);
      if (raw == null) {
        const seed = DEFAULT_WATCH.slice();
        localStorage.setItem(WATCH_KEY, JSON.stringify(seed));
        return seed;
      }
      const arr = JSON.parse(raw);
      if (!Array.isArray(arr)) return DEFAULT_WATCH.slice();
      return [...new Set(arr.filter((x) => typeof x === "string" && x.trim()).map((x) => x.trim().toUpperCase()))];
    } catch (_) {
      return DEFAULT_WATCH.slice();
    }
  }
  function saveWatchlist() {
    try { localStorage.setItem(WATCH_KEY, JSON.stringify(state.watchlist)); } catch (_) {}
  }
  /* 요약 바 펼침 기본값 — 좁은 화면은 한 줄 요약만 보여주고, 사용자가 펼친 선택은 기억한다 */
  function loadBriefOpen() {
    try {
      const raw = localStorage.getItem(BRIEF_KEY);
      if (raw === "1") return true;
      if (raw === "0") return false;
    } catch (_) {}
    return window.innerWidth > 720;
  }
  function setBriefOpen(open) {
    state.briefOpen = !!open;
    try { localStorage.setItem(BRIEF_KEY, state.briefOpen ? "1" : "0"); } catch (_) {}
    renderWatchBrief();
  }
  /* 스티키 요약 바가 상단 바 바로 밑에 붙도록 실제 높이를 잼 */
  function syncTopbarHeight() {
    const tb = document.querySelector(".topbar");
    if (!tb) return;
    const h = Math.round(tb.getBoundingClientRect().height);
    if (h) document.documentElement.style.setProperty("--topbar-h", `${h}px`);
  }
  const isWatched = (t) => !!t && state.watchlist.includes(String(t).toUpperCase());

  function toggleWatch(ticker) {
    const t = String(ticker || "").trim().toUpperCase();
    if (!t) return;
    if (state.watchlist.includes(t)) {
      state.watchlist = state.watchlist.filter((x) => x !== t);
      toast(`${t} 관심종목에서 뺐습니다`);
    } else {
      state.watchlist = [...state.watchlist, t];
      toast(`${t} 관심종목에 담았습니다`);
    }
    saveWatchlist();
    renderWatch();
    refreshWatchButtons();
  }

  function refreshWatchButtons() {
    $$("[data-watch]").forEach((el) => {
      const t = (el.getAttribute("data-watch") || "").trim().toUpperCase();
      if (!t) return;
      const on = isWatched(t);
      el.setAttribute("aria-pressed", String(on));
      if (el.classList.contains("watch-btn")) {
        el.textContent = on ? "★ 관심 중" : "☆ 관심 추가";
        el.title = on ? "관심종목에서 빼기" : "관심종목에 담기";
      } else if (el.classList.contains("si-watch")) {
        el.textContent = on ? "★" : "☆";
        el.title = on ? "관심종목에서 빼기" : "관심종목에 담기";
        el.setAttribute("aria-label", `${t} ${on ? "관심종목에서 빼기" : "관심종목에 담기"}`);
      }
    });
  }

  /* 한 티커(주식 클래스 합산, 옵션 제외)의 거장 보유·매매 집계 — 비중 필터와 무관하게 전체 */
  function watchStat(ticker) {
    const t = ticker.toUpperCase();
    const all = state.stocks.filter((s) => (s.ticker || "").toUpperCase() === t);
    const common = all.filter((s) => !s.put_call);
    const used = common.length ? common : all;
    if (!used.length) return { ticker: t, missing: true };
    const holders = new Set();
    const buyers = new Set();
    const reducers = new Set();
    const soldOut = new Set();
    let value = 0;
    let primary = null;
    let nameKo = "";
    let name = "";
    used.forEach((s) => {
      value += s.total_value || 0;
      if (!primary || (s.total_value || 0) > (primary.total_value || 0)) primary = s;
      if (!nameKo && s.name_ko) nameKo = s.name_ko;
      if (!name && s.name) name = s.name;
      (s.holders || []).forEach((h) => {
        if (h.action !== "SOLD") holders.add(h.slug);
        if (h.action === "NEW" || h.action === "ADD") buyers.add(h.slug);
        if (h.action === "REDUCE") reducers.add(h.slug);
      });
      (s.sold_by || []).forEach((h) => soldOut.add(h.slug));
    });
    return {
      ticker: t,
      key: primary ? primary.key : null,
      nameKo: nameKo || name,
      holders: holders.size,
      buys: buyers.size,
      reduces: reducers.size,
      soldOut: soldOut.size,
      sells: new Set([...reducers, ...soldOut]).size,
      value,
      optionOnly: !common.length,
    };
  }

  /* 관심종목 한 종목의 거장 인사이트 — 보유·매수·매도·엇갈림을 한 번에 모은다 */
  function watchInsight(ticker) {
    const t = String(ticker || "").toUpperCase();
    const all = state.stocks.filter((s) => (s.ticker || "").toUpperCase() === t);
    const common = all.filter((s) => !s.put_call);
    const used = common.length ? common : all;
    if (!used.length) return { ticker: t, missing: true, key: null };
    const rows = new Map();
    const keys = new Set();
    let value = 0;
    let primary = null;
    let nameKo = "";
    let name = "";
    used.forEach((s) => {
      value += s.total_value || 0;
      keys.add(s.key);
      if (!primary || (s.total_value || 0) > (primary.total_value || 0)) primary = s;
      if (!nameKo && s.name_ko) nameKo = s.name_ko;
      if (!name && s.name) name = s.name;
      [...(s.holders || []), ...(s.sold_by || [])].forEach((h) => {
        let r = rows.get(h.slug);
        if (!r) {
          rows.set(
            h.slug,
            (r = {
              slug: h.slug,
              guru: h.guru,
              action: h.action,
              weight: 0,
              prev_weight: 0,
              value: 0,
              prev_value: 0,
            })
          );
        }
        r.weight += h.weight || 0;
        r.prev_weight += h.prev_weight || 0;
        r.value += h.value || 0;
        r.prev_value += h.prev_value || 0;
        if ((ACTION_RANK[h.action] || 0) > (ACTION_RANK[r.action] || 0)) r.action = h.action;
      });
    });
    const list = [...rows.values()].map((r) => ({ ...r, delta: r.weight - r.prev_weight }));
    const held = list.filter((r) => r.action !== "SOLD");
    const buys = list
      .filter((r) => r.action === "NEW" || r.action === "ADD")
      .sort((a, b) => b.delta - a.delta || b.weight - a.weight);
    const sells = list
      .filter((r) => r.action === "REDUCE" || r.action === "SOLD")
      .sort((a, b) => a.delta - b.delta || b.prev_weight - a.prev_weight);
    /* 이 종목을 거슬러 담은 최장 연속 매집 */
    let streak = 0;
    let streakGuru = "";
    keys.forEach((k) =>
      (state.aggByKey.get(k) || []).forEach((r) => {
        const st = streakOf(r, 1);
        if (st > streak) {
          streak = st;
          streakGuru = r.guru;
        }
      })
    );
    const mover =
      list
        .slice()
        .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta) || b.weight - a.weight)[0] || null;
    return {
      ticker: t,
      key: primary.key,
      nameKo: nameKo || name,
      value,
      holders: held.length,
      held,
      buys,
      sells,
      conflict: buys.length > 0 && sells.length > 0,
      streak,
      streakGuru,
      mover,
      optionOnly: !common.length,
    };
  }

  function briefModel() {
    const rows = state.watchlist.map(watchInsight);
    const known = rows.filter((r) => !r.missing);
    return {
      rows,
      known,
      held: known.filter((r) => r.holders > 0),
      buy: known.filter((r) => r.buys.length > 0),
      sell: known.filter((r) => r.sells.length > 0),
      conflict: known.filter((r) => r.conflict),
      streak: known.filter((r) => r.streak >= 2),
      missing: rows.filter((r) => r.missing),
    };
  }

  function briefStatus(r) {
    if (r.missing) return { key: "miss", label: "데이터 없음" };
    if (r.conflict) return { key: "conflict", label: "엇갈림" };
    if (r.buys.length) return { key: "buy", label: `매수 ${r.buys.length}` };
    if (r.sells.length) return { key: "sell", label: `매도 ${r.sells.length}` };
    if (r.holders) return { key: "hold", label: `보유 ${r.holders}` };
    return { key: "none", label: "포지션 없음" };
  }

  /* 상단(스티키) 한 줄 요약 바 */
  function renderWatchBrief() {
    const bar = $("#watchBrief");
    if (!bar) return;
    const sum = $("#briefSum");
    const chips = $("#briefChips");
    if (!state.watchlist.length) {
      bar.hidden = true;
      if (sum) sum.textContent = "";
      if (chips) chips.innerHTML = "";
      return;
    }
    bar.hidden = false;
    bar.classList.toggle("is-open", state.briefOpen);
    bar.classList.toggle("is-closed", !state.briefOpen);
    const tg = $("#briefToggle");
    if (tg) tg.setAttribute("aria-expanded", String(state.briefOpen));
    const m = briefModel();
    if (sum)
      sum.innerHTML = `<span><b>${state.watchlist.length}</b>종목</span><span>보유 <b>${m.held.length}</b></span><span>매수 <b class="up">${m.buy.length}</b></span><span>매도 <b class="down">${m.sell.length}</b></span>${
        m.conflict.length
          ? `<span class="wb-conflict"><i aria-hidden="true">⚡</i>엇갈림 <b>${m.conflict.length}</b></span>`
          : ""
      }`;
    if (chips)
      chips.innerHTML = m.rows
        .map((r) => {
          const st = briefStatus(r);
          const nm = (arr) =>
            arr.slice(0, 3).map((x) => x.guru).join(", ") + (arr.length > 3 ? " 외" : "");
          const tip = r.missing
            ? `${r.ticker} · 공시 데이터에 없는 티커`
            : `${r.ticker} ${r.nameKo}\n보유 ${r.holders}명 · 매수 ${r.buys.length} · 매도 ${r.sells.length}` +
              (r.buys.length ? `\n사는 쪽: ${nm(r.buys)}` : "") +
              (r.sells.length ? `\n파는 쪽: ${nm(r.sells)}` : "") +
              (r.streak >= 2 ? `\n${r.streakGuru} ${r.streak}분기 연속 매집` : "");
          const inner = `<span class="wbc-tk">${esc(r.ticker)}</span><span class="wbc-st">${esc(
            st.label
          )}</span>${r.streak >= 2 ? `<span class="wbc-fire" aria-hidden="true">🔥</span>` : ""}`;
          if (r.missing || !r.key)
            return `<span class="wb-chip is-miss" data-tip="${esc(tip)}">${inner}</span>`;
          return `<button class="wb-chip is-${st.key}" type="button" data-stock="${esc(
            r.key
          )}" data-tip="${esc(tip)}" aria-haspopup="dialog">${inner}</button>`;
        })
        .join("");
  }

  function briefSideHtml(r, kind) {
    const list = kind === "buy" ? r.buys : r.sells;
    if (!list.length) return "";
    const names = list
      .slice(0, 3)
      .map((x) => {
        const tiny = Math.abs(x.delta) < 0.05;
        const txt = x.action === "SOLD" ? "전량" : tiny && x.action === "NEW" ? "신규" : fmtPp(x.delta);
        const cls =
          x.action === "SOLD" ? "down" : tiny && x.action === "NEW" ? "flat" : x.delta >= 0 ? "up" : "down";
        return `<span class="bs-who"><b>${esc(x.guru)}</b><em class="num ${cls}">${txt}</em></span>`;
      })
      .join("");
    const more = list.length > 3 ? `<span class="bs-more">외 ${list.length - 3}명</span>` : "";
    return `<span class="bs bs-${kind}"><span class="bs-label">${
      kind === "buy" ? "사는 쪽" : "파는 쪽"
    }</span><span class="bs-body">${names}${more}</span></span>`;
  }

  function briefHtml(m) {
    const n = state.watchlist.length;
    if (!n)
      return `<p class="search-empty">아직 담은 관심종목이 없습니다. <b>종목 역추적</b> 검색이나 종목 상세에서 <b>☆ 관심 추가</b>를 눌러 담으면 여기에 거장 신호가 모입니다.</p>`;
    const lede = [];
    if (m.held.length === n)
      lede.push(`관심종목 <b>${n}개</b> 모두를 거장이 보유 중입니다.`);
    else if (m.held.length)
      lede.push(`관심종목 ${n}개 가운데 <b>${m.held.length}개</b>를 거장이 보유 중입니다.`);
    else lede.push(`관심종목 ${n}개 가운데 거장이 보유한 종목이 아직 없습니다.`);
    if (m.buy.length || m.sell.length)
      lede.push(
        `이번 분기 매수 신호 <b class="up">${m.buy.length}</b>개, 매도 신호 <b class="down">${m.sell.length}</b>개.`
      );
    if (m.conflict.length)
      lede.push(
        `같은 분기에 사는 쪽과 파는 쪽이 갈린 종목: <b>${esc(
          m.conflict.map((r) => r.ticker).join(" · ")
        )}</b>.`
      );
    if (m.streak.length)
      lede.push(
        `2분기 넘게 꾸준히 담은 종목: <b>${esc(
          m.streak.slice(0, 2).map((r) => r.ticker).join(" · ")
        )}</b>${m.streak[0].streakGuru ? ` (${esc(m.streak[0].streakGuru)} 등)` : ""}.`
      );
    if (m.missing.length)
      lede.push(`공시 데이터에 없는 티커 ${m.missing.length}개는 아래에 따로 표시했습니다.`);

    const stats = [
      { label: "보유 거장 있는 종목", value: `${m.held.length}`, sub: `/ ${n}종목` },
      { label: "매수 신호", value: `${m.buy.length}`, sub: "신규 + 비중 확대", cls: m.buy.length ? "up" : "" },
      { label: "매도 신호", value: `${m.sell.length}`, sub: "축소 + 전량 매도", cls: m.sell.length ? "down" : "" },
      { label: "엇갈린 종목", value: `${m.conflict.length}`, sub: "같은 분기 매수·매도 충돌", cls: m.conflict.length ? "is-conflict" : "" },
    ];

    const rows = m.rows
      .map((r) => {
        if (r.missing) {
          return `<div class="brief-row is-miss">
            <div class="brw-top">
              <span class="wc-tk">${esc(r.ticker)}</span>
              <span class="brw-name">공시 데이터에 없는 티커</span>
              <span class="brw-badge is-miss">데이터 없음</span>
            </div>
            <p class="brw-note">이번 분기 13F 공시에서 이 티커를 찾지 못했습니다. 옵션 포지션만 있거나 상장 변경일 수 있습니다.</p>
          </div>`;
        }
        const st = briefStatus(r);
        const foot = [];
        if (r.streak >= 2)
          foot.push(
            `<span class="brw-streak">🔥 <b>${r.streak}분기 연속 매집</b>${
              r.streakGuru ? ` · ${esc(r.streakGuru)}` : ""
            }</span>`
          );
        if (r.mover && Math.abs(r.mover.delta) >= 0.05)
          foot.push(
            `<span>최대 변동 <b>${esc(r.mover.guru)}</b> <em class="${
              r.mover.delta >= 0 ? "up" : "down"
            }">${fmtPp(r.mover.delta)}</em></span>`
          );
        if (r.optionOnly) foot.push(`<span class="brw-opt">옵션 포지션 기준</span>`);
        const sides = `${briefSideHtml(r, "buy")}${briefSideHtml(r, "sell")}`;
        return `<button class="brief-row is-${st.key}" type="button" data-stock="${esc(
          r.key
        )}" aria-haspopup="dialog">
          <div class="brw-top">
            <span class="wc-tk">${esc(r.ticker)}</span>
            <span class="brw-name">${esc(r.nameKo || "")}</span>
            <span class="brw-badge is-${st.key}">${esc(st.label)}</span>
            <span class="brw-val num">${fmtUsd(r.value)}<small>${r.holders}명 보유</small></span>
          </div>
          ${
            sides
              ? `<div class="brw-sides">${sides}</div>`
              : `<p class="brw-note">${
                  r.holders
                    ? `${r.holders}명이 보유만 하고 이번 분기에는 사거나 팔지 않았습니다.`
                    : `이번 분기 ${state.data.meta.gurus_count}명 모두 이 종목 포지션이 없습니다.`
                }</p>`
          }
          ${foot.length ? `<div class="brw-foot">${foot.join("")}</div>` : ""}
        </button>`;
      })
      .join("");

    return `
      <p class="brief-lede">${lede.join(" ")}</p>
      <div class="brief-stats">
        ${stats
          .map(
            (s) => `<div class="brief-stat ${s.cls || ""}"><span>${esc(s.label)}</span><strong class="num">${
              esc(s.value)
            }</strong><em>${esc(s.sub)}</em></div>`
          )
          .join("")}
      </div>
      <div class="brief-list-head">
        <p class="mini-section-title">종목별 거장 신호 <span>카드를 누르면 종목 역추적 상세</span></p>
        <span class="brief-q">${esc(state.data.meta.quarter_ko)} 공시 기준</span>
      </div>
      <div class="brief-list">${rows}</div>
      <p class="brief-foot">관심종목은 이 브라우저(localStorage)에만 저장되며 서버로 전송되지 않습니다 · 보유·매매는 13F 공시 원문 기준입니다.</p>`;
  }

  function openBrief() {
    if (!state.data) return;
    const m = briefModel();
    const sub = $("#briefSub");
    if (sub)
      sub.textContent = state.watchlist.length
        ? `관심종목 ${state.watchlist.length}개 · ${state.data.meta.quarter_ko} 공시 · 보유·매수·매도·엇갈림을 한 번에`
        : "관심종목을 담으면 거장 신호를 모아 보여드립니다";
    const box = $("#briefBodyBox");
    if (box) box.innerHTML = briefHtml(m);
    showBrief();
  }

  function renderWatch() {
    renderWatchBrief();
    const grid = $("#watchGrid");
    if (!grid) return;
    const count = state.watchlist.length;
    const counter = $("#watchCount");
    if (counter) counter.textContent = count ? `${count}종목 · ${state.data.meta.quarter_ko} 공시 기준` : "";
    if (!count) {
      grid.innerHTML = `<p class="watch-empty"><b>아직 담은 관심종목이 없습니다.</b> 위 <b>종목 역추적</b> 검색이나 종목 상세에서 <b>☆ 관심 추가</b>를 눌러 담아보세요.</p>`;
      return;
    }
    grid.innerHTML = state.watchlist
      .map((t) => {
        const w = watchStat(t);
        const star = `<button class="watch-star" type="button" data-watch="${esc(t)}" aria-pressed="true" aria-label="${esc(t)} 관심종목에서 빼기" title="관심종목에서 빼기">★</button>`;
        if (w.missing) {
          return `<article class="watch-card">
            <span class="watch-main" style="cursor:default">
              <span class="wc-title"><span class="wc-tk">${esc(t)}</span><span class="wc-name">공시 데이터에 없는 티커</span></span>
              <span class="wc-badges"><span class="wb wb-none">보유 거장 없음</span></span>
              <span class="wc-side"><strong class="num">—</strong><small>데이터 없음</small></span>
            </span>
            ${star}</article>`;
        }
        const buyBadge = w.buys
          ? `<span class="wb wb-buy">매수 ${w.buys}</span>`
          : `<span class="wb wb-none">매수 0</span>`;
        const sellLabel = `축소 ${w.reduces} · 매도 ${w.soldOut}`;
        const sellBadge = w.sells
          ? `<span class="wb wb-sell">${sellLabel}</span>`
          : `<span class="wb wb-none">${sellLabel}</span>`;
        return `<article class="watch-card">
          <button class="watch-main" type="button" data-stock="${esc(w.key)}" aria-haspopup="dialog">
            <span class="wc-title"><span class="wc-tk">${esc(t)}</span><span class="wc-name">${esc(w.nameKo || "")}</span></span>
            <span class="wc-badges">${buyBadge}${sellBadge}${w.optionOnly ? '<span class="wb wb-none">옵션</span>' : ""}</span>
            <span class="wc-side"><strong class="num">${fmtUsd(w.value)}</strong><small>${w.holders}명 보유</small></span>
          </button>
          ${star}</article>`;
      })
      .join("");
  }

  /* ---------------- 컨센서스 ---------------- */
  function renderConsensus() {
    const stocks = state.stocks;
    const coreOn = state.coreOnly;
    const core = (h) => !coreOn || isCore(h);
    const note = $("#coreNote");
    if (note) {
      const total = state.data.gurus.reduce((a, g) => a + g.holdings.length, 0);
      const done = state.data.gurus.reduce(
        (a, g) => a + g.holdings.filter((h) => isCore(h)).length,
        0
      );
      note.innerHTML = coreOn
        ? `전체 포지션 ${nf0.format(total)}개 중 <b>${nf0.format(done)}개</b>만 집계 · 비중 0.3% 미만의 초소형 리밸런싱은 빼고 봅니다`
        : `전체 포지션 ${nf0.format(total)}개를 그대로 집계 · 0.01%짜리 리밸런싱도 1표로 잡힙니다`;
    }
    const mostHeld = stocks
      .filter((s) => !s.put_call)
      .map((s) => ({ s, hs: s.holders.filter(core) }))
      .filter(({ hs }) => hs.length >= 2)
      .sort((a, b) => b.hs.length - a.hs.length || b.s.total_value - a.s.total_value)
      .slice(0, 8);

    const withBuys = stocks
      .filter((s) => !s.put_call)
      .map((s) => {
        const hs = s.holders.filter(core);
        const buys = hs.filter((h) => h.action === "NEW" || h.action === "ADD");
        const newCount = buys.filter((h) => h.action === "NEW").length;
        return { s, hs, buys, newCount };
      })
      .filter(({ buys }) => buys.length > 0)
      .sort((a, b) => b.buys.length - a.buys.length || b.s.total_value - a.s.total_value)
      .slice(0, 8);

    $("#mostHeldList").innerHTML = mostHeld
      .map(({ s, hs }, i) => {
        const lead = hs[0];
        const extra = coreOn && hs.length !== s.holder_count ? ` · 전체 ${s.holder_count}명` : "";
        return `<li>
          <button class="rank-row" data-stock="${esc(s.key)}" type="button">
            <span class="rank-no">${i + 1}</span>
            <span class="rank-main">
              <span class="rank-name">${esc(displayName(s))}${s.ticker ? `<span class="tk">${esc(s.ticker)}</span>` : ""}</span>
              <span class="rank-sub">합산 ${fmtUsd(s.total_value)} · 최대 ${esc(lead ? lead.guru : "—")} ${weightLabel(lead ? lead.weight : 0)}${extra}</span>
            </span>
            <span class="rank-val">${hs.length}명<small>보유</small></span>
          </button>
        </li>`;
      })
      .join("") || `<li class="search-empty">데이터가 없습니다.</li>`;

    $("#mostBoughtList").innerHTML = withBuys
      .map(
        ({ s, hs, buys, newCount }, i) => `<li>
          <button class="rank-row" data-stock="${esc(s.key)}" type="button">
            <span class="rank-no">${i + 1}</span>
            <span class="rank-main">
              <span class="rank-name">${esc(displayName(s))}${s.ticker ? `<span class="tk">${esc(s.ticker)}</span>` : ""}</span>
              <span class="rank-sub">${newCount ? `신규 ${newCount}명 · ` : ""}매수 ${buys.length}명 · 총 보유 ${hs.length}명</span>
            </span>
            <span class="rank-val">${buys.length}명<small>매수</small></span>
          </button>
        </li>`
      )
      .join("") || `<li class="search-empty">이번 분기 매수 내역이 없습니다.</li>`;

    // 이번 분기 매도 집중: 축소(REDUCE) + 전량매도(SOLD)를 종목 단위로 합산
    const soldRows = stocks
      .filter((s) => !s.put_call)
      .map((s) => {
        const reduce = s.holders.filter((h) => h.action === "REDUCE" && core(h));
        const sold = (s.sold_by || []).filter((h) => h.action === "SOLD" && core(h));
        const gurus = new Set([...reduce, ...sold].map((h) => h.slug));
        return { s, reduce, sold, gurus: gurus.size };
      })
      .filter((r) => r.gurus > 0)
      .sort((a, b) => b.gurus - a.gurus || b.sold.length - a.sold.length || b.s.total_value - a.s.total_value)
      .slice(0, 8);

    $("#mostSoldList").innerHTML = soldRows
      .map((r, i) => {
        const s = r.s;
        const names = r.sold.slice(0, 2).map((h) => esc(h.guru)).join(", ");
        return `<li>
          <button class="rank-row" data-stock="${esc(s.key)}" type="button">
            <span class="rank-no">${i + 1}</span>
            <span class="rank-main">
              <span class="rank-name">${esc(displayName(s))}${s.ticker ? `<span class="tk">${esc(s.ticker)}</span>` : ""}</span>
              <span class="rank-sub">축소 ${r.reduce.length}명 · 전량매도 ${r.sold.length}명${names ? ` (${names}${r.sold.length > 2 ? " 외" : ""})` : ""}</span>
            </span>
            <span class="rank-val">${r.gurus}명<small>축소·매도</small></span>
          </button>
        </li>`;
      })
      .join("") || `<li class="search-empty">이번 분기 축소·매도 내역이 없습니다.</li>`;
  }

  /* ---------------- 거장 카드·스타일 필터 ---------------- */
  function renderStyleFilters() {
    const box = $("#styleFilters");
    if (!box) return;
    const items = [{ key: "all", label: "전체", count: state.data.gurus.length }].concat(
      STYLES.map((st) => ({
        key: st.key,
        label: st.label,
        count: state.data.gurus.filter((g) => st.slugs.includes(g.slug)).length,
      }))
    );
    box.innerHTML = items
      .map(
        (it) => `<button class="style-chip" type="button" data-style="${it.key}" aria-pressed="${state.guruStyle === it.key}">${esc(it.label)} <span class="cnt">(${it.count})</span></button>`
      )
      .join("");
  }
  function renderGurus() {
    const grid = $("#guruGrid");
    const gurus = state.data.gurus.filter(
      (g) => state.guruStyle === "all" || (styleOf(g.slug) && styleOf(g.slug).key === state.guruStyle)
    );
    $$(".style-chip").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.style === state.guruStyle)));
    if (!gurus.length) {
      grid.innerHTML = `<p class="guru-empty">이 스타일에 해당하는 거장이 없습니다.</p>`;
      return;
    }
    grid.innerHTML = gurus
      .map((g) => {
        const top = g.holdings.filter((h) => h.action !== "SOLD").slice(0, 3);
        const aumChg = g.aum_change_pct;
        const conc = concentrationOf(g);
        return `<button class="card guru-card" data-guru="${esc(g.slug)}" type="button" aria-haspopup="dialog">
          <div class="guru-top">
            <span class="avatar" aria-hidden="true">${esc(initials(g.name_ko))}</span>
            <span class="guru-id">
              <span class="guru-name">${esc(g.name_ko)}</span>
              <span class="guru-sub">${esc(g.name_en)}</span>
              <span class="guru-fund">${esc(g.fund_ko)}</span>
              ${styleOf(g.slug) ? `<span class="style-badge ${styleOf(g.slug).cls}">${esc(styleOf(g.slug).label)}</span>` : ""}
            </span>
            <span class="guru-q">${esc(g.quarter)}</span>
          </div>
          <div class="guru-aum">
            <strong class="num">${fmtUsd(g.total_value)}</strong>
            <span class="chg ${chgClass(aumChg)}">${aumChg == null ? "—" : `${aumChg >= 0 ? "▲" : "▼"} ${Math.abs(aumChg).toFixed(1)}%`} <span style="color:var(--text-faint);font-weight:500">QoQ</span></span>
          </div>
          <div class="guru-conc" title="상위 5종목이 이 거장 포트폴리오에서 차지하는 비중">
            ${concBadge(conc)}
            <span class="guru-conc-top">TOP5 <b class="num">${conc.top5.toFixed(1)}%</b></span>
            ${concMeter(conc)}
            <span class="guru-conc-n">${nf0.format(conc.count)}종목</span>
          </div>
          <div class="mini-holdings">
            ${top
              .map(
                (h) => `<div class="mini-row">
                  <span>
                    <span class="mini-name"><b>${esc(displayName(h))}</b>${h.ticker ? ` · ${esc(h.ticker)}` : ""}</span>
                    <span class="mini-bar"><i style="width:${Math.max(2, Math.min(100, h.weight || 0))}%"></i></span>
                  </span>
                  <span class="mini-pct">${weightLabel(h.weight)}</span>
                </div>`
              )
              .join("")}
          </div>
          <div class="guru-foot">
            <span class="tag tag-new"><b>${g.counts.NEW}</b> 신규</span>
            <span class="tag tag-add"><b>${g.counts.ADD}</b> 추가</span>
            <span class="tag tag-reduce"><b>${g.counts.REDUCE}</b> 축소</span>
            <span class="tag tag-sold"><b>${g.counts.SOLD}</b> 매도</span>
            <span class="guru-open">전체 ${g.position_count}종목 →</span>
          </div>
        </button>`;
      })
      .join("");
  }

  /* ---------------- 종목 리스트 ---------------- */
  function renderStocks() {
    const sorters = {
      holders: (a, b) => b.holder_count - a.holder_count || b.total_value - a.total_value,
      value: (a, b) => b.total_value - a.total_value || b.holder_count - a.holder_count,
      wup: (a, b) => b.weight_up - a.weight_up || b.holder_count - a.holder_count,
      wdown: (a, b) => a.weight_down - b.weight_down || b.holder_count - a.holder_count,
    };
    const all = state.stocks
      .filter((s) => (state.minHolders === 1 ? true : s.holder_count >= state.minHolders))
      .filter((s) => s.holder_count > 0)
      .sort(sorters[state.stockSort] || sorters.holders);
    const list = all.slice(0, state.shown);
    $("#stockCount").textContent = `${nf0.format(all.length)}개 종목`;
    $("#stockList").innerHTML = list
      .map((s) => {
        const maxW = Math.max(...s.holders.map((h) => h.weight || 0), 1);
        const lead = s.holders[0];
        const byDelta = state.stockSort === "wup" || state.stockSort === "wdown";
        const sum = (s.weight_up || 0) + (s.weight_down || 0);
        const sub =
          byDelta && s.mover
            ? `<span class="stock-move">${esc(s.mover.guru)} <b class="${s.mover.delta >= 0 ? "up" : "down"}">${fmtPp(
                s.mover.delta
              )}</b> · 합산 <b class="${sum >= 0 ? "up" : "down"}">${fmtPp(sum)}</b></span>`
            : lead
            ? `최대 보유 ${esc(lead.guru)} · ${weightLabel(lead.weight)}`
            : "";
        return `<button class="stock-row" data-stock="${esc(s.key)}" type="button" aria-haspopup="dialog">
          <span class="stock-main">
            <span class="stock-title">${esc(displayName(s))}${s.ticker ? `<span class="tk">${esc(s.ticker)}</span>` : ""}${s.put_call ? `<span class="opt">${esc(s.put_call)}</span>` : ""}</span>
            <span class="stock-sub">${sub}</span>
            <span class="mini-bar" style="max-width:120px"><i style="width:${Math.max(4, (lead ? lead.weight / maxW : 0) * 100)}%"></i></span>
          </span>
          <span class="stock-side">
            <strong class="num">${fmtUsd(s.total_value)}</strong>
            <small>${s.holder_count}명 보유</small>
            <span class="holder-dots">${s.holders
              .slice(0, 6)
              .map(() => '<span class="pip on"></span>')
              .join("")}${s.holder_count > 6 ? '<span class="pip"></span>' : ""}</span>
          </span>
        </button>`;
      })
      .join("") || `<p class="search-empty">조건에 맞는 종목이 없습니다.</p>`;
    const more = $("#stockMore");
    more.hidden = all.length <= state.shown;
    more.textContent = `더 보기 (${nf0.format(all.length - state.shown)}개 남음)`;
  }

  /* ---------------- 거장 상세 드로어 ---------------- */
  function openGuru(slug) {
    const g = state.gurusBySlug.get(slug);
    if (!g) return;
    const conc = concentrationOf(g);
    const concRank = concRankMap().get(g.slug) || 0;
    const st = styleOf(g.slug);
    state.drawerSlug = slug;
    state.filter = "ALL";
    state.sort = "weight";
    state.drawerCore = false;
    state.drawerShown = 80;
    $("#drawerFund").textContent = `${g.fund_ko} · ${g.fund_en}`;
    $("#drawerTitle").innerHTML = `${esc(g.name_ko)}<span>${esc(g.name_en)}</span>`;
    const aumChg = g.aum_change_pct;
    $("#drawerMeta").innerHTML = `
      <span>${esc(g.quarter_ko)} 말 기준</span>
      <span>공시 ${esc(g.filing_date)}</span>
      <span>CIK ${esc(g.cik)}</span>
      <a href="${esc(g.filing_url)}" target="_blank" rel="noopener">SEC 원문 ↗</a>
      ${g.amended ? "<span>수정본 반영</span>" : ""}`;
    $("#drawerBody").innerHTML = `
      <div class="dg-stats">
        <div class="dg-stat"><span>총 평가액</span><strong class="num">${fmtUsd(g.total_value)}</strong></div>
        <div class="dg-stat"><span>전분기 대비</span><strong class="num chg ${chgClass(aumChg)}">${aumChg == null ? "—" : `${aumChg >= 0 ? "▲" : "▼"} ${Math.abs(aumChg).toFixed(1)}%`}</strong><em style="color:var(--text-faint)">${fmtUsd(g.prev_total_value)}</em></div>
        <div class="dg-stat"><span>보유 종목</span><strong class="num">${g.position_count}<em style="color:var(--text-faint);font-size:11px"> 종목</em></strong></div>
        <div class="dg-stat"><span>이번 분기 매매</span><strong class="num" style="font-size:13px">신규 ${g.counts.NEW} · 추가 ${g.counts.ADD}</strong><em style="color:var(--text-faint)">축소 ${g.counts.REDUCE} · 매도 ${g.counts.SOLD}</em></div>
        <div class="dg-stat dg-stat--conc"><span>TOP5 집중도</span><strong class="num">${conc.top5.toFixed(1)}%</strong><em class="dg-conc">${concBadge(conc)}<span>${st ? `${esc(st.label)} · ` : ""}${nf0.format(conc.count)}종목 · ${concRank}위/${state.data.gurus.length}</span></em></div>
      </div>
      ${guruTrendHtml(g)}
      ${donutHtml(g)}
      ${weightShiftHtml(g)}
      <div class="filter-tabs" role="tablist" aria-label="매매 구분 필터">
        ${TABS.map((t) => {
          const n = drawerRows(g, t.key).length;
          return `<button class="tab-btn" role="tab" data-filter="${t.key}" aria-selected="${t.key === state.filter}">${t.label}<span class="cnt">${n}</span></button>`;
        }).join("")}
      </div>
      <div class="table-tools">
        <span class="hint" id="holdingsHint"></span>
        <div class="table-tools-right">
          <button class="core-chip" id="holdingsCoreBtn" type="button" aria-pressed="${state.drawerCore}" aria-controls="holdingsTable"></button>
          <select id="sortSelect" aria-label="정렬 기준">
            <option value="weight">비중순</option>
            <option value="value">평가액순</option>
            <option value="change">변동폭순</option>
          </select>
        </div>
      </div>
      <div class="table-scroll"><table class="holdings" id="holdingsTable"></table></div>
      <button class="more-btn holdings-more" id="holdingsMore" type="button" hidden></button>`;
    renderGuruTrend(g);
    renderHoldings();
    showDrawer();
  }

  function donutHtml(g) {
    const held = g.holdings.filter((h) => h.action !== "SOLD");
    const top = held.slice(0, 10);
    const rest = held.slice(10);
    const restWeight = rest.reduce((a, h) => a + (h.weight || 0), 0);
    const restValue = rest.reduce((a, h) => a + (h.value || 0), 0);
    const items = top.map((h, i) => ({
      name: displayName(h) + (h.put_call ? ` ${h.put_call}` : ""),
      ticker: h.ticker || "",
      pct: h.weight || 0,
      value: h.value || 0,
      color: DONUT_COLORS[i % DONUT_COLORS.length],
    }));
    if (restWeight > 0.01)
      items.push({
        name: `기타 ${rest.length}종목`,
        ticker: "",
        pct: restWeight,
        value: restValue,
        color: DONUT_COLORS[10],
      });

    const R = 60;
    const C = 2 * Math.PI * R;
    let offset = 0;
    const arcs = items
      .map((it) => {
        const len = (it.pct / 100) * C;
        const tip = tipText(
          it.name + (it.ticker ? ` · ${it.ticker}` : ""),
          `비중 ${weightLabel(it.pct)} · ${fmtUsd(it.value)}`
        );
        const el = `<circle cx="84" cy="84" r="${R}" fill="none" stroke="${it.color}"
          stroke-width="20" stroke-dasharray="${Math.max(0, len - 1.2)} ${C}"
          stroke-dashoffset="${-offset}" stroke-linecap="butt" class="donut-arc"
          data-tip="${esc(tip)}"></circle>`;
        offset += len;
        return el;
      })
      .join("");

    return `<div class="donut-wrap">
      <div class="donut">
        <svg viewBox="0 0 168 168" role="img" aria-label="상위 10개 종목 비중 도넛 차트. 항목을 누르면 비중과 금액이 표시됩니다.">
          <circle cx="84" cy="84" r="${R}" fill="none" stroke="var(--track)" stroke-width="20"></circle>
          ${arcs}
        </svg>
        <div class="donut-center">
          <span>상위 10종목</span>
          <strong class="num">${top.reduce((a, h) => a + (h.weight || 0), 0).toFixed(0)}%</strong>
        </div>
      </div>
      <div class="legend">
        ${items
          .map((it) => {
            const tip = tipText(
              it.name + (it.ticker ? ` · ${it.ticker}` : ""),
              `비중 ${weightLabel(it.pct)} · ${fmtUsd(it.value)}`
            );
            return `<div class="legend-row" data-tip="${esc(tip)}">
              <span class="legend-swatch" style="background:${it.color}"></span>
              <span class="legend-name">${esc(it.name)}</span>
              <span class="legend-pct">${weightLabel(it.pct)}<em>${fmtUsd(it.value)}</em></span>
            </div>`;
          })
          .join("")}
      </div>
    </div>`;
  }

  function sortHoldings(rows) {
    const s = state.sort;
    const copy = [...rows];
    if (s === "value") copy.sort((a, b) => b.value - a.value || b.prev_value - a.prev_value);
    else if (s === "change")
      copy.sort((a, b) => Math.abs(b.change_pct || 0) - Math.abs(a.change_pct || 0) || b.value - a.value);
    else copy.sort((a, b) => b.weight - a.weight || b.value - a.value);
    return copy;
  }

  /* 드로어 탭별 행 — 소형 포지션 접기(state.drawerCore)까지 적용한 결과 */
  function drawerRows(g, tabKey) {
    let rows = g.holdings;
    if (tabKey === "ALL") rows = rows.filter((h) => h.action !== "SOLD");
    else rows = rows.filter((h) => h.action === tabKey);
    return state.drawerCore ? rows.filter(isCore) : rows;
  }

  function renderHoldings() {
    const g = state.gurusBySlug.get(state.drawerSlug);
    if (!g) return;
    let rows = g.holdings;
    if (state.filter === "ALL") rows = rows.filter((h) => h.action !== "SOLD");
    else rows = rows.filter((h) => h.action === state.filter);
    const total = rows.length;
    const small = rows.filter((h) => !isCore(h)).length;
    if (state.drawerCore) rows = rows.filter(isCore);

    rows = sortHoldings(rows);
    const maxW = Math.max(...g.holdings.map((h) => h.weight || 0), 0.0001);

    const head = `<thead><tr>
      <th>종목</th>
      <th class="sortable" data-sort="weight">비중 <span>${state.sort === "weight" ? "▾" : ""}</span></th>
      <th class="sortable" data-sort="value">평가액 <span>${state.sort === "value" ? "▾" : ""}</span></th>
      <th>주식수</th>
      <th class="sortable" data-sort="change">변동 <span>${state.sort === "change" ? "▾" : ""}</span></th>
    </tr></thead>`;

    /* 수천 종목 펀드(르네상스 3,700여 포지션)도 한 번에 다 그리지 않고 나눠 그린다 */
    const shownRows = rows.slice(0, state.drawerShown);
    const body = shownRows.length
      ? `<tbody>${shownRows
          .map((h) => {
            const a = ACTION[h.action] || ACTION.HOLD;
            const chg =
              h.action === "NEW"
                ? `<span class="tag tag-new">신규</span>`
                : h.action === "SOLD"
                ? `<span class="tag tag-sold">전량매도</span>`
                : h.action === "HOLD"
                ? `<span class="tag tag-hold">유지</span>`
                : `<span class="tag ${a.tag}">${a.label}</span> <span class="num" style="color:var(--text-faint)">${fmtPct(h.change_pct)}</span>`;
            return `<tr>
              <td>
                <div class="h-name">${esc(displayName(h))}${h.ticker ? `<span class="tk">${esc(h.ticker)}</span>` : ""}${h.put_call ? `<span class="opt">${esc(h.put_call)}</span>` : ""}</div>
                <div class="h-sub">${esc(subName(h) || "")}${h.shares ? ` · ${fmtShares(h.shares)}주` : ""}</div>
              </td>
              <td class="num">${h.action === "SOLD" ? "—" : weightLabel(h.weight)}
                <div class="wbar"><i style="width:${Math.max(1, (h.weight / maxW) * 100)}%"></i></div>
              </td>
              <td class="num">${h.action === "SOLD" ? `<span style="color:var(--text-faint)">${fmtUsd(h.prev_value)}</span>` : fmtUsd(h.value)}</td>
              <td class="num">${h.action === "SOLD" ? `<span style="color:var(--text-faint)">${fmtShares(h.prev_shares)}</span>` : fmtShares(h.shares)}</td>
              <td>${chg}</td>
            </tr>`;
          })
          .join("")}</tbody>`
      : `<tbody><tr><td colspan="5" class="empty-row">해당하는 포지션이 없습니다.</td></tr></tbody>`;

    $("#holdingsTable").innerHTML = head + body;
    const hint = $("#holdingsHint");
    if (hint)
      hint.textContent = state.drawerCore
        ? `${nf0.format(shownRows.length)}/${nf0.format(rows.length)}개 표시 · 소형 ${nf0.format(small)}개 숨김 (전체 ${nf0.format(total)}개)`
        : `${nf0.format(shownRows.length)}/${nf0.format(rows.length)}개 표시 · ${state.filter === "ALL" ? "전체" : ACTION[state.filter].label}`;
    const moreBtn = $("#holdingsMore");
    if (moreBtn) {
      const left = rows.length - shownRows.length;
      moreBtn.hidden = left <= 0;
      moreBtn.textContent = `더 보기 (${nf0.format(Math.max(0, left))}개 남음)`;
    }
    const coreBtn = $("#holdingsCoreBtn");
    if (coreBtn) {
      coreBtn.setAttribute("aria-pressed", String(state.drawerCore));
      coreBtn.textContent = state.drawerCore
        ? `소형 <0.3% 숨김 (${nf0.format(small)})`
        : `소형 <0.3% 숨기기 (${nf0.format(small)})`;
      coreBtn.title = state.drawerCore
        ? "소형 포지션을 다시 표시합니다"
        : `비중 ${CORE_PCT}% 미만 포지션 ${nf0.format(small)}개를 접습니다`;
      coreBtn.disabled = small === 0;
    }
    $$("#holdingsTable th.sortable").forEach((th) => {
      th.setAttribute("aria-sort", th.dataset.sort === state.sort ? "descending" : "none");
    });
    $$(".tab-btn").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.filter === state.filter)));
    const sel = $("#sortSelect");
    if (sel) sel.value = state.sort;
  }

  /* ---------------- 종목 상세: 거장 역추적 ---------------- */
  /* 거장 한 명의 4분기 시계열 스파크라인 (값이 모두 같으면 가운데 평선) */
  function sparkSvg(values, label) {
    const vals = (values || []).map((v) => (isFinite(v) ? Number(v) : 0));
    if (vals.length < 2) return "";
    const w = 88;
    const h = 24;
    const pad = 3;
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const range = max - min;
    const pts = vals.map((v, i) => [
      pad + (i / (vals.length - 1)) * (w - pad * 2),
      pad + (1 - (range ? (v - min) / range : 0.5)) * (h - pad * 2),
    ]);
    const d = pts
      .map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)} ${p[1].toFixed(1)}`)
      .join(" ");
    const diff = vals[vals.length - 1] - vals[0];
    const cls = diff > 0.005 ? "up" : diff < -0.005 ? "down" : "flat";
    const last = pts[pts.length - 1];
    return `<svg class="spark spark--${cls}" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(
      label
    )}"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${last[0].toFixed(
      1
    )}" cy="${last[1].toFixed(1)}" r="2.1" fill="currentColor"/></svg>`;
  }

  /* 전분기 대비 주식 수 변화 한 줄 */
  function shareDelta(h) {
    if (h.action === "NEW") return `신규 진입 · 이번 분기 ${fmtShares(h.shares)}주`;
    if (h.action === "SOLD") return `전량 매도 · ${fmtShares(h.prev_shares)}주 → 0`;
    const d = (h.shares || 0) - (h.prev_shares || 0);
    if (!d) return `${fmtShares(h.shares)}주 · 변동 없음`;
    const pct = h.prev_shares ? (d / h.prev_shares) * 100 : null;
    return `${fmtShares(h.shares)}주 · ${d > 0 ? "+" : "−"}${nf0.format(
      Math.abs(Math.round(d))
    )}주${pct == null ? "" : ` (${fmtPct(pct)})`}`;
  }

  /* 주요 종목 칩 — 클릭하면 바로 역추적이 열린다 */
  function renderQuickChips() {
    const box = $("#quickChips");
    if (!box) return;
    const picks = [];
    QUICK_TICKERS.forEach((t) => {
      const cand = state.stocks.filter((s) => (s.ticker || "").toUpperCase() === t);
      const common = cand.find((s) => !s.put_call) || cand[0];
      if (common && common.holder_count > 0) picks.push(common);
    });
    box.innerHTML = picks
      .map(
        (s) => `<button class="quick-chip" type="button" data-stock="${esc(s.key)}" data-ticker="${esc(
          s.ticker
        )}" aria-haspopup="dialog" title="${esc(displayName(s))} · ${s.holder_count}명 보유">
          <span class="qc-tk">${esc(s.ticker)}</span>
          <span class="qc-name">${esc(displayName(s))}</span>
          <span class="qc-n num">${s.holder_count}명</span>
        </button>`
      )
      .join("");
  }

  /* 역추적 검색 입력과 칩을 지금 열린 종목에 맞춰 둔다 */
  function fillReverseInput(s) {
    const inp = $("#reverseInput");
    if (!inp) return;
    const v = s.ticker || displayName(s) || "";
    inp.value = v;
    const clr = $("#reverseClear");
    if (clr) clr.hidden = !v;
    const t = (s.ticker || "").toUpperCase();
    $$(".quick-chip").forEach((b) => {
      const on = !!t && (b.dataset.ticker || "").toUpperCase() === t;
      b.classList.toggle("is-active", on);
      if (on) b.setAttribute("aria-current", "true");
      else b.removeAttribute("aria-current");
    });
  }

  /* 역추적 바 아래에 최근에 연 종목을 한 줄로 남긴다 */
  function renderReverseLast(s) {
    const box = $("#reverseLast");
    if (!box) return;
    const holders = s.holders || [];
    const buys = holders.filter((h) => h.action === "NEW" || h.action === "ADD").length;
    const sells = holders.filter((h) => h.action === "REDUCE").length + (s.sold_by || []).length;
    const t = (s.ticker || "").toUpperCase();
    box.innerHTML = `<div class="rl-inner">
      <span class="rl-label">최근 역추적</span>
      ${t ? `<span class="rl-tk">${esc(t)}</span>` : ""}
      <span class="rl-name">${esc(displayName(s))}</span>
      <span class="rl-stat"><b>${s.holder_count}</b>/${state.data.meta.gurus_count}명 보유</span>
      <span class="rl-stat">합산 <b>${fmtUsd(s.total_value)}</b></span>
      <span class="rl-buy">매수 ${buys}</span>
      <span class="rl-sell">매도 ${sells}</span>
      <button class="rl-open" type="button" data-stock="${esc(s.key)}">역추적 상세 다시 보기 →</button>
    </div>`;
    box.hidden = false;
  }

  function openStock(key) {
    const s = state.stockByKey.get(key);
    if (!s) return;
    state.stockKey = key;
    const tot = state.data.meta.gurus_count;
    const qNow = state.data.meta.quarter_ko;
    fillReverseInput(s);
    renderReverseLast(s);

    $("#stockKicker").textContent = s.put_call
      ? `${s.put_call} 옵션 포지션 · ${qNow} 공시`
      : `종목 역추적 · ${qNow} 공시`;
    $("#stockTitle").innerHTML = `${esc(displayName(s))}${s.ticker ? `<span class="tk">${esc(s.ticker)}</span>` : ""}`;
    $("#stockSub").textContent = `${s.name}${s.cusip ? ` · CUSIP ${s.cusip}` : ""}`;

    const wBtn = $("#stockWatchBtn");
    if (wBtn) {
      const t = (s.ticker || "").toUpperCase();
      if (t) {
        const on = isWatched(t);
        wBtn.hidden = false;
        wBtn.setAttribute("data-watch", t);
        wBtn.setAttribute("aria-pressed", String(on));
        wBtn.textContent = on ? "★ 관심 중" : "☆ 관심 추가";
        wBtn.title = on ? "관심종목에서 빼기" : "관심종목에 담기";
      } else {
        wBtn.hidden = true;
        wBtn.setAttribute("data-watch", "");
      }
    }

    /* 보유·매도 거장을 한 줄로 — 보유 거장 + 이번 분기 전량 매도 거장 */
    const holders = [...s.holders].sort((a, b) => b.weight - a.weight || b.value - a.value);
    const soldBy = [...(s.sold_by || [])].sort(
      (a, b) => (b.prev_weight || 0) - (a.prev_weight || 0) || (b.prev_value || 0) - (a.prev_value || 0)
    );
    const countAct = (arr, act) => arr.filter((h) => h.action === act).length;
    const newN = countAct(holders, "NEW");
    const addN = countAct(holders, "ADD");
    const redN = countAct(holders, "REDUCE");
    const buyN = newN + addN;
    const sellN = redN + soldBy.length;

    const h4 = (s.history && s.history.total_values) || [];
    const hv4 = (s.history && s.history.holder_counts) || [];
    const chg4 = h4.length > 1 && h4[0] ? (h4[h4.length - 1] / h4[0] - 1) * 100 : null;

    /* 거장 중 누가 들고 있고 누가 팔았는지 점으로 */
    const status = new Map();
    holders.forEach((h) => status.set(h.slug, h));
    soldBy.forEach((h) => status.set(h.slug, h));
    const pips = state.data.gurus
      .map((g) => {
        const h = status.get(g.slug);
        const st = !h ? "none" : h.action === "SOLD" ? "sold" : "held";
        const label = !h ? "미보유" : REV_ACTION[h.action] || "";
        return `<i class="pip pip-${st}" title="${esc(g.name_ko)} · ${esc(label)}"></i>`;
      })
      .join("");

    const histMap = new Map(((s.history && s.history.holders) || []).map((r) => [r.slug, r]));
    const qLabels = quarters().map((q) => q.quarter);
    const rows = holders
      .concat(soldBy)
      .sort(
        (a, b) =>
          Math.max(b.weight || 0, b.prev_weight || 0) - Math.max(a.weight || 0, a.prev_weight || 0) ||
          (b.value || b.prev_value || 0) - (a.value || a.prev_value || 0)
      );

    const holderRows = rows
      .map((h) => {
        const a = ACTION[h.action] || ACTION.HOLD;
        const full = REV_ACTION[h.action] || a.label;
        const fund = (state.gurusBySlug.get(h.slug) || {}).fund_ko || "";
        const hist = histMap.get(h.slug);
        const wSeries = (hist && hist.weight) || [];
        const first = wSeries.length ? wSeries[0] : null;
        const last = wSeries.length ? wSeries[wSeries.length - 1] : null;
        const sparkLabel = `${h.guru} 최근 4분기 비중 ${fmtPct(first, false)} → ${fmtPct(last, false)}`;
        const val = h.action === "SOLD" ? h.prev_value : h.value;
        const rank = holdingRank(h.slug, s.key);
        const hc = concentrationOf(state.gurusBySlug.get(h.slug));
        return `<button class="holder-card" type="button" data-guru="${esc(
          h.slug
        )}" aria-haspopup="dialog" title="${esc(h.guru)} 포트폴리오 열기">
          <span class="hc-head">
            <span class="hc-name">${esc(h.guru)}<span class="tag ${a.tag}">${esc(full)}${
          h.action === "ADD" || h.action === "REDUCE" ? ` ${fmtPct(h.change_pct)}` : ""
        }</span></span>
            <span class="hc-right">
              <strong class="num">${h.action === "SOLD" ? "—" : weightLabel(h.weight)}</strong>
              <span class="num">${fmtUsd(val)}</span>
            </span>
          </span>
          <span class="hc-foot">
            <span class="hc-sub">${rank ? `<span class="hc-rank" title="${esc(h.guru)} 포트폴리오에서 ${rank}번째로 큰 비중${hc ? ` · TOP5 ${hc.top5.toFixed(1)}% ${hc.cls.label}` : ""}">비중 ${rank}위</span>` : ""}${fund ? `<span class="hc-fund">${esc(fund)} · </span>` : ""}${esc(shareDelta(h))}</span>
            <span class="hc-spark">${sparkSvg(wSeries, sparkLabel)}<em class="num">${
          first == null || last == null ? "" : `${fmtPct(first, false)}→${fmtPct(last, false)}`
        }</em></span>
          </span>
        </button>`;
      })
      .join("");

    const body = `
      <div class="dg-stats dg-stats--reverse">
        <div class="dg-stat"><span>보유 거장</span><strong class="num">${s.holder_count} <em>/ ${tot}명</em></strong><span class="held-pips">${pips}</span></div>
        <div class="dg-stat"><span>합산 평가액</span><strong class="num">${fmtUsd(s.total_value)}</strong>${
          chg4 == null ? "" : `<em class="chg ${chgClass(chg4)}">4분기 ${fmtPct(chg4)}</em>`
        }</div>
        <div class="dg-stat"><span>이번 분기 매수</span><strong class="num ${buyN ? "up" : ""}">${buyN}명</strong><em>신규 ${newN} · 비중 확대 ${addN}</em></div>
        <div class="dg-stat"><span>이번 분기 매도</span><strong class="num ${sellN ? "down" : ""}">${sellN}명</strong><em>비중 축소 ${redN} · 전량 매도 ${soldBy.length}</em></div>
      </div>
      ${
        h4.length > 1
          ? `<div class="trend-block">
              <div class="trend-block-head">
                <p class="mini-section-title">최근 4분기 보유 추이 <span>합산 평가액 · 보유 거장 수</span></p>
                <div class="chart-legend"><span class="cl cl-bar">평가액</span><span class="cl cl-line">거장 수</span></div>
              </div>
              <div class="trend-chart" id="stockTrendChart"></div>
              <div class="qdelta">
                <span>${esc(quarters()[0].quarter)} <b class="num">${fmtUsd(h4[0])}</b></span>
                <span class="qd-arrow" aria-hidden="true">→</span>
                <span>${esc(quarters()[quarters().length - 1].quarter)} <b class="num">${fmtUsd(
                  h4[h4.length - 1]
                )}</b> <span class="chg ${chgClass(chg4)}">${chg4 == null ? "" : fmtPct(chg4)}</span></span>
                <span class="qdelta-sub">보유 거장 ${hv4[0] || 0} → ${hv4[hv4.length - 1] || 0}명</span>
              </div>
            </div>`
          : ""
      }
      <div class="reverse-list-head">
        <p class="mini-section-title">거장별 보유·매매 상세 <span>${rows.length}명 · 카드를 누르면 해당 거장 포트폴리오</span></p>
        <span class="spark-axis" aria-hidden="true">${esc(qLabels[0] || "")} → ${esc(
      qLabels[qLabels.length - 1] || ""
    )} 비중</span>
      </div>
      <div class="holder-cards">${holderRows || `<p class="search-empty">보유 중인 거장이 없습니다.</p>`}</div>
      ${stockQuarterTable(s)}`;
    $("#stockBody").innerHTML = body;
    renderStockTrend(s);
    showModal();
  }

  /* ---------------- 검색 ---------------- */
  /* 티커·종목명·CUSIP 일부 — 세 가지 모두 같은 자동완성에 올린다 */
  function searchStocks(q) {
    const raw = q.trim();
    const term = raw.toUpperCase();
    if (!term) return [];
    const koTerm = raw.replace(/\s/g, "");
    const scored = [];
    for (const s of state.searchIndex) {
      let score = 0;
      if (s.ticker && s.ticker === term) score = 100;
      else if (s.cusip && s.cusip === term) score = 95;
      else if (s.ticker && s.ticker.startsWith(term)) score = 82;
      else if (s.cusip && term.length >= 4 && s.cusip.startsWith(term)) score = 76;
      else if (s.nameKo && s.nameKo.replace(/\s/g, "").startsWith(koTerm)) score = 70;
      else if (s.nameKo && s.nameKo.includes(raw)) score = 60;
      else if (s.name && s.name.toUpperCase().startsWith(term)) score = 50;
      else if (s.name && s.name.toUpperCase().includes(term)) score = 30;
      else if (s.ticker && s.ticker.includes(term)) score = 20;
      else if (s.cusip && term.length >= 5 && s.cusip.includes(term)) score = 14;
      if (score) scored.push({ ...s, score });
    }
    scored.sort((a, b) => b.score - a.score || b.holders - a.holders || b.value - a.value);
    /* 같은 티커의 옵션 포지션은 현물 행 하나로 합친다 */
    const seen = new Map();
    const out = [];
    for (const s of scored) {
      const k = s.ticker || s.key;
      const prev = seen.get(k);
      if (!prev) {
        seen.set(k, s);
        out.push(s);
      } else if (prev.option && !s.option) {
        const i = out.indexOf(prev);
        if (i >= 0) out[i] = s;
        seen.set(k, s);
      }
    }
    return out.slice(0, 9);
  }

  function renderSearchResults(list, box = $("#searchResults")) {
    if (!box) return;
    state.results = list;
    state.resultsBox = box;
    state.activeResult = -1;
    if (!list.length) {
      box.innerHTML = `<p class="search-empty">일치하는 종목이 없습니다. 티커(NVDA)·종목명(엔비디아)·CUSIP(67066G)으로 입력해 보세요.</p>`;
      box.hidden = false;
      return;
    }
    box.innerHTML = list
      .map((s, i) => {
        const t = (s.ticker || "").toUpperCase();
        const on = isWatched(t);
        return `<div class="search-item" role="option" aria-selected="false" data-idx="${i}" data-stock="${esc(s.key)}">
          <span class="si-ticker">${esc(s.ticker || "—")}</span>
          <span class="si-name">${esc(s.nameKo || s.name)}${s.nameKo ? ` <span class="si-en">· ${esc(s.name)}</span>` : ""}</span>
          <span class="si-meta">${s.holders}명 보유 · ${fmtUsd(s.value)}</span>
          ${t ? `<button class="si-watch" type="button" data-watch="${esc(t)}" aria-pressed="${on}" aria-label="${esc(t)} ${on ? "관심종목에서 빼기" : "관심종목에 담기"}" title="${on ? "관심종목에서 빼기" : "관심종목에 담기"}">${on ? "★" : "☆"}</button>` : ""}
        </div>`;
      })
      .join("");
    box.hidden = false;
  }

  function highlightResult(idx) {
    const box = state.resultsBox || document;
    const items = $$(".search-item", box);
    items.forEach((el, i) => {
      el.classList.toggle("is-active", i === idx);
      el.setAttribute("aria-selected", String(i === idx));
    });
    state.activeResult = idx;
  }

  /* 한 입력칸에 자동완성·키보드 이동·Enter 선택을 붙인다 (상단 검색과 역추적 바 공용) */
  function typeahead(input, box) {
    if (!input || !box) return;
    const other = () => (box === $("#searchResults") ? $("#reverseResults") : $("#searchResults"));
    const syncClear = () => {
      if (input.id === "reverseInput") {
        const c = $("#reverseClear");
        if (c) c.hidden = !input.value;
      }
    };
    input.addEventListener("input", () => {
      syncClear();
      hideBox(other());
      if (!input.value.trim()) {
        hideBox(box);
        state.results = [];
        state.activeResult = -1;
        return;
      }
      renderSearchResults(searchStocks(input.value), box);
    });
    input.addEventListener("focus", () => {
      hideBox(other());
      if (input.value.trim()) renderSearchResults(searchStocks(input.value), box);
    });
    input.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        hideBox(box);
        input.blur();
        return;
      }
      if (!state.results.length || state.resultsBox !== box) return;
      if (e.key === "ArrowDown") {
        e.preventDefault();
        highlightResult((state.activeResult + 1) % state.results.length);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        highlightResult((state.activeResult - 1 + state.results.length) % state.results.length);
      } else if (e.key === "Enter") {
        e.preventDefault();
        const pick = state.results[state.activeResult >= 0 ? state.activeResult : 0];
        if (pick) {
          openStock(pick.key);
          hideSearch();
          input.blur();
        }
      }
    });
  }

  /* ---------------- 두 거장 1:1 비교 ---------------- */
  const heldOf = (g) =>
    [...g.holdings.filter((h) => h.action !== "SOLD")].sort((a, b) => (b.weight || 0) - (a.weight || 0));
  const holdingKey = (h) => h.cusip + (h.put_call ? `|${h.put_call}` : "");
  const topWeight = (hs, n) => hs.slice(0, n).reduce((sum, h) => sum + (h.weight || 0), 0);

  /* 집중도 비교 스트립 — 같은 시장을 얼마나 좁고 깊게 겁는지 나란히 */
  function concStripHtml(A, B) {
    const ca = concentrationOf(A);
    const cb = concentrationOf(B);
    const scale = (c) =>
      c.count >= 200 ? "수백 종목 초소형" : c.count <= 20 ? "소수 종목 정예" : "중간 규모 분산";
    const card = (g, c) => `<div class="ccs-side">
      <div class="ccs-head"><span class="ccs-name">${esc(g.name_ko)}</span>${concBadge(c)}</div>
      <div class="ccs-meter" aria-hidden="true"><i style="width:${Math.max(2, Math.min(100, c.top5)).toFixed(1)}%"></i></div>
      <div class="ccs-sub">TOP5 ${c.top5.toFixed(1)}% · TOP1 ${c.top1.toFixed(1)}% · ${nf0.format(c.count)}종목 · ${scale(c)}</div>
    </div>`;
    const diff = Math.abs(ca.top5 - cb.top5);
    const deeper = ca.top5 > cb.top5 ? A : cb.top5 > ca.top5 ? B : null;
    const sa = styleOf(A.slug);
    const sb = styleOf(B.slug);
    const styleLine =
      sa && sb
        ? sa.key === sb.key
          ? ` 스타일은 둘 다 ${esc(sa.label)}.`
          : ` 스타일은 ${esc(sa.label)} vs ${esc(sb.label)}.`
        : "";
    const verdict =
      `${esc(A.name_ko)} 상위 5종목 <b>${ca.top5.toFixed(1)}%</b> vs ${esc(B.name_ko)} <b>${cb.top5.toFixed(
        1
      )}%</b> — ` +
      (deeper
        ? `<b>${esc(deeper.name_ko)}</b>가 ${diff.toFixed(1)}%p 더 좁고 깊게 겁니다.`
        : `집중도가 사실상 같습니다.`) +
      styleLine;
    return `<div class="cmp-conc-strip">${card(A, ca)}${card(B, cb)}<p class="ccs-verdict">${verdict}</p></div>`;
  }

  /* 전체 거장을 TOP5 집중도 순으로 — 비교 모달 안의 참조 보드 */
  function concBoardHtml(A, B) {
    const list = state.data.gurus
      .map((g) => ({ g, c: concentrationOf(g) }))
      .sort((x, y) => y.c.top5 - x.c.top5 || x.g.slug.localeCompare(y.g.slug));
    return `<div class="cmp-section">
      <div class="cmp-section-head"><h3>${state.data.gurus.length}명 집중도 순위</h3><span>상위 5종목 비중(TOP5) · 높을수록 소수 종목에 집중</span></div>
      <div class="conc-board">
        ${list
          .map(({ g, c }, i) => {
            const sb = styleOf(g.slug);
            return `<button class="conc-row${g.slug === A.slug ? " is-a" : ""}${
              g.slug === B.slug ? " is-b" : ""
            }" type="button" data-guru="${esc(g.slug)}" aria-haspopup="dialog" title="${esc(
              g.name_ko
            )} 포트폴리오 열기">
            <span class="cb-no">${i + 1}</span>
            <span class="cb-name">${esc(g.name_ko)}${sb ? `<small>${esc(sb.label)}</small>` : ""}</span>
            <span class="cb-meter" aria-hidden="true"><i style="width:${Math.max(
              2,
              Math.min(100, c.top5)
            ).toFixed(1)}%"></i></span>
            <span class="cb-val num">${c.top5.toFixed(1)}%</span>
            ${concBadge(c)}
          </button>`;
          })
          .join("")}
      </div>
    </div>`;
  }

  /* 종목 모달: 이 거장 포트폴리오에서 이 종목이 몇 번째 비중인지 */
  const rankCache = { tag: null, map: new Map() };
  function holdingRank(slug, key) {
    if (rankCache.tag !== state.agg) {
      rankCache.tag = state.agg;
      rankCache.map = new Map();
      const bySlug = new Map();
      state.agg.forEach((r) => {
        if (!(r.weight > 0)) return;
        let arr = bySlug.get(r.slug);
        if (!arr) bySlug.set(r.slug, (arr = []));
        arr.push(r);
      });
      bySlug.forEach((arr, s) => {
        arr.sort((a, b) => b.weight - a.weight);
        arr.forEach((r, i) => rankCache.map.set(`${s}|${r.key}`, i + 1));
      });
    }
    return rankCache.map.get(`${slug}|${key}`) || null;
  }

  function compareInit() {
    /* 16명이 되면서 셀렉트가 길어졌다 — 투자 스타일별 optgroup 으로 묶어 고르기 쉽게 */
    const optOf = (g) => `<option value="${esc(g.slug)}">${esc(g.name_ko)} · ${esc(g.fund_ko)}</option>`;
    const grouped = STYLES.map((st) => {
      const list = state.data.gurus.filter((g) => st.slugs.includes(g.slug));
      return list.length ? `<optgroup label="${esc(st.label)}">${list.map(optOf).join("")}</optgroup>` : "";
    }).join("");
    const rest = state.data.gurus.filter((g) => !styleOf(g.slug));
    const opts = grouped + (rest.length ? `<optgroup label="기타">${rest.map(optOf).join("")}</optgroup>` : "");
    const a = $("#cmpA");
    const b = $("#cmpB");
    a.innerHTML = opts;
    b.innerHTML = opts;
    a.value = state.compareA;
    b.value = state.compareB;
  }

  function renderCompare() {
    const A = state.gurusBySlug.get(state.compareA);
    const B = state.gurusBySlug.get(state.compareB);
    const body = $("#compareBody");
    if (!A || !B) {
      body.innerHTML = `<p class="cmp-empty">비교할 두 거장을 선택해 주세요.</p>`;
      return;
    }
    const ha = heldOf(A);
    const hb = heldOf(B);
    const mapA = new Map(ha.map((h) => [holdingKey(h), h]));
    const mapB = new Map(hb.map((h) => [holdingKey(h), h]));
    const common = ha
      .filter((h) => mapB.has(holdingKey(h)))
      .map((h) => ({ a: h, b: mapB.get(holdingKey(h)) }))
      .sort((x, y) => (y.a.weight || 0) + (y.b.weight || 0) - ((x.a.weight || 0) + (x.b.weight || 0)));
    const onlyA = ha.filter((h) => !mapB.has(holdingKey(h))).slice(0, 5);
    const onlyB = hb.filter((h) => !mapA.has(holdingKey(h))).slice(0, 5);

    const side = (g, held) => {
      const c = concentrationOf(g);
      const sb = styleOf(g.slug);
      return `<div class="cmp-side">
      <div class="cmp-side-name">${esc(g.name_ko)}<small>${esc(g.fund_ko)} · ${esc(g.quarter_ko)}</small>${sb ? `<span class="style-badge ${sb.cls}">${esc(sb.label)}</span>` : ""}</div>
      <div class="cmp-stats">
        <div class="cmp-stat"><span>총 평가액</span><strong class="num">${fmtUsd(g.total_value)}</strong></div>
        <div class="cmp-stat"><span>보유 종목</span><strong class="num">${nf0.format(g.position_count)}종목</strong></div>
        <div class="cmp-stat"><span>TOP5 집중도</span><span class="cmp-conc"><strong class="num">${c.top5.toFixed(1)}%</strong>${concBadge(c)}</span></div>
        <div class="cmp-stat"><span>TOP3 집중도</span><strong class="num">${topWeight(held, 3).toFixed(1)}%</strong></div>
        <div class="cmp-stat"><span>공통 보유</span><strong class="num">${common.length}종목</strong></div>
      </div>
    </div>`;
    };

    const cell = (h) => {
      const a = ACTION[h.action] || ACTION.HOLD;
      return `<span class="cmp-cell"><span class="cell-top"><span class="tag ${a.tag}">${a.label}</span><strong class="num">${weightLabel(h.weight)}</strong></span><em>${fmtUsd(h.value)}</em></span>`;
    };

    const commonRow = ({ a, b }) => {
      const key = holdingKey(a);
      const has = state.stockByKey.has(key);
      return `<button class="cmp-row" type="button" ${has ? `data-stock="${esc(key)}"` : "disabled"} aria-haspopup="dialog">
        <span class="cmp-name"><span class="nm">${esc(displayName(a))}</span>${a.ticker ? `<span class="tk">${esc(a.ticker)}</span>` : ""}${a.put_call ? `<span class="opt">${esc(a.put_call)}</span>` : ""}</span>
        ${cell(a)}${cell(b)}
      </button>`;
    };

    const uniq = (h, i) => {
      const key = holdingKey(h);
      const has = state.stockByKey.has(key);
      const a = ACTION[h.action] || ACTION.HOLD;
      return `<button class="cmp-item" type="button" ${has ? `data-stock="${esc(key)}"` : "disabled"} aria-haspopup="dialog">
        <span class="cmi-no">${i + 1}</span>
        <span class="cmi-name">${esc(displayName(h))}${h.put_call ? ` ${esc(h.put_call)}` : ""}</span>
        <span class="cmi-w">${weightLabel(h.weight)} <span class="tag ${a.tag}" style="margin-left:4px">${a.label}</span></span>
      </button>`;
    };

    body.innerHTML = `
      <div class="cmp-summary">${side(A, ha)}<div class="cmp-mid">VS</div>${side(B, hb)}</div>
      ${concStripHtml(A, B)}
      <div class="cmp-section">
        <div class="cmp-section-head"><h3>공통 보유 종목</h3><span>${common.length}종목 · 두 거장 모두 보유</span></div>
        ${
          common.length
            ? `<div class="cmp-table">
                <div class="cmp-row cmp-row--head"><span class="cmp-name">종목</span><span class="cmp-cell">${esc(A.name_ko)}</span><span class="cmp-cell">${esc(B.name_ko)}</span></div>
                ${common.map(commonRow).join("")}
              </div>`
            : `<p class="cmp-empty">이번 분기 공통으로 보유한 종목이 없습니다.</p>`
        }
      </div>
      <div class="cmp-section">
        <div class="cmp-section-head"><h3>각자만의 핵심 TOP 5</h3><span>공통 보유를 뺀 비중 상위 종목</span></div>
        <div class="cmp-unique">
          <div>
            <h4>${esc(A.name_ko)}만의 TOP5 <span>전체 ${ha.length}종목</span></h4>
            <div class="cmp-list">${onlyA.length ? onlyA.map(uniq).join("") : `<p class="cmp-empty">독자 보유 종목이 없습니다.</p>`}</div>
          </div>
          <div>
            <h4>${esc(B.name_ko)}만의 TOP5 <span>전체 ${hb.length}종목</span></h4>
            <div class="cmp-list">${onlyB.length ? onlyB.map(uniq).join("") : `<p class="cmp-empty">독자 보유 종목이 없습니다.</p>`}</div>
          </div>
        </div>
      </div>
      ${concBoardHtml(A, B)}`;
  }

  function openCompare() {
    if (!state.data) return;
    if (state.compareA === state.compareB) {
      const other = state.data.gurus.find((g) => g.slug !== state.compareA);
      if (other) state.compareB = other.slug;
    }
    compareInit();
    renderCompare();
    showCompare();
  }

  /* ---------------- URL 딥링크 · 공유 ----------------
     ?guru=buffett / ?stock=NVDA / ?compare=druckenmiller,dalio
     모달·드로어를 열고 닫을 때 history.replaceState 로 주소를 맞춘다. */
  const DEEP_KEYS = ["guru", "stock", "ticker", "compare"];

  const shareParamForStock = (s) => {
    const t = s && s.ticker ? String(s.ticker).toUpperCase() : "";
    return t && !s.put_call ? t : s ? s.key : "";
  };

  function buildDeepUrl(kind, value) {
    const u = new URL(location.href);
    DEEP_KEYS.forEach((k) => u.searchParams.delete(k));
    if (kind === "guru" && value) u.searchParams.set("guru", value);
    else if (kind === "stock" && value) u.searchParams.set("stock", value);
    else if (kind === "compare" && value) u.searchParams.set("compare", value);
    return u;
  }

  /* ?compare=a,b 의 쉼표는 읽기 좋게 남긴다 (URLSearchParams 의 %2C 대신) */
  const prettyHref = (u) => u.href.replace(/%2C/gi, ",");

  function currentShareUrl() {
    if ($("#stockModal").classList.contains("open") && state.stockKey) {
      const s = state.stockByKey.get(state.stockKey);
      return prettyHref(buildDeepUrl("stock", shareParamForStock(s) || state.stockKey));
    }
    if ($("#compareModal").classList.contains("open")) {
      return prettyHref(buildDeepUrl("compare", `${state.compareA},${state.compareB}`));
    }
    if (state.drawerSlug) return prettyHref(buildDeepUrl("guru", state.drawerSlug));
    return prettyHref(buildDeepUrl());
  }

  function syncUrl() {
    let next = buildDeepUrl();
    if ($("#stockModal").classList.contains("open") && state.stockKey) {
      const s = state.stockByKey.get(state.stockKey);
      next = buildDeepUrl("stock", shareParamForStock(s) || state.stockKey);
    } else if ($("#compareModal").classList.contains("open")) {
      next = buildDeepUrl("compare", `${state.compareA},${state.compareB}`);
    } else if ($("#guruDrawer").classList.contains("open") && state.drawerSlug) {
      next = buildDeepUrl("guru", state.drawerSlug);
    }
    const target = (next.pathname + next.search + next.hash).replace(/%2C/gi, ",");
    const now = location.pathname + location.search + location.hash;
    if (target !== now) history.replaceState(history.state, "", target);
  }

  function legacyCopy(text) {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.top = "-1000px";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch (_) {
      return false;
    }
  }

  async function copyShareLink() {
    const url = currentShareUrl();
    let ok = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(url);
        ok = true;
      }
    } catch (_) {
      ok = false;
    }
    if (!ok) ok = legacyCopy(url);
    toast(ok ? "링크 복사됨" : "링크를 복사하지 못했습니다");
  }

  /* ?stock= 값 — 종목 키(CUSIP), 티커, CUSIP 모두 받는다 */
  function resolveStockKey(param) {
    if (!param) return null;
    if (state.stockByKey.has(param)) return param;
    const t = String(param).toUpperCase();
    let cand = state.stocks.filter((s) => (s.ticker || "").toUpperCase() === t);
    if (!cand.length) cand = state.stocks.filter((s) => (s.cusip || "").toUpperCase() === t);
    if (!cand.length) return null;
    const common = cand.filter((s) => !s.put_call);
    return (common.length ? common : cand).sort(
      (a, b) => b.holder_count - a.holder_count || b.total_value - a.total_value
    )[0].key;
  }

  function applyDeepLink() {
    const q = new URLSearchParams(location.search);
    const stockParam = q.get("stock") || q.get("ticker");
    if (stockParam) {
      const key = resolveStockKey(stockParam);
      if (key) {
        openStock(key);
        return;
      }
    }
    const cmp = q.get("compare");
    if (cmp) {
      const [a, b] = cmp.split(",").map((s) => (s || "").trim().toLowerCase());
      if (state.gurusBySlug.has(a)) state.compareA = a;
      if (state.gurusBySlug.has(b)) state.compareB = b;
      if (state.compareA !== state.compareB) {
        openCompare();
        return;
      }
    }
    const guru = q.get("guru");
    if (guru && state.gurusBySlug.has(guru)) openGuru(guru);
  }

  /* ---------------- 열기/닫기 ---------------- */
  let lastFocus = null;
  let modalReturn = null;
  let briefReturn = null;

  function updateScrollLock() {
    const open =
      $("#stockModal").classList.contains("open") ||
      $("#guruDrawer").classList.contains("open") ||
      $("#compareModal").classList.contains("open") ||
      $("#briefModal").classList.contains("open");
    document.body.style.overflow = open ? "hidden" : "";
  }

  function showDrawer() {
    hideTip();
    lastFocus = lastFocus || document.activeElement;
    const d = $("#guruDrawer");
    const b = $("#drawerBackdrop");
    b.hidden = false;
    requestAnimationFrame(() => b.classList.add("open"));
    d.classList.add("open");
    d.setAttribute("aria-hidden", "false");
    updateScrollLock();
    syncUrl();
    $("#drawerClose").focus({ preventScroll: true });
  }
  function closeDrawer() {
    const d = $("#guruDrawer");
    const b = $("#drawerBackdrop");
    d.classList.remove("open");
    d.setAttribute("aria-hidden", "true");
    b.classList.remove("open");
    setTimeout(() => { if (!d.classList.contains("open")) b.hidden = true; }, 220);
    updateScrollLock();
    state.drawerSlug = null;
    syncUrl();
    if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
    lastFocus = null;
  }

  function showModal() {
    hideTip();
    modalReturn = document.activeElement;
    const m = $("#stockModal");
    const b = $("#stockBackdrop");
    b.hidden = false;
    requestAnimationFrame(() => b.classList.add("open"));
    m.classList.add("open");
    m.setAttribute("aria-hidden", "false");
    updateScrollLock();
    syncUrl();
    $("#stockClose").focus({ preventScroll: true });
  }
  function closeModal() {
    const m = $("#stockModal");
    const b = $("#stockBackdrop");
    m.classList.remove("open");
    m.setAttribute("aria-hidden", "true");
    b.classList.remove("open");
    setTimeout(() => { if (!m.classList.contains("open")) b.hidden = true; }, 200);
    updateScrollLock();
    state.stockKey = null;
    syncUrl();
    if (modalReturn && modalReturn.focus && document.contains(modalReturn)) modalReturn.focus({ preventScroll: true });
    modalReturn = null;
  }

  function showCompare() {
    hideTip();
    const m = $("#compareModal");
    const b = $("#compareBackdrop");
    b.hidden = false;
    requestAnimationFrame(() => b.classList.add("open"));
    m.classList.add("open");
    m.setAttribute("aria-hidden", "false");
    updateScrollLock();
    syncUrl();
    $("#compareClose").focus({ preventScroll: true });
  }
  function closeCompare() {
    const m = $("#compareModal");
    const b = $("#compareBackdrop");
    m.classList.remove("open");
    m.setAttribute("aria-hidden", "true");
    b.classList.remove("open");
    setTimeout(() => { if (!m.classList.contains("open")) b.hidden = true; }, 200);
    updateScrollLock();
    syncUrl();
    $("#compareOpen").focus({ preventScroll: true });
  }

  /* 관심종목 상세 브리핑 모달 */
  function showBrief() {
    hideTip();
    const m = $("#briefModal");
    const b = $("#briefBackdrop");
    if (!m || !b) return;
    briefReturn = document.activeElement;
    b.hidden = false;
    requestAnimationFrame(() => b.classList.add("open"));
    m.classList.add("open");
    m.setAttribute("aria-hidden", "false");
    updateScrollLock();
    $("#briefClose").focus({ preventScroll: true });
  }
  function closeBrief() {
    const m = $("#briefModal");
    const b = $("#briefBackdrop");
    if (!m || !b) return;
    m.classList.remove("open");
    m.setAttribute("aria-hidden", "true");
    b.classList.remove("open");
    setTimeout(() => { if (!m.classList.contains("open")) b.hidden = true; }, 200);
    updateScrollLock();
    if (briefReturn && briefReturn.focus && document.contains(briefReturn))
      briefReturn.focus({ preventScroll: true });
    briefReturn = null;
  }

  /* 드로어 탭 개수를 현재 필터에 맞게 다시 계산 */
  function refreshDrawerTabs(g) {
    $$("#guruDrawer .tab-btn").forEach((b) => {
      const n = drawerRows(g, b.dataset.filter).length;
      const cnt = b.querySelector(".cnt");
      if (cnt) cnt.textContent = n;
    });
  }

  /* 하단 종목 크로스체크 접기/펼치기 */
  function setStocksPanel(open) {
    state.stocksOpen = !!open;
    const panel = $("#stockPanel");
    const btn = $("#stockToggle");
    if (!panel || !btn) return;
    panel.hidden = !state.stocksOpen;
    btn.setAttribute("aria-expanded", String(state.stocksOpen));
    btn.textContent = state.stocksOpen
      ? "종목 탐색 접기"
      : `전체 종목 탐색 펼치기 (${nf0.format(state.data.meta.stock_count)}종목)`;
    if (state.stocksOpen && !panel.dataset.rendered) {
      renderStocks();
      panel.dataset.rendered = "1";
    }
  }

  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg;
    t.hidden = false;
    requestAnimationFrame(() => t.classList.add("show"));
    clearTimeout(toast._t);
    toast._t = setTimeout(() => {
      t.classList.remove("show");
      setTimeout(() => { t.hidden = true; }, 220);
    }, 1800);
  }

  /* ---------------- 테마 ---------------- */
  const THEME_KEY = "guru13f-theme";
  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    $$("[data-theme-icon]").forEach((el) => (el.textContent = theme === "dark" ? "🌙" : "☀️"));
    const meta = $('meta[name="color-scheme"]');
    if (meta) meta.setAttribute("content", theme === "dark" ? "dark light" : "light dark");
  }
  function initTheme() {
    let saved = null;
    try { saved = localStorage.getItem(THEME_KEY); } catch (_) {}
    const sys = window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
    applyTheme(saved || sys);
    $("#themeToggle").addEventListener("click", () => {
      const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
      applyTheme(next);
      try { localStorage.setItem(THEME_KEY, next); } catch (_) {}
    });
  }

  /* ---------------- 이벤트 ---------------- */
  function wire() {
    document.addEventListener("click", (e) => {
      const coreBtn = e.target.closest(".core-btn");
      if (coreBtn) {
        const on = coreBtn.dataset.core === "1";
        if (on !== state.coreOnly) {
          state.coreOnly = on;
          $$(".core-btn").forEach((b) => b.setAttribute("aria-pressed", String((b.dataset.core === "1") === state.coreOnly)));
          renderConsensus();
          renderRadar();
          renderBets();
        }
        return;
      }
      if (e.target.closest("#conflictMore")) {
        state.conflictOpen = !state.conflictOpen;
        renderConflicts();
        return;
      }
      if (e.target.closest("#streakMore")) {
        state.streakOpen = !state.streakOpen;
        renderStreaks();
        return;
      }
      const segBtn = e.target.closest(".radar-seg button");
      if (segBtn) {
        state.streakMin = Number(segBtn.dataset.minstreak) || 2;
        state.streakOpen = false;
        $$(".radar-seg button").forEach((b) =>
          b.setAttribute("aria-pressed", String(Number(b.dataset.minstreak) === state.streakMin))
        );
        renderStreaks();
        return;
      }
      if (e.target.closest("#holdingsCoreBtn")) {
        state.drawerCore = !state.drawerCore;
        state.drawerShown = 80;
        const g = state.gurusBySlug.get(state.drawerSlug);
        if (g) {
          refreshDrawerTabs(g);
          renderHoldings();
        }
        return;
      }
      if (e.target.closest("#stockToggle")) {
        setStocksPanel(!state.stocksOpen);
        return;
      }
      if (e.target.closest("#drawerCopy") || e.target.closest("#stockCopy") || e.target.closest("#compareCopy")) {
        copyShareLink();
        return;
      }
      const watchBtn = e.target.closest("[data-watch]");
      if (watchBtn && watchBtn.getAttribute("data-watch")) {
        e.preventDefault();
        toggleWatch(watchBtn.getAttribute("data-watch"));
        return;
      }
      const styleChip = e.target.closest(".style-chip");
      if (styleChip) {
        state.guruStyle = styleChip.dataset.style;
        renderGurus();
        return;
      }
      const guruBtn = e.target.closest("[data-guru]");
      const stockBtn = e.target.closest("[data-stock]");
      if (guruBtn) {
        const slug = guruBtn.getAttribute("data-guru");
        if (e.target.closest("#stockModal")) {
          closeModal();
          setTimeout(() => openGuru(slug), 200);
        } else if (e.target.closest("#compareModal")) {
          closeCompare();
          setTimeout(() => openGuru(slug), 200);
        } else if (e.target.closest("#briefModal")) {
          closeBrief();
          setTimeout(() => openGuru(slug), 200);
        } else {
          openGuru(slug);
        }
        return;
      }
      if (stockBtn) {
        if (e.target.closest("#briefModal")) closeBrief();
        openStock(stockBtn.getAttribute("data-stock"));
        hideSearch();
        return;
      }
      if (e.target.closest("#holdingsMore")) {
        state.drawerShown += 80;
        renderHoldings();
        return;
      }
      if (e.target.closest(".tab-btn")) {
        state.filter = e.target.closest(".tab-btn").dataset.filter;
        state.drawerShown = 80;
        renderHoldings();
        return;
      }
      const th = e.target.closest("th.sortable");
      if (th) {
        state.sort = th.dataset.sort;
        state.drawerShown = 80;
        renderHoldings();
        return;
      }
    });

    document.addEventListener("change", (e) => {
      if (e.target.id === "sortSelect") {
        state.sort = e.target.value;
        state.drawerShown = 80;
        renderHoldings();
      }
      if (e.target.id === "stockMinHolders") {
        state.minHolders = Number(e.target.value);
        state.shown = 24;
        renderStocks();
      }
      if (e.target.id === "stockSort") {
        state.stockSort = e.target.value;
        state.shown = 24;
        renderStocks();
      }
      if (e.target.id === "cmpA" || e.target.id === "cmpB") {
        const isA = e.target.id === "cmpA";
        let a = isA ? e.target.value : state.compareA;
        let b = isA ? state.compareB : e.target.value;
        if (a === b) {
          const other = state.data.gurus.find((g) => g.slug !== e.target.value);
          if (other) {
            if (isA) b = other.slug;
            else a = other.slug;
            $("#cmpA").value = a;
            $("#cmpB").value = b;
          }
        }
        state.compareA = a;
        state.compareB = b;
        renderCompare();
        syncUrl();
      }
    });

    $("#drawerClose").addEventListener("click", closeDrawer);
    $("#drawerBackdrop").addEventListener("click", closeDrawer);
    $("#stockClose").addEventListener("click", closeModal);
    $("#stockBackdrop").addEventListener("click", closeModal);
    $("#compareOpen").addEventListener("click", openCompare);
    $("#compareClose").addEventListener("click", closeCompare);
    $("#compareBackdrop").addEventListener("click", closeCompare);

    // 관심종목 브리핑 — 상단 바 접기/펼치기 + 상세 모달
    const briefToggle = $("#briefToggle");
    if (briefToggle) briefToggle.addEventListener("click", () => setBriefOpen(!state.briefOpen));
    const briefMore = $("#briefMore");
    if (briefMore) briefMore.addEventListener("click", openBrief);
    const briefClose = $("#briefClose");
    if (briefClose) briefClose.addEventListener("click", closeBrief);
    const briefBackdrop = $("#briefBackdrop");
    if (briefBackdrop) briefBackdrop.addEventListener("click", closeBrief);

    $("#stockMore").addEventListener("click", () => {
      state.shown += 24;
      renderStocks();
    });

    // 검색 — 상단 빠른 검색과 종목 역추적 바가 같은 자동완성 엔진을 쓴다
    const input = $("#searchInput");
    typeahead(input, $("#searchResults"));
    typeahead($("#reverseInput"), $("#reverseResults"));

    const rInput = $("#reverseInput");
    const rClear = $("#reverseClear");
    if (rClear) {
      rClear.addEventListener("click", () => {
        rInput.value = "";
        rClear.hidden = true;
        hideSearch();
        rInput.focus();
      });
    }
    const jump = $("#reverseJump");
    if (jump) {
      jump.addEventListener("click", () => {
        const sec = $("#reverseSection");
        if (sec) sec.scrollIntoView({ behavior: "smooth", block: "center" });
        setTimeout(() => rInput.focus({ preventScroll: true }), 260);
      });
    }

    document.addEventListener("click", (e) => {
      const boxes = [
        [$("#searchResults"), ".topbar .search"],
        [$("#reverseResults"), ".reverse-search"],
      ];
      boxes.forEach(([box, wrapSel]) => {
        if (!box || box.hidden) return;
        if (e.target.closest(wrapSel)) return;
        hideBox(box);
      });
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        if ($("#stockModal").classList.contains("open")) closeModal();
        else if ($("#compareModal").classList.contains("open")) closeCompare();
        else if ($("#briefModal").classList.contains("open")) closeBrief();
        else if ($("#guruDrawer").classList.contains("open")) closeDrawer();
        else hideSearch();
      }
      if (e.key === "/" && document.activeElement !== input) {
        const tag = (document.activeElement.tagName || "").toLowerCase();
        if (tag === "input" || tag === "textarea" || tag === "select") return;
        e.preventDefault();
        input.focus();
        input.select();
      }
    });

    // 차트·도넛 툴팁 (마우스 호버 / 터치 탭)
    document.addEventListener("pointermove", (e) => {
      const t = e.target && e.target.closest ? e.target.closest("[data-tip]") : null;
      if (!t) {
        hideTip();
        return;
      }
      showTip(t.getAttribute("data-tip"), e.clientX, e.clientY);
    });
    document.addEventListener("pointerdown", (e) => {
      const t = e.target && e.target.closest ? e.target.closest("[data-tip]") : null;
      if (!t) {
        hideTip();
        return;
      }
      const r = t.getBoundingClientRect();
      showTip(t.getAttribute("data-tip"), r.left + r.width / 2, r.top);
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") hideTip();
    });
    window.addEventListener("scroll", hideTip, { passive: true });
  }

  function hideBox(box) {
    if (!box) return;
    box.hidden = true;
    box.innerHTML = "";
  }

  function hideSearch() {
    hideBox($("#searchResults"));
    hideBox($("#reverseResults"));
    state.results = [];
    state.activeResult = -1;
    state.resultsBox = null;
  }

  /* ---------------- 시작 ---------------- */
  async function init() {
    initTheme();
    wire();
    try {
      await load();
    } catch (err) {
      console.error(err);
      $("#statGrid").innerHTML = `<div class="stat" style="grid-column:1/-1">
        <div class="stat-label">데이터를 불러오지 못했습니다</div>
        <div class="stat-value" style="font-size:15px">data/portfolios.json</div>
        <div class="stat-sub">로컬에서 파일로 열었다면 간단한 웹 서버로 열어 주세요. (예: python3 -m http.server)</div>
      </div>`;
      return;
    }
    state.watchlist = loadWatchlist();
    state.briefOpen = loadBriefOpen();
    syncTopbarHeight();
    window.addEventListener("resize", syncTopbarHeight);
    const topbarEl = document.querySelector(".topbar");
    if (topbarEl && typeof ResizeObserver === "function")
      new ResizeObserver(syncTopbarHeight).observe(topbarEl);
    renderHero();
    renderStyleFilters();
    renderWatch();
    renderConsensus();
    renderAggregate();
    renderRadar();
    renderBets();
    renderGurus();
    renderQuickChips();
    setStocksPanel(false);
    applyDeepLink();
    document.documentElement.dataset.ready = "1";
  }

  document.addEventListener("DOMContentLoaded", init);
})();
