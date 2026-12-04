---
title: Networked electrics, body and comfort systems
minutes: 30
outcomes: lo1, lo2, lo3, lo4
---
## Diagnosing with test equipment

Beyond the multimeter: a **scan tool** reads codes and live data from every module; an **oscilloscope** shows signals over time (crank sensor waveforms, injector pulses, network signals); a **current clamp** measures current without breaking the circuit (parasitic drain, starter draw).

## Parasitic drain

A battery that goes flat overnight may have a **parasitic drain**: something drawing current with the vehicle off. Connect an ammeter or clamp in series with the battery negative, close the doors and let the modules "sleep" (this can take many minutes), then read the current. Pull fuses one at a time to find the circuit. Typical acceptable sleep current is small (tens of milliamps); check the manufacturer's figure.

:::quiz procedural ast:E-14
? How do you find which circuit drains a battery overnight?
+ Measure the sleep current with the vehicle off, then remove fuses one at a time until the current drops
- Charge the battery and hope
- Replace the alternator
- Measure the battery voltage with the engine running
> The fuse whose removal stops the drain identifies the circuit.
:::

## Vehicle networks (CAN)

Modern vehicles link their modules (engine, transmission, ABS, body, instruments) on a **CAN bus**: two twisted wires (CAN-High and CAN-Low) carrying digital messages. A high-speed CAN bus has two **120 Ω** terminating resistors at its ends, so with the battery disconnected you measure about **60 Ω** between CAN-H and CAN-L at the diagnostic socket. Network faults show as "lost communication" codes from several modules.

:::quiz critical ast:C-10
? With the battery disconnected, you measure 120 Ω between CAN-High and CAN-Low at the diagnostic socket instead of about 60 Ω. What does this suggest?
+ One terminating resistor (or its wiring/module) is missing or open-circuit
- The bus is perfect
- Both wires are shorted together
- The battery is weak
> Two 120 Ω resistors in parallel give 60 Ω; reading 120 Ω means one end is open.
:::

## Body and comfort systems

Central locking, power windows, mirrors, wipers, lighting, heating and air conditioning: many are controlled by a body control module with inputs (switches) and outputs (motors, relays). Diagnose from the wiring diagram: is the input reaching the module (scan tool live data), and is the output reaching the load?

:::quiz knowledge ast:E-16
? An air-conditioning system works but blows warm air. Which check comes first?
+ Whether the compressor clutch engages and the system's refrigerant pressures (by a technician licensed to handle refrigerants)
- Replace the blower motor
- Check the windscreen washer
- Recharge with any gas
> No cooling with airflow usually means the compressor is not running or refrigerant is low; refrigerants must be handled by trained technicians.
:::
