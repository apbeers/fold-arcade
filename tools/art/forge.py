# Models for the games, made by Blender from a script: shapes from a few kinds of parts, one set of textures for all of a
# model's pieces, with the rounded edges, wear, dirt and soft shade baked into them, so a phone draws few triangles.
#
#   python3 -m venv <folder> && <folder>/bin/pip install bpy          (Blender as a Python module; free)
#   <folder>/bin/python tools/art/shardfront.py [name …]               writes games/shardfront/art/
#
# A model: piece('body') starts a piece (one mesh, turned round 0,0,0), then box / loft / limb / tube / ball / gem add to it,
# each in a kind of stuff from STUFF. finish(name, folder) unwraps, bakes and writes <name>.glb (the shapes only) with
# <name>-color / -normal / -orm(.webp): orm is shade, roughness, metal, and -glow where something shines.
# Here z is up and models face +x; in the game y is up and they still face +x.
import bpy, bmesh, math, os, random
from mathutils import Vector, Matrix, Euler

# colour, roughness, metal, how much edges wear to bare metal, how much dirt gathers, glow
STUFF = {
    'white':  ('#d9d3c6', .46, .0, .75, .9, 0), 'orange': ('#d4581a', .44, .0, .8, .9, 0), 'dark': ('#2b2e35', .55, .35, .5, .7, 0),
    'steel':  ('#8d9096', .36, .95, .3, .8, 0), 'gun':    ('#33363d', .38, .85, .9, .5, 0), 'cloth': ('#3b3a3c', .93, .0, 0, .9, 0),
    'rubber': ('#17181a', .88, .0, 0, 1.0, 0), 'visor':  ('#0c1d26', .07, .55, 0, .1, 0), 'lamp':  ('#ffedc0', .25, .0, 0, 0, 1.0),
    'signal': ('#ff7a2e', .3, .0, 0, 0, 1.0), 'leather': ('#5d3f2a', .75, .0, .2, .8, 0),
    'glass':  ('#1f9c8f', .12, .0, 0, 0, .12), 'glassdeep': ('#0c4b55', .16, .0, 0, 0, .04), 'glasspale': ('#8feedb', .1, .0, 0, 0, .3),
    'sandstone': ('#a8623f', .92, .0, .0, .55, 0),
    'stone':  ('#7a4d39', .95, .0, 0, .6, 0), 'core': ('#ffc55e', .3, .0, 0, 0, 1.0),
}
pieces, cur, rnd = {}, None, random.Random(3)

def reset():
    global pieces, cur
    bpy.ops.wm.read_factory_settings(use_empty=True)
    pieces, cur = {}, None
def piece(name):
    global cur
    cur = pieces.setdefault(name, [])

def rgb(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return [x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c] + [1]

def add(bm, stuff, at=(0, 0, 0), rot=(0, 0, 0), smooth=True, m=None):
    me = bpy.data.meshes.new('p'); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new('p', me); bpy.context.scene.collection.objects.link(o)
    me.transform(m or (Matrix.Translation(at) @ Euler(rot).to_matrix().to_4x4()))
    me.materials.append(material(stuff))
    for f in me.polygons: f.use_smooth = smooth
    cur.append(o)
    return o

# ---- parts
def box(stuff, at, size, rot=(0, 0, 0), bevel=.012, top=(1, 1), shift=(0, 0)):       # top: how wide its top is of its foot; shift: moved over
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        k = v.co.z > 0
        v.co = Vector((v.co.x * size[0] * (top[0] if k else 1) + (shift[0] if k else 0), v.co.y * size[1] * (top[1] if k else 1) + (shift[1] if k else 0), v.co.z * size[2]))
    if bevel: bmesh.ops.bevel(bm, geom=bm.edges[:], offset=min(bevel, min(size) * .3), segments=1, profile=.5, affect='EDGES')
    return add(bm, stuff, at, rot)

# rings along z (or x): (where, off a, off b, half a, half b, squareness: 2 round … 8 square)
def loft(stuff, rings, axis='z', segs=14, at=(0, 0, 0), rot=(0, 0, 0), m=None, caps=True, arc=None):
    bm, last = bmesh.new(), None
    full = arc is None
    for t, oa, ob, ra, rb, p in rings:
        ring = []
        for i in range(segs if full else segs + 1):
            a = (i / segs * math.tau + math.pi / segs) if full else arc[0] + (arc[1] - arc[0]) * i / segs
            c, s = math.cos(a), math.sin(a)
            u, w = oa + ra * math.copysign(abs(c) ** (2 / p), c), ob + rb * math.copysign(abs(s) ** (2 / p), s)
            ring.append(bm.verts.new((u, w, t) if axis == 'z' else (t, u, w)))
        if last:
            n = len(ring)
            for i in range(n if full else n - 1): bm.faces.new((last[i], last[(i + 1) % n], ring[(i + 1) % n], ring[i]))
        elif caps and full: bm.faces.new(ring[::-1])
        last = ring
    if caps and full: bm.faces.new(last)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return add(bm, stuff, at, rot, m=m)

def along(a, b):       # z laid from a to b
    a, b = Vector(a), Vector(b); d = b - a
    return Matrix.Translation(a) @ d.to_track_quat('Z', 'Y').to_matrix().to_4x4(), d.length
def limb(stuff, a, b, r0, r1, mid=None, segs=10, p=2.4, flat=1.0):
    m, n = along(a, b); mid = mid or (r0 + r1) / 2
    return loft(stuff, [(0, 0, 0, r0 * .8, r0 * .8 * flat, p), (n * .06, 0, 0, r0, r0 * flat, p), (n * .45, 0, 0, mid, mid * flat, p), (n * .94, 0, 0, r1, r1 * flat, p), (n, 0, 0, r1 * .8, r1 * .8 * flat, p)], segs=segs, m=m)
def rod(stuff, a, b, r, segs=8):
    m, n = along(a, b)
    return loft(stuff, [(0, 0, 0, r, r, 2), (n, 0, 0, r, r, 2)], segs=segs, m=m)
def pipe(stuff, points, r, segs=7):
    for a, b in zip(points, points[1:]): rod(stuff, a, b, r, segs)
    for q in points[1:-1]: ball(stuff, q, (r, r, r), 7, 5)
def ball(stuff, at, size, u=12, v=8, rot=(0, 0, 0)):
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=u, v_segments=v, radius=1)
    for w in bm.verts: w.co = Vector((w.co.x * size[0], w.co.y * size[1], w.co.z * size[2]))
    return add(bm, stuff, at, rot)
def ring(stuff, at, r, thick, rot=(0, 0, 0), segs=20, sides=7, flat=1.0):
    bm = bmesh.new(); vs = []
    for i in range(segs):
        a = i / segs * math.tau
        vs.append([bm.verts.new(((r + thick * math.cos(b)) * math.cos(a), (r + thick * math.cos(b)) * math.sin(a), thick * flat * math.sin(b))) for b in [j / sides * math.tau for j in range(sides)]])
    for i in range(segs):
        for j in range(sides): bm.faces.new((vs[i][j], vs[(i + 1) % segs][j], vs[(i + 1) % segs][(j + 1) % sides], vs[i][(j + 1) % sides]))
    return add(bm, stuff, at, rot)
def bolts(stuff, spots, r=.012, h=.01, rot=(0, 0, 0)):
    for s in spots:
        bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=6, radius1=r, radius2=r * .8, depth=h)
        add(bm, stuff, s, rot, smooth=False)
# a splinter of crystal from a towards b: uneven sides, a slanted tip
def shard(stuff, a, b, r, sides=6, belly=.35, foot=.55, tip=.0):
    m, n = along(a, b); bm = bmesh.new(); rows = []
    angles = [(i + rnd.uniform(-.24, .24)) / sides * math.tau for i in range(sides)]
    widths = [rnd.uniform(.78, 1.12) for _ in angles]
    for t, k in ((0, foot), (belly, 1), (rnd.uniform(.72, .82), .62)):
        lean = rnd.uniform(-.05, .05)
        rows.append([bm.verts.new((math.cos(q) * r * w * k, math.sin(q) * r * w * k, n * (t + (lean + .05 * math.cos(q * 1 + r * 9)) * (0 if t == 0 else 1)))) for q, w in zip(angles, widths)])
    end = bm.verts.new((r * rnd.uniform(-.15, .15), r * rnd.uniform(-.15, .15), n))
    for lo, hi in zip(rows, rows[1:]):
        for i in range(sides): bm.faces.new((lo[i], lo[(i + 1) % sides], hi[(i + 1) % sides], hi[i]))
    for i in range(sides): bm.faces.new((rows[-1][i], rows[-1][(i + 1) % sides], end))
    bm.faces.new(rows[0][::-1])
    return add(bm, stuff, m=m, smooth=False)

# ---- what things are made of: each material gives its colour, shade + roughness + metal, glow and rounded edges to the bake
def material(stuff):
    if stuff in bpy.data.materials: return bpy.data.materials[stuff]
    color, rough, metal, wear, dirt, glow = STUFF[stuff]
    mt = bpy.data.materials.new(stuff); mt.use_nodes = True
    t = mt.node_tree; t.nodes.clear(); L = t.links.new
    def N(kind, **kw):
        n = t.nodes.new(kind)
        for k, v in kw.items():
            if k in n.inputs: n.inputs[k].default_value = v
            else: setattr(n, k, v)
        return n
    def M(op, a, b=0.0, clamp=True):
        n = N('ShaderNodeMath', operation=op, use_clamp=clamp)
        for i, x in enumerate((a, b)):
            if isinstance(x, (int, float)): n.inputs[i].default_value = x
            else: L(x, n.inputs[i])
        return n.outputs[0]
    def mix(f, a, b):
        n = N('ShaderNodeMix', data_type='RGBA'); inp = [s for s in n.inputs if s.type == 'RGBA']
        if isinstance(f, (int, float)): n.inputs[0].default_value = f
        else: L(f, n.inputs[0])
        for s, x in zip(inp, (a, b)):
            if isinstance(x, list): s.default_value = x
            else: L(x, s)
        return next(s for s in n.outputs if s.type == 'RGBA')
    geo, co = N('ShaderNodeNewGeometry'), N('ShaderNodeTexCoord')
    def noise(scale, detail=6, off=0):
        n = N('ShaderNodeTexNoise', Scale=scale, Detail=detail); mp = N('ShaderNodeMapping'); mp.inputs[0].default_value = (off, off, off)
        L(co.outputs['Object'], mp.inputs['Vector'])
        L(mp.outputs[0], n.inputs['Vector']); return n.outputs[0]
    size = SCALE
    big, fine, grit = noise(3 / size), noise(28 / size, 8, 3), noise(140 / size, 3, 7)
    bev = N('ShaderNodeBevel', samples=6); bev.inputs['Radius'].default_value = .012 * size
    # an edge: where the rounded normal turns away from the flat one
    dot = N('ShaderNodeVectorMath', operation='DOT_PRODUCT'); L(bev.outputs[0], dot.inputs[0]); L(geo.outputs['Normal'], dot.inputs[1])
    edge = M('MULTIPLY', M('SUBTRACT', 1.0, dot.outputs['Value']), 9.0)
    ao = N('ShaderNodeAmbientOcclusion', samples=12); ao.inputs['Distance'].default_value = .35 * size
    shade = ao.outputs['AO']; hollow = M('SUBTRACT', 1.0, shade)
    chips = M('MULTIPLY', M('MULTIPLY', edge, M('GREATER_THAN', M('ADD', M('MULTIPLY', fine, .75), M('MULTIPLY', big, .35)), .5)), wear)
    scratch = M('MULTIPLY', M('GREATER_THAN', M('MULTIPLY', fine, M('ADD', big, .5)), .62), wear * .6)
    bare = M('MAXIMUM', chips, scratch)
    # dust lies on top and gathers in corners and low down
    sep = N('ShaderNodeSeparateXYZ'); L(geo.outputs['Normal'], sep.inputs[0])
    dust = M('MULTIPLY', M('ADD', M('MULTIPLY', M('MULTIPLY', hollow, 2.2), M('ADD', big, .15)), M('MULTIPLY', M('MAXIMUM', sep.outputs[2], 0.0), M('MULTIPLY', fine, .5))), dirt)
    base = mix(M('MULTIPLY', fine, .35), rgb(color), [c * .72 for c in rgb(color)[:3]] + [1])
    base = mix(M('MULTIPLY', M('SUBTRACT', big, .45), .8), base, [min(1, c * 1.22) for c in rgb(color)[:3]] + [1])
    out = mix(dust, mix(bare, base, rgb('#77736d')), rgb('#9a6b4a'))
    r = M('ADD', M('ADD', M('MULTIPLY', M('SUBTRACT', fine, .5, False), .22, False), rough, False), M('MULTIPLY', dust, .4), True)
    r = M('SUBTRACT', r, M('MULTIPLY', bare, .12))
    mtl = M('MULTIPLY', M('MAXIMUM', M('MULTIPLY', bare, .9), metal), M('SUBTRACT', 1.0, dust))
    orm = N('ShaderNodeCombineColor'); L(shade, orm.inputs[0]); L(r, orm.inputs[1]); L(mtl, orm.inputs[2])
    shine = mix(0.0, [c * glow for c in rgb(color)[:3]] + [1], [0, 0, 0, 1])
    bump = N('ShaderNodeBump', Strength=.28 if stuff in ('cloth', 'rubber', 'stone', 'leather', 'sandstone') else .07, Distance=.01 * size)
    L(grit if 'stone' not in stuff else fine, bump.inputs['Height']); L(bev.outputs[0], bump.inputs['Normal'])
    em, bs, mo = N('ShaderNodeEmission'), N('ShaderNodeBsdfDiffuse'), N('ShaderNodeOutputMaterial')
    L(bump.outputs[0], bs.inputs['Normal'])
    im = N('ShaderNodeTexImage'); im.name = 'bake'; t.nodes.active = im
    mt['ready'] = 1
    BAKES[stuff] = {'tree': t, 'em': em, 'bs': bs, 'out': mo, 'color': out, 'orm': orm.outputs[0], 'glow': shine, 'im': im}
    return mt
SCALE, BAKES = 1.0, {}
def scale(s):
    global SCALE; SCALE = s; BAKES.clear()

def finish(name, folder, px=1024, samples=6, glow=True, angle=42, margin=.004, low=.24):
    sc = bpy.context.scene; objs = []
    for key, parts in pieces.items():
        bpy.ops.object.select_all(action='DESELECT')
        for o in parts: o.select_set(True)
        bpy.context.view_layer.objects.active = parts[0]
        if len(parts) > 1: bpy.ops.object.join()
        o = bpy.context.view_layer.objects.active; o.name = o.data.name = key; objs.append(o)
        o.data.set_sharp_from_angle(angle=math.radians(angle))
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=margin, area_weight=.2)
    bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.uv.pack_islands(margin=margin, rotate=True)
    bpy.ops.object.mode_set(mode='OBJECT')
    # pieces stand apart while baking, so none shades another's joint black
    for i, o in enumerate(objs): o.location.y = i * 14 * SCALE
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = samples; sc.cycles.use_denoising = False
    sc.render.bake.margin = 6
    os.makedirs(folder, exist_ok=True)
    def bake(kind, how):
        im = bpy.data.images.new(kind, px, px, is_data=kind != 'color' and kind != 'glow')
        for b in BAKES.values():
            b['im'].image = im; b['tree'].nodes.active = b['im']
            if how == 'EMIT': b['tree'].links.new(b[kind], b['em'].inputs[0]); b['tree'].links.new(b['em'].outputs[0], b['out'].inputs[0])
            else: b['tree'].links.new(b['bs'].outputs[0], b['out'].inputs[0])
        bpy.ops.object.bake(type=how)
        im.file_format = 'WEBP'; im.filepath_raw = os.path.join(folder, f'{name}-{kind}.webp'); im.save(quality=86 if kind != 'normal' else 92)
    bake('color', 'EMIT'); bake('orm', 'EMIT'); bake('normal', 'NORMAL')
    if glow: bake('glow', 'EMIT')
    for o in objs:
        o.location.y = 0; o.data.materials.clear()
        if low:          # the same with fewer triangles, for far away: <piece>-low
            c = o.copy(); c.data = o.data.copy(); c.name = c.data.name = o.name + '-low'; sc.collection.objects.link(c)
            d = c.modifiers.new('d', 'DECIMATE'); d.ratio = low.get(o.name, .24) if isinstance(low, dict) else low
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(filepath=os.path.join(folder, f'{name}.glb'), export_format='GLB', use_selection=True, export_yup=True, export_materials='NONE', export_apply=True, export_animations=False)
    print(name, {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in objs}, flush=True)
