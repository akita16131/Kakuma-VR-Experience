---
title: Inspection and the dead tests
minutes: 25
outcomes: lo2, lo3, lo4
---
## Inspect before you test

Before any instrument touches an installation, **inspect** it, with the supply isolated where needed: correct cable types and sizes, secure terminations, no damaged insulation, correct protective devices and ratings, labels, barriers and covers in place, correct colours, and nothing obviously overheated. Many faults are found by looking.

Conductor colours in new installations (harmonised, as in BS 7671): **brown** line, **blue** neutral, **green-and-yellow** protective earth. Older installations use red (line) and black (neutral). Where both meet, the joint must be clearly marked.

## The test sequence

Tests are done in a fixed order: the **dead tests** (supply isolated) first, then the **live tests** (supply on). Each test makes the next one safe. The usual order, following the IET Guidance Note 3 sequence for installations built to BS 7671:

1. Continuity of protective conductors (including bonding).
2. Continuity of ring final circuit conductors (where there are ring circuits).
3. Insulation resistance.
4. Polarity.
5. (live) Earth fault loop impedance.
6. (live) Prospective fault current.
7. (live) RCD operation.
8. Functional checks of switches and devices.

:::quiz knowledge ce:A-5
? Why are continuity and insulation resistance tested before the supply is switched on?
+ They prove the earth path and insulation are sound, so it is safe to energise for the live tests
- They need mains voltage to work
- They are the quickest tests
- They are only done on new installations
> The dead tests confirm protective conductors and insulation are sound before anyone applies mains voltage.
:::

## Continuity of protective conductors

With a low-resistance ohmmeter, measure the resistance from the main earthing terminal to each exposed metal part (light fittings, socket earths, appliance cases). Readings should be low (a fraction of an ohm for typical domestic runs) and consistent with the cable length and size. A high or infinite reading means a broken or loose earth: a serious danger.

## Insulation resistance

An **insulation resistance tester** applies a DC test voltage between conductors and to earth, with all loads disconnected. For 230/400 V circuits the test voltage is **500 V DC**, and BS 7671 (since the 2018 edition) requires at least **1 MΩ**. Low readings mean damaged insulation, moisture, or something still connected.

:::warning
Disconnect or isolate electronic equipment (dimmers, LED drivers, surge devices) before an insulation test: 500 V can damage it, and it can give false low readings.
:::

:::quiz procedural ce:A-5
? An insulation resistance test between line and earth on a lighting circuit reads 0.3 MΩ at 500 V. What do you conclude?
- It passes; any reading above zero is fine
+ It fails (below the 1 MΩ minimum): look for damaged insulation, moisture or a connected load
- The tester is set to the wrong voltage, so ignore it
- Re-test at 1,000 V to get a higher reading
> 0.3 MΩ is below the 1 MΩ minimum; find the cause before the circuit is energised.
:::

## Polarity

Check that every single-pole device (switches, fuses, circuit breakers) is connected in the **line** conductor, that the centre contact of Edison-screw lampholders is on the line, and that socket outlets are wired correctly. A switch in the neutral leaves the lamp **live when switched off**: a shock hazard to anyone changing it.

:::quiz critical ce:C-17
? A lighting switch has been wired into the neutral instead of the line. The lamp works normally. Why is this dangerous?
- The lamp burns out faster
+ With the switch off the lampholder is still live, so someone changing the bulb can get a shock
- The circuit breaker will trip
- It uses more electricity
> Single-pole switches must break the line; in the neutral they leave the fitting live when "off".
:::
