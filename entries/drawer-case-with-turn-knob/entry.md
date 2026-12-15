---
name: Drawer case with turn knob
kind: drawer case
tags: []
generator: formcad@0.34.2
license: ""
added: 2026-12-15
group: drawer-case
source:
  experiment: freestyle
  task: invent
  server: 0.34.1
  variant: haiku
  repeat: 3
  agent: claude-code haiku
judge:
  score: 32
  rank: 6
  of: 6
checks:
  passed: 16
  total: 16
---

A drawer case with a turn knob: a 70 × 44 × 30 mm open-top case, a drawer that runs in a slot in its front wall, and a knob on the drawer front that turns on a shaft in a clearance hole. The STEP export is at `/tmp/mcp-eval-eCSyYM/drawer-case.step`.

**Parts (four bodies, three outputs)**

- **Case**: outer box with a cavity, a slot in the +X wall, and six floor vents.
- **Drawer tray**: box that sits in the cavity with `clr` clearance on every side and passes through the slot.
- **Front plate**: a `use` of the `front` component, translated onto the case's outer wall. It has a shaft bore.
- **Knob**: a `use` of the `knob` component, attached to the front plate's anchor. It has a flange, a shaft, a pointer, and a `rotate` by `turnDeg` about its own axis.

The drawer tray and front plate form a group named "Drawer". The outputs are the case and the drawer group.
