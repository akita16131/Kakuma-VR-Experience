# Market comparison

What the commercial welding trainers do, from their makers' own pages and trade press, set next to
what the Kakuma trainer does. Every claim about another product links to where it came from. Most
of those sources are the vendors' marketing, so they are vendor claims, not independent tests. Where
a source did not say something, the cell says *not found*: that means "not found in a public source
during this search" (December 2026), not "the product cannot do it".

The Kakuma column describes this repository. Its hardware has **not been built**; everything in that
column was tested against the software emulator only (see [limitations.md](limitations.md)).

## Summary

| | Lincoln VRTEX 360 family | Miller AugmentedArc | Miller LiveArc | Seabery Soldamatic | Fronius Welducation Simulator | Dig in Vision | **Kakuma trainer** |
|---|---|---|---|---|---|---|---|
| Kind | VR simulator [L1] | AR simulator [M1] | live-arc training and monitoring, with simulated practice [M3] | AR simulator [S1] | AR simulator in a welding-machine housing [F1] | VR / XR simulator [D1] | phone app + sensor core in tool housings, no arc |
| Processes | SMAW, GMAW, FCAW in the standard system [L2]; GTAW on newer models [L3] | MIG, TIG, flux-cored, stick [M1] | MIG, flux-cored, stick (stick added 2016) [M3][M4] | SMAW, GMAW, FCAW, GTAW [S1] | manual arc, MIG/MAG, TIG [F1] | MIG, TIG, stick [D1] | stick (SMAW) only |
| Other trades | oxy-fuel cutting option on the Compact [L1] | not found | not found | not found | not found | not found | wheel-nut torque (star pattern, torque + angle); electrical safe isolation |
| Torch / holder | simulated gun, stinger, torch [L1] | coded workpieces and tools [M2] | real 400 A MIG gun with LEDs and tactile feedback [M3] | marker-tracked torches and PVC workpieces [S1][S2] | original Fronius torches and hosepacks [F1] | not found | a real electrode holder with the sensor core clipped on, over a real steel T-coupon or plate |
| Tracking | not found in the pages read | markers on workpieces [M2] | independent motion-tracking cameras [M3] | helmet cameras reading markers [S2] | not found | not found | the tool measures itself: IMU attitude, laser distance, optical-flow travel; no cameras |
| Instructor tools | lesson mode, curriculum [L1] | learning management system, distance learning mode [M1] | touchscreen-guided exercises, performance management [M3] | teacher software for real-time monitoring, e-learning [S3][S1] | Welducation Campus theory and tests [F1] | not found | local instructor area: learners, assignments, editable tolerances, class comparison, CSV, printable evidence report, backup file |
| Needs internet / accounts | not found | not found | not found | e-learning platform [S1] | Campus platform [F1] | not found | no: offline PWA, no accounts, data stays on the device |
| Languages | not found | not found | not found | not found | Virtual Welding: 22 languages (may be dated) [F2] | not found | English, Kiswahili, Français, العربية (RTL), Turkana draft; machine drafts marked for review |
| Published price | not found in pages read | about US$33,937 at one retailer [M5] | about US$69,463 at one dealer [M6] | not found | not found | not found | bill of materials in the build pack; software free (MIT) |

## Notes per product

**Lincoln Electric VRTEX 360 family.** Lincoln sells the 360 Compact, 360 Single and 360+ Dual
User [L1]. The FAQ lists SMAW with E6010, E6013 and E7018 electrodes, GMAW (short arc, spray, pulse,
STT) and FCAW in the standard system [L2]; a press release on the newer models adds GTAW [L3]. Lincoln
calls the Compact's oxy-fuel mode the first virtual welding trainer with a cutting mode [L1]. Lincoln
quotes a 42 % rise in certification rates at one college (vendor case study) [L4].

**Miller AugmentedArc.** An augmented reality system mixing real and computer-generated imagery,
covering MIG, TIG, flux-cored and stick, with an LMS and a distance learning mode [M1]. Uses
specially coded workpieces; a software update added smaller markers for more consistent tracking [M2].
Aligned with the AWS SENSE guidelines, according to Miller [M1].

**Miller LiveArc.** Different in kind from the rest: trainees practise in simulation and then weld
with a **live arc** while cameras track a real MIG gun [M3]. Stick welding was added with a "Smart
Stinger" option [M4].

**Seabery Soldamatic.** Patented AR trainer; the helmet's cameras read markers on PVC workpieces and
torches [S1][S2]. Covers all four common processes [S1]. In 2025 AWS and Seabery released a
fundamentals curriculum built on it [S4]. TWI's profile quotes a 68 % training-cost saving (vendor
figure) [S1].

**Fronius Welducation Simulator.** AR simulator built into a real Fronius machine housing with
original torches; three processes, three materials, three difficulty levels, and the Welducation
Campus platform for theory and tests [F1]. A free Welducation Basic app combines a theory quiz and a
welding game [F1].

**Dig in Vision.** The only public source found is a UK launch announcement: an XR platform for
MIG, TIG and stick, offered to UK colleges and industry by The Validation Centre and EngEPA [D1]. No
hardware, price or company details were found.

## Where the Kakuma trainer is different, and where it is not

It is **not** a substitute for any of the above in the things they do well. It simulates one process
(stick), shows a simplified bead and arc rather than a physically simulated puddle, and its travel
speed estimate is the weakest measurement it has (typically ±10 % in the emulator,
sometimes 25 % off: see [DECISIONS.md](../DECISIONS.md) D10). None of it has been run on real hardware yet.

What it is built for instead:

- **Cost and repairability.** A phone the learner already has, a low-cost ESP32 sensor core, and
  printed housings, against systems with published prices in the tens of thousands of US dollars
  [M5][M6]. The software is free and open.
- **The real tool in the hand.** The learner holds an actual electrode holder over an actual steel
  coupon, and the electrode really shortens on screen as it "burns", so the feed-down movement is
  trained. Camera-based AR systems use coded plastic tools and workpieces [S1][M2].
- **No infrastructure.** No internet, no accounts, no server: it works as an offline web app, or
  straight from the core's own Wi-Fi on any phone.
- **More than welding.** One core, three housings: welding, wheel-nut torque with a real click
  wrench action, and electrical safe isolation with a real two-pole tester procedure on a
  terminal desk that is never connected to the mains.
- **Languages of the learners.** Kiswahili and Arabic (right-to-left) alongside English and French,
  and a Turkana file waiting for a native speaker.
- **Honest scoring.** Every target value carries its source or is marked unverified; instructors
  can edit them; simulated data is labelled in the app and in every export.

## Sources

- [L1] Lincoln Electric, *Virtual Trainers* (VRTEX 360 Compact / Single / 360+):
  <https://lincolnelectric.com/en/Education/Training-Programs/Education-Products/Welding-Training-Systems/Virtual-Trainers>
  and *VRTEX 360 Compact*: <https://lincolnelectric.com/en/Promotions/VRTEX/VRTEX-360-Compact>
- [L2] Lincoln Electric, *Frequently Asked Questions VRTEX*:
  <https://prodcd.lincolnelectric.com/en/Education/Resources/FAQ/Frequently-Asked-Question-VRTEX-360>
- [L3] *Lincoln Electric Elevates the Welding Training Experience with New VRTEX Models*, AviationPros:
  <https://www.aviationpros.com/education-training/simulator-training/press-release/21073634/lincoln-electric-company-lincoln-electric-elevates-the-welding-training-experience-with-new-vrtex-models>
- [L4] Lincoln Electric, VRTEX case study (PDF):
  <https://ch-delivery.lincolnelectric.com/api/public/content/VRTEX-case-study-pdf>
- [M1] Miller Electric, *AugmentedArc*: <https://www.millerwelds.com/products/augmentedarc>
- [M2] Miller Electric, *AugmentedArc v1.3 software upgrade kit*:
  <https://www.millerwelds.com/fr-ca/accessories-consumables/training-solutions/training-equipment-accessories/augmentedarc-v1-3-software-upgrade-kit-283070>
- [M3] Miller Electric, *LiveArc Welding Performance Management System*:
  <https://www.millerwelds.com/equipment/training-solutions/training-equipment/livearc-welding-performance-management-system-m00803>
  and brochure: <https://www.millerwelds.com/-/media/miller-electric/imported-mam-assets/literature/d/5/f/livearc-brochure-267969.pdf>
- [M4] *Miller LiveArc Work Station with Smart Stinger Extends Training Capabilities to SMAW Process*,
  Thomasnet: <https://news.thomasnet.com/fullstory/miller-40000139>
- [M5] Zoro listing, Miller augmented reality welding system 951823:
  <https://zoro.com/miller-electric-miller-augmented-reality-welding-system-951823/i/G4353617>
- [M6] Baker's Gas listing, Miller LiveArc 907714001: <https://bakersgas.com/products/miller-907714001>
- [S1] TWI members' showcase, *Soldamatic IE*:
  <https://www.twi-global.com/who-we-are/who-we-work-with/members-showcase/products/soldamatic-ie>
- [S2] US patent 12,451,024 B2 (Seabery), USPTO Official Gazette:
  <https://patentsgazette.uspto.gov/week42/OG/html/1539-3/US12451024-20251021.html>
- [S3] Boxford, *Soldamatic Welding Training System*: <https://www.boxford.co.uk/welding-training-systems/>
- [S4] AWS Welding Digest, April 2025, Seabery:
  <https://www.aws.org/magazines-and-media/welding-digest/wd-april-25-seabery/>
- [F1] Fronius, *Welducation Simulator*:
  <https://www.fronius.com/en/welding/know-how/welder-training/welducation-simulator>
- [F2] Fronius Thailand, *Virtual Welding*:
  <https://www.fronius.com/th-th/thailand/welding-technology/our-expertise/welding-education/virtual-welding>
- [D1] Norfolk Chamber of Commerce, *TVC and EngEPA partner to launch Dig in Vision VR Welding
  Simulator in the UK*:
  <https://norfolkchamber.co.uk/content/tvc-and-engepa-partner-to-launch-dig-in-vision-vr-welding-simulator-in-the-uk/>

These pages were found by web search; their content was taken from the search tool's summaries of
them, not from a full reading of each page. Check the original before quoting a figure.
