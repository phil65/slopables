/**
 * The static site: `index.html` (gallery grid, text filter, "show all"), one `entries/<slug>/index.html`
 * per entry (3D viewer, params, downloads, provenance), `index.json` for machines and `style.css`.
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
    .replace(/&(amp|quot|lt|gt|apos|colon|tab|newline);/gi, (_, n: string) =>
      ({ amp: "&", quot: '"', lt: "<", gt: ">", apos: "'", colon: ":", tab: "", newline: "" })[n.toLowerCase()] ?? "",
    )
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
  return html.replace(/\b(href|src)="([^"]*)"/g, (all, attr: string, url: string) => (isSafeUrl(url) ? all : `${attr}="#"`));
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
    .replace(/[*_`#>]/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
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

function page(title: string, root: string, body: string, head = ""): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<link rel="icon" href="data:,">
<link rel="stylesheet" href="${root}style.css">
${head}</head>
<body>
${body}
</body>
</html>
`;
}

const searchText = (e: Entry) =>
  [e.meta.name, e.meta.kind, e.meta.group ?? "", ...e.meta.tags, summary(e.description, 400)].join(" ").toLowerCase();

const tagList = (tags: string[], root: string, link: boolean) =>
  tags.length
    ? `<ul class="tags">${tags
        .map((t) => (link ? `<li><a href="${root}?q=${encodeURIComponent(t)}">${esc(t)}</a></li>` : `<li>${esc(t)}</li>`))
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

export function indexHtml(entries: SiteEntry[]): string {
  const total = entries.length;
  const byDefault = entries.filter((e) => e.selection.default).length;
  const cards = galleryOrder(entries)
    .map(({ entry, files, selection }) => {
      const thumb = files.thumbnail ? `<img src="${esc(files.thumbnail.path)}" width="400" height="300" loading="lazy" alt=""${files.turntable ? ` data-anim="${esc(files.turntable.path)}"` : ""}>` : `<div class="noimg"></div>`;
      const badge = entry.meta.featured ? `<span class="badge featured">★ featured</span>` : "";
      const label = [entry.meta.judge ? `score ${entry.meta.judge.score}` : "", selection.default && !selection.reason.startsWith("variant of") ? "" : selection.reason]
        .filter(Boolean)
        .join(" · ");
      return `<a class="card${selection.default ? "" : " weak"}" href="entries/${esc(entry.slug)}/" data-default="${selection.default ? 1 : 0}" data-search="${esc(searchText(entry))}">
${thumb}
<span class="name">${esc(entry.meta.name)} ${badge}</span>
<span class="kind">${esc(entry.meta.kind)}</span>
<span class="score">${esc(label)}</span>
${tagList(entry.meta.tags, "", false)}
</a>`;
    })
    .join("\n");
  const body = `<header>
<h1>Slopables</h1>
<p>Parametric CAD objects made by AI agents (model and judge score on every card), each with its source, a 3D view and STEP, 3MF and GLB files. For machines: <a href="index.json">index.json</a>.</p>
<div class="controls">
<input type="search" id="filter" placeholder="Filter by name, kind or tag" autocomplete="off"${total ? "" : " disabled"}>
<label><input type="checkbox" id="all"${total ? "" : " disabled"}> Show all (${total})</label>
<span id="count" class="muted"></span>
</div>
<p class="muted small">By default the first ${DEFAULT_COUNT}: featured ones, then the best of each group of alike objects, then their variants, each by judge score. ${byDefault} of ${total}.</p>
</header>
<main>
<div class="grid">
${cards}
</div>
<p id="empty" class="empty"${total ? " hidden" : ""}>${total ? "Nothing matches." : "The library is empty so far."}</p>
</main>
<script>
const input = document.getElementById("filter");
const all = document.getElementById("all");
const cards = [...document.querySelectorAll(".card")];
function apply() {
  const words = input.value.toLowerCase().split(/\\s+/).filter(Boolean);
  let shown = 0;
  for (const card of cards) {
    const hit = (all.checked || card.dataset.default === "1") && words.every((w) => card.dataset.search.includes(w));
    card.hidden = !hit;
    if (hit) shown++;
  }
  document.getElementById("count").textContent = cards.length ? shown + " shown" : "";
  if (cards.length) document.getElementById("empty").hidden = shown > 0;
  const url = new URL(location.href);
  if (input.value) url.searchParams.set("q", input.value); else url.searchParams.delete("q");
  if (all.checked) url.searchParams.set("all", "1"); else url.searchParams.delete("all");
  history.replaceState(null, "", url);
}
const params = new URLSearchParams(location.search);
input.value = params.get("q") ?? "";
all.checked = params.get("all") === "1";
input.addEventListener("input", apply);
all.addEventListener("change", apply);
apply();
for (const img of document.querySelectorAll("img[data-anim]")) {
  const still = img.src;
  img.closest(".card").addEventListener("mouseenter", () => { img.src = img.dataset.anim; });
  img.closest(".card").addEventListener("mouseleave", () => { img.src = still; });
}
</script>`;
  return page("Slopables", "", body);
}

function fmtValue(v: unknown): string {
  if (typeof v === "number") return String(Number.isInteger(v) ? v : Number(v.toPrecision(6)));
  return String(v ?? "");
}

function paramsTable(params: Param[]): string {
  if (!params.length) return "<p>No params with ranges.</p>";
  const rows = params
    .map((p) => {
      const range = p.min !== undefined && p.max !== undefined ? `${fmtValue(p.min)} – ${fmtValue(p.max)}` : "";
      const notes = [p.integer ? "integer" : "", p.step !== undefined ? `step ${fmtValue(p.step)}` : "", p.group ?? ""]
        .filter(Boolean)
        .join(", ");
      return `<tr><td><code>${esc(p.name)}</code></td><td>${esc(p.label ?? "")}</td><td class="num">${esc(fmtValue(p.default))}</td><td class="num">${esc(range)}</td><td>${esc(notes)}</td></tr>`;
    })
    .join("\n");
  return `<table class="params">
<thead><tr><th>Param</th><th>Label</th><th>Default</th><th>Range</th><th></th></tr></thead>
<tbody>
${rows}
</tbody>
</table>`;
}

const DOWNLOADS: { key: SiteFile | "source"; label: string; what: string }[] = [
  { key: "step", label: "STEP", what: "for CAD programs" },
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
    rows.push(["Eval run", esc([s.experiment, s.task, s.server, s.variant, s.repeat].filter((x) => x !== undefined).join(" / "))]);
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

export function entryHtml(site: SiteEntry): string {
  const { entry, files, params, generatorHomepage } = site;
  const name = (key: SiteFile | "source") => files[key]?.path.split("/").pop() ?? "";
  const viewer = files.glb
    ? `<model-viewer src="${esc(name("glb"))}"${files.still ? ` poster="${esc(name("still"))}"` : ""} alt="${esc(entry.meta.name)}" camera-controls touch-action="pan-y" shadow-intensity="0.6" exposure="1.05"></model-viewer>`
    : files.still
      ? `<img class="still" src="${esc(name("still"))}" alt="">`
      : "";
  const downloads = DOWNLOADS.filter((d) => files[d.key])
    .map((d) => {
      const f = files[d.key]!;
      const label = d.key === "source" ? name("source") : d.label;
      return `<li><a href="${esc(name(d.key))}" download>${esc(label)}</a> <span class="muted">${esc(formatBytes(f.bytes))}, ${esc(d.what)}</span></li>`;
    })
    .join("\n");
  const turntable = files.turntable ? `<img class="turntable" src="${esc(name("turntable"))}" loading="lazy" alt="Turntable animation">` : "";
  const body = `<header>
<p><a href="../../">← Slopables</a></p>
<h1>${esc(entry.meta.name)}</h1>
<p class="kind">${esc(entry.meta.kind)}</p>
${tagList(entry.meta.tags, "../../", true)}
</header>
<main class="entry">
<section class="view">
${viewer}
</section>
<section class="about">
<div class="description">${markdown(entry.description)}</div>
<h2>Downloads</h2>
<ul class="downloads">
${downloads}
</ul>
<h2>Provenance</h2>
${provenance(entry, generatorHomepage)}
${turntable}
</section>
<section class="params-section">
<h2>Parameters</h2>
${paramsTable(params)}
</section>
</main>`;
  const head = `<meta name="description" content="${esc(summary(entry.description))}">
<script type="module" src="${MODEL_VIEWER}"></script>
`;
  return page(`${entry.meta.name} · Slopables`, "../../", body, head);
}

export const STYLE = `:root {
  color-scheme: light;
  --bg: #f8fafc; --fg: #0f172a; --muted: #64748b; --line: #e2e8f0; --card: #ffffff; --accent: #2563eb;
  font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--fg); line-height: 1.5; }
header, main { max-width: 1200px; margin: 0 auto; padding: 0 1.25rem; }
header { padding-top: 1.5rem; padding-bottom: 1rem; }
h1 { margin: 0.2rem 0; font-size: 1.8rem; }
h2 { font-size: 1.1rem; margin: 1.5rem 0 0.5rem; }
a { color: var(--accent); }
.muted, .kind { color: var(--muted); }
.kind { margin: 0; }
#filter { width: 100%; max-width: 28rem; padding: 0.5rem 0.75rem; font: inherit; border: 1px solid var(--line); border-radius: 6px; }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 1rem; padding-bottom: 2rem; }
.card { display: flex; flex-direction: column; gap: 0.15rem; background: var(--card); border: 1px solid var(--line); border-radius: 8px; padding: 0 0 0.75rem; color: inherit; text-decoration: none; overflow: hidden; }
.card[hidden] { display: none; }
.card:hover { border-color: var(--accent); }
.card img, .card .noimg { width: 100%; height: auto; aspect-ratio: 4 / 3; object-fit: contain; background: var(--bg); }
.card .name, .card .kind, .card .tags { padding: 0 0.75rem; }
.card .name { font-weight: 600; }
.card .kind { font-size: 0.9rem; }
.tags { list-style: none; display: flex; flex-wrap: wrap; gap: 0.3rem; margin: 0.3rem 0 0; padding: 0; }
.tags li { font-size: 0.8rem; background: #e0e7ff; color: #3730a3; border-radius: 999px; padding: 0 0.5rem; }
.tags a { color: inherit; text-decoration: none; }
.empty { color: var(--muted); }
.controls { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 1rem; }
.small { font-size: 0.85rem; margin: 0.4rem 0 0; }
.card .score { padding: 0 0.75rem; font-size: 0.85rem; color: var(--muted); }
.card.weak { opacity: 0.7; }
.card.weak .score { color: #b45309; }
.badge.featured { font-size: 0.75rem; font-weight: 500; color: #a16207; }
.entry { display: grid; grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); gap: 1.5rem; padding-bottom: 2rem; }
.view model-viewer, .view .still { width: 100%; aspect-ratio: 4 / 3; height: auto; background: var(--card); border: 1px solid var(--line); border-radius: 8px; }
.params-section { grid-column: 1 / -1; }
.description p:first-child { margin-top: 0; }
.downloads { padding-left: 1.2rem; }
.facts { display: grid; grid-template-columns: max-content 1fr; gap: 0.2rem 1rem; margin: 0; }
.facts dt { color: var(--muted); }
.facts dd { margin: 0; }
.turntable { width: 100%; max-width: 360px; margin-top: 1rem; border: 1px solid var(--line); border-radius: 8px; }
table.params { border-collapse: collapse; width: 100%; font-size: 0.95rem; }
.params th, .params td { text-align: left; padding: 0.3rem 0.6rem; border-bottom: 1px solid var(--line); }
.params .num { font-variant-numeric: tabular-nums; white-space: nowrap; }
@media (max-width: 800px) { .entry { grid-template-columns: 1fr; } }
`;
