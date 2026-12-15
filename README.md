# cad-library

A curated library of parametric CAD objects, with a gallery at
**https://phil65.github.io/cad-library/**.

The first entries come from agent eval runs of [formcad](https://github.com/phil65/formcad): in its
open "invent" and "machine" tasks an agent designs an object or a mechanism of its own choosing. The
good ones are worth keeping. The library itself is tool-neutral: each entry names the generator that
builds it (today always `formcad@<version>`; OpenSCAD or build123d entries could follow), and what
the library hands out are neutral formats: STEP, 3MF and GLB.

## What is in the repo

Only sources. Per entry one folder:

```
entries/<slug>/
  entry.md       YAML frontmatter + a short markdown description
  recipe.json    the source (formcad recipe)
```

```yaml
---
name: Geneva-driven slider
kind: geneva drive
tags: [mechanism, geneva, crank-slider]
generator: formcad@0.34.1      # tool and pinned version; the build runs exactly this version
license: ""                    # license of the object itself, see below
added: 2026-12-15
source:                        # the eval run it came from
  experiment: freestyle
  task: machine
  variant: sonnet
  repeat: 1
  agent: claude-code sonnet
judge: { score: 81, rank: 1, of: 6 }   # the eval judge's pairwise ranking among the task's runs
checks: { passed: 36, total: 36 }
---

A hand-cranked Geneva drive that feeds a crank-slider. ...
```

Everything else (images, models, pages) is built in CI and published to GitHub Pages.

## Adding an entry

Curation is by hand. The import CLI proposes candidates from formcad eval results: runs that passed
every check and left a recipe, with their judge score, and with near-duplicates grouped (two
crank-sliders from different runs), so you keep the best of a group.

```bash
bun install
bun run import ~/dev/oss/formcad/evals/results/freestyle     # list candidates (several dirs are fine)
bun run import --add <run-dir> --tags mechanism,geneva --kind "geneva drive" [--slug geneva-slider]
```

`--add` writes `entries/<slug>/entry.md` and copies the recipe. The description is a first draft:
taken from the agent's final reply when `run.json` is still there (the part that says what it built,
without the params table, the checks and the complaints), else from the judge's reasons. Read it and
edit it. The grouping is plain heuristics (name words and recipe structure), no model calls.

Then build locally (below), look at the page, and commit the entry folder.

## Build

```bash
bun run build      # entries/ -> site/, outputs cached in .cache/build/
bun test
bun run typecheck
```

Needs Node with npm and `ffmpeg` with libwebp. Generators install the pinned version once into
`.cache/tools/<tool>@<version>/` (formcad: `npm install formcad@<version>`, then its CLI runs with
`node`); versions no entry uses any more are removed. Per entry the build:

1. Runs the generator: `formcad build recipe.json --no-param-check -o model.glb -o model.step
   -o model.3mf -o still.png -o turntable.apng --view iso --layout single`, with the formcad
   version from the entry's `generator` field.
2. Converts for the web: thumbnail (400 px webp, 5-8 KB), still (webp, 12-19 KB), turntable
   (animated webp, 150-220 KB), and recompresses the 3MF (formcad writes it uncompressed: 825 KB
   became 95 KB).
3. Stores the result in `.cache/build/<slug>/` with a hash of source + generator version + build
   version (`BUILD_VERSION` in `src/build.ts`; bump it when the outputs of an unchanged source
   change). The next build skips the entry while the hash holds. Changing only `entry.md` rebuilds
   nothing but the pages.

Then it writes the site: `index.html` (the gallery grid with a text filter; a card plays the
turntable on hover), `entries/<slug>/index.html` (a [`<model-viewer>`](https://modelviewer.dev/) 3D
view of the GLB, rendered on the visitor's GPU; the params with ranges and labels from `paramMeta`;
downloads; provenance) and `index.json`, the same data for machines (format 1: per entry name,
kind, tags, description, generator, provenance, params, and the file paths relative to the site
root).

A build takes a few seconds per entry; with no entries it writes an empty gallery. The workflow
`.github/workflows/gallery.yml` runs tests and the build on every push and pull request, keeps
`.cache/build` and `.cache/tools` in the Actions cache, and deploys `site/` to Pages, only from
`main`.

## Licenses

The code in this repo is MIT licensed (`LICENSE`). The license of the objects themselves is still
open: every entry has a `license` field, empty until that is decided, and the pages say "not decided
yet".
