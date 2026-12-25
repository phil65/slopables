/**
 * Reads formcad eval results and turns passed runs into library candidates: finds the runs, looks up
 * their judge score, groups near-duplicates (same kind of object) and pulls a description out of
 * the agent's final reply. Plain heuristics, no model calls.
 *
 * Layout: `<results>/<experiment>/<task>/<server>/<variant>/<repeat>/` with `digest.json`,
 * `artifacts/recipe.json`, maybe `run.json`; judge scores in `<experiment>/judgments/<task>.json`.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";

export interface Judge {
  /** `round(100 * sigmoid(logit))`. */
  score: number;
  logit: number;
  rank?: number;
  of: number;
  reasons: string[];
}

export interface Run {
  dir: string;
  experimentDir: string;
  experiment: string;
  task: string;
  server: string;
  variant: string;
  repeat: number;
  status: string;
  checks: { passed: number; total: number };
  /** `<tool>@<version>` of the MCP server the run used. */
  generator: string;
  agent?: string;
  costUsd?: number;
  /** `artifacts/recipe.json`, when the run left one. */
  recipePath?: string;
  /** The recipe's `name`, else the folder path. */
  name: string;
  judge?: Judge;
}

/** `server/variant/repeat`, the key of a run in its task's judgments. */
export const runKey = (run: Pick<Run, "server" | "variant" | "repeat">) => `${run.server}/${run.variant}/${run.repeat}`;

export const sigmoidScore = (logit: number) => Math.round(100 / (1 + Math.exp(-logit)));

const SKIP_DIRS = new Set(["work", "artifacts", "judgments", "node_modules"]);

/** Every run folder (one with a `digest.json`) under the given paths; a path may be a run folder itself. */
export function findRunDirs(paths: string[]): string[] {
  const found = new Set<string>();
  const walk = (dir: string, depth: number) => {
    if (existsSync(join(dir, "digest.json"))) {
      found.add(resolve(dir));
      return;
    }
    if (depth > 6) return;
    for (const d of readdirSync(dir, { withFileTypes: true })) {
      if (d.isDirectory() && !SKIP_DIRS.has(d.name) && !d.name.startsWith("_") && !d.name.startsWith(".")) {
        walk(join(dir, d.name), depth + 1);
      }
    }
  };
  for (const p of paths) {
    if (!existsSync(p)) throw new Error(`no such directory: ${p}`);
    walk(p, 0);
  }
  return [...found].sort();
}

function readJson<T>(path: string): T | undefined {
  try {
    return JSON.parse(readFileSync(path, "utf8")) as T;
  } catch {
    return undefined;
  }
}

interface Judgments {
  scores?: Record<string, { score: number; rank?: number }>;
  batches?: {
    status?: string;
    superseded?: boolean;
    runs?: Record<string, { key: string; started_at?: string }>;
    reasons?: Record<string, string>;
  }[];
}

const judgmentsCache = new Map<string, Judgments | undefined>();

export function judgeFor(experimentDir: string, task: string, key: string, startedAt?: string): Judge | undefined {
  const path = join(experimentDir, "judgments", `${task}.json`);
  if (!judgmentsCache.has(path)) judgmentsCache.set(path, readJson<Judgments>(path));
  const j = judgmentsCache.get(path);
  const s = j?.scores?.[key];
  if (!j || !s) return undefined;
  let sawKey = false;
  let matchedCurrent = false;
  const reasons: string[] = [];
  for (const batch of j.batches ?? []) {
    const valid = !batch.superseded && (batch.status === undefined || batch.status === "ok");
    for (const [letter, run] of Object.entries(batch.runs ?? {})) {
      if (run.key !== key) continue;
      sawKey = true;
      if (!valid) continue;
      if (startedAt !== undefined && run.started_at !== undefined && run.started_at !== startedAt) continue;
      matchedCurrent = true;
      const reason = batch.reasons?.[letter];
      if (reason) reasons.push(reason);
    }
  }
  if (sawKey && !matchedCurrent) return undefined;
  return {
    score: sigmoidScore(s.score),
    logit: s.score,
    rank: s.rank,
    of: Object.keys(j.scores ?? {}).length,
    reasons,
  };
}

interface Digest {
  experiment_id: string;
  task_id: string;
  server_id: string;
  variant_id: string;
  repeat: number;
  status: string;
  started_at?: string;
  cost_usd?: number;
  checks?: { passed: number; total: number };
  server?: { name?: string; version?: string };
  agent?: { type?: string; model?: string };
}

export function readRun(runDir: string): Run {
  const dir = resolve(runDir);
  const digest = readJson<Digest>(join(dir, "digest.json"));
  if (!digest) throw new Error(`${dir}: no readable digest.json`);
  // <experiment>/<task>/<server>/<variant>/<repeat>
  const experimentDir = dirname(dirname(dirname(dirname(dir))));
  const recipePath = join(dir, "artifacts", "recipe.json");
  const recipe = existsSync(recipePath) ? readJson<{ name?: string }>(recipePath) : undefined;
  const run: Run = {
    dir,
    experimentDir,
    experiment: digest.experiment_id ?? basename(experimentDir),
    task: digest.task_id,
    server: digest.server_id,
    variant: digest.variant_id,
    repeat: digest.repeat,
    status: digest.status,
    checks: { passed: digest.checks?.passed ?? 0, total: digest.checks?.total ?? 0 },
    generator: `${digest.server?.name ?? "formcad"}@${digest.server?.version ?? digest.server_id}`,
    agent: [digest.agent?.type, digest.agent?.model].filter(Boolean).join(" ") || undefined,
    costUsd: digest.cost_usd,
    recipePath: recipe ? recipePath : undefined,
    name: recipe?.name?.trim() || `${digest.task_id}/${digest.variant_id}/${digest.repeat}`,
  };
  run.judge = judgeFor(experimentDir, run.task, runKey(run), digest.started_at);
  return run;
}

/** A candidate passed every check and left a recipe. */
export const isCandidate = (run: Run) =>
  run.status === "passed" && run.checks.total > 0 && run.checks.passed === run.checks.total && !!run.recipePath;

// --- grouping -------------------------------------------------------------------------------

const STOPWORDS = new Set(["a", "an", "and", "the", "of", "with", "for", "on", "in", "to", "by", "single", "simple"]);
/** Words that name the same kind of thing. */
const SYNONYMS: Record<string, string> = { case: "box", enclosure: "box", housing: "box", container: "box" };

/** Crude stem: plural, -ing, -ed, -en, a final e ("hinged"/"hinge", "driven"/"drive" meet). */
export function stem(word: string): string {
  let w = word;
  if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) w = w.slice(0, -1);
  for (const suffix of ["ing", "ed", "en"]) {
    if (w.length > suffix.length + 3 && w.endsWith(suffix)) {
      w = w.slice(0, -suffix.length);
      break;
    }
  }
  if (w.length > 3 && w.endsWith("e")) w = w.slice(0, -1);
  return w;
}

/** Splits camelCase and any non-alphanumerics, lowercases. */
const words = (text: string) =>
  text
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

export function nameTokens(name: string): Set<string> {
  return new Set(
    words(name)
      .filter((w) => !STOPWORDS.has(w) && !/^\d+$/.test(w))
      .map((w) => SYNONYMS[w] ?? w)
      .map(stem),
  );
}

interface RecipeShape {
  params?: Record<string, unknown>;
  components?: Record<string, unknown>;
  steps?: { op?: string }[];
}

/** What the recipe is made of: its component names and the words of its param names. */
export function structureTokens(recipe: RecipeShape): Set<string> {
  const tokens = new Set<string>();
  for (const name of Object.keys(recipe.components ?? {})) tokens.add(`c:${stem(name.toLowerCase())}`);
  for (const name of Object.keys(recipe.params ?? {}))
    for (const w of words(name)) if (w.length > 2) tokens.add(`p:${stem(w)}`);
  return tokens;
}

const overlap = (a: Set<string>, b: Set<string>) => {
  if (!a.size || !b.size) return 0;
  let n = 0;
  for (const t of a) if (b.has(t)) n++;
  return n / Math.min(a.size, b.size);
};

const jaccard = (a: Set<string>, b: Set<string>) => {
  if (!a.size && !b.size) return 0;
  let n = 0;
  for (const t of a) if (b.has(t)) n++;
  return n / (a.size + b.size - n);
};

export interface Shape {
  name: Set<string>;
  structure: Set<string>;
}

/** 0..1: mostly the name (the agent names what it built), the recipe's structure breaks ties. */
export function similarity(a: Shape, b: Shape): number {
  return 0.7 * overlap(a.name, b.name) + 0.3 * jaccard(a.structure, b.structure);
}

export const GROUP_THRESHOLD = 0.5;

/** Groups items whose similarity reaches the threshold (single linkage); groups and members best first. */
export function group<T>(
  items: T[],
  shape: (t: T) => Shape,
  score: (t: T) => number,
  threshold = GROUP_THRESHOLD,
): T[][] {
  const shapes = items.map(shape);
  const parent = items.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i]!)));
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      if (similarity(shapes[i]!, shapes[j]!) >= threshold) parent[find(i)] = find(j);
    }
  }
  const groups = new Map<number, T[]>();
  items.forEach((item, i) => {
    const root = find(i);
    groups.set(root, [...(groups.get(root) ?? []), item]);
  });
  const sorted = [...groups.values()].map((g) => g.sort((a, b) => score(b) - score(a)));
  return sorted.sort((a, b) => score(b[0]!) - score(a[0]!));
}

export function runShape(run: Run): Shape {
  const recipe = run.recipePath ? (readJson<RecipeShape>(run.recipePath) ?? {}) : {};
  return { name: nameTokens(run.name), structure: structureTokens(recipe) };
}

// --- description ----------------------------------------------------------------------------

/**
 * The agent's last message. `run.json` keeps the text of all its messages run together without a
 * separator ("...instead.I built a..."), so a sentence end followed directly by a capital letter
 * marks where a message starts.
 */
export function finalReply(answer: string): string {
  // Only "word." + a word that starts a sentence ("I ", "The"), so `Math.PI` or "v.STEP" stay whole.
  const parts = answer.split(/(?<=[a-z0-9)`*][.!?:])(?=[A-Z](?:[a-z']|\s))/);
  for (let i = parts.length - 1; i >= 0; i--) {
    if (/^I(?:'ve| have)? (built|designed|made|created) /.test(parts[i]!)) return parts.slice(i).join("").trim();
  }
  return (parts.at(-1) ?? "").trim();
}

const HEADING = /^(?:#{1,6}\s+(.+?)\s*#*|\*\*([^*]+)\*\*\s*(?:\([^)]*\))?\s*:?)\s*$/;
const BOLD_LEAD_COLON = /^\*\*([^*]+)\*\*[^.]*:\s*$/;
/** Sections of the final reply that describe the object (the rest is params, checks, complaints). */
const KEEP = /^(what it is|what i built|parts|motion|how it works|mechanism)\b/i;
/** Lead sentences about the build or exported files, not the object. */
const STATUS =
  /\b(build|warnings?|param ?check|paramCheck|modelId|expects?|checks?|variants?|sweep|compared|tested|tried)\b|\.(?:step|stp|3mf|stl|glb|gltf|png|webp|apng|svg)\b/i;

function sections(text: string): { heading: string; body: string }[] {
  const out: { heading: string; lines: string[] }[] = [{ heading: "", lines: [] }];
  for (const line of text.split("\n")) {
    const m = line.trim().match(HEADING) ?? line.trim().match(BOLD_LEAD_COLON);
    if (m) out.push({ heading: (m[1] ?? m[2] ?? "").replace(/:$/, "").trim(), lines: [] });
    else out.at(-1)!.lines.push(line);
  }
  return out.map((s) => ({ heading: s.heading, body: s.lines.join("\n").trim() }));
}

/** A short description from the agent's final reply: the lead (without build status) and the parts. */
export function describeFromReply(reply: string): string {
  const [lead, ...rest] = sections(reply);
  const firstParagraph = (lead?.body ?? "").split(/\n\s*\n/)[0] ?? "";
  const sentences = firstParagraph.split(/(?<=[.!?])\s+/).filter((s, i) => i === 0 || !STATUS.test(s));
  const leadText = sentences
    .join(" ")
    .replace(
      /^I(?:'ve| have)? (?:built|designed|made|created) (a|an|the) /,
      (_, article: string) => `${article[0]!.toUpperCase()}${article.slice(1)} `,
    )
    .replace(/\s*\((?:`?modelId:?[^)]*)\)/g, "")
    .replace(/\s+as (?:the )?model `[^`]+`/g, "")
    .trim();
  const parts = [leadText];
  for (const s of rest) {
    if (!KEEP.test(s.heading) || !s.body) continue;
    parts.push(/^what (it is|i built)/i.test(s.heading) ? s.body : `**${s.heading}**\n\n${s.body}`);
  }
  return parts.filter(Boolean).join("\n\n");
}

/** The description for an entry: from `run.json`'s final reply, else the judge's reasons. */
export function describeRun(run: Run): string {
  const runJson = readJson<{ turns?: { answer?: string }[] }>(join(run.dir, "run.json"));
  const answer = runJson?.turns?.at(-1)?.answer;
  if (answer) {
    const text = describeFromReply(finalReply(answer));
    if (text) return text;
  }
  return run.judge?.reasons.join("\n\n") ?? "";
}

/** A default kind from the name: lowercased, without a "with ..." tail. */
export function defaultKind(name: string): string {
  return name
    .split(/\s+(?:with|for|driven by)\s+/i)[0]!
    .toLowerCase()
    .trim();
}
