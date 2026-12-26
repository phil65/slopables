import { afterAll, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build, entryHash, hasOutputs } from "../src/build.ts";
import { type EntryMeta, loadEntries, parseFrontmatter, serializeEntry, slugify, toMeta } from "../src/entry.ts";
import { formcad, type Generator, run } from "../src/generators.ts";
import { SITE_FILES } from "../src/media.ts";
import { entryHtml, esc, indexHtml, indexJson, isSafeUrl, markdown, STYLE, summary } from "../src/site.ts";
import { readZip, recompressZip, writeZip } from "../src/zip.ts";

const tmp = mkdtempSync(join(tmpdir(), "slopables-site-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

const meta: EntryMeta = {
  name: 'Box "with" <lid>',
  kind: "box",
  tags: ["box", "hinge"],
  generator: "formcad@0.34.1",
  license: "",
  added: "2026-12-15",
  source: { experiment: "freestyle", task: "invent", variant: "sonnet", repeat: 3 },
  judge: { score: 82, rank: 1, of: 6 },
  checks: { passed: 16, total: 16 },
};

const recipe = JSON.stringify({
  name: "Box",
  params: { w: 60, clr: 0.3, d: "w / 2" },
  paramMeta: { w: { min: 40, max: 90, label: "Width" }, clr: { min: 0.2, max: 0.5, step: 0.05 } },
});

describe("entry files", () => {
  test("frontmatter round trip", () => {
    const text = serializeEntry(meta, "A box.\n\nWith a lid.");
    const { data, body } = parseFrontmatter(text);
    expect(toMeta(data, "x")).toEqual(meta);
    expect(body).toBe("A box.\n\nWith a lid.");
  });

  test("the closing fence is a whole line", () => {
    const { data, body } = parseFrontmatter("---\nname: a\nnote: |\n  ---x\n  more\n---\n\nBody.\n");
    expect(data).toEqual({ name: "a", note: "---x\nmore\n" });
    expect(body).toBe("Body.");
    expect(() => parseFrontmatter("---\nname: a\n----\nBody")).toThrow("no closing ---");
  });

  test("frontmatter needs name and a pinned generator", () => {
    expect(() => toMeta({ generator: "formcad@1" }, "x")).toThrow("`name`");
    expect(() => toMeta({ name: "n", generator: "formcad" }, "x")).toThrow("<tool>@<version>");
  });

  test("featured, hidden and tags of the wrong type are errors, not ignored", () => {
    const read = (line: string) =>
      toMeta(parseFrontmatter(`---\nname: n\ngenerator: formcad@1\n${line}\n---\n`).data, "x");
    for (const key of ["featured", "hidden"]) {
      for (const value of ["yes", "on", '"true"', "1", "no"])
        expect(() => read(`${key}: ${value}`)).toThrow(`x: ${key} must be true or false`);
      expect(read(`${key}: true`)).toMatchObject({ [key]: true });
      for (const value of ["false", ""]) expect(read(`${key}: ${value}`)).not.toHaveProperty(key);
    }
    expect(() => read("tags: mechanism, geneva")).toThrow("x: tags must be a list");
    expect(read("tags: [mechanism, 3]").tags).toEqual(["mechanism", "3"]);
    expect(read("tags:").tags).toEqual([]);
  });

  test("slugify", () => {
    expect(slugify("OHV engine: gear-driven cam, pushrod & valve")).toBe("ohv-engine-gear-driven-cam-pushrod-valve");
    expect(slugify("Zahnräder")).toBe("zahnrader");
  });

  test("formcad params come from paramMeta", () => {
    expect(formcad.params(recipe)).toEqual([
      { name: "w", default: 60, min: 40, max: 90, label: "Width" },
      { name: "clr", default: 0.3, min: 0.2, max: 0.5, step: 0.05 },
    ]);
  });
});

describe("pages", () => {
  test("an empty library is a valid site", () => {
    const html = indexHtml([]);
    expect(html).toContain("The library is empty so far.");
    expect(JSON.parse(indexJson([], "t"))).toEqual({ format: 1, generated: "t", count: 0, entries: [] });
  });

  test("links and images only with safe URLs", () => {
    for (const url of ["https://x.y/a", "http://x", "mailto:a@b.c", "../rel", "#top", "page.html"])
      expect(isSafeUrl(url)).toBe(true);
    for (const url of [
      "javascript:alert(1)",
      " JavaScript:x",
      "java\tscript:x",
      "data:text/html,x",
      "vbscript:x",
      "javascript&#58;x",
    ]) {
      expect(isSafeUrl(url)).toBe(false);
    }
    const html = markdown("[a](javascript:alert(1)) [b](https://ok.example) ![i](data:image/svg+xml,x) <b>raw</b>");
    expect(html).toContain('<a href="#">a</a>');
    expect(html).toContain('href="https://ok.example"');
    expect(html).toContain('src="#"');
    expect(html).toContain("&lt;b&gt;");
    expect(html).not.toContain("javascript:");
  });

  test("text is escaped and summarised", () => {
    expect(esc(`<a href="x">'`)).toBe("&lt;a href=&quot;x&quot;&gt;&#39;");
    expect(summary("**A box** with `code`.\n\nMore.")).toBe("A box with code.");
    expect(summary("Exported to `geneva_drive.step`. The _wheel_ radius `r_w` follows __pin_count__.")).toBe(
      "Exported to geneva_drive.step. The wheel radius r_w follows pin_count.",
    );
  });

  test("model cards group by agent/model rather than free-text variant name", () => {
    const mk = (slug: string, experiment: string, variant: string, agent: string | undefined, score: number) => ({
      entry: {
        slug,
        dir: "",
        description: "",
        meta: {
          name: slug,
          kind: "",
          tags: [],
          generator: "formcad@0.34.2",
          license: "",
          added: "",
          source: { experiment, task: "machine", variant, repeat: 1, ...(agent ? { agent } : {}) },
          judge: { score, rank: 1, of: 2 },
        },
      },
      params: [],
      generatorHomepage: "",
      files: {},
      selection: { default: true, reason: "" },
    });
    const html = indexHtml([
      mk("a", "exp1", "designer", "claude-code opus", 80),
      mk("b", "exp1", "designer", "acp gpt-6.3-astra", 20),
    ]);
    const cards = [...html.matchAll(/<button type="button" class="model-card"[\s\S]*?<\/button>/g)].map((m) =>
      m[0]
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ")
        .trim(),
    );
    expect(cards).toHaveLength(2);
    expect(cards[0]).toContain("Claude Opus");
    expect(cards[0]).toContain("80 avg judge");
    expect(cards[1]).toContain("Acp Gpt-6.3-Astra");
    expect(cards[1]).toContain("20 avg judge");
  });

  test("model cards only show avg judge, bar, and #1 wins when judged against another model in the same task", () => {
    const mk = (
      slug: string,
      experiment: string,
      variant: string,
      agent: string,
      score: number,
      rank: number,
      of: number,
    ) => ({
      entry: {
        slug,
        dir: "",
        description: "",
        meta: {
          name: slug,
          kind: "",
          tags: [],
          generator: "formcad@0.34.2",
          license: "",
          added: "",
          source: { experiment, task: "machine", variant, repeat: 1, agent },
          judge: { score, rank, of },
          checks: { passed: 10, total: 10 },
        },
      },
      params: [],
      generatorHomepage: "",
      files: {},
      selection: { default: true, reason: "" },
    });
    const html = indexHtml([
      mk("s1", "freestyle", "sonnet", "claude-code sonnet", 70, 1, 2),
      mk("h1", "freestyle", "haiku", "claude-code haiku", 30, 2, 2),
      mk("o1", "freestyle-opus", "opus", "claude-code opus", 60, 1, 3),
      mk("o2", "freestyle-opus", "opus", "claude-code opus", 40, 2, 3),
    ]);
    const rawCards = [...html.matchAll(/<button type="button" class="model-card"[\s\S]*?<\/button>/g)].map((m) => m[0]);
    expect(rawCards).toHaveLength(3);
    const sonnetCard = rawCards.find((c) => c.includes("Claude Sonnet"))!;
    const haikuCard = rawCards.find((c) => c.includes("Claude Haiku"))!;
    const opusCard = rawCards.find((c) => c.includes("Claude Opus"))!;

    // Head-to-head models keep avg judge, score bar, and #1 badge, without redundant "% checks"
    expect(sonnetCard).toContain("70");
    expect(sonnetCard).toContain("avg judge");
    expect(sonnetCard).toContain("#1 ×1");
    expect(sonnetCard).toContain("score-track");
    expect(sonnetCard).not.toContain("% checks");

    expect(haikuCard).toContain("30");
    expect(haikuCard).toContain("avg judge");
    expect(haikuCard).not.toContain("% checks");

    // Solo-experiment model gets no misleading avg judge, score bar, or #1 win
    expect(opusCard.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")).toContain("2 objects");
    expect(opusCard).not.toContain("avg judge");
    expect(opusCard).not.toContain("#1");
    expect(opusCard).not.toContain("score-track");
    expect(opusCard).not.toContain("% checks");
  });
});

/** A generator that writes placeholder files instead of running formcad. */
function fakeGenerator(calls: string[]): Generator {
  return {
    tool: "formcad",
    sourceFile: "recipe.json",
    homepage: "",
    async run(sourcePath, outDir, version) {
      calls.push(`${version}:${sourcePath.split("/").at(-2)}`);
      for (const f of ["model.glb", "model.step", "model.3mf", "still.png"]) writeFileSync(join(outDir, f), f);
    },
    params: formcad.params,
  };
}

async function fakeConvert(dir: string) {
  for (const f of [SITE_FILES.thumbnail, SITE_FILES.still]) writeFileSync(join(dir, f), "webp");
  rmSync(join(dir, "still.png"));
}

describe("build", () => {
  const entries = join(tmp, "entries");
  const out = join(tmp, "site");
  const cache = join(tmp, "cache");
  const addEntry = (slug: string, source = recipe) => {
    mkdirSync(join(entries, slug), { recursive: true });
    writeFileSync(join(entries, slug, "entry.md"), serializeEntry({ ...meta, name: slug }, `The ${slug}.`));
    writeFileSync(join(entries, slug, "recipe.json"), source);
  };

  test("zero entries: an empty gallery", async () => {
    await build({ entriesDir: join(tmp, "missing"), outDir: out, cacheDir: cache, log: () => {} });
    expect(readFileSync(join(out, "index.html"), "utf8")).toContain("empty so far");
    expect(JSON.parse(readFileSync(join(out, "index.json"), "utf8")).count).toBe(0);
    expect(existsSync(join(out, "style.css"))).toBe(true);
  });

  test("builds, then skips unchanged entries, rebuilds changed ones and drops removed ones", async () => {
    addEntry("alpha");
    addEntry("beta");
    const calls: string[] = [];
    const opts = {
      entriesDir: entries,
      outDir: out,
      cacheDir: cache,
      generators: { formcad: fakeGenerator(calls) },
      convert: fakeConvert,
      log: () => {},
    };

    const first = await build(opts);
    expect(first.map((r) => r.cached)).toEqual([false, false]);
    expect(calls.sort()).toEqual(["0.34.1:alpha", "0.34.1:beta"]);

    const second = await build(opts);
    expect(second.map((r) => r.cached)).toEqual([true, true]);
    expect(calls).toHaveLength(2);

    // Frontmatter edits don't rebuild; a source change does.
    writeFileSync(join(entries, "alpha", "entry.md"), serializeEntry({ ...meta, name: "Alpha renamed" }, "New text."));
    writeFileSync(join(entries, "beta", "recipe.json"), recipe.replace("60", "61"));
    const third = await build(opts);
    expect(third.map((r) => r.cached)).toEqual([true, false]);
    expect(calls).toHaveLength(3);

    const index = JSON.parse(readFileSync(join(out, "index.json"), "utf8"));
    expect(index.entries.map((e: { name: string }) => e.name)).toEqual(["Alpha renamed", "beta"]);
    expect(index.entries[0].files).toMatchObject({
      thumbnail: { path: "entries/alpha/thumb.webp" },
      glb: { path: "entries/alpha/model.glb" },
      source: { path: "entries/alpha/recipe.json" },
    });
    expect(index.entries[0].params.map((p: { name: string }) => p.name)).toEqual(["w", "clr"]);
    const page = readFileSync(join(out, "entries", "alpha", "index.html"), "utf8");
    expect(page).toContain("<model-viewer");
    expect(page).toContain("rank 1 of 6");
    expect(page).toContain("not decided yet");
    expect(readFileSync(join(out, "index.html"), "utf8")).toContain('href="entries/alpha/"');

    rmSync(join(entries, "beta"), { recursive: true });
    await build(opts);
    expect(readdirSync(cache)).toEqual(["alpha"]);
    expect(existsSync(join(out, "entries", "beta"))).toBe(false);
    expect(loadEntries(entries).map((e) => e.slug)).toEqual(["alpha"]);
  });

  test("a failing entry fails the build and leaves no cache for it", async () => {
    addEntry("broken");
    const failing: Generator = { ...fakeGenerator([]), run: async () => Promise.reject(new Error("boom")) };
    const run = build({
      entriesDir: entries,
      outDir: out,
      cacheDir: cache,
      generators: { formcad: failing },
      convert: fakeConvert,
      log: () => {},
    });
    await expect(run).rejects.toThrow("1 of 2 entries failed: broken");
    expect(existsSync(join(cache, "broken"))).toBe(false);
    rmSync(join(entries, "broken"), { recursive: true });
  });

  test("hidden entries are left out; index.json marks the default selection", async () => {
    const write = (slug: string, extra: Partial<EntryMeta>) => {
      mkdirSync(join(entries, slug), { recursive: true });
      writeFileSync(join(entries, slug, "entry.md"), serializeEntry({ ...meta, name: slug, ...extra }, "x"));
      writeFileSync(join(entries, slug, "recipe.json"), recipe);
    };
    write("g-best", { group: "g", judge: { score: 80 } });
    write("g-weak", { group: "g", judge: { score: 70 }, rating: 40 });
    write("secret", { hidden: true, judge: { score: 99 } });
    const calls: string[] = [];
    await build({
      entriesDir: entries,
      outDir: out,
      cacheDir: cache,
      generators: { formcad: fakeGenerator(calls) },
      convert: fakeConvert,
      log: () => {},
    });
    expect(calls).not.toContain("0.34.1:secret");
    const index = JSON.parse(readFileSync(join(out, "index.json"), "utf8"));
    const bySlug = Object.fromEntries(index.entries.map((e: { slug: string }) => [e.slug, e]));
    expect(bySlug.secret).toBeUndefined();
    expect(bySlug["g-best"]).toMatchObject({
      default: true,
      score: 80,
      group: "g",
      featured: false,
      rating: null,
      model: { variant: "sonnet" },
    });
    expect(bySlug["g-weak"]).toMatchObject({ default: true, score: 70, rating: 40 });
    const html = readFileSync(join(out, "index.html"), "utf8");
    expect(html).not.toContain("secret");
    expect(html).toContain("variant of g-best");
    for (const slug of ["g-best", "g-weak", "secret"]) rmSync(join(entries, slug), { recursive: true });
  });

  test("jobs must be a positive integer", async () => {
    for (const jobs of [0, -1, Number.NaN, 1.5]) {
      await expect(build({ entriesDir: entries, outDir: out, cacheDir: cache, jobs, log: () => {} })).rejects.toThrow(
        "positive integer",
      );
    }
  });

  test("deletes only what a build wrote", async () => {
    const opts = {
      entriesDir: entries,
      cacheDir: cache,
      toolsDir: join(tmp, "tools"),
      generators: { formcad: fakeGenerator([]) },
      convert: fakeConvert,
      log: () => {},
    };
    const docs = join(tmp, "docs");
    mkdirSync(docs);
    await build({ ...opts, outDir: docs });
    await build({ ...opts, outDir: docs });
    expect(existsSync(join(docs, "index.html"))).toBe(true);

    // A folder with other files, also with an index.json of another tool
    const other = join(tmp, "other");
    mkdirSync(other);
    writeFileSync(join(other, "roadmap.md"), "plans");
    await expect(build({ ...opts, outDir: other })).rejects.toThrow("not a site of an earlier build");
    writeFileSync(join(other, "index.json"), "{}");
    await expect(build({ ...opts, outDir: other })).rejects.toThrow("not a site of an earlier build");
    expect(readFileSync(join(other, "roadmap.md"), "utf8")).toBe("plans");

    // The folder with the sources or the working directory in it, even if it looks like a site
    writeFileSync(join(tmp, "index.json"), indexJson([]));
    await expect(build({ ...opts, outDir: tmp })).rejects.toThrow("the build would delete");
    await expect(build({ ...opts, outDir: entries })).rejects.toThrow("the build would delete");
    rmSync(join(tmp, "index.json"));
    await expect(build({ ...opts, outDir: "." })).rejects.toThrow("the build would delete");
    expect(loadEntries(entries).map((e) => e.slug)).toEqual(["alpha"]);

    // Other files in the cache and tools folders stay
    for (const dir of [join(cache, "notes"), join(cache, "gone.tmp"), join(tmp, "tools", "notes")])
      mkdirSync(dir, { recursive: true });
    mkdirSync(join(tmp, "tools", "formcad@0.1.0"));
    await build({ ...opts, outDir: out });
    expect(readdirSync(cache).sort()).toEqual(["alpha", "notes"]);
    expect(readdirSync(join(tmp, "tools"))).toEqual(["notes"]);
    rmSync(join(cache, "notes"), { recursive: true });
  });

  test("a mistyped --entries stops the build before it touches anything", async () => {
    const script = join(import.meta.dir, "..", "src", "build.ts");
    const args = ["--entries", join(tmp, "entires"), "--out", out, "--cache", cache, "--tools", join(tmp, "tools")];
    await expect(run([process.execPath, script, ...args], tmp)).rejects.toThrow("no folder");
    expect(readdirSync(cache)).toEqual(["alpha"]);
    expect(JSON.parse(readFileSync(join(out, "index.json"), "utf8")).count).toBe(1);
  });

  test("a broken build.json means stale, not a crash", async () => {
    const calls: string[] = [];
    const opts = {
      entriesDir: entries,
      outDir: out,
      cacheDir: cache,
      generators: { formcad: fakeGenerator(calls) },
      convert: fakeConvert,
      log: () => {},
    };
    await build(opts);
    const stamp = join(cache, "alpha", "build.json");
    const hash = JSON.parse(readFileSync(stamp, "utf8")).hash;
    expect(hasOutputs(join(cache, "alpha"), hash)).toBe(true);
    for (const broken of [
      "{not json",
      "{}",
      JSON.stringify({ hash, files: [] }),
      JSON.stringify({ hash, files: ["gone.webp"] }),
    ]) {
      writeFileSync(stamp, broken);
      expect(hasOutputs(join(cache, "alpha"), hash)).toBe(false);
    }
    writeFileSync(stamp, "{not json");
    const results = await build(opts);
    expect(results).toEqual([{ slug: "alpha", cached: false, ms: expect.any(Number) }]);
    expect(calls).toEqual(["0.34.1:alpha"]);
  });

  test("an unknown generator is an error", async () => {
    addEntry("odd");
    writeFileSync(join(entries, "odd", "entry.md"), serializeEntry({ ...meta, generator: "openscad@2021.01" }, "x"));
    await expect(build({ entriesDir: entries, outDir: out, cacheDir: cache, log: () => {} })).rejects.toThrow(
      'unknown generator "openscad"',
    );
    rmSync(join(entries, "odd"), { recursive: true });
  });

  test("the hash follows source, generator version and build version", () => {
    const base = entryHash(recipe, "formcad@0.34.1", 1);
    expect(entryHash(recipe, "formcad@0.34.1", 1)).toBe(base);
    expect(entryHash(recipe, "formcad@0.35.0", 1)).not.toBe(base);
    expect(entryHash(recipe, "formcad@0.34.1", 2)).not.toBe(base);
    expect(entryHash(`${recipe} `, "formcad@0.34.1", 1)).not.toBe(base);
  });
});

test("run kills a command at its timeout", async () => {
  const started = performance.now();
  await expect(run(["node", "-e", "setTimeout(() => {}, 60000)"], tmp, 300)).rejects.toThrow("killed");
  expect(performance.now() - started).toBeLessThan(5000);
});

describe("zip", () => {
  test("recompressing keeps names, order and contents", () => {
    const text = "<model>" + "vertex ".repeat(2000) + "</model>";
    const stored = writeZip([
      { name: "[Content_Types].xml", data: new TextEncoder().encode("<Types/>") },
      { name: "3D/3dmodel.model", data: new TextEncoder().encode(text) },
    ]);
    const again = recompressZip(stored);
    const entries = readZip(again);
    expect(entries.map((e) => e.name)).toEqual(["[Content_Types].xml", "3D/3dmodel.model"]);
    expect(new TextDecoder().decode(entries[1]!.data)).toBe(text);
    expect(again.length).toBeLessThan(text.length / 10);
  });
});

describe("entry viewer and styles", () => {
  test("model-viewer renders a slotted poster image fallback when still exists", () => {
    const html = entryHtml({
      entry: { slug: "box", dir: "", meta, description: "A box." },
      params: [],
      generatorHomepage: "",
      files: {
        glb: { path: "entries/box/model.glb", bytes: 100 },
        still: { path: "entries/box/still.webp", bytes: 50 },
        turntable: { path: "entries/box/turntable.webp", bytes: 80 },
      },
      selection: { default: true, reason: "only one of its kind" },
    });
    expect(html).toContain('<img slot="poster" class="still" src="still.webp"');
    expect(html).not.toContain('poster="still.webp"');
  });

  test("CSS fixes viewer sizing, mobile layout, spacing, and dark-mode primary button contrast", () => {
    // Turntable / viewer stage (#2)
    expect(STYLE).toMatch(/\.viewer-stage\s*\{[^}]*grid-template-rows:\s*minmax\(0,\s*1fr\)/);
    expect(STYLE).toMatch(/\.viewer-stage model-viewer\[hidden\]\s*\{\s*display:\s*none;\s*\}/);
    // Mobile entry column doesn't overflow horizontally (#3)
    expect(STYLE).toMatch(
      /@media\s*\(max-width:\s*900px\)\s*\{[^}]*\.entry\s*\{\s*grid-template-columns:\s*minmax\(0,\s*1fr\);/,
    );
    // The top bar fits on the narrowest phones (#3)
    expect(STYLE).toMatch(
      /@media\s*\(max-width:\s*350px\)\s*\{\s*\.nav-link\[href\$="index\.json"\]\s*\{\s*display:\s*none;/,
    );
    // Mobile .wrap keeps top/bottom padding of .hero/.main-index/.detail-main (#6)
    expect(STYLE).toMatch(/@media\s*\(max-width:\s*680px\)\s*\{[^}]*\.wrap\s*\{\s*padding-inline:\s*1rem;\s*\}/);
    // Wide tables and code blocks of a description scroll on their own
    expect(STYLE).toMatch(/\.description table, \.description pre\s*\{[^}]*display:\s*block;[^}]*overflow-x:\s*auto;/);
    expect(STYLE).toMatch(/\.description\s*\{\s*overflow-wrap:\s*break-word;\s*\}/);
    // Number columns: `.num` alone loses to `.eval-table td` and `.params td`
    expect(STYLE).toMatch(/\.eval-table \.num, \.params \.num\s*\{\s*text-align:\s*right;\s*\}/);
    // Dark-mode primary button uses --on-accent (#7)
    expect(STYLE).toMatch(/\[data-theme="dark"\][^}]*--on-accent:\s*#0a0d12;/);
    expect(STYLE).toMatch(/\.btn-primary\s*\{[^}]*color:\s*var\(--on-accent\);/);
  });
});
