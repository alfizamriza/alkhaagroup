# Alkhaa kost: building + one room (original and luxury concept), built from the photos in public/photos.
# Run inside Blender (Text editor or MCP):  exec(open(r"d:\alkhaa-group\scripts\blender\kost_model.py").read())
# Then call export_all() to write public/models/*.glb.
#
# Units: metres. Blender is Z-up; the glTF exporter converts to Y-up (blender (x, y, z) -> three (x, z, -y)).
# Room-local origin: inner front-left floor corner seen from the door side. Front wall at y 0..T (outside y > 0),
# room interior y -D..0, x 0..W. Coordinates in this file are written as seen from outside looking in with
# x growing to the right; MB(mirror=True) flips them (x -> W - x) so the result matches the photos (bed on the
# right when entering, wardrobe at the back left). Both room variants share the exact same shell (walls, door, windows, bathroom box).
import math
import bpy

OUT = r"d:\alkhaa-group\public\models"

W, D, H, T, SLAB = 3.6, 5.0, 3.0, 0.15, 0.25  # room width, depth, ceiling, wall, slab (estimated from photos)
FH = H + SLAB  # floor to floor
ROOMS_PER_FLOOR = 5
L = ROOMS_PER_FLOOR * W + (ROOMS_PER_FLOOR + 1) * T  # building length
WALK = 1.6  # walkway / terrace depth in front of the rooms
BX0, BY0 = 2.0, -3.4  # bathroom box: x BX0..W, y -D..BY0 (inner faces of its walls at BX0+0.1, BY0-0.1)
BT = 0.1

# Front wall openings (x0, x1, z0, z1), room-local x.
DOOR = (2.65, 3.45, 0.0, 2.15)
PANEL = (1.90, 2.55, 0.0, 2.15)  # fixed glass + grille next to the door
WIN1 = (1.05, 1.55, 0.85, 2.15)
WIN2 = (0.25, 0.75, 0.85, 2.15)
TR_DOOR = (1.90, 3.45, 2.35, 2.60)
TR_W1 = (1.05, 1.55, 2.35, 2.60)
TR_W2 = (0.25, 0.75, 2.35, 2.60)
FRONT_HOLES = [WIN2, WIN1, PANEL, DOOR, TR_W2, TR_W1, TR_DOOR]
BATH_DOOR = (-4.75, -4.0, 0.0, 2.0)  # in the bathroom's left wall (x = BX0), y range


# ---------------------------------------------------------------- scene + materials
def reset():
    for ob in list(bpy.data.objects):
        bpy.data.objects.remove(ob, do_unlink=True)
    for coll in list(bpy.data.collections):
        bpy.data.collections.remove(coll)
    for block in (bpy.data.meshes, bpy.data.materials, bpy.data.lights, bpy.data.cameras):
        for x in list(block):
            if x.users == 0:
                block.remove(x)


def collection(name):
    c = bpy.data.collections.get(name) or bpy.data.collections.new(name)
    if c.name not in bpy.context.scene.collection.children:
        bpy.context.scene.collection.children.link(c)
    return c


def _lin(h):
    h = h.lstrip("#")
    out = []
    for i in (0, 2, 4):
        c = int(h[i : i + 2], 16) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return out


MATS = {}


def mat(name, color, rough=0.6, metal=0.0, emit=None, strength=1.0, alpha=1.0):
    if name in MATS:
        return MATS[name]
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    bsdf = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    rgb = _lin(color)
    bsdf.inputs["Base Color"].default_value = (*rgb, 1)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if emit:
        bsdf.inputs["Emission Color"].default_value = (*_lin(emit), 1)
        bsdf.inputs["Emission Strength"].default_value = strength
    if alpha < 1:
        bsdf.inputs["Alpha"].default_value = alpha
        try:
            m.surface_render_method = "BLENDED"
        except Exception:
            m.blend_method = "BLEND"
    m.diffuse_color = (*rgb, alpha)
    MATS[name] = m
    return m


# ---------------------------------------------------------------- mesh builder
class MB:
    """Collects boxes, prisms and spheres into one mesh object with several materials."""

    def __init__(self, name, coll, mirror=False):
        self.name, self.coll, self.mirror = name, coll, mirror
        self.v, self.f, self.fm, self.fs, self.mats = [], [], [], [], []
        self.o = (0.0, 0.0, 0.0)

    def _mi(self, m):
        if m not in self.mats:
            self.mats.append(m)
        return self.mats.index(m)

    def _add(self, verts, faces, m, smooth=False):
        ox, oy, oz = self.o
        i = len(self.v)
        if self.mirror:
            verts = [(W - x, y, z) for x, y, z in verts]
            faces = [tuple(reversed(f)) for f in faces]
        self.v += [(x + ox, y + oy, z + oz) for x, y, z in verts]
        mi = self._mi(m)
        for f in faces:
            self.f.append(tuple(i + k for k in f))
            self.fm.append(mi)
            self.fs.append(smooth)

    HEX = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]

    def box(self, a, b, m):
        x0, y0, z0 = (min(a[i], b[i]) for i in range(3))
        x1, y1, z1 = (max(a[i], b[i]) for i in range(3))
        if x1 - x0 < 1e-4 or y1 - y0 < 1e-4 or z1 - z0 < 1e-4:
            return
        self.hexa(
            [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], m
        )

    def hexa(self, p, m):
        """8 corners in box order: bottom (x0y0, x1y0, x1y1, x0y1), then top in the same order."""
        self._add(p, self.HEX, m)

    def cyl(self, c, r, z0, z1, m, n=20, axis="z", r2=None):
        r2 = r if r2 is None else r2
        verts, faces = [], []
        for k in range(n):
            a = 2 * math.pi * k / n
            ca, sa = math.cos(a), math.sin(a)
            for rr, z in ((r, z0), (r2, z1)):
                u, v = rr * ca, rr * sa
                if axis == "z":
                    verts.append((c[0] + u, c[1] + v, z))
                elif axis == "x":
                    verts.append((z, c[0] + u, c[1] + v))
                else:
                    verts.append((c[0] + u, z, c[1] + v))
        for k in range(n):
            a0, a1, b0, b1 = 2 * k, 2 * k + 1, 2 * ((k + 1) % n), 2 * ((k + 1) % n) + 1
            faces.append((a0, b0, b1, a1))
        self._add(verts, faces, m, smooth=True)
        bot = [2 * k for k in range(n)][::-1]
        top = [2 * k + 1 for k in range(n)]
        if axis == "y":  # winding flips for this axis order
            bot, top = bot[::-1], top[::-1]
        self._add(verts, [tuple(bot), tuple(top)], m)

    def sphere(self, c, r, m, seg=18, rings=10):
        rx, ry, rz = r if isinstance(r, tuple) else (r, r, r)
        verts = [(c[0], c[1], c[2] - rz)]
        for j in range(1, rings):
            phi = math.pi * j / rings - math.pi / 2
            for k in range(seg):
                th = 2 * math.pi * k / seg
                verts.append((c[0] + rx * math.cos(phi) * math.cos(th), c[1] + ry * math.cos(phi) * math.sin(th), c[2] + rz * math.sin(phi)))
        verts.append((c[0], c[1], c[2] + rz))
        top = len(verts) - 1
        faces = []
        for k in range(seg):
            faces.append((0, 1 + (k + 1) % seg, 1 + k))
        for j in range(rings - 2):
            for k in range(seg):
                a = 1 + j * seg + k
                b = 1 + j * seg + (k + 1) % seg
                faces.append((a, b, b + seg, a + seg))
        base = 1 + (rings - 2) * seg
        for k in range(seg):
            faces.append((base + k, base + (k + 1) % seg, top))
        self._add(verts, faces, m, smooth=True)

    def done(self):
        me = bpy.data.meshes.new(self.name)
        me.from_pydata(self.v, [], self.f)
        me.update()
        for m in self.mats:
            me.materials.append(m)
        for poly, mi, sm in zip(me.polygons, self.fm, self.fs):
            poly.material_index = mi
            poly.use_smooth = sm
        ob = bpy.data.objects.new(self.name, me)
        self.coll.objects.link(ob)
        return ob


def soft(name, coll, a, b, m, width=0.03, seg=3):
    """Rounded box (mattress, cushions, upholstery): its own object with a bevel modifier."""
    mb = MB(name, coll, mirror=True)
    mb.box(a, b, m)
    ob = mb.done()
    for p in ob.data.polygons:
        p.use_smooth = True
    mod = ob.modifiers.new("Bevel", "BEVEL")
    mod.width = width
    mod.segments = seg
    mod.limit_method = "NONE"
    try:
        mod.harden_normals = True
    except Exception:
        pass
    return ob


def wall(mb, axis, f0, f1, a0, a1, z0, z1, holes, m):
    """Wall along `axis` from a0 to a1, thickness f0..f1, with rectangular holes (h0, h1, hz0, hz1)."""

    def piece(u0, u1, za, zb):
        if axis == "x":
            mb.box((u0, f0, za), (u1, f1, zb), m)
        else:
            mb.box((f0, u0, za), (f1, u1, zb), m)

    # Group holes by column so stacked holes (window + transom) share one cut.
    cols = {}
    for h0, h1, hz0, hz1 in holes:
        cols.setdefault((round(h0, 3), round(h1, 3)), []).append((hz0, hz1))
    spans = sorted(cols.items())
    cur = a0
    for (h0, h1), zs in spans:
        piece(cur, h0, z0, z1)
        zc = z0
        for hz0, hz1 in sorted(zs):
            piece(h0, h1, zc, hz0)
            zc = hz1
        piece(h0, h1, zc, z1)
        cur = h1
    piece(cur, a1, z0, z1)


# ---------------------------------------------------------------- shared pieces
def front_fills(mb, M, glass):
    """Frames, glass, grilles and the door for the front wall openings (room-local, wall at y 0..T)."""
    fr, y0, y1 = 0.05, 0.0, T
    for x0, x1, z0, z1 in [WIN2, WIN1, PANEL, TR_W2, TR_W1, TR_DOOR]:
        mb.box((x0, y0, z0), (x0 + fr, y1, z1), M["frame"])
        mb.box((x1 - fr, y0, z0), (x1, y1, z1), M["frame"])
        mb.box((x0, y0, z1 - fr), (x1, y1, z1), M["frame"])
        mb.box((x0, y0, z0), (x1, y1, z0 + fr), M["frame"])
        mb.box((x0 + fr, T / 2 - 0.004, z0 + fr), (x1 - fr, T / 2 + 0.004, z1 - fr), glass)
        if z1 - z0 > 1.0:  # windows + panel: vertical bars and a few rails, outside the glass
            n = max(2, int((x1 - x0) / 0.1))
            for k in range(1, n):
                x = x0 + (x1 - x0) * k / n
                mb.box((x - 0.008, T - 0.03, z0 + fr), (x + 0.008, T - 0.014, z1 - fr), M["frame"])
            for zz in (z0 + 0.35, (z0 + z1) / 2, z1 - 0.35):
                mb.box((x0 + fr, T - 0.032, zz - 0.012), (x1 - fr, T - 0.012, zz + 0.012), M["frame"])
    x0, x1, z0, z1 = DOOR
    mb.box((x0, y0, z0), (x0 + fr, y1, z1), M["frame"])
    mb.box((x1 - fr, y0, z0), (x1, y1, z1), M["frame"])
    mb.box((x0, y0, z1 - fr), (x1, y1, z1), M["frame"])
    mb.box((x0 + fr, T / 2 - 0.02, z0), (x1 - fr, T / 2 + 0.02, z1 - fr), M["door"])
    for zz in (0.55, 1.05, 1.55):  # groove lines on both faces
        for yy in (T / 2 - 0.022, T / 2 + 0.02):
            mb.box((x0 + 0.15, yy, zz), (x1 - 0.15, yy + 0.002, zz + 0.012), M["groove"])
    for yy, d in ((T / 2 + 0.02, 1), (T / 2 - 0.02, -1)):  # handles
        mb.box((x0 + 0.08, yy, 0.98), (x0 + 0.11, yy + d * 0.05, 1.12), M["chrome"])
        mb.box((x0 + 0.08, yy + d * 0.04, 1.03), (x0 + 0.24, yy + d * 0.06, 1.05), M["chrome"])


def common_mats():
    return {
        "frame": mat("Frame black", "#1b1b1c", 0.45),
        "door": mat("Door black", "#202022", 0.35),
        "groove": mat("Door groove", "#3a3a3d", 0.4),
        "chrome": mat("Chrome", "#d8d8d8", 0.15, 1.0),
        "wall_ext": mat("Plaster white", "#f2f2f0", 0.85),
        "glass_dark": mat("Glass dark", "#1e2328", 0.08, 0.2),
        "glass": mat("Glass clear", "#cfe3ea", 0.05, 0.0, alpha=0.18),
        "ac": mat("AC white", "#f7f7f5", 0.35),
        "ac_slot": mat("AC slot", "#7c8186", 0.5),
        "paving": mat("Paving block", "#b9ab95", 0.9),
        "tile_ext": mat("Terrace tile", "#d9d6cf", 0.25),
    }


# ---------------------------------------------------------------- building
def build_building():
    coll = collection("Gedung")
    M = common_mats()
    M.update(
        slab=mat("Slab white", "#ecebe7", 0.8),
        fascia=mat("Fascia black", "#222224", 0.5),
        concrete=mat("Concrete", "#b5aea2", 0.95),
        step=mat("Step black", "#2c2c2e", 0.6),
        roof=mat("Roof sheet", "#6c7075", 0.45, 0.6),
        steel=mat("Steel black", "#1e1e20", 0.5, 0.3),
        grass=mat("Ground", "#7f8a5c", 1.0),
        wall_low=mat("Fence wall", "#a7a39a", 0.95),
        lamp=mat("Lamp warm", "#fff6e0", 0.3, emit="#fff1d6", strength=6.0),
        leaf=mat("Leaves", "#4f7a3a", 0.9),
        trunk=mat("Trunk", "#6b5440", 0.9),
    )
    body = MB("Gedung_struktur", coll)
    face = MB("Gedung_fasad", coll, mirror=True)
    rail = MB("Gedung_pagar", coll)
    site = MB("Gedung_halaman", coll)
    top = 2 * FH  # roof slab underside of the upper floor = FH + H; roof top = 2*FH

    # floors, roof, walls
    body.box((0, -D - T, -0.15), (L, T + WALK, 0), M["tile_ext"])
    body.box((0, -D - T, H), (L, T + WALK, FH), M["slab"])
    body.box((0, T + WALK - 0.08, H - 0.12), (L, T + WALK, FH + 0.02), M["fascia"])
    body.box((-0.2, -D - T - 0.2, FH + H), (L + 0.2, T + 0.6, top), M["slab"])
    body.box((-0.2, T + 0.5, FH + H - 0.1), (L + 0.2, T + 0.6, top), M["fascia"])
    body.box((0, -D - T, 0), (L, -D, FH + H), M["wall_ext"])
    for x in (0, L - T):
        body.box((x, -D - T, 0), (x + T, T, FH + H), M["wall_ext"])

    # facade per room, both floors
    for f in range(2):
        for i in range(ROOMS_PER_FLOOR):
            ox = T + i * (W + T)
            face.o = (ox, 0, f * FH)
            face.mirror = True
            wall(face, "x", 0, T, -T, W + T, 0, H, FRONT_HOLES, M["wall_ext"])
            front_fills(face, M, M["glass_dark"])
            face.box((2.2, T, 2.72), (2.4, T + 0.02, 2.9), M["ac_slot"])  # room number plate
        face.o = (0, 0, 0)
        face.mirror = False  # pilasters and lights below use building coordinates
        for i in range(ROOMS_PER_FLOOR + 1):  # black pilasters between rooms
            c = i * (W + T) + T / 2
            face.box((c - 0.13, T, f * FH), (c + 0.13, T + 0.16, f * FH + H), M["fascia"])
        for i in range(ROOMS_PER_FLOOR):  # downlights under the walkway / roof eave
            c = T + i * (W + T) + W / 2
            face.cyl((c, T + 0.8), 0.06, f * FH + H - 0.01, f * FH + H, M["lamp"], n=12)

    # upper walkway railing (opening at the left end where the stair lands)
    yR = T + WALK - 0.06
    land_x = 2.6
    def railing_x(x0, x1, y, z):
        rail.box((x0, y, z + 0.98), (x1, y + 0.05, z + 1.03), M["steel"])
        rail.box((x0, y, z + 0.06), (x1, y + 0.04, z + 0.1), M["steel"])
        rail.box((x0, y, z + 0.72), (x1, y + 0.04, z + 0.75), M["steel"])
        n = int((x1 - x0) / 0.12)
        for k in range(n + 1):
            x = x0 + (x1 - x0) * k / max(n, 1)
            rail.box((x - 0.01, y + 0.01, z + 0.1), (x + 0.01, y + 0.03, z + 0.98), M["steel"])
        for k in range(int((x1 - x0) / 1.2) + 1):
            x = min(x0 + k * 1.2, x1 - 0.05)
            rail.box((x, y - 0.01, z), (x + 0.05, y + 0.05, z + 1.03), M["steel"])
    railing_x(land_x, L, yR, FH)

    # stair: parallel to the facade, rising toward the left end, landing at x 0..land_x
    ys0, ys1 = T + WALK + 0.05, T + WALK + 1.15
    rise_n = 19
    rise = (FH + 0.15) / rise_n
    run = 0.31
    xb = land_x + rise_n * run
    for k in range(rise_n):
        xa, xc = xb - (k + 1) * run, xb - k * run
        ztop = -0.15 + (k + 1) * rise
        body.box((xa, ys0, ztop - rise - 0.02), (xc, ys1, ztop), M["step"])
    t = 0.22
    body.hexa(
        [(xb, ys0, -0.15), (land_x, ys0, FH - t), (land_x, ys1, FH - t), (xb, ys1, -0.15),
         (xb + 0.01, ys0, -0.15 + 0.01), (land_x, ys0, FH - t + 0.15), (land_x, ys1, FH - t + 0.15), (xb + 0.01, ys1, -0.15 + 0.01)],
        M["concrete"],
    )
    body.box((0, T + WALK - 0.08, FH - t), (land_x, ys1, FH), M["concrete"])  # landing
    body.box((0.1, ys0 + 0.25, -0.15), (0.4, ys0 + 0.55, FH - t), M["fascia"])  # landing column
    xm = (xb + land_x) / 2
    zm = -0.15 + (xb - xm) / (xb - land_x) * (FH - t + 0.15) - 0.05
    body.box((xm - 0.15, ys0 + 0.4, -0.15), (xm + 0.15, ys0 + 0.7, zm), M["fascia"])
    # stair railing (sloped top rail + bars per step), landing railing
    yo = ys1 - 0.05
    rail.hexa(
        [(xb, yo, 0.85), (land_x, yo, FH + 0.85), (land_x, yo + 0.05, FH + 0.85), (xb, yo + 0.05, 0.85),
         (xb, yo, 0.9), (land_x, yo, FH + 0.9), (land_x, yo + 0.05, FH + 0.9), (xb, yo + 0.05, 0.9)],
        M["steel"],
    )
    for k in range(rise_n * 2):
        x = xb - (k + 0.5) * run / 2
        zb = -0.15 + (xb - x) / run * rise
        rail.box((x - 0.01, yo + 0.01, zb), (x + 0.01, yo + 0.03, zb + 0.88), M["steel"])
    railing_x(0, land_x, yo, FH)
    rail.box((0, T + WALK, FH + 0.98), (0.05, ys1, FH + 1.03), M["steel"])

    # canopy over the yard: posts at the yard edge, sloped sheet, rafters
    yE, zIn, zOut = 13.0, top + 0.45, top - 0.1
    posts = [-0.6, L / 3, 2 * L / 3, L + 0.6]
    for x in posts:
        rail.box((x - 0.06, yE - 0.06, -0.15), (x + 0.06, yE + 0.06, zOut), M["steel"])
    def zat(y):
        return zIn + (zOut - zIn) * (y - T) / (yE - T)
    site.hexa(
        [(-0.8, T, zIn), (L + 0.8, T, zIn), (L + 0.8, yE + 0.4, zat(yE + 0.4)), (-0.8, yE + 0.4, zat(yE + 0.4)),
         (-0.8, T, zIn + 0.03), (L + 0.8, T, zIn + 0.03), (L + 0.8, yE + 0.4, zat(yE + 0.4) + 0.03), (-0.8, yE + 0.4, zat(yE + 0.4) + 0.03)],
        M["roof"],
    )
    nr = int(L / 3.2) + 1
    for k in range(nr + 1):
        x = -0.6 + (L + 1.2) * k / nr
        rail.hexa(
            [(x - 0.04, T, zIn - 0.16), (x + 0.04, T, zIn - 0.16), (x + 0.04, yE, zOut - 0.16), (x - 0.04, yE, zOut - 0.16),
             (x - 0.04, T, zIn), (x + 0.04, T, zIn), (x + 0.04, yE, zOut), (x - 0.04, yE, zOut)],
            M["steel"],
        )
    for yy in (yE, (yE + T) / 2):
        rail.box((-0.8, yy - 0.04, zat(yy) - 0.18), (L + 0.8, yy + 0.04, zat(yy)), M["steel"])
    for x in (L * 0.3, L * 0.7):  # hanging lamps
        site.cyl((x, 7.5), 0.004, zat(7.5) - 0.7, zat(7.5), M["steel"], n=6)
        site.cyl((x, 7.5), 0.18, zat(7.5) - 0.78, zat(7.5) - 0.7, M["steel"], n=16, r2=0.04)
        site.sphere((x, 7.5, zat(7.5) - 0.8), 0.07, M["lamp"])

    # yard, ground, fence, gate, trees
    site.box((-3, T + WALK, -0.2), (L + 3, 15, -0.15), M["paving"])
    site.box((-25, -25, -0.25), (45, 45, -0.2), M["grass"])
    site.box((-3, 15, -0.2), (L * 0.55, 15.2, 1.4), M["wall_low"])
    site.box((L * 0.55 + 5.2, 15, -0.2), (L + 3, 15.2, 1.4), M["wall_low"])
    gx0, gx1 = L * 0.55, L * 0.55 + 5.2
    site.box((gx0, 15.05, -0.15), (gx1, 15.12, 0.0), M["steel"])
    for zz in (0.05, 1.2, 1.75):
        site.box((gx0, 15.05, zz), (gx1, 15.12, zz + 0.05), M["steel"])
    for k in range(53):
        x = gx0 + 0.05 + k * 0.1
        site.box((x, 15.07, 0.05), (x + 0.02, 15.1, 1.75), M["steel"])
    site.box((gx0, 15.06, 0.05), (gx1, 15.11, 1.1), M["steel"])
    for x, y, s in ((-6, 9, 1.0), (L + 6, 6, 1.2), (L * 0.35, 19, 1.1), (-4, 20, 0.9)):
        site.cyl((x, y), 0.18 * s, -0.2, 2.6 * s, M["trunk"], n=10, r2=0.12 * s)
        site.sphere((x, y, 3.1 * s), (1.6 * s, 1.6 * s, 1.3 * s), M["leaf"], seg=12, rings=8)
        site.sphere((x + 0.7 * s, y - 0.4 * s, 2.6 * s), (1.0 * s, 1.0 * s, 0.9 * s), M["leaf"], seg=10, rings=6)
    for mb in (body, face, rail, site):
        mb.done()


# ---------------------------------------------------------------- room shell (identical in both variants)
def build_shell(coll, F, M):
    """F: finish materials {floor, wall, ceiling, bath_floor, bath_wall}."""
    sh = MB(coll.name + "_cangkang", coll, mirror=True)
    sh.box((-T, -D - T, -0.12), (W + T, T, 0), F["floor"])
    sh.box((-T, -D - T, H), (W + T, T, H + 0.12), F["ceiling"])
    wall(sh, "x", 0, T, -T, W + T, 0, H, FRONT_HOLES, F["wall"])
    sh.box((-T, -D - T, 0), (W + T, -D, H), F["wall"])
    sh.box((-T, -D, 0), (0, 0, H), F["wall"])
    sh.box((W, -D, 0), (W + T, 0, H), F["wall"])
    # bathroom box
    wall(sh, "y", BX0, BX0 + BT, -D, BY0, 0, H, [BATH_DOOR], F["wall"])
    sh.box((BX0, BY0 - BT, 0), (W, BY0, H), F["wall"])
    sh.box((BX0 + BT, -D, 0), (W, BY0 - BT, 0.06), F["bath_floor"])
    # bathroom wall tiles (inner faces), up to 2.0 m
    tz = 2.0
    sh.box((BX0 + BT, -D, 0.06), (W - 0.0, -D + 0.012, tz), F["bath_wall"])
    sh.box((BX0 + BT, BY0 - BT - 0.012, 0.06), (W, BY0 - BT, tz), F["bath_wall"])
    sh.box((W - 0.012, -D, 0.06), (W, BY0 - BT, tz), F["bath_wall"])
    for y0, y1 in ((-D, BATH_DOOR[0]), (BATH_DOOR[1], BY0 - BT)):
        sh.box((BX0 + BT, y0, 0.06), (BX0 + BT + 0.012, y1, tz), F["bath_wall"])
    sh.box((BX0 + BT, BATH_DOOR[0], BATH_DOOR[3]), (BX0 + BT + 0.012, BATH_DOOR[1], tz), F["bath_wall"])
    # bath door frame
    y0, y1, _, z1 = BATH_DOOR
    for x in (BX0 - 0.01, BX0 + BT - 0.02):
        sh.box((x, y0, 0), (x + 0.03, y0 + 0.04, z1), F["bath_frame"])
        sh.box((x, y1 - 0.04, 0), (x + 0.03, y1, z1), F["bath_frame"])
        sh.box((x, y0, z1 - 0.04), (x + 0.03, y1, z1), F["bath_frame"])
    front_fills(sh, M, M["glass"])
    # AC on the front wall, above the windows
    sh.box((0.25, -0.22, 2.64), (1.15, 0, 2.94), M["ac"])
    sh.box((0.3, -0.225, 2.66), (1.1, -0.2, 2.7), M["ac_slot"])
    sh.box((1.75, -0.012, 1.2), (1.83, 0, 1.32), M["ac"])  # switch
    sh.done()
    # outside the window: terrace + yard (so the glass does not look into nothing)
    out = MB(coll.name + "_luar", coll, mirror=True)
    out.box((-3, T, -0.15), (W + 3, T + WALK, 0), M["tile_ext"])
    out.box((-6, T + WALK, -0.2), (W + 6, 14, -0.15), M["paving"])
    out.box((-6, T, H + 0.12), (W + 6, T + WALK, H + 0.37), mat("Slab white", "#ecebe7", 0.8))
    for x in (-T / 2 - 0.13, W + T / 2 - 0.13):
        out.box((x, T, 0), (x + 0.26, T + 0.16, H), mat("Fascia black", "#222224", 0.5))
    out.done()


def floor_lines(mb, x0, x1, y0, y1, z, step_x, step_y, m, w=0.004):
    if step_x:
        x = x0 + step_x
        while x < x1 - 1e-3:
            mb.box((x - w / 2, y0, z), (x + w / 2, y1, z + 0.0015), m)
            x += step_x
    if step_y:
        y = y0 + step_y
        while y < y1 - 1e-3:
            mb.box((x0, y - w / 2, z), (x1, y + w / 2, z + 0.0015), m)
            y += step_y


# ---------------------------------------------------------------- variant: original (as in the photos)
def build_asli():
    coll = collection("Kamar_asli")
    M = common_mats()
    F = {
        "floor": mat("Granit krem", "#d9d2c5", 0.12),
        "wall": mat("Dinding putih", "#f4f4f2", 0.9),
        "ceiling": mat("Plafon PVC", "#f7f7f7", 0.5),
        "bath_floor": mat("Keramik KM coklat", "#c79a6a", 0.35),
        "bath_wall": mat("Keramik KM krem", "#e5d9c4", 0.3),
        "bath_frame": mat("Kusen kayu", "#8a6a4c", 0.6),
    }
    build_shell(coll, F, M)
    fx = MB("Kamar_asli_perabot", coll, mirror=True)
    grout = mat("Nat keramik", "#c4bcae", 0.6)
    floor_lines(fx, 0, W, -D, 0, 0, 0.6, 0.6, grout)
    floor_lines(fx, 0, W, -D, 0, H - 0.0015, 0, 0.2, mat("Garis PVC", "#dcdcdc", 0.6))
    # ceiling light (round panel)
    fx.cyl((1.6, -2.4), 0.14, H - 0.025, H, mat("Lampu putih", "#ffffff", 0.3, emit="#ffffff", strength=8.0))
    # single bed, black headboard, against the bathroom box
    base = mat("Divan abu", "#3b3b3e", 0.85)
    fx.box((2.58, -3.35, 0.06), (3.55, -1.4, 0.36), base)
    for x, y in ((2.62, -1.46), (3.47, -1.46), (2.62, -3.3), (3.47, -3.3)):
        fx.cyl((x, y), 0.025, 0, 0.06, mat("Kaki hitam", "#111111", 0.4), n=10)
    fx.box((2.52, -3.4, 0.06), (3.6, -3.3, 1.15), mat("Headboard hitam", "#1d1d1f", 0.35))
    fx.done()
    soft("Kasur", coll, (2.6, -3.3, 0.36), (3.53, -1.42, 0.6), mat("Kasur", "#ebe6dc", 0.75), 0.04)
    soft("Bantal 1", coll, (2.7, -3.27, 0.6), (3.43, -2.98, 0.72), mat("Bantal putih", "#f6f6f6", 0.8), 0.05)
    soft("Bantal 2", coll, (2.72, -3.12, 0.66), (3.41, -2.85, 0.77), mat("Bantal putih", "#f6f6f6", 0.8), 0.05)
    # wardrobe: brown left, white right with a mirror strip
    wd = MB("Lemari", coll, mirror=True)
    wood = mat("Kayu coklat", "#6e4b33", 0.6)
    white = mat("Putih lemari", "#f1f1ee", 0.35)
    wd.box((0.1, -5.0, 0), (0.92, -4.45, 1.88), wood)
    wd.box((0.1, -5.0, 0), (0.92, -4.45, 0.06), mat("Kaki hitam", "#111111", 0.4))
    wd.box((0.52, -4.452, 0.08), (0.9, -4.44, 1.84), white)
    wd.box((0.6, -4.442, 1.0), (0.82, -4.436, 1.72), mat("Cermin", "#cfd6da", 0.03, 1.0))
    for z in (0.5, 0.95, 1.4):
        wd.box((0.12, -4.452, z), (0.5, -4.444, z + 0.012), mat("Garis lemari", "#a88b6f", 0.4))
    wd.box((0.47, -4.44, 0.9), (0.49, -4.41, 1.1), M["chrome"])
    wd.box((0.54, -4.44, 0.9), (0.56, -4.41, 1.1), M["chrome"])
    wd.done()
    # bathroom: toilet against the inner front wall, bak mandi in the back corner
    km = MB("KM_asli", coll, mirror=True)
    porc = mat("Keramik putih", "#f5f5f2", 0.15)
    km.cyl((3.25, -3.85), 0.2, 0.06, 0.42, porc, r2=0.18)
    km.box((3.07, -3.55, 0.42), (3.43, -3.5 - 0.0, 0.8), porc)
    km.box((2.92, -5.0 + 0.012, 0.06), (3.6 - 0.012, -4.35, 0.78), mat("Bak fiber", "#ede4cf", 0.3))
    km.box((2.97, -4.95, 0.62), (3.55, -4.4, 0.781), mat("Air", "#9fc3cc", 0.05, alpha=0.7))
    km.cyl((2.95, -4.1), 0.07, 0.06, 0.07, mat("Saringan", "#9a9a9a", 0.3, 1.0), n=12)
    km.cyl((2.85, -4.2), 0.12, H - 0.025, H, mat("Lampu putih", "#ffffff", 0.3, emit="#ffffff", strength=8.0))
    km.done()


# ---------------------------------------------------------------- variant: luxury concept (same shell)
def build_mewah():
    coll = collection("Kamar_mewah")
    M = common_mats()
    F = {
        "floor": mat("Lantai kayu oak", "#a77a54", 0.42),
        "wall": mat("Dinding greige", "#eee7dc", 0.9),
        "ceiling": mat("Plafon gypsum", "#fbfaf7", 0.85),
        "bath_floor": mat("Batu gelap", "#4a4744", 0.35),
        "bath_wall": mat("Batu abu besar", "#8e8882", 0.25),
        "bath_frame": mat("Kusen walnut", "#4e3526", 0.5),
    }
    build_shell(coll, F, M)
    walnut = mat("Walnut", "#5a3c2a", 0.45)
    brass = mat("Kuningan", "#c9a366", 0.25, 1.0)
    warm = mat("LED hangat", "#ffe2b0", 0.3, emit="#ffd9a0", strength=10.0)
    linen = mat("Linen", "#d8cdbd", 0.95)
    fx = MB("Kamar_mewah_perabot", coll, mirror=True)
    floor_lines(fx, 0, W, -D, 0, 0, 0.19, 0, mat("Nat kayu", "#7c573b", 0.6), w=0.003)
    floor_lines(fx, 0, 0, -D, 0, 0, 0, 1.2, mat("Nat kayu", "#7c573b", 0.6), w=0.003)
    # skirting
    sk = mat("Plint walnut", "#4e3526", 0.5)
    fx.box((0, -D, 0), (W, -D + 0.012, 0.09), sk)
    fx.box((0, -D, 0), (0.012, 0, 0.09), sk)
    fx.box((W - 0.012, BY0, 0), (W, 0, 0.09), sk)
    # ceiling: perimeter soffit at 2.82 with a warm cove strip and downlights
    sof = mat("Plafon gypsum", "#fbfaf7", 0.85)
    s = 0.45
    for a, b in (((0, -D, 2.82), (W, -D + s, H)), ((0, -s, 2.82), (W, 0, H)), ((0, -D, 2.82), (s, 0, H)), ((W - s, -D, 2.82), (W, 0, H))):
        fx.box(a, b, sof)
    fx.box((s, -D + s, 2.83), (W - s, -D + s + 0.02, 2.86), warm)
    fx.box((s, -s - 0.02, 2.83), (W - s, -s, 2.86), warm)
    fx.box((s, -D + s, 2.83), (s + 0.02, -s, 2.86), warm)
    fx.box((W - s - 0.02, -D + s, 2.83), (W - s, -s, 2.86), warm)
    for x, y in ((0.22, -1.0), (0.22, -2.4), (0.22, -3.8), (1.8, -0.22), (W - 0.22, -1.0), (W - 0.22, -2.4)):
        fx.cyl((x, y), 0.045, 2.81, 2.82, warm, n=14)
        fx.cyl((x, y), 0.06, 2.815, 2.82, brass, n=14)
    # headboard wall: vertical walnut slats on the bathroom box front face
    for k in range(int((W - BX0) / 0.06)):
        x = BX0 + 0.01 + k * 0.06
        fx.box((x, BY0, 0), (x + 0.04, BY0 + 0.025, 2.82), walnut)
    fx.box((BX0, BY0 + 0.025, 2.6), (W, BY0 + 0.04, 2.62), warm)  # strip above the slats
    # queen bed on a floating walnut base with an under-glow
    fx.box((2.1, -3.3, 0.06), (3.52, -1.3, 0.1), warm)
    fx.box((2.0, -3.33, 0.1), (3.6, -1.25, 0.36), walnut)
    fx.done()
    for k, x0 in enumerate((2.02, 2.56, 3.08)):
        soft(f"Headboard panel {k + 1}", coll, (x0, -3.36, 0.42), (x0 + 0.5, -3.28, 1.45), mat("Beludru greige", "#b5a794", 0.95), 0.03)
    soft("Kasur mewah", coll, (2.03, -3.28, 0.36), (3.57, -1.3, 0.62), mat("Sprei putih", "#f5f2ec", 0.85), 0.05)
    soft("Selimut", coll, (2.0, -2.7, 0.55), (3.6, -1.26, 0.66), mat("Selimut putih", "#f1ede6", 0.9), 0.05)
    soft("Throw", coll, (1.99, -1.95, 0.6), (3.61, -1.45, 0.685), mat("Throw arang", "#3a3a3c", 0.95), 0.03)
    for k, (x0, x1, z0, c) in enumerate(((2.1, 2.75, 0.6, "#f7f5f0"), (2.85, 3.5, 0.6, "#f7f5f0"), (2.2, 2.7, 0.68, "#c4ae8e"), (2.9, 3.4, 0.68, "#c4ae8e"))):
        soft(f"Bantal {k + 1}", coll, (x0, -3.25 + 0.08 * (k // 2), z0), (x1, -2.98 + 0.06 * (k // 2), z0 + 0.16), mat(f"Bantal {c}", c, 0.9), 0.06)
    lx = MB("Kamar_mewah_aksesori", coll, mirror=True)
    # nightstand + lamp + pendant
    lx.box((1.5, -3.33, 0.18), (1.96, -2.92, 0.56), walnut)
    lx.box((1.52, -2.921, 0.33), (1.94, -2.918, 0.34), brass)
    for x, y in ((1.53, -3.3), (1.93, -3.3), (1.53, -2.95), (1.93, -2.95)):
        lx.box((x - 0.01, y - 0.01, 0), (x + 0.01, y + 0.01, 0.18), brass)
    lx.cyl((1.73, -3.12), 0.06, 0.56, 0.6, brass, n=14)
    lx.cyl((1.73, -3.12), 0.012, 0.6, 0.78, brass, n=8)
    lx.cyl((1.73, -3.12), 0.13, 0.76, 0.94, mat("Kap lampu", "#f3e6cf", 0.9, emit="#ffdfae", strength=1.5), n=20, r2=0.1)
    lx.cyl((2.15, -2.75), 0.004, 1.75, 2.82, mat("Kabel", "#111111", 0.5), n=6)
    lx.sphere((2.15, -2.75, 1.66), 0.11, mat("Kaca opal", "#fff4e0", 0.2, emit="#ffd9a0", strength=4.0))
    lx.cyl((2.15, -2.75), 0.03, 1.76, 1.8, brass, n=12)
    # built-in wardrobe on the left wall (walnut + bronze mirror door)
    lx.box((0, -D, 0), (0.62, BY0 + 0.1, 2.62), walnut)
    lx.box((0.62, -D + 0.02, 0.06), (0.625, -4.15, 2.58), mat("Cermin perunggu", "#8c7b66", 0.08, 0.9))
    lx.box((0.62, -4.13, 0.06), (0.625, BY0 + 0.08, 2.58), mat("Walnut pintu", "#634330", 0.4))
    lx.box((0.625, -4.17, 0.9), (0.64, -4.15, 1.7), brass)
    lx.box((0.625, -4.13, 0.9), (0.64, -4.11, 1.7), brass)
    lx.box((0.62, -D, 2.62), (0.64, BY0 + 0.1, 2.64), warm)
    # floating desk + round mirror + chair
    lx.box((0, -2.95, 0.72), (0.52, -1.75, 0.76), walnut)
    lx.box((0, -2.9, 0.58), (0.48, -1.8, 0.72), mat("Walnut pintu", "#634330", 0.4))
    lx.cyl((-2.35, 1.55), 0.42, 0.0, 0.02, brass, n=40, axis="x")
    lx.cyl((-2.35, 1.55), 0.4, 0.0, 0.025, mat("Cermin", "#cfd6da", 0.03, 1.0), n=40, axis="x")
    lx.cyl((0.3, -2.35), 0.025, 0.76, 0.9, brass, n=8)
    lx.sphere((0.3, -2.35, 0.95), (0.07, 0.07, 0.06), mat("Kaca opal", "#fff4e0", 0.2, emit="#ffd9a0", strength=4.0))
    for x, y in ((0.65, -2.55), (1.0, -2.55), (0.65, -2.15), (1.0, -2.15)):
        lx.box((x - 0.012, y - 0.012, 0), (x + 0.012, y + 0.012, 0.45), brass)
    lx.done()
    soft("Kursi dudukan", coll, (0.6, -2.6, 0.42), (1.05, -2.1, 0.52), mat("Beludru hijau", "#5f6f5c", 0.95), 0.04)
    soft("Kursi sandaran", coll, (0.98, -2.6, 0.5), (1.07, -2.1, 0.95), mat("Beludru hijau", "#5f6f5c", 0.95), 0.04)
    # lounge corner: armchair, side table, plant
    soft("Sofa dudukan", coll, (0.15, -1.3, 0.2), (0.95, -0.55, 0.45), mat("Boucle krem", "#e7dfd2", 0.95), 0.06)
    soft("Sofa sandaran", coll, (0.08, -1.3, 0.35), (0.25, -0.55, 0.9), mat("Boucle krem", "#e7dfd2", 0.95), 0.06)
    soft("Sofa lengan 1", coll, (0.15, -1.38, 0.2), (0.95, -1.25, 0.65), mat("Boucle krem", "#e7dfd2", 0.95), 0.05)
    soft("Sofa lengan 2", coll, (0.15, -0.6, 0.2), (0.95, -0.47, 0.65), mat("Boucle krem", "#e7dfd2", 0.95), 0.05)
    soft("Bantal sofa", coll, (0.25, -1.15, 0.45), (0.38, -0.7, 0.8), mat("Bantal terakota", "#b7714d", 0.9), 0.05)
    dec = MB("Kamar_mewah_dekor", coll, mirror=True)
    for x, y in ((0.2, -1.33), (0.9, -1.33), (0.2, -0.5), (0.9, -0.5)):
        dec.cyl((x, y), 0.02, 0, 0.2, walnut, n=8)
    dec.cyl((1.2, -0.95), 0.22, 0.48, 0.51, mat("Marmer putih", "#efece6", 0.15), n=28)
    dec.cyl((1.2, -0.95), 0.03, 0, 0.48, brass, n=10)
    dec.cyl((1.2, -0.95), 0.16, 0, 0.012, brass, n=20)
    dec.cyl((1.25, -0.9), 0.05, 0.51, 0.64, mat("Vas keramik", "#2f3b37", 0.4), n=14, r2=0.03)
    dec.cyl((0.35, -0.25), 0.16, 0, 0.42, mat("Pot tanah liat", "#a25f3c", 0.8), n=18, r2=0.19)
    leaf = mat("Daun", "#3f6b3a", 0.8)
    for k, (dx, dy, dz, r) in enumerate(((0, 0, 0.95, 0.32), (0.12, 0.08, 1.25, 0.24), (-0.1, -0.05, 1.4, 0.2), (0.05, -0.1, 0.7, 0.26))):
        dec.sphere((0.35 + dx, -0.25 + dy, dz), (r, r, r * 1.2), leaf, seg=10, rings=7)
    dec.cyl((0.35, -0.25), 0.02, 0.42, 1.2, mat("Batang", "#5a4632", 0.8), n=8)
    # rug
    dec.box((1.15, -2.95, 0), (3.6, -0.75, 0.012), mat("Karpet", "#d4cabb", 1.0))
    dec.box((1.25, -2.85, 0.012), (3.5, -0.85, 0.014), mat("Karpet tengah", "#c8bba8", 1.0))
    # curtains: linen stacks beside the window groups + sheer over the glass, on a ceiling track
    dec.box((0.05, -0.16, 2.3), (2.6, -0.12, 2.33), mat("Rel tirai", "#2a2a2a", 0.5, 0.5))
    sheer = mat("Tirai tipis", "#ffffff", 0.9, alpha=0.45)
    dec.box((0.2, -0.11, 0.05), (1.6, -0.1, 2.3), sheer)
    def curtain(x0, x1):
        n = int((x1 - x0) / 0.05)
        for k in range(n):
            x = x0 + k * 0.05
            dy = 0.025 if k % 2 else 0.0
            dec.box((x, -0.2 + dy, 0.03), (x + 0.055, -0.16 + dy, 2.3), linen)
    curtain(0.02, 0.22)
    curtain(1.6, 1.88)
    # AC cover strip in walnut above windows? keep AC as is (same building services)
    dec.done()
    # bathroom: shower behind glass, floating vanity with backlit mirror, wall-hung toilet
    km = MB("KM_mewah", coll, mirror=True)
    porc = mat("Keramik putih", "#f5f5f2", 0.15)
    km.box((2.9, -D + 0.012, 0.06), (2.91, -4.2, 2.0), mat("Kaca shower", "#d9eef2", 0.03, alpha=0.2))
    km.box((2.9, -4.21, 0.06), (2.92, -4.19, 2.0), brass)
    km.box((3.2, -4.8, 0.061), (3.5, -4.75, 0.065), brass)  # linear drain
    km.cyl((3.25, -4.6), 0.012, 2.1, 2.3, brass, n=8)
    km.box((3.0, -4.75, 2.08), (3.5, -4.45, 2.1), brass)  # rain shower head
    km.box((3.58, -4.9, 1.0), (3.59, -4.85, 1.15), brass)
    km.box((2.15, BY0 - BT - 0.5, 0.55), (2.8, BY0 - BT, 0.85), walnut)
    km.box((2.15, BY0 - BT - 0.52, 0.85), (2.8, BY0 - BT, 0.88), mat("Marmer putih", "#efece6", 0.15))
    km.cyl((2.47, BY0 - BT - 0.26), 0.17, 0.88, 1.0, porc, n=24, r2=0.19)
    km.cyl((2.47, BY0 - BT - 0.06), 0.012, 0.88, 1.15, brass, n=8)
    km.box((2.2, BY0 - BT - 0.03, 1.15), (2.75, BY0 - BT - 0.012, 1.85), mat("Cermin", "#cfd6da", 0.03, 1.0))
    km.box((2.17, BY0 - BT - 0.012, 1.12), (2.78, BY0 - BT - 0.011, 1.88), warm)
    km.box((3.05, BY0 - BT - 0.55, 0.32), (3.45, BY0 - BT - 0.12, 0.45), porc)
    km.box((3.05, BY0 - BT - 0.12, 0.3), (3.45, BY0 - BT - 0.012, 0.9), porc)
    km.box((3.18, BY0 - BT - 0.013, 1.0), (3.32, BY0 - BT - 0.011, 1.08), brass)
    km.box((BX0 + BT + 0.05, -D + 0.05, 2.7), (W - 0.05, BY0 - BT - 0.05, 2.72), warm)
    km.box((BX0 + BT, -D, 2.72), (W, BY0 - BT, H), sof)
    km.done()


def build_all():
    reset()
    MATS.clear()
    build_building()
    build_asli()
    build_mewah()


def show_only(name):
    for c in bpy.data.collections:
        c.hide_viewport = c.name != name
        c.hide_render = c.name != name


def export_all():
    import os

    os.makedirs(OUT, exist_ok=True)
    for coll_name, file in (("Gedung", "kost-gedung.glb"), ("Kamar_asli", "kamar-asli.glb"), ("Kamar_mewah", "kamar-mewah.glb")):
        show_only(coll_name)
        bpy.ops.object.select_all(action="DESELECT")
        for ob in bpy.data.collections[coll_name].objects:
            ob.select_set(True)
        bpy.ops.export_scene.gltf(
            filepath=os.path.join(OUT, file),
            export_format="GLB",
            use_selection=True,
            export_apply=True,
            export_yup=True,
            export_lights=False,
            export_cameras=False,
        )
    for c in bpy.data.collections:
        c.hide_viewport = False
        c.hide_render = False
