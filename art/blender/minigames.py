"""Pieces for the classroom mini games: the dustbin and the paper backboard taped up above it.

    python art/blender/minigames.py      # writes assets/models/minigames.glb
"""
import math
import os
import sys

import bpy
import bmesh

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
from kit import P, TAU, grid, material, obj_from_bm, rbox, tri_count, tube  # noqa: E402

RIM_Y, RIM_R, BASE_R = 0.6, 0.31, 0.22  # RIM_Y and RIM_R match BIN in src/minigames.js


def ring(bm, y, r, thick, seg=28):
    """A closed hoop lying flat at height y."""
    def f(u, v):
        a, b = u * TAU, v * TAU
        k = r + math.cos(b) * thick
        return P(math.cos(a) * k, y + math.sin(b) * thick, math.sin(a) * k)
    rows = grid(bm, lambda u, v: f(u, v * 7 / 8), seg, 7)
    a, b = rows[-1], rows[0]
    for i in range(seg):
        bm.faces.new([a[i], a[(i + 1) % seg], b[(i + 1) % seg], b[i]])


def radius(y):
    return BASE_R + (RIM_R - BASE_R) * y / RIM_Y


def dustbin():
    mats = [material("BinBlue", "#2e86de", 0.45, double=True), material("BinRim", "#f2c230", 0.4), material("BinInside", "#17314f", 0.9, double=True)]
    bm = bmesh.new()

    def paint(i, fn):
        before = set(bm.faces)
        fn()
        for f in bm.faces:
            if f not in before:
                f.material_index = i
    # Slats leaning outwards, with a dark liner behind them so the paper inside doesn't show through the gaps
    for i in range(18):
        a = i / 18 * TAU
        c, s = math.cos(a), math.sin(a)
        paint(0, lambda: tube(bm, [(c * radius(y), y, s * radius(y)) for y in (0.03, RIM_Y - 0.02)], [0.024, 0.031], 6, caps=False))
    paint(2, lambda: grid(bm, lambda u, v: P(math.cos(u * TAU) * (radius(v * RIM_Y) - 0.02), 0.03 + v * (RIM_Y - 0.06), math.sin(u * TAU) * (radius(v * RIM_Y) - 0.02)), 24, 1, cap0=True))
    paint(0, lambda: ring(bm, 0.035, BASE_R, 0.032))
    paint(1, lambda: ring(bm, 0.3, radius(0.3) + 0.012, 0.022))
    paint(1, lambda: ring(bm, RIM_Y, RIM_R, 0.032))
    bmesh.ops.recalc_face_normals(bm, faces=[f for f in bm.faces if f.material_index != 2])
    return obj_from_bm("dustbin", bm, mats)


def backboard():
    """Lies in the x, y plane facing +z, centred on the origin."""
    mats = [material("BoardPaper", "#fffdf5", 0.95), material("BoardInk", "#e8590c", 0.9), material("BoardTape", "#f2d98b", 0.6)]
    bm = bmesh.new()
    rbox(bm, (0.94, 0.68, 0.012), (0, 0, 0), 0.004, 1)
    for size, at in (((0.4, 0.03, 0.004), (0, 0.1, 0)), ((0.4, 0.03, 0.004), (0, -0.19, 0)), ((0.03, 0.32, 0.004), (-0.185, -0.045, 0)), ((0.03, 0.32, 0.004), (0.185, -0.045, 0))):
        rbox(bm, size, (at[0], at[1], 0.009), 0.001, 1, mat_index=1)
    for size, at in (((0.86, 0.022, 0.004), (0, 0.29, 0)), ((0.86, 0.022, 0.004), (0, -0.29, 0)), ((0.022, 0.6, 0.004), (-0.42, 0, 0)), ((0.022, 0.6, 0.004), (0.42, 0, 0))):
        rbox(bm, size, (at[0], at[1], 0.008), 0.001, 1, mat_index=1)
    for x in (-1, 1):
        for y in (-1, 1):
            rbox(bm, (0.17, 0.05, 0.004), (x * 0.45, y * 0.32, 0.013), 0.001, 1, mat_index=2, rot_y=0)
    return obj_from_bm("paperBoard", bm, mats, smooth_shade=False)


if __name__ == "__main__":
    bpy.ops.wm.read_factory_settings(use_empty=True)
    parts = [dustbin(), backboard()]
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(filepath=os.path.join(ROOT, "assets/models/minigames.glb"), export_format="GLB", use_selection=True,
                              export_animations=False, export_yup=True)
    print({o.name: tri_count([o]) for o in parts})
