---
title: Transformers and electric motors
minutes: 25
outcomes: lo4, lo5
---
## Transformers

Turns ratio sets the voltage ratio; the current ratio is the inverse (power in ≈ power out, less losses). Losses: **copper losses** (I²R in the windings, rise with load) and **iron losses** (in the core, roughly constant). Distribution transformers step 11 kV down to 400/230 V.

:::quiz procedural ce:B-15
? A transformer steps 11,000 V down to 400 V and supplies 100 A on the low-voltage side (ignoring losses). About what current flows on the 11 kV side?
+ About 3.6 A
- About 2,750 A
- About 100 A
- About 36 A
> Current ratio is the inverse of the voltage ratio: 100 × 400 ÷ 11,000 ≈ 3.6 A.
:::

## Three-phase induction motors

A three-phase supply makes a rotating magnetic field in the stator; it induces currents in the rotor (squirrel cage), which follows the field a little slower than it (the **slip**). Synchronous speed = 120 × frequency ÷ number of poles: at 50 Hz, 3,000 rpm (2-pole), 1,500 rpm (4-pole), 1,000 rpm (6-pole). Swapping any two lines reverses the direction.

:::quiz knowledge ce:D-24
? How do you reverse the direction of a three-phase induction motor?
+ Swap any two of the three supply lines
- Swap the neutral and earth
- Reverse all three lines
- Reduce the voltage
> Swapping two lines reverses the rotating field.
:::

## Starting

A motor started **direct on line** (DOL) draws several times its full-load current at start. Larger motors use reduced-voltage starting: **star-delta** (starting current and torque about one third of DOL), soft starters, or variable-speed drives.

:::quiz critical ce:D-22
? Why is star-delta starting used on larger motors?
+ It reduces the starting current (to about a third of DOL), which limits voltage dips and stress on the supply
- It makes the motor run faster
- It improves power factor permanently
- It lets the motor run on single phase
> Star connection at start lowers the voltage across each winding and the starting current.
:::
