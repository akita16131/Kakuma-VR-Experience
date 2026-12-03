"""
Kakuma Practical Skills Trainer - parametric CAD for every 3D-printed part.
Run:  python3 trainer_cad.py   ->  writes STL files to ../stl/

All dimensions in millimetres. MEASURE YOUR PARTS and edit the PARAMETERS block
before printing: cheap modules vary between sellers.
Requires: pip install manifold3d numpy
"""
import math, os, struct
import numpy as np
from manifold3d import Manifold, CrossSection

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "stl")
os.makedirs(OUT, exist_ok=True)
SEG = 64

# ============================ PARAMETERS ====================================
TOL = 0.4                 # sliding clearance per side
# --- Master Sensory Core box
CORE_L, CORE_W, CORE_H = 130.0, 69.0, 36.5   # outer, body without lid
WALL, FLOOR, LID_T = 2.5, 2.5, 2.5
RIB_Z, RIB_H, RIB_D = 12.0, 2.4, 2.0          # side rails that slide into cradles
GX16_HOLE = 16.3                               # GX16 panel hole
ROCKER_W, ROCKER_H = 19.2, 13.2                # mini rocker cut-out (check yours)
USBC_W, USBC_H = 12.0, 7.0
TOF_WIN, FLOW_WIN = 12.0, 16.0                 # floor windows
OLED_WIN = (25.0, 14.0)
BTN_HOLE = 12.6
# --- Cradle (shared by all housings)
CR_WALL, CR_FLOOR, CR_WALL_H, CR_TAIL = 3.5, 3.0, 20.0, 12.0
# --- Torque wrench (13 mm combination spanner, DIN 3113)
SPAN_W, SPAN_T = 12.0, 5.5      # shank width and thickness where the block grips it
SPAN_LEN = 170.0                # ring centre to tip of open end
LC_LEN, LC_SEC = 80.0, 12.7     # 20 kg bar load cell length and square section
LC_HOLE_END, LC_HOLE_PITCH, LC_BOLT = 5.0, 15.0, 5.5   # hole from end, pitch, clearance
# --- Test probe
PROBE_D = 9.4                   # bore for the red probe body (measure yours)
# --- VR viewer
PHONE_W, PHONE_H = 168.0, 82.0  # pocket (fits phones up to ~166 x 80 incl. case)
LENS_D, LENS_SEAT = 37.4, 2.2   # 37 mm lens
IPDS = (60, 64, 68)             # three swappable lens plates
LENS_Z = 23.5                   # lens centre plane from face rim
SCREEN_MIN = 38.0               # lens centre to screen with no spacer
# ============================================================================


def box(x0, y0, z0, x1, y1, z1):
    return Manifold.cube([x1 - x0, y1 - y0, z1 - z0]).translate([x0, y0, z0])


def cyl(r, h, x=0, y=0, z=0, axis="z", r2=None, seg=SEG):
    c = Manifold.cylinder(h, r, r if r2 is None else r2, seg)
    if axis == "x":
        c = c.rotate([0, 90, 0])
    elif axis == "y":
        c = c.rotate([-90, 0, 0])
    return c.translate([x, y, z])


def hexprism(af, h, x, y, z):
    r = af / math.sqrt(3)
    pts = [(r * math.cos(math.radians(30 + 60 * i)), r * math.sin(math.radians(30 + 60 * i))) for i in range(6)]
    return CrossSection([pts]).extrude(h).translate([x, y, z])


def union(parts):
    out = parts[0]
    for p in parts[1:]:
        out = out + p
    return out


def save(m, name):
    mesh = m.to_mesh()
    v = np.asarray(mesh.vert_properties)[:, :3]
    t = np.asarray(mesh.tri_verts)
    path = os.path.join(OUT, name + ".stl")
    with open(path, "wb") as f:
        f.write(b"Kakuma trainer".ljust(80, b" "))
        f.write(struct.pack("<I", len(t)))
        for a, b, c in t:
            p0, p1, p2 = v[a], v[b], v[c]
            n = np.cross(p1 - p0, p2 - p0)
            ln = np.linalg.norm(n)
            n = n / ln if ln > 0 else n
            f.write(struct.pack("<12fH", *n, *p0, *p1, *p2, 0))
    bb = m.bounding_box()
    print(f"{name:28s} {bb[3]-bb[0]:6.1f} x {bb[4]-bb[1]:6.1f} x {bb[5]-bb[2]:6.1f} mm  vol {m.volume()/1000:6.1f} cm3  genus {m.genus()}")
    return m


# ------------------------------------------------------------------ CORE ----
def core_body():
    L, W, H = CORE_L, CORE_W, CORE_H
    b = box(0, 0, 0, L, W, H) - box(WALL, WALL, FLOOR, L - WALL, W - WALL, H + 1)
    # side rails
    b = b + box(0, -RIB_D, RIB_Z - RIB_H / 2, L, 0, RIB_Z + RIB_H / 2)
    b = b + box(0, W, RIB_Z - RIB_H / 2, L, W + RIB_D, RIB_Z + RIB_H / 2)
    # lid screw bosses (M3 self-tapping, 2.6 mm pilot)
    for x, y in [(6, 6), (L - 6, 6), (6, W - 6), (L - 6, W - 6)]:
        b = b + cyl(3.5, H - FLOOR, x, y, FLOOR)
    # perfboard rests (4 x 6 cm board at x 32-92, y 26-66)
    for x, y in [(35, 29), (89, 29), (35, 62), (89, 62)]:
        b = b + cyl(2.5, 4, x, y, FLOOR)
    # battery end stops (holder 77 x 21 at x 16-96, y 3-24)
    b = b + box(13, WALL, FLOOR, 15, 24, FLOOR + 6) + box(97, WALL, FLOOR, 99, 24, FLOOR + 6)
    # sensor bay divider
    b = b + box(100, WALL, FLOOR, 101.5, W - WALL, FLOOR + 3)
    cuts = []
    for x, y in [(6, 6), (L - 6, 6), (6, W - 6), (L - 6, W - 6)]:
        cuts.append(cyl(1.3, 14, x, y, H - 14 + 0.01))
    # floor windows (laser range left, optical flow right), with outward chamfer
    cuts.append(box(112 - TOF_WIN / 2, 20 - TOF_WIN / 2, -1, 112 + TOF_WIN / 2, 20 + TOF_WIN / 2, FLOOR + 1))
    cuts.append(box(112 - FLOW_WIN / 2, 49 - FLOW_WIN / 2, -1, 112 + FLOW_WIN / 2, 49 + FLOW_WIN / 2, FLOOR + 1))
    # tail face: GX16 socket, rocker switch, USB-C charge port, charge-LED peephole
    cuts.append(cyl(GX16_HOLE / 2, 10, -1, 20, 22, axis="x"))
    cuts.append(box(-1, 50 - ROCKER_W / 2, 25 - ROCKER_H / 2, WALL + 1, 50 + ROCKER_W / 2, 25 + ROCKER_H / 2))
    cuts.append(box(-1, 50 - USBC_W / 2, 6.0 - USBC_H / 2 + 1, WALL + 1, 50 + USBC_W / 2, 6.0 + USBC_H / 2 + 1))
    cuts.append(cyl(1.6, 10, -1, 62, 6.5, axis="x"))
    # side vent slots (heat: Kakuma ambient can reach ~41 C)
    for i in range(5):
        x = 40 + i * 10
        cuts.append(box(x, -RIB_D - 1, 24, x + 4, WALL + 1, 31))
        cuts.append(box(x, W - WALL - 1, 24, x + 4, W + RIB_D + 1, 31))
    for c in cuts:
        b = b - c
    return b


def core_lid():
    L, W = CORE_L, CORE_W
    lid = box(0, 0, 0, L, W, LID_T)
    lip = box(WALL + TOL, WALL + TOL, -2.0, L - WALL - TOL, W - WALL - TOL, 0) - box(WALL + 2.4, WALL + 2.4, -3, L - WALL - 2.4, W - WALL - 2.4, 0.1)
    for x, y in [(6, 6), (L - 6, 6), (6, W - 6), (L - 6, W - 6)]:
        lip = lip - cyl(4.4, 4, x, y, -3)
    lid = lid + lip
    for x, y in [(6, 6), (L - 6, 6), (6, W - 6), (L - 6, W - 6)]:
        lid = lid - cyl(1.7, 6, x, y, -3) - cyl(1.7, 1.8, x, y, LID_T - 1.79, r2=3.4)
    ox, oy = 70.0, 40.0
    lid = lid - box(ox - OLED_WIN[0] / 2, oy - OLED_WIN[1] / 2, -3, ox + OLED_WIN[0] / 2, oy + OLED_WIN[1] / 2, 5)
    lid = lid - box(108 - BTN_HOLE / 2, 40 - BTN_HOLE / 2, -3, 108 + BTN_HOLE / 2, 40 + BTN_HOLE / 2, 5)
    # orientation arrow pointing to the sensor nose (+X)
    arrow = CrossSection([[(20, 30), (34, 30), (34, 26), (44, 34.5), (34, 43), (34, 39), (20, 39)]]).extrude(0.8).translate([0, 0, LID_T - 0.8])
    return lid - arrow


# ---------------------------------------------------------------- CRADLE ----
def cradle():
    """Core slides in nose-first from the open tail end; a lock bar behind the tail holds it.
    Origin: core tail at x=0, core bottom at z=0, core centred on y=0."""
    iw = CORE_W + 2 * 0.4
    yo = iw / 2 + CR_WALL
    ow_l, ow_r = -CR_TAIL, CORE_L + 0.6 + CR_WALL
    c = box(ow_l, -yo, -CR_FLOOR, ow_r, yo, 0)                                   # floor
    c = c + box(ow_l, -yo, 0, ow_r, -iw / 2, CR_WALL_H)                          # walls
    c = c + box(ow_l, iw / 2, 0, ow_r, yo, CR_WALL_H)
    c = c + box(CORE_L + 0.6, -yo, 0, ow_r, yo, CR_WALL_H)                       # nose stop
    # rail grooves
    gz0, gz1 = RIB_Z - RIB_H / 2 - 0.4, RIB_Z + RIB_H / 2 + 0.4
    c = c - box(ow_l - 1, -iw / 2 - RIB_D - 0.5, gz0, CORE_L + 0.6, -iw / 2 + 0.1, gz1)
    c = c - box(ow_l - 1, iw / 2 - 0.1, gz0, CORE_L + 0.6, iw / 2 + RIB_D + 0.5, gz1)
    # sensor aperture under the nose
    c = c - box(100, -iw / 2 + 3, -CR_FLOOR - 1, CORE_L - 1, iw / 2 - 3, 1)
    # lock-bar slots through both walls, just behind the core tail
    c = c - box(-8.2, -yo - 1, 1.0, -2.8, yo + 1, 5.6)
    # lead-in chamfer on the floor at the tail
    return c


def lock_bar():
    yo = (CORE_W + 0.8) / 2 + CR_WALL
    L = 2 * yo + 6
    b = box(0, 0, 0, L, 5.0, 4.2)
    b = b + box(-6, -2.5, 0, 0, 7.5, 4.2)        # T-head
    b = b - cyl(1.6, 6, L - 3, 2.5, -1)          # hole for a cable tie / split pin
    return b


# --------------------------------------------------------- WELDING STINGER --
def weld_stinger():
    c = cradle()
    # electrode jaw block and 35 mm electrode stub (3.2 mm rod is drawn by the app)
    c = c + box(66, -10, -15, 90, 10, -CR_FLOOR + 0.01)
    stub = cyl(3.2, 30, 78, 0, -45) + cyl(0.8, 6, 78, 0, -51, r2=3.2)
    c = c + stub
    # neck and insulated-handle grip running back from the tail, 12 deg down-tilt
    c = c + box(-CR_TAIL, -14, -22, 30, 14, -CR_FLOOR + 0.01)
    grip = cyl(17, 140, 0, 0, 0, axis="x").translate([-140, 0, 0])
    for i in range(6):
        grip = grip - (cyl(18.5, 3, -125 + i * 20, 0, 0, axis="x") - cyl(16.0, 3, -125 + i * 20, 0, 0, axis="x"))
    grip = grip + cyl(19, 6, -146, 0, 0, axis="x")                          # end guard
    grip = grip.rotate([0, -12, 0]).translate([-CR_TAIL + 6, 0, -14])
    c = c + grip
    return c


# ------------------------------------------------------------- TORQUE -------
def torque_head():
    """Clamp block on the spanner (ring centre at x=0, shank along +X, shank mid-plane z=0)
    with the load cell's fixed end bolted to its +Y face, and the core cradle on top."""
    bx0, bx1 = 20.0, 20.0 + LC_HOLE_END + LC_HOLE_PITCH + 12.0 + 8.0
    blk = box(bx0, -20, -12, bx1, 20, 20)
    blk = blk - box(bx0 - 1, -SPAN_W / 2 - 0.2, -SPAN_T / 2 - 0.15, bx1 + 1, SPAN_W / 2 + 0.2, SPAN_T / 2 + 0.15)
    # two M4 clamp screws from below into nut traps on top of the slot
    for x in (bx0 + 8, bx0 + 22):
        blk = blk - cyl(2.2, 30, x, 0, -13) - hexprism(7.2, 3.4, x, 0, -12.01)
    # load cell fixed-end bolts (along Y), counterbored from -Y so ~20 mm bolts reach
    lc_x0 = bx1 - (LC_HOLE_END + LC_HOLE_PITCH + 8.0)
    lcz = 9.0
    for k in range(2):
        x = lc_x0 + LC_HOLE_END + k * LC_HOLE_PITCH
        blk = blk - cyl(LC_BOLT / 2, 60, x, -21, lcz, axis="y") - cyl(5.2, 32, x, -21, lcz, axis="y")
    blk = blk + box(lc_x0, 20, lcz - LC_SEC / 2, bx1, 21.5, lcz + LC_SEC / 2)   # 1.5 mm contact pad
    for k in range(2):
        x = lc_x0 + LC_HOLE_END + k * LC_HOLE_PITCH
        blk = blk - cyl(LC_BOLT / 2, 4, x, 19, lcz, axis="y")
    # cradle on top, nose toward the ring; core tail (and GX16) faces the handle
    cr = cradle().rotate([0, 0, 180]).translate([CORE_L + 0.6 + CR_WALL + 16.0, 0, 20 + CR_FLOOR])
    # wire hole from block into the cradle tail region is not needed (plug cable runs outside)
    return blk + cr, lc_x0


def torque_handle(lc_x0):
    """Bolts to the load cell's free end. The spanner's open end floats inside a clearance channel:
    every newton at the grip must pass through the load cell."""
    cell_x1 = lc_x0 + LC_LEN
    hx0, hx1 = cell_x1 - 26.0, SPAN_LEN + 70.0
    lcz = 9.0
    yin, yout = 21.5 + LC_SEC, 21.5 + LC_SEC + 8.0
    h = box(hx0, -16, -14, hx1, yout, 14.5)
    # clearance channel for the spanner tail (3.5 mm all round)
    h = h - box(hx0 - 1, -SPAN_W / 2 - 3.5, -SPAN_T / 2 - 3.5, hx1 + 1, SPAN_W / 2 + 3.5, SPAN_T / 2 + 3.5)
    # pocket for the load cell: 2 mm clearance except the outer bolting face
    h = h - box(hx0 - 1, 21.5 - 2.0, lcz - LC_SEC / 2 - 2.0, cell_x1 + 2.0, yin, lcz + LC_SEC / 2 + 2.0)
    # free-end bolts along Y, counterbored from +Y
    for k in range(2):
        x = cell_x1 - LC_HOLE_END - k * LC_HOLE_PITCH
        h = h - cyl(LC_BOLT / 2, 20, x, yin - 1, lcz, axis="y") - cyl(5.2, 20, x, yin + 3.0, lcz, axis="y")
    # HX711 pocket (open on the underside, closed with tape or a printed cover)
    h = h - box(190, 4, -15, 228, 30, -2)
    # wire channels: load cell lead to HX711, HX711 to the tail exit
    h = h - box(cell_x1 - 4, 10, -6, 192, 16, -2)
    h = h - box(226, 12, -8, hx1 + 1, 20, -2)
    # rounded grip
    grip_cut = box(150, -17, -15, hx1 + 1, yout + 1, 15.5) - (cyl(17.5, hx1 - 149, 150, (yout - 16) / 2 - 1, 0, axis="x"))
    h = h - grip_cut
    return h


# ---------------------------------------------------------------- PROBE -----
def tester():
    c = cradle()
    nose_x = CORE_L + 0.6 + CR_WALL
    tube = cyl(8.5, 36, nose_x - 1, 0, 9, axis="x") - cyl(PROBE_D / 2, 40, nose_x - 2, 0, 9, axis="x")
    tube = tube - cyl(1.3, 10, nose_x + 18, 0, 9)                    # M3 set screw (self-tapping)
    c = c + tube + box(nose_x - 1, -8.5, -CR_FLOOR, nose_x + 20, 8.5, 9)
    c = c - cyl(PROBE_D / 2, 40, nose_x - 2, 0, 9, axis="x")
    # pistol grip under the tail with a TEST button pocket facing forward
    g = box(-CR_TAIL, -15, -95, 26, 15, -CR_FLOOR + 0.01)
    g = g - box(26 - 9, -6.5, -32, 27, 6.5, -19)           # 12 x 12 button pocket (13 x 13 opening)
    g = g - cyl(4.5, 100, 2, 0, -100)                       # wire duct up the grip
    g = g - box(-3, -4.5, -35, 20, 4.5, -26)                # button wires to duct
    g = g.rotate([0, 8, 0])
    c = c + g
    c = c - cyl(4.5, 30, 2, 0, -20)                         # duct exits under the tail
    return c


# -------------------------------------------------------------- STATION -----
def wheel_hub():
    R, T = 90.0, 20.0
    pcd = 114.3 / 2
    h = cyl(R, T, seg=128) + cyl(32, 6, 0, 0, T, seg=96) + cyl(28, 4, 0, 0, T + 6, r2=24, seg=96)
    for i in range(5):
        a = math.radians(90 + 72 * i)
        x, y = pcd * math.cos(a), pcd * math.sin(a)
        h = h - cyl(4.3, T + 2, x, y, -1) - hexprism(13.4, 7.0, x, y, -0.01)
        h = h + (cyl(10.5, 1.0, x, y, T) - cyl(4.3, 3, x, y, T - 1))           # washer seat
        # wire groove underneath from nut pocket to the centre bay
        gx, gy = (pcd - 4) * math.cos(a), (pcd - 4) * math.sin(a)
        L = pcd - 18
        groove = box(0, -2, -0.01, L, 2, 3.5).rotate([0, 0, 90 + 72 * i])
        h = h - groove.translate([0, 0, 0])
    h = h - cyl(20, 7, 0, 0, -0.01)                                              # resistor bay
    h = h - box(0, -2.5, -0.01, R + 1, 2.5, 4.0).rotate([0, 0, -54])             # lead out to the edge
    for i in range(4):
        a = math.radians(90 + 36 + 72 * i)
        x, y = 78 * math.cos(a), 78 * math.sin(a)
        h = h - cyl(2.6, T + 2, x, y, -1) - cyl(2.6, 3, x, y, T - 3 + 0.01, r2=5.2)
    return h


def terminal_desk():
    """30-degree desk for an 8-way strip of the 12-way terminal block."""
    W, D, Hb = 170.0, 70.0, 42.0
    pts = [(0, 0), (D, 0), (D, 6), (0, 6 + D * math.tan(math.radians(30)))]
    d = CrossSection([pts]).extrude(W).rotate([90, 0, 90])          # profile in X-Z, extruded along +X? check below
    d = CrossSection([[(0, 0), (D, 0), (D, 8), (0, 8 + D * math.tan(math.radians(30)))]]).extrude(W)
    d = d.rotate([90, 0, 0]).rotate([0, 0, 90]).translate([0, 0, 0])
    bb = d.bounding_box()
    d = d.translate([-bb[0], -bb[1], -bb[2]])
    bb = d.bounding_box()
    sx, sy, sz = bb[3], bb[4], bb[5]
    d = d - box(8, 8, 3, sx - 8, sy - 8, sz + 50)                  # hollow underneath for wiring
    d = d + box(0, 0, 0, sx, sy, 3)
    for x in (12, sx - 12):
        for y in (12, sy - 12):
            d = d - cyl(2.6, 10, x, y, -1)
    d = d - box(sx / 2 - 60, sy / 2 - 3, -1, sx / 2 + 60, sy / 2 + 3, 4)   # wire slot through base plate
    return d


def coupon_t():
    """T-joint practice coupon: 200 mm long. Glue the printed speckle sheet onto both faces."""
    base = box(0, 0, 0, 200, 100, 4)
    web = box(0, 48, 4, 200, 52, 50)
    fil = CrossSection([[(0, 0), (6, 0), (0, 6)]]).extrude(200).rotate([90, 0, 90]).translate([0, 52, 4])
    fil2 = CrossSection([[(0, 0), (6, 0), (0, 6)]]).extrude(200).rotate([90, 0, 90]).mirror([0, 1, 0]).translate([0, 48, 4])
    c = base + web
    for x in (10, 190):
        for y in (12, 88):
            c = c - cyl(2.6, 10, x, y, -1) - cyl(2.6, 3, x, y, 1.01, r2=5.2)
    return c


def jack_bracket():
    b = box(0, 0, 0, 40, 30, 4) + box(0, 26, 0, 40, 30, 30)
    b = b - cyl(3.15, 10, 20, 25, 17, axis="y")
    for x in (8, 32):
        b = b - cyl(2.6, 10, x, 12, -1)
    return b


# ---------------------------------------------------------------- VIEWER ----
VW = 4.0                     # viewer wall
VIN_W, VIN_H = PHONE_W, PHONE_H
LIP_Z = LENS_Z + SCREEN_MIN  # phone stop face
POCKET_D = 19.0
COVER_Z = LIP_Z + POCKET_D


def viewer_body():
    ox, oy = VIN_W / 2 + VW, VIN_H / 2 + VW
    zmax = COVER_Z + 3.4 + 3.0
    b = box(-ox, -oy, 0, ox, oy, zmax) - box(-VIN_W / 2, -VIN_H / 2, -1, VIN_W / 2, VIN_H / 2, zmax + 1)
    # phone stop frame (chamfered underneath so it prints face-down without supports)
    lip_open_w, lip_open_h = 156.0, 72.0
    frame = box(-VIN_W / 2, -VIN_H / 2, LIP_Z - 2, VIN_W / 2, VIN_H / 2, LIP_Z) - box(-lip_open_w / 2, -lip_open_h / 2, LIP_Z - 3, lip_open_w / 2, lip_open_h / 2, LIP_Z + 1)
    b = b + frame
    for sgn in (-1, 1):
        wedge = CrossSection([[(0, 0), (0, -6), (6, 0)]]).extrude(VIN_H).rotate([90, 0, 0]).translate([0, VIN_H / 2, 0])
        wedge = wedge.translate([-VIN_W / 2, 0, LIP_Z - 2]) if sgn < 0 else wedge.mirror([1, 0, 0]).translate([VIN_W / 2, 0, LIP_Z - 2])
        b = b + wedge
    for sgn in (-1, 1):
        wedge = CrossSection([[(0, 0), (0, -5), (5, 0)]]).extrude(VIN_W).rotate([90, 0, 90]).translate([-VIN_W / 2, 0, 0])
        wedge = wedge.translate([0, -VIN_H / 2, LIP_Z - 2]) if sgn < 0 else wedge.mirror([0, 1, 0]).translate([0, VIN_H / 2, LIP_Z - 2])
        b = b + wedge
    # grooves for the lens plate and the phone cover (slide in from the top)
    for z0 in (LENS_Z - 1.7, COVER_Z):
        b = b - box(-VIN_W / 2 - 2.0, -VIN_H / 2 - 2.0, z0, VIN_W / 2 + 2.0, oy + 1, z0 + 3.4)
    # nose cut-out and face curve
    b = b - Manifold.hull(box(-22, -oy - 1, -1, 22, -oy + 1, 24) + box(-9, -oy + 30, -1, 9, -oy + 31, 18))
    b = b - cyl(170, 400, 0, -200, -170 + 9, axis="y", seg=256)
    # heat vents over the phone
    for i in range(6):
        x = -70 + i * 28
        b = b - box(x, -oy - 1, LIP_Z + 3, x + 16, -VIN_H / 2 + 1, LIP_Z + 13)
        b = b - box(x, VIN_H / 2 - 1, LIP_Z + 3, x + 16, oy + 1, LIP_Z + 13)
    # strap loops
    for sgn in (-1, 1):
        loop = box(0, -18, 6, 9, 18, 20) - box(2.5, -14, 5, 6.5, 14, 21)
        loop = loop.translate([ox - 0.5, 0, 0]) if sgn > 0 else loop.mirror([1, 0, 0]).translate([-ox + 0.5, 0, 0])
        b = b + loop
    # top strap loop
    tl = box(-18, 0, 6, 18, 9, 20) - box(-14, 2.5, 5, 14, 6.5, 21)
    b = b + tl.translate([0, oy - 0.5, 0])
    return b


def lens_plate(ipd):
    W = VIN_W + 3.6
    H = VIN_H + 2.0 + VW + 6.0
    p = box(-W / 2, -VIN_H / 2 - 1.8, 0, W / 2, -VIN_H / 2 - 1.8 + H, 3.0)
    for sx in (-1, 1):
        x = sx * ipd / 2
        p = p - cyl(LENS_D / 2, LENS_SEAT + 0.01, x, 0, 3.0 - LENS_SEAT) - cyl(33.0 / 2, 5, x, 0, -1)
    # septum toward the phone keeps each eye on its own half of the screen
    p = p + box(-1.0, -VIN_H / 2 + 0.6, 3.0, 1.0, VIN_H / 2 - 0.6, 3.0 + (LIP_Z - 1.5) - (LENS_Z + 1.3))
    # pull tab and IPD label notches (1, 2 or 3 notches = 60, 64, 68)
    top = -VIN_H / 2 - 1.8 + H
    p = p + box(-20, top - 0.01, 0, 20, top + 8, 3.0)
    for k in range(IPDS.index(ipd) + 1):
        p = p - box(-14 + k * 6, top + 4, -1, -11 + k * 6, top + 9, 4)
    return p


def lens_ring():
    return cyl(LENS_D / 2 - 0.15, 1.2) - cyl(16.5, 3, 0, 0, -1)


def spacer(t):
    s = box(-VIN_W / 2 + 0.6, -VIN_H / 2 + 0.6, 0, VIN_W / 2 - 0.6, VIN_H / 2 - 0.6, t) - box(-78, -36, -1, 78, 36, t + 1)
    return s


def phone_cover():
    W = VIN_W + 3.6
    H = VIN_H + 2.0 + VW + 10.0
    c = box(-W / 2, -VIN_H / 2 - 1.8, 0, W / 2, -VIN_H / 2 - 1.8 + H, 3.0)
    top = -VIN_H / 2 - 1.8 + H
    c = c + box(-25, top - 6, 0, 25, top, 9)        # finger grip
    # heat vents and a camera window you can open later with a knife (thin skin)
    for i in range(5):
        c = c - box(-60 + i * 28, -25, -1, -48 + i * 28, 25, 4)
    return c


if __name__ == "__main__":
    save(core_body(), "01_core_body")
    save(core_lid(), "02_core_lid")
    save(lock_bar(), "03_lock_bar_x3")
    save(weld_stinger(), "10_weld_stinger_housing")
    th, lc_x0 = torque_head()
    save(th, "20_torque_head_with_cradle")
    save(torque_handle(lc_x0), "21_torque_handle")
    save(tester(), "30_tester_housing")
    save(wheel_hub(), "40_station_wheel_hub")
    save(terminal_desk(), "41_station_terminal_desk")
    save(coupon_t(), "42_station_T_coupon")
    save(jack_bracket(), "43_station_jack_bracket")
    save(viewer_body(), "50_viewer_body")
    for ipd in IPDS:
        save(lens_plate(ipd), f"51_viewer_lens_plate_IPD{ipd}")
    save(lens_ring(), "52_viewer_lens_ring_x2")
    save(spacer(2.0), "53_viewer_spacer_2mm")
    save(spacer(4.0), "54_viewer_spacer_4mm")
    save(phone_cover(), "55_viewer_phone_cover")
