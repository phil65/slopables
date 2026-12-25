# Slopables

A library of parametric CAD objects made by AI agents (openly: every object says which model made
it and how a judge rated it), with a gallery at **https://phil65.github.io/slopables/**.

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
group: geneva-driven-slider    # near-duplicate group (same kind of object), set by the import
featured: true                 # optional: an owner favourite
hidden: true                   # optional: never built or shown, not in index.json
rating: 90                     # optional: the owner's rating, 0-100
source:                        # the eval run it came from
  experiment: freestyle
  task: machine
  server: 0.34.1
  variant: sonnet
  repeat: 1
  agent: claude-code sonnet
judge: { score: 81, rank: 1, of: 6 }   # the eval judge's pairwise ranking among the task's runs
checks: { passed: 36, total: 36 }
---

A hand-cranked Geneva drive that feeds a crank-slider. ...
```

`featured` and `hidden` take `true` or `false` (YAML reads `yes` as text) and `tags` a list; anything
else stops the build.

Everything else (images, models, pages) is built in CI and published to GitHub Pages.

## Adding entries

The library takes every eval run that passed its checks (failed runs are broken models and stay
out). What to show is decided when the library is read, not at import (see "What the gallery
shows").

```bash
bun install
bun run import ~/dev/oss/formcad/evals/results/freestyle     # list candidates (several dirs are fine)
bun run import --add-all <results-dir>... [--generator formcad@0.34.2]
bun run import --add <run-dir> [--tags a,b] [--kind k] [--slug s] [--generator g]   # one run
```

`--add-all` adds every passed run with a recipe that is not in the library yet (runs are known by
experiment/task/server/variant/repeat) and prints what it added. The slug comes from the recipe
name (`-2`, `-3` when taken, the best judged run gets the plain one). `--generator` overrides the
generator version, e.g. to build recipes from formcad 0.34.1 runs with a newer formcad.

Each entry gets a `group`: runs and entries of the same kind of object (two crank-sliders from
different runs) share a key. A group that already has entries keeps its key; a new one gets a slug
of its best run's kind. The grouping is plain heuristics (name words and recipe structure), no
model calls.

`--add --force` imports a run again, for example after it was judged. It replaces the
run's own entry and keeps the fields set by hand and the generator version; the description becomes a
first draft again.

The description is a first draft: taken from the agent's final reply when `run.json` is still there
(the part that says what it built, without the params table, the checks and the complaints), else
from the judge's reasons. Edit it, and set `featured`, `hidden` or `rating` by hand.

## What the gallery shows

By default the first 20 entries: the featured ones, then the best of each group of alike objects
(an entry without a group is its own group), then the other variants, each by judge score. There is
no score floor: scores are relative to the runs judged together. "Show all" shows every entry that
is not hidden, the others labelled with their score and why they are not in the default view. The
text filter works in both. `index.json` lists every entry that is not hidden, with `default` (what
the gallery shows by default), `score`, `group`, `featured`, `rating`, `checks` and `model`
(variant and agent), so a reader can filter itself.

## Build

```bash
bun run build      # entries/ -> site/, outputs cached in .cache/build/
bun test
bun run typecheck  # bun check
bun run lint
bun run fmt
```

Needs Bun 1.5 or newer and `ffmpeg` with libwebp. Generators install the pinned version once into
`.cache/tools/<tool>@<version>/` (formcad: `bun add formcad@<version>`, then its CLI runs with
`bun`); versions no entry uses any more are removed. Per entry the build:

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

Then it writes the site: `index.html` (the gallery grid with a text filter and the "show all" toggle; a card plays the
turntable on hover), `entries/<slug>/index.html` (a [`<model-viewer>`](https://modelviewer.dev/) 3D
view of the GLB, rendered on the visitor's GPU; the params with ranges and labels from `paramMeta`;
downloads; provenance) and `index.json`, the same data for machines (format 1: per entry name,
kind, tags, description, generator, provenance, the selection fields above, params, and the file
paths relative to the site root).

A build takes a few seconds per entry; with no entries it writes an empty gallery. It replaces the
folder given as `--out`, but only one that is empty or holds an earlier site. The workflow
`.github/workflows/gallery.yml` runs tests and the build on every push and pull request, keeps
`.cache/build` and `.cache/tools` in the Actions cache, and deploys `site/` to Pages, only from
`main`.

## Licenses

The code in this repo is MIT licensed (`LICENSE`). The license of the objects themselves is still
open: every entry has a `license` field, empty until that is decided, and the pages say "not decided
yet".

Plans and open decisions: [`docs/roadmap.md`](docs/roadmap.md).
