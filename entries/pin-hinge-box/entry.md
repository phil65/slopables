---
name: Pin hinge box
kind: pin hinge box
tags: []
generator: formcad@0.34.2
license: ""
added: 2026-12-15
group: hinged-case
source:
  experiment: freestyle
  task: invent
  server: 0.34.1
  variant: haiku
  repeat: 2
  agent: claude-code haiku
judge:
  score: 67
  rank: 2
  of: 6
checks:
  passed: 15
  total: 15
---

A pin-hinged box: a base, a lid that opens about the pin, and the pin itself, grouped into one assembly.

- **Base:** a box with filleted outer vertical edges and rounded cavity corners. Three knuckles sit outside the back wall. Four M3-clearance screw holes go through the floor.
- **Lid:** a plate with two knuckles that interleave with the base knuckles. A finger notch is optional. It is posed by a rotate about the hinge axis.
- **Pin:** a cylinder through all knuckles, with a radial clearance `clr` to the bores.
- **Assembly:** `hinge` is a group of base, lid and pin, and it is the output.
