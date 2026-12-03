"""Clean wiring diagrams using net tags: every wire ends in a coloured tag; connect equal tags."""
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import FancyBboxPatch, Rectangle, Circle

NET = {  # net name -> colour (wire colour to use when building)
    "+5V": "#d62728", "+5V*": "#ff9896", "3V3": "#ff7f0e", "GND": "#222222", "BAT+": "#8c1d1d",
    "SDA": "#1f77b4", "SCL": "#17becf", "SCK": "#9467bd", "MISO": "#e377c2", "MOSI": "#8c564b", "CS": "#bcbd22",
    "HAPTIC": "#2ca02c", "BTN": "#7f7f7f", "VBAT_SENSE": "#a05195", "ID": "#f4a261", "D1": "#2a9d8f",
    "D2": "#264653", "BUS": "#e76f51", "D4": "#6c757d",
}


def tag(ax, x, y, net, side="right", length=1.0):
    c = NET[net]
    x2 = x + length if side == "right" else x - length
    ax.plot([x, x2], [y, y], color=c, lw=2.2, solid_capstyle="butt")
    ha = "left" if side == "right" else "right"
    ax.text(x2 + (0.12 if side == "right" else -0.12), y, net, color="white", fontsize=8.5, fontweight="bold",
            ha=ha, va="center", bbox=dict(boxstyle="round,pad=0.25", fc=c, ec=c))


def module(ax, x, y, w, title, pins, side="left", sub=None, pitch=0.55):
    h = pitch * (len(pins) + 1) + 0.5
    ax.add_patch(FancyBboxPatch((x, y - h), w, h, boxstyle="round,pad=0.02,rounding_size=0.15", fc="#f4f6f8", ec="#333", lw=1.2))
    ax.text(x + w / 2, y + 0.25, title, ha="center", va="bottom", fontsize=10, fontweight="bold")
    if sub:
        ax.text(x + w / 2, y - h - 0.15, sub, ha="center", va="top", fontsize=7.5, color="#555")
    for i, (pin, net) in enumerate(pins):
        py = y - 0.5 - pitch * (i + 0.5)
        if side == "left":
            ax.text(x + 0.12, py, pin, ha="left", va="center", fontsize=8.5)
            if net:
                tag(ax, x, py, net, "left", 0.7)
        else:
            ax.text(x + w - 0.12, py, pin, ha="right", va="center", fontsize=8.5)
            if net:
                tag(ax, x + w, py, net, "right", 0.7)
    return h


def fig(w, h, title):
    f, ax = plt.subplots(figsize=(w, h))
    ax.set_xlim(0, w * 1.0); ax.set_ylim(0, h * 1.0); ax.axis("off")
    ax.text(0.2, h - 0.25, title, fontsize=14, fontweight="bold", va="top")
    return f, ax



def stack(ax, x, ytop, w, items, side, gap=0.7, pitch=0.5):
    y = ytop
    for title, pins, sub in items:
        h = module(ax, x, y, w, title, pins, side=side, sub=sub, pitch=pitch)
        y -= h + gap + (0.35 if sub else 0)


def esp32(ax, bx, by, pitch=0.62):
    bw = 3.8
    left = ["EN", "VP 36", "VN 39", "D34", "D35", "D32", "D33", "D25", "D26", "D27", "D14", "D12", "D13", "GND", "VIN"]
    right = ["D23", "D22", "TX0", "RX0", "D21", "D19", "D18", "D5", "TX2", "RX2", "D4", "D2", "D15", "GND", "3V3"]
    lnet = {"D34": "ID", "D35": "VBAT_SENSE", "D32": "BUS", "D33": "D2", "D25": "HAPTIC", "D26": "D1", "D27": "BTN", "D14": "D4", "GND": "GND", "VIN": "+5V"}
    rnet = {"D23": "MOSI", "D22": "SCL", "D21": "SDA", "D19": "MISO", "D18": "SCK", "D5": "CS", "GND": "GND", "3V3": "3V3"}
    bh = pitch * 15 + 0.4
    ax.add_patch(Rectangle((bx, by - bh), bw, bh, fc="#1d3557", ec="#111", lw=1.5))
    ax.text(bx + bw / 2, by - bh / 2, "ESP32\nDevKit V1\n30-pin", color="white", ha="center", va="center", fontsize=11, fontweight="bold")
    ax.add_patch(Rectangle((bx + bw / 2 - 0.45, by - bh - 0.3), 0.9, 0.45, fc="#aaa", ec="#333"))
    ax.text(bx + bw / 2, by - bh - 0.45, "USB-C (programming only)", ha="center", va="top", fontsize=8)
    for i, p in enumerate(left):
        y = by - 0.4 - i * pitch
        ax.add_patch(Circle((bx + 0.2, y), 0.09, color="#e9c46a"))
        ax.text(bx + 0.36, y, p, color="white", fontsize=8, va="center")
        if p in lnet:
            tag(ax, bx, y, lnet[p], "left", 0.9)
    for i, p in enumerate(right):
        y = by - 0.4 - i * pitch
        ax.add_patch(Circle((bx + bw - 0.2, y), 0.09, color="#e9c46a"))
        ax.text(bx + bw - 0.36, y, p, color="white", fontsize=8, va="center", ha="right")
        if p in rnet:
            tag(ax, bx + bw, y, rnet[p], "right", 0.9)
    ax.text(bx + bw / 2, by + 0.2, "Match by the PRINTED pin label, not by position", ha="center", fontsize=8.5, color="#b00", fontweight="bold")


# ===================================================================== CORE
W, H = 19, 23.8
f, ax = fig(W, H, "Schematic 1 - Master Sensory Core.  Rule: join every pair of equal coloured tags with one wire.")
ax.set_ylim(-1.6, H)
esp32(ax, 7.6, 21.6)
stack(ax, 0.3, 22.4, 3.0, [
    ("18650 cell (in holder)", [("+ (red)", "BAT+"), ("- (black)", "GND")], None),
    ("UPS charger + 5 V boost", [("B+", "BAT+"), ("B-", "GND"), ("OUT+", "+5V*"), ("OUT-", "GND")], "USB-C port lines up with the tail slot"),
    ("Rocker switch", [("leg 1", "+5V*"), ("leg 2", "+5V")], "+5V* = before the switch"),
    ("Vibration module", [("VCC", "+5V"), ("GND", "GND"), ("IN", "HAPTIC")], None),
    ("CORE button (on the lid)", [("leg 1", "BTN"), ("leg 2", "GND")], None),
], side="right")
stack(ax, 15.4, 22.4, 3.3, [
    ("MPU-6050 (GY-521)", [("VCC", "3V3"), ("GND", "GND"), ("SCL", "SCL"), ("SDA", "SDA")], "flat on perfboard, centre of the box"),
    ("VL53L1X laser range", [("VIN", "3V3"), ("GND", "GND"), ("SCL", "SCL"), ("SDA", "SDA")], "over the LEFT floor window"),
    ("PMW3901 optical flow", [("VCC", "3V3"), ("GND", "GND"), ("SCK", "SCK"), ("MISO", "MISO"), ("MOSI", "MOSI"), ("CS", "CS")], "over the RIGHT floor window"),
    ("OLED 0.96 in", [("VCC", "3V3"), ("GND", "GND"), ("SCL", "SCL"), ("SDA", "SDA")], "on the lid, under the window"),
], side="left")
stack(ax, 0.3, 4.4, 3.0, [
    ("Battery divider (2 x 100 k)", [("top of R1", "BAT+"), ("R1-R2 joint", "VBAT_SENSE"), ("bottom of R2", "GND")], "BAT+ is the cell side of the switch"),
], side="right")
stack(ax, 5.6, 4.4, 3.0, [
    ("Pull-ups (2 x 10 k)", [("R3 end A", "3V3"), ("R3 end B", "ID"), ("R4 end A", "3V3"), ("R4 end B", "BUS")], "solder on the perfboard"),
], side="right")
stack(ax, 13.4, 4.4, 2.6, [
    ("GX16-8 socket", [("1", "GND"), ("2", "3V3"), ("3", "ID"), ("4", "D1"), ("5", "D2"), ("6", "BUS"), ("7", "D4"), ("8  (empty)", None)], "pin numbers are moulded on the insert"),
], side="left", pitch=0.42)
f.savefig("/home/claude/trainer/schematic_1_core.png", dpi=110, bbox_inches="tight")
plt.close(f)

# ================================================================= HOUSINGS
NET.update({"PROBE_A": "#c1121f", "PROBE_B": "#111111", "E+": "#d62728", "E-": "#111111", "A+": "#2ca02c", "A-": "#bbbbbb"})
f, ax = fig(19, 21, "Schematic 2 - Housings.  Each housing has a GX16-8 PLUG wired as below.")
ax.set_ylim(-4.5, 21)
ax.text(0.3, 19.6, "A. Welding housing: an identity resistor and nothing else", fontsize=12, fontweight="bold")
stack(ax, 0.3, 18.8, 2.6, [("GX16-8 plug", [("1 GND", "GND"), ("3 ID", "ID")], "pins 2, 4-8 empty")], side="right")
stack(ax, 6.2, 18.8, 3.2, [("2.2 k resistor (inside plug)", [("lead 1", "ID"), ("lead 2", "GND")], "sleeve it in heat-shrink")], side="left")
ax.text(0.3, 14.9, "B. Torque housing: HX711 + 20 kg load cell, MARK button, spanner earth, tether", fontsize=12, fontweight="bold")
stack(ax, 0.3, 14.1, 2.6, [("GX16-8 plug", [("1 GND", "GND"), ("2 3V3", "3V3"), ("3 ID", "ID"), ("4 D1", "D1"), ("5 D2", "D2"), ("6 BUS", "BUS"), ("7 D4", "D4")], "pin 8 empty")], side="right")
stack(ax, 6.2, 14.1, 3.0, [("HX711 board", [("VCC", "3V3"), ("GND", "GND"), ("DT", "D1"), ("SCK", "D2"), ("E+", "E+"), ("E-", "E-"), ("A+", "A+"), ("A-", "A-")], None)], side="left")
stack(ax, 11.0, 14.1, 3.0, [("20 kg load cell wires", [("red", "E+"), ("black", "E-"), ("green", "A+"), ("white", "A-")], "colours per the listing; check yours"),
                             ("Spanner earth lead", [("ring terminal", "GND")], "under a clamp screw")], side="left")
stack(ax, 15.6, 14.1, 3.0, [("10 k ID resistor", [("lead 1", "ID"), ("lead 2", "GND")], None),
                             ("MARK button", [("leg 1", "D4"), ("leg 2", "GND")], None),
                             ("Tether (3.5 mm plug)", [("TIP", "BUS"), ("SLEEVE", None)], "ring and sleeve unused")], side="left")
ax.text(0.3, 4.9, "C. Two-pole tester housing: two probes, TEST button, tether", fontsize=12, fontweight="bold")
stack(ax, 0.3, 4.1, 2.6, [("GX16-8 plug", [("1 GND", "GND"), ("3 ID", "ID"), ("4 D1", "D1"), ("5 D2", "D2"), ("6 BUS", "BUS"), ("7 D4", "D4")], "pins 2 and 8 empty")], side="right")
stack(ax, 6.2, 4.1, 3.2, [("220 ohm (probe A)", [("lead 1", "D1"), ("lead 2", "PROBE_A")], None),
                           ("220 ohm (probe B)", [("lead 1", "D2"), ("lead 2", "PROBE_B")], None)], side="left")
stack(ax, 11.0, 4.1, 3.0, [("Red test lead", [("cut end", "PROBE_A")], "probe clamped in the nose"),
                            ("Black test lead", [("cut end", "PROBE_B")], "loose, 1 m")], side="left")
stack(ax, 15.6, 4.1, 3.0, [("22 k ID resistor", [("lead 1", "ID"), ("lead 2", "GND")], None),
                            ("TEST button (grip)", [("leg 1", "D4"), ("leg 2", "GND")], None),
                            ("Tether (3.5 mm plug)", [("TIP", "BUS"), ("SLEEVE", None)], None)], side="left")
f.savefig("/home/claude/trainer/schematic_2_housings.png", dpi=110, bbox_inches="tight")
plt.close(f)

# ================================================================== STATION
f, ax = fig(19, 9.5, "Schematic 3 - Station.  One BUS wire from the jack TIP; one resistor per bolt or terminal.")
ax.set_ylim(-0.5, 9.5)
y0 = 7.2
ax.plot([1.0, 18.4], [y0, y0], color=NET["BUS"], lw=3)
ax.add_patch(Circle((0.8, y0), 0.22, fc="white", ec=NET["BUS"], lw=2.5))
ax.text(0.8, y0 + 0.45, "3.5 mm jack TIP", ha="left", fontsize=9, fontweight="bold")
items = [("B1", "1 k", 0.30), ("B2", "2.2 k", 0.60), ("B3", "3.3 k", 0.82), ("B4", "4.7 k", 1.06), ("B5", "6.8 k", 1.34),
         ("T1 L-IN", "1 k", 0.30), ("T2 N-IN", "2.2 k", 0.60), ("T3 E-IN", "3.3 k", 0.82), ("T4 L-OUT", "4.7 k", 1.06),
         ("T5 N-OUT", "6.8 k", 1.34), ("T6 E-OUT", "10 k", 1.65), ("T7 SW-COM", "15 k", 1.98), ("T8 SW-L", "22 k", 2.27)]
x = 1.6
for i, (name, r, v) in enumerate(items):
    if i == 5:
        x += 0.6
    ax.plot([x, x], [y0, y0 - 0.7], color="#333", lw=1.4)
    zz = [y0 - 0.7 - k * 0.22 for k in range(9)]
    xs = [x + (0.18 if k % 2 else -0.18) if 0 < k < 8 else x for k in range(9)]
    ax.plot(xs, zz, color="#333", lw=1.4)
    ax.plot([x, x], [zz[-1], 4.1], color="#333", lw=1.4)
    ax.text(x + 0.25, y0 - 1.5, r, fontsize=8.5, rotation=90, va="center")
    col = "#e9c46a" if name.startswith("B") else "#90be6d"
    ax.add_patch(Rectangle((x - 0.55, 3.3), 1.1, 0.8, fc=col, ec="#333"))
    ax.text(x, 3.7, name.split()[0], ha="center", va="center", fontsize=9, fontweight="bold")
    if " " in name:
        ax.text(x, 3.1, name.split()[1], ha="center", va="top", fontsize=7.5)
    ax.text(x, 2.45, f"{v:.2f} V", ha="center", fontsize=8, color="#555")
    x += 1.28
ax.text(1.0, 1.6, "Yellow = wheel-hub bolt (lead crimped in a ring terminal under that bolt's captive nut).  Green = terminal on the desk (lead under the terminal's lower screw).\n"
        "Volts = what the core should read when that point is touched (10 k pull-up to 3.30 V). Nothing touched = 3.30 V.  Jack SLEEVE: not connected.\n"
        "Never connect this board to mains. Label it: TRAINER - NO MAINS.", fontsize=9, va="top")
f.savefig("/home/claude/trainer/schematic_3_station.png", dpi=110, bbox_inches="tight")
plt.close(f)
