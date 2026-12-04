---
title: AC circuits, three-phase supplies and power factor
minutes: 30
outcomes: lo1, lo2, lo3
---
## AC circuits with R, L and C

In an AC circuit, inductors (motors, transformers, chokes) make the current **lag** the voltage; capacitors make it **lead**. **Impedance** Z (Ω) combines resistance and reactance: I = V ÷ Z.

## Power and power factor

- **True power** P (W): does useful work.
- **Apparent power** S (VA): V × I.
- **Power factor** = P ÷ S (between 0 and 1). Inductive loads (motors) often have a power factor around 0.8.

Low power factor means more current for the same useful power: bigger cables, more losses, and possible penalties from the supplier. **Correction** with capacitors brings it closer to 1.

:::example
A single-phase motor takes 10 A at 230 V with power factor 0.8. S = 230 × 10 = 2,300 VA; P = 2,300 × 0.8 = **1,840 W**.
:::

## Three-phase supplies

Three lines (L1, L2, L3), each 120° apart, plus neutral. In Kenya's 400/230 V system:

- **Line voltage** (between lines) = √3 × **phase voltage** (line to neutral): 1.732 × 230 ≈ **400 V**.
- Balanced three-phase power: **P = √3 × V_L × I_L × power factor**.

:::quiz procedural ce:B-15
? A balanced three-phase motor on 400 V draws 15 A per line at power factor 0.85. What is its input power?
+ About 8.8 kW
- About 5.1 kW
- About 15.3 kW
- About 6 kW
> P = 1.732 × 400 × 15 × 0.85 ≈ 8,833 W.
:::

:::quiz knowledge ce:B-15
? In a 400/230 V three-phase system, what is the voltage between two lines?
+ 400 V
- 230 V
- 690 V
- 115 V
> Line-to-line voltage is √3 times the 230 V line-to-neutral voltage, about 400 V.
:::

:::quiz critical ce:D-24
? A workshop's motors give a low power factor and the supplier charges for it. What reduces it?
+ Power-factor correction capacitors (at the motors or the main board)
- Larger fuses
- More lighting
- Longer cables
> Capacitors supply the reactive current the inductive load needs, raising the power factor.
:::
