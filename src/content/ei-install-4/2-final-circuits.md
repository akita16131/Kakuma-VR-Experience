---
title: Lighting circuits, socket circuits and the consumer unit
minutes: 25
outcomes: lo2, lo3, lo4, lo5
---
## Lighting circuits

**One-way switching**: one switch controls a light. The switch breaks the **line** conductor ("switch line" to the lamp); the neutral goes directly to the lamp.

**Two-way switching**: two switches (top and bottom of a stair) control one light. Each switch has a common (COM) and two strappers (L1, L2); the strappers link the two switches.

**Intermediate switching**: for three or more switching points, an intermediate switch is put in the strappers between the two two-way switches.

:::quiz knowledge ce:C-17
? Which conductor must a one-way lighting switch break?
- Neutral
+ Line
- Earth
- Both line and neutral
> Single-pole switches always break the line, so the lamp is dead when switched off.
:::

:::quiz critical ce:C-17
? A two-way circuit works from the bottom switch only when the top switch is "up". What is the most likely fault?
+ A strapper is broken or wrongly connected between the two switches
- The lamp is faulty
- The neutral is broken
- The MCB is too small
> If one switch position never works, one strapper path is open or mis-wired.
:::

## Socket-outlet circuits

- **Radial**: the cable goes from the consumer unit to each socket in turn and ends at the last one.
- **Ring final circuit**: the cable leaves the consumer unit, goes round every socket, and returns to the same terminals, so each socket is fed from two directions (used in UK-style installations, common in Kenya).

Socket outlets for general use are protected by a 30 mA RCD.

## The consumer unit (distribution board)

The consumer unit contains the main switch, the RCDs and the circuit breakers (or RCBOs) for each circuit, the neutral bar(s) and the earth bar. Each circuit's line goes to its breaker, its neutral to the matching neutral bar (on the same RCD as its breaker), and its earth to the earth bar. Label every circuit.

:::warning
The incoming supply terminals of a consumer unit stay live when its main switch is off. Only the supply authority (or an authorised person) isolates the service. Never work on the meter tails.
:::

:::quiz procedural ce:B-9
? A socket circuit's breaker is on an RCD, but its neutral has been connected to the neutral bar of a different RCD. What happens?
+ The RCDs see an imbalance and trip as soon as the circuit carries load
- Nothing; all neutrals are the same
- The circuit works but uses more power
- The breaker trips on overload
> Each circuit's neutral must return through the same RCD as its line, or the RCDs see residual current and trip.
:::

## Earthing and bonding

Every circuit carries a protective conductor to every point and accessory. **Main protective bonding** connects incoming metal water and gas pipes and other extraneous metal to the main earthing terminal, so that in a fault they cannot be at different voltages.

:::quiz knowledge ce:B-11
? What is the purpose of main protective bonding to the incoming water pipe?
+ To keep the pipe at the same voltage as other earthed metal during a fault, so touching both is safe
- To earth the water
- To stop the pipe rusting
- To carry the neutral current
> Bonding prevents dangerous voltage differences between metal parts someone can touch at the same time.
:::
