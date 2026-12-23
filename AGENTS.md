# AGENTS.md

A curated library of parametric CAD objects (entries in `entries/<slug>/`: `entry.md` + source) and
the script that builds its static gallery. Read `README.md` for the entry format and the build.

## Commands

```bash
bun install
bun test
bun run typecheck                      # bun check
bun run lint                           # warnings fail
bun run fmt                            # src/ and test/ only
bun run build                          # entries/ -> site/ (needs ffmpeg with libwebp)
bun run import <results-dir>...        # candidates from formcad eval results
bun run import --add-all <results-dir>... [--generator formcad@X]
bun run import --add <run-dir> --tags a,b [--kind k] [--slug s]
```

## Layout

- `src/entry.ts`: entry types, frontmatter parse/serialize, loading `entries/`.
- `src/generators.ts`: one object per generator (today `formcad`): runs it, reads its params.
- `src/media.ts`: raw outputs -> served files (ffmpeg webp, 3MF recompression via `src/zip.ts`).
- `src/build.ts`: the incremental build (hash per entry, `.cache/build/`), then the site.
- `src/select.ts`: what the gallery shows by default (per group: featured, else the best score >= 50).
- `src/site.ts`: the HTML pages, `index.json`, the CSS. Plain strings, every value through `esc`.
- `src/candidates.ts`, `src/import.ts`: eval results -> candidates, grouping, descriptions.

## Rules

- Only sources go in git. Images, models and pages are derived (CI builds them).
- Entries are the owner's: don't add, remove or rewrite entries unless asked. The library takes
  every passed run; `featured`, `hidden` and `rating` are the owner's to set.
- The entry format and `index.json` are read by other tools (contexter, later): change them only
  together with the README, and bump `INDEX_FORMAT` in `src/site.ts` for a breaking change.
- A change that alters the outputs of an unchanged source bumps `BUILD_VERSION` in `src/build.ts`.
- A new generator writes the same raw files (`model.glb`, `model.step`, `model.3mf`, `still.png`,
  optionally `turntable.apng`); nothing else in the build should know which tool made them.
- Few dependencies: Bun's built-ins (YAML, markdown, zlib, crc32) before a package. Every `fetch`
  gets an `AbortSignal.timeout`.
