---
title: Live tests, RCDs and recording results
minutes: 20
outcomes: lo5
---
## Earth fault loop impedance (Zs)

The earth fault loop is the path fault current takes: from the supply transformer, through the line conductor to the fault, back through the protective conductor and earth to the transformer. Its impedance, **Zs**, must be low enough that a fault current big enough to operate the protective device quickly flows. The maximum Zs for each type and rating of device is given in BS 7671's tables (and in Kenya, the applicable wiring regulations); the tester's reading is compared with that maximum (allowing for conductor temperature as the guidance describes).

## RCD testing

A residual current device (RCD) disconnects the supply when current leaks to earth, for example through a person. Socket outlets for general use are protected by **30 mA** RCDs. The test instrument puts a controlled leakage current through the RCD and measures the time it takes to trip. For a general-type 30 mA RCD, BS 7671 requires disconnection within **300 ms** at its rated residual current; testers also check a fast trip (within 40 ms) at five times the rated current, which is the test that shows it protects people from shock.

Press the RCD's own **test button** as well: it checks the mechanism, but not the trip time.

:::quiz knowledge ce:B-11
? What is the main purpose of a 30 mA RCD on socket outlets?
- To protect the cable from overload
+ To give extra protection against electric shock by disconnecting quickly when current leaks to earth
- To save energy
- To reduce voltage drop
> 30 mA RCDs disconnect fast enough to reduce the risk of death from shock; overload is the circuit breaker's job.
:::

:::quiz procedural ce:A-5
? A 30 mA RCD trips at its rated current, but takes 450 ms. What is the result?
- Pass: it tripped
+ Fail: a general-type RCD must disconnect within 300 ms at its rated current; replace it and re-test
- Pass, if the test button works
- Test again until it is faster
> Tripping is not enough; it must trip within the required time.
:::

## Recording and certificates

Every result is written on the **schedule of test results**: circuit, cable size, protective device, each test reading, and the tester's name and instrument serial numbers. The installation then gets a certificate (for new work) or a condition report (for existing installations), signed by the competent person who did the testing. Without records, nobody can show the installation was safe when handed over.

:::quiz critical ce:A-5
? During periodic testing you find one socket circuit with no earth continuity at the far socket. What do you do?
+ Record it as dangerous, make it safe (isolate the circuit), inform the person responsible, and recommend urgent repair
- Record it and leave the circuit on until the next visit
- Fix the earth yourself without recording it
- Ignore it, because the RCD will protect everyone
> A missing earth is dangerous; isolate, record, report and repair. An RCD is extra protection, not a replacement for the earth.
:::
