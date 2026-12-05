# User guide

For learners and instructors. The app works the same on a phone, a tablet or a laptop. Most
buttons have an icon as well as a word, and every page can be switched to Kiswahili, Français or
العربية from the language box at the top.

> Until the trainer hardware is built, the app is used with its **emulator** (a simulated core and
> a simulated learner) or in **cursor** mode. Anything the emulator produced is marked
> **SIMULATED**, on screen and in every export.

## Opening the app

There are three ways in, and they are the same app:

| | How | Bluetooth | Wi-Fi | Works on iPhone |
|---|---|---|---|---|
| Web address (GitHub Pages) | open the address once with internet; afterwards it works offline, and "Add to home screen" installs it | yes, in Chrome or Edge on Android or a computer | no | yes, but no Bluetooth: use the core's Wi-Fi |
| From the core | join the Wi-Fi network **KAKUMA-xxxx** (password **kakuma-trainer** unless the instructor changed it), open **http://192.168.4.1** | no | yes | yes |
| Without hardware | either of the above, choose **Emulator** or **Cursor / touch** | | | yes |

Some phones warn that the KAKUMA network has no internet: choose to stay connected.

## For learners

### Start in the Academy

Home opens with the **Academy**: six short levels that open one after another (welcome, safety
first, the trainer, the welding station, your first weld, choosing your course). **Begin** or
**Continue** takes you to the next one; each level is a short lesson with a few questions, and
finishing it brings you back to Home with the next level open.

On a phone the pages are in the bar at the bottom of the screen (Home, Learn, Class, Progress,
Instructor, Settings); on a laptop they are at the top.

### Pick yourself and a connection

On **Home**, in the side column, tap your name (the instructor adds names). Under *Trainer connection* tap one:

- **Core by Bluetooth**: the browser lists nearby cores; pick `KAKUMA-CORE-xxxx`.
- **Core by Wi-Fi**: chosen for you when the page came from the core.
- **Emulator (demo)**: no hardware; a simulated learner shows how an exercise goes.
- **Cursor / touch**: no hardware; you do the exercise with the mouse or a finger. This trains the
  steps and what to look for, not a steady hand, and is scored separately (marked **CURSOR**).

The pill at the top shows the connection, which tool housing is fitted and the core's battery.
Tap it for the Device page.

### Welding (stick)

1. Choose **T-fillet** or **bead on plate**. Read the electrode box label on screen: it gives the
   current range and polarity for that rod, with its source.
2. Set the machine: electrode type and diameter, current, polarity, and where the rods were stored.
   Getting these wrong shows up as defects later, as in a real workshop.
3. Tell the app which side the upright plate (web) is on for a T-fillet.
4. **Start**. Follow the big prompt:
   - rest the tip on the start mark (50 mm on the ruler) and press the core button (touch-off),
   - lift until the tip is clear, then strike: tap or scratch the joint,
   - weld along the joint toward the end mark, **feeding the holder down** as the rod burns: the
     rod on screen really gets shorter,
   - lift away at the end, or press **Stop**.
5. While welding, the gauges show arc length, travel speed, work angle, travel angle and position
   on the joint. The striped green zone is the target; each gauge also says OK (✓), HIGH (↑) or LOW (↓) in
   words and an icon, so it reads without colour. The trend lines show the last 10 seconds.

In the 3D view the welding lens darkens when the arc is lit (auto-darkening or fixed shade, in
Settings) and the arc sound follows the arc length.

### Wheel nuts (torque)

Choose a vehicle. The real torque figure is shown with its source; on the trainer it is scaled down
to what the wrench's load cell can read, but the method is the same: star pattern, more than one
pass, a slow steady pull at the end, stop at the click (the core buzzes). In **Torque + angle**,
torque first, then turn each nut a further 90° in the same order.

Cursor mode: tap a bolt to seat the wrench, then drag around it clockwise; dragging faster pulls
harder.

### Safe isolation (electrical)

The terminal desk is **never connected to the mains**: the trainer reads which terminals the probes
touch and simulates the voltages.

1. Isolate and lock off, then tap **I have isolated**.
2. Prove the tester on the known live source (L-IN and N-IN).
3. Test each pair in order: L–N, L–E, N–E (the lighting circuit adds the switch wires).
4. Prove the tester again.
5. Declare the circuit dead, or, if something is wrong, **Stop: live** or **Tester is faulty**.

The *act on what you find* exercise sometimes gives you a live circuit or a tester that fails: the
right answer then is to stop and report.

### Your report

After each attempt: a score out of 100, the **one thing to fix next time** (the biggest problem,
with your numbers and the target), every measurement with how much of the time it was in range, the
defects found and **what caused each one** (tap a defect to jump to that moment), and for welds a
replay: drag the timeline to see the tool, the bead and the gauges at any moment, with a reference
bead behind yours. **Progress** shows your scores over time and which competencies you have met.

### Courses (the Learn page)

The graduation-cap icon opens the courses: Welding, Automotive Technology and Electrical
Installation at Levels 4 and 5, each with the official TVET CDACC units. Open a unit to see what
you will be able to do, its lessons, its unit test and its practical tasks.

- **Lessons** have short checks: answer them to see if you understood, with the reason.
- The **unit test** draws from the unit's questions; the pass mark is 70 %, as in the Red Seal exam.
  You can repeat it; your best score is kept.
- **Practice exams** in the style of the Red Seal exam draw questions in the same proportions as the
  real exam and tell you how much of the real exam the written questions cover so far.
- **Practical tasks** are either done in the trainer (they open the exercise) or on real equipment:
  do the task under supervision, then **Add evidence**: photos and a note. Your instructor signs it
  off or returns it with feedback.
- The **Portfolio of Evidence** (on each programme page) collects all of this, unit by unit, ready
  to print for your assessment or a Recognition of Prior Learning application.

The app cannot give you the certificate: TVET CDACC (or NITA) assesses you. *How to get the
qualification* on the Learn page explains the route.

### Online class (the Class page)

If your instructor runs an online class, open the people icon, type the **class code** and your
name, and press **Join**. No email or phone number is needed. Your work on the phone moves to your
class account. From then on, whenever the phone has internet, it syncs: your progress and evidence go
to your instructor, and their assignments, messages and sign-offs come back. Everything still
works offline.

## For instructors

### The instructor area

Tap the lock icon. The first time, choose a PIN of 4 to 8 digits. It is stored only as a salted
hash on this device; it keeps learners out of the instructor area but is not encryption.

- **Learners**: add a name or ID number (nothing else is stored). Each learner has a printable
  **evidence report**: competencies met, the attempts that show it, and a signature line. Reports
  that contain simulated data say so at the top.
- **Exercises**: assign an exercise to everyone or one learner, optionally with your own tolerances
  and a note.
- **Class**: everyone's scores per exercise side by side, to compare the class.
- **Export**: a spreadsheet (CSV, one row per attempt, with columns saying whether it was simulated
  or cursor), and **backup / restore**: one file with everything on this device. Restore can add to
  this device or replace it. This is how to move data between devices without internet.
- **Targets**: the welding technique targets (angles, arc length, position tolerance, bead width),
  each with its source. Values you change are marked unverified; *reset* goes back to the cited
  values.
- **Demo class**: creates three simulated learners with emulator attempts, to try the dashboards.
  Everything it makes is marked SIMULATED.

### Evidence and online classes

**Instructor › Evidence** lists practical tasks learners submitted, with their photos and the
criteria to check. Sign off or return with feedback; your name goes on the sign-off.

**Class page**: create an instructor account with email and password; the institute's
administrator (the owner) approves it on their own Class page, where pending accounts are listed
with **Approve** and **Refuse**. The owner can also withdraw an approval later. Then create a class for a programme and give
learners its **join code**. You can set work (a unit, a unit test, a practice exam) with a due
date, send announcements or messages to one learner, and see your learners' progress, test results,
simulator scores and evidence in the usual instructor pages after each sync. Learners can only
message you, never each other, and cannot see each other's work.

### The Device page

Connection, battery and housing; the raw values from the core (orientation, tilt, laser distance,
flow counts, torque, contacts, buttons, link loss); a mirror of the core's OLED and its serial log
(emulator); and the guided calibrations ([calibration.md](calibration.md)).

### Headset mode

Settings › Display › **Headset**, or **Headset mode** at the bottom of any page. Put the phone in
the viewer with the screen's centre on the divider, tap to start (this also asks for motion-sensor
permission and keeps the screen on), double-tap or press Stop to end. Set the lens plate and lens
correction in Settings.

On the page served by the core (`http://192.168.4.1`) head tracking may not work, because browsers
only give motion sensors to secure pages; drag to look around instead. The tool is always tracked
by the core. On iPhone, add the app to the home screen to get full screen.

### Translations

Settings › language, or the box at the top. *Translation status* (link at the bottom of every page)
shows how complete each language is and which are machine drafts. To correct a translation, edit
`src/i18n/locales/<language>.json` and add the key to `reviewed_keys`.

### Looking after the data

Everything is in this browser on this device. Clearing the browser's site data deletes it: download
a backup regularly (Instructor › Export).
