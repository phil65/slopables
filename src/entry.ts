/** Library entries: `entries/<slug>/entry.md` (YAML frontmatter + markdown) next to the source file. */
import { readdirSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** Where an entry came from: the eval run that produced it. */
export interface EntrySource {
  experiment: string;
  task: string;
  /** The eval's server id (the formcad version the run used). */
  server?: string;
  variant: string;
  repeat: number;
  /** The agent and model that wrote it, e.g. `claude-code sonnet`. */
  agent?: string;
}

/** The judge's pairwise ranking of the run among the runs of its task. */
export interface EntryJudge {
  /** `round(100 * sigmoid(logit))`, 0-100. */
  score: number;
  rank?: number;
  /** How many runs were ranked. */
  of?: number;
}

export interface EntryMeta {
  name: string;
  kind: string;
  tags: string[];
  /** `<tool>@<version>`, e.g. `formcad@0.34.1`; picks the generator and pins its version. */
  generator: string;
  /** License of the object itself (the code of this repo is MIT); empty until decided. */
  license: string;
  /** Date added, `YYYY-MM-DD`. */
  added: string;
  /** Near-duplicate group (same kind of object), a slug-like key the import computes. */
  group?: string;
  /** An owner favourite: shown by default, preferred within its group. */
  featured?: boolean;
  /** Never shown: left out of the build, the gallery and index.json. */
  hidden?: boolean;
  /** The owner's own rating, 0-100 (for later judge anchors). */
  rating?: number;
  source?: EntrySource;
  judge?: EntryJudge;
  checks?: { passed: number; total: number };
}

export interface Entry {
  slug: string;
  dir: string;
  meta: EntryMeta;
  /** The markdown body. */
  description: string;
}

const FENCE = "---";

/** Splits `---\n<yaml>\n---\n<body>` into its parsed frontmatter and the body. */
export function parseFrontmatter(text: string): { data: Record<string, unknown>; body: string } {
  const normalized = text.replace(/\r\n/g, "\n");
  if (!normalized.startsWith(`${FENCE}\n`)) return { data: {}, body: normalized.trim() };
  // The closing fence is a line of exactly `---`.
  const close = /^---[ \t]*$/m;
  const rest = normalized.slice(FENCE.length + 1);
  const m = close.exec(rest);
  if (!m) throw new Error("frontmatter has no closing ---");
  const yaml = rest.slice(0, m.index);
  const data = (Bun.YAML.parse(yaml) ?? {}) as Record<string, unknown>;
  if (typeof data !== "object" || Array.isArray(data)) throw new Error("frontmatter is not a mapping");
  const body = rest.slice(m.index + m[0].length).trim();
  return { data, body };
}

/** The inverse of `parseFrontmatter` for an entry: keys in a fixed order, undefined ones left out. */
export function serializeEntry(meta: EntryMeta, description: string): string {
  const ordered: Record<string, unknown> = {
    name: meta.name,
    kind: meta.kind,
    tags: meta.tags,
    generator: meta.generator,
    license: meta.license,
    added: meta.added,
    group: meta.group,
    featured: meta.featured,
    hidden: meta.hidden,
    rating: meta.rating,
    source: meta.source,
    judge: meta.judge,
    checks: meta.checks,
  };
  for (const key of Object.keys(ordered)) if (ordered[key] === undefined || ordered[key] === false) delete ordered[key];
  const yaml = Bun.YAML.stringify(ordered, null, 2).trimEnd();
  return `${FENCE}\n${yaml}\n${FENCE}\n\n${description.trim()}\n`;
}

const str = (v: unknown, fallback = ""): string => (typeof v === "string" ? v : v == null ? fallback : String(v));

/** Checks and normalises parsed frontmatter; throws with the missing field. */
export function toMeta(data: Record<string, unknown>, where: string): EntryMeta {
  for (const key of ["name", "generator"]) {
    if (typeof data[key] !== "string" || !data[key]) throw new Error(`${where}: frontmatter needs \`${key}\``);
  }
  const generator = str(data.generator);
  if (!/^[a-z0-9][\w.-]*@[\w.+-]+$/i.test(generator)) {
    throw new Error(`${where}: generator must be <tool>@<version> (got "${generator}")`);
  }
  // YAML 1.2 reads `hidden: yes` as a string: an error, or the entry would be published.
  for (const key of ["featured", "hidden"]) {
    if (data[key] != null && typeof data[key] !== "boolean") throw new Error(`${where}: ${key} must be true or false`);
  }
  if (data.tags != null && !Array.isArray(data.tags)) throw new Error(`${where}: tags must be a list, like [a, b]`);
  const tags = (data.tags ?? []).map((t) => str(t)).filter(Boolean);
  // YAML reads an unquoted 2026-12-15 as a string in Bun; a Date would come from other parsers.
  const added = data.added instanceof Date ? data.added.toISOString().slice(0, 10) : str(data.added);
  const rating = data.rating;
  if (rating !== undefined && rating !== null && (typeof rating !== "number" || rating < 0 || rating > 100)) {
    throw new Error(`${where}: rating must be a number from 0 to 100`);
  }
  return {
    name: str(data.name),
    kind: str(data.kind),
    tags,
    generator,
    license: str(data.license),
    added,
    ...(data.group ? { group: str(data.group) } : {}),
    ...(data.featured === true ? { featured: true } : {}),
    ...(data.hidden === true ? { hidden: true } : {}),
    ...(typeof rating === "number" ? { rating } : {}),
    source: data.source as EntrySource | undefined,
    judge: data.judge as EntryJudge | undefined,
    checks: data.checks as EntryMeta["checks"],
  };
}

/** `formcad@0.34.1` -> `{ tool: "formcad", version: "0.34.1" }`. */
export function splitGenerator(generator: string): { tool: string; version: string } {
  const at = generator.lastIndexOf("@");
  return { tool: generator.slice(0, at), version: generator.slice(at + 1) };
}

export function readEntry(entriesDir: string, slug: string): Entry {
  const dir = join(entriesDir, slug);
  const { data, body } = parseFrontmatter(readFileSync(join(dir, "entry.md"), "utf8"));
  return { slug, dir, meta: toMeta(data, `${slug}/entry.md`), description: body };
}

/** Every `entries/<slug>/entry.md`, sorted by slug. A missing `entries/` is an empty library. */
export function loadEntries(entriesDir: string): Entry[] {
  if (!existsSync(entriesDir)) return [];
  return readdirSync(entriesDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(join(entriesDir, d.name, "entry.md")))
    .map((d) => d.name)
    .sort()
    .map((slug) => readEntry(entriesDir, slug));
}

export function slugify(text: string): string {
  let slug = text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  // At most 60 characters, cut at a word boundary where there is one.
  if (slug.length > 60) {
    const cut = slug.lastIndexOf("-", 60);
    slug = cut > 0 ? slug.slice(0, cut) : slug.slice(0, 60);
  }
  return slug || "entry";
}
