---
title: Protection: fuses, circuit breakers and RCDs; cable sizing
minutes: 20
outcomes: lo4, lo5
---
## What protection protects against

| Danger | Protective device |
|---|---|
| Overload (too many loads; slow overheating of cable) | fuse or miniature circuit breaker (MCB) |
| Short circuit (line touches neutral: huge current) | fuse or MCB, fast |
| Earth fault (line touches earthed metal) | MCB or fuse via a low earth loop impedance, and an RCD |
| Electric shock through a person | RCD (30 mA), as additional protection |

A **fuse** melts and must be replaced. An **MCB** trips and can be reset; its rating (6 A, 16 A, 32 A…) and type (B, C, D: how much short-time surge it tolerates) are printed on it. An **RCD** compares the current in line and neutral and trips if they differ (current leaking to earth). An **RCBO** combines an MCB and an RCD.

:::quiz knowledge ce:B-8
? An RCD trips when…
- the current exceeds its rating
+ the current in line and neutral differ, meaning current is leaking to earth
- the voltage drops
- the circuit is switched off
> RCDs detect imbalance (residual current), not overload.
:::

## Choosing the cable

The protective device protects the **cable**, so the cable must carry at least the device rating under its installation conditions (in a wall, in insulation, grouped with other cables, in hot places, all reduce what a cable can carry). And the **voltage drop** along the cable must stay within limits, so long runs may need a bigger cable than the current alone suggests. Use the tables in the wiring regulations for current capacity and voltage drop.

:::quiz critical ce:C-16
? A 32 A MCB protects a cable that can only carry 20 A in its installation. What is the danger?
+ The cable can overheat at currents between 20 and 32 A without the breaker tripping
- The breaker trips too often
- There is no danger; the breaker protects the cable
- The voltage will be too high
> The device must be rated no higher than the cable can safely carry, or the cable overheats before it trips.
:::

:::quiz procedural ce:B-8
? A circuit breaker keeps tripping whenever a heater and a kettle are used together. What is the most likely reason?
- The RCD is faulty
+ The circuit is overloaded: the total current exceeds the breaker rating
- There is an earth fault in the heater
- The voltage is too high
> Two high-power loads together exceed the rating; spread them over circuits or upgrade the circuit properly.
:::
