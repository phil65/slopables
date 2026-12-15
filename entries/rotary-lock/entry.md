---
name: rotary-lock
kind: rotary-lock
tags: []
generator: formcad@0.34.2
license: ""
added: 2026-12-15
group: rotary-lock
source:
  experiment: freestyle
  task: invent
  server: 0.34.1
  variant: haiku
  repeat: 1
  agent: claude-code haiku
judge:
  score: 40
  rank: 4
  of: 6
checks:
  passed: 15
  total: 15
---

A rotary lock as a four-part assembly: a housing with a central spindle, a dial that turns on the spindle, a latch that slides into a slot in the dial, and a cap attached to the housing rim.

- **Housing** (component `housing`): a 3 mm wall cup with a spindle up the middle, a bore for the latch, and an anchor `lidSeat` on the rim.
- **Dial** (component `dial`): a disc on the spindle with a bore 0.25 mm larger than the spindle. It has 8 radial slots in its rim, cut by a circular pattern. It sits on the floor and turns freely.
- **Latch** (component `latch`): a 4 mm pin in a 0.25 mm clearance bore through the wall, with a head outside. Its tip sits in one slot. The slot is 0.25 mm wider than the pin on each side, so the dial is locked until the latch is pulled out.
- **Cap** (component `cap`): a 3 mm disc with a centre bore, attached by `attach` to the housing's `lidSeat` anchor. It is switched by `withCap`.
