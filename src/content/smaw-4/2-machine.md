---
title: The welding machine, current and polarity
minutes: 20
outcomes: lo2
---
## The welding circuit

Stick welding needs a closed circuit: the **machine** (power source), the **electrode cable** to the **electrode holder**, the **electrode**, the **arc**, the **work**, and the **work cable** (often called the earth or ground cable) with its **work clamp** back to the machine. If any part of the circuit is loose, dirty or broken, the arc is unstable or will not start.

:::tip
Clamp the work clamp on clean, bare metal as close to the weld as you can. Rust, paint or a loose clamp makes the arc wander and the clamp hot.
:::

## AC and DC

The machine gives either alternating current (AC) or direct current (DC), and many machines give both.

- **AC** changes direction 50 times a second in Kenya. AC machines are simple and cheap. The arc is a little harder to keep lit.
- **DC** flows one way. The arc is smoother and easier to strike, which helps a learner.

With DC you choose the **polarity**, which way the current flows:

| Name | Also called | Electrode is | Typical use |
|---|---|---|---|
| DCEP | DC+, reverse polarity | positive (+) | most electrodes, including E7018: deeper penetration |
| DCEN | DC−, straight polarity | negative (−) | some E6013 and thin sheet: less penetration, faster melting |

**Always read the electrode box**: it says which current and polarity the electrode needs. In the trainer, the box label on the setup screen shows the same information, with its source.

:::quiz knowledge welder:D-13
? On a DC machine, the electrode cable is connected to the + terminal. What is this called?
+ DCEP (electrode positive, reverse polarity)
- DCEN (electrode negative, straight polarity)
- AC
- Open circuit
> The electrode is positive, so it is DC electrode positive, also called reverse polarity.
:::

## Setting the current

The current (in amperes, A) controls how much heat goes into the work and how fast the electrode melts. The electrode diameter sets the range: a thicker core can carry more current. For example, ESAB's data sheet for its E7018 electrode (OK 48.00) gives:

| Diameter | Current range |
|---|---|
| 2.5 mm | 70 to 110 A |
| 3.2 mm | 90 to 140 A |
| 4.0 mm | 120 to 190 A |

Start in the middle of the range for flat welding, then adjust: lower for thin metal or vertical and overhead welding, higher for thick metal.

:::example
A 3.2 mm E7018 electrode on 10 mm plate in the flat position: start at about 120 A. If the bead sits high and narrow on the surface and the arc is hard to keep lit, the current is too low. If the electrode glows red along its length, there is a lot of spatter and the edges of the plate are being eaten away (undercut), it is too high.
:::

:::quiz procedural welder:D-13
? A learner is welding with a 3.2 mm E7018 electrode at 85 A. The arc keeps going out and the bead is tall and narrow. What should they change first?
- Change to DCEN
+ Raise the current to about 110 to 120 A
- Lower the current to 70 A
- Use a longer arc
> 85 A is below the 90–140 A range for 3.2 mm. Too little current gives a cold, narrow bead and a weak arc.
:::

## Duty cycle

A welding machine heats up. Its **duty cycle** says how long, out of 10 minutes, it can weld at a given current without overheating. A machine rated "160 A at 35 %" can weld at 160 A for 3.5 minutes in every 10. At lower current it can weld longer. If you exceed it, the machine's thermal cut-out switches it off, or it is damaged.

:::quiz critical welder:A-1
? A machine is rated 200 A at 30 % duty cycle. You will weld at 200 A. About how long can you weld in a 10-minute period?
- 30 seconds
+ 3 minutes
- 7 minutes
- 10 minutes
> 30 % of 10 minutes is 3 minutes; the other 7 minutes the machine must cool.
:::

## Checking the set-up

Before you strike:

1. Machine switched off; check the cables, holder insulation and clamp.
2. Electrode cable and work cable on the right terminals for the polarity on the electrode box.
3. Work clamp on clean metal near the joint.
4. Current set for the electrode diameter and the job.
5. Switch on. Hold the holder so the electrode cannot touch the work or the bench.

:::sim weld-plate
In the trainer, set the electrode, diameter, current and polarity on the setup screen. A wrong polarity or current shows up later as a cause of defects in your report.
:::

:::quiz knowledge welder:D-13
? Where should the work clamp be attached?
- On the bench leg, anywhere
- On painted metal, so it does not mark the job
+ On clean bare metal of the work, close to the weld
- On the electrode holder
> The work clamp completes the circuit. Clean metal close to the weld gives a steady arc.
:::
