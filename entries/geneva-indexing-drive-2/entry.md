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
  repeat: 3
  agent: claude-code opus
judge:
  score: 25
  rank: 3
  of: 3
checks:
  passed: 37
  total: 37
---

A **Geneva indexing drive**, an intermittent mechanism: one turn of the hand crank advances the slotted wheel by exactly one slot and then locks it still. I exported it to `geneva_drive.step` and `geneva_drive.png` in the working directory.

- **Frame:** base plate and bridge plate, both built from one `frame` component. The bridge has viewing windows. Four hex standoffs and four 608 bearings (`part`) sit in bearing seats.
- **Drive:** the drive shaft, the drive crank with its pin, a locking disc with a relief cut, and a hand crank with a revolved knob.
- **Output:** the output shaft, the Geneva wheel (n slots, n concave locking arcs and an optional hub) and an index dial with n marks.

The wheel follows the real kinematics, written as params: `rotW = if(abs(t) <= 90 - 180/n, -atan2d(a·sind t, C - a·cosd t), ±180/n)`. It turns while the pin is in a slot and stays locked otherwise. The pin's crank radius `a = C·sind(180/n)` puts the pin in and out of each slot tangentially, so the wheel's angle is continuous at entry and exit. The moving parts are `attach`ed to seat anchors on the shaft components, spun by `t` or `rotW`.
