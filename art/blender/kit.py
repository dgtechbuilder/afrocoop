"""Shared modelling helpers for the Noise Makers Blender scripts.

Everything is written in the game's axes (x across, y up, z towards the front) and
converted to Blender's axes by `P`, so numbers here match the ones in src/*.js.
"""
import math
import bpy
import bmesh
from mathutils import Vector, Matrix, noise

TAU = math.tau


def P(x, y, z):
    return Vector((x, -z, y))


def smooth(a, b, v):
    t = max(0.0, min(1.0, (v - a) / (b - a)))
    return t * t * (3 - 2 * t)


def srgb(hex_):
    h = hex_.lstrip("#")
    out = []
    for i in (0, 2, 4):
        c = int(h[i:i + 2], 16) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return (*out, 1.0)


def material(name, color="#ffffff", rough=0.6, metal=0.0, image=None, emit=0.0, scale=None, double=False):
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.use_backface_culling = not double
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = srgb(color)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    m.diffuse_color = srgb(color)
    if emit:
        b.inputs["Emission Color"].default_value = srgb(color)
        b.inputs["Emission Strength"].default_value = emit
    if image:
        nt = m.node_tree
        t = nt.nodes.new("ShaderNodeTexImage")
        t.image = bpy.data.images.load(image, check_existing=True)
        if scale:
            uv = nt.nodes.new("ShaderNodeUVMap")
            mp = nt.nodes.new("ShaderNodeMapping")
            mp.inputs["Scale"].default_value = (*scale, 1)
            nt.links.new(uv.outputs[0], mp.inputs[0])
            nt.links.new(mp.outputs[0], t.inputs[0])
        nt.links.new(t.outputs[0], b.inputs["Base Color"])
    return m


def obj_from_bm(name, bm, mat, smooth_shade=True, coll=None):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    (coll or bpy.context.scene.collection).objects.link(o)
    for m in (mat if isinstance(mat, (list, tuple)) else [mat]):
        me.materials.append(m)
    if smooth_shade:
        me.shade_smooth()
    return o


def grid(bm, fn, nu, nv, wrap=True, uv=None, flip=False, cap0=False, cap1=False):
    """Quad grid from fn(u, v) with u, v in 0..1. Returns rows of vertices."""
    layer = bm.loops.layers.uv.verify()
    cols = nu if wrap else nu + 1
    rows = [[bm.verts.new(fn(i / nu, j / nv)) for i in range(cols)] for j in range(nv + 1)]
    for j in range(nv):
        for i in range(nu):
            q = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]
            if flip:
                q.reverse()
            f = bm.faces.new([rows[b][a % cols] for a, b in q])
            for lp, (a, b) in zip(f.loops, q):
                lp[layer].uv = uv(a / nu, b / nv) if uv else (a / nu, b / nv)
    for on, row, rev in ((cap0, rows[0], not flip), (cap1, rows[-1], flip)):
        if on:
            c = bm.verts.new(sum((v.co for v in row), Vector()) / len(row))
            for i in range(cols):
                a, b = row[i], row[(i + 1) % cols]
                bm.faces.new((c, b, a) if rev else (c, a, b))
    return rows


def fix_normals(bm):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)


def apply_mods(o):
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
    old = o.data
    o.modifiers.clear()
    o.data = me
    me.name = o.name
    bpy.data.meshes.remove(old)
    return o


def blob(o, voxel, relax, tris):
    """Fuse overlapping shapes into one soft skin."""
    m = o.modifiers.new("fuse", "REMESH")
    m.mode = "VOXEL"
    m.voxel_size = voxel
    m = o.modifiers.new("relax", "SMOOTH")
    m.factor = 0.5
    m.iterations = relax
    apply_mods(o)
    o.data.calc_loop_triangles()
    n = len(o.data.loop_triangles)
    if n > tris:
        m = o.modifiers.new("lighten", "DECIMATE")
        m.ratio = tris / n
        apply_mods(o)
    o.data.shade_smooth()
    return o


def ellipsoid(bm, c, r, seg=16, rings=10, rot=None):
    m = Matrix.Translation(P(*c))
    if rot:
        m = m @ rot
    m = m @ Matrix.Diagonal((r[0], r[2], r[1], 1))
    return bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=1, matrix=m, calc_uvs=True)["verts"]


def tube(bm, pts, radii, seg=12, caps=True, uv_scale=(1, 1)):
    """Round tube through pts (game axes) with one radius per point; ends are domed."""
    pts = [P(*p) for p in pts]
    up = None
    frames = []
    for i, p in enumerate(pts):
        d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        if up is None:
            up = d.orthogonal().normalized()
        side = (up - d * up.dot(d)).normalized()
        up = side
        frames.append((p, d, side, d.cross(side)))
    rings = []
    if caps:
        p, d, a, b = frames[0]
        for k in (0.99, 0.75, 0.4):
            rings.append((p - d * radii[0] * k, a, b, radii[0] * math.sqrt(1 - k * k)))
    for (p, d, a, b), r in zip(frames, radii):
        rings.append((p, a, b, r))
    if caps:
        p, d, a, b = frames[-1]
        for k in (0.4, 0.75, 0.99):
            rings.append((p + d * radii[-1] * k, a, b, radii[-1] * math.sqrt(1 - k * k)))
    n = len(rings) - 1

    def f(u, v):
        p, a, b, r = rings[round(v * n)]
        return p + a * (math.cos(u * TAU) * r) + b * (math.sin(u * TAU) * r)
    return grid(bm, f, seg, n, cap0=caps, cap1=caps, uv=lambda u, v: (u * uv_scale[0], v * uv_scale[1]))


def rod(bm, a, b, r, seg=6):
    """Plain cylinder between two points, for bars and legs."""
    a, b = P(*a), P(*b)
    d = (b - a).normalized()
    u = d.orthogonal().normalized()
    w = d.cross(u)
    grid(bm, lambda i, v: (b if v else a) + (u * math.cos(i * TAU) + w * math.sin(i * TAU)) * r, seg, 1, cap0=True, cap1=True)


def rbox(bm, size, c, r=0.03, seg=2, rot_y=0.0, mat_index=0, rot=None):
    """Box with rounded edges. size and centre in game axes."""
    r = min(r, min(size) * 0.499)
    m = Matrix.Translation(P(*c)) @ (rot or Matrix.Rotation(rot_y, 4, "Z")) @ Matrix.Diagonal((size[0], size[2], size[1], 1))
    before = set(bm.faces)
    res = bmesh.ops.create_cube(bm, size=1, matrix=m, calc_uvs=True)
    if r > 0:
        edges = list({e for v in res["verts"] for e in v.link_edges})
        bmesh.ops.bevel(bm, geom=edges, offset=r, segments=seg, profile=0.5, affect="EDGES", clamp_overlap=True)
    new = [f for f in bm.faces if f not in before]
    for f in new:
        f.material_index = mat_index
    return new


def box_uv(o, scale=1.0):
    """World-size box mapping, so patterns stay the same scale on every prop."""
    me = o.data
    uv = me.uv_layers.active or me.uv_layers.new()
    for p in me.polygons:
        n = p.normal
        ax = max(range(3), key=lambda i: abs(n[i]))
        for li in p.loop_indices:
            c = me.vertices[me.loops[li].vertex_index].co
            u, v = ((c.y, c.z), (c.x, c.z), (c.x, c.y))[ax]
            uv.data[li].uv = (u * scale, v * scale)


def lumpy(bm, c, r, amp=0.12, freq=9, sub=2, squash=(1, 1, 1)):
    res = bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1)
    for v in res["verts"]:
        d = v.co.normalized()
        k = r * (1 + amp * noise.noise(d * r * freq * 3 + Vector(c) * 7))
        v.co = P(*c) + Vector((d.x * squash[0], d.y * squash[2], d.z * squash[1])) * k


def tri_count(objs):
    n = 0
    for o in objs:
        o.data.calc_loop_triangles()
        n += len(o.data.loop_triangles)
    return n
