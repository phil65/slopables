# Roadmap

What was decided or proposed with the owner (2026-12-15) and is not built yet. The repo itself:
`README.md`; how entries come from eval runs: formcad `evals/README.md` and RepoDeck `docs/evals.md`.

## Open decisions

- **The objects' license.** The code is MIT; every entry has an empty `license` field until the
  owner decides (usual choices: CC BY 4.0, credit required; CC0, no conditions).
- **Group keys** are named after the best run of a group at import time, so import order decides
  the name (the better hinged case landed in `pin-hinge-box`). Recompute from the best member on
  each import if that bothers.

## Media

- **Lighter animations.** Measured for a 24-frame turntable at 480x360: APNG 301 KB, GIF 270,
  animated WebP 224 (used now), MP4 (H.264) 118, WebM/AV1 about 110, animated WebP at 240 px 75.
  Plan: the grid's hover preview at 240 px (WebP, or MP4 in `<video autoplay muted loop>`); no
  turntable file on the entry page, `<model-viewer auto-rotate>` there (the GLB loads anyway).
- **Motion animation** for machines: entries with a `motion` parameter (crank angle 0-360, asked
  for by formcad's machine task) get the mechanism running (sweep `motion`) instead of a
  turntable.
- **Build-up as animated SVG**: formcad line drawings (`render_drawing_svg`), each part drawn once,
  shown in recipe order by CSS timing; likely 10-30 KB.
- **Inside view**: entries whose housing hides the mechanism get the see-through picture as well
  (formcad's `opacity` render parameter, `inside.png` in the eval runs).
- A change of media only needs `BUILD_VERSION` bumped: every entry is rendered again in CI.

## Using the library

- **contexter**: agents search `index.json` (name, kind, tags, params, score) and start from an
  entry, changing its parameters, instead of building from zero; later the entries (`entry.md`)
  as MCP resources. Entries can also be the starting workspace (`start` folder) of eval edit tasks.
- **Animations in contexter**: contexter's animations are HyperFrames HTML compositions (anime.js,
  workspace SVGs by name); a library object's per-part SVG drawings can be drawn on part by part.
- **An animation eval**: a contexter task with a library object as shared input ("a 10 s explainer
  of the Geneva drive"); HyperFrames renders frames for RepoDeck's judge, with a points scale
  (timing, legibility, explains the mechanism). It tests contexter's animation tools as well.
- **Owner ratings** (`rating`, `featured`, `hidden`) are labels for measuring the eval judge
  (RepoDeck `docs/evals.md`, "Judge: planned"). The judge's reference images are built on purpose,
  not taken from here (formcad `docs/plans/eval-references.md`).

## Other generators

- Each entry names its generator (`formcad@<version>`); OpenSCAD, build123d or SolidCraft entries
  would bring their own source and a build step that writes the same outputs (GLB, STEP, 3MF,
  previews). `src/generators.ts` is where one is added.

## Model sites

- Checked 2026-12-15: only Thingiverse has an official API (with upload endpoints in its docs, to
  verify). Printables has none (an undocumented GraphQL endpoint that its upload page uses, two-hour
  tokens), MakerWorld none (internal API), Cults3D a prefilled upload form link. All ask whether a
  model was made with AI. So: the best pieces by hand, not automatic uploads.
