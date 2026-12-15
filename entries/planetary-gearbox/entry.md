---
name: Planetary gearbox
kind: planetary gearbox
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
  repeat: 1
  agent: claude-code opus
judge:
  score: 50
  rank: 2
  of: 3
checks:
  passed: 16
  total: 16
---

A parametric planetary gearbox with **involute gear teeth**.

- **Housing with ring gear:** a square block with rounded corners, filleted bottom and a bore. The internal ring teeth are joined into the wall. It has a hole in the floor for the sun shaft and 4 tapped Ø2.5 holes in the corners for the cover screws.
- **Sun gear** with an input shaft that runs down through the floor.
- **3 planet gears** turning on the carrier pins. Each one is rotated so its teeth mesh with both the sun and the ring.
- **Planet carrier:** a plate with 3 pins, 3 lightening holes, and an output shaft with a flat and a chamfer.
- **Cover** (optional) with 4 countersunk M3 holes and a hole for the output shaft. It sits on the housing rim.

The teeth are real involute profiles, not trapezoids. The half-angle at each of 5 radii per flank uses the standard involute formula. The internal ring gear uses the matching tooth-space formula. The planet and ring rotation is worked out from the tooth counts, including the half-tooth shift of the ring when the planet count is odd.
