---
title: A method for finding electrical faults
minutes: 25
outcomes: lo1, lo2, lo3
---
## Work safely first

Fault-finding often needs some live measurements, which is when electricians get hurt. Plan: what will you measure, with which instrument, where will your hands be? Use a two-pole tester or a multimeter with GS38 probes on the correct range, and isolate (with safe isolation) before touching conductors or changing anything.

## A logical method

1. **Collect information**: what exactly happens, when it started, what changed (new appliance? rain? building work?). Ask the user.
2. **Check the obvious**: is the breaker tripped, a fuse blown, the RCD off, a switch off, a lamp blown?
3. **Analyse**: from the drawings and the symptoms, which parts of the circuit could cause this?
4. **Test**: narrow it down, halving the circuit if you can (test at the middle point; the fault is on one side).
5. **Repair** the cause, not just the symptom.
6. **Re-test** (continuity, insulation, polarity, RCD) and **record** before returning the circuit to service.

:::quiz procedural ce:A-5
? An RCD trips every morning after heavy rain. What is the best first step?
+ Ask what is on that circuit, and inspect outdoor and damp-area equipment and accessories for water entry
- Replace the RCD with a bigger one
- Remove the RCD so it stops tripping
- Re-set it every morning
> Rain-related tripping usually means water in an outdoor fitting, socket or cable; find and fix it. Never bypass or upsize an RCD.
:::

## The four basic faults

| Fault | What happens | Typical test |
|---|---|---|
| Open circuit | nothing works beyond the break | continuity; voltage present before the break, absent after |
| Short circuit (line to neutral) | breaker or fuse trips at once | insulation resistance L–N near zero |
| Earth fault (line to earth) | RCD trips, or breaker trips | insulation resistance L–E low |
| High resistance (loose or corroded joint) | dim lights, warm accessories, burning smell | voltage drop under load; inspection; heat |

:::warning
A warm or discoloured socket, switch or joint is a high-resistance fault and a fire risk. Isolate it and repair it; never just tighten it and leave it.
:::

:::quiz critical ce:C-17
? A socket outlet is brown around one terminal and the plug gets hot. What is the cause and the right repair?
+ A loose or corroded connection (high resistance) heating up: isolate, replace the damaged accessory, re-terminate properly and test
- Too much voltage: fit a smaller breaker
- A normal sign of a well-used socket
- An earth fault: replace the RCD
> Heat at a terminal comes from resistance at a poor joint; replace damaged parts and make a sound connection.
:::

:::quiz knowledge ce:A-5
? An insulation resistance test between line and neutral on a disconnected circuit reads almost 0 Ω. What fault is this?
- Open circuit
+ Short circuit between line and neutral
- High resistance joint
- Missing earth
> Near-zero resistance between L and N means they are connected somewhere: a short circuit.
:::
