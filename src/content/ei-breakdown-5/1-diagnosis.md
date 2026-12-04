---
title: Diagnosing faults in three-phase systems, motors and controls
minutes: 25
outcomes: lo1, lo2, lo3, lo4, lo5
---
## Method

Collect information, check the obvious, study the circuit and control diagrams, form a hypothesis, test safely, repair the cause, re-test, record. On control circuits, follow the sequence of operation: what should happen when each button is pressed, and where does it stop happening?

## Three-phase motor faults

| Symptom | Possible cause |
|---|---|
| Motor hums but will not start | loss of one phase (single phasing), seized load, faulty starter contact |
| Overload trips after a while | overload, single phasing, low voltage, wrong overload setting, bearing failure |
| Runs the wrong way | two lines swapped |
| Insulation resistance low | moisture, damaged windings |
| Excessive vibration or noise | bearings, misalignment, loose mounting, unbalanced load |

**Single phasing** (one line lost, for example a blown fuse) makes a running three-phase motor draw much more current in the remaining lines and overheat; a stopped motor will not start. Check the voltage on all three lines at the motor terminals and at the starter.

:::quiz procedural ce:D-24
? A three-phase motor hums and will not start; its load turns freely. What do you check first?
+ That all three lines are present at the motor (a blown fuse or open contact causing single phasing)
- The motor nameplate
- The paint colour
- The earth continuity only
> A humming, stalled motor with a free load is the classic sign of a missing phase.
:::

## Control circuits

A DOL starter control circuit: stop button (normally closed) in series with the start button (normally open), the contactor coil, and the overload contact; a **hold-in (latching) contact** parallel to the start button keeps the contactor energised after the button is released.

:::quiz critical ce:D-22
? A motor starts when the start button is pressed but stops as soon as it is released. What is the likely fault?
+ The hold-in (latching) auxiliary contact is not making (faulty or not wired in parallel with the start button)
- The stop button is stuck open
- The overload has tripped
- A phase is missing
> Without the hold-in contact, the coil is only energised while the start button is held.
:::

## Insulation testing of motors

Isolate and disconnect the supply cable from the motor terminals, test each winding to earth (and between windings with the star/delta links removed where possible) at the appropriate voltage, and record. Low readings mean moisture or damage; drying out may recover a damp motor, damaged windings need rewinding.

:::quiz knowledge ce:D-24
? Why should the motor be disconnected from its supply cable before an insulation test of its windings?
+ So the result shows the motor's windings alone, and the test voltage does not reach other equipment
- The tester only works on short cables
- Because the cable is always faulty
- It is not necessary
> Separating motor and cable lets you tell which one has the fault.
:::
