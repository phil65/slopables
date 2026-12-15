---
name: planetary-gearbox
kind: planetary-gearbox
tags: []
generator: formcad@0.34.2
license: ""
added: 2026-12-15
group: planetary-gearbox
source:
  experiment: freestyle-opus
  task: invent
  server: 0.34.1
  variant: opus
  repeat: 2
  agent: claude-code opus
judge:
  score: 22
  rank: 3
  of: 3
checks:
  passed: 16
  total: 16
---

A parametric **planetary gearbox** with real involute gears. It's exported to `/tmp/mcp-eval-5KAFTq/planetary-gearbox.step`.

Six parts at the default values, seven with four planets. All are built where they sit when assembled:

| Part | How it's built |
|---|---|
| **Housing with ring gear** | Floor plus the internal ring gear (the `gear` component with `internal: 1`), plus an optional square mounting flange with 4 counterbored M4 holes. Has a bore for the sun shaft and 4 M3 tapped holes for the lid. |
| **Sun gear + input shaft** | The `gear` component joined to a shaft that passes down through the floor bore with clearance. |
| **Planet carrier** | A `carrier` component: chamfered plate, N pins made with `repeat`, an output shaft with a cross-hole drilled sideways, and an anchor at each pin. |
| **Planet gears ×3 or ×4** | One `gear` instance per planet, placed with `attach` on `carrier.pin[k]` with an axial gap. Each is turned by its own `spin` so its teeth line up with both the sun and the ring. |
| **Lid** | Optional. Sits on the ring and holds the carrier axially; has a bore for the output shaft and M3 counterbores. |

The tooth shape is computed in the recipe itself: each flank follows the true involute curve, approximated by points on 5 radii, all from expressions. Every gear thins its teeth by half the backlash. The ring gear's tooth gaps are the same tooth shape, widened, cut out of an annulus.

The planets don't need evenly divisible tooth counts. Each one sits at the nearest valid angle, 360·round(k·S/N)/S with S = sun teeth + ring teeth, and its turn is derived from the meshing conditions. A variant with Zs=16 and Zp=13 (S=58, not divisible by 3) meshes without a single collision.
