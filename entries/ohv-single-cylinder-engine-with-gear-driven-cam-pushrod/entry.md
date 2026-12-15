---
name: "OHV single-cylinder engine with gear-driven cam, pushrod, rocker and valve"
kind: ohv single-cylinder engine
tags: []
generator: formcad@0.34.2
license: ""
added: 2026-12-15
group: ohv-single-cylinder-engine
source:
  experiment: freestyle
  task: machine
  server: 0.34.1
  variant: sonnet
  repeat: 2
  agent: claude-code sonnet
judge:
  score: 78
  rank: 1
  of: 6
checks:
  passed: 36
  total: 36
---

A single-cylinder overhead-valve engine whose mechanism runs through a full cycle.

Ten parts in four groups under an `Engine` group:
- **Frame:** the housing (crankcase, cylinder block, tappet guide) and the head (valve guide, valve recess, rocker posts and shaft).
- **Crank drive:** crankshaft with webs, pin, counterweight lobes and a 12-tooth gear, plus the connecting rod, piston (cup with ring grooves and a filleted crown) and wrist pin.
- **Valve train:** camshaft with an eccentric cam and a 24-tooth gear, a domed tappet and pushrod, a rocker arm that really swings, and a revolved valve with a filleted tip.
- **Linkage:** the crankshaft drives the piston through the rod. The gear pair drives the cam at half speed. The cam lifts the pushrod, the rocker swings about its shaft, and the valve is pushed down.

Positions come from `motion`, not from approximations: piston travel from the slider-crank formula, rod tilt `asind(r·sin a / L)`, cam angle `camPhase + 7.5 − motion/2`, and rocker angle `−atand(lift / xp)`.
