---
name: Hinged case with sliding latch
kind: hinged case
tags: []
generator: formcad@0.34.2
license: ""
added: 2026-12-15
group: hinged-case
source:
  experiment: freestyle
  task: invent
  server: 0.34.1
  variant: sonnet
  repeat: 3
  agent: claude-code sonnet
judge:
  score: 81
  rank: 1
  of: 6
checks:
  passed: 16
  total: 16
---

A hinged case with a sliding latch.

**Parts**

- **Base:** a filleted, shelled tray with dividers, two floor holes and two latch rails on the front. The hinge knuckles sit on the back.
- **Lid:** a shell with an inner lip that sits in the base opening with `fit` clearance. It has vent slots, hinge knuckles, and a window for the latch hook.
- **Hinge pin:** a headed pin that runs through all the knuckles, which are bored with 0.15 mm clearance. The knuckles alternate base/lid, with `ax` gaps between them.
- **Latch:** a T-profile plate that slides in the base rails. A finger and hook rise from it over the lid's top edge, so it locks the lid. Slid sideways, the hook lines up with the lid window and the lid is free.
- **Output:** all four are grouped into one assembly.
