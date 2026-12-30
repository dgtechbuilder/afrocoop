"""Noise Makers characters: builds every body, uniform and hair part in Blender.

    python art/blender/characters.py            # needs `pip install bpy`
    blender -b -P art/blender/characters.py     # or a normal Blender install

Writes three sets of the same parts to assets/models: characters.glb for close-ups on PC,
characters-lite.glb with half the triangles (close-ups on phones) and characters-far.glb for
anyone further away. showcase.py saves a .blend with the parts and a dressed scene.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import bmesh
from mathutils import Vector, Matrix, noise
from kit import *

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
TEX = os.path.join(HERE, "textures")

SHOULDER_Y = 0.92
ELBOW = 0.17
HIP = (0.125, 0.37)
KNEE = 0.17
HEAD_Y = 1.13
EYE_Y = 1.168

# Bean profile: height, half width, half depth, forward offset
STUDENT = [
    (0.285, 0.02, 0.02, 0), (0.295, 0.13, 0.12, 0), (0.33, 0.215, 0.20, 0), (0.40, 0.272, 0.25, 0.005), (0.50, 0.303, 0.278, 0.012),
    (0.60, 0.312, 0.287, 0.016), (0.70, 0.307, 0.28, 0.014), (0.80, 0.293, 0.264, 0.008), (0.90, 0.274, 0.247, 0.002),
    (1.00, 0.262, 0.24, 0), (1.10, 0.266, 0.246, 0), (1.20, 0.262, 0.243, 0), (1.29, 0.232, 0.217, 0), (1.36, 0.175, 0.165, 0),
    (1.40, 0.105, 0.1, 0), (1.415, 0.02, 0.02, 0),
]
TEACHER = [
    (0.285, 0.02, 0.02, 0), (0.295, 0.14, 0.13, 0), (0.33, 0.235, 0.22, 0), (0.40, 0.30, 0.282, 0.01), (0.50, 0.336, 0.318, 0.022),
    (0.60, 0.345, 0.33, 0.028), (0.70, 0.336, 0.317, 0.022), (0.80, 0.316, 0.29, 0.012), (0.90, 0.29, 0.262, 0.004),
    (1.00, 0.262, 0.242, 0), (1.10, 0.254, 0.238, 0), (1.20, 0.247, 0.232, 0), (1.29, 0.219, 0.207, 0), (1.36, 0.167, 0.158, 0),
    (1.40, 0.1, 0.095, 0), (1.415, 0.02, 0.02, 0),
]


class Bean:
    """The body surface: every garment, collar and hairstyle is measured from it."""

    def __init__(self, prof):
        self.p = prof
        self.y0, self.y1 = prof[0][0], prof[-1][0]

    def at(self, y):
        p = self.p
        y = max(self.y0, min(self.y1, y))
        i = 0
        while i < len(p) - 2 and y > p[i + 1][0]:
            i += 1
        a, b = p[i], p[i + 1]
        h = b[0] - a[0]
        t = (y - a[0]) / h
        out = []
        for k in (1, 2, 3):
            def slope(j):
                lo, hi = max(0, j - 1), min(len(p) - 1, j + 1)
                return (p[hi][k] - p[lo][k]) / (p[hi][0] - p[lo][0])
            m0, m1 = slope(i) * h, slope(i + 1) * h
            t2, t3 = t * t, t * t * t
            out.append((2 * t3 - 3 * t2 + 1) * a[k] + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * b[k] + (t3 - t2) * m1)
        return out

    def raw(self, th, y):
        rx, rz, off = self.at(y)
        return Vector((math.sin(th) * rx, y, math.cos(th) * rz + off))

    def point(self, th, y, off=0.0):
        """Point at angle th (0 = front) and height y, pushed out by off."""
        c = self.raw(th, y)
        e = 0.004
        du = self.raw(th + 0.01, y) - self.raw(th - 0.01, y)
        dv = self.raw(th, min(self.y1, y + e)) - self.raw(th, max(self.y0, y - e))
        n = dv.cross(du) * -1
        n = n.normalized() if n.length > 1e-9 else Vector((0, 1, 0))
        if n.dot(Vector((math.sin(th), 0, math.cos(th)))) < -0.2:
            n = -n
        c = c + n * off
        return P(*c)


def band(bm, bean, lo, hi, off, nu=36, nv=8, lip=0.014, uv=(6, 6), mat_index=0):
    """A sleeve of cloth around the bean between heights lo and hi (numbers or fn(theta)) with turned-in hems."""
    flo = lo if callable(lo) else (lambda th: lo)
    fhi = hi if callable(hi) else (lambda th: hi)
    fo = off if callable(off) else (lambda th, t: off)
    n = nv + 2

    def f(u, v):
        th = u * TAU - math.pi
        k = round(v * n)
        t = max(0.0, min(1.0, (k - 1) / nv))
        o = fo(th, t) - (lip if k in (0, n) else 0)
        return bean.point(th, flo(th) + (fhi(th) - flo(th)) * t, o)
    before = set(bm.faces)

    def uvf(u, v):
        t = max(0.0, min(1.0, (v * n - 1) / nv))
        return (u * uv[0], (flo(0) + (fhi(0) - flo(0)) * t) * uv[1])
    grid(bm, f, nu, n, uv=uvf)
    for fc in bm.faces:
        if fc not in before:
            fc.material_index = mat_index


def patch(bm, bean, poly, off=0.012, thick=0.012, step=0.03, mat_index=0, th0=0.0):
    """Flat outline (x along the surface, y height) wrapped onto the bean as a thick piece of cloth."""
    t = bmesh.new()
    t.faces.new([t.verts.new((x, y, 0)) for x, y in poly])
    xs, ys = [p[0] for p in poly], [p[1] for p in poly]
    for axis, lo, hi in ((0, min(xs), max(xs)), (1, min(ys), max(ys))):
        k = max(1, round((hi - lo) / step))
        for i in range(1, k):
            co, no = [0, 0, 0], [0, 0, 0]
            co[axis], no[axis] = lo + (hi - lo) * i / k, 1
            bmesh.ops.bisect_plane(t, geom=t.verts[:] + t.edges[:] + t.faces[:], plane_co=co, plane_no=no)
    t.normal_update()
    if t.faces[:][0].normal.z < 0:
        bmesh.ops.reverse_faces(t, faces=t.faces[:])
    t.verts.index_update()
    t.verts.ensure_lookup_table()
    boundary = [(e.verts[0].index, e.verts[1].index) for f in t.faces for lp in f.loops for e in [lp.edge] if e.is_boundary]

    def place(co, o):
        th = th0 + co.x / max(0.05, bean.at(co.y)[0])
        return bean.point(th, co.y, o)
    top = [bm.verts.new(place(v.co, off + thick)) for v in t.verts]
    # The rim sits slightly wider and lower, which reads as a rolled edge
    low = {i: bm.verts.new(place(t.verts[i].co, off - 0.006)) for e in boundary for i in e}
    layer = bm.loops.layers.uv.verify()
    new = []
    for f in t.faces:
        nf = bm.faces.new([top[v.index] for v in f.verts])
        for lp, v in zip(nf.loops, f.verts):
            lp[layer].uv = (v.co.x * 3.2, v.co.y * 6)
        new.append(nf)
    for a, b in boundary:
        new.append(bm.faces.new((top[a], top[b], low[b], low[a])))
    bmesh.ops.recalc_face_normals(bm, faces=new)
    # Make sure the outside faces out
    f = new[0]
    c = f.calc_center_median()
    if f.normal.dot(Vector((c.x, c.y, 0))) < 0:
        bmesh.ops.reverse_faces(bm, faces=new)
    for nf in new:
        nf.material_index = mat_index
    t.free()


# ---------------------------------------------------------------- rig
def make_rig(name, coll):
    arm = bpy.data.armatures.new(name)
    rig = bpy.data.objects.new(name, arm)
    coll.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")

    # Every bone points straight up, so the game can use plain x/y/z rotations on them.
    def bone(n, pos, parent=None, length=0.1):
        b = arm.edit_bones.new(n)
        b.head = P(*pos)
        b.tail = P(pos[0], pos[1] + length, pos[2])
        b.roll = 0
        if parent:
            b.parent = arm.edit_bones[parent]
    bone("root", (0, 0, 0))
    bone("body", (0, 0.36, 0), "root", 0.3)
    bone("head", (0, HEAD_Y, 0), "body", 0.2)
    bone("eyes", (0, EYE_Y, 0.2), "head", 0.05)
    bone("brows", (0, EYE_Y + 0.11, 0.2), "head", 0.05)
    bone("mouth", (0, 1.068, 0.235), "head", 0.05)
    for s, n in ((-1, "L"), (1, "R")):
        bone("arm" + n, (s * 0.268, SHOULDER_Y, 0), "body")
        bone("fore" + n, (s * 0.268, SHOULDER_Y - ELBOW, 0), "arm" + n)
        bone("leg" + n, (s * HIP[0], HIP[1], 0), "root")
        bone("shin" + n, (s * HIP[0], HIP[1] - KNEE, 0), "leg" + n)
    bpy.ops.object.mode_set(mode="OBJECT")
    return rig


def skin_to(o, rig, fn):
    """fn(x, y, z) in game axes -> {bone: weight}"""
    groups = {}
    for v in o.data.vertices:
        w = fn(v.co.x, v.co.z, -v.co.y)
        for b, k in w.items():
            if k > 0.001:
                if b not in groups:
                    groups[b] = o.vertex_groups.new(name=b)
                groups[b].add([v.index], k, "REPLACE")
    o.parent = rig
    m = o.modifiers.new("Armature", "ARMATURE")
    m.object = rig


def only(b):
    return lambda x, y, z: {b: 1}


def arm_w(x, y, z):
    s = "L" if x < 0 else "R"
    k = smooth(-0.04, 0.04, (SHOULDER_Y - ELBOW) - y)
    return {"arm" + s: 1 - k, "fore" + s: k}


def leg_w(x, y, z):
    s = "L" if x < 0 else "R"
    k = smooth(-0.035, 0.035, (HIP[1] - KNEE) - y)
    return {"leg" + s: 1 - k, "shin" + s: k}


def skirt_w(x, y, z):
    k = 1 - smooth(0.27, 0.47, y)
    k *= 0.35 + 0.5 * smooth(-0.15, 0.2, z)
    r = smooth(-0.16, 0.16, x)
    return {"body": 1 - k, "legL": k * (1 - r), "legR": k * r}


# ---------------------------------------------------------------- parts
def build_parts(kind, prof, rig, coll):
    bean = Bean(prof)
    pre = kind + "_"
    M = material
    skin = M("Skin", "#6b3f22", 0.52)
    hairm = M("Hair", "#1b1210", 0.92)
    white = M("White", "#fbfbfb", 0.55)
    shirt = M("Shirt", "#fbfbfb", 0.62)
    lower = M("Lower", "#2e5fa8", 0.68)
    ging = M("Gingham", image=os.path.join(TEX, "gingham.png"), rough=0.7)
    black = M("Black", "#151515", 0.28)
    iris = M("Iris", "#4a2a12", 0.3)
    mouthm = M("Mouth", "#5a1f1a", 0.5)
    tongue = M("Tongue", "#d9675f", 0.5)
    accent = M("Accent", "#2e86de", 0.45)
    tiem = M("Tie", "#1d3557", 0.55)
    gold = M("Gold", "#f2c230", 0.35)
    shoe = M("Shoe", "#17181c", 0.25)
    wrap = M("Wrap", "#1e8449", 0.7)
    parts = {}

    def part(name, bm, mats, weights, shade=True):
        o = obj_from_bm(pre + name, bm, mats, shade, coll)
        skin_to(o, rig, weights)
        parts[name] = o
        return o

    # ------------------------------------------------ head: dome, ears, nose and cheeks fused together
    bm = bmesh.new()
    y0 = 0.86
    ys = [y0 + (bean.y1 - y0) * (1 - (1 - i / 16) ** 1.7) for i in range(17)]
    # The neck narrows under the collar, so it can never poke through a shirt
    tuck = lambda y: -0.045 * (1 - smooth(0.9, 0.975, y))
    grid(bm, lambda u, v: bean.point(u * TAU, ys[round(v * 16)], tuck(ys[round(v * 16)])), 36, 16, cap0=True, cap1=True)
    for s in (-1, 1):
        ellipsoid(bm, (s * 0.262, 1.135, -0.01), (0.034, 0.058, 0.045))
        c = bean.point(s * 0.62, 1.085, -0.02)
        ellipsoid(bm, (c.x, c.z, -c.y), (0.06, 0.045, 0.04))
    ellipsoid(bm, (0, 1.118, 0.246), (0.036, 0.026, 0.03))
    fix_normals(bm)
    head = obj_from_bm(pre + "head", bm, skin, True, coll)
    blob(head, 0.011, 5, 1200)
    skin_to(head, rig, only("head"))
    parts["head"] = head

    # ------------------------------------------------ eyes
    def eye_parts(rad, z_push, open_lid):
        whites, irises, pupils, glints = (bmesh.new() for _ in range(4))
        lids = bmesh.new()
        for s in (-1, 1):
            c = bean.point(s * 0.40, EYE_Y, z_push)
            m = Matrix.Translation(c) @ Matrix.Rotation(s * 0.26, 4, "Z") @ Matrix.Rotation(-0.10, 4, "X")
            bmesh.ops.create_uvsphere(whites, u_segments=18, v_segments=11, radius=1,
                                      matrix=m @ Matrix.Diagonal((rad, rad * 0.62, rad * 1.12, 1)), calc_uvs=True)

            def cap(tb, ang, lift, dx=0.0, dy=0.0, seg=18, rings=3):
                def f(u, v):
                    a = ang * (0.02 + 0.98 * v)
                    d = Vector((math.sin(a) * math.cos(u * TAU) + dx, -math.cos(a), math.sin(a) * math.sin(u * TAU) + dy)).normalized()
                    return m @ Vector((d.x * (rad + lift), d.y * (rad * 0.62 + lift), d.z * (rad * 1.12 + lift)))
                grid(tb, f, seg, rings, cap0=True, flip=True)
            inward = -s * 0.10
            cap(irises, 0.64, 0.0018, inward, 0.0)
            cap(pupils, 0.37, 0.0034, inward, 0.0, 14, 2)
            cap(glints, 0.13, 0.0052, inward + 0.17, 0.2, 8, 1)
            cap(glints, 0.06, 0.0050, inward - 0.15, -0.17, 8, 1)
            t = bmesh.new()
            bmesh.ops.create_uvsphere(t, u_segments=18, v_segments=11, radius=1,
                                      matrix=Matrix.Diagonal((rad * 1.06, rad * 0.69, rad * 1.17, 1)), calc_uvs=True)
            bmesh.ops.bisect_plane(t, geom=t.verts[:] + t.edges[:] + t.faces[:], plane_co=(0, 0, rad * open_lid),
                                   plane_no=(s * 0.12, 0.25, 1), clear_inner=True)
            rim = [e for e in t.edges if e.is_boundary]
            ext = bmesh.ops.extrude_edge_only(t, edges=rim)
            for v in ext["geom"]:
                if isinstance(v, bmesh.types.BMVert):
                    v.co *= 0.9
            t.transform(m)
            me = bpy.data.meshes.new("tmp")
            t.to_mesh(me)
            t.free()
            lids.from_mesh(me)
            bpy.data.meshes.remove(me)
        for b in (whites, irises, pupils, glints, lids):
            fix_normals(b)
        for b in (irises, pupils, glints):   # open caps: point them at the viewer
            for f in b.faces:
                if f.normal.y > 0:
                    f.normal_flip()
        part("eyeWhites", whites, white, only("eyes"))
        part("irises", irises, iris, only("eyes"))
        part("pupils", pupils, black, only("eyes"))
        part("glints", glints, white, only("eyes"))
        part("lids", lids, skin, only("eyes"))
    eye_parts(0.083 if kind == "s" else 0.076, 0.004, 0.72 if kind == "s" else 0.5)

    bm = bmesh.new()
    for s in (-1, 1):
        pts, rr = [], []
        for i in range(7):
            t = i / 6
            th = s * (0.2 + 0.42 * t)
            y = EYE_Y + 0.112 + 0.018 * math.sin(t * math.pi * 0.9) - (0.0 if kind == "s" else 0.012 * (1 - t))
            c = bean.point(th, y, 0.004)
            pts.append((c.x, c.z, -c.y))
            rr.append((0.0095 if kind == "s" else 0.013) * (0.65 + 0.5 * math.sin(math.pi * min(1, t + 0.15))))
        tube(bm, pts, rr, 8)
    fix_normals(bm)
    part("brows", bm, hairm, only("brows"))

    # Open smile; the game squashes the mouth bone for a closed one
    bm = bmesh.new()
    pts = [(-0.058 + 0.116 * i / 8, 1.082 - 0.010 * math.sin(math.pi * i / 8)) for i in range(9)]
    pts += [(0.058 * math.cos(a), 1.082 - 0.055 * math.sin(a)) for a in [math.pi * i / 10 for i in range(1, 10)]]
    patch(bm, bean, pts, 0.001, 0.0035, 0.02, 0)
    tn = [(0.032 * math.cos(a), 1.041 + 0.012 * math.sin(a)) for a in [TAU * i / 12 for i in range(12)]]
    patch(bm, bean, tn, 0.004, 0.003, 0.03, 1)
    part("mouth", bm, [mouthm, tongue], only("mouth"))

    # ------------------------------------------------ arms and hands
    def arm_blob(name, skinny):
        bm = bmesh.new()
        for s in (-1, 1):
            x0 = s * 0.268
            tube(bm, [(x0, SHOULDER_Y - d, 0) for d in (0, 0.08, 0.17, 0.25, 0.30)], [0.066, 0.062, 0.055, 0.047, 0.043], 14)
            hy = SHOULDER_Y - 0.345
            ellipsoid(bm, (x0, hy, 0.002), (0.034, 0.05, 0.05))
            for i, (dz, ln) in enumerate(((0.036, 0.047), (0.012, 0.055), (-0.012, 0.052), (-0.034, 0.04))):
                tube(bm, [(x0, hy - 0.025, dz), (x0 - s * 0.004, hy - 0.03 - ln * 0.6, dz * 1.12), (x0 - s * 0.014, hy - 0.03 - ln, dz * 1.12)],
                     [0.0165, 0.0155, 0.014], 8)
            tube(bm, [(x0 - s * 0.005, hy + 0.012, 0.03), (x0 - s * 0.012, hy - 0.008, 0.062), (x0 - s * 0.016, hy - 0.034, 0.072)], [0.018, 0.0175, 0.015], 8)
        fix_normals(bm)
        o = obj_from_bm(pre + name, bm, skin, True, coll)
        blob(o, 0.0065, 3, 1300)
        skin_to(o, rig, arm_w)
        parts[name] = o
    arm_blob("arms", True)

    def sleeves(name, length, mats, flare=0.012, cuff=None):
        bm = bmesh.new()
        for s in (-1, 1):
            x0 = s * 0.268
            prof_ = [(-0.075, 0.03), (-0.066, 0.055), (-0.045, 0.078), (-0.015, 0.09), (0.03, 0.09)]
            n = max(3, round(length / 0.035))
            end = 0.081 + flare if length < 0.2 else 0.062
            prof_ += [(0.03 + (length - 0.03) * i / n, 0.09 + (end - 0.09) * i / n) for i in range(1, n + 1)]
            prof_ += [(length + 0.004, end - 0.006), (length - 0.012, end - 0.016)]
            m = len(prof_) - 1

            def f(u, v):
                d, r = prof_[round(v * m)]
                return P(x0 + math.sin(u * TAU) * r, SHOULDER_Y - d, math.cos(u * TAU) * r)
            grid(bm, f, 14, m, cap0=True, uv=lambda u, v: (u * 4, v * 2.2))
            if cuff:
                lo = length - cuff
                c = [(lo - 0.002, 0.0), (lo, 0.006), (length, 0.006), (length + 0.007, 0.0), (length - 0.01, -0.012)]
                base = lambda d: 0.09 + (end - 0.09) * max(0, (d - 0.03) / (length - 0.03))

                def g(u, v):
                    d, o = c[round(v * 4)]
                    r = base(min(d, length)) + o
                    return P(x0 + math.sin(u * TAU) * r, SHOULDER_Y - d, math.cos(u * TAU) * r)
                before = set(bm.faces)
                grid(bm, g, 14, 4)
                for fc in bm.faces:
                    if fc not in before:
                        fc.material_index = 1
        fix_normals(bm)
        part(name, bm, mats, arm_w)

    neck = lambda th: 0.99 + 0.03 * (1 - math.cos(th)) / 2 - 0.035 * max(0, math.cos(th)) ** 6
    # ------------------------------------------------ shirts
    def torso(name, mats, off=0.012, lo=0.42, hi=neck, uv=(6, 5)):
        bm = bmesh.new()
        band(bm, bean, lo, hi, off, 30, 8, uv=uv)
        fix_normals(bm)
        part(name, bm, mats, only("body"))

    torso("shirt", shirt)
    sleeves("sleevesShort", 0.135, [shirt, shirt], cuff=0.026)
    if kind == "t":
        sleeves("sleevesLong", 0.285, [shirt, shirt], cuff=0.04)

    def collar(name, mats):
        bm = bmesh.new()
        band(bm, bean, lambda th: neck(th) - 0.028, lambda th: neck(th) + 0.022, 0.022, 32, 3, lip=0.02)
        for s in (-1, 1):
            y = neck(0)
            pts = [(s * 0.002, y + 0.018), (s * 0.13, y + 0.034), (s * 0.15, y - 0.004), (s * 0.088, y - 0.082)]
            patch(bm, bean, pts if s > 0 else pts[::-1], 0.022, 0.013, 0.03)
        part(name, bm, mats, only("body"))
    collar("collar", white if kind == "s" else shirt)

    bm = bmesh.new()   # placket, buttons and breast pocket
    patch(bm, bean, [(-0.017, 0.46), (0.017, 0.46), (0.017, neck(0) - 0.02), (-0.017, neck(0) - 0.02)], 0.012, 0.004, 0.05)
    for y in (0.60, 0.70, 0.80, 0.88):
        c = bean.point(0, y, 0.018)
        ellipsoid(bm, (c.x, c.z, -c.y), (0.0085, 0.0085, 0.004), 10, 6)
    patch(bm, bean, [(0.075, 0.76), (0.115, 0.745), (0.155, 0.76), (0.155, 0.845), (0.075, 0.845)], 0.012, 0.005, 0.04)
    part("shirtTrim", bm, shirt, only("body"))
    bm = bmesh.new()   # school crest on the pocket
    patch(bm, bean, [(0.095, 0.775), (0.115, 0.762), (0.135, 0.775), (0.137, 0.815), (0.093, 0.815)], 0.017, 0.004, 0.04, 0)
    patch(bm, bean, [(0.105, 0.784), (0.115, 0.776), (0.125, 0.784), (0.115, 0.806)], 0.021, 0.0025, 0.04, 1)
    part("crest", bm, [accent, gold], only("body"))

    bm = bmesh.new()   # tie
    y = neck(0)
    patch(bm, bean, [(-0.026, y + 0.004), (0.026, y + 0.004), (0.017, y - 0.036), (-0.017, y - 0.036)], 0.034, 0.016, 0.03)
    patch(bm, bean, [(-0.015, y - 0.034), (0.015, y - 0.034), (0.038, 0.66), (0, 0.615), (-0.038, 0.66)], 0.02, 0.012, 0.04)
    part("tie", bm, tiem, only("body"))

    if kind == "s":   # sleeveless pullover with a deep V and striped hems
        vee = lambda th: neck(th) - 0.012 - 0.16 * max(0, 1 - abs(th) / 0.52)
        bm = bmesh.new()
        band(bm, bean, 0.55, vee, 0.024, 40, 8, lip=0.02)
        band(bm, bean, lambda th: vee(th) - 0.012, lambda th: vee(th) + 0.004, 0.028, 40, 2, lip=0.02, mat_index=1)
        band(bm, bean, 0.545, 0.58, 0.029, 30, 2, mat_index=1)
        fix_normals(bm)
        part("vest", bm, [tiem, gold], only("body"))

        # The prefect's blazer: open lapels over the shirt and tie, gold buttons, crest and badge. It takes the
        # "Lower" colour, so it always matches the uniform's shorts, skirt or trousers.
        edge = lambda th: neck(th) - 0.006 - 0.25 * max(0, 1 - abs(th) / 0.5)

        def stud(at, r, seg, rings):
            c = bean.point(at[0], at[1], at[2])
            for v in ellipsoid(bm, (c.x, c.z, -c.y), r, seg, rings):
                for fc in v.link_faces:
                    fc.material_index = 1
        bm = bmesh.new()
        band(bm, bean, 0.405, edge, lambda th, t: 0.036 + 0.012 * (1 - t) ** 2, 44, 9, lip=0.022)
        for sd in (-1, 1):
            pts = [(0.132, 0.982), (0.186, 0.925), (0.158, 0.888), (0.184, 0.868), (0.012, 0.69), (-0.004, 0.712)]
            pts = [(sd * x, y) for x, y in pts]
            patch(bm, bean, pts if sd > 0 else pts[::-1], 0.034, 0.013, 0.03)
            flap = [(sd * 0.11, 0.525), (sd * 0.205, 0.525), (sd * 0.205, 0.49), (sd * 0.11, 0.49)]
            patch(bm, bean, flap if sd < 0 else flap[::-1], 0.04, 0.008, 0.04)
        patch(bm, bean, [(0.014, 0.415), (0.024, 0.415), (0.024, 0.69), (0.014, 0.69)], 0.038, 0.005, 0.04)
        for y in (0.645, 0.55):
            stud((-0.03, y, 0.046), (0.017, 0.017, 0.009), 12, 7)
        patch(bm, bean, [(0.128, 0.735), (0.165, 0.712), (0.202, 0.735), (0.204, 0.808), (0.126, 0.808)], 0.038, 0.007, 0.03, 1)
        patch(bm, bean, [(0.138, 0.741), (0.165, 0.724), (0.192, 0.741), (0.193, 0.799), (0.137, 0.799)], 0.044, 0.005, 0.03, 2)
        stud((-0.60, 0.79, 0.045), (0.03, 0.03, 0.013), 14, 8)
        fix_normals(bm)
        part("blazer", bm, [lower, gold, white], only("body"))
        sleeves("sleevesBlazer", 0.282, [lower, lower], cuff=0.03)

    # ------------------------------------------------ lower half
    def pelvis(name, mats, top=0.545):
        bm = bmesh.new()
        n = 9

        def f(u, v):
            k = round(v * (n + 1))
            y = bean.y0 + (top - bean.y0) * min(1, k / n) ** 1.5
            return bean.point(u * TAU, y, 0.024 - (0.018 if k > n else 0))
        grid(bm, f, 30, n + 1, cap0=True, uv=lambda u, v: (u * 6, v * 1.5))
        band(bm, bean, top - 0.036, top + 0.004, 0.029, 30, 2, mat_index=1)
        fix_normals(bm)
        c = bean.point(0, top - 0.016, 0.033)
        rbox(bm, (0.05, 0.034, 0.012), (c.x, c.z, -c.y), 0.005, 2, mat_index=2)
        part(name, bm, mats, only("body"))
    pelvis("pelvis", [lower, black, gold])

    def legs(name, bottom, r0, r1, mat, close=False):
        bm = bmesh.new()
        for s in (-1, 1):
            x0 = s * HIP[0]
            top = 0.06
            n = max(5, round((HIP[1] - bottom) / 0.032))
            prof_ = [(-top, r0 * 0.5), (-top * 0.7, r0 * 0.8), (-0.01, r0)]
            prof_ += [((HIP[1] - bottom) * i / n, r0 + (r1 - r0) * i / n) for i in range(1, n + 1)]
            if not close:
                prof_ += [(HIP[1] - bottom + 0.004, r1 - 0.006), (HIP[1] - bottom - 0.014, r1 - 0.018)]
            m = len(prof_) - 1

            def f(u, v):
                d, r = prof_[round(v * m)]
                return P(x0 + math.sin(u * TAU) * r, HIP[1] - d, math.cos(u * TAU) * r)
            grid(bm, f, 14, m, cap0=True, cap1=close, uv=lambda u, v: (u * 2, v * 2))
        fix_normals(bm)
        part(name, bm, mat, leg_w)
    legs("legsBare", 0.05, 0.085, 0.062, skin, True)
    legs("legsShorts", 0.195, 0.122, 0.128, lower)
    legs("legsTrousers", 0.055, 0.121, 0.1, lower)

    bm = bmesh.new()   # socks with a stripe
    for s in (-1, 1):
        x0 = s * HIP[0]
        sp = [(0.05, 0.068), (0.09, 0.071), (0.125, 0.0745), (0.152, 0.079), (0.158, 0.074), (0.15, 0.066)]

        def f(u, v):
            y, r = sp[round(v * 5)]
            return P(x0 + math.sin(u * TAU) * r, y, math.cos(u * TAU) * r)
        before = set(bm.faces)
        rows = grid(bm, f, 16, 5)
        for fc in bm.faces:
            if fc not in before and 0.09 < fc.calc_center_median().z < 0.125:
                fc.material_index = 1
    fix_normals(bm)
    part("socks", bm, [white, accent], leg_w)

    bm = bmesh.new()   # polished lace-up shoes
    for s in (-1, 1):
        x0 = s * HIP[0]
        # upper
        def f(u, v):
            a, b = u * TAU, v * math.pi / 2
            rz = 0.128 if math.cos(a) > 0 else 0.092
            toe = max(0, math.cos(a))
            h = 0.105 - 0.028 * toe * math.cos(b)
            wide = 0.079 + 0.006 * toe
            return P(x0 + math.sin(a) * wide * math.cos(b) ** 0.75, 0.022 + h * math.sin(b) ** 1.1 * 0.72, 0.022 + math.cos(a) * rz * math.cos(b) ** 0.7)
        grid(bm, lambda u, v: f(u, min(v, 0.985)), 16, 5, cap1=True)
        # sole
        def g(u, v):
            a = u * TAU
            k = round(v * 3)
            y, o = ((0.0, -0.004), (0.004, 0.006), (0.024, 0.007), (0.028, -0.004))[k]
            rz = 0.128 if math.cos(a) > 0 else 0.092
            return P(x0 + math.sin(a) * (0.079 + 0.006 * max(0, math.cos(a)) + o), y, 0.022 + math.cos(a) * (rz + o))
        before = set(bm.faces)
        grid(bm, g, 16, 3, cap0=True)
        for fc in bm.faces:
            if fc not in before:
                fc.material_index = 1
        for i in range(2):   # laces
            z, y = 0.076 - i * 0.024, 0.079 + i * 0.012
            tube(bm, [(x0 - 0.028, y - 0.006, z), (x0, y + 0.004, z), (x0 + 0.028, y - 0.006, z)], [0.0055] * 3, 6)
    fix_normals(bm)
    part("shoes", bm, [shoe, black], leg_w)

    def skirt(name, mats, pleats, hem, wide, waist=0.56, du=14, dv=3.6):
        bm = bmesh.new()
        nu, nv = (pleats * 4 if pleats else 40), 9

        def f(u, v):
            th = u * TAU
            k = round(v * (nv + 2))
            t = 1 - max(0, min(1, (k - 2) / nv))     # 1 at the hem
            y = waist + (hem - waist) * t
            b = bean.point(th, max(y, 0.5), 0.022)
            flat = Vector((b.x, b.y, 0))
            r = flat.length + wide * t ** 1.25
            if pleats:
                r += (0.013 * t ** 0.7) * (1 if (round(u * nu) % 4) < 2 else -1)
            else:
                r += 0.012 * t * math.cos(th * 9)
            if k == 0:
                y, r = y + 0.05, r - 0.03
            elif k == 1:
                r -= 0.012
            d = flat.normalized()
            return Vector((d.x * r, d.y * r, y))
        grid(bm, f, nu, nv + 2, uv=lambda u, v: (u * du, v * dv))
        band(bm, bean, waist - 0.03, waist + 0.014, 0.031, 36, 2, uv=(7, 6), mat_index=1)
        fix_normals(bm)
        part(name, bm, mats, skirt_w)
    skirt("skirtPleated", [lower, lower], 16, 0.235, 0.055)

    # Everyone in a skirt or dress wears shorts of the same colour underneath
    if kind == "s":
        skirt("skirtGingham", [ging, white], 0, 0.225, 0.075)
        torso("dressTop", ging, 0.013, 0.5, uv=(14, 11.4))
        sleeves("sleevesDress", 0.125, [ging, white], 0.018, cuff=0.024)
        bm = bmesh.new()   # pinafore bib and straps
        patch(bm, bean, [(-0.125, 0.54), (0.125, 0.54), (0.115, 0.80), (-0.115, 0.80)], 0.016, 0.012, 0.045)
        for s in (-1, 1):
            band_pts = [(s * 0.09, 0.77), (s * 0.125, 0.77), (s * 0.135, 0.985), (s * 0.10, 0.985)]
            patch(bm, bean, band_pts if s > 0 else band_pts[::-1], 0.018, 0.013, 0.05)
            back = [(s * 0.02, 0.55), (s * 0.06, 0.55), (s * 0.135, 0.985), (s * 0.10, 0.985)]
            patch(bm, bean, back if s > 0 else back[::-1], 0.018, 0.013, 0.05, th0=math.pi)
            c = bean.point(s * 0.107 / 0.29, 0.785, 0.036)
            ellipsoid(bm, (c.x, c.z, -c.y), (0.013, 0.013, 0.007), 10, 6)
        part("pinaforeBib", bm, ging, only("body"))
        bm = bmesh.new()   # satchel on the back
        c = bean.point(math.pi, 0.72, 0.05)
        rbox(bm, (0.27, 0.29, 0.13), (0, 0.72, -c.y - 0.035), 0.05, 3)
        rbox(bm, (0.21, 0.13, 0.05), (0, 0.665, -c.y - 0.112), 0.022, 2, mat_index=1)
        for s in (-1, 1):
            for th0, ys_ in ((0, (0.62, 0.955)), (math.pi, (0.8, 0.955))):
                q = [(s * 0.135, ys_[0]), (s * 0.168, ys_[0]), (s * 0.15, ys_[1]), (s * 0.115, ys_[1])]
                patch(bm, bean, q if s > 0 else q[::-1], 0.02, 0.014, 0.05, mat_index=1, th0=th0)
        part("backpack", bm, [accent, tiem], only("body"))
    else:
        skirt("dressSkirt", [shirt, wrap], 0, 0.15, 0.06, du=7, dv=2.1)
        bm = bmesh.new()   # round glasses
        for s in (-1, 1):
            c = bean.point(s * 0.385, EYE_Y - 0.004, 0.064)
            m = Matrix.Translation(c) @ Matrix.Rotation(s * 0.2, 4, "Z")
            grid(bm, lambda u, v: m @ Vector(((0.087 + 0.0085 * math.cos(v * TAU)) * math.cos(u * TAU), 0.0085 * math.sin(v * TAU),
                                              (0.090 + 0.0085 * math.cos(v * TAU)) * math.sin(u * TAU))), 26, 8)
            side = m @ Vector((s * 0.09, 0, 0.01))
            tube(bm, [(side.x, side.z, -side.y), (s * 0.255, EYE_Y, 0.13), (s * 0.275, EYE_Y - 0.01, 0.0)], [0.007] * 3, 6)
        a, b = (bean.point(q * 0.05, EYE_Y + 0.01, 0.068) for q in (-1, 1))
        tube(bm, [(a.x - 0.008, a.z, -a.y - 0.004), (0, a.z + 0.012, -a.y + 0.004), (b.x + 0.008, b.z, -b.y - 0.004)], [0.007] * 3, 6)
        fix_normals(bm)
        part("glasses", bm, black, only("head"))
        bm = bmesh.new()   # register carried in the left hand
        x0 = -0.268 - 0.038
        rbox(bm, (0.036, 0.235, 0.18), (x0, 0.555, 0.03), 0.008, 2, mat_index=0)
        rbox(bm, (0.026, 0.22, 0.176), (x0, 0.555, 0.037), 0.003, 1, mat_index=1)
        part("book", bm, [M("Book", "#c0392b", 0.6), white], only("foreL"))
        bm = bmesh.new()   # wristwatch
        x0, y = 0.268, SHOULDER_Y - 0.297
        grid(bm, lambda u, v: P(x0 + math.sin(u * TAU) * (0.049 + (0.006 if 0 < v < 1 else -0.004)), y + (v - 0.5) * 0.024, math.cos(u * TAU) * (0.049 + (0.006 if 0 < v < 1 else -0.004))), 16, 3)
        ellipsoid(bm, (x0 + 0.056, y, 0), (0.008, 0.021, 0.021), 14, 8)
        fix_normals(bm)
        for fc in bm.faces:
            if fc.calc_center_median().x > x0 + 0.056:
                fc.material_index = 1
        part("watch", bm, [gold, white], only("foreR"))

    # ------------------------------------------------ hair
    def hairline(front=1.318, side=1.17, nape=1.03):
        def f(th):
            temple = smooth(0.55, 1.05, abs(th))
            y = front + (side - front) * temple
            return y + (nape - side) * smooth(1.75, 2.5, abs(th))
        return f

    def shell(bm, line, depth, nu=26, nv=7, rise=0.3, top=None, shape=None):
        def f(u, v):
            th = u * TAU - math.pi
            y = line(th) + (bean.y1 - line(th)) * (1 - (1 - v) ** 1.6)
            k = min(1.0, v / rise)
            o = -0.004 + (depth + 0.004) * math.sin(k * math.pi / 2) ** 0.8
            if shape:
                o += shape(th, v) * k
            p = bean.point(th, y, o)
            if top and p.z > top:
                p.z = top + (p.z - top) * 0.12
            return p
        grid(bm, f, nu, nv, cap1=True)

    def hair(name, fill, mats=None):
        bm = bmesh.new()
        fill(bm)
        fix_normals(bm)
        part("hair_" + name, bm, mats or hairm, only("head"))

    def fuzz(amp, freq):
        def s(th, v):
            r = 1 - v
            return amp * noise.noise(Vector((math.sin(th) * r, math.cos(th) * r, v)) * freq)
        return s
    line = hairline()
    hair("short", lambda bm: shell(bm, hairline(1.328, 1.2, 1.06), 0.013))
    if kind == "s":
        hair("crop", lambda bm: shell(bm, line, 0.026, shape=fuzz(0.006, 14)))
        hair("afro", lambda bm: shell(bm, hairline(1.322, 1.18, 1.02), 0.12, 26, 9, 0.42, shape=fuzz(0.03, 4.5)))
        hair("flattop", lambda bm: shell(bm, line, 0.10, 26, 10, 0.5, top=1.475, shape=lambda th, v: -0.07 * (1 - smooth(0.2, 0.6, v))))

        def puffs(bm):
            shell(bm, line, 0.02, 28, 7, shape=lambda th, v: -0.013 * math.exp(-(min(abs(th), math.pi - abs(th)) / 0.09) ** 2) * (1 - v))
            for s in (-1, 1):
                lumpy(bm, (s * 0.205, 1.40, -0.04), 0.115, 0.13, 6, 2)
                n0 = len(bm.faces)
                before = set(bm.faces)
                c, d = Vector((s * 0.15, 1.337, -0.03)), Vector((s * 0.6, 0.75, 0)).normalized()
                a, b = Vector((0, 0, 1)), d.cross(Vector((0, 0, 1)))
                grid(bm, lambda u, v: P(*(c + (a * math.cos(u * TAU) + b * math.sin(u * TAU)) * (0.055 + 0.016 * math.cos(v * TAU)) + d * 0.016 * math.sin(v * TAU))), 12, 5)
                for fc in bm.faces:
                    if fc not in before:
                        fc.material_index = 1
        hair("puffs", puffs, [hairm, accent])

        def bun(bm):
            shell(bm, line, 0.02, 28, 7, shape=lambda th, v: 0.006 * math.cos(th * 12) * (1 - v))
            lumpy(bm, (0, 1.465, -0.05), 0.098, 0.12, 7, 2, squash=(1, 0.9, 1))
            before = set(bm.faces)
            grid(bm, lambda u, v: P(math.cos(u * TAU) * (0.066 + 0.017 * math.cos(v * TAU)), 1.402 + 0.017 * math.sin(v * TAU), -0.05 + math.sin(u * TAU) * (0.066 + 0.017 * math.cos(v * TAU))), 12, 5)
            for fc in bm.faces:
                if fc not in before:
                    fc.material_index = 1
        hair("bun", bun, [hairm, accent])

        def braids(bm):
            shell(bm, line, 0.02, 30, 5, shape=lambda th, v: 0.011 * (abs(math.cos(th * 7.5)) - 0.5) * (1 - v * 0.7))
            for i in range(9):
                th = math.pi + (i - 4) * 0.33
                a = bean.point(th, 1.10, 0.012)
                x, z = a.x, -a.y
                ln = 0.20 - 0.012 * abs(i - 4)
                k = 4
                pts = [(x * (1 + 0.012 * j), 1.10 - ln * j / k, z * (1 + 0.02 * j)) for j in range(k + 1)]
                tube(bm, pts, [0.0185 + 0.0045 * (1 if j % 2 else -1) for j in range(k + 1)], 5, False)
                before = set(bm.faces)
                x, y, z = pts[-1]
                ellipsoid(bm, (x, y - 0.018, z), (0.019, 0.017, 0.019), 6, 4)
                for fc in bm.faces:
                    if fc not in before:
                        fc.material_index = 1
        hair("braids", braids, [hairm, accent])

        def bantu(bm):
            shell(bm, line, 0.014, 24, 6)
            spots = [(0, 1.345), (0.95, 1.31), (-0.95, 1.31), (1.95, 1.27), (-1.95, 1.27), (2.75, 1.33), (-2.75, 1.33), (math.pi, 1.17)]
            for th, y in spots + [(0, 1.412)]:
                c = bean.point(th, y, 0.012)
                n = (bean.point(th, y, 0.05) - c).normalized()
                q = c + n * 0.012
                ellipsoid(bm, (q.x, q.z, -q.y), (0.056, 0.05, 0.056), 8, 5)
                q = c + n * 0.052
                ellipsoid(bm, (q.x, q.z, -q.y), (0.031, 0.029, 0.031), 7, 4)
        hair("bantu", bantu)
    else:
        def ring(bm):   # what is left on top of a hard-working teacher
            lo = hairline(1.2, 1.17, 1.05)

            def f(u, v):
                th = (u * 2 - 1) * (math.pi - 1.12) + math.pi
                t = math.sin(v * math.pi)
                edge = min(1, min(u, 1 - u) * 9)
                w = ((th + math.pi) % TAU) - math.pi
                return bean.point(th, lo(w) + (1.265 - lo(w)) * v, -0.006 + 0.03 * t ** 0.7 * edge)
            grid(bm, f, 20, 4, wrap=False)
        hair("bald", ring)

        def gele(bm):   # headwrap with folds and a front knot
            ln = hairline(1.312, 1.2, 1.09)
            shell(bm, ln, 0.05, 32, 10, 0.22, shape=lambda th, v: 0.013 * math.sin(v * 24 + th * 2.0) + 0.045 * smooth(0.3, 0.9, v))
            for a, sx, dy in ((0.5, 1, 0.045), (-0.5, -1, 0.045), (0, 0, 0)):
                c = bean.point(0.0, 1.375, 0.075)
                r = (0.085, 0.05, 0.045) if sx else (0.045, 0.045, 0.05)
                ellipsoid(bm, (sx * 0.085, 1.385 + dy, -c.y), r, 10, 6, rot=Matrix.Rotation(-a, 4, "Y"))
        hair("wrap", gele, wrap)
    # ------------------------------------------------ a simple body that only casts the shadow
    bm = bmesh.new()
    ys = [bean.y0, 0.42, 0.62, 0.95, 1.2, 1.33, bean.y1]
    grid(bm, lambda u, v: bean.point(u * TAU, ys[round(v * 6)], 0.02), 10, 6, cap0=True, cap1=True)
    fix_normals(bm)
    part("shadowBody", bm, skin, only("body"))
    bm = bmesh.new()
    for s in (-1, 1):
        x = s * HIP[0]
        tube(bm, [(x, HIP[1], 0), (x, HIP[1] - KNEE, 0), (x, 0.0, 0.02)], [0.1, 0.095, 0.09], 6, False)
    part("shadowLegs", bm, skin, leg_w)
    bm = bmesh.new()
    for s in (-1, 1):
        x = s * 0.268
        tube(bm, [(x, SHOULDER_Y, 0), (x, SHOULDER_Y - ELBOW, 0), (x, SHOULDER_Y - 0.4, 0)], [0.08, 0.06, 0.05], 5, False)
    part("shadowArms", bm, skin, arm_w)
    return parts


# What each outfit puts on. src/character.js uses the same table.
BASE = ["head", "eyeWhites", "irises", "pupils", "glints", "lids", "brows", "mouth", "arms", "shoes"]
OUTFITS = {
    "shorts": ["shirt", "shirtTrim", "crest", "sleevesShort", "collar", "pelvis", "legsShorts", "legsBare", "socks"],
    "trousers": ["shirt", "shirtTrim", "crest", "sleevesShort", "collar", "pelvis", "legsTrousers"],
    "skirt": ["shirt", "shirtTrim", "crest", "sleevesShort", "collar", "skirtPleated", "legsShorts", "legsBare", "socks"],
    "dress": ["dressTop", "sleevesDress", "collar", "skirtGingham", "legsBare", "socks"],
    "pinafore": ["shirt", "sleevesShort", "collar", "skirtGingham", "pinaforeBib", "legsBare", "socks"],
}
TEACHER_OUTFITS = {
    "trousers": ["shirt", "shirtTrim", "sleevesLong", "collar", "pelvis", "legsTrousers", "watch"],
    "skirt": ["shirt", "sleevesShort", "dressSkirt", "legsBare", "watch"],
}


def tint(src, key, **kw):
    n = f"{src.name}.{key}"
    m = bpy.data.materials.get(n)
    if not m:
        m = src.copy()
        m.name = n
        b = m.node_tree.nodes["Principled BSDF"]
        if "image" in kw:
            t = m.node_tree.nodes.new("ShaderNodeTexImage")
            t.image = bpy.data.images.load(kw["image"], check_existing=True)
            m.node_tree.links.new(t.outputs[0], b.inputs["Base Color"])
        else:
            b.inputs["Base Color"].default_value = srgb(kw["color"])
    return m


def dress(lib, look, loc, yaw, coll, pose=None, scale=1.0):
    """Assemble one character from the parts library, for renders and the .blend line-up."""
    kind = look.get("kind", "s")
    parts, rig0 = lib[kind]
    rig = rig0.copy()
    coll.objects.link(rig)
    names = BASE + (OUTFITS if kind == "s" else TEACHER_OUTFITS)[look["outfit"]] + ["hair_" + look["hair"]] + look.get("extra", [])
    if "vest" in names:
        names = [n for n in names if n not in ("crest", "shirtTrim")]
    if "blazer" in names:
        names = [n for n in names if n not in ("crest", "shirtTrim", "sleevesShort")] + ["sleevesBlazer"]
    for n in names:
        o = parts[n].copy()
        coll.objects.link(o)
        o.hide_render = o.hide_viewport = False
        o.parent = rig
        o.modifiers["Armature"].object = rig
        for slot in o.material_slots:
            c = look.get(slot.material.name)
            if c:
                slot.link = "OBJECT"
                src = o.data.materials[slot.slot_index]
                slot.material = tint(src, os.path.basename(c).replace(".png", ""), **({"image": c} if c.endswith(".png") else {"color": c}))
    rig.location = P(*loc)
    rig.rotation_euler = (0, 0, yaw)
    rig.scale = (scale,) * 3
    pose = pose or {}
    base = {"armL": (0, 0, -0.3), "armR": (0, 0, 0.3), "foreL": (-0.25, 0, 0), "foreR": (-0.25, 0, 0), "mouth": None}
    for b, r in {**base, **pose}.items():
        pb = rig.pose.bones.get(b)
        if pb is None or r is None:
            continue
        # game rotation (three.js XYZ euler); bones point up, so their axes are the game's axes
        pb.rotation_mode = "QUATERNION"
        m = Matrix.Rotation(r[0], 3, "X") @ Matrix.Rotation(r[1], 3, "Y") @ Matrix.Rotation(r[2], 3, "Z")
        pb.rotation_quaternion = m.to_quaternion()
    rig.pose.bones["mouth"].scale = (1, pose.get("smile", 0.45), 1)
    if "lift" in pose:
        for b in ("body", "legL", "legR"):
            rig.pose.bones[b].location = (0, pose["lift"], 0)
    return rig


def build_library():
    lib = {}
    for kind, prof, label in (("s", STUDENT, "Student parts"), ("t", TEACHER, "Teacher parts")):
        coll = bpy.data.collections.new(label)
        bpy.context.scene.collection.children.link(coll)
        rig = make_rig(kind + "_rig", coll)
        lib[kind] = (build_parts(kind, prof, rig, coll), rig)
    return lib


def export_glb(path, objs):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_image_format="NONE", export_animations=False,
                              export_skins=True, export_yup=True, export_apply=False, export_tangents=False, export_morph=False)


# Parts too small to see on a distant character. The game skips them there (FAR_SKIP in src/models.js).
FAR_SKIP = {"glints", "lids", "crest", "shirtTrim", "watch"}
# Shapes that read badly when thinned too far keep more of their triangles
FAR_KEEP = {"hair": 0.32, "eyeWhites": 0.24, "irises": 0.3, "pupils": 0.35, "socks": 0.7}
# Thinned layers of clothing cut into each other, so the outer ones move out a little (metres)
PUFF = {"vest": 0.009, "blazer": 0.007, "pelvis": 0.007, "collar": 0.005, "crest": 0.002, "backpack": 0.005, "pinaforeBib": 0.007, "tie": 0.008}


def lighten(lib, ratio, keep=None, puff=1.0):
    """Thin out every part to this share of its current triangles."""
    keep = keep or {}
    for kind in lib:
        parts, rig = lib[kind]
        for n, o in parts.items():
            if tri_count([o]) < 60 or n.startswith("shadow"):
                continue
            o.modifiers.clear()
            m = o.modifiers.new("lighten", "DECIMATE")
            m.ratio = keep.get("hair" if n.startswith("hair_") else n, ratio)
            apply_mods(o)
            if n in PUFF:
                normals = [v.normal.copy() for v in o.data.vertices]
                for v, d in zip(o.data.vertices, normals):
                    v.co += d * PUFF[n] * puff
            o.data.shade_smooth()
            m = o.modifiers.new("Armature", "ARMATURE")
            m.object = rig


def hide_library(lib):
    for kind in lib:
        for o in [*lib[kind][0].values(), lib[kind][1]]:
            o.hide_render = True
            o.hide_viewport = True


if __name__ == "__main__":
    bpy.ops.wm.read_factory_settings(use_empty=True)
    MODELS = os.path.join(ROOT, "assets/models")
    for name, ratio, keep in (("characters", None, None), ("characters-lite", 0.5, {"hair": 0.75, "socks": 1.0}), ("characters-far", 0.18, FAR_KEEP)):
        lib = build_library()
        if ratio:
            lighten(lib, ratio, keep, 1.0 if name == "characters-far" else 0.4)
        if name == "characters-far":
            for k in lib:
                for n in FAR_SKIP & set(lib[k][0]):
                    bpy.data.objects.remove(lib[k][0].pop(n))
        objs = [o for k in lib for o in [*lib[k][0].values(), lib[k][1]]]
        export_glb(os.path.join(MODELS, name + ".glb"), objs)
        print(name, {k + "_" + n: tri_count([o]) for k in lib for n, o in lib[k][0].items()})
        bpy.ops.wm.read_factory_settings(use_empty=True)
