---
name: Geneva drive indexer
kind: geneva drive indexer
tags: []
generator: formcad@0.34.2
license: ""
added: 2026-12-15
group: geneva-drive-indexer
source:
  experiment: freestyle-opus
  task: machine
  server: 0.34.1
  variant: opus
  repeat: 1
  agent: claude-code opus
judge:
  score: 63
  rank: 1
  of: 3
checks:
  passed: 37
  total: 37
---

A parametric **Geneva drive**: a hand-cranked indexer where one full turn of the crank advances the output wheel by exactly one station, then holds it locked. STEP export: `/tmp/mcp-eval-n9EjiS/geneva_drive.step`. Section view at motion 170: `geneva_section_m170.png`.

- **Frame group:** base plate and top plate, each with two pockets for 688 ball bearings and chamfered edges. Four M3 heat-set standoffs hold the plates apart, with counterbored screw holes in the top plate. Four 688 bearings sit in the pockets. The top plate has one index dot per station.
- **Driver assembly** (turns by `motion`): a keyed shaft, and the driver itself, which is a disc carrying the drive pin plus a locking disc with a crescent cut-out. A hand crank sits on the shaft key.
- **Wheel assembly** (turns by the Geneva law): a keyed shaft, the slotted Geneva wheel with its concave locking arcs, and a pointer on the shaft key.

**The motion:** the wheel angle is computed from `motion` with a nested `if`/`atan2d` expression. The wheel is locked at +180/n° before the pin engages, follows the pin through its slot while engaged, and is locked at −180/n° afterwards. The shapes are derived so they always agree: pin radius `a = C·sin(180/n)`, wheel radius `√(b² + rp²)`, slot bottom `C − a − rp − clr`, and arc and crescent radii from `a`, `rp`, `land` and `clr`.
