---
title: Inspecting welds: defects and their causes
minutes: 25
outcomes: lo6
---
## Visual inspection

Most weld problems can be seen with the eyes before any other test. After welding: let the weld cool, chip the slag (with safety glasses on), wire-brush it, and look along the whole length in good light. Check:

- **Size**: leg length (fillet) or reinforcement height (butt) with a weld gauge.
- **Profile**: even width and ripples, slightly convex or flat face.
- **Edges**: the bead should blend smoothly into the plates (no grooves, no rolled-over edges).
- **Surface**: no holes, cracks, slag or arc strikes.
- **Start and end**: no unfilled crater, a smooth restart.

## Defects, causes and fixes

| Defect | What it looks like | Common causes | Fix |
|---|---|---|---|
| Undercut | a groove melted into the plate along the edge of the bead | current too high, arc too long, travel too fast, wrong work angle | lower current, shorter arc, slower travel, correct angle |
| Overlap | weld metal rolled over onto the plate without fusing | travel too slow, current too low, wrong angle | travel faster, more current, correct angle |
| Porosity | small round holes or pits | long arc, damp electrodes (especially E7018), dirty or painted metal, draughts | short arc, dry electrodes, clean metal, shelter from wind |
| Slag inclusion | slag trapped in or between beads | pushing instead of dragging, poor cleaning between passes, too slow, low current | drag angle, clean every pass, correct speed and current |
| Lack of fusion | weld metal not melted into the plate or previous pass | current too low, travel too fast, arc on the pool instead of the plate | more current, slower travel, keep the arc at the leading edge |
| Excessive spatter | many beads of metal stuck around the weld | current too high, arc too long, wrong polarity | correct current, arc and polarity |
| Arc strike | a small burnt mark outside the weld | striking beside the joint | always strike on the joint |
| Crack | a line in the weld or the plate | hydrogen (damp electrodes), high restraint, crater left unfilled | dry low-hydrogen electrodes, fill craters, preheat where specified |

:::warning
Any crack is a reject. Mark it and report it; never cover it with another bead.
:::

:::quiz knowledge welder:D-13
? A weld has a groove melted along its edge, below the surface of the plate. What is this defect called?
- Overlap
+ Undercut
- Porosity
- Spatter
> Undercut is a groove melted into the base metal at the toe of the weld and left unfilled.
:::

:::quiz critical welder:D-13
? Welds made this morning with E7018 are fine, but this afternoon's welds show porosity. The machine settings are unchanged. The afternoon electrodes came from a packet left open on the bench. What is the most likely cause?
- The current dropped by itself
+ The electrodes picked up moisture
- The work clamp moved
- The plate was too thick
> Low-hydrogen coatings absorb moisture from the air; damp electrodes give porosity and risk cracking.
:::

:::quiz procedural welder:D-13
? A multi-pass fillet weld shows slag lines between the passes. What should the welder do differently?
- Weld faster on each pass
+ Remove all slag and wire-brush between passes, and use a drag angle
- Use a longer arc
- Turn the current down
> Slag left on a pass is trapped by the next one. Clean thoroughly between passes and drag so slag stays behind the pool.
:::

## How the trainer finds causes

The trainer measures your arc length, travel speed, work angle, travel angle and position all the time. When the bead it builds goes wrong (too wide, too narrow, undercut, overlap…), it looks at what you were doing at that moment and names the cause: for example "undercut, caused by travel speed too high: 5.8 mm/s (target 2.5–5.0)". Tap a defect in the report to jump to that moment in the replay.

:::sim weld-tee
Try it: in the trainer's demo, choose "too fast" or "arc too long" for the simulated learner and read the report, then weld it yourself and compare.
:::

## Tests beyond the eye

Visual inspection finds surface defects. Inside the weld, defects are found by **destructive tests** (bend test, fillet-break test, nick-break test, macro-etch) or **non-destructive tests** (dye penetrant, magnetic particle, ultrasonic, radiography). You will do these at Level 5 ("Perform Weld Testing"). For the Level 4 practical, your instructor may break a fillet weld to look at the root fusion.

:::quiz knowledge welder:D-13
? Which test lets you look at root fusion of a fillet weld without special equipment?
- Ultrasonic test
- Radiography
+ Fillet-break test
- Dye penetrant test
> Breaking the fillet open shows whether the weld fused into the root and the plates.
:::

:::quiz critical welder:D-13
? A bead is high and rounded and has rolled over onto the plate at both edges without fusing. The welder used 90 A with a 3.2 mm electrode. Which two changes are most likely to fix it?
- Lower the current and travel slower
+ Raise the current toward 120 A and travel a little faster
- Use a longer arc and push the electrode
- Change to a 2.5 mm electrode at 90 A and weave
> Overlap comes from too little heat and too slow travel. More current and a slightly faster, steady travel let the weld wet into the plate.
:::
