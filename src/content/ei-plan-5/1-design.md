---
title: Planning an installation: loads, cables and protection
minutes: 30
outcomes: lo1, lo2, lo3, lo4, lo5
---
## Assessing the load

List every circuit's load; apply **diversity** (not everything runs at full load at once) using the regulations' guidance and experience, to find the maximum demand and the size of the supply and main switchgear.

## Sizing a cable: the three steps

1. **Design current** Ib: the current the circuit will carry.
2. **Protective device** rating In ≥ Ib.
3. **Cable capacity** Iz ≥ In, after applying the correction factors for the installation (grouping with other cables, ambient temperature, thermal insulation), from the current-carrying capacity tables.

Then check **voltage drop**: for installations supplied from a public low-voltage network, BS 7671 recommends no more than about **3 % for lighting** and **5 % for other uses**. Long runs may need a bigger cable than the current alone requires. Finally check that the earth fault loop impedance gives fast enough disconnection.

:::example
A 4.6 kW water heater on 230 V: Ib = 4,600 ÷ 230 = 20 A. Choose a 20 A device (In ≥ Ib). After correction factors, the cable must carry at least 20 A (Iz ≥ In); then check the voltage drop for the length.
:::

:::quiz procedural ce:C-16
? A circuit's design current is 26 A. Which combination follows Ib ≤ In ≤ Iz?
+ A 32 A breaker and a cable rated 37 A after correction factors
- A 20 A breaker and a cable rated 37 A
- A 32 A breaker and a cable rated 27 A after correction factors
- A 40 A breaker and a cable rated 32 A
> 26 ≤ 32 ≤ 37 satisfies both conditions; the others overload the cable or under-rate the breaker.
:::

## Selectivity (discrimination)

Protective devices are chosen so that a fault on a final circuit trips only that circuit's device, not the main switch: the upstream device must be larger and slower.

## Drawings, materials and programme

Produce the layout drawing (positions of accessories and routes), the circuit schedule, a materials list with quantities and costs, and a programme (who does what when, and when the supply and inspections happen). Include the risk assessment.

:::quiz critical ce:A-3
? A fault on a socket circuit trips the main switch of the whole building instead of the socket breaker. What design issue is this?
+ Lack of selectivity (discrimination) between the final circuit breaker and the main device
- The cable is too big
- The voltage drop is too high
- The RCD is too sensitive on the socket circuit only
> Upstream devices must be selected so the nearest device to the fault operates first.
:::

:::quiz knowledge ce:C-16
? What is the recommended maximum voltage drop for lighting circuits supplied from a public LV network (BS 7671)?
+ About 3 %
- About 10 %
- About 1 %
- About 15 %
> 3 % for lighting and 5 % for other uses are the usual BS 7671 recommendations.
:::
