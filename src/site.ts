/**
 * The static site: `index.html` (eval summary strip, task/model filters, Cards + Eval Table views),
 * one `entries/<slug>/index.html` per entry (interactive 3D viewer, eval scorecard, group peers,
 * params, downloads, provenance), `index.json` for machines and `style.css`.
 * Plain strings, no framework; every interpolated value goes through `esc`.
 */
import type { Entry } from "./entry.ts";
import type { Param } from "./generators.ts";
import type { SiteFile } from "./media.ts";
import { DEFAULT_COUNT, type Selection } from "./select.ts";

export const MODEL_VIEWER = "https://cdn.jsdelivr.net/npm/@google/model-viewer@4.4.0/dist/model-viewer.min.js";
export const INDEX_FORMAT = 1;

/** A built entry: what the site knows about it. Paths are relative to the site root. */
export interface SiteEntry {
  entry: Entry;
  params: Param[];
  generatorHomepage: string;
  files: Partial<Record<SiteFile | "source", { path: string; bytes: number }>>;
  /** Whether the gallery shows it by default, and why (`select.ts`). */
  selection: Selection;
}

export function esc(text: unknown): string {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const SAFE_SCHEMES = new Set(["http", "https", "mailto"]);

/** A URL is safe with no scheme (relative, `#anchor`) or with http, https or mailto. */
export function isSafeUrl(url: string): boolean {
  const decoded = url
    .replace(/&#x([0-9a-f]+);?/gi, (_, h: string) => String.fromCodePoint(Number.parseInt(h, 16)))
    .replace(/&#(\d+);?/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(
      /&(amp|quot|lt|gt|apos|colon|tab|newline);/gi,
      (_, n: string) =>
        ({ amp: "&", quot: '"', lt: "<", gt: ">", apos: "'", colon: ":", tab: "", newline: "" })[n.toLowerCase()] ?? "",
    )
    // eslint-disable-next-line no-control-regex -- control characters can hide a scheme
    .replace(/[\u0000-\u0020\u007f-\u009f]/g, "");
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(decoded);
  return !scheme || SAFE_SCHEMES.has(scheme[1]!.toLowerCase());
}

/**
 * Markdown to HTML with raw HTML escaped and links and images limited to safe URLs (descriptions
 * come from agent replies; Bun's renderer keeps `javascript:` and `data:` URLs as they are).
 */
export function markdown(text: string): string {
  const html = Bun.markdown.html(text, { noHtmlBlocks: true, noHtmlSpans: true });
  return html.replace(/\b(href|src)="([^"]*)"/g, (all, attr: string, url: string) =>
    isSafeUrl(url) ? all : `${attr}="#"`,
  );
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** The first sentence or so of the description, as plain text, for cards and `<meta>`. */
export function summary(description: string, max = 200): string {
  const plain = description
    .split(/\n\s*\n/)[0]!
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*`#>]/g, "")
    .replace(/(?<![\p{L}\p{N}])_+|_+(?![\p{L}\p{N}])/gu, "")
    .replace(/\s+/g, " ")
    .trim();
  return plain.length <= max ? plain : `${plain.slice(0, max - 1).replace(/\s+\S*$/, "")}…`;
}

/**
 * The machine-readable index: every entry that is not hidden, with what a reader needs to filter
 * itself (score, group, featured, rating, checks, model) and `default`, what the gallery shows
 * first. File paths are relative to the site root.
 */
export function indexJson(entries: SiteEntry[], generated = new Date().toISOString()): string {
  const data = {
    format: INDEX_FORMAT,
    generated,
    count: entries.length,
    entries: entries.map(({ entry, params, files, selection }) => ({
      slug: entry.slug,
      name: entry.meta.name,
      kind: entry.meta.kind,
      tags: entry.meta.tags,
      summary: summary(entry.description),
      description: entry.description,
      generator: entry.meta.generator,
      license: entry.meta.license,
      added: entry.meta.added,
      default: selection.default,
      score: entry.meta.judge?.score ?? null,
      group: entry.meta.group ?? null,
      featured: entry.meta.featured ?? false,
      rating: entry.meta.rating ?? null,
      model: entry.meta.source ? { variant: entry.meta.source.variant, agent: entry.meta.source.agent ?? null } : null,
      source: entry.meta.source ?? null,
      judge: entry.meta.judge ?? null,
      checks: entry.meta.checks ?? null,
      params,
      page: `entries/${entry.slug}/`,
      files,
    })),
  };
  return `${JSON.stringify(data, null, 2)}\n`;
}

const THEME_INIT = `<script>(()=>{try{const s=localStorage.getItem("slopables-theme");if(s?s==="dark":matchMedia("(prefers-color-scheme:dark)").matches)document.documentElement.dataset.theme="dark"}catch{}})()</script>`;

const THEME_TOGGLE_SCRIPT = `<script>(()=>{const b=document.getElementById("theme-toggle");if(!b)return;const sync=()=>{b.textContent=document.documentElement.dataset.theme==="dark"?"☀ Light":"☾ Dark"};sync();b.addEventListener("click",()=>{const d=document.documentElement.dataset.theme==="dark";if(d){delete document.documentElement.dataset.theme;try{localStorage.setItem("slopables-theme","light")}catch{}}else{document.documentElement.dataset.theme="dark";try{localStorage.setItem("slopables-theme","dark")}catch{}}sync()})})()</script>`;

function topbar(root: string): string {
  return `<nav class="topbar" aria-label="Site navigation">
<div class="wrap topbar-inner">
<a class="brand" href="${esc(root || "./")}">
<span class="brand-mark" aria-hidden="true">S</span>
<span>Slopables</span>
<span class="brand-sub">CAD Eval Library</span>
</a>
<div class="nav-actions">
<a class="nav-link" href="${esc(root || "./")}">Gallery</a>
<a class="nav-link" href="${esc(root)}index.json">index.json</a>
<button type="button" class="icon-btn" id="theme-toggle" aria-label="Toggle color theme">Theme</button>
</div>
</div>
</nav>`;
}

function page(title: string, root: string, body: string, head = ""): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><rect width='32' height='32' rx='8' fill='%230f766e'/><text x='16' y='22' text-anchor='middle' fill='white' font-family='sans-serif' font-weight='900' font-size='18'>S</text></svg>">
<link rel="stylesheet" href="${esc(root)}style.css">
${THEME_INIT}
${head}</head>
<body>
${topbar(root)}
${body}
<footer class="site-footer">
<div class="wrap footer-inner">
<span>Slopables · Parametric CAD objects generated by AI agents, ranked by blind LLM judge</span>
<span>Machine index: <a href="${esc(root)}index.json"><code>index.json</code></a></span>
</div>
</footer>
${THEME_TOGGLE_SCRIPT}
</body>
</html>
`;
}

function modelLabel(entry: Entry): string {
  const raw = (entry.meta.source?.agent || entry.meta.source?.variant)?.trim().replace(/\s+/g, " ");
  if (!raw) return "Unknown";
  return raw.replace(/^claude-code\s+/i, "Claude ").replace(/\b([a-z])/g, (m) => m.toUpperCase());
}

function modelKey(entry: Entry): string {
  return modelLabel(entry).toLowerCase();
}

function scoreTone(score: number | undefined): string {
  if (score === undefined) return "neutral";
  if (score >= 65) return "high";
  if (score >= 45) return "mid";
  return "low";
}

function hasMotionParam(params: Param[]): boolean {
  return params.some((p) => p.name === "motion");
}

const searchText = (e: Entry) =>
  [
    e.meta.name,
    e.meta.kind,
    e.meta.group ?? "",
    e.meta.source?.task ?? "",
    e.meta.source?.experiment ?? "",
    e.meta.source?.variant ?? "",
    e.meta.source?.agent ?? "",
    e.meta.generator,
    ...e.meta.tags,
    summary(e.description, 400),
  ]
    .join(" ")
    .toLowerCase();

const tagList = (tags: string[], root: string, link: boolean) =>
  tags.length
    ? `<ul class="tags">${tags
        .map((t) =>
          link ? `<li><a href="${esc(root)}?q=${encodeURIComponent(t)}">#${esc(t)}</a></li>` : `<li>#${esc(t)}</li>`,
        )
        .join("")}</ul>`
    : "";

/** The gallery order: featured first, then by judge score, then by name. */
export function galleryOrder(entries: SiteEntry[]): SiteEntry[] {
  return [...entries].sort(
    (a, b) =>
      Number(b.entry.meta.featured ?? false) - Number(a.entry.meta.featured ?? false) ||
      (b.entry.meta.judge?.score ?? -1) - (a.entry.meta.judge?.score ?? -1) ||
      a.entry.meta.name.localeCompare(b.entry.meta.name),
  );
}

interface ModelStat {
  key: string;
  label: string;
  count: number;
  meanScore: number | null;
  wins: number;
}

function computeModelStats(entries: SiteEntry[]): ModelStat[] {
  // Judge scores are centred per (experiment, task): only comparisons with at least two distinct
  // models say anything about how models compare to each other.
  const modelsPerTask = new Map<string, Set<string>>();
  for (const { entry } of entries) {
    const s = entry.meta.source;
    if (!s || entry.meta.judge?.score === undefined) continue;
    const taskKey = `${s.experiment}\0${s.task}`;
    const set = modelsPerTask.get(taskKey) ?? new Set<string>();
    set.add(modelKey(entry));
    modelsPerTask.set(taskKey, set);
  }

  const map = new Map<string, { label: string; scores: number[]; wins: number; count: number }>();
  for (const { entry } of entries) {
    const s = entry.meta.source;
    if (!s) continue;
    const key = modelKey(entry);
    const cur = map.get(key) ?? { label: modelLabel(entry), scores: [], wins: 0, count: 0 };
    cur.count++;
    const comparable = (modelsPerTask.get(`${s.experiment}\0${s.task}`)?.size ?? 0) >= 2;
    if (comparable) {
      if (entry.meta.judge?.score !== undefined) cur.scores.push(entry.meta.judge.score);
      if (entry.meta.judge?.rank === 1) cur.wins++;
    }
    map.set(key, cur);
  }
  return [...map.entries()]
    .map(([key, v]) => ({
      key,
      label: v.label,
      count: v.count,
      meanScore: v.scores.length ? Math.round(v.scores.reduce((a, b) => a + b, 0) / v.scores.length) : null,
      wins: v.wins,
    }))
    .sort((a, b) => (b.meanScore ?? -1) - (a.meanScore ?? -1) || b.count - a.count || a.label.localeCompare(b.label));
}

function evalOverviewHtml(entries: SiteEntry[]): string {
  if (!entries.length) return "";
  const models = computeModelStats(entries);
  if (!models.length) return "";
  const cards = models
    .map((m) => {
      const bar =
        m.meanScore !== null
          ? `<div class="score-track"><div class="score-fill tone-${scoreTone(m.meanScore)}" style="width:${m.meanScore}%"></div></div>`
          : "";
      const winsText = m.wins > 0 ? `<span class="model-win">#1 ×${m.wins}</span>` : "";
      const countText = `${m.count} ${m.count === 1 ? "object" : "objects"}`;
      const metrics =
        m.meanScore !== null
          ? `<div class="model-metrics">
<div><span class="metric-big">${esc(m.meanScore)}</span><span class="metric-unit">avg judge</span></div>
<div class="model-sub">${esc(countText)}</div>
</div>`
          : `<div class="model-metrics">
<div><span class="metric-big">${esc(m.count)}</span><span class="metric-unit">${m.count === 1 ? "object" : "objects"}</span></div>
<div class="model-sub">Not compared across models</div>
</div>`;
      return `<button type="button" class="model-card" data-model-pick="${esc(m.key)}" aria-pressed="false">
<div class="model-card-top">
<span class="model-name">${esc(m.label)}</span>
${winsText}
</div>
${metrics}
${bar}
</button>`;
    })
    .join("\n");
  return `<section class="eval-strip" aria-label="Model eval summary">
<div class="eval-strip-head">
<h2>Eval Results by Model</h2>
<span class="muted small">Click a model to filter · Judge score 50 = typical run of its task (Plackett-Luce)</span>
</div>
<div class="model-grid">
${cards}
</div>
</section>`;
}

export function indexHtml(entries: SiteEntry[]): string {
  const ordered = galleryOrder(entries);
  const total = ordered.length;
  const byDefault = ordered.filter((e) => e.selection.default).length;
  const tasks = [
    ...new Set(ordered.map((e) => e.entry.meta.source?.task).filter((t): t is string => Boolean(t))),
  ].sort();
  const experiments = new Set(ordered.map((e) => e.entry.meta.source?.experiment).filter(Boolean)).size;
  const modelsCount = computeModelStats(ordered).length;

  const taskTabs = tasks.length
    ? `<div class="seg-tabs" role="tablist" aria-label="Filter by eval task">
<button type="button" role="tab" class="seg-btn is-active" data-task-tab="all">All tasks <span class="tab-n">${total}</span></button>
${tasks
  .map((t) => {
    const n = ordered.filter((e) => e.entry.meta.source?.task === t).length;
    return `<button type="button" role="tab" class="seg-btn" data-task-tab="${esc(t)}">${esc(t)} <span class="tab-n">${n}</span></button>`;
  })
  .join("\n")}
</div>`
    : "";

  const cards = ordered
    .map(({ entry, params, files, selection }) => {
      const m = entry.meta;
      const thumb = files.thumbnail
        ? `<img class="card-img" src="${esc(files.thumbnail.path)}" width="400" height="300" loading="lazy" alt="${esc(m.name)}"${files.turntable ? ` data-anim="${esc(files.turntable.path)}"` : ""}>`
        : `<div class="noimg"></div>`;
      const score = m.judge?.score;
      const tone = scoreTone(score);
      const rank = m.judge?.rank && m.judge?.of ? `#${m.judge.rank}/${m.judge.of}` : "";
      const isWinner = m.judge?.rank === 1;
      const task = m.source?.task ?? "";
      const model = modelLabel(entry);
      const checks = m.checks ? `${m.checks.passed}/${m.checks.total}` : "";
      const motion = hasMotionParam(params);
      const reasonNote = selection.default && !selection.reason.startsWith("variant of") ? "" : selection.reason;

      return `<a class="card${selection.default ? "" : " weak"}" href="entries/${esc(entry.slug)}/" data-item="1" data-default="${selection.default ? 1 : 0}" data-task="${esc(task)}" data-model="${esc(modelKey(entry))}" data-score="${score ?? -1}" data-rank="${m.judge?.rank ?? 999}" data-params="${params.length}" data-name="${esc(m.name.toLowerCase())}" data-featured="${m.featured ? 1 : 0}" data-search="${esc(searchText(entry))}">
<div class="card-stage">
${thumb}
<div class="stage-badges">
${motion ? `<span class="stage-pill">⟳ Motion</span>` : ""}
<span class="stage-pill">3D</span>
</div>
</div>
<div class="card-body">
<div class="card-top-row">
<div class="pill-group">
${task ? `<span class="pill pill-task">${esc(task)}</span>` : ""}
<span class="pill pill-model">${esc(model)}</span>
</div>
${m.featured ? `<span class="star" title="Featured">★</span>` : ""}
</div>
<h3 class="card-name">${esc(m.name)}</h3>
<p class="card-kind">${esc(m.kind || summary(entry.description, 90))}</p>
<div class="eval-box">
<div class="eval-box-top">
<span class="eval-score tone-${tone}">${score !== undefined ? `Judge ${score}` : "Unjudged"}</span>
<span class="eval-rank${isWinner ? " is-win" : ""}">${esc(rank)}</span>
</div>
${score !== undefined ? `<div class="score-track"><div class="score-fill tone-${tone}" style="width:${score}%"></div></div>` : ""}
<div class="eval-foot">
<span>${checks ? `✓ ${esc(checks)} checks` : ""}${checks && params.length ? " · " : ""}${params.length ? `${params.length} params` : ""}</span>
${reasonNote ? `<span class="reason-pill">${esc(reasonNote)}</span>` : ""}
</div>
</div>
${tagList(m.tags, "", false)}
</div>
</a>`;
    })
    .join("\n");

  const tableRows = ordered
    .map(({ entry, params, files, selection }) => {
      const m = entry.meta;
      const score = m.judge?.score;
      const tone = scoreTone(score);
      const rank = m.judge?.rank && m.judge?.of ? `#${m.judge.rank} / ${m.judge.of}` : "—";
      const task = m.source?.task ?? "";
      const exp = m.source?.experiment ?? "—";
      const checks = m.checks ? `${m.checks.passed}/${m.checks.total}` : "—";
      const thumb = files.thumbnail
        ? `<img class="tbl-thumb" src="${esc(files.thumbnail.path)}" width="72" height="54" loading="lazy" alt=""${files.turntable ? ` data-anim="${esc(files.turntable.path)}"` : ""}>`
        : `<div class="tbl-thumb noimg"></div>`;
      const reason =
        selection.default && !selection.reason.startsWith("variant of")
          ? ""
          : `<div class="tbl-reason">${esc(selection.reason)}</div>`;
      const dlLinks = (["step", "3mf", "glb"] as const)
        .filter((k) => files[k])
        .map((k) => `<a class="dl-chip" href="${esc(files[k]!.path)}" download>${esc(k.toUpperCase())}</a>`)
        .join("");

      return `<tr class="eval-row${selection.default ? "" : " weak"}" data-row="1" data-default="${selection.default ? 1 : 0}" data-task="${esc(task)}" data-model="${esc(modelKey(entry))}" data-score="${score ?? -1}" data-rank="${m.judge?.rank ?? 999}" data-params="${params.length}" data-name="${esc(m.name.toLowerCase())}" data-featured="${m.featured ? 1 : 0}" data-search="${esc(searchText(entry))}">
<td class="col-preview"><a href="entries/${esc(entry.slug)}/">${thumb}</a></td>
<td class="col-name">
<a class="row-title" href="entries/${esc(entry.slug)}/">${esc(m.name)}</a>${m.featured ? ` <span class="star" title="Featured">★</span>` : ""}
<div class="row-sub">${esc(m.kind)}${hasMotionParam(params) ? " · ⟳ motion" : ""}</div>
${reason}
</td>
<td>${task ? `<span class="pill pill-task">${esc(task)}</span>` : "—"}<div class="row-exp">${esc(exp)}</div></td>
<td><span class="pill pill-model">${esc(modelLabel(entry))}</span><div class="row-exp">${esc(m.generator)}</div></td>
<td class="col-score">
${
  score !== undefined
    ? `<div class="tbl-score-wrap"><span class="eval-score tone-${tone}">${score}</span><div class="score-track"><div class="score-fill tone-${tone}" style="width:${score}%"></div></div></div>`
    : `<span class="muted">—</span>`
}
</td>
<td class="num"><span class="eval-rank${m.judge?.rank === 1 ? " is-win" : ""}">${esc(rank)}</span></td>
<td class="num"><span class="checks-ok">${esc(checks)}</span></td>
<td class="num">${params.length}</td>
<td class="col-dl">${dlLinks}</td>
</tr>`;
    })
    .join("\n");

  const body = `<header class="wrap hero">
<div class="hero-copy">
<p class="eyebrow">Parametric CAD · Agent Eval Showcase</p>
<h1>Slopables</h1>
<p class="hero-lead">Parametric 3D objects designed by AI agents during open-ended <a href="https://phil65.github.io/formcad/">formcad</a> evals — every piece carries its model, task, geometry checks, blind LLM judge score, interactive 3D view, and STEP / 3MF / GLB downloads.</p>
</div>
<div class="hero-stats">
<div class="kpi"><span class="kpi-num">${total}</span><span class="kpi-label">Objects</span></div>
<div class="kpi"><span class="kpi-num">${modelsCount}</span><span class="kpi-label">Models</span></div>
<div class="kpi"><span class="kpi-num">${tasks.length}</span><span class="kpi-label">Tasks</span></div>
<div class="kpi"><span class="kpi-num">${experiments}</span><span class="kpi-label">Evals</span></div>
</div>
</header>
<main class="wrap main-index">
${evalOverviewHtml(ordered)}
<section class="toolbar" aria-label="Filter and view controls">
<div class="toolbar-left">
${taskTabs}
</div>
<div class="toolbar-right">
<input type="search" id="filter" placeholder="Filter name, kind, model, group… (/)" autocomplete="off"${total ? "" : " disabled"}>
<select id="sort" aria-label="Sort objects"${total ? "" : " disabled"}>
<option value="curated">Curated</option>
<option value="score">Judge score</option>
<option value="rank">Best rank</option>
<option value="params">Most params</option>
<option value="name">Name (A–Z)</option>
</select>
<div class="seg-tabs view-switch" role="group" aria-label="View mode">
<button type="button" class="seg-btn is-active" data-view="cards">Cards</button>
<button type="button" class="seg-btn" data-view="table">Eval Table</button>
</div>
<label class="check-all"><input type="checkbox" id="all"${total ? "" : " disabled"}> Show all (${total})</label>
</div>
</section>
<div class="status-bar">
<span id="count" class="muted"></span>
<span class="muted small">Default: top ${DEFAULT_COUNT} (featured, then best per group, then variants; ${byDefault} of ${total}). Hover thumbnails for turntables.</span>
</div>
<div id="view-cards" class="grid">
${cards}
</div>
<div id="view-table" class="table-card" hidden>
<div class="table-scroll">
<table class="eval-table">
<thead>
<tr>
<th>Preview</th>
<th>Object</th>
<th>Task</th>
<th>Model</th>
<th>Judge</th>
<th class="num">Rank</th>
<th class="num">Checks</th>
<th class="num">Params</th>
<th>Export</th>
</tr>
</thead>
<tbody id="eval-tbody">
${tableRows}
</tbody>
</table>
</div>
</div>
<p id="empty" class="empty"${total ? " hidden" : ""}>${total ? "Nothing matches these filters." : "The library is empty so far."}</p>
</main>
<script>
(() => {
  const input = document.getElementById("filter");
  const all = document.getElementById("all");
  const sortSel = document.getElementById("sort");
  const grid = document.getElementById("view-cards");
  const tableWrap = document.getElementById("view-table");
  const tbody = document.getElementById("eval-tbody");
  const cards = [...document.querySelectorAll("[data-item]")];
  const rows = [...document.querySelectorAll("[data-row]")];
  const taskBtns = [...document.querySelectorAll("[data-task-tab]")];
  const modelBtns = [...document.querySelectorAll("[data-model-pick]")];
  const viewBtns = [...document.querySelectorAll("[data-view]")];

  let activeTask = "all";
  let activeModel = "all";
  let activeView = "cards";

  function cmp(a, b) {
    const mode = sortSel?.value || "curated";
    if (mode === "score") return Number(b.dataset.score) - Number(a.dataset.score) || a.dataset.name.localeCompare(b.dataset.name);
    if (mode === "rank") return Number(a.dataset.rank) - Number(b.dataset.rank) || Number(b.dataset.score) - Number(a.dataset.score);
    if (mode === "params") return Number(b.dataset.params) - Number(a.dataset.params) || Number(b.dataset.score) - Number(a.dataset.score);
    if (mode === "name") return a.dataset.name.localeCompare(b.dataset.name);
    return Number(b.dataset.featured) - Number(a.dataset.featured) || Number(b.dataset.score) - Number(a.dataset.score) || a.dataset.name.localeCompare(b.dataset.name);
  }

  function syncButtons() {
    for (const b of taskBtns) b.classList.toggle("is-active", b.dataset.taskTab === activeTask);
    for (const b of modelBtns) {
      const on = b.dataset.modelPick === activeModel;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    }
    for (const b of viewBtns) b.classList.toggle("is-active", b.dataset.view === activeView);
    if (grid) grid.hidden = activeView !== "cards";
    if (tableWrap) tableWrap.hidden = activeView !== "table";
  }

  function apply() {
    if (grid) [...cards].sort(cmp).forEach((el) => grid.appendChild(el));
    if (tbody) [...rows].sort(cmp).forEach((el) => tbody.appendChild(el));
    const words = (input?.value || "").toLowerCase().trim().split(/\\s+/).filter(Boolean);
    const hasFilter = words.length > 0 || activeTask !== "all" || activeModel !== "all";
    let shown = 0;

    const match = (el) => {
      const defOk = all?.checked || hasFilter || el.dataset.default === "1";
      const taskOk = activeTask === "all" || el.dataset.task === activeTask;
      const modelOk = activeModel === "all" || el.dataset.model === activeModel;
      const qOk = words.every((w) => (el.dataset.search || "").includes(w));
      return defOk && taskOk && modelOk && qOk;
    };

    for (const el of cards) {
      const hit = match(el);
      el.hidden = !hit;
      if (hit) shown++;
    }
    for (const el of rows) el.hidden = !match(el);

    const countEl = document.getElementById("count");
    if (countEl) countEl.textContent = cards.length ? shown + " of " + cards.length + " shown" : "";
    const emptyEl = document.getElementById("empty");
    if (emptyEl && cards.length) emptyEl.hidden = shown > 0;

    const url = new URL(location.href);
    if (input?.value) url.searchParams.set("q", input.value); else url.searchParams.delete("q");
    if (all?.checked) url.searchParams.set("all", "1"); else url.searchParams.delete("all");
    if (activeTask !== "all") url.searchParams.set("task", activeTask); else url.searchParams.delete("task");
    if (activeModel !== "all") url.searchParams.set("model", activeModel); else url.searchParams.delete("model");
    if (activeView !== "cards") url.searchParams.set("view", activeView); else url.searchParams.delete("view");
    if (sortSel && sortSel.value !== "curated") url.searchParams.set("sort", sortSel.value); else url.searchParams.delete("sort");
    history.replaceState(null, "", url);
  }

  const params = new URLSearchParams(location.search);
  if (input) input.value = params.get("q") ?? "";
  if (all) all.checked = params.get("all") === "1";
  const qTask = params.get("task");
  if (qTask && taskBtns.some((b) => b.dataset.taskTab === qTask)) activeTask = qTask;
  const qModel = params.get("model");
  if (qModel && modelBtns.some((b) => b.dataset.modelPick === qModel)) activeModel = qModel;
  const qView = params.get("view");
  if (qView === "table" || qView === "cards") activeView = qView;
  const qSort = params.get("sort");
  if (sortSel && qSort && [...sortSel.options].some((o) => o.value === qSort)) sortSel.value = qSort;

  syncButtons();
  apply();

  input?.addEventListener("input", apply);
  all?.addEventListener("change", apply);
  sortSel?.addEventListener("change", apply);
  for (const b of taskBtns) b.addEventListener("click", () => { activeTask = b.dataset.taskTab || "all"; syncButtons(); apply(); });
  for (const b of modelBtns) b.addEventListener("click", () => { activeModel = activeModel === b.dataset.modelPick ? "all" : (b.dataset.modelPick || "all"); syncButtons(); apply(); });
  for (const b of viewBtns) b.addEventListener("click", () => { activeView = b.dataset.view || "cards"; syncButtons(); apply(); });

  window.addEventListener("keydown", (e) => {
    if (e.key === "/" && document.activeElement !== input && !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName || "")) {
      e.preventDefault();
      input?.focus();
    }
  });

  for (const img of document.querySelectorAll("img[data-anim]")) {
    const still = img.src;
    const host = img.closest(".card") || img.closest("tr");
    if (!host) continue;
    host.addEventListener("mouseenter", () => { img.src = img.dataset.anim; });
    host.addEventListener("mouseleave", () => { img.src = still; });
  }
})();
</script>`;
  return page("Slopables · Parametric CAD Eval Library", "", body);
}

function fmtValue(v: unknown): string {
  if (typeof v === "number") return String(Number.isInteger(v) ? v : Number(v.toPrecision(6)));
  return String(v ?? "");
}

function paramsTable(params: Param[]): string {
  if (!params.length) return `<p class="muted">No params with ranges.</p>`;
  const rows = params
    .map((p) => {
      const range = p.min !== undefined && p.max !== undefined ? `${fmtValue(p.min)} – ${fmtValue(p.max)}` : "—";
      const notes = [p.integer ? "integer" : "", p.step !== undefined ? `step ${fmtValue(p.step)}` : "", p.group ?? ""]
        .filter(Boolean)
        .join(", ");
      return `<tr><td><code>${esc(p.name)}</code></td><td>${esc(p.label ?? "—")}</td><td class="num"><code>${esc(fmtValue(p.default))}</code></td><td class="num">${esc(range)}</td><td class="muted">${esc(notes || "—")}</td></tr>`;
    })
    .join("\n");
  return `<div class="table-scroll"><table class="params">
<thead><tr><th>Param</th><th>Label</th><th class="num">Default</th><th class="num">Range</th><th>Notes</th></tr></thead>
<tbody>
${rows}
</tbody>
</table></div>`;
}

const DOWNLOADS: { key: SiteFile | "source"; label: string; what: string }[] = [
  { key: "step", label: "STEP", what: "exact B-Rep for CAD programs" },
  { key: "3mf", label: "3MF", what: "for slicers (3D printing)" },
  { key: "glb", label: "GLB", what: "mesh for viewers and the web" },
  { key: "source", label: "Source", what: "the parametric source" },
];

function provenance(entry: Entry, generatorHomepage: string): string {
  const m = entry.meta;
  const rows: [string, string][] = [
    ["Generator", generatorHomepage ? `<a href="${esc(generatorHomepage)}">${esc(m.generator)}</a>` : esc(m.generator)],
  ];
  if (m.source) {
    const s = m.source;
    rows.push([
      "Eval run",
      `<code>${esc([s.experiment, s.task, s.server, s.variant, s.repeat].filter((x) => x !== undefined).join(" / "))}</code>`,
    ]);
    if (s.agent) rows.push(["Agent", esc(s.agent)]);
  }
  if (m.judge) {
    const rank = m.judge.rank && m.judge.of ? ` (rank ${m.judge.rank} of ${m.judge.of})` : "";
    rows.push(["Judge score", `${esc(m.judge.score)} / 100${esc(rank)}`]);
  }
  if (m.checks) rows.push(["Checks", esc(`${m.checks.passed} of ${m.checks.total} passed`)]);
  if (m.rating !== undefined) rows.push(["Rating", `${esc(m.rating)} / 100`]);
  if (m.group) rows.push(["Group", `<a href="../../?all=1&amp;q=${encodeURIComponent(m.group)}">${esc(m.group)}</a>`]);
  if (m.added) rows.push(["Added", esc(m.added)]);
  rows.push(["License", m.license ? esc(m.license) : "not decided yet"]);
  return `<dl class="facts">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl>`;
}

function peersSection(entry: Entry, peers: SiteEntry[]): string {
  const others = peers.filter((p) => p.entry.slug !== entry.slug);
  if (!others.length) return "";
  const items = galleryOrder(others)
    .map(({ entry: p, files }) => {
      const thumb = files.thumbnail
        ? `<img src="../../${esc(files.thumbnail.path)}" width="80" height="60" loading="lazy" alt="">`
        : "";
      const score = p.meta.judge?.score;
      const rank = p.meta.judge?.rank && p.meta.judge?.of ? `#${p.meta.judge.rank}/${p.meta.judge.of}` : "";
      return `<a class="peer-card" href="../${esc(p.slug)}/">
${thumb}
<div class="peer-meta">
<div class="peer-name">${esc(p.meta.name)}</div>
<div class="peer-sub">${esc(modelLabel(p))}${score !== undefined ? ` · Judge ${score}` : ""}${rank ? ` (${esc(rank)})` : ""}</div>
</div>
</a>`;
    })
    .join("\n");
  return `<section class="panel">
<h2>Other runs in group <code>${esc(entry.meta.group)}</code></h2>
<div class="peer-grid">${items}</div>
</section>`;
}

export function entryHtml(site: SiteEntry, peers: SiteEntry[] = []): string {
  const { entry, files, params, generatorHomepage } = site;
  const m = entry.meta;
  const name = (key: SiteFile | "source") => files[key]?.path.split("/").pop() ?? "";
  const score = m.judge?.score;
  const tone = scoreTone(score);
  const rankText = m.judge?.rank && m.judge?.of ? `#${m.judge.rank} of ${m.judge.of}` : "—";
  const task = m.source?.task ?? "";

  const poster = files.still
    ? `<img slot="poster" class="still" src="${esc(name("still"))}" alt="${esc(m.name)}">`
    : "";
  const viewer = files.glb
    ? `<model-viewer id="cad-mv" src="${esc(name("glb"))}" alt="${esc(m.name)}" camera-controls touch-action="pan-y" auto-rotate auto-rotate-delay="1200" rotation-per-second="18deg" shadow-intensity="0.65" exposure="1.05">${poster}</model-viewer>`
    : files.still
      ? `<img class="still" src="${esc(name("still"))}" alt="${esc(m.name)}">`
      : "";
  const turntableEl = files.turntable
    ? `<img id="cad-turntable" class="still" src="${esc(name("turntable"))}" alt="Turntable animation" hidden>`
    : "";

  const downloads = DOWNLOADS.filter((d) => files[d.key])
    .map((d) => {
      const f = files[d.key]!;
      const label = d.key === "source" ? name("source") : d.label;
      return `<li><a class="dl-row" href="${esc(name(d.key))}" download><span><strong>${esc(label)}</strong><span class="dl-what">${esc(d.what)}</span></span><span class="dl-bytes">${esc(formatBytes(f.bytes))}</span></a></li>`;
    })
    .join("\n");

  const primaryDl = files.step
    ? `<a class="btn btn-primary" href="${esc(name("step"))}" download>↓ Download STEP</a>`
    : files.source
      ? `<a class="btn btn-primary" href="${esc(name("source"))}" download>↓ Download ${esc(name("source"))}</a>`
      : "";

  const scorecard = `<section class="scorecard" aria-label="Eval scorecard">
<div class="sc-tile">
<span class="sc-label">Judge score</span>
<div class="sc-val tone-${tone}">${score !== undefined ? `${score} / 100` : "Unjudged"}</div>
${score !== undefined ? `<div class="score-track"><div class="score-fill tone-${tone}" style="width:${score}%"></div></div>` : ""}
</div>
<div class="sc-tile">
<span class="sc-label">Task rank</span>
<div class="sc-val${m.judge?.rank === 1 ? " is-win" : ""}">${esc(rankText)}</div>
<div class="sc-sub">${esc([m.source?.experiment, m.source?.task].filter(Boolean).join(" / ") || "—")}</div>
</div>
<div class="sc-tile">
<span class="sc-label">Geometry checks</span>
<div class="sc-val">${m.checks ? `${m.checks.passed} / ${m.checks.total}` : "—"}</div>
<div class="sc-sub">${m.checks && m.checks.passed === m.checks.total ? "All checks passed" : "Automated check suite"}</div>
</div>
<div class="sc-tile">
<span class="sc-label">Model &amp; generator</span>
<div class="sc-val">${esc(modelLabel(entry))}</div>
<div class="sc-sub">${esc(m.generator)}</div>
</div>
</section>`;

  const body = `<main class="wrap detail-main">
<nav class="crumbs" aria-label="Breadcrumb">
<a href="../../">Slopables</a>
${task ? `<span>/</span><a href="../../?task=${encodeURIComponent(task)}">${esc(task)}</a>` : ""}
<span>/</span>
<span class="crumb-cur">${esc(m.name)}</span>
</nav>
<header class="detail-head">
<div>
<div class="pill-group">
${task ? `<span class="pill pill-task">${esc(task)}</span>` : ""}
<span class="pill pill-model">${esc(modelLabel(entry))}</span>
${m.featured ? `<span class="pill pill-gold">★ Featured</span>` : ""}
${hasMotionParam(params) ? `<span class="pill">⟳ Motion mechanism</span>` : ""}
</div>
<h1>${esc(m.name)}</h1>
<p class="detail-kind">${esc(m.kind)}</p>
${tagList(m.tags, "../../", true)}
</div>
<div class="detail-actions">
${primaryDl}
${files.source ? `<a class="btn" href="${esc(name("source"))}" download>recipe.json</a>` : ""}
</div>
</header>
<section class="viewer-shell">
<div class="viewer-stage">
${viewer}
${turntableEl}
</div>
${
  files.glb
    ? `<div class="viewer-bar">
<div class="viewer-ctrls">
<button type="button" class="ctrl-btn is-active" id="mode-3d">Interactive 3D</button>
${files.turntable ? `<button type="button" class="ctrl-btn" id="mode-turn">Turntable</button>` : ""}
<button type="button" class="ctrl-btn is-active" id="btn-rotate">⟳ Auto-rotate</button>
<button type="button" class="ctrl-btn" id="btn-reset">Reset view</button>
</div>
<div class="muted small">${params.length} params · ${esc(m.generator)}</div>
</div>`
    : ""
}
</section>
${scorecard}
<div class="entry">
<div class="entry-main">
<section class="panel">
<h2>About this object</h2>
<div class="description">${markdown(entry.description)}</div>
</section>
${peersSection(entry, peers)}
<section class="panel">
<div class="panel-head">
<h2>Parameters</h2>
<span class="pill">${params.length} configurable</span>
</div>
${paramsTable(params)}
</section>
</div>
<aside class="entry-side">
<section class="panel">
<h2>Downloads</h2>
<ul class="downloads">
${downloads}
</ul>
</section>
<section class="panel">
<h2>Provenance</h2>
${provenance(entry, generatorHomepage)}
</section>
</aside>
</div>
</main>
<script>
(() => {
  const mv = document.getElementById("cad-mv");
  const turn = document.getElementById("cad-turntable");
  const b3d = document.getElementById("mode-3d");
  const bTurn = document.getElementById("mode-turn");
  const bRot = document.getElementById("btn-rotate");
  const bReset = document.getElementById("btn-reset");
  if (!mv) return;
  const setMode = (mode) => {
    const showTurn = mode === "turn" && turn;
    mv.hidden = Boolean(showTurn);
    if (turn) turn.hidden = !showTurn;
    b3d?.classList.toggle("is-active", !showTurn);
    bTurn?.classList.toggle("is-active", Boolean(showTurn));
  };
  b3d?.addEventListener("click", () => setMode("3d"));
  bTurn?.addEventListener("click", () => setMode("turn"));
  bRot?.addEventListener("click", () => {
    const on = mv.hasAttribute("auto-rotate");
    if (on) mv.removeAttribute("auto-rotate"); else mv.setAttribute("auto-rotate", "");
    bRot.classList.toggle("is-active", !on);
  });
  bReset?.addEventListener("click", () => {
    mv.cameraOrbit = "auto auto auto";
    mv.cameraTarget = "auto auto auto";
    mv.fieldOfView = "auto";
  });
})();
</script>`;
  const head = `<meta name="description" content="${esc(summary(entry.description))}">
<script type="module" src="${MODEL_VIEWER}"></script>
`;
  return page(`${m.name} · Slopables`, "../../", body, head);
}

export const STYLE = `:root {
  color-scheme: light;
  --bg: #f6f6f3;
  --bg-subtle: #ecece7;
  --surface: #ffffff;
  --fg: #0f172a;
  --fg-2: #475569;
  --muted: #64748b;
  --line: rgba(15, 23, 42, 0.09);
  --line-strong: rgba(15, 23, 42, 0.17);
  --accent: #0f766e;
  --on-accent: #ffffff;
  --accent-soft: rgba(15, 118, 110, 0.11);
  --indigo: #4f46e5;
  --indigo-soft: rgba(79, 70, 229, 0.11);
  --high: #059669;
  --mid: #0284c7;
  --low: #d97706;
  --gold: #b45309;
  --gold-soft: rgba(245, 158, 11, 0.16);
  --shadow-sm: 0 1px 2px rgba(15, 23, 42, 0.05);
  --shadow-md: 0 12px 28px -12px rgba(15, 23, 42, 0.16), 0 2px 6px rgba(15, 23, 42, 0.04);
  font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
}
[data-theme="dark"] {
  color-scheme: dark;
  --bg: #0a0d12;
  --bg-subtle: #121722;
  --surface: #141925;
  --fg: #f1f5f9;
  --fg-2: #cbd5e1;
  --muted: #8b98b0;
  --line: rgba(226, 232, 240, 0.09);
  --line-strong: rgba(226, 232, 240, 0.18);
  --accent: #2dd4bf;
  --on-accent: #0a0d12;
  --accent-soft: rgba(45, 212, 191, 0.16);
  --indigo: #818cf8;
  --indigo-soft: rgba(129, 140, 248, 0.16);
  --high: #34d399;
  --mid: #38bdf8;
  --low: #fbbf24;
  --gold: #fbbf24;
  --gold-soft: rgba(251, 191, 36, 0.16);
  --shadow-sm: 0 1px 2px rgba(0, 0, 0, 0.35);
  --shadow-md: 0 14px 34px -12px rgba(0, 0, 0, 0.65);
}
*, *::before, *::after { box-sizing: border-box; }
body { margin: 0; min-height: 100vh; display: flex; flex-direction: column; background: var(--bg); color: var(--fg); line-height: 1.55; -webkit-font-smoothing: antialiased; }
a { color: var(--accent); text-decoration: none; }
a:hover { text-decoration: underline; }
code { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 0.86em; }
button, input, select { font: inherit; color: inherit; }
.wrap { width: 100%; max-width: 1280px; margin: 0 auto; padding: 0 1.4rem; }
.muted { color: var(--muted); }
.small { font-size: 0.82rem; }
.num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }

/* Topbar */
.topbar { position: sticky; top: 0; z-index: 40; backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px); background: color-mix(in srgb, var(--bg) 84%, transparent); border-bottom: 1px solid var(--line); }
.topbar-inner { height: 58px; display: flex; align-items: center; justify-content: space-between; gap: 1rem; }
.brand { display: inline-flex; align-items: center; gap: 0.55rem; color: var(--fg); font-weight: 800; letter-spacing: -0.02em; font-size: 1rem; }
.brand:hover { text-decoration: none; }
.brand-mark { width: 28px; height: 28px; border-radius: 8px; background: linear-gradient(135deg, #0f766e, #0284c7); color: #fff; display: grid; place-items: center; font-weight: 900; font-size: 0.85rem; }
.brand-sub { font-size: 0.76rem; font-weight: 600; color: var(--muted); padding: 0.12rem 0.5rem; border-radius: 999px; background: var(--bg-subtle); }
.nav-actions { display: flex; align-items: center; gap: 0.45rem; }
.nav-link { padding: 0.36rem 0.68rem; border-radius: 8px; color: var(--fg-2); font-size: 0.86rem; font-weight: 500; }
.nav-link:hover { background: var(--bg-subtle); color: var(--fg); text-decoration: none; }
.icon-btn { padding: 0.34rem 0.68rem; border-radius: 8px; border: 1px solid var(--line); background: var(--surface); color: var(--fg-2); font-size: 0.82rem; font-weight: 500; cursor: pointer; }
.icon-btn:hover { border-color: var(--line-strong); color: var(--fg); }

/* Hero */
.hero { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 1.5rem; padding-top: 2rem; padding-bottom: 1.5rem; }
.hero-copy { max-width: 680px; }
.eyebrow { margin: 0 0 0.4rem; font-family: ui-monospace, monospace; font-size: 0.74rem; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: var(--accent); }
.hero h1 { margin: 0 0 0.45rem; font-size: clamp(1.9rem, 3.4vw, 2.55rem); font-weight: 900; letter-spacing: -0.035em; line-height: 1.1; }
.hero-lead { margin: 0; color: var(--fg-2); font-size: 0.96rem; }
.hero-stats { display: flex; gap: 0.6rem; flex-wrap: wrap; }
.kpi { min-width: 82px; padding: 0.65rem 0.85rem; border-radius: 12px; background: var(--surface); border: 1px solid var(--line); box-shadow: var(--shadow-sm); display: flex; flex-direction: column; }
.kpi-num { font-family: ui-monospace, monospace; font-size: 1.3rem; font-weight: 800; line-height: 1.15; }
.kpi-label { font-size: 0.74rem; color: var(--muted); }

/* Eval summary strip */
.eval-strip { margin-bottom: 1.35rem; }
.eval-strip-head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 0.5rem; margin-bottom: 0.6rem; }
.eval-strip-head h2 { margin: 0; font-size: 0.88rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: var(--muted); }
.model-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 0.75rem; }
.model-card { text-align: left; padding: 0.85rem 1rem; border-radius: 12px; border: 1px solid var(--line); background: var(--surface); box-shadow: var(--shadow-sm); cursor: pointer; display: flex; flex-direction: column; gap: 0.45rem; transition: border-color 140ms ease, transform 140ms ease, box-shadow 140ms ease; }
.model-card:hover { border-color: var(--line-strong); transform: translateY(-1px); }
.model-card.is-active { border-color: var(--accent); box-shadow: 0 0 0 2px var(--accent-soft); }
.model-card-top { display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; }
.model-name { font-weight: 700; font-size: 0.92rem; }
.model-win { font-family: ui-monospace, monospace; font-size: 0.72rem; font-weight: 700; padding: 0.12rem 0.48rem; border-radius: 999px; background: var(--gold-soft); color: var(--gold); }
.model-metrics { display: flex; align-items: baseline; justify-content: space-between; gap: 0.5rem; }
.metric-big { font-family: ui-monospace, monospace; font-size: 1.35rem; font-weight: 800; margin-right: 0.35rem; }
.metric-unit { font-size: 0.74rem; color: var(--muted); }
.model-sub { font-size: 0.76rem; color: var(--muted); }

/* Toolbar */
.toolbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.75rem; padding: 0.6rem; border-radius: 13px; background: var(--surface); border: 1px solid var(--line); box-shadow: var(--shadow-sm); margin-bottom: 0.75rem; }
.toolbar-left, .toolbar-right { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; }
.toolbar-right { flex: 1; justify-content: flex-end; }
.seg-tabs { display: inline-flex; gap: 0.2rem; padding: 0.2rem; border-radius: 9px; background: var(--bg-subtle); }
.seg-btn { border: 0; background: transparent; color: var(--fg-2); padding: 0.36rem 0.7rem; border-radius: 7px; font-size: 0.83rem; font-weight: 600; cursor: pointer; display: inline-flex; align-items: center; gap: 0.35rem; }
.seg-btn:hover { color: var(--fg); }
.seg-btn.is-active { background: var(--surface); color: var(--fg); box-shadow: var(--shadow-sm); }
.tab-n { font-family: ui-monospace, monospace; font-size: 0.72rem; color: var(--muted); }
#filter { min-width: 190px; max-width: 280px; flex: 1; padding: 0.42rem 0.75rem; border-radius: 8px; border: 1px solid var(--line); background: var(--bg); font-size: 0.85rem; }
#filter:focus { outline: 2px solid var(--accent-soft); border-color: var(--accent); }
#sort { padding: 0.42rem 0.6rem; border-radius: 8px; border: 1px solid var(--line); background: var(--bg); font-size: 0.83rem; cursor: pointer; }
.check-all { display: inline-flex; align-items: center; gap: 0.35rem; font-size: 0.83rem; color: var(--fg-2); cursor: pointer; user-select: none; padding: 0 0.2rem; }
.status-bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.5rem; margin-bottom: 1rem; font-size: 0.82rem; padding: 0 0.15rem; }

/* Score bar & tones */
.score-track { width: 100%; height: 6px; border-radius: 999px; background: var(--bg-subtle); overflow: hidden; }
.score-fill { height: 100%; border-radius: 999px; }
.score-fill.tone-high { background: var(--high); }
.score-fill.tone-mid { background: var(--mid); }
.score-fill.tone-low { background: var(--low); }
.score-fill.tone-neutral { background: var(--muted); }
.tone-high { color: var(--high); }
.tone-mid { color: var(--mid); }
.tone-low { color: var(--low); }

/* Pills */
.pill-group { display: flex; flex-wrap: wrap; align-items: center; gap: 0.35rem; }
.pill { display: inline-flex; align-items: center; white-space: nowrap; font-size: 0.72rem; font-weight: 600; padding: 0.14rem 0.5rem; border-radius: 999px; background: var(--bg-subtle); color: var(--fg-2); }
.pill-task { background: var(--accent-soft); color: var(--accent); text-transform: uppercase; letter-spacing: 0.03em; }
.pill-model { background: var(--indigo-soft); color: var(--indigo); }
.pill-gold { background: var(--gold-soft); color: var(--gold); }
.star { color: var(--gold); font-size: 0.9rem; }

/* Cards grid */
.main-index { padding-bottom: 3rem; }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 1.15rem; }
.grid[hidden] { display: none; }
.card { display: flex; flex-direction: column; background: var(--surface); border: 1px solid var(--line); border-radius: 14px; overflow: hidden; color: inherit; text-decoration: none; box-shadow: var(--shadow-sm); transition: transform 160ms ease, box-shadow 160ms ease, border-color 160ms ease; }
.card[hidden] { display: none; }
.card:hover { transform: translateY(-2px); box-shadow: var(--shadow-md); border-color: var(--line-strong); text-decoration: none; }
.card.weak { opacity: 0.78; }
.card.weak:hover { opacity: 1; }
.card-stage { position: relative; aspect-ratio: 4 / 3; background: #ffffff; border-bottom: 1px solid var(--line); overflow: hidden; }
.card-img, .noimg { width: 100%; height: 100%; display: block; object-fit: contain; }
.stage-badges { position: absolute; bottom: 0.55rem; right: 0.6rem; display: flex; gap: 0.25rem; pointer-events: none; }
.stage-pill { font-family: ui-monospace, monospace; font-size: 0.68rem; font-weight: 700; padding: 0.14rem 0.45rem; border-radius: 999px; background: rgba(15, 23, 42, 0.76); color: #f8fafc; }
.card-body { display: flex; flex-direction: column; gap: 0.35rem; padding: 0.85rem 0.95rem 0.95rem; flex: 1; }
.card-top-row { display: flex; align-items: center; justify-content: space-between; gap: 0.4rem; }
.card-name { margin: 0.1rem 0 0; font-size: 0.96rem; font-weight: 700; letter-spacing: -0.015em; line-height: 1.3; }
.card-kind { margin: 0; font-size: 0.82rem; color: var(--muted); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.eval-box { margin-top: auto; padding-top: 0.55rem; display: flex; flex-direction: column; gap: 0.35rem; }
.eval-box-top { display: flex; align-items: baseline; justify-content: space-between; font-family: ui-monospace, monospace; font-size: 0.78rem; font-weight: 700; }
.eval-rank { color: var(--muted); font-size: 0.75rem; font-weight: 600; }
.eval-rank.is-win { color: var(--gold); }
.eval-foot { display: flex; align-items: center; justify-content: space-between; gap: 0.4rem; font-size: 0.74rem; color: var(--muted); flex-wrap: wrap; }
.reason-pill { color: var(--low); font-weight: 500; }
.tags { list-style: none; display: flex; flex-wrap: wrap; gap: 0.3rem; margin: 0.35rem 0 0; padding: 0; }
.tags li { font-size: 0.74rem; background: var(--bg-subtle); color: var(--fg-2); border-radius: 999px; padding: 0.08rem 0.48rem; }
.tags a { color: inherit; }

/* Eval Table View */
.table-card { background: var(--surface); border: 1px solid var(--line); border-radius: 14px; overflow: hidden; box-shadow: var(--shadow-sm); }
.table-card[hidden] { display: none; }
.table-scroll { overflow-x: auto; }
.eval-table { width: 100%; border-collapse: collapse; font-size: 0.85rem; }
.eval-table th, .eval-table td { padding: 0.65rem 0.75rem; border-bottom: 1px solid var(--line); text-align: left; vertical-align: middle; }
.eval-table th { font-size: 0.73rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: var(--muted); background: color-mix(in srgb, var(--bg-subtle) 55%, var(--surface)); }
.eval-table .num, .params .num { text-align: right; }
.eval-row[hidden] { display: none; }
.eval-row:hover { background: color-mix(in srgb, var(--bg-subtle) 45%, var(--surface)); }
.eval-row.weak { opacity: 0.78; }
.tbl-thumb { width: 72px; height: 54px; object-fit: contain; background: #ffffff; border-radius: 7px; border: 1px solid var(--line); display: block; }
.row-title { font-weight: 700; color: var(--fg); }
.row-sub { font-size: 0.78rem; color: var(--muted); }
.row-exp { font-family: ui-monospace, monospace; font-size: 0.72rem; color: var(--muted); margin-top: 0.15rem; }
.tbl-reason { font-size: 0.72rem; color: var(--low); }
.col-score { min-width: 118px; }
.tbl-score-wrap { display: flex; flex-direction: column; gap: 0.25rem; }
.checks-ok { font-family: ui-monospace, monospace; font-size: 0.8rem; color: var(--high); font-weight: 600; }
.col-dl { white-space: nowrap; }
.dl-chip { display: inline-block; font-family: ui-monospace, monospace; font-size: 0.7rem; font-weight: 600; padding: 0.16rem 0.42rem; margin-right: 0.25rem; border-radius: 6px; border: 1px solid var(--line); background: var(--bg); color: var(--fg-2); }
.dl-chip:hover { border-color: var(--accent); color: var(--accent); text-decoration: none; }
.empty { text-align: center; padding: 3rem 1rem; color: var(--muted); }

/* Detail Page */
.detail-main { padding-top: 1.4rem; padding-bottom: 3.5rem; }
.crumbs { display: flex; align-items: center; gap: 0.45rem; font-size: 0.83rem; color: var(--muted); margin-bottom: 1rem; }
.crumbs a { color: var(--fg-2); }
.crumb-cur { color: var(--fg); font-weight: 600; }
.detail-head { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 1rem; margin-bottom: 1.25rem; }
.detail-head h1 { margin: 0.45rem 0 0.15rem; font-size: clamp(1.55rem, 3vw, 2.2rem); font-weight: 900; letter-spacing: -0.03em; line-height: 1.15; }
.detail-kind { margin: 0; color: var(--muted); }
.detail-actions { display: flex; flex-wrap: wrap; gap: 0.5rem; }
.btn { display: inline-flex; align-items: center; gap: 0.4rem; padding: 0.48rem 0.88rem; border-radius: 8px; border: 1px solid var(--line); background: var(--surface); color: var(--fg); font-size: 0.86rem; font-weight: 600; cursor: pointer; }
.btn:hover { border-color: var(--line-strong); text-decoration: none; }
.btn-primary { background: var(--accent); border-color: transparent; color: var(--on-accent); }
.btn-primary:hover { filter: brightness(0.92); color: var(--on-accent); }

.viewer-shell { background: var(--surface); border: 1px solid var(--line); border-radius: 16px; overflow: hidden; box-shadow: var(--shadow-sm); margin-bottom: 1.15rem; }
.viewer-stage { width: 100%; aspect-ratio: 16 / 10; max-height: 540px; background: radial-gradient(circle at 50% 38%, #ffffff, #eef2f6); display: grid; grid-template-rows: minmax(0, 1fr); place-items: center; }
[data-theme="dark"] .viewer-stage { background: radial-gradient(circle at 50% 38%, #1f2637, #111622); }
.viewer-stage model-viewer { width: 100%; height: 100%; min-height: 0; --poster-color: transparent; }
.viewer-stage model-viewer[hidden] { display: none; }
.viewer-stage .still { width: 100%; height: 100%; object-fit: contain; padding: 1.25rem; }
.viewer-bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.65rem; padding: 0.7rem 1rem; border-top: 1px solid var(--line); }
.viewer-ctrls { display: flex; flex-wrap: wrap; gap: 0.35rem; }
.ctrl-btn { padding: 0.32rem 0.65rem; border-radius: 7px; border: 1px solid var(--line); background: transparent; color: var(--fg-2); font-size: 0.8rem; font-weight: 600; cursor: pointer; }
.ctrl-btn:hover { background: var(--bg-subtle); color: var(--fg); }
.ctrl-btn.is-active { background: var(--accent-soft); border-color: color-mix(in srgb, var(--accent) 35%, transparent); color: var(--accent); }

/* Eval Scorecard */
.scorecard { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 0.85rem; margin-bottom: 1.4rem; }
.sc-tile { background: var(--surface); border: 1px solid var(--line); border-radius: 12px; padding: 0.85rem 1rem; box-shadow: var(--shadow-sm); display: flex; flex-direction: column; gap: 0.25rem; }
.sc-label { font-size: 0.72rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: var(--muted); }
.sc-val { font-family: ui-monospace, monospace; font-size: 1.2rem; font-weight: 800; }
.sc-val.is-win { color: var(--gold); }
.sc-sub { font-size: 0.78rem; color: var(--muted); }

/* Detail grid */
.entry { display: grid; grid-template-columns: minmax(0, 1fr) 330px; gap: 1.35rem; align-items: start; }
.entry-main, .entry-side { display: flex; flex-direction: column; gap: 1.15rem; }
.entry-side { position: sticky; top: 74px; }
.panel { background: var(--surface); border: 1px solid var(--line); border-radius: 14px; padding: 1.1rem 1.2rem; box-shadow: var(--shadow-sm); }
.panel h2 { margin: 0 0 0.75rem; font-size: 0.96rem; font-weight: 700; }
.panel-head { display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; margin-bottom: 0.75rem; }
.panel-head h2 { margin: 0; }
.description p { margin: 0 0 0.8rem; color: var(--fg-2); }
.description p:last-child { margin-bottom: 0; }
.description ul { margin: 0.35rem 0 0.8rem; padding-left: 1.2rem; color: var(--fg-2); }
.description strong { color: var(--fg); }
/* Wide tables and code scroll on their own, long names wrap: the page never scrolls sideways. */
.description { overflow-wrap: break-word; }
.description table, .description pre { display: block; max-width: 100%; overflow-x: auto; margin: 0 0 0.8rem; }
.description table { border-collapse: collapse; font-size: 0.86rem; }
.description th, .description td { padding: 0.45rem 0.6rem; border-bottom: 1px solid var(--line); }
.description th:not([align]) { text-align: left; }

.downloads { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.45rem; }
.dl-row { display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; padding: 0.55rem 0.75rem; border-radius: 9px; border: 1px solid var(--line); background: var(--bg); color: var(--fg); }
.dl-row:hover { border-color: var(--accent); text-decoration: none; }
.dl-row strong { display: block; font-size: 0.86rem; }
.dl-what { display: block; font-size: 0.75rem; color: var(--muted); }
.dl-bytes { font-family: ui-monospace, monospace; font-size: 0.75rem; color: var(--muted); white-space: nowrap; }

.facts { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 0.38rem 0.9rem; margin: 0; font-size: 0.83rem; }
.facts dt { color: var(--muted); }
.facts dd { margin: 0; word-break: break-word; }

table.params { border-collapse: collapse; width: 100%; font-size: 0.86rem; }
.params th, .params td { text-align: left; padding: 0.45rem 0.6rem; border-bottom: 1px solid var(--line); }
.params th { font-size: 0.73rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: var(--muted); }

.peer-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 0.65rem; }
.peer-card { display: flex; align-items: center; gap: 0.65rem; padding: 0.5rem; border-radius: 10px; border: 1px solid var(--line); background: var(--bg); color: var(--fg); }
.peer-card:hover { border-color: var(--accent); text-decoration: none; }
.peer-card img { width: 68px; height: 51px; object-fit: contain; background: #fff; border-radius: 6px; border: 1px solid var(--line); flex-shrink: 0; }
.peer-name { font-weight: 600; font-size: 0.84rem; line-height: 1.25; }
.peer-sub { font-size: 0.74rem; color: var(--muted); margin-top: 0.15rem; }

.site-footer { margin-top: auto; border-top: 1px solid var(--line); padding: 1.5rem 0; font-size: 0.82rem; color: var(--muted); }
.footer-inner { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0.5rem; }
.site-footer a { color: var(--fg-2); }

@media (max-width: 900px) {
  .entry { grid-template-columns: minmax(0, 1fr); }
  .entry-side { position: static; }
}
@media (max-width: 680px) {
  .wrap { padding-inline: 1rem; }
  .topbar-inner { gap: 0.5rem; }
  .brand-sub { display: none; }
  .nav-actions { gap: 0.25rem; }
  .nav-link { padding: 0.32rem 0.45rem; font-size: 0.82rem; }
  .icon-btn { padding: 0.3rem 0.5rem; font-size: 0.8rem; }
  .toolbar-right { justify-content: stretch; }
  #filter { max-width: none; }
}
/* No room for both links; the footer has this one, too. */
@media (max-width: 350px) {
  .nav-link[href$="index.json"] { display: none; }
}
`;
