"""Umoja Day School: the building shell, furniture, yard and throwable items, modelled in Blender.

    python art/blender/school.py            # needs `pip install bpy`

Writes assets/models/school.glb. The shell is modelled in place, in the game's own metres
(see ROOMS and HALL in src/world.js). Props sit at the origin and the game places them.
"""
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import bmesh
from mathutils import Vector, Matrix, noise
from kit import *

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
TEX = os.path.join(HERE, "textures")
WALL_H = 4.48  # ceiling height
EAVE, RIDGE = 4.57, 7.55   # roof height along the front and back edges
T = 0.15
END = 16      # x of the two end walls
BACK = -13.2  # z of the back wall
WINDOWS_BACK = [-13.2, -8.7, -4.2, 4.2, 8.7, 13.2]
WINDOWS_FRONT = [-12.9, -7.7, 7.7, 12.9]
PILLARS = [-15.6, -12.8, -10, -6, -2, 2, 6, 10, 12.8, 15.6]
CANOPY_Y = 3.3
GAPS = [(-9.2, -6.8), (-1, 1), (6.8, 9.2)]


def mats():
    tex = lambda n: os.path.join(TEX, n + ".png")
    M = material
    return {
        "wood": M("Wood", "#b7793f", 0.62), "woodDark": M("WoodDark", "#7b4a25", 0.65), "metal": M("Metal", "#3a3f44", 0.45, 0.5),
        "cream": M("Cream", "#f4e7c4", 0.85), "blue": M("Blue", "#3f8fc9", 0.8), "navy": M("Navy", "#1f4f7a", 0.6),
        "white": M("Paint", "#fafafa", 0.6), "glass": M("Glass", "#bfe6ff", 0.15, emit=0.5), "tube": M("Tube", "#ffffff", 0.3, emit=2.0),
        "leaf": M("Leaf", "#3f7d2c", 0.8), "leaf2": M("Leaf2", "#5a9a35", 0.8), "bark": M("Bark", "#6b4428", 0.9), "rust": M("Rust", "#8a4b2a", 0.6, 0.35),
        "wall": M("Wall", image=tex("wall"), rough=0.88), "roof": M("Roof", "#b4714f", 0.5, 0.45, double=True), "step": M("Concrete", "#b9a88f", 0.92),
        "mango": M("Mango", "#f0a02c", 0.45), "paper": M("Paper", "#ffffff", 0.9), "chalk": M("Chalk", "#fffdf0", 1.0), "felt": M("Felt", "#39404a", 0.95),
        "book": M("BookCover", "#2e86de", 0.6), "yellow": M("Yellow", "#e1b12c", 0.5), "ink": M("Ink", "#2b4f8f", 0.7), "red": M("Red", "#c0392b", 0.55),
        "ceiling": M("Ceiling", "#fbf7ee", 0.9, emit=0.15),
    }


class Builder:
    """Collects rounded boxes, tubes and grids into one object with several materials."""

    def __init__(self, name, m, coll):
        self.name, self.m, self.coll = name, m, coll
        self.bm = bmesh.new()
        self.slots = []

    def slot(self, key):
        if key not in self.slots:
            self.slots.append(key)
        return self.slots.index(key)

    def box(self, key, size, c, r=0.015, seg=1, ry=0.0, rot=None):
        rbox(self.bm, size, c, r, seg, ry, self.slot(key), rot)
        return self

    def paint(self, key, fn, fix=True):
        before = set(self.bm.faces)
        fn(self.bm)
        i = self.slot(key)
        new = [f for f in self.bm.faces if f not in before]
        for f in new:
            f.material_index = i
        if fix:
            bmesh.ops.recalc_face_normals(self.bm, faces=new)
        return self

    def rod(self, key, a, b, r, seg=6):
        return self.paint(key, lambda bm: rod(bm, a, b, r, seg))

    def done(self, uv=0.5, flat=False):
        o = obj_from_bm(self.name, self.bm, [self.m[k] for k in self.slots], not flat, self.coll)
        if uv:
            box_uv(o, uv)
        if not flat:   # crisp flat faces with soft rounded edges
            mod = o.modifiers.new("wn", "WEIGHTED_NORMAL")
            mod.keep_sharp = True
            apply_mods(o)
        return o


def lathe(prof, seg=16):
    n = len(prof) - 1

    def go(bm, at=(0, 0, 0)):
        grid(bm, lambda u, v: P(at[0] + math.sin(u * TAU) * prof[round(v * n)][1], at[1] + prof[round(v * n)][0], at[2] + math.cos(u * TAU) * prof[round(v * n)][1]),
             seg, n, cap0=True, cap1=True)
    return go


def build(coll):
    m = mats()
    out = {}
    B = lambda n: Builder(n, m, coll)

    def keep(b, **k):
        out[b.name] = b.done(**k)
        return out[b.name]

    # ------------------------------------------------ desk and bench (one piece, as in many old schools)
    b = B("desk")
    b.box("wood", (0.56, 0.05, 1.38), (0, 0.745, 0), 0.02)
    b.box("woodDark", (0.035, 0.32, 1.24), (-0.235, 0.555, 0), 0.012)
    b.box("woodDark", (0.42, 0.02, 1.22), (0, 0.565, 0), 0.008)       # book shelf under the top
    b.box("woodDark", (0.03, 0.014, 0.9), (-0.215, 0.776, 0), 0.006)  # pencil groove
    for z in (-0.61, 0.61):
        for x in (-0.21, 0.2):
            b.rod("metal", (x, 0.02, z), (x, 0.70, z), 0.02)
        b.rod("metal", (-0.21, 0.07, z), (0.62, 0.07, z), 0.018)
        b.rod("metal", (0.62, 0.05, z), (0.62, 0.40, z), 0.02)
        b.rod("metal", (-0.21, 0.70, z), (0.2, 0.70, z), 0.016)
    b.box("wood", (0.33, 0.045, 1.38), (0.62, 0.425, 0), 0.018)
    for z in (-0.34, 0.34):   # ink wells
        b.paint("ink", lambda bm: lathe([(0, 0.022), (0.008, 0.026), (0.012, 0.02), (0.006, 0.014)], 10)(bm, (-0.2, 0.77, z + 0.17)))
    keep(b)

    b = B("book")
    b.box("book", (0.2, 0.006, 0.28), (0, 0.003, 0), 0.002).box("book", (0.2, 0.006, 0.28), (0, 0.029, 0), 0.002)
    b.box("paper", (0.186, 0.02, 0.268), (0.003, 0.016, 0), 0.002).box("book", (0.01, 0.032, 0.28), (-0.099, 0.016, 0), 0.004)
    b.box("paper", (0.09, 0.002, 0.07), (0.02, 0.0325, -0.05), 0)
    keep(b)

    # ------------------------------------------------ teacher's desk
    b = B("teacherDesk")
    b.box("woodDark", (0.94, 0.06, 1.74), (0, 0.81, 0), 0.025)
    b.box("wood", (0.8, 0.66, 0.46), (0, 0.43, -0.58), 0.02).box("wood", (0.8, 0.66, 0.46), (0, 0.43, 0.58), 0.02)
    b.box("wood", (0.04, 0.56, 0.8), (0.33, 0.48, 0), 0.01)
    for z in (-0.58, 0.58):
        for i in range(3):
            b.box("woodDark", (0.03, 0.18, 0.4), (-0.4, 0.21 + i * 0.205, z), 0.012)
            b.paint("yellow", lambda bm: ellipsoid(bm, (-0.425, 0.21 + i * 0.205, z), (0.02, 0.018, 0.018), 8, 4))
        for x in (-0.34, 0.34):
            b.box("woodDark", (0.07, 0.11, 0.07), (x, 0.055, z - 0.17), 0.015).box("woodDark", (0.07, 0.11, 0.07), (x, 0.055, z + 0.17), 0.015)
    # register, books and a tin of flowers
    b.box("red", (0.3, 0.035, 0.22), (0, 0.86, 0.32), 0.008, ry=0.15).box("book", (0.21, 0.04, 0.29), (0.05, 0.862, -0.1), 0.008, ry=-0.1)
    b.box("yellow", (0.19, 0.035, 0.26), (0.04, 0.9, -0.1), 0.008, ry=0.12)
    b.paint("yellow", lambda bm: lathe([(0, 0.055), (0.005, 0.062), (0.15, 0.062), (0.155, 0.066), (0.165, 0.066), (0.168, 0.058), (0.13, 0.054)], 16)(bm, (0, 0.84, -0.6)))

    def leaves(bm):
        rnd = random.Random(3)
        for i in range(11):
            a, t = i * 2.4, 0.25 + 0.5 * rnd.random()
            d = Vector((math.cos(a) * t, 1, math.sin(a) * t)).normalized()
            q = Vector((0, 0.98, -0.6)) + d * 0.1
            e = q + d * (0.09 + 0.05 * rnd.random())
            tube(bm, [tuple(q), tuple(q.lerp(e, 0.5)), tuple(e)], [0.012, 0.03, 0.01], 4, False)
    b.paint("leaf2", leaves)

    def petals(bm):
        for i in range(4):
            a = i * 1.7
            ellipsoid(bm, (math.cos(a) * 0.07, 1.2 + 0.02 * (i % 2), -0.6 + math.sin(a) * 0.07), (0.034, 0.024, 0.034), 8, 4)
    b.paint("red", petals)
    keep(b)

    # ------------------------------------------------ cupboard
    b = B("cupboard")
    b.box("woodDark", (0.5, 1.9, 1.4), (0, 1.05, 0), 0.025).box("woodDark", (0.54, 0.05, 1.46), (0, 2.0, 0), 0.018)
    for z in (-0.335, 0.335):
        b.box("wood", (0.03, 1.72, 0.63), (-0.25, 1.06, z), 0.012)
        for y, h in ((1.5, 0.66), (0.66, 0.74)):
            b.box("woodDark", (0.02, h, 0.46), (-0.262, y, z), 0.01)
        b.paint("yellow", lambda bm: ellipsoid(bm, (-0.285, 1.08, z * 0.18), (0.02, 0.02, 0.02), 8, 4))
        for x in (-0.18, 0.18):
            b.box("woodDark", (0.07, 0.12, 0.07), (x, 0.05, z * 1.85), 0.015)
    # boxes and a globe stored on top
    b.box("cream", (0.3, 0.2, 0.4), (0.02, 2.13, -0.4), 0.015, ry=0.2)
    b.paint("book", lambda bm: ellipsoid(bm, (0.02, 2.24, 0.32), (0.15, 0.15, 0.15), 14, 9))
    b.paint("yellow", lambda bm: lathe([(0, 0.1), (0.02, 0.1), (0.035, 0.03), (0.08, 0.025)], 14)(bm, (0.02, 2.025, 0.32)))
    keep(b)

    # ------------------------------------------------ louvred window with burglar bars, facing +z
    for nm, w in (("windowWide", 2.2), ("windowNarrow", 1.8)):
        b = B(nm)
        for y in (-0.65, 0.65):
            b.box("navy", (w + 0.2, 0.1, 0.12), (0, y, 0.03), 0.02)
        for x in (-w / 2 - 0.05, w / 2 + 0.05, 0):
            b.box("navy", (0.1 if x else 0.06, 1.3, 0.11), (x, 0, 0.03), 0.018)
        b.box("cream", (w + 0.36, 0.06, 0.2), (0, -0.72, 0.07), 0.02)     # sill
        b.box("glass", (w, 1.22, 0.01), (0, 0, 0.0), 0)
        for i in range(7):
            b.box("white", (w, 0.13, 0.014), (0, -0.51 + i * 0.17, 0.035), 0, rot=Matrix.Rotation(0.6, 4, "X"))
        for i in range(7):
            x = -w / 2 + w * (i + 0.5) / 7
            b.rod("metal", (x, -0.6, 0.1), (x, 0.6, 0.1), 0.012, 4)
        for y in (-0.3, 0.3):
            b.rod("metal", (-w / 2, y, 0.1), (w / 2, y, 0.1), 0.012, 4)
        keep(b)

    # ------------------------------------------------ ceiling fan: fixed rod and spinning blades
    b = B("fanRod")
    b.rod("metal", (0, 0.98, 0), (0, -0.16, 0), 0.02)
    b.paint("white", lambda bm: lathe([(0.92, 0.03), (0.93, 0.08), (1.0, 0.09)], 14)(bm))
    keep(b)
    b = B("fanBlades")
    b.paint("white", lambda bm: lathe([(-0.07, 0.03), (-0.065, 0.09), (-0.03, 0.13), (0.03, 0.13), (0.06, 0.08), (0.075, 0.03)], 18)(bm))
    for i in range(3):
        a = i * TAU / 3
        c, s = math.cos(a), math.sin(a)
        r = Matrix.Rotation(-a, 4, "Z") @ Matrix.Rotation(0.2, 4, "X")
        b.box("metal", (0.16, 0.012, 0.05), (c * 0.19, 0, s * 0.19), 0.004, rot=r)
        b.box("white", (0.72, 0.014, 0.15), (c * 0.6, 0, s * 0.6), 0.006, rot=r)
    keep(b)

    b = B("tubeLight")
    b.box("white", (1.3, 0.05, 0.12), (0, 0.03, 0), 0.015).rod("tube", (-0.56, -0.02, 0), (0.56, -0.02, 0), 0.022)
    for x in (-0.5, 0.5):
        b.rod("metal", (x, 0.04, 0), (x, 0.95, 0), 0.006, 4)
    keep(b)

    # ------------------------------------------------ chalkboard surround with ledge (board picture is added by the game)
    b = B("boardFrame")
    for y in (-1.2, 1.2):
        b.box("woodDark", (6.2, 0.11, 0.09), (0, y, 0.03), 0.02)
    for x in (-3.05, 3.05):
        b.box("woodDark", (0.11, 2.5, 0.09), (x, 0, 0.03), 0.02)
    b.box("woodDark", (6.0, 0.035, 0.17), (0, -1.15, 0.1), 0.012).box("woodDark", (6.0, 0.05, 0.02), (0, -1.125, 0.18), 0.008)
    b.box("woodDark", (6.0, 2.3, 0.02), (0, 0, -0.01), 0)
    keep(b)

    b = B("posterFrame")   # paper with curled corners is textured by the game; these are the drawing pins
    for x in (-0.33, 0.33):
        b.paint("red", lambda bm: ellipsoid(bm, (x, 0.45, 0.012), (0.016, 0.016, 0.012), 8, 4))
    keep(b)

    # ------------------------------------------------ door leaf, hinged at x=0 and opening along +z
    b = B("door")
    b.box("navy", (0.06, 2.12, 0.84), (0, 1.08, 0.46), 0.015)
    for x in (-0.034, 0.034):
        for y, h in ((1.62, 0.8), (0.62, 0.86)):
            b.box("blue", (0.018, h, 0.6), (x, y, 0.46), 0.008)
        b.paint("yellow", lambda bm: ellipsoid(bm, (x * 1.9, 1.05, 0.8), (0.028, 0.028, 0.028), 8, 6))
    for y in (0.3, 1.85):
        b.rod("metal", (0, y, 0.03), (0, y + 0.12, 0.03), 0.022)
    keep(b)

    # ------------------------------------------------ benches, bell, sign posts, flagpole, stones
    b = B("bench")
    for z in (-0.11, 0.11):
        b.box("wood", (2.0, 0.05, 0.19), (0, 0.45, z), 0.018)
    for x in (-0.8, 0.8):
        b.box("woodDark", (0.08, 0.05, 0.4), (x, 0.4, 0), 0.012)
        for z in (-0.15, 0.15):
            b.box("woodDark", (0.08, 0.4, 0.07), (x, 0.2, z), 0.014)
    b.box("woodDark", (1.55, 0.06, 0.04), (0, 0.2, 0), 0.012)
    keep(b)

    b = B("bell")   # an old wheel rim and the bolt that rings it
    prof = [(0.06, 0.2), (0.075, 0.27), (0.075, 0.31), (0.05, 0.315), (0.035, 0.265), (-0.035, 0.265), (-0.05, 0.315), (-0.075, 0.31), (-0.075, 0.27), (-0.06, 0.2), (-0.02, 0.185), (0.02, 0.185)]

    def rim(bm):
        k = len(prof)
        grid(bm, lambda u, v: P(prof[round(v * k) % k][0], math.cos(u * TAU) * prof[round(v * k) % k][1], math.sin(u * TAU) * prof[round(v * k) % k][1]), 18, k)
    b.paint("rust", rim)
    b.rod("metal", (0, 0.3, 0), (0, 0.86, 0), 0.012, 6)
    b.rod("metal", (0.13, -0.15, 0.1), (0.13, 0.12, 0.1), 0.02).rod("metal", (0.13, 0.12, 0.1), (0.0, 0.8, 0.0), 0.005, 5)
    keep(b)

    b = B("flagpole")
    b.paint("white", lambda bm: tube(bm, [(0, 0, 0), (0, 3, 0), (0, 6, 0)], [0.06, 0.052, 0.04], 12))
    b.paint("yellow", lambda bm: ellipsoid(bm, (0, 6.08, 0), (0.09, 0.09, 0.09), 10, 7))
    b.paint("step", lambda bm: lathe([(0, 0.42), (0.1, 0.42), (0.13, 0.39), (0.13, 0.28), (0.24, 0.27), (0.27, 0.24)], 20)(bm))
    b.rod("metal", (0.07, 0.5, 0), (0.055, 5.9, 0), 0.006, 5)
    keep(b)

    b = B("stone")
    b.paint("white", lambda bm: lumpy(bm, (0, 0.05, 0), 0.15, 0.35, 5, 2, (1, 0.62, 0.9)))
    keep(b)

    b = B("signPosts")
    for x in (-3, 3):
        b.rod("metal", (x, 0, 0.06), (x, 3.25, 0.06), 0.065, 12)
        b.paint("yellow", lambda bm: ellipsoid(bm, (x, 3.33, 0.06), (0.09, 0.09, 0.09), 8, 6))
    for y in (1.56, 3.24):
        b.box("navy", (6.5, 0.09, 0.09), (0, y, 0.0), 0.02)
    for x in (-3.23, 3.23):
        b.box("navy", (0.09, 1.7, 0.09), (x, 2.4, 0.0), 0.02)
    keep(b)

    b = B("gate")
    for x in (-3, 3):
        b.box("cream", (0.42, 2.3, 0.42), (x, 1.15, 0), 0.04).box("blue", (0.45, 0.9, 0.45), (x, 0.45, 0), 0.04)
        b.box("cream", (0.54, 0.1, 0.54), (x, 2.34, 0), 0.03)
        b.paint("cream", lambda bm: ellipsoid(bm, (x, 2.5, 0), (0.17, 0.17, 0.17), 10, 6))
    for sgn in (-1, 1):
        for i in range(6):
            x = sgn * (0.14 + i * 0.5)
            top = 1.72 + 0.32 * (i / 5) ** 2
            b.rod("navy", (x, 0.1, 0), (x, top, 0), 0.022)
            b.paint("yellow", lambda bm: tube(bm, [(x, top + 0.02, 0), (x, top + 0.1, 0)], [0.034, 0.008], 5, False))
        for y in (0.22, 0.95, 1.6):
            b.box("navy", (2.6, 0.05, 0.04), (sgn * 1.39, y, 0), 0.012)
        b.paint("yellow", lambda bm: grid(bm, lambda u, v: P(sgn * 1.4 + math.cos(u * TAU) * (0.23 + 0.02 * math.cos(v * TAU)), 1.275 + math.sin(u * TAU) * (0.23 + 0.02 * math.cos(v * TAU)), 0.02 * math.sin(v * TAU)), 14, 3))
    keep(b)

    # ------------------------------------------------ mango tree. Trunk and canopy are separate so the camera can fade the leaves.
    b = B("treeTrunk")

    def trunk(bm):
        tube(bm, [(0, -0.05, 0), (0.02, 0.35, 0), (0.05, 1.1, 0.03), (0.0, 1.9, 0.05), (0, 2.7, 0)], [0.5, 0.36, 0.29, 0.27, 0.22], 9, False)
        for a, h, l in ((0.3, 1.75, 1.3), (2.4, 1.95, 1.2), (4.3, 1.85, 1.25)):
            c, s = math.cos(a), math.sin(a)
            tube(bm, [(0, h - 0.15, 0), (c * l * 0.5, h + 0.35, s * l * 0.5), (c * l, h + 1.0, s * l)], [0.19, 0.14, 0.1], 6, False)
        for i in range(5):
            a = i * 1.26 + 0.4
            tube(bm, [(math.cos(a) * 0.2, 0.3, math.sin(a) * 0.2), (math.cos(a) * 0.45, 0.06, math.sin(a) * 0.45), (math.cos(a) * 0.75, -0.04, math.sin(a) * 0.75)], [0.15, 0.11, 0.05], 5, False)
    b.paint("bark", trunk)
    keep(b)
    blobs = [(0, 3.4, 0, 1.5), (1.1, 3.0, 0.4, 1.05), (-1.0, 3.1, -0.3, 1.15), (0.2, 3.0, 1.0, 1.05), (-0.3, 3.2, -1.0, 1.05), (0.4, 4.05, 0.2, 1.0),
             (0.9, 3.4, -0.7, 0.85), (-0.85, 3.5, 0.75, 0.9)]
    bm = bmesh.new()
    for x, y, z, r in blobs:
        lumpy(bm, (x, y, z), r, 0.22, 0.75, 3, (1, 0.86, 1))
    can = obj_from_bm("treeCanopy", bm, [m["leaf"], m["leaf2"], m["mango"]], True, coll)
    blob(can, 0.11, 2, 1500)
    can.data.shade_smooth()
    for p in can.data.polygons:   # sunlit clumps
        c = p.center
        p.material_index = 1 if p.normal.z > 0.25 and noise.noise(c * 1.1) > -0.12 else 0
    bm = bmesh.new()
    bm.from_mesh(can.data)
    rnd = random.Random(8)
    bm.faces.ensure_lookup_table()
    under = [f for f in bm.faces if f.normal.z < -0.1]
    for f in rnd.sample(under, min(11, len(under))):
        c = f.calc_center_median()
        n0 = set(bm.faces)
        ellipsoid(bm, (c.x, c.z - 0.13, -c.y), (0.085, 0.12, 0.085), 7, 5)
        for g in bm.faces:
            if g not in n0:
                g.material_index = 2
                g.smooth = True
    bm.to_mesh(can.data)
    bm.free()
    can.data.transform(Matrix.Translation(P(0, -CANOPY_Y, 0)))
    out["treeCanopy"] = can

    # ------------------------------------------------ throwable items
    bm = bmesh.new()
    res = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1)
    rnd = random.Random(5)
    for v in res["verts"]:
        v.co = v.co.normalized() * 0.07 * (0.8 + 0.32 * rnd.random())
    out["itemPaper"] = obj_from_bm("itemPaper", bm, m["paper"], False, coll)
    b = B("itemChalk")
    b.paint("chalk", lambda bm: tube(bm, [(0, -0.05, 0), (0, 0.05, 0)], [0.018, 0.0165], 10))
    keep(b)
    b = B("itemEraser")
    b.box("woodDark", (0.14, 0.028, 0.062), (0, 0.012, 0), 0.01).box("felt", (0.134, 0.026, 0.056), (0, -0.013, 0), 0.006)
    keep(b)

    # ------------------------------------------------ the building itself
    b = B("shell")

    def wall(x0, x1, z0, z1, h=WALL_H, y0=0.0):
        b.box("wall", (x1 - x0, h, z1 - z0), ((x0 + x1) / 2, y0 + h / 2, (z0 + z1) / 2), 0.02)
    wall(-END - T, END + T, BACK - T, BACK + T)
    wall(-END - T, -END + T, BACK, 4.2)
    wall(END - T, END + T, BACK, 4.2)
    wall(-T, T, BACK, 0)
    for x0, x1 in ((-END, -3.8), (-2.2, 2.2), (3.8, END)):
        wall(x0, x1, -T, T)
    for d in (-3, 3):
        b.box("cream", (1.64, WALL_H - 2.25, 2 * T), (d, 2.25 + (WALL_H - 2.25) / 2, 0), 0.012)
        for s in (-1, 1):
            b.box("navy", (0.09, 2.3, 2 * T + 0.08), (d + s * 0.8, 1.15, 0), 0.02)
        b.box("navy", (1.76, 0.1, 2 * T + 0.08), (d, 2.28, 0), 0.02)
    # dark skirting along the classroom and veranda walls
    for x0, x1, z in ((-END + T, -T, BACK + T), (T, END - T, BACK + T), (-END + T, -3.85, T), (-2.15, 2.15, T), (3.85, END - T, T)):
        b.box("navy", (x1 - x0, 0.13, 0.035), ((x0 + x1) / 2, 0.075, z + 0.012), 0.012)
    # veranda pillars with a fat base and a capital
    for x in PILLARS:
        b.box("cream", (0.34, WALL_H, 0.34), (x, WALL_H / 2, 4.1), 0.05).box("blue", (0.40, 0.95, 0.40), (x, 0.475, 4.1), 0.045)
        b.box("cream", (0.44, 0.07, 0.44), (x, 0.975, 4.1), 0.025).box("cream", (0.46, 0.1, 0.46), (x, WALL_H - 0.15, 4.1), 0.03)
    start = -END + 0.1
    for g0, g1 in [*GAPS, (END - 0.1, END - 0.1)]:
        ln = g0 - start
        b.box("blue", (ln, 0.75, 0.2), (start + ln / 2, 0.375, 4.1), 0.02).box("cream", (ln + 0.04, 0.07, 0.32), (start + ln / 2, 0.78, 4.1), 0.025)
        start = g1
    for g0, g1 in GAPS:
        b.box("step", (g1 - g0, 0.12, 0.6), ((g0 + g1) / 2, 0.06, 4.55), 0.03)
    # beam, fascia and rafters under the tin roof
    b.box("woodDark", (2 * END + 0.4, 0.16, 0.14), (0, WALL_H - 0.02, 4.1), 0.02).box("navy", (2 * END + 1.4, 0.34, 0.07), (0, WALL_H - 0.08, 4.95), 0.015)
    for i in range(END + 1):
        x = -END + i * 2
        b.box("woodDark", (0.08, 0.12, 1.3), (x, WALL_H + 0.1, 4.35), 0.012, rot=Matrix.Rotation(-0.153, 4, "X"))
    # gable ends between the walls and the roof
    for x in (-END, END):
        def gable(bm, x=x):
            pts = [(BACK - T, WALL_H - 0.02), (4.2, WALL_H - 0.02), (4.2, 4.68), (BACK - T, 7.38)]
            for dx, rev in ((-0.1, True), (0.1, False)):
                q = [bm.verts.new(P(x + dx, y, z)) for z, y in pts]
                bm.faces.new(q[::-1] if rev else q)
        b.paint("cream", gable, fix=False)
    b.box("cream", (2 * END + 0.2, 2.86, 0.2), (0, 5.89, BACK - 0.05), 0.01)
    shell = keep(b, uv=0)
    # the painted wall picture: 3 m wide, full height
    me = shell.data
    uv = me.uv_layers.active or me.uv_layers.new()
    for p in me.polygons:
        ax = 0 if abs(p.normal.x) > abs(p.normal.y) else 1
        for li in p.loop_indices:
            c = me.vertices[me.loops[li].vertex_index].co
            uv.data[li].uv = ((c.y if ax == 0 else c.x) / 3, max(0.004, min(0.996, c.z / WALL_H)))

    # corrugated tin roof with real ridges, some sheets rustier than others
    bm = bmesh.new()
    nx = 2 * END + 1.6
    ridges = 168
    rz, rl = BACK - 0.9, 6.43   # back edge and the length of each row of sheets
    before = set()
    for row in range(3):
        z0, z1 = rz + row * rl, rz + (row + 1) * rl + 0.12

        def f(u, v, row=row, z0=z0, z1=z1):
            z = z0 + (z1 - z0) * v
            x = -nx / 2 + nx * u
            return P(x, RIDGE + (EAVE - RIDGE) * (z - rz) / 19.3 + 0.032 * math.cos(u * ridges * TAU) + 0.025 * (2 - row), z)
        grid(bm, f, ridges * 3, 1, wrap=False, flip=True)
    roof = obj_from_bm("roof", bm, [m["roof"], m["rust"]], True, coll)
    rnd = random.Random(11)
    rusty = {(r, s) for r in range(3) for s in range(27) if rnd.random() < 0.17}
    for p in roof.data.polygons:
        c = p.center
        if (min(2, int((-c.y - rz) / (rl + 0.02))), int((c.x + nx / 2) / nx * 27)) in rusty:
            p.material_index = 1
    out["roof"] = roof

    # ------------------------------------------------ yard wall
    b = B("yardWall")
    for x0, x1, z0, z1 in ((-20, -3.2, 21, 21.3), (3.2, 20, 21, 21.3), (-20.3, -20, 4.2, 21.3), (20, 20.3, 4.2, 21.3), (-20.3, -END, 4.2, 4.5), (END, 20.3, 4.2, 4.5)):
        cx, cz, sx, sz = (x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0
        b.box("cream", (sx, 1.95, sz), (cx, 0.975, cz), 0.03).box("blue", (sx + 0.03, 0.8, sz + 0.03), (cx, 0.4, cz), 0)
        b.box("cream", (sx + 0.12, 0.09, sz + 0.12), (cx, 1.98, cz), 0.03)
        n = max(1, round(max(sx, sz) / 3.4))
        for i in range(n + 1):
            x, z = (x0 + sx * i / n, cz) if sx > sz else (cx, z0 + sz * i / n)
            b.box("cream", (0.4, 2.12, 0.4), (x, 1.06, z), 0.04).box("blue", (0.43, 0.84, 0.43), (x, 0.42, z), 0)
    keep(b)
    return out


def bake_ao(objs, samples=48):
    """Soft contact shadows baked into vertex colours, one object at a time."""
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.samples = samples
    sc.render.bake.target = "VERTEX_COLORS"
    if not sc.world:
        sc.world = bpy.data.worlds.new("World")
    sc.world.light_settings.distance = 0.45
    for o in bpy.data.objects:
        o.hide_render = True
    for o in objs:
        o.hide_render = False
        a = o.data.color_attributes.new("Color", "BYTE_COLOR", "CORNER")
        o.data.color_attributes.active_color = a
        bpy.ops.object.select_all(action="DESELECT")
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.bake(type="AO")
        for d in a.data:
            v = 0.42 + 0.58 * min(1, d.color[0] * 1.08)
            d.color = (v, v, v, 1)
        o.hide_render = True
    for o in bpy.data.objects:
        o.hide_render = False


AO = ["desk", "teacherDesk", "cupboard", "windowWide", "windowNarrow", "boardFrame", "bench", "treeTrunk", "treeCanopy", "door", "gate", "bell", "flagpole"]


def paint_canopy(o):
    """Move the leaf and mango colours into the vertices, so the game can fade a whole canopy with one material."""
    cols = [m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value[:] for m in o.data.materials]
    a = o.data.color_attributes["Color"]
    for p in o.data.polygons:
        c = cols[p.material_index]
        for li in p.loop_indices:
            k = a.data[li].color
            a.data[li].color = (k[0] * c[0], k[1] * c[1], k[2] * c[2], 1)
        p.material_index = 0
    o.data.materials.clear()
    o.data.materials.append(material("Canopy", "#ffffff", 0.85))


def show_vertex_ao(objs):
    """Multiply the baked shadows into the Blender materials so renders match the game."""
    for o in objs:
        if "Color" not in o.data.color_attributes:
            a = o.data.color_attributes.new("Color", "BYTE_COLOR", "CORNER")
            for d in a.data:
                d.color = (1, 1, 1, 1)
    for name in {s.material.name for o in objs for s in o.material_slots}:
        mat = bpy.data.materials[name]
        nt = mat.node_tree
        b = nt.nodes["Principled BSDF"]
        a = nt.nodes.new("ShaderNodeVertexColor")
        a.layer_name = "Color"
        mix = nt.nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        mix.blend_type = "MULTIPLY"
        mix.inputs[0].default_value = 1
        src = b.inputs["Base Color"]
        if src.is_linked:
            nt.links.new(src.links[0].from_socket, mix.inputs[6])
        else:
            mix.inputs[6].default_value = src.default_value
        nt.links.new(a.outputs[0], mix.inputs[7])
        nt.links.new(mix.outputs[2], src)


def export_glb(path, objs):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_image_format="NONE", export_animations=False, export_yup=True,
                              export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_tangents=False)


def build_school():
    coll = bpy.data.collections.new("School parts")
    bpy.context.scene.collection.children.link(coll)
    parts = build(coll)
    bake_ao([parts[n] for n in AO])
    paint_canopy(parts["treeCanopy"])
    return parts


if __name__ == "__main__":
    bpy.ops.wm.read_factory_settings(use_empty=True)
    parts = build_school()
    export_glb(os.path.join(ROOT, "assets/models/school.glb"), parts.values())
    print({n: tri_count([o]) for n, o in parts.items()})
