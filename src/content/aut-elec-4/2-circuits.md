---
title: Lighting circuits, wiring diagrams and finding faults
minutes: 20
outcomes: lo4, lo5
---
## Vehicle circuits

Vehicle circuits are usually **earth return**: the positive feed goes through a fuse, a switch or relay to the load (a lamp), and the current returns through the vehicle body to the battery negative. **Relays** let a small switch current control a large load current (headlamps, horns, fans).

## Reading wiring diagrams

Workshop manuals show each circuit with fuse numbers, connector numbers and wire colours (often abbreviated: B black, R red, W white, G green, Y yellow; "R/B" is red with a black stripe). Trace the circuit from the fuse to the load and to earth before testing.

## Finding the fault

| Symptom | Check |
|---|---|
| One lamp out | bulb, then its connector and earth |
| Several items out | the fuse they share; then why it blew (a short) |
| Lamp dim | voltage at the lamp with it on, and the earth (high resistance) |
| Fuse blows at once | short to earth somewhere after the fuse: disconnect loads one by one |

:::quiz critical ast:E-14
? A tail lamp is dim; with the lamp on, there are 12.4 V at its feed and 3 V between its earth wire and the body. What is the fault?
+ A poor earth connection at the lamp (high resistance in the earth path)
- A weak battery
- A blown fuse
- The wrong bulb wattage
> Voltage lost on the earth side means current is struggling to return: clean and secure the earth.
:::

:::quiz procedural ast:E-15
? A fuse blows the moment the headlamps are switched on. What do you do?
+ Find the short circuit (chafed wire touching the body, damaged lamp holder) before fitting a new fuse of the same rating
- Fit a higher-rated fuse
- Wrap the fuse in foil
- Disconnect the battery and drive in daylight only
> A fuse that blows at once is protecting the wiring from a short; find and fix it, never upsize the fuse.
:::

:::quiz knowledge ast:E-14
? What does a relay do in a headlamp circuit?
+ Lets a small current through the switch control the large lamp current
- Stores charge for the lamps
- Changes 12 V to 24 V
- Protects the circuit like a fuse
> The switch carries only the small relay coil current; the relay contacts carry the lamp current.
:::
