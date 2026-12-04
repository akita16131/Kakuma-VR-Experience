# Curriculum sources and the route to a qualification

Researched 3 and 4 December 2026. Every fact below comes from the publisher's own site; links are
at the end of each section. What the app does with each source is in `src/data/curriculum/`.

## How a Kakuma learner can get a qualification with this app

The app cannot award a qualification. In Kenya, CBET qualifications are awarded by **TVET CDACC**
after it assesses each unit; trade-test certificates are awarded by **NITA** after a practical test
at an approved centre. In Canada, Red Seal endorsement needs an apprenticeship and a written exam,
and CWB welder qualification needs a witnessed test plate and a certified employer.

What the app can do, and is built to do:

1. **Teach every unit** of the CDACC Level 4 and Level 5 qualifications in welding, automotive
   technology and electrical installation: lessons, worked examples, quizzes.
2. **Practise the hands-on parts** in the trainer (welding, torque, safe isolation) or as
   on-screen simulations, and **log the real practice** that must still be done on real equipment,
   signed off by an instructor.
3. **Build a Portfolio of Evidence** per unit: quiz results, simulator reports, photos and videos of
   real work, instructor sign-offs and testimonials. Kenya's Recognition of Prior Learning (RPL)
   Policy Framework (June 2021) defines exactly this ("a guided collection of objects, pictures,
   videos, written testimonials ... prepared by an RPL candidate as evidence in support of his or
   her application for RPL assessment or issuance of a partial or full qualification"), names
   refugees among the groups RPL is meant to serve, and defines **e-RPL** as RPL "utilizing
   electronic, digital and mobile web connectivity technology".
4. **Prepare for the assessments**: CDACC unit assessments (2 hours per Level 4 unit, 3 hours per
   Level 5 unit in the 2025 timetable), NITA trade tests (make a job to a drawing), and Red Seal-style
   practice exams weighted exactly like the real blueprints.

So the physical part shrinks to: real practice the simulator cannot give (a real arc, a real
vehicle, real wiring), the industrial attachment unit, and the assessments themselves.

## Kenya: TVET CDACC (CBET)

- The official list of CBET occupational standards and curricula names these qualifications:
  Welding (Manual Metal Arc and Gas Metal Arc Welding) Level 4; Welding (Gas and Metal Arc Welding)
  Level 4; Welding (Gas Welding and Gas Tungsten Arc Welding) Level 4; Welding and Fabrication Levels
  5 and 6; Automotive Technology Level 4; Automotive Engineering Levels 5 and 6; Electrical
  Installation Levels 3 to 6.
- The unit codes and titles in the app come from CDACC's **Provisional Master Timetable for the
  November–December 2025 assessment series**, which lists every assessed unit with its code. Codes
  ending `/B` belong to the second (current, modular) curriculum cycle. All 79 codes in
  `programmes.json` are checked against that document by a script.
- CDACC sells the full curricula (learning outcomes, hours, credit factors); they are not published.
  The learning outcomes written in this app are therefore the app's own, marked `verified: false`,
  for an instructor to check against the institute's licensed copy.
- Units are of three kinds: **basic** (digital literacy, workplace skills, communication, ethics,
  entrepreneurship), **common** (mathematics, science, drawing, workshop) and **core** (the trade).

Sources: [CBET occupational standards and curricula list](https://tvetcdacc.go.ke/wp-content/uploads/2023/10/CBET-Occupational-Standards-and-Curricula.pdf);
[Provisional Master Timetable, Nov–Dec 2025](https://tvetcdacc.go.ke/wp-content/uploads/2025/10/Provisional-Master-Timetable_compressed.pdf);
[Recognition of Prior Learning Policy Framework in Kenya, June 2021](https://www.tvetcdacc.go.ke/wp-content/uploads/2023/07/RECOGNITION-OF-PRIOR-LEARNING-IN-KENYA_Framework-1-June-2021-1.pdf).

## Kenya: NITA Government Trade Test

- NITA tests and certifies artisans under the Industrial Training Act Cap. 237 (amended 2011).
- A test gives the candidate a working technical drawing of what to produce; papers are set and
  moderated by panels of examiners.
- Grades III, II and I. Sessions: April (Grades I to III; booking 2 January to 2 March), August
  (Grades II and I), December (Grade III, about 39,000 candidates a year). More than 500 approved
  testing centres.
- The app's pairing of CDACC Level 4 with Grade III and Level 5 with Grade II is an approximation for
  revision, not an official equivalence.

Source: [NITA, Trade Testing](https://www.nita.go.ke/our-services/trade-testing.html).

## Canada: Red Seal

The Red Seal exam for each trade is multiple choice, four options, one correct answer, built from
the trade's Red Seal Occupational Standard. Official breakdowns:

| Trade | Questions | Major work activities (questions) |
|---|---|---|
| Welder | 125 | A Common occupational skills 20 · B Layout and fabrication 28 · C Cutting and gouging 23 · D Welding processes 54 (SMAW 18, FCAW/MCAW/GMAW 18, GTAW 13, SAW 5) |
| Automotive Service Technician | 125 | A Common skills 9 · B Engine and support systems 22 · C Module communications 12 · D Driveline 17 · E Electrical and comfort control 23 · F Steering, suspension, brakes, tires, hubs 23 · G Restraints, body, accessories 10 · H Hybrid and EV 9 |
| Construction Electrician | 100 | A Common skills 11 · B Generation, distribution and service 28 · C Wiring systems 30 · D Motors and controls 21 · E Signalling and communication 10 |

Question types (share of the exam): Welder knowledge 40–50 %, procedural 35–45 %, critical
thinking 10–20 %; Automotive Service Technician 5–15 %, 40–50 %, 40–50 %; Construction Electrician
5–15 %, 60–70 %, 20–30 %. The full task-by-task breakdown is in `redseal.json`; the app's
practice exams draw questions in these proportions.

Red Seal is a Canadian credential: Kakuma learners would use it as an international benchmark and
for exam practice, not as a qualification they can sit from Kenya without a Canadian apprenticeship.

Sources: [Welder exam information](https://red-seal.ca/eng/trades/weld/exam-information.shtml);
[Automotive Service Technician exam information](https://red-seal.ca/eng/trades/autoservtech/exam-information.shtml);
[Construction Electrician exam information](https://red-seal.ca/eng/trades/constelectric/exam-information.shtml).

## Canada: CWB welder qualification

- Welding certain products, buildings and bridge structures in Canada requires CWB qualification
  while working for a company certified to CSA W47.1, W47.2, W55.3 or W186.
- Practical test witnessed by a CWB representative, in person only. Classifications: **FW** (fillet
  and tack welds), **S** (full thickness from both sides, or one side with backing; includes FW),
  **T** (full thickness from one side without backing; includes S and FW).
- Usually valid two years while employed by a certified company; retest within 90 days after a
  failure.

Source: [CWB Group, Welder Qualification Testing](https://www.cwbgroup.org/services/certification/welder-qualification-testing).

## Not obtained

- **easytvet.com** hosts copies of CDACC curricula but refuses automated downloads (HTTP 403); I did
  not work around the refusal. The institute's own licensed curricula are the right source for
  learning outcomes and hours anyway.
- Red Seal Occupational Standard documents themselves (task sub-skills) were not downloaded; the
  exam breakdowns above are from the official exam pages.
