---
name: Geneva-driven slider
kind: geneva-driven slider
tags: []
generator: formcad@0.34.2
license: ""
added: 2026-12-15
group: geneva-drive-indexer
source:
  experiment: freestyle
  task: machine
  server: 0.34.1
  variant: sonnet
  repeat: 1
  agent: claude-code sonnet
judge:
  score: 63
  rank: 3
  of: 6
checks:
  passed: 36
  total: 36
---

A hand-cranked Geneva drive that feeds a crank-slider.

The driver crank turns once per `motion` cycle. Its pin enters a slot of a 4-slot Geneva wheel and indexes the wheel by 90° over about 90° of crank travel. A lock disc with a notch holds the wheel still for the rest of the turn. An output crank sits on the wheel shaft and drives a connecting rod and a slider. The slider runs between two rails and stops against an end block. The result is an intermittent slider that moves only while the pin is engaged.

The mechanism is stacked in layers: wheel and lock disc at z 8–14, driver arm above them, output crank above that, and the rod on top. That keeps the rod clear of the wheel shaft.

**Parts**

- **Frame group (4 bodies):** filleted base plate with two bearing bores and four counterbored M3 holes, two slider rails (one `rail` component used twice), and an end block.
- **Moving group (4 bodies):**
  - Driver: shaft, notched lock disc, arm and pin.
  - Output unit: Geneva wheel, shaft, output crank and pin, in one body.
  - Rod: from the `link` component.
  - Slider: block with a pin.

**Motion**

- `motion` runs 0–360°.
- The wheel angle comes from the exact Geneva relation: `atan2d(a·sinθ, c − a·cosθ)` while engaged, 90° of rest in between, then carried on for the second index.
- The rod angle is `−asin(R·sinφ / L)`.
- The slider position is `c + R·cosφ + sqrt(L² − R²·sin²φ)`.
- Each moving part is a `rotate` or `translate` driven by those expressions.
