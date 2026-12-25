/**
 * Builds the site from `entries/`: per entry the generator's outputs (cached by a hash of the source,
 * the generator version and BUILD_VERSION), then the gallery pages and `index.json`.
 *
 *   bun run build [--entries entries] [--out site] [--cache .cache/build] [--tools .cache/tools] [--jobs 3]
 *
 * It deletes only what a build wrote: `--out` must be missing, empty or an earlier site.
 */
import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { availableParallelism } from "node:os";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { parseArgs } from "node:util";
import { type Entry, loadEntries, splitGenerator } from "./entry.ts";
import { GENERATORS, type Generator } from "./generators.ts";
import { convertOutputs, SITE_FILES, type SiteFile } from "./media.ts";
import { selectDefaults, type Selection } from "./select.ts";
import { entryHtml, indexHtml, indexJson, type SiteEntry, STYLE } from "./site.ts";

/** Bump when the outputs of an unchanged source change (other options, conversions, ...): every entry rebuilds. */
export const BUILD_VERSION = 2;

const STAMP = "build.json";

interface Stamp {
  hash: string;
  generator: string;
  ms: number;
  files: string[];
}

export function entryHash(source: Uint8Array | string, generator: string, buildVersion = BUILD_VERSION): string {
  return createHash("sha256").update(`${generator}\0${buildVersion}\0`).update(source).digest("hex").slice(0, 16);
}

export interface BuildOptions {
  entriesDir: string;
  outDir: string;
  cacheDir: string;
  /** Where generators install their pinned versions (default: `tools` next to `cacheDir`). */
  toolsDir?: string;
  /** Entries built at the same time, a positive integer (default 3). */
  jobs?: number;
  generators?: Record<string, Generator>;
  /** Turns the raw outputs into the served files (tests replace it). */
  convert?: (dir: string) => Promise<void>;
  log?: (line: string) => void;
}

export interface EntryResult {
  slug: string;
  cached: boolean;
  ms: number;
  error?: string;
}

function generatorFor(entry: Entry, generators: Record<string, Generator>): { gen: Generator; version: string } {
  const { tool, version } = splitGenerator(entry.meta.generator);
  const gen = generators[tool];
  if (!gen)
    throw new Error(`${entry.slug}: unknown generator "${tool}" (known: ${Object.keys(generators).join(", ")})`);
  return { gen, version };
}

interface Planned {
  entry: Entry;
  gen: Generator;
  version: string;
  sourcePath: string;
  hash: string;
  /** The cached outputs have the same hash. */
  fresh: boolean;
}

function plan(entry: Entry, generators: Record<string, Generator>, cacheDir: string): Planned {
  const { gen, version } = generatorFor(entry, generators);
  const sourcePath = join(entry.dir, gen.sourceFile);
  if (!existsSync(sourcePath)) throw new Error(`${entry.slug}: no ${gen.sourceFile}`);
  const hash = entryHash(readFileSync(sourcePath), entry.meta.generator);
  const dir = join(cacheDir, entry.slug);
  return { entry, gen, version, sourcePath, hash, fresh: hasOutputs(dir, hash) };
}

/** The cache dir holds a complete build of this hash. A missing or unreadable stamp means stale. */
export function hasOutputs(dir: string, hash: string): boolean {
  try {
    const stamp = JSON.parse(readFileSync(join(dir, STAMP), "utf8")) as Partial<Stamp>;
    return (
      stamp.hash === hash &&
      Array.isArray(stamp.files) &&
      stamp.files.length > 0 &&
      stamp.files.every((f) => typeof f === "string" && existsSync(join(dir, f)))
    );
  } catch {
    return false;
  }
}

/** Builds one entry into `<cacheDir>/<slug>/` (via a temp dir, so a failed build leaves no half state). */
async function buildEntry(
  p: Planned,
  cacheDir: string,
  toolsDir: string,
  convert: (dir: string) => Promise<void>,
): Promise<number> {
  const dir = join(cacheDir, p.entry.slug);
  const tmp = `${dir}.tmp`;
  rmSync(tmp, { recursive: true, force: true });
  mkdirSync(tmp, { recursive: true });
  const started = performance.now();
  try {
    await p.gen.run(resolve(p.sourcePath), resolve(tmp), p.version, toolsDir);
    await convert(tmp);
  } catch (error) {
    rmSync(tmp, { recursive: true, force: true });
    throw error;
  }
  const ms = Math.round(performance.now() - started);
  const files = Object.values(SITE_FILES).filter((f) => existsSync(join(tmp, f)));
  const stamp: Stamp = { hash: p.hash, generator: p.entry.meta.generator, ms, files };
  writeFileSync(join(tmp, STAMP), `${JSON.stringify(stamp, null, 2)}\n`);
  rmSync(dir, { recursive: true, force: true });
  renameSync(tmp, dir);
  return ms;
}

/** Runs `fn` over `items` with at most `jobs` at a time, in order of the results. */
async function pool<T, R>(items: T[], jobs: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(jobs, items.length) }, worker));
  return results;
}

/** Copies an entry's cached outputs and source into the site and describes them. */
function prepareSiteEntry(
  { entry, gen, hash }: Planned,
  selection: Selection,
  cacheDir: string,
  outDir: string,
): { site: SiteEntry; dest: string } {
  if (!hasOutputs(join(cacheDir, entry.slug), hash)) throw new Error(`${entry.slug}: no built outputs to publish`);
  const rel = `entries/${entry.slug}`;
  const dest = join(outDir, rel);
  mkdirSync(dest, { recursive: true });
  const files: SiteEntry["files"] = {};
  for (const [key, file] of Object.entries(SITE_FILES) as [SiteFile, string][]) {
    const from = join(cacheDir, entry.slug, file);
    if (!existsSync(from)) continue;
    copyFileSync(from, join(dest, file));
    files[key] = { path: `${rel}/${file}`, bytes: statSync(from).size };
  }
  const sourcePath = join(entry.dir, gen.sourceFile);
  copyFileSync(sourcePath, join(dest, gen.sourceFile));
  files.source = { path: `${rel}/${gen.sourceFile}`, bytes: statSync(sourcePath).size };
  const site: SiteEntry = {
    entry,
    params: gen.params(readFileSync(sourcePath, "utf8")),
    generatorHomepage: gen.homepage,
    files,
    selection,
  };
  return { site, dest };
}

/** `path` is `dir` or below it. */
function isInside(dir: string, path: string): boolean {
  const rel = relative(resolve(dir), resolve(path));
  return rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

/** Throws unless `outDir`, which the build replaces, is missing, empty or a site of an earlier build. */
function checkOutDir(outDir: string, inputs: string[]) {
  for (const path of inputs)
    if (isInside(outDir, path)) throw new Error(`the build would delete ${resolve(path)}: use another --out`);
  if (!existsSync(outDir) || !readdirSync(outDir).length) return;
  try {
    const index = JSON.parse(readFileSync(join(outDir, "index.json"), "utf8")) as {
      format?: unknown;
      entries?: unknown;
    };
    if (typeof index.format === "number" && Array.isArray(index.entries)) return;
  } catch {
    // no index.json, or not one of ours
  }
  throw new Error(`${outDir} is not empty and not a site of an earlier build: use another --out, or empty it`);
}

export async function build(options: BuildOptions): Promise<EntryResult[]> {
  const { entriesDir, outDir, cacheDir } = options;
  const jobs = options.jobs ?? 3;
  if (!Number.isInteger(jobs) || jobs < 1) throw new Error(`jobs must be a positive integer (got ${options.jobs})`);
  const toolsDir = resolve(options.toolsDir ?? join(cacheDir, "..", "tools"));
  const generators = options.generators ?? GENERATORS;
  const log = options.log ?? console.log;
  checkOutDir(outDir, [process.cwd(), entriesDir, cacheDir, toolsDir]);
  // Hidden entries are not built, not shown and not in index.json.
  const entries = loadEntries(entriesDir).filter((e) => !e.meta.hidden);
  mkdirSync(cacheDir, { recursive: true });
  const planned = entries.map((entry) => plan(entry, generators, cacheDir));

  // Drop cached outputs of entries that are gone, and what an interrupted build left.
  const slugs = new Set(entries.map((e) => e.slug));
  for (const name of readdirSync(cacheDir))
    if (!slugs.has(name) && (name.endsWith(".tmp") || existsSync(join(cacheDir, name, STAMP))))
      rmSync(join(cacheDir, name), { recursive: true, force: true });

  // Install each generator version once before the parallel builds (concurrent installs race).
  const toPrepare = new Map(planned.filter((p) => !p.fresh).map((p) => [p.entry.meta.generator, p]));
  for (const { gen, version } of toPrepare.values()) await gen.prepare?.(version, toolsDir);

  // Generators install into <toolsDir>/<tool>@<version>: drop versions no entry uses any more.
  if (existsSync(toolsDir)) {
    const used = new Set(entries.map((e) => e.meta.generator));
    for (const name of readdirSync(toolsDir))
      if (!used.has(name) && /^[^@]+@[^@]+$/.test(name)) rmSync(join(toolsDir, name), { recursive: true, force: true });
  }

  const results = await pool(planned, jobs, async (p): Promise<EntryResult> => {
    const slug = p.entry.slug;
    if (p.fresh) {
      log(`cached  ${slug}`);
      return { slug, cached: true, ms: 0 };
    }
    try {
      const ms = await buildEntry(p, cacheDir, toolsDir, options.convert ?? convertOutputs);
      log(`built   ${slug} in ${(ms / 1000).toFixed(1)} s`);
      return { slug, cached: false, ms };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      log(`FAILED  ${slug}: ${message}`);
      return { slug, cached: false, ms: 0, error: message };
    }
  });
  const failed = results.filter((r) => r.error);
  if (failed.length)
    throw new Error(`${failed.length} of ${entries.length} entries failed: ${failed.map((r) => r.slug).join(", ")}`);

  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  // Marks the folder as a site from the start, so that the next build can replace an interrupted one.
  writeFileSync(join(outDir, "index.json"), indexJson([]));
  const selections = selectDefaults(
    entries.map((e) => ({ slug: e.slug, group: e.meta.group, featured: e.meta.featured, score: e.meta.judge?.score })),
  );
  const prepared = planned.map((p) => prepareSiteEntry(p, selections.get(p.entry.slug)!, cacheDir, outDir));
  const site = prepared.map((p) => p.site);
  const byGroup = new Map<string, SiteEntry[]>();
  for (const s of site) {
    if (s.entry.meta.group) byGroup.set(s.entry.meta.group, [...(byGroup.get(s.entry.meta.group) ?? []), s]);
  }
  for (const { site: s, dest } of prepared) {
    const peers = s.entry.meta.group ? (byGroup.get(s.entry.meta.group) ?? []) : [];
    writeFileSync(join(dest, "index.html"), entryHtml(s, peers));
  }
  writeFileSync(join(outDir, "index.html"), indexHtml(site));
  writeFileSync(join(outDir, "index.json"), indexJson(site));
  writeFileSync(join(outDir, "style.css"), STYLE);
  return results;
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: {
      entries: { type: "string" },
      out: { type: "string", default: "site" },
      cache: { type: "string", default: ".cache/build" },
      tools: { type: "string", default: ".cache/tools" },
      jobs: { type: "string", default: String(Math.max(1, Math.min(3, availableParallelism()))) },
    },
  });
  const started = performance.now();
  try {
    // A mistyped folder would count as an empty library: an empty gallery, and the caches dropped.
    if (values.entries !== undefined && !existsSync(values.entries)) throw new Error(`no folder ${values.entries}`);
    const results = await build({
      entriesDir: values.entries ?? "entries",
      outDir: values.out,
      cacheDir: values.cache,
      toolsDir: values.tools,
      jobs: Number(values.jobs),
    });
    const built = results.filter((r) => !r.cached).length;
    const secs = ((performance.now() - started) / 1000).toFixed(1);
    console.log(
      `${results.length} entries: ${built} built, ${results.length - built} cached; site in ${values.out}/ (${secs} s)`,
    );
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
