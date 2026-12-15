---
name: Rotary pill carousel
kind: rotary pill carousel
tags: []
generator: formcad@0.34.2
license: ""
added: 2026-12-15
group: rotary-pill-carousel
source:
  experiment: freestyle
  task: invent
  server: 0.34.1
  variant: sonnet
  repeat: 1
  agent: claude-code sonnet
judge:
  score: 34
  rank: 5
  of: 6
checks:
  passed: 16
  total: 16
---

A four-part rotary pill carousel.

**Parts and how they fit**

- **Base** (component `base`): a cup with a floor, a low bearing ring and a centre post. It has an anchor `postTop`.
- **Carousel** (component `carousel`): a disc with `n` pie-shaped compartments between ribs. It has a hub with a bore around the post and two key slots at the top. It rests on the base ring and turns inside the cup wall with a `fit` gap.
- **Lid**: built from plain steps. It sits on the rim with a lip going into the cup. It has a centre hole for the knob and a window over one compartment.
- **Knob** (component `knob`): a shaft with two keys, a head with 12 grip flutes, and an anchor `tip`. It is placed with `attach` so its tip touches the post top. Its keys sit in the carousel slots, so turning it turns the carousel under the lid.
