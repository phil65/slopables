---
name: crank-slider
kind: crank-slider
tags: []
generator: formcad@0.34.2
license: ""
added: 2026-12-15
group: crank-slider
source:
  experiment: freestyle
  task: machine
  server: 0.34.1
  variant: haiku
  repeat: 2
  agent: claude-code haiku
judge:
  score: 39
  rank: 4
  of: 6
checks:
  passed: 37
  total: 37
---

A crank-slider press in formcad: a frame, a crank, a connecting rod and a slider that runs in a guide. The crank angle is the `motion` param. The stored default is 40°.

- **Frame:** base plate (132 × 40 × 5, filleted, four mounting holes), a bored pillar on the base, and two guide rails mirrored either side of the slider path.
- **Crank:** a shaft through the pillar bore, a hub, an arm and a crank pin, rotated by `motion`.
- **Connecting rod:** a bar with a bearing bore at each end. Its ends sit on the crank pin and the slider's wrist pin, and its position and angle come from the crank angle.
- **Slider:** a block that runs between the rails, with its position computed from the crank angle.
- **Wrist pin:** attached to the slider's top anchor with `attach`.

Each rigid part is placed by its own expression. The slider's position is `slideX = crankR·cos θ + √(rodL² − (crankR·sin θ)²)`, and the rod's length and angle follow from the two pin positions.
