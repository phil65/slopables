import { afterAll, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import {
  defaultKind,
  describeFromReply,
  finalReply,
  findRunDirs,
  group,
  isCandidate,
  nameTokens,
  readRun,
  type Shape,
  sigmoidScore,
  similarity,
  stem,
} from "../src/candidates.ts";
import { addAll, entryFromRun, formatCandidates } from "../src/import.ts";
import { type EntryMeta, loadEntries, readEntry, serializeEntry } from "../src/entry.ts";
import { run } from "../src/generators.ts";

const tmp = mkdtempSync(join(tmpdir(), "slopables-candidates-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

/** Writes a run folder like formcad's eval runner does. */
function fakeRun(
  experiment: string,
  task: string,
  variant: string,
  repeat: number,
  opts: { name?: string; status?: string; passed?: number; recipe?: boolean; answer?: string } = {},
): string {
  const dir = join(tmp, experiment, task, "0.34.1", variant, String(repeat));
  mkdirSync(join(dir, "artifacts"), { recursive: true });
  const passed = opts.passed ?? 10;
  writeFileSync(
    join(dir, "digest.json"),
    JSON.stringify({
      experiment_id: experiment,
      task_id: task,
      server_id: "0.34.1",
      variant_id: variant,
      repeat,
      status: opts.status ?? "passed",
      checks: { passed, total: 10, failed: [] },
      server: { name: "formcad", version: "0.34.1" },
      agent: { type: "claude-code", model: variant },
    }),
  );
  if (opts.recipe !== false) {
    writeFileSync(
      join(dir, "artifacts", "recipe.json"),
      JSON.stringify({ name: opts.name ?? "Thing", params: { crankR: 8, rodL: 40 }, steps: [] }),
    );
  }
  if (opts.answer)
    writeFileSync(join(dir, "run.json"), JSON.stringify({ turns: [{ prompt: "p", answer: opts.answer }] }));
  return dir;
}

const shape = (name: string): Shape => ({ name: nameTokens(name), structure: new Set() });

describe("names and similarity", () => {
  test("stem joins word forms", () => {
    expect(stem("hinged")).toBe(stem("hinge"));
    expect(stem("driven")).toBe(stem("drive"));
    expect(stem("boxes")).not.toBe("");
  });

  test("tokens drop stopwords, split hyphens and camelCase, map synonyms", () => {
    expect([...nameTokens("Crank-slider press")]).toEqual(["crank", "slider", "press"]);
    expect([...nameTokens("fourBar with a pin")]).toEqual(["four", "bar", "pin"]);
    expect(nameTokens("Hinged case")).toEqual(nameTokens("hinge box"));
  });

  test("same kind of object is similar, different kinds are not", () => {
    expect(similarity(shape("crank-slider"), shape("Crank-slider press"))).toBeGreaterThanOrEqual(0.5);
    expect(similarity(shape("Geneva drive"), shape("Geneva-driven slider"))).toBeGreaterThanOrEqual(0.5);
    expect(similarity(shape("Rotary pill carousel"), shape("Planetary gearbox"))).toBeLessThan(0.5);
    expect(similarity(shape("crank-slider"), shape("Geneva-driven slider"))).toBeLessThan(0.5);
  });

  test("group keeps alike items together, best first", () => {
    const items = [
      { name: "crank-slider", score: 50 },
      { name: "Planetary gearbox", score: 90 },
      { name: "Crank-slider press", score: 70 },
    ];
    const groups = group(
      items,
      (i) => shape(i.name),
      (i) => i.score,
    );
    expect(groups.map((g) => g.map((i) => i.name))).toEqual([
      ["Planetary gearbox"],
      ["Crank-slider press", "crank-slider"],
    ]);
  });

  test("default kind drops the with-clause", () => {
    expect(defaultKind("Bayonet canister with sliding shutter")).toBe("bayonet canister");
  });

  test("sigmoid score", () => {
    expect(sigmoidScore(0)).toBe(50);
    expect(sigmoidScore(1.5442510462990162)).toBe(82);
  });
});

describe("description from the final reply", () => {
  const answer =
    "I'll read the manual first.The manual covers it.I built a pin-hinged box: a base, a lid and a pin. It is in `pin-hinge-box`, and the last successful build is the result.\n\n" +
    "**What it is**\n- **Base:** a box with knuckles.\n- **Lid:** a plate.\n\n" +
    "**Parameters and ranges**\n\n| Param | Range |\n|---|---|\n| `w` | 40–90 |\n\n" +
    "**What got in the way**\n- Param check detail was hidden.";

  test("finalReply finds the last message", () => {
    expect(finalReply(answer).startsWith("I built a pin-hinged box")).toBe(true);
    expect(finalReply("Only one message. No more.")).toBe("Only one message. No more.");
    // No split inside identifiers or abbreviations.
    expect(finalReply("Here is the gear train. Uses `Math.PI` for pitch, exports v.STEP files.")).toBe(
      "Here is the gear train. Uses `Math.PI` for pitch, exports v.STEP files.",
    );
    expect(finalReply("Reading docs.Here is the gear train.")).toBe("Here is the gear train.");
  });

  test("keeps the lead and the parts, drops status, params and complaints", () => {
    const text = describeFromReply(finalReply(answer));
    expect(text).toBe(
      "A pin-hinged box: a base, a lid and a pin.\n\n- **Base:** a box with knuckles.\n- **Lid:** a plate.",
    );
  });

  test("markdown headings and other kept sections", () => {
    const reply =
      "I built an engine (`modelId: engine`). The last build has no warnings.\n\n## What it is\nA piston.\n\n## Motion\nIt turns.\n\n## How I checked it\nChecks.";
    expect(describeFromReply(reply)).toBe("An engine.\n\nA piston.\n\n**Motion**\n\nIt turns.");
  });

  test("drops sentences mentioning exported or rendered files", () => {
    const reply =
      "I built a planetary gearbox. It's exported to `/tmp/mcp-eval-X/gearbox.step`. Section view: `gearbox.png`. The build has no warnings.";
    expect(describeFromReply(reply)).toBe("A planetary gearbox.");
  });
});

describe("runs", () => {
  const good = fakeRun("exp", "machine", "sonnet", 1, {
    name: "Crank-slider press",
    answer: "I built a crank-slider press. All checks pass.",
  });
  fakeRun("exp", "machine", "haiku", 1, { name: "crank-slider" });
  fakeRun("exp", "machine", "haiku", 2, { status: "failed", passed: 7 });
  fakeRun("exp", "invent", "haiku", 1, { recipe: false });
  mkdirSync(join(tmp, "exp", "judgments"), { recursive: true });
  writeFileSync(
    join(tmp, "exp", "judgments", "machine.json"),
    JSON.stringify({
      scores: {
        "0.34.1/sonnet/1": { score: 1.5442510462990162, rank: 1 },
        "0.34.1/haiku/1": { score: -0.5, rank: 2 },
        "0.34.1/haiku/2": { score: -1, rank: 3 },
      },
      batches: [
        {
          runs: { A: { key: "0.34.1/sonnet/1" }, B: { key: "0.34.1/haiku/1" } },
          reasons: { A: "Best.", B: "A plain slider." },
        },
      ],
    }),
  );

  test("finds runs, skips non-candidates, reads the judge", () => {
    const runs = findRunDirs([join(tmp, "exp")]).map(readRun);
    expect(runs).toHaveLength(4);
    expect(
      runs
        .filter(isCandidate)
        .map((r) => r.name)
        .sort(),
    ).toEqual(["Crank-slider press", "crank-slider"]);
    const best = readRun(good);
    expect(best.judge).toMatchObject({ score: 82, rank: 1, of: 3, reasons: ["Best."] });
    expect(best.generator).toBe("formcad@0.34.1");
  });

  test("the listing groups the two crank-sliders and marks entries already in the library", () => {
    const runs = findRunDirs([join(tmp, "exp")]).map(readRun);
    const text = formatCandidates(runs, new Map([["exp/machine/0.34.1/haiku/1", "crank-slider"]]), tmp);
    expect(text).toContain("4 runs, 2 candidates");
    expect(text).toContain("1. crank-slider press (2 alike: keep the best)");
    expect(text).toContain("[in library: crank-slider]");
    expect(text).toContain("status failed");
    expect(text).toContain("no recipe.json");
    // The same variant/repeat under another server is another run.
    const other = formatCandidates(runs, new Map([["exp/machine/0.35.0/haiku/1", "x"]]), tmp);
    expect(other).not.toContain("[in library");
  });

  test("the listing shows the group also when its best run is in the library", () => {
    const runs = findRunDirs([join(tmp, "exp")]).map(readRun);
    const inLibrary = new Map([["exp/machine/0.34.1/sonnet/1", "crank-slider-press"]]);
    const added = new Map([[runs.find((r) => isCandidate(r) && r.variant === "haiku")!, "crank-sliders"]]);
    expect(formatCandidates(runs, inLibrary, tmp, added)).toContain("keep the best)  [group: crank-sliders]");
  });

  test("a judge without rank prints no rank", () => {
    const run = readRun(good);
    run.judge = { ...run.judge!, rank: undefined };
    const text = formatCandidates([run], new Map(), tmp);
    expect(text).toContain(" 82  Crank-slider press");
    expect(text).not.toContain("undefined");
  });

  test("a relative run path still finds the experiment and its judge", () => {
    const run = readRun(relative(process.cwd(), good));
    expect(run.experimentDir).toBe(join(tmp, "exp"));
    expect(run.judge?.score).toBe(82);
  });

  test("entry frontmatter from a run; description from run.json, else the judge", () => {
    const { meta, description } = entryFromRun(readRun(good), { tags: ["mechanism"], today: "2026-12-15" });
    expect(meta).toMatchObject({
      name: "Crank-slider press",
      kind: "crank-slider press",
      tags: ["mechanism"],
      generator: "formcad@0.34.1",
      license: "",
      added: "2026-12-15",
      source: {
        experiment: "exp",
        task: "machine",
        server: "0.34.1",
        variant: "sonnet",
        repeat: 1,
        agent: "claude-code sonnet",
      },
      judge: { score: 82, rank: 1, of: 3 },
      checks: { passed: 10, total: 10 },
    });
    expect(description).toBe("A crank-slider press.");
    const other = entryFromRun(readRun(join(tmp, "exp", "machine", "0.34.1", "haiku", "1")));
    expect(other.description).toBe("A plain slider.");
  });
});

/** Runs the import script and returns its output. */
const importCli = (...args: string[]) =>
  run([process.execPath, join(import.meta.dir, "..", "src", "import.ts"), ...args], tmp);

describe("--add --force", () => {
  const entriesDir = join(tmp, "forced");
  const first = fakeRun("forced-runs", "machine", "sonnet", 1, { name: "Belt tensioner", answer: "A belt tensioner." });
  const second = fakeRun("forced-runs", "machine", "opus", 1, { name: "Cable drum", answer: "A cable drum." });
  const add = (dir: string, ...args: string[]) => importCli("--add", dir, "--entries", entriesDir, ...args);
  const byHand: Partial<EntryMeta> = {
    kind: "tensioner",
    tags: ["belt"],
    generator: "formcad@0.34.2",
    license: "CC-BY-4.0",
    added: "2026-12-01",
    group: "belts",
    featured: true,
    hidden: true,
    rating: 90,
  };

  test("the same run again keeps what the owner set, unless an option replaces it", async () => {
    expect(await add(first)).toContain("added ");
    const { meta } = readEntry(entriesDir, "belt-tensioner");
    writeFileSync(
      join(entriesDir, "belt-tensioner", "entry.md"),
      serializeEntry({ ...meta, ...byHand, checks: { passed: 1, total: 1 } }, "Edited."),
    );
    expect(await add(first, "--force")).toContain("replaced ");
    const again = readEntry(entriesDir, "belt-tensioner");
    expect(again.meta).toEqual({ ...meta, ...byHand });
    expect(again.description).toBe("A belt tensioner.");

    await add(first, "--force", "--tags", "a,b", "--kind", "k", "--generator", "formcad@0.35.0");
    expect(readEntry(entriesDir, "belt-tensioner").meta).toEqual({
      ...meta,
      ...byHand,
      tags: ["a", "b"],
      kind: "k",
      generator: "formcad@0.35.0",
    });
  });

  test("without --slug it replaces the run's own entry, not the one its name gives", async () => {
    const twin = fakeRun("forced-runs", "machine", "haiku", 1, { name: "Belt tensioner" });
    await add(twin, "--slug", "belt-tensioner-2");
    const before = readEntry(entriesDir, "belt-tensioner").meta;
    expect(await add(twin, "--force")).toContain("belt-tensioner-2/ (");
    expect(readEntry(entriesDir, "belt-tensioner").meta).toEqual(before);
    expect(loadEntries(entriesDir)).toHaveLength(2);
  });

  test("another run in its place keeps nothing and says so", async () => {
    const out = await add(second, "--force", "--slug", "belt-tensioner");
    expect(out).toContain("it was another run (Belt tensioner)");
    const { meta } = readEntry(entriesDir, "belt-tensioner");
    expect(meta).toMatchObject({ name: "Cable drum", kind: "cable drum", tags: [], license: "", group: "cable-drum" });
    expect(meta).not.toHaveProperty("hidden");
  });
});

describe("--add-all", () => {
  const results = join(tmp, "all");
  const add = (task: string, variant: string, repeat: number, opts: Parameters<typeof fakeRun>[4]) => {
    const dir = fakeRun("all", task, variant, repeat, opts);
    return dir;
  };
  add("machine", "sonnet", 1, { name: "Crank-slider press" });
  add("machine", "haiku", 1, { name: "crank-slider" });
  add("machine", "haiku", 2, { name: "Crank-slider press" });
  add("machine", "haiku", 3, { name: "Broken thing", status: "failed", passed: 4 });
  add("invent", "sonnet", 1, { name: "Planetary gearbox" });
  mkdirSync(join(results, "judgments"), { recursive: true });
  writeFileSync(
    join(results, "judgments", "machine.json"),
    JSON.stringify({
      scores: {
        "0.34.1/sonnet/1": { score: 2, rank: 1 },
        "0.34.1/haiku/1": { score: 0, rank: 2 },
        "0.34.1/haiku/2": { score: -1, rank: 3 },
      },
    }),
  );
  const entriesDir = join(tmp, "library");

  test("adds every passed run once, with unique slugs and shared groups", () => {
    const added = addAll([results], { entriesDir, today: "2026-12-15", generator: "formcad@0.34.2" });
    expect(added.map((a) => [a.slug, a.group])).toEqual([
      ["crank-slider-press", "crank-slider-press"],
      ["crank-slider", "crank-slider-press"],
      ["crank-slider-press-2", "crank-slider-press"],
      ["planetary-gearbox", "planetary-gearbox"],
    ]);
    const entries = loadEntries(entriesDir);
    expect(entries.map((e) => e.slug)).toEqual([
      "crank-slider",
      "crank-slider-press",
      "crank-slider-press-2",
      "planetary-gearbox",
    ]);
    expect(entries.every((e) => e.meta.generator === "formcad@0.34.2")).toBe(true);
    expect(entries.find((e) => e.slug === "crank-slider-press")!.meta).toMatchObject({
      group: "crank-slider-press",
      judge: { score: 88 },
    });
  });

  test("a second run adds only new runs, into the existing groups", () => {
    expect(addAll([results], { entriesDir })).toEqual([]);
    add("machine", "opus", 1, { name: "Crank slider with flywheel" });
    add("invent", "opus", 1, { name: "Pill box" });
    const added = addAll([results], { entriesDir });
    expect(added.map((a) => [a.slug, a.group])).toEqual([
      ["pill-box", "pill-box"],
      ["crank-slider-with-flywheel", "crank-slider-press"],
    ]);
    expect(added.every((a) => a.run.generator === "formcad@0.34.1")).toBe(true);
  });

  test("--generator must be tool@version", () => {
    expect(() => addAll([results], { entriesDir, generator: "formcad" })).toThrow("<tool>@<version>");
  });

  test("arguments that would be ignored are errors, and nothing is written", async () => {
    const [one, two] = ["sonnet", "haiku"].map((v) => join(results, "machine", "0.34.1", v, "1"));
    const args = ["--entries", join(tmp, "unwritten")];
    await expect(importCli("--add", one!, two!, ...args)).rejects.toThrow("--add takes one run folder");
    await expect(importCli("--add", one!, "--add", two!, ...args)).rejects.toThrow("--add takes one run folder");
    await expect(importCli("--add", one!, "--add-all", ...args)).rejects.toThrow("--add takes one run folder");
    await expect(importCli("--add-all", results, "--tags", "demo", "--force", ...args)).rejects.toThrow(
      "--tags, --force only with --add",
    );
    await expect(importCli("--add-all", results, "--tags", "", ...args)).rejects.toThrow("--tags only with --add");
    await expect(importCli(results, "--tags", "demo", "--generator", "formcad@1.0.0", ...args)).rejects.toThrow(
      "--tags, --generator without --add or --add-all",
    );
    expect(existsSync(join(tmp, "unwritten"))).toBe(false);
  });

  test("deduplicates the same run across multiple input directories", () => {
    const rootA = join(tmp, "dup-a");
    const rootB = join(tmp, "dup-b");
    const writeCopy = (base: string) => {
      const dir = join(base, "dup-exp", "machine", "0.34.1", "sonnet", "1");
      mkdirSync(join(dir, "artifacts"), { recursive: true });
      writeFileSync(
        join(dir, "digest.json"),
        JSON.stringify({
          experiment_id: "dup-exp",
          task_id: "machine",
          server_id: "0.34.1",
          variant_id: "sonnet",
          repeat: 1,
          status: "passed",
          checks: { passed: 3, total: 3 },
        }),
      );
      writeFileSync(join(dir, "artifacts", "recipe.json"), JSON.stringify({ name: "Desk lamp", steps: [] }));
    };
    writeCopy(rootA);
    writeCopy(rootB);
    const out = join(tmp, "dup-lib");
    const first = addAll([rootA, rootB], { entriesDir: out });
    expect(first.map((a) => a.slug)).toEqual(["desk-lamp"]);
    expect(addAll([rootA, rootB], { entriesDir: out })).toEqual([]);
  });

  test("ignores stale, superseded, and failed judge batches for re-run entries", () => {
    const exp = join(tmp, "rerun-exp");
    const writeRerun = (variant: string, name: string, started_at: string) => {
      const dir = join(exp, "machine", "0.34.1", variant, "1");
      mkdirSync(join(dir, "artifacts"), { recursive: true });
      writeFileSync(
        join(dir, "digest.json"),
        JSON.stringify({
          experiment_id: "rerun-exp",
          task_id: "machine",
          server_id: "0.34.1",
          variant_id: variant,
          repeat: 1,
          status: "passed",
          started_at,
          checks: { passed: 3, total: 3 },
        }),
      );
      writeFileSync(join(dir, "artifacts", "recipe.json"), JSON.stringify({ name, steps: [] }));
      return dir;
    };
    // sonnet/1 was judged on the 10th as a gearbox, then re-run on the 20th as a desk lamp (not yet re-judged)
    const sonnetDir = writeRerun("sonnet", "Desk lamp", "2026-12-20T09:00:00Z");
    // haiku/1 was judged in a superseded batch, a failed batch, and a current batch
    const haikuDir = writeRerun("haiku", "Plate", "2026-12-10T09:05:00Z");
    mkdirSync(join(exp, "judgments"), { recursive: true });
    writeFileSync(
      join(exp, "judgments", "machine.json"),
      JSON.stringify({
        batches: [
          {
            id: "b1",
            status: "ok",
            superseded: true,
            runs: {
              A: { key: "0.34.1/sonnet/1", started_at: "2026-12-10T09:00:00Z" },
              B: { key: "0.34.1/haiku/1", started_at: "2026-12-10T09:05:00Z" },
            },
            reasons: { A: "Superseded gearbox.", B: "Superseded plate." },
          },
          {
            id: "b2",
            status: "failed",
            runs: {
              A: { key: "0.34.1/sonnet/1", started_at: "2026-12-20T09:00:00Z" },
              B: { key: "0.34.1/haiku/1", started_at: "2026-12-10T09:05:00Z" },
            },
            reasons: { A: "Failed batch reason.", B: "Failed plate." },
          },
          {
            id: "b3",
            status: "ok",
            runs: {
              A: { key: "0.34.1/sonnet/1", started_at: "2026-12-10T09:00:00Z" },
              B: { key: "0.34.1/haiku/1", started_at: "2026-12-10T09:05:00Z" },
            },
            reasons: { A: "Old gearbox with involute teeth.", B: "Current plain plate." },
          },
        ],
        scores: {
          "0.34.1/sonnet/1": { score: 1.2, rank: 1 },
          "0.34.1/haiku/1": { score: -1.2, rank: 2 },
        },
      }),
    );

    const sonnetRun = readRun(sonnetDir);
    expect(sonnetRun.judge).toBeUndefined();
    expect(entryFromRun(sonnetRun).description).toBe("");

    const haikuRun = readRun(haikuDir);
    expect(haikuRun.judge).toMatchObject({ score: 23, rank: 2, of: 2, reasons: ["Current plain plate."] });
    expect(entryFromRun(haikuRun).description).toBe("Current plain plate.");
  });
});
