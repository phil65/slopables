---
name: Geneva indexing drive
kind: geneva indexing drive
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
  repeat: 2
  agent: claude-code opus
judge:
  score: 63
  rank: 1
  of: 3
checks:
  passed: 37
  total: 37
---

A **Geneva indexing drive**: a hand crank turns a pin wheel continuously, and the pin indexes a slotted wheel one station per crank turn, with a locking disc holding the wheel still in between.

18 parts in their assembled position:

- **Frame**: base plate and top plate (both from one `plate` component, the top one flipped) and 4 hex standoffs placed by `attach` on the base's corner anchors.
- **Bearings**: four 608 bearings (`part`), sitting in pockets in the two plates.
- **Drive rotor**: drive shaft with a D-flat, crank arm, drive pin, locking disc with its relief cut, and a hand crank (optional via `when`).
- **Output rotor**: output shaft, the Geneva wheel (n slots plus n concave locking arcs), and an index dial with n pointer lugs.

**How it moves:** `motion` (0–360°) is the crank angle. While the pin is in a slot, the wheel's angle is `atan2d(−r1·sin t, C − r1·cos t)`, the real Geneva kinematics. The rest of the turn it stays locked at ±180/n. Slot count, crank radius (C·sin(180/n)) and wheel radius (C·cos(180/n)) come from the textbook Geneva relations, so the pin enters each slot tangentially. The locking-disc radius is the root that makes its locking arc release exactly when the pin engages, minus a 1 mm margin.
