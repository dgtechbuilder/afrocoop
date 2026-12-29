"""The circular school: a ring of classes on the first floor around an open cafeteria, and its round compound.

The look follows the Rwanda Institute for Conservation Agriculture by MASS Design Group: rammed earth on a stone
base, timber, and a folded terracotta roof. Imigongo panels are the relief art of the same region.

The ring is 36 bays of 10 degrees. Each piece here is ONE bay, modelled where it stands when the bay faces the
front: x runs along the wall, y is up and z is the distance from the middle of the school. The game (src/world.js)
turns copies of it into place, so keep the numbers below the same as the ones there.
"""
import math
import random
from mathutils import Matrix, Vector
from kit import *

F = 3.6                 # first floor
SLAB = 0.35
R_VOID = 8.6            # open middle
R_IN = 14.0             # inner wall of the classes; the gallery is between R_VOID and R_IN
R_OUT = 27.0            # outer wall
CEIL = F + 4.48
R_WALL = 54.0           # compound wall
RAMP = (-6.6, -2.2, 15.0, 33.0)    # x0, x1, z at the top, z at the foot
STAIR = (2.2, 5.8, 15.0, 21.5)
FRONT_Z = 15.0          # the gallery reaches this far over the entrance
DOOR, DOOR_TOP = 1.05, 6.22   # half the width of a class doorway, and its top
HALF = math.radians(5)
hw = lambda z: z * math.tan(HALF)


def valley(r):
    return 8.52 - 0.004 * (r - 8.8)


def ridge(r):
    return 9.15 + 0.075 * (r - 8.8)


def build(B, m, coll, keep, lathe):
    # ------------------------------------------------ helpers
    def poly(b, key, pts, flip=False):
        """One flat face through pts (game axes)."""
        def go(bm):
            vs = [bm.verts.new(P(*p)) for p in pts]
            bm.faces.new(vs[::-1] if flip else vs)
        return b.paint(key, go, fix=False)

    def slab(b, z0, z1, y0, y1, top, side, under):
        a, c = hw(z0), hw(z1)
        poly(b, top, [(-a, y1, z0), (-c, y1, z1), (c, y1, z1), (a, y1, z0)])
        poly(b, under, [(-a, y0, z0), (a, y0, z0), (c, y0, z1), (-c, y0, z1)])
        poly(b, side, [(-a, y0, z0), (-a, y1, z0), (a, y1, z0), (a, y0, z0)])
        poly(b, side, [(-c, y0, z1), (c, y0, z1), (c, y1, z1), (-c, y1, z1)])

    def block(b, key, x0, x1, y0, y1, z0, z1, r=0.0):
        b.box(key, (x1 - x0, y1 - y0, z1 - z0), ((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), r)

    def imi_uv(o, y0, h=0.62):
        """Fit the zigzag to the height of its band."""
        names = [s.material.name for s in o.material_slots]
        uv = o.data.uv_layers.active
        for p in o.data.polygons:
            if names[p.material_index] != "Imigongo":
                continue
            for li in p.loop_indices:
                c = o.data.vertices[o.data.loops[li].vertex_index].co
                a = c.x if abs(p.normal.y) >= abs(p.normal.x) else c.y
                uv.data[li].uv = (a / 1.24, (c.z - y0) / h)

    # ------------------------------------------------ outer wall of a class: stone, earth, timber window, gable
    def outer(name):
        b = B(name)
        w = hw(27.32)
        block(b, "stone", -w, w, 0, 0.95, 26.9, 27.42)
        block(b, "step", -w, w, 0.95, 1.03, 26.9, 27.48)
        block(b, "earth", -w, w, 1.03, 3.25, 26.9, 27.2)
        block(b, "woodDark", -0.72, 0.72, 1.6, 2.75, 27.16, 27.26)
        for i in range(7):
            b.box("plank", (1.26, 0.13, 0.02), (0, 1.71 + i * 0.155, 27.28), 0, rot=Matrix.Rotation(0.6, 4, "X"))
        block(b, "step", -w, w, 3.25, 3.6, 26.8, 27.42)
        # two skins: earth outside, white inside
        for key, z0, z1 in (("earth", 27.0, 27.2), ("white", 26.85, 27.0)):
            block(b, key, -w, w, 3.6, 4.65, z0, z1)
            block(b, key, -w, -1.6, 4.65, 6.75, z0, z1)
            block(b, key, 1.6, w, 4.65, 6.75, z0, z1)
            block(b, key, -w, w, 6.75, 8.1 if key == "white" else valley(27) + 0.02, z0, z1)
        wi = hw(26.85)
        block(b, "plank", -wi, wi, 3.6, 4.5, 26.82, 26.85)            # brown panelling and rail inside
        block(b, "woodDark", -wi, wi, 4.5, 4.58, 26.77, 26.85)
        poly(b, "glass", [(-1.6, 4.65, 27.02), (1.6, 4.65, 27.02), (1.6, 6.75, 27.02), (-1.6, 6.75, 27.02)])
        poly(b, "glass", [(-1.6, 4.65, 27.01), (1.6, 4.65, 27.01), (1.6, 6.75, 27.01), (-1.6, 6.75, 27.01)], True)
        for y in (4.62, 6.78):
            b.box("wood", (3.5, 0.12, 0.56), (0, y, 27.06), 0)
        for x in (-1.66, 1.66):
            b.box("wood", (0.12, 2.1, 0.56), (x, 5.7, 27.06), 0)
        for i in range(8):                                               # sun fins, set at an angle
            b.box("wood", (0.05, 2.1, 0.26), (-1.4 + i * 0.4, 5.7, 27.28), 0, rot=Matrix.Rotation(0.5, 4, "Z"))
        for x in (-0.53, 0.53):
            block(b, "woodDark", x - 0.035, x + 0.035, 4.65, 6.75, 26.88, 26.98)
        block(b, "woodDark", -1.6, 1.6, 5.95, 6.02, 26.88, 26.98)
        # timber gable under the fold of the roof
        g0, g1 = valley(27) - 0.02, ridge(27) - 0.1
        poly(b, "plank", [(-w, g0, 27.1), (w, g0, 27.1), (0, g1, 27.1)])
        for x in (-1.2, -0.6, 0, 0.6, 1.2):
            top = g0 + (g1 - g0) * (1 - abs(x) / w)
            block(b, "woodDark", x - 0.04, x + 0.04, g0, top, 27.1, 27.2)
        return keep(b)
    outer("bayOuter")

    # ------------------------------------------------ inner wall of a class, seen from the gallery
    def inner(name, door):
        b = B(name)
        w0, w1 = hw(13.85) + 0.004, hw(14.15)
        for key, z0, z1, w in (("earth", 13.85, 14.0, w0), ("white", 14.0, 14.15, w1)):
            if door:
                block(b, key, -w, -DOOR, 3.6, DOOR_TOP, z0, z1)
                block(b, key, DOOR, w, 3.6, DOOR_TOP, z0, z1)
                block(b, key, -w, w, DOOR_TOP, 8.1, z0, z1)
            else:
                block(b, key, -w, w, 3.6, 8.1, z0, z1)
        block(b, "imi", -w0, w0, 7.05, 7.67, 13.8, 13.85)
        for y in (7.02, 7.7):
            block(b, "woodDark", -w0, w0, y - 0.03, y + 0.03, 13.77, 13.85)
        for s in ((-1, 1) if door else (0,)):                            # skirting and brown panelling
            x0, x1 = (-w0, w0) if not s else ((-w0, -DOOR - 0.08) if s < 0 else (DOOR + 0.08, w0))
            block(b, "woodDark", x0, x1, 3.6, 3.74, 13.82, 13.85)
            x0, x1 = (-w1, w1) if not s else ((-w1, -DOOR - 0.08) if s < 0 else (DOOR + 0.08, w1))
            block(b, "plank", x0, x1, 3.6, 4.5, 14.15, 14.18)
            block(b, "woodDark", x0, x1, 4.5, 4.58, 14.15, 14.23)
        if door:
            for x in (-DOOR - 0.04, DOOR + 0.04):
                b.box("wood", (0.12, DOOR_TOP - F + 0.05, 0.42), (x, (F + DOOR_TOP + 0.05) / 2, 14.0), 0.02)
            b.box("wood", (2 * DOOR + 0.2, 0.12, 0.42), (0, DOOR_TOP + 0.03, 14.0), 0.02)
            block(b, "brown", -DOOR, DOOR, 3.58, 3.605, 13.8, 14.2)
        else:                                                              # a narrow slot of light
            b.box("woodDark", (0.62, 1.3, 0.06), (0, 5.6, 13.83), 0.015)
            poly(b, "glass", [(-0.22, 5.05, 13.79), (-0.22, 6.15, 13.79), (0.22, 6.15, 13.79), (0.22, 5.05, 13.79)])
        g0, g1, wt = 8.08, ridge(14) - 0.08, w0
        poly(b, "plank", [(-wt, g0, 13.95), (-wt, valley(14), 13.95), (0, g1, 13.95), (wt, valley(14), 13.95), (wt, g0, 13.95)])
        o = keep(b)
        imi_uv(o, 7.05)
    inner("bayInner", False)
    inner("bayDoor", True)

    # the ground floor behind the arcade
    b = B("bayLower")
    w = hw(13.9) + 0.004
    block(b, "stone", -w, w, 0, 0.6, 13.72, 14.1)
    block(b, "earth", -w, w, 0.6, 3.25, 13.85, 14.1)
    block(b, "imi", -w, w, 2.2, 2.82, 13.8, 13.85)
    imi_uv(keep(b), 2.2)

    # ------------------------------------------------ gallery: floor, carved railing
    b = B("gallery")
    slab(b, R_VOID, R_IN + 0.12, F - SLAB, F, "brown", "wood", "plank")
    w = hw(R_VOID + 0.12)
    block(b, "imi", -w, w, 3.72, 4.34, R_VOID + 0.02, R_VOID + 0.1)
    b.box("wood", (2 * w + 0.02, 0.09, 0.2), (0, 4.55, R_VOID + 0.07), 0.02)
    for x in (-w, 0):
        block(b, "woodDark", x - 0.04, x + 0.04, 3.6, 4.52, R_VOID + 0.03, R_VOID + 0.12)
    imi_uv(keep(b), 3.72)

    b = B("frontSlab")   # the gallery reaches out over the entrance to meet the ramp and the stair
    rr = (R_IN + 0.1) / math.cos(HALF)
    arc = [(math.sin(math.radians(a)) * rr, math.cos(math.radians(a)) * rr) for a in (-30, -20, -10, 0, 10, 20, 30)]
    xe = FRONT_Z * math.tan(math.radians(30))
    ring = [(x, z) for x, z in arc] + [(xe, FRONT_Z), (-xe, FRONT_Z)]
    n = len(arc)
    for i in range(n - 1):   # strips between the arc and the straight edge
        (x0, z0), (x1, z1) = arc[i], arc[i + 1]
        e0, e1 = -xe + 2 * xe * i / (n - 1), -xe + 2 * xe * (i + 1) / (n - 1)
        poly(b, "brown", [(x0, F, z0), (e0, F, FRONT_Z), (e1, F, FRONT_Z), (x1, F, z1)])
        poly(b, "plank", [(x0, F - SLAB, z0), (x1, F - SLAB, z1), (e1, F - SLAB, FRONT_Z), (e0, F - SLAB, FRONT_Z)])
    poly(b, "wood", [(-xe, F - SLAB, FRONT_Z), (xe, F - SLAB, FRONT_Z), (xe, F, FRONT_Z), (-xe, F, FRONT_Z)])
    for x0, x1 in ((-xe, RAMP[0] - 0.2), (RAMP[1] + 0.2, STAIR[0] - 0.2), (STAIR[1] + 0.2, xe)):
        block(b, "imi", x0, x1, 3.72, 4.34, 14.86, 14.94)
        b.box("wood", (x1 - x0, 0.09, 0.2), ((x0 + x1) / 2, 4.55, 14.9), 0.02)
    imi_uv(keep(b), 3.72)

    b = B("pier")   # earth column below; timber post that branches up to the roof
    b.box("stone", (0.86, 0.5, 0.86), (0, 0.25, R_VOID + 0.45), 0.05)
    b.box("earth", (0.62, 2.76, 0.62), (0, 1.87, R_VOID + 0.45), 0.06)
    for x, y, r in ((0, 7.0, 0.1),):
        b.rod("wood", (0, F, (R_VOID + 0.25)), (0, y, (R_VOID + 0.25)), r, 8)
        for dx, dz in ((-1.7, -0.9), (1.7, -0.9), (-1.0, 1.7), (1.0, 1.7)):
            b.rod("wood", (0, y - 0.3, (R_VOID + 0.25)), (dx, 8.75, (R_VOID + 0.25) + dz), 0.065, 6)
    keep(b)

    # ------------------------------------------------ walls between classes
    b = B("partition")
    block(b, "white", -0.15, 0.15, F, 8.1, 14.0, 26.95)
    for s in (-1, 1):
        x0, x1 = sorted((s * 0.15, s * 0.18))
        block(b, "plank", x0, x1, F, 4.5, 14.15, 26.85)
        x0, x1 = sorted((s * 0.15, s * 0.23))
        block(b, "woodDark", x0, x1, 4.5, 4.58, 14.15, 26.85)
    keep(b)
    for nm, s in (("endWallR", -1), ("endWallL", 1)):   # beside the entrance: earth outside, white inside
        b = B(nm)
        x0, x1 = sorted((0, s * 0.18))
        block(b, "stone", *sorted((0, s * 0.3)), 0, 0.95, 13.9, 27.4)
        block(b, "earth", x0, x1, 0.95, valley(20) + 0.05, 13.85, 27.2)
        x0, x1 = sorted((0, -s * 0.15))
        block(b, "white", x0, x1, F, 8.1, 14.0, 26.95)
        block(b, "plank", *sorted((-s * 0.15, -s * 0.18)), F, 4.5, 14.15, 26.85)
        block(b, "woodDark", *sorted((-s * 0.15, -s * 0.23)), 4.5, 4.58, 14.15, 26.85)
        block(b, "imi", *sorted((s * 0.18, s * 0.22)), 5.2, 5.82, 14.6, 26.6)
        imi_uv(keep(b), 5.2)

    # ------------------------------------------------ inside the two open classes
    b = B("classFloor")
    a, c = hw(R_IN), hw(R_OUT)
    poly(b, "brown", [(-a, F + 0.002, R_IN), (-c, F + 0.002, R_OUT), (c, F + 0.002, R_OUT), (a, F + 0.002, R_IN)])
    keep(b)
    b = B("ceilingBay")
    poly(b, "ceiling", [(-a, CEIL, R_IN), (a, CEIL, R_IN), (c, CEIL, R_OUT), (-c, CEIL, R_OUT)])
    b.box("wood", (0.2, 0.32, 12.7), (0, CEIL - 0.16, 20.5), 0.02)
    for z in (16.6, 20.5, 24.4):
        b.box("wood", (2 * hw(z), 0.14, 0.12), (0, CEIL - 0.07, z), 0)
    keep(b)
    b = B("boardWall")
    block(b, "white", -3.4, 3.4, F, 7.6, 14.0, 14.62)
    block(b, "plank", -3.4, 3.4, F, 4.4, 14.62, 14.65)
    b.box("woodDark", (7.0, 0.08, 0.66), (0, 7.64, 14.3), 0.015)
    keep(b)
    b = B("shelf")   # low bookshelf for the corners, facing +z
    b.box("woodDark", (2.0, 0.06, 0.42), (0, 1.22, 0), 0.015).box("woodDark", (2.0, 0.06, 0.42), (0, 0.08, 0), 0.01).box("wood", (1.9, 0.04, 0.4), (0, 0.62, 0), 0)
    b.box("wood", (2.0, 1.2, 0.04), (0, 0.62, -0.19), 0)
    for x in (-0.98, 0, 0.98):
        b.box("woodDark", (0.05, 1.18, 0.42), (x, 0.62, 0), 0.01)
    rnd = random.Random(4)
    for y in (0.64, 0.11):
        x = -0.92
        while x < 0.86:
            t, h = 0.05 + rnd.random() * 0.05, 0.3 + rnd.random() * 0.14
            if abs(x + t / 2) > 0.07 and rnd.random() < 0.86:
                b.box(rnd.choice(["book", "red", "yellow", "leaf2", "cream"]), (t, h, 0.26), (x + t / 2, y + h / 2, 0), 0)
            x += t + 0.008
    keep(b)
    b = B("nameBoard")   # hangs over a class door, facing the gallery (-z); the game writes the name on it
    b.box("woodDark", (2.1, 0.66, 0.08), (0, 0, 0), 0.02)
    for x in (-0.8, 0.8):
        b.rod("metal", (x, 0.3, 0), (x, 0.44, 0.1), 0.015, 4)
    keep(b)

    # ------------------------------------------------ the folded roof
    def fold(name, r0, r1):
        b = B(name)
        up = 0.0
        for y, key, flip in ((0.14, "tile", False), (0.0, "plank", True)):
            for s in (-1, 1):
                k = 5
                for i in range(k):
                    za, zb = r0 + (r1 - r0) * i / k, r0 + (r1 - r0) * (i + 1) / k
                    pts = [(s * hw(za), valley(za) + y, za), (s * hw(zb), valley(zb) + y, zb), (0, ridge(zb) + y, zb), (0, ridge(za) + y, za)]
                    poly(b, key, pts, flip != (s > 0))
        for z, d in ((r0, -1), (r1, 1)):                                   # fascia along the zigzag edge
            for s in (-1, 1):
                q = [(s * hw(z), valley(z) - 0.12, z), (0, ridge(z) - 0.12, z), (0, ridge(z) + 0.17, z), (s * hw(z), valley(z) + 0.17, z)]
                poly(b, "wood", q, (s * d) < 0)
                poly(b, "wood", q, (s * d) > 0)
        for r_, x in ((ridge, 0.0),):                                      # ridge tiles and the timber under the ridge
            b.rod("tile", (x, r_(r0) + 0.13, r0), (x, r_(r1) + 0.13, r1), 0.11, 6)
            b.rod("woodDark", (x, r_(r0) - 0.1, r0 + 0.05), (x, r_(r1) - 0.1, r1 - 0.05), 0.09, 4)
        o = keep(b)
        # tiles run down each slope, so lay the texture along the fold
        uv = o.data.uv_layers.active
        for p in o.data.polygons:
            for li in p.loop_indices:
                c_ = o.data.vertices[o.data.loops[li].vertex_index].co
                uv.data[li].uv = (-c_.y / 2, abs(c_.x) / 2)
    fold("roofFold", R_VOID - 1.7, 29.6)
    fold("roofFoldFront", R_VOID - 1.7, 20.2)
    b = B("frontPost")
    b.box("stone", (0.95, 0.6, 0.95), (0, 0.3, 0), 0.05).box("earth", (0.66, 5.6, 0.66), (0, 3.3, 0), 0.07)
    for dx, dz in ((-1.3, -1.0), (1.3, -1.0), (-1.3, 1.2), (1.3, 1.2)):
        b.rod("wood", (0, 5.9, 0), (dx, 8.75, dz), 0.08, 6)
    keep(b)

    # ------------------------------------------------ the ramp and the stair
    def wedge(b, key, x0, x1, pts):
        """Prism across x with a side outline of (z, y) points, anticlockwise seen from +x."""
        def go(bm):
            a = [bm.verts.new(P(x0, y, z)) for z, y in pts]
            c = [bm.verts.new(P(x1, y, z)) for z, y in pts]
            bm.faces.new(a)
            bm.faces.new(c[::-1])
            for i in range(len(pts)):
                j = (i + 1) % len(pts)
                bm.faces.new((a[i], c[i], c[j], a[j]))
        b.paint(key, go)

    def flight(name, x0, x1, zt, zf, steps):
        b = B(name)
        if steps:
            for i in range(steps):
                y = F * (steps - i) / steps
                z0 = zt + (zf - zt) * i / steps
                block(b, "stone", x0, x1, 0 if i > steps - 3 else y - 0.6, y - 0.05, z0, z0 + (zf - zt) / steps)
                b.box("brown", (x1 - x0, 0.06, (zf - zt) / steps + 0.03), ((x0 + x1) / 2, y - 0.03, z0 + (zf - zt) / steps / 2 + 0.01), 0)
        else:
            wedge(b, "brown", x0, x1, [(zt, F - 0.12), (zt, F), (zf, 0.004), (zf, -0.12)])
            for i in range(1, 24):                                         # grip strips
                t = i / 24
                b.box("wood", (x1 - x0 - 0.3, 0.02, 0.07), ((x0 + x1) / 2, F * (1 - t) + 0.008, zt + (zf - zt) * t), 0, rot=Matrix.Rotation(-math.atan2(F, zf - zt), 4, "X"))
        for x, s in ((x0, -1), (x1, 1)):
            a, c = sorted((x, x + s * 0.24))
            wedge(b, "earth", a, c, [(zt, 0), (zt, F + 0.85), (zf, 0.85), (zf + 0.25, 0.85), (zf + 0.25, 0)])
            wedge(b, "wood", a - 0.03, c + 0.03, [(zt, F + 0.85), (zt, F + 0.94), (zf, 0.94), (zf + 0.29, 0.94), (zf + 0.29, 0.85), (zf, 0.85)])
            wedge(b, "stone", a - 0.04, c + 0.04, [(zt, 0), (zt, 0.5), (zf + 0.3, 0.5), (zf + 0.3, 0)])
        block(b, "earth", x0, x1, 0, F - SLAB, zt - 0.1, zt + 0.05)
        keep(b)
    flight("ramp", *RAMP, 0)
    flight("stair", *STAIR, 18)

    b = B("planter")
    b.box("stone", (2.0, 0.7, 5.6), (0, 0.35, 0), 0.05).box("woodDark", (1.8, 0.05, 5.4), (0, 0.69, 0), 0)
    keep(b)

    # ------------------------------------------------ cafeteria
    b = B("cafeFloor")
    k = 36
    rr = (R_IN - 0.05) / math.cos(HALF)
    pts = [(math.sin(i / k * TAU) * rr, 0.02, math.cos(i / k * TAU) * rr) for i in range(k)]
    poly(b, "brown", pts)
    poly(b, "brown", [(-2.0, 0.021, 13.5), (-2.0, 0.021, 36), (2.0, 0.021, 36), (2.0, 0.021, 13.5)])
    keep(b)
    b = B("detention")   # a big round mat in the very middle, under the open sky
    for r, y, key in ((3.5, 0.028, "wood"), (3.3, 0.034, "cream"), (2.9, 0.04, "red"), (2.05, 0.046, "cream"), (1.9, 0.052, "red")):
        poly(b, key, [(math.sin(i / 40 * TAU) * r, y, math.cos(i / 40 * TAU) * r) for i in range(40)])
    for i in range(20):
        a0 = i / 20 * TAU
        poly(b, "woodDark", [(math.sin(a0 + d) * r, 0.048, math.cos(a0 + d) * r) for d, r in ((-0.09, 2.15), (0, 2.8), (0.09, 2.15))])
    keep(b)
    b = B("sitMat")   # each copy takes its own colour
    poly(b, "mat", [(-1.25, 0.034, -0.8), (-1.25, 0.034, 0.8), (1.25, 0.034, 0.8), (1.25, 0.034, -0.8)])
    o = keep(b)
    for p in o.data.polygons:
        for li in p.loop_indices:
            c_ = o.data.vertices[o.data.loops[li].vertex_index].co
            o.data.uv_layers.active.data[li].uv = (c_.x / 2.5 + 0.5, c_.y / 1.6 + 0.5)
    b = B("lowTable")
    b.box("wood", (1.7, 0.07, 0.62), (0, 0.36, 0), 0.02)
    for x in (-0.68, 0.68):
        b.box("woodDark", (0.08, 0.33, 0.5), (x, 0.165, 0), 0.012)
    for x, key in ((-0.5, "red"), (0.05, "yellow"), (0.55, "leaf2")):     # plates of food
        b.paint("white", lambda bm: lathe([(0, 0.07), (0.012, 0.12), (0.03, 0.135), (0.018, 0.1)], 10)(bm, (x, 0.395, 0.04)))
        b.paint(key, lambda bm: ellipsoid(bm, (x, 0.42, 0.04), (0.085, 0.035, 0.085), 8, 4))
    keep(b)
    b = B("kitchen")   # serving counter and hatch against the back wall, facing the middle (-z)
    b.box("woodDark", (6.0, 1.7, 0.1), (0, 1.95, 13.52), 0.02)
    block(b, "ink", -2.9, 2.9, 1.15, 2.72, 13.44, 13.47)
    for x in (-3.0, 0, 3.0):
        b.box("wood", (0.14, 2.1, 0.3), (x, 1.75, 13.4), 0.02)
    b.box("wood", (6.4, 0.14, 0.9), (0, 2.86, 13.1), 0.02, rot=None)
    b.box("stone", (6.2, 0.9, 0.7), (0, 0.45, 12.9), 0.04).box("wood", (6.5, 0.08, 0.95), (0, 0.95, 12.85), 0.025)
    for x, r, h in ((-2.2, 0.3, 0.36), (-1.35, 0.24, 0.3), (1.2, 0.32, 0.4)):
        b.paint("metal", lambda bm: lathe([(0, r * 0.85), (0.03, r), (h, r), (h + 0.02, r * 1.07), (h + 0.05, r * 1.05), (h + 0.12, r * 0.4), (h + 0.17, 0.03)], 12)(bm, (x, 0.99, 12.9)))
    for i in range(5):
        b.paint("white", lambda bm: lathe([(0, 0.08), (0.02, 0.14), (0.04, 0.15)], 10)(bm, (0.15, 0.99 + i * 0.035, 12.8)))
    for x in (2.1, 2.35, 2.6, 2.2, 2.47):
        b.paint("mango", lambda bm: ellipsoid(bm, (x, 1.07, 12.75 + 0.1 * ((x * 10) % 2)), (0.1, 0.08, 0.09), 8, 5))
    keep(b)

    # ------------------------------------------------ compound
    b = B("yardWall")
    w = hw(54.1)
    block(b, "stone", -w, w, 0, 0.55, 53.8, 54.25)
    block(b, "earth", -w, w, 0.55, 1.95, 53.88, 54.17)
    block(b, "wood", -w, w, 1.95, 2.06, 53.76, 54.28)
    b.box("earth", (0.5, 2.2, 0.55), (w, 1.1, 54.02), 0.05)
    keep(b)
    b = B("gateWall")
    for s in (-1, 1):
        x0, x1 = sorted((s * 3.1, s * 9.45))
        block(b, "stone", x0, x1, 0, 0.55, 53.1, 53.55)
        block(b, "earth", x0, x1, 0.55, 1.95, 53.18, 53.47)
        block(b, "wood", x0, x1, 1.95, 2.06, 53.06, 53.59)
    keep(b)

    def rect(b, key, x, z, sx, sz, y):
        poly(b, key, [(x - sx / 2, y, z - sz / 2), (x - sx / 2, y, z + sz / 2), (x + sx / 2, y, z + sz / 2), (x + sx / 2, y, z - sz / 2)])

    def ringline(b, key, x, z, r, y, t=0.1, n=24, a0=0.0, a1=TAU):
        for i in range(n):
            p, q = a0 + (a1 - a0) * i / n, a0 + (a1 - a0) * (i + 1) / n
            poly(b, key, [(x + math.sin(p) * r, y, z + math.cos(p) * r), (x + math.sin(p) * (r + t), y, z + math.cos(p) * (r + t)),
                          (x + math.sin(q) * (r + t), y, z + math.cos(q) * (r + t)), (x + math.sin(q) * r, y, z + math.cos(q) * r)])

    b = B("pitch")   # small football field, 26 x 14, long side across x
    rect(b, "grass", 0, 0, 27.4, 15.2, 0.012)
    for i in range(0, 13, 2):
        rect(b, "grass2", -12 + i * 2, 0, 2, 14, 0.018)
    for x, z, sx, sz in ((0, 7, 26, .1), (0, -7, 26, .1), (13, 0, .1, 14), (-13, 0, .1, 14), (0, 0, .1, 14), (10.4, 3.4, 5.2, .1), (10.4, -3.4, 5.2, .1), (-10.4, 3.4, 5.2, .1), (-10.4, -3.4, 5.2, .1), (7.8, 0, .1, 6.8), (-7.8, 0, .1, 6.8)):
        rect(b, "white", x, z, sx, sz, 0.026)
    ringline(b, "white", 0, 0, 2.2, 0.026)
    keep(b)
    b = B("court")   # netball and basketball court, 18 x 10
    rect(b, "clay", 0, 0, 19.4, 11.4, 0.012)
    rect(b, "red", 0, 0, 18, 10, 0.018)
    for x, z, sx, sz in ((0, 5, 18, .1), (0, -5, 18, .1), (9, 0, .1, 10), (-9, 0, .1, 10), (0, 0, .1, 10)):
        rect(b, "white", x, z, sx, sz, 0.026)
    ringline(b, "white", 0, 0, 1.6, 0.026)
    for s in (-1, 1):
        ringline(b, "white", s * 9, 0, 3.6, 0.026, 0.1, 14, 0 if s < 0 else math.pi, math.pi if s < 0 else TAU)
    keep(b)
    b = B("parking")   # 7 bays, cars nose towards -z
    rect(b, "tarmac", 0, 0, 20.4, 11.5, 0.012)
    for i in range(8):
        rect(b, "white", -9.45 + i * 2.7, -2.6, 0.1, 5.2, 0.02)
    keep(b)
    b = B("assembly")   # paved circle where classes line up around the flag
    for r, y, key in ((8.2, 0.012, "step"), (7.8, 0.018, "clay"), (2.4, 0.024, "step")):
        poly(b, key, [(math.sin(i / 40 * TAU) * r, y, math.cos(i / 40 * TAU) * r) for i in range(40)])
    for r in (3.6, 4.8, 6.0, 7.2):
        ringline(b, "white", 0, 0, r, 0.026, 0.07, 30, math.radians(50), math.radians(310))
    keep(b)
    b = B("podium")
    b.box("stone", (3.4, 0.4, 1.8), (0, 0.2, 0), 0.04).box("wood", (3.2, 0.06, 1.6), (0, 0.42, 0), 0.01).box("stone", (1.2, 0.2, 0.5), (0, 0.1, 1.1), 0.03)
    b.box("wood", (0.6, 0.95, 0.4), (0.8, 0.92, 0.2), 0.03).box("woodDark", (0.7, 0.05, 0.5), (0.8, 1.42, 0.2), 0.015)
    keep(b)
    b = B("ringPath")
    for i in range(36):
        a0, a1 = math.radians(i * 10), math.radians(i * 10 + 10)
        poly(b, "path", [(math.sin(p) * r, 0.006, math.cos(p) * r) for p, r in ((a0, 27.3), (a0, 32.4), (a1, 32.4), (a1, 27.3))])
    rect(b, "path", 0, 43, 6.4, 21.5, 0.009)
    keep(b)

    b = B("goal")   # faces +x
    for z in (-1.6, 1.6):
        b.rod("white", (0, 0, z), (0, 1.9, z), 0.05).rod("white", (0, 1.9, z), (-0.9, 0, z), 0.025, 4)
    b.rod("white", (0, 1.9, -1.65), (0, 1.9, 1.65), 0.05)
    for i in range(7):
        z = -1.5 + i * 0.5
        b.rod("white", (0, 1.9, z), (-0.9, 0, z), 0.008, 3)
    for t in (0.25, 0.5, 0.75):
        b.rod("white", (-0.9 * t, 1.9 * (1 - t), -1.6), (-0.9 * t, 1.9 * (1 - t), 1.6), 0.008, 3)
    keep(b)
    b = B("hoop")   # faces +x
    b.rod("woodDark", (-0.5, 0, 0), (-0.5, 2.9, 0), 0.07, 8).rod("woodDark", (-0.5, 2.6, 0), (0, 2.75, 0), 0.04)
    b.box("white", (0.05, 0.8, 1.2), (0, 2.85, 0), 0.01).box("red", (0.02, 0.3, 0.42), (0.03, 2.72, 0), 0)
    b.paint("mango", lambda bm: grid(bm, lambda u, v: P(0.28 + math.cos(u * TAU) * (0.23 + 0.02 * math.cos(v * TAU)), 2.58 + 0.02 * math.sin(v * TAU), math.sin(u * TAU) * (0.23 + 0.02 * math.cos(v * TAU))), 12, 3))
    keep(b)
    b = B("swings")
    for x in (-2.4, 2.4):
        b.rod("wood", (x, 0, -0.9), (x * 0.96, 2.5, 0), 0.07).rod("wood", (x, 0, 0.9), (x * 0.96, 2.5, 0), 0.07)
    b.rod("wood", (-2.5, 2.5, 0), (2.5, 2.5, 0), 0.075, 8)
    for x, key in ((-1.5, "red"), (0, "yellow"), (1.5, "book")):
        for d in (-0.22, 0.22):
            b.rod("metal", (x + d, 2.5, 0), (x + d, 0.5, 0), 0.012, 4)
        b.paint(key, lambda bm: grid(bm, lambda u, v: P(x + math.cos(u * TAU) * (0.24 + 0.08 * math.cos(v * TAU)), 0.46 + 0.08 * math.sin(v * TAU), math.sin(u * TAU) * (0.24 + 0.08 * math.cos(v * TAU))), 12, 5))
    keep(b)

    # ------------------------------------------------ vehicles, nose towards -z. "CarPaint" takes each car's colour.
    def wheels(b, xs, zs, r):
        for x in xs:
            for z in zs:
                s = 1 if x > 0 else -1
                b.rod("tyre", (x - s * 0.1, r, z), (x + s * 0.1, r, z), r, 12)
                b.rod("cream", (x + s * 0.1, r, z), (x + s * 0.115, r, z), r * 0.5, 8)

    b = B("car")
    b.box("carPaint", (1.7, 0.62, 3.9), (0, 0.66, 0), 0.16, 2)
    b.box("carPaint", (1.46, 0.6, 2.0), (0, 1.2, 0.25), 0.2, 2)
    b.box("window", (1.5, 0.36, 1.5), (0, 1.2, 0.25), 0.05).box("window", (1.2, 0.36, 2.06), (0, 1.2, 0.25), 0.05)
    b.box("metal", (1.74, 0.14, 0.16), (0, 0.46, -1.93), 0.04).box("metal", (1.74, 0.14, 0.16), (0, 0.46, 1.93), 0.04)
    for x in (-0.6, 0.6):
        b.paint("cream", lambda bm: ellipsoid(bm, (x, 0.74, -1.93), (0.15, 0.13, 0.07), 10, 5))
        b.paint("red", lambda bm: ellipsoid(bm, (x, 0.74, 1.93), (0.14, 0.1, 0.05), 8, 4))
    wheels(b, (-0.8, 0.8), (-1.2, 1.25), 0.34)
    keep(b)
    b = B("bus")   # the school bus
    b.box("yellow", (2.2, 1.75, 6.4), (0, 1.45, 0), 0.22, 2).box("yellow", (2.0, 0.75, 1.0), (0, 0.95, -3.4), 0.18, 2)
    b.box("white", (2.05, 0.12, 6.0), (0, 2.34, 0), 0.05)
    b.box("window", (2.24, 0.6, 4.9), (0, 1.86, 0.45), 0.04).box("window", (1.8, 0.7, 0.1), (0, 1.8, -3.19), 0.03)
    for i in range(6):
        b.box("yellow", (2.26, 0.62, 0.1), (0, 1.86, -1.9 + i * 0.94), 0)
    for s in (-1, 1):
        b.box("imi", (0.03, 0.4, 6.0), (s * 1.11, 1.16, 0.1), 0)
        b.paint("cream", lambda bm: ellipsoid(bm, (s * 0.7, 0.95, -3.9), (0.16, 0.16, 0.06), 10, 5))
    b.box("metal", (2.1, 0.16, 0.14), (0, 0.6, -3.93), 0.04).box("metal", (2.2, 0.16, 0.14), (0, 0.6, 3.23), 0.04)
    wheels(b, (-1.0, 1.0), (-2.5, 2.1), 0.45)
    imi_uv(keep(b), 0.96, 0.4)

    # ------------------------------------------------ planting
    b = B("shrub")
    b.paint("leaf", lambda bm: lumpy(bm, (0, 0.3, 0), 0.5, 0.3, 1.6, 2, (1, 0.8, 1)))
    b.paint("leaf2", lambda bm: lumpy(bm, (0.35, 0.22, 0.25), 0.34, 0.3, 1.9, 1, (1, 0.85, 1)))
    keep(b)
    b = B("papyrus")

    def reeds(bm):
        rnd = random.Random(6)
        for i in range(8):
            a, t, h = i * 2.4, 0.15 + 0.35 * rnd.random(), 1.1 + 0.6 * rnd.random()
            top = (math.cos(a) * t * 1.7, h, math.sin(a) * t * 1.7)
            rod(bm, (math.cos(a) * t * 0.4, 0, math.sin(a) * t * 0.4), top, 0.018, 3)
            for k in range(4):
                q = k / 4 * TAU + a
                rod(bm, top, (top[0] + math.cos(q) * 0.24, h + 0.07, top[2] + math.sin(q) * 0.24), 0.012, 3)
    b.paint("leaf2", reeds)
    keep(b)
    b = B("bed")   # vegetable bed
    b.box("earth", (5.0, 0.22, 1.2), (0, 0.11, 0), 0.05)
    for i in range(9):
        b.paint("leaf2" if i % 2 else "leaf", lambda bm: lumpy(bm, (-2.2 + i * 0.55, 0.3, 0.12 * (-1) ** i), 0.25, 0.4, 3, 1, (1, 0.8, 1)))
    keep(b)
    b = B("acacia")   # flat-topped thorn tree
    b.paint("bark", lambda bm: (tube(bm, [(0, -0.05, 0), (0.12, 1.2, 0), (0.05, 2.3, 0.1)], [0.3, 0.2, 0.17], 7, False),
                                 [tube(bm, [(0.05, 2.2, 0.1), (math.cos(a) * 0.9, 3.1, math.sin(a) * 0.9), (math.cos(a) * 1.7, 3.8, math.sin(a) * 1.7)], [0.14, 0.09, 0.05], 5, False) for a in (0.4, 2.3, 4.4)]))
    for x, y, z, r, key in ((0.2, 4.1, 0, 2.1, "leaf"), (1.5, 3.85, 0.8, 1.3, "leaf2"), (-1.4, 3.9, 0.7, 1.4, "leaf2"), (0, 3.8, -1.5, 1.35, "leaf")):
        b.paint(key, lambda bm: lumpy(bm, (x, y, z), r, 0.18, 0.9, 2, (1, 0.27, 1)))
    keep(b)
