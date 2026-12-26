/**
 * Proposes library entries from formcad eval results, and adds the ones the owner picks.
 *
 * The library takes every run that passed its checks; which ones the gallery shows is decided when
 * it is read (`select.ts`), from the judge score, the group and the owner's `featured` / `hidden`.
 *
 *   bun run import <results-dir>...         list candidates, near-duplicates grouped
 *   bun run import --add <run-dir> [--slug s] [--kind k] [--tags a,b] [--generator g] [--force]
 *   bun run import --add-all <results-dir>... [--generator g]
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { parseArgs } from "node:util";
import {
  defaultKind,
  describeRun,
  findRunDirs,
  group,
  isCandidate,
  readRun,
  type Run,
  nameTokens,
  runShape,
  type Shape,
  structureTokens,
} from "./candidates.ts";
import { type Entry, type EntryMeta, loadEntries, serializeEntry, slugify } from "./entry.ts";

/** A path to show: relative to `cwd` when it is below it, else absolute. */
const shown = (path: string, cwd: string) => {
  const rel = relative(cwd, path);
  return rel.startsWith("..") ? path : rel;
};

/** A run's identity: `<experiment>/<task>/<server>/<variant>/<repeat>`, as its folder path. */
export const sourceKey = (s: { experiment: string; task: string; server?: string; variant: string; repeat: number }) =>
  `${s.experiment}/${s.task}/${s.server ?? "?"}/${s.variant}/${s.repeat}`;

/** The entry for a run: frontmatter and description, nothing written yet. */
export function entryFromRun(
  run: Run,
  options: { kind?: string; tags?: string[]; today?: string; group?: string; generator?: string } = {},
): { meta: EntryMeta; description: string } {
  const meta: EntryMeta = {
    name: run.name,
    kind: options.kind ?? defaultKind(run.name),
    tags: options.tags ?? [],
    generator: options.generator ?? run.generator,
    license: "",
    added: options.today ?? new Date().toISOString().slice(0, 10),
    ...(options.group ? { group: options.group } : {}),
    source: {
      experiment: run.experiment,
      task: run.task,
      server: run.server,
      variant: run.variant,
      repeat: run.repeat,
      ...(run.agent ? { agent: run.agent } : {}),
    },
    judge: run.judge ? { score: run.judge.score, rank: run.judge.rank, of: run.judge.of } : undefined,
    checks: run.checks,
  };
  return { meta, description: describeRun(run) };
}

const GENERATOR = /^[a-z0-9][\w.-]*@[\w.+-]+$/i;

function checkGenerator(generator: string | undefined): string | undefined {
  if (generator !== undefined && !GENERATOR.test(generator))
    throw new Error(`--generator must be <tool>@<version> (got "${generator}")`);
  return generator;
}

/** An entry already in the library, as the grouping sees it. */
interface LibraryItem {
  slug: string;
  name: string;
  group?: string;
  score: number;
  shape: Shape;
}

export function libraryItems(entries: Entry[]): LibraryItem[] {
  return entries.map((e) => {
    let recipe = {};
    try {
      recipe = JSON.parse(readFileSync(join(e.dir, "recipe.json"), "utf8"));
    } catch {
      // another generator's source: the name alone groups it
    }
    return {
      slug: e.slug,
      name: e.meta.name,
      group: e.meta.group,
      score: e.meta.judge?.score ?? -1,
      shape: { name: nameTokens(e.meta.name), structure: structureTokens(recipe) },
    };
  });
}

/**
 * The group key of each run: runs and library entries of the same kind form a group (`group()`); a
 * group that has library entries keeps their key, a new one gets a slug of its best member's kind,
 * made unique (`gear`, `gear-2`) so that unrelated groups never share a key.
 */
export function assignGroups(runs: Run[], library: LibraryItem[]): Map<Run, string> {
  type Item = { run?: Run; lib?: LibraryItem; name: string; score: number; shape: Shape };
  const items: Item[] = [
    ...library.map((lib) => ({ lib, name: lib.name, score: lib.score, shape: lib.shape })),
    ...runs.map((run) => ({ run, name: run.name, score: run.judge?.score ?? -1, shape: runShape(run) })),
  ];
  const used = new Set(library.flatMap((l) => (l.group ? [l.group] : [])));
  const result = new Map<Run, string>();
  for (const members of group(
    items,
    (i) => i.shape,
    (i) => i.score,
  )) {
    const counts = new Map<string, number>();
    for (const m of members) if (m.lib?.group) counts.set(m.lib.group, (counts.get(m.lib.group) ?? 0) + 1);
    let key = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0];
    if (!key) {
      const base = slugify(defaultKind(members[0]!.name));
      key = base;
      for (let n = 2; used.has(key); n++) key = `${base}-${n}`;
      used.add(key);
    }
    for (const m of members) if (m.run) result.set(m.run, key);
  }
  return result;
}

/** `base`, else `base-2`, `base-3`, ... whichever is not taken; marks it taken. */
function uniqueSlug(base: string, taken: Set<string>): string {
  let slug = base;
  for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`;
  taken.add(slug);
  return slug;
}

function writeEntry(dir: string, run: Run, meta: EntryMeta, description: string) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "entry.md"), serializeEntry(meta, description));
  copyFileSync(run.recipePath!, join(dir, "recipe.json"));
}

export interface Added {
  slug: string;
  group: string;
  run: Run;
}

/**
 * Adds every run under `paths` that passed its checks and is not in the library yet, best judged
 * first (so it gets the plain slug). Returns what it added.
 */
export function addAll(paths: string[], options: { entriesDir: string; generator?: string; today?: string }): Added[] {
  const generator = checkGenerator(options.generator);
  const entries = loadEntries(options.entriesDir);
  const known = new Set(entries.flatMap((e) => (e.meta.source ? [sourceKey(e.meta.source)] : [])));
  const runs = findRunDirs(paths)
    .map(readRun)
    .filter((r) => isCandidate(r) && !known.has(sourceKey(r)))
    .sort((a, b) => (b.judge?.score ?? -1) - (a.judge?.score ?? -1) || a.dir.localeCompare(b.dir))
    .filter((r) => {
      const key = sourceKey(r);
      if (known.has(key)) return false;
      known.add(key);
      return true;
    });
  const groups = assignGroups(runs, libraryItems(entries));
  const taken = new Set(existsSync(options.entriesDir) ? readdirSync(options.entriesDir) : []);
  return runs.map((run) => {
    const slug = uniqueSlug(slugify(run.name), taken);
    const group = groups.get(run)!;
    const { meta, description } = entryFromRun(run, { group, generator, today: options.today });
    writeEntry(join(options.entriesDir, slug), run, meta, description);
    return { slug, group, run };
  });
}

/** The candidate list as text. `inLibrary` maps a source key to the slug that already has it. */
export function formatCandidates(
  runs: Run[],
  inLibrary: Map<string, string>,
  cwd = process.cwd(),
  groupKeys: Map<Run, string> = new Map(),
): string {
  const candidates = runs.filter(isCandidate);
  const lines: string[] = [];
  const skipped = runs.length - candidates.length;
  lines.push(
    `${runs.length} runs, ${candidates.length} candidates (all checks passed, with recipe.json)${skipped ? `, ${skipped} skipped` : ""}.`,
  );
  for (const run of runs.filter((r) => !isCandidate(r))) {
    const why =
      run.status !== "passed"
        ? `status ${run.status}`
        : !run.recipePath
          ? "no recipe.json"
          : `checks ${run.checks.passed}/${run.checks.total}`;
    lines.push(`  skipped ${shown(run.dir, cwd)}: ${why}`);
  }
  const score = (r: Run) => r.judge?.score ?? -1;
  const groups = group(candidates, runShape, score);
  groups.forEach((members, i) => {
    const label = members.length > 1 ? ` (${members.length} alike: keep the best)` : "";
    // Only runs that are not in the library yet have a key; the best one often is.
    const key = members.map((m) => groupKeys.get(m)).find(Boolean);
    lines.push("", `${i + 1}. ${defaultKind(members[0]!.name)}${label}${key ? `  [group: ${key}]` : ""}`);
    for (const run of members) {
      const rank = run.judge?.rank !== undefined ? ` #${run.judge.rank}/${run.judge.of}` : "";
      const judge = run.judge ? `${String(run.judge.score).padStart(3)}${rank}` : "  - unjudged";
      const owned = inLibrary.get(sourceKey(run));
      lines.push(
        `   ${judge}  ${run.name}${owned ? `  [in library: ${owned}]` : ""}`,
        `            ${run.experiment}/${run.task} ${run.variant}/${run.repeat}  ${shown(run.dir, cwd)}`,
      );
    }
  });
  return lines.join("\n");
}

/**
 * What a new import of the same run keeps of the entry: the fields the owner sets by hand, and the
 * generator version, which `--add-all --generator` may have set.
 */
function ownerFields(old: EntryMeta): Partial<EntryMeta> {
  const { tags, generator, license, featured, hidden, rating } = old;
  return {
    tags,
    generator,
    license,
    featured,
    hidden,
    rating,
    ...(old.added ? { added: old.added } : {}),
    ...(old.group ? { group: old.group } : {}),
    // A kind that the import made up follows the name.
    ...(old.kind && old.kind !== defaultKind(old.name) ? { kind: old.kind } : {}),
  };
}

function addEntry(
  runDir: string,
  options: { slug?: string; kind?: string; tags?: string[]; generator?: string; force: boolean; entriesDir: string },
) {
  const run = readRun(resolve(runDir));
  if (!run.recipePath) throw new Error(`${runDir}: no artifacts/recipe.json`);
  if (!isCandidate(run))
    console.warn(`warning: the run did not pass every check (${run.checks.passed}/${run.checks.total}, ${run.status})`);
  const generator = checkGenerator(options.generator);
  const entries = loadEntries(options.entriesDir);
  const isSameRun = (e: Entry) => !!e.meta.source && sourceKey(e.meta.source) === sourceKey(run);
  // The run's own entry may have another slug than its name gives (`gear-2`).
  const own = options.force ? entries.find(isSameRun)?.slug : undefined;
  const slug = options.slug ? slugify(options.slug) : (own ?? slugify(run.name));
  const dir = join(options.entriesDir, slug);
  if (existsSync(dir) && !options.force) throw new Error(`${dir} exists (pick another --slug, or --force)`);
  const old = entries.find((e) => e.slug === slug);
  const group = assignGroups([run], libraryItems(entries.filter((e) => e !== old))).get(run);
  const { meta: fresh, description } = entryFromRun(run, { group });
  const { kind, tags } = options;
  const meta: EntryMeta = {
    ...fresh,
    ...(old && isSameRun(old) ? ownerFields(old.meta) : {}),
    ...(kind !== undefined ? { kind } : {}),
    ...(tags ? { tags } : {}),
    ...(generator ? { generator } : {}),
  };
  writeEntry(dir, run, meta, description);
  const what = `${dir}/ (${meta.name}, ${meta.generator}, group ${meta.group})`;
  if (!old) console.log(`added ${what}. Read entry.md: the description is a first draft.`);
  else if (isSameRun(old))
    console.log(`replaced ${what}. The fields set by hand are kept; the description is a first draft again.`);
  else console.log(`replaced ${what}: it was another run (${old.meta.name}), nothing of it is kept.`);
}

if (import.meta.main) {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      // `multiple` only to see a repeated --add
      add: { type: "string", multiple: true },
      "add-all": { type: "boolean", default: false },
      slug: { type: "string" },
      kind: { type: "string" },
      tags: { type: "string" },
      generator: { type: "string" },
      force: { type: "boolean", default: false },
      entries: { type: "string", default: "entries" },
      help: { type: "boolean", short: "h", default: false },
    },
  });
  const single = (["slug", "kind", "tags", "force"] as const).filter(
    (o) => values[o] !== undefined && values[o] !== false,
  );
  try {
    if (values.help || (!values.add && !positionals.length)) {
      console.log(`Usage:
  bun run import <results-dir>...     list candidates from formcad eval results (near-duplicates grouped)
  bun run import --add <run-dir> [--slug s] [--kind k] [--tags a,b] [--generator tool@version] [--force]
                                      write entries/<slug>/ (entry.md + recipe.json)
  bun run import --add-all <results-dir>... [--generator tool@version]
                                      add every run that passed its checks and is not in the library yet`);
    } else if (values.add) {
      const [runDir, ...more] = [...values.add, ...positionals];
      if (more.length || values["add-all"])
        throw new Error("--add takes one run folder; use --add-all <results-dir>... for several runs");
      const tags = values.tags
        ?.split(",")
        .map((t) => t.trim())
        .filter(Boolean);
      addEntry(runDir!, {
        slug: values.slug,
        kind: values.kind,
        tags,
        generator: values.generator,
        force: values.force,
        entriesDir: values.entries,
      });
    } else if (values["add-all"]) {
      if (single.length) throw new Error(`--${single.join(", --")} only with --add, not with --add-all`);
      const added = addAll(positionals, { entriesDir: values.entries, generator: values.generator });
      for (const a of added) {
        const score = a.run.judge ? String(a.run.judge.score).padStart(3) : "  -";
        console.log(
          `added ${score}  ${a.slug}  [group: ${a.group}]  ${a.run.experiment}/${a.run.task} ${a.run.variant}/${a.run.repeat}`,
        );
      }
      console.log(`${added.length} entries added to ${values.entries}/. The descriptions are first drafts.`);
    } else {
      const ignored = values.generator === undefined ? single : [...single, "generator"];
      if (ignored.length) throw new Error(`--${ignored.join(", --")} without --add or --add-all`);
      const runs = findRunDirs(positionals).map(readRun);
      const entries = loadEntries(values.entries);
      const inLibrary = new Map<string, string>();
      for (const e of entries) if (e.meta.source) inLibrary.set(sourceKey(e.meta.source), e.slug);
      const candidates = runs.filter((r) => isCandidate(r) && !inLibrary.has(sourceKey(r)));
      console.log(formatCandidates(runs, inLibrary, process.cwd(), assignGroups(candidates, libraryItems(entries))));
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
