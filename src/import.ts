/**
 * Proposes library entries from formcad eval results, and adds the ones the owner picks.
 *
 *   bun run import <results-dir>...         list candidates, near-duplicates grouped
 *   bun run import --add <run-dir> [--slug s] [--kind k] [--tags a,b] [--force]
 */
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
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
  runShape,
} from "./candidates.ts";
import { type EntryMeta, loadEntries, serializeEntry, slugify } from "./entry.ts";

/** A path to show: relative to `cwd` when it is below it, else absolute. */
const shown = (path: string, cwd: string) => {
  const rel = relative(cwd, path);
  return rel.startsWith("..") ? path : rel;
};

/** A run's identity: `<experiment>/<task>/<server>/<variant>/<repeat>`, as its folder path. */
const sourceKey = (s: { experiment: string; task: string; server?: string; variant: string; repeat: number }) =>
  `${s.experiment}/${s.task}/${s.server ?? "?"}/${s.variant}/${s.repeat}`;

/** The entry for a run: frontmatter and description, nothing written yet. */
export function entryFromRun(
  run: Run,
  options: { kind?: string; tags?: string[]; today?: string } = {},
): { meta: EntryMeta; description: string } {
  const meta: EntryMeta = {
    name: run.name,
    kind: options.kind ?? defaultKind(run.name),
    tags: options.tags ?? [],
    generator: run.generator,
    license: "",
    added: options.today ?? new Date().toISOString().slice(0, 10),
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

/** The candidate list as text. `inLibrary` maps a source key to the slug that already has it. */
export function formatCandidates(runs: Run[], inLibrary: Map<string, string>, cwd = process.cwd()): string {
  const candidates = runs.filter(isCandidate);
  const lines: string[] = [];
  const skipped = runs.length - candidates.length;
  lines.push(
    `${runs.length} runs, ${candidates.length} candidates (all checks passed, with recipe.json)${skipped ? `, ${skipped} skipped` : ""}.`,
  );
  for (const run of runs.filter((r) => !isCandidate(r))) {
    const why = run.status !== "passed" ? `status ${run.status}` : !run.recipePath ? "no recipe.json" : `checks ${run.checks.passed}/${run.checks.total}`;
    lines.push(`  skipped ${shown(run.dir, cwd)}: ${why}`);
  }
  const score = (r: Run) => r.judge?.score ?? -1;
  const groups = group(candidates, runShape, score);
  groups.forEach((members, i) => {
    const label = members.length > 1 ? ` (${members.length} alike: keep the best)` : "";
    lines.push("", `${i + 1}. ${defaultKind(members[0]!.name)}${label}`);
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

function addEntry(runDir: string, options: { slug?: string; kind?: string; tags?: string[]; force: boolean; entriesDir: string }) {
  const run = readRun(resolve(runDir));
  if (!run.recipePath) throw new Error(`${runDir}: no artifacts/recipe.json`);
  if (!isCandidate(run)) console.warn(`warning: the run did not pass every check (${run.checks.passed}/${run.checks.total}, ${run.status})`);
  const slug = options.slug ? slugify(options.slug) : slugify(run.name);
  const dir = join(options.entriesDir, slug);
  if (existsSync(dir) && !options.force) throw new Error(`${dir} exists (pick another --slug, or --force)`);
  const { meta, description } = entryFromRun(run, options);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "entry.md"), serializeEntry(meta, description));
  copyFileSync(run.recipePath, join(dir, "recipe.json"));
  console.log(`added ${dir}/ (${meta.name}, ${meta.generator}). Read entry.md: the description is a first draft.`);
}

if (import.meta.main) {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      add: { type: "string" },
      slug: { type: "string" },
      kind: { type: "string" },
      tags: { type: "string" },
      force: { type: "boolean", default: false },
      entries: { type: "string", default: "entries" },
      help: { type: "boolean", short: "h", default: false },
    },
  });
  try {
    if (values.help || (!values.add && !positionals.length)) {
      console.log(`Usage:
  bun run import <results-dir>...     list candidates from formcad eval results (near-duplicates grouped)
  bun run import --add <run-dir> [--slug s] [--kind k] [--tags a,b] [--force]
                                      write entries/<slug>/ (entry.md + recipe.json)`);
    } else if (values.add) {
      const tags = values.tags?.split(",").map((t) => t.trim()).filter(Boolean);
      addEntry(values.add, { slug: values.slug, kind: values.kind, tags, force: values.force, entriesDir: values.entries });
    } else {
      const runs = findRunDirs(positionals).map(readRun);
      const inLibrary = new Map<string, string>();
      for (const e of loadEntries(values.entries)) if (e.meta.source) inLibrary.set(sourceKey(e.meta.source), e.slug);
      console.log(formatCandidates(runs, inLibrary));
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
