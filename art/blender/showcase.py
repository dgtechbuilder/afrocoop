"""Dress a classroom and a line-up, save a .blend with every part, and render previews.

    python art/blender/showcase.py OUT_DIR [lineup|class|yard ...]
"""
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
SHOTS = sys.argv[2:] or ["lineup", "class", "yard"]
SKINS = ["#4a2a14", "#5a3418", "#6b3f22", "#7a4a2a", "#8d5a35", "#a0683f"]
tex = lambda n: os.path.join(S.TEX, n + ".png")
rnd = random.Random(12)

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
lib = C.build_library()
parts = S.build_school()
S.show_vertex_ao(parts.values())
C.hide_library(lib)
for o in parts.values():
    o.hide_render = o.hide_viewport = True

school = bpy.data.collections.new("School scene")
people = bpy.data.collections.new("Class")
lineup = bpy.data.collections.new("Line-up")
for c in (school, people, lineup):
    sc.collection.children.link(c)


def put(name, x, y, z, yaw=0.0, scale=1.0, color=None):
    o = parts[name].copy()   # shares its mesh with the part, so editing the part updates the scene
    school.objects.link(o)
    o.hide_render = o.hide_viewport = False
    o.location = P(x, y, z)
    o.rotation_euler = (0, 0, yaw)
    o.scale = (scale,) * 3
    if color:
        slot = o.material_slots["BookCover"]
        src = slot.material
        slot.link = "OBJECT"
        slot.material = C.tint(src, color, color=color) if not src.node_tree.nodes["Principled BSDF"].inputs[0].is_linked else src
    return o


def plane(name, w, h, x, y, z, yaw, image, tile=None, flat=False):
    bm = bmesh_quad(w, h, tile)
    m = material(name, image=tex(image), rough=0.45 if image == "floor" else 0.9, double=True)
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


# ---------------------------------------------------------------- the school, laid out as in src/world.js
for n in ("shell", "roof", "yardWall"):
    put(n, 0, 0, 0)
plane("Red floor", 28.6, 15.4, 0, 0.01, -3.5, 0, "floor", (8, 8), True)
plane("Yard", 80, 60, 0, 0, 10, 0, "dirt", (10, 10), True)
ceiling = obj_from_bm("Ceiling", bmesh_quad(28.3, 15.6, None), S.mats()["ceiling"], False, school)
ceiling.location = P(0, 3.19, -3.3)
ceiling.rotation_euler = (math.pi, 0, 0)
for x in S.WINDOWS_BACK:
    put("windowWide", x, 1.75, -10.85)
for x in S.WINDOWS_FRONT:
    put("windowNarrow", x, 1.75, 0.15)
    put("windowNarrow", x, 1.75, -0.15, math.pi)
for d in (-3, 3):
    put("door", d + 0.85, 0, 0.12)
seats = []
books = ["#2e86de", "#e84118", "#44bd32", "#fbc531", "#8c7ae6"]
for s in (1, -1):
    for rx in (-9.3, -7.1, -4.9, -2.7):
        for cz in (-9.2, -6.6, -4.0):
            put("desk", rx * s, 0, cz, 0 if s > 0 else math.pi)
            for dz in (-0.34, 0.34):
                seats.append((rx * s + 0.62 * s, cz + dz, s))
                if rnd.random() < 0.75:
                    put("book", rx * s + 0.02, 0.772, cz + dz, rnd.uniform(-0.2, 0.2) + (math.pi if s > 0 else 0), color=rnd.choice(books))
            if rnd.random() < 0.4:
                put(rnd.choice(["itemPaper", "itemEraser"]), rx * s + 0.12, 0.83, cz)
    put("boardFrame", -13.85 * s, 1.75, -5.5, s * math.pi / 2)
    plane("Chalkboard " + ("A" if s > 0 else "B"), 6, 2.3, -13.81 * s, 1.75, -5.5, s * math.pi / 2, "boardA" if s > 0 else "boardB")
    put("teacherDesk", -11.6 * s, 0, -8.6, 0 if s > 0 else math.pi)
    put("cupboard", -13.5 * s, 0, -9.9, math.pi if s > 0 else 0)
    for z in (-8, -3.5):
        put("fanRod", 7 * s, 3.0, z)
        put("fanBlades", 7 * s, 2.8, z, rnd.random())
    for z in (-9, -5.5, -2):
        for x in (4, 10):
            put("tubeLight", s * x, 3.14, z)
for i, (x, z, r) in enumerate([(-9.4, -10.83, 0), (-5.5, -10.83, 0), (-0.17, -8.5, -math.pi / 2), (-0.17, -3.5, -math.pi / 2), (-9.2, 0.17, 0), (-5, 0.17, 0), (0, 0.17, 0), (5, 0.17, 0)]):
    plane(f"Poster {i % 4 + 1}", 0.75, 1.0, x, 1.95, z, r, f"poster{i % 4}")
    put("posterFrame", x, 1.95, z, r)
for x in (-11, 0, 11):
    put("bench", x, 0, 0.55)
put("bench", 9, 0, 15)
put("bell", 12.4, 2.3, 4.0, math.pi / 2)
put("gate", 0, 0, 21.15)
put("flagpole", -5, 0, 12)
plane("Flag", 1.2, 0.75, -4.4, 5.5, 12, 0, "flag")
for i in range(14):
    a = i / 14 * TAU
    put("stone", -5 + math.cos(a) * 1.2, 0, 12 + math.sin(a) * 1.2, a * 5)
for x, z, k in ((9, 13, 1.1), (-15, 17, 0.9)):
    put("treeTrunk", x, 0, z, x, k)
    put("treeCanopy", x, S.CANOPY_Y * k, z, x, k)
put("signPosts", 0, 0, 19.66)
plane("School sign", 6.4, 1.6, 0, 2.4, 19.6, math.pi, "sign")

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


def person(look, x, z, yaw, coll, pose=None):
    return C.dress(lib, look, (x, 0, z), yaw, coll, pose, 1.22 if look.get("kind") == "t" else 1.0)


for i, (x, z, s) in enumerate(seats):
    if s > 0 and rnd.random() < 0.72 and not (x > -4.5 and z > -4.6):
        pose = dict(SIT, head=(0, rnd.uniform(-0.5, 0.5), 0), smile=rnd.uniform(0.35, 0.9))
        person(student(), x, z, -math.pi / 2, people, pose)
person(student("shorts", "flattop", ["tie"], "#6b3f22"), -8.2, -5.25, -0.6, people, THROW)
person(student("dress", "puffs", [], "#7a4a2a"), -9.9, -8.0, -0.9, people, CHEER)
ball = put("itemPaper", -8.9, 1.75, -4.6, 0.4, 1.3)
person(MENSAH, -12.4, -5.0, -math.pi / 2 - 0.5, people, {"armR": (-2.1, 0, 0.3), "head": (0, 0.6, 0)})
person(WANJIRU, -1.2, 6.2, 0.5, people, {"armR": (-1.55, 0, 0.1), "smile": 1})
person(student("skirt", "bun", ["tie", "backpack"], "#8d5a35"), 1.6, 8.0, 0.2, people, dict(WALK, smile=1.1))
person(student("pinafore", "braids", [], "#5a3418"), 3.0, 7.0, -0.3, people, WALK)
person(student("shorts", "crop", ["vest", "tie"], "#4a2a14"), 4.6, 9.0, -0.5, people, CHEER)
person(student("trousers", "short", ["backpack"], "#6b3f22"), -4.2, 7.4, 0.6, people, WALK)
person(BANDA, 0.3, 2.6, 0.1, people)

cast = [
    (student("shorts", "crop", ["tie"], "#5a3418"), {}), (student("dress", "puffs", [], "#7a4a2a"), {"armR": (0, 0, 2.5), "smile": 1.1}),
    (student("trousers", "flattop", ["vest", "tie"], "#4a2a14"), WALK), (student("pinafore", "braids", [], "#8d5a35"), {}),
    (MENSAH, {}), (WANJIRU, {"smile": 0.9}), (BANDA, {"armR": (-1.55, 0, 0.05)}),
    (student("skirt", "bun", ["tie", "backpack"], "#6b3f22"), {"smile": 1.0}), (student("shorts", "afro", [], "#a0683f"), THROW),
    (student("dress", "bantu", [], "#4a2a14"), CHEER),
]
LX = 60   # the line-up stands off to the side of the school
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
sun.rotation_euler = P(-10, 22, 18).to_track_quat("Z", "Y").to_euler()
sc.collection.objects.link(sun)
for x in (-7, 7):   # soft light inside the classrooms, like the tubes
    l = bpy.data.objects.new("Classroom light", bpy.data.lights.new("Classroom light", "AREA"))
    l.data.energy = 330
    l.data.shape = "RECTANGLE"
    l.data.size, l.data.size_y = 11, 8
    l.location = P(x, 3.05, -5.5)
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
    "class": camera("Camera classroom", (-11.9, 1.95, -1.7), (-6.6, 0.75, -6.4), 24),
    "yard": camera("Camera yard", (1.8, 1.75, 13.6), (0.6, 1.45, 4), 28),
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
    if n in cams:
        sc.camera = cams[n]
        sc.render.resolution_y = 620 if n == "lineup" else 900
        sc.render.filepath = os.path.join(OUT, n + ".jpg")
        bpy.ops.render.render(write_still=True)
