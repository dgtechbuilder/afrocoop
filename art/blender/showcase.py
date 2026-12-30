"""Dress a classroom and a line-up, save a .blend with every part, and render previews.

    python art/blender/showcase.py OUT_DIR [front|air|cafeteria|class|door|lineup ...]
"""
import json
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
from mathutils import Vector
import characters as C
import school as S
from kit import *

OUT = sys.argv[1]
SHOTS = sys.argv[2:] or ["front", "air", "cafeteria", "class", "door", "lineup"]
SKINS = ["#4a2a14", "#5a3418", "#6b3f22", "#7a4a2a", "#8d5a35", "#a0683f"]
tex = lambda n: os.path.join(S.TEX, n + ".png")
rnd = random.Random(12)

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
lib = C.build_library()
parts = S.build_school()
for n in ("BrownFloor", "Concrete", "Clay", "Path", "Tarmac", "Grass", "Grass2", "Mat"):   # floors absorb light, as in the game
    bpy.data.materials[n].node_tree.nodes["Principled BSDF"].inputs["Specular IOR Level"].default_value = 0
S.show_vertex_ao(parts.values())
C.hide_library(lib)
for o in parts.values():
    o.hide_render = o.hide_viewport = True

school = bpy.data.collections.new("School scene")
people = bpy.data.collections.new("Class")
lineup = bpy.data.collections.new("Line-up")
for c in (school, people, lineup):
    sc.collection.children.link(c)


def recolour(src, color):
    """A copy of a material in another colour, keeping its baked shadows and picture."""
    name = src.name + " " + color
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    m = src.copy()
    m.name = name
    nt = m.node_tree
    mix = next(n for n in nt.nodes if n.type == "MIX")
    if mix.inputs[6].is_linked:
        t = nt.nodes.new("ShaderNodeMix")
        t.data_type, t.blend_type = "RGBA", "MULTIPLY"
        t.inputs[0].default_value = 1
        nt.links.new(mix.inputs[6].links[0].from_socket, t.inputs[6])
        t.inputs[7].default_value = srgb(color)
        nt.links.new(t.outputs[2], mix.inputs[6])
    else:
        mix.inputs[6].default_value = srgb(color)
    return m


def put(name, x, y, z, yaw=0.0, scale=1.0, color=None):
    o = parts[name].copy()   # shares its mesh with the part, so editing the part updates the scene
    school.objects.link(o)
    o.hide_render = o.hide_viewport = False
    o.location = P(x, y, z)
    o.rotation_euler = (0, 0, yaw)
    o.scale = (scale,) * 3
    if color:
        slot = next(t for t in o.material_slots if t.material.name in ("BookCover", "CarPaint", "Mat"))
        src = slot.material
        slot.link = "OBJECT"
        slot.material = recolour(src, color)
    return o


def plane(name, w, h, x, y, z, yaw, image, tile=None, flat=False):
    bm = bmesh_quad(w, h, tile)
    m = material(name, image=image, rough=0.9, double=flat)
    o = obj_from_bm(name, bm, m, False, school)
    o.location = P(x, y, z)
    o.rotation_euler = (0 if flat else math.pi / 2, 0, yaw)
    return o


def bmesh_quad(w, h, tile):
    import bmesh
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new()
    t = tile or (1, 1)
    f = bm.faces.new([bm.verts.new((a * w / 2, b * h / 2, 0)) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
    for lp, q in zip(f.loops, ((0, 0), (t[0], 0), t, (0, t[1]))):
        lp[uv].uv = q
    return bm


# ---------------------------------------------------------------- the school, laid out by src/world.js
# export_layout.cjs writes layout.json and the pictures of the signs, so the preview always matches the game.
with open(os.path.join(S.HERE, "layout.json")) as f:
    LAYOUT = json.load(f)
for i, q in enumerate(LAYOUT["pieces"]):
    if "board" in q:
        plane("Sign %d" % i, q["w"], q["h"], q["x"], q["y"], q["z"], q["yaw"], os.path.join(S.TEX, "signs", q["board"]))
    else:
        o = put(q["name"], q["x"], q["y"], q["z"], q["yaw"], q["scale"], q.get("color"))
        if q.get("sz", q["scale"]) != q["scale"]:
            o.scale[1] = q["sz"]
        if q.get("sy", q["scale"]) != q["scale"]:
            o.scale[2] = q["sy"]
plane("Yard", 200, 200, 0, 0, 0, 0, tex("dirt"), (24, 24), True)
seats = LAYOUT["seats"]
mats_ = LAYOUT["mats"]

# ---------------------------------------------------------------- people
HAIR = {"shorts": ["crop", "short", "flattop", "afro"], "trousers": ["crop", "short", "flattop"], "skirt": ["bun", "puffs", "braids"],
        "dress": ["puffs", "braids", "bantu", "bun"], "pinafore": ["braids", "puffs", "afro"]}


def student(outfit=None, hair=None, extra=None, skin=None):
    outfit = outfit or rnd.choice(list(HAIR))
    k = {"outfit": outfit, "hair": hair or rnd.choice(HAIR[outfit]), "Skin": skin or rnd.choice(SKINS)}
    if outfit == "trousers":
        k["Lower"] = "#1d3557"
    k["extra"] = extra if extra is not None else (["vest", "tie"] if outfit in ("shorts", "trousers") and rnd.random() < 0.4 else [])
    return k


MENSAH = {"kind": "t", "outfit": "trousers", "hair": "short", "Skin": "#5a3418", "Shirt": "#cfe3f7", "Lower": "#3b3b46", "Tie": "#8e2b3a", "extra": ["tie", "glasses", "book"]}
WANJIRU = {"kind": "t", "outfit": "skirt", "hair": "wrap", "Skin": "#6b3f22", "Shirt": tex("wax"), "Book": "#2e5fa8", "extra": ["book"]}
BANDA = {"kind": "t", "outfit": "trousers", "hair": "bald", "Skin": "#7a4a2a", "Shirt": "#d5f5e3", "Lower": "#8a7a5a", "extra": ["tie"]}
SIT = {"legL": (-1.4, 0, 0), "legR": (-1.4, 0, 0), "shinL": (1.3, 0, 0), "shinR": (1.3, 0, 0), "armL": (-0.6, 0, -0.3), "armR": (-0.6, 0, 0.3),
       "foreL": (-0.45, 0, 0), "foreR": (-0.45, 0, 0), "lift": 0.12}
THROW = {"armR": (-2.7, 0, 0.35), "foreR": (-0.7, 0, 0), "armL": (-0.9, 0, -0.5), "smile": 1.1, "legL": (0.35, 0, 0), "legR": (-0.35, 0, 0)}
CHEER = {"armL": (0, 0, -2.6), "armR": (0, 0, 2.6), "smile": 1.2}
WALK = {"legL": (0.5, 0, 0), "legR": (-0.5, 0, 0), "shinL": (0.5, 0, 0), "armL": (-0.45, 0, -0.3), "armR": (0.45, 0, 0.3)}


MAT = {"legL": (-1.45, 0, 0), "legR": (-1.45, 0, 0), "shinL": (0.35, 0, 0), "shinR": (0.35, 0, 0), "armL": (-0.5, 0, -0.3), "armR": (-0.5, 0, 0.3), "lift": -0.24}


def person(look, x, z, yaw, coll, pose=None, y=0.0):
    return C.dress(lib, look, (x, y, z), yaw, coll, pose, 1.22 if look.get("kind") == "t" else 1.0)


F = S.circle.F
for q in seats:
    if q["room"] == "A" and rnd.random() < 0.75:
        person(student(), q["x"], q["z"], q["yaw"], people, dict(SIT, head=(0, rnd.uniform(-0.5, 0.5), 0), smile=rnd.uniform(0.35, 0.9)), F)
for q in mats_:
    if rnd.random() < 0.5:
        person(student(), q["x"], q["z"], q["yaw"], people, dict(MAT, head=(0, rnd.uniform(-0.4, 0.4), 0), smile=rnd.uniform(0.4, 1)))
person(student("shorts", "flattop", [], "#6b3f22"), 0.4, -0.6, 0.2, people, dict(MAT, smile=0.3))
t = LAYOUT["boards"]["A"]
person(MENSAH, t["x"], t["z"], t["yaw"] + 0.4, people, {"armR": (-2.1, 0, 0.3), "head": (0, 0.6, 0)}, F)
person(BANDA, 0.2, 5.4, math.pi, people, {"armR": (-1.55, 0, 0.05)})
person(WANJIRU, 2.4, 36.5, 0.5, people, {"armR": (-1.55, 0, 0.1), "smile": 1})
for look, x, z, yaw, pose in ((student("skirt", "bun", ["tie", "backpack"], "#8d5a35"), -1.2, 38, math.pi, dict(WALK, smile=1.1)), (student("pinafore", "braids", [], "#5a3418"), 0.6, 39.4, math.pi - 0.2, WALK),
                              (student("shorts", "crop", ["vest", "tie"], "#4a2a14"), 4.6, 38.2, -2.6, CHEER), (student("trousers", "short", ["backpack"], "#6b3f22"), 0, 27, 0.1, WALK)):
    person(look, x, z, yaw, people, pose)
for x, z, y in ((-4.0, 23.0, F * (33 - 23.0) / 18), (-5.2, 27.0, F * 6 / 18)):
    person(student(), x, z, math.pi, people, WALK, y)
for deg in (60, 95, 150, 215, 260, 310):
    a = math.radians(deg)
    person(student(), math.sin(a) * 11.4, math.cos(a) * 11.4, a + math.pi, people, {}, F)

cast = [
    (student("shorts", "crop", ["tie"], "#5a3418"), {}), (student("dress", "puffs", [], "#7a4a2a"), {"armR": (0, 0, 2.5), "smile": 1.1}),
    (student("trousers", "flattop", ["vest", "tie"], "#4a2a14"), WALK), (student("pinafore", "braids", [], "#8d5a35"), {}),
    (MENSAH, {}), (WANJIRU, {"smile": 0.9}), (BANDA, {"armR": (-1.55, 0, 0.05)}),
    (student("skirt", "bun", ["tie", "backpack"], "#6b3f22"), {"smile": 1.0}), (student("shorts", "afro", [], "#a0683f"), THROW),
    (student("dress", "bantu", [], "#4a2a14"), CHEER),
]
LX = 200   # the line-up stands off to the side of the school
for i, (look, pose) in enumerate(cast):
    person(look, LX + (i - 4.5) * 0.98, 0, (4.5 - i) * 0.035, lineup, pose)
import bmesh
bm = bmesh.new()
grid(bm, lambda u, v: P(LX - 14 + 28 * u, 0 if v < 0.6 else 9 * smooth(0.6, 1, v) ** 1.6, 8 - 14 * min(1, v * 1.5)), 2, 40, wrap=False)
obj_from_bm("Backdrop", bm, material("Backdrop", "#f2b843", 0.95, double=True), True, lineup)

# ---------------------------------------------------------------- light and cameras
sc.world.use_nodes = True
bg = sc.world.node_tree.nodes["Background"]
bg.inputs[0].default_value = srgb("#a9d8f7")
bg.inputs[1].default_value = 0.75
sun = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", "SUN"))
sun.data.energy = 3.4
sun.data.angle = 0.05
sun.data.color = (1, 0.94, 0.84)
sun.rotation_euler = P(-14, 34, 22).to_track_quat("Z", "Y").to_euler()
sc.collection.objects.link(sun)
for at in (-55, 55):   # soft light inside the classrooms, like the tubes
    l = bpy.data.objects.new("Classroom light", bpy.data.lights.new("Classroom light", "AREA"))
    l.data.energy = 420
    l.data.shape = "RECTANGLE"
    l.data.size, l.data.size_y = 11, 8
    l.location = P(math.sin(math.radians(at)) * 20.5, 7.6, math.cos(math.radians(at)) * 20.5)
    sc.collection.objects.link(l)


def camera(name, pos, target, lens):
    c = bpy.data.objects.new(name, bpy.data.cameras.new(name))
    c.data.lens = lens
    c.location = P(*pos)
    c.rotation_euler = (P(*target) - P(*pos)).to_track_quat("-Z", "Y").to_euler()
    sc.collection.objects.link(c)
    return c


cams = {
    "lineup": camera("Camera line-up", (LX, 1.35, 11.5), (LX, 0.8, 0), 39),
    "front": camera("Camera front", (3.5, 2.6, 45.5), (-0.6, 4.4, 12), 27),
    "air": camera("Camera from above", (30, 34, 66), (0, 0, 5), 32),
    "cafeteria": camera("Camera cafeteria", (1.6, 6.2, 9.6), (-0.6, 2.2, -5), 18),
    "class": camera("Camera classroom", (-22.6, 5.7, 7.6), (-13.2, 4.7, 11.6), 20),
    "door": camera("Camera class door", (-3.2, 5.2, 10.9), (-8.4, 5.4, 11.7), 26),
}
sc.camera = cams["class"]
sc.render.engine = "CYCLES"
sc.view_settings.exposure = 0.85
sc.cycles.samples = 32
sc.cycles.use_denoising = True
sc.cycles.max_bounces = 6
sc.render.resolution_x, sc.render.resolution_y = 1600, 900
sc.view_settings.view_transform = "AgX"
sc.view_settings.look = "AgX - Punchy"
sc.render.image_settings.file_format = "JPEG"
sc.render.image_settings.quality = 92
os.makedirs(OUT, exist_ok=True)
if "blend" in SHOTS or not sys.argv[2:]:
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "noise-makers.blend"), compress=True)
for n in SHOTS:
    sc.view_settings.exposure = {"cafeteria": 1.7, "door": 2.4}.get(n, 0.85)
    if n in cams:
        sc.camera = cams[n]
        sc.render.resolution_y = 620 if n == "lineup" else 900
        sc.render.filepath = os.path.join(OUT, n + ".jpg")
        bpy.ops.render.render(write_still=True)
