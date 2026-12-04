---
title: Safe isolation: isolate, lock off, prove, test, prove
minutes: 25
outcomes: lo1
---
## Why it matters

Most electrical deaths of electricians happen on circuits they believed were dead. A circuit is **only** dead when you have proved it dead yourself, with a working tester, at the point of work. Never trust a switch position, a label, a colleague's word, or a non-contact "voltage pen".

## The sequence

:::figure safe-isolation
1 isolate and lock off, 2 prove the tester on a known live source, 3 test every conductor combination, 4 prove the tester again.
:::

1. **Identify** the circuit from the drawings and labels.
2. **Isolate** it at a suitable isolator or circuit breaker, **lock it off** with your own padlock and keep the key, and fit a **warning tag** ("Danger: do not switch on, person working").
3. **Prove the tester** on a known live source (a proving unit, or a known live supply) to show it works.
4. **Test** between every pair of conductors at the point of work: for a single-phase circuit **L–N, L–E, N–E**. (Three-phase adds each line to each other line, and each to N and E.)
5. **Prove the tester again** on the known source, to show it did not fail during the test.

Only then is the circuit proved dead.

:::warning
If the tester shows voltage at step 4, **stop**. Do not touch. The wrong circuit may be isolated, there may be a second supply, or a neutral may be borrowed from another circuit. Find out why before going on.
:::

:::quiz procedural ce:A-1
? You have isolated and locked off a circuit and proved your tester. You test L–N and get 0 V. What do you do next?
- Start work: the circuit is dead
+ Test L–E and N–E, then prove the tester again
- Prove the tester again, then start work
- Switch the circuit on and off to check the breaker
> Every conductor combination must be tested, and the tester proved again afterwards, before the circuit counts as dead.
:::

## The tester

Use a **two-pole voltage indicator** (approved voltage tester) with **GS38-style** fused, shrouded probes: short exposed metal tips (4 mm or less, often 2 mm), finger guards, and well-insulated leads (the UK Health and Safety Executive's guidance note GS38). A multimeter set to the wrong range can be damaged or mislead you, and a non-contact detector cannot prove a circuit dead.

:::quiz knowledge ce:A-1
? Why is a non-contact voltage detector not enough to prove a circuit dead?
+ It can fail to detect voltage (screened cables, low battery, position) and cannot show it works on every conductor
- It is too accurate
- It only works on DC
- It needs to touch the conductor
> Non-contact detectors can miss voltage; proving dead needs a two-pole tester on every conductor pair, proved before and after.
:::

## Practise it in the trainer

:::sim iso-single
The trainer's terminal desk is never connected to the mains: it reads which terminals your probes touch and simulates the voltages. Practise the full sequence until it is automatic.
:::

:::sim iso-fault
In "act on what you find", the circuit is sometimes live after isolation, or the tester fails. The right answer is to stop and report.
:::

:::quiz critical ce:A-1
? You prove your tester, test all three pairs at 0 V, then the tester fails the second proving test. What does that tell you?
- The circuit is dead; the tester just broke at the end
+ The 0 V readings cannot be trusted: the tester may have failed before them. Get a working tester and test again
- Only the last reading is wrong
- The proving unit is faulty, so carry on
> If the tester fails the final proving test, you do not know when it failed, so none of the dead readings can be trusted.
:::
