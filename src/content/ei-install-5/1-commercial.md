---
title: Three-phase distribution, motors and special installations
minutes: 30
outcomes: lo1, lo2, lo3, lo4, lo5
---
## Distribution

Commercial and industrial buildings take a three-phase supply to a main switchboard, then **sub-mains** to distribution boards on each floor or area. Balance single-phase loads across the three phases so the neutral current stays low and no phase is overloaded. Label every board and circuit, and keep the schedules in the board.

## Containment

| System | Use |
|---|---|
| Steel conduit | workshops, plant rooms: mechanical protection; continuity must be maintained if used as protective conductor |
| Trunking | many circuits, changes later |
| Cable tray and ladder | large cables, industrial |
| Steel wire armoured (SWA) cable | outdoor and underground; glands must make the armour continuous to earth |

## Motor circuits

A motor circuit has an isolator near the motor (lockable), a **starter** with overload protection set to the motor's full-load current, and short-circuit protection suited to the starting current. Emergency stop buttons stop the motor and must be reset before restarting.

:::quiz procedural ce:D-22
? At what current is a motor starter's thermal overload usually set?
+ The motor's full-load current from its rating plate (as the starter instructions say)
- The starting current
- The cable rating
- The supply fuse rating
> The overload protects the motor from sustained overcurrent above its rated full-load current.
:::

## Emergency lighting and fire alarms

Emergency lighting illuminates escape routes when the normal lighting fails (self-contained luminaires with batteries, or central systems), and is tested regularly (short functional tests and full-duration tests). Fire alarm circuits use fire-resistant cable and follow their own standard; their supply is separately protected and labelled.

## Special locations

Bathrooms, swimming pools, outdoor and construction sites have extra rules. In BS 7671 bathrooms (Section 701), for example, the space is divided into zones by distance from the bath or shower, equipment must have a suitable IP rating for its zone, and all circuits serving the location need 30 mA RCD protection.

:::quiz knowledge ce:C-17
? In a bathroom installed to BS 7671, which protection is required for the circuits serving the location?
+ 30 mA RCD protection
- No RCD, to avoid nuisance tripping
- A 100 mA RCD only on the lighting
- A larger cable only
> All circuits serving a bathroom location need 30 mA RCD protection under Section 701.
:::

:::quiz critical ce:B-9
? On a new three-phase board, almost all the single-phase circuits are connected to L1. What problem does this cause?
+ L1 is overloaded and the neutral carries a large unbalanced current; spread the circuits across L1, L2 and L3
- None, as long as the breakers are right
- The motors will run backwards
- The voltage on L1 will double
> Balancing loads across phases limits phase and neutral currents.
:::
