---
title: Engine management: sensors, actuators and diagnostics
minutes: 30
outcomes: lo1, lo2, lo3, lo4, lo5
---
## The engine control unit (ECU)

The ECU reads **sensors**, decides, and drives **actuators**:

| Sensor | Tells the ECU |
|---|---|
| Crankshaft position | engine speed and piston position (no signal: no start) |
| Camshaft position | which stroke each cylinder is on |
| Mass airflow (MAF) or manifold pressure (MAP) | how much air enters |
| Throttle position | the driver's demand |
| Coolant temperature | warm-up enrichment |
| Oxygen (lambda) sensor | whether the mixture burned rich or lean |
| Knock sensor | detonation |
| Rail pressure (diesel) | common-rail pressure |

Actuators: injectors, ignition coils, idle control, EGR valve, turbo control, glow plugs.

## Diagnostics

1. Ask about the symptom; check the basics (battery voltage, earths, fuel, air leaks).
2. Read **fault codes** with a scan tool through the diagnostic socket (OBD-II on most modern vehicles); note them, but a code points to a circuit or a symptom, not always the failed part.
3. Look at **live data** (sensor readings while running) and compare with specifications or a known-good vehicle.
4. Test the suspect sensor or wiring with a multimeter or oscilloscope.
5. Repair, clear the codes, road test, re-read.

:::quiz procedural ast:B-6
? A scan tool shows a code for the coolant temperature sensor circuit. What do you do before replacing the sensor?
+ Check the sensor's live reading and test its wiring and connector, since the fault may be in the circuit
- Replace the sensor immediately
- Clear the code and return the vehicle
- Replace the ECU
> A circuit code can come from wiring, connectors or the sensor; test before replacing.
:::

:::quiz critical ast:B-6
? Live data shows the coolant temperature reading −40 °C on a warm engine. What does this usually indicate?
+ An open circuit (disconnected or broken wire, or failed sensor) in the coolant sensor circuit
- The engine is freezing
- A perfect sensor
- A blocked radiator
> Readings at the extreme of the range usually mean an open or short circuit, not a real temperature.
:::

## Common-rail diesels

Very high pressure: never open lines with the engine running; wait for pressure to fall; extreme cleanliness when opening the system (cap every opening). Injector coding values must be entered into the ECU when injectors are replaced, where the manufacturer requires it.

:::quiz knowledge ast:B-8
? Why must extreme cleanliness be kept when opening a common-rail diesel system?
+ Tiny dirt particles damage the very precise pump and injectors
- Dirt changes the fuel colour
- The ECU detects dirt
- It is only a rule for petrol engines
> Common-rail components have extremely small clearances; dirt destroys them.
:::
