---
title: Initial verification, periodic inspection and reports
minutes: 30
outcomes: lo1, lo2, lo3, lo4, lo5
---
## Initial verification and periodic inspection

**Initial verification** is done on new work before it is put into service: inspection, then the full test sequence (continuity, insulation resistance, polarity, earth fault loop impedance, prospective fault current, RCD operation, functional tests), recorded on an installation certificate with a schedule of inspections and test results.

**Periodic inspection** checks an existing installation for deterioration and safety, at intervals that depend on its use (shorter for workshops, construction sites and public buildings). It ends with a **condition report**.

## Three-phase testing

Insulation resistance between each pair of lines, each line to neutral, and each conductor to earth; phase rotation (sequence) at three-phase outlets and motors; loop impedance on each phase.

:::quiz procedural ce:A-5
? On a three-phase circuit, between which conductors is insulation resistance tested?
+ Between all live conductors in turn (each line to each other line and to neutral) and between live conductors and earth
- L1 to earth only
- Neutral to earth only
- Only between L1 and L2
> Every pair of live conductors, and live conductors to earth, must be tested.
:::

## Coding observations in a condition report

Following the scheme widely used with BS 7671 condition reports:

| Code | Meaning | Example |
|---|---|---|
| C1 | danger present: immediate action required | exposed live conductors that can be touched |
| C2 | potentially dangerous: urgent remedial action | no earth to a circuit with metal fittings |
| C3 | improvement recommended | no RCD on circuits where current rules require one in new work |
| FI | further investigation required | readings that suggest a fault not yet found |

A report with any C1 or C2 (or FI) is **unsatisfactory**. For a C1, make it safe immediately (with the person responsible's knowledge) and record it.

:::quiz knowledge ce:A-5
? During a periodic inspection you find a broken socket cover with live terminals exposed. Which code applies?
+ C1: danger present, make safe immediately
- C3: improvement recommended
- FI: further investigation
- No code; replace it later
> Accessible live parts are an immediate danger.
:::

:::quiz critical ce:A-5
? A condition report has no C1 or C2 but one FI. Is the installation satisfactory?
+ No: an FI also makes the overall condition unsatisfactory until it is investigated
- Yes, FI is only advice
- Yes, if the customer agrees
- Only if the FI is in a bathroom
> FI means a possible danger has not been ruled out, so the report cannot be satisfactory.
:::

## Interpreting results

Compare readings with the limits (maximum Zs for each device, minimum insulation resistance, RCD trip times), and with each other: one circuit with very different readings from similar circuits usually has a fault. Record the instrument serial numbers and calibration dates.
