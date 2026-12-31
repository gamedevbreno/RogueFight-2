"""
Modela os ataques e gera public/sprites/attacks.png e .json. A cena fica em art/blender/ataques/ataques.blend.

  blender -b --factory-startup --python-exit-code 1 --python tools/sprites/ataques.py

Para os chefes do segundo ato, acrescente -- chefes ao comando. O atlas attacks-bosses
e a cena chefes.blend são independentes para respeitar o limite de 4096 px por textura.

Uma unidade do Blender é um pixel do atlas. Cada quadro é uma malha em sua própria célula, vista de
cima por uma câmera ortográfica: um só render é o atlas inteiro. Ataques com direção apontam para +X e
o jogo os gira. Explosão e pancada não giram; a altura delas é inclinada para o alto da tela, então o
chão continua sendo um círculo exato e o volume aparece.

`unit` é a medida do quadro que equivale ao tamanho do ataque no jogo: raio, alcance ou raio do projétil.
"""
import json
import math
import os
import random
import sys
import tempfile

import bpy
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
sys.path.insert(0, HERE)
from atlas import read_png, write_png  # noqa: E402

TAU = math.tau
LIGHT = Vector((-0.45, 0.55, 0.7)).normalized()
LEAN = 0.6          # quanto a altura sobe na tela nos ataques que não giram
INK = "#2a1020"
GOLD = ("#c8541c", "#ffb52e", "#fff3c4")
FIRE = ("#b3202a", "#ff6a2b", "#ffe08a")
CRIMSON = ("#7d0f2b", "#f0243f", "#ffc46b")
MINT = ("#0f6f86", "#38e0c8", "#eafff8")
VIOLET = ("#5a1f8f", "#c65cff", "#ffe3ff")
SOULS = ("#0f6b4a", "#3fe08f", "#e6ffd8")
STONE = ("#4b4656", "#8d8794", "#cfc8c4")


def linear(color):
    v = [int(color[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in v]


def ease(t):
    return 1 - (1 - t) ** 3


def clamp(t):
    return min(1.0, max(0.0, t))


class Model:
    """Faces planas com cor própria. `toon` escurece a cor em três tons conforme a luz."""

    def __init__(self):
        self.verts, self.faces, self.colors = [], [], []

    def face(self, points, color, toon=False):
        points = [Vector(p) for p in points]
        shade = 1.0
        if toon:
            normal = (points[1] - points[0]).cross(points[2] - points[0])
            if normal.length > 0:
                lit = normal.normalized().dot(LIGHT)
                shade = 1.0 if lit > 0.6 else 0.72 if lit > 0.15 else 0.45
        start = len(self.verts)
        self.verts += points
        self.faces.append(list(range(start, start + len(points))))
        self.colors.append([c * shade for c in linear(color)])

    def solid(self, bm_verts, bm_faces, matrix, color):
        for f in bm_faces:
            self.face([matrix @ bm_verts[i] for i in f], color, True)

    # ── Peças ──
    def crescent(self, a0, a1, radius, width, color, z, head=0.5, steps=40):
        """Lâmina de luz com ponta fina nos dois lados. `head` é onde fica a parte larga."""
        for i in range(steps):
            points = []
            for s in (i / steps, (i + 1) / steps):
                fat = math.sin(math.pi * s ** (math.log(0.5) / math.log(head))) ** 0.85
                a = a0 + (a1 - a0) * s
                points.append((a, radius - width * fat))
            (p, q), (r, s2) = points
            self.face([(radius * math.cos(p), radius * math.sin(p), z), (q * math.cos(p), q * math.sin(p), z),
                       (s2 * math.cos(r), s2 * math.sin(r), z), (radius * math.cos(r), radius * math.sin(r), z)], color)

    def ring(self, radius, width, color, z, wobble=None, steps=72):
        self.crescent_like(radius, width, color, z, wobble or (lambda a: 1), steps)

    def crescent_like(self, radius, width, color, z, fat, steps):
        for i in range(steps):
            a, b = TAU * i / steps, TAU * (i + 1) / steps
            ra, rb = radius - width * fat(a), radius - width * fat(b)
            self.face([(radius * math.cos(a), radius * math.sin(a), z), (ra * math.cos(a), ra * math.sin(a), z),
                       (rb * math.cos(b), rb * math.sin(b), z), (radius * math.cos(b), radius * math.sin(b), z)], color)

    def star(self, points, inner, outer, color, z, turn=0.0, jitter=None):
        rim = []
        for i in range(points * 2):
            a = turn + TAU * i / (points * 2)
            r = outer * (jitter(i // 2) if jitter else 1) if i % 2 == 0 else inner
            rim.append((r * math.cos(a), r * math.sin(a), z))
        for i in range(len(rim)):
            self.face([(0, 0, z), rim[i], rim[(i + 1) % len(rim)]], color)

    def blade(self, start, end, width, color, z, belly=0.35):
        """Risco com duas pontas entre dois pontos do plano."""
        s, e = Vector((*start, z)), Vector((*end, z))
        d = e - s
        side = Vector((-d.y, d.x, 0)).normalized() * width / 2
        middle = s + d * belly
        self.face([s, middle - side, e, middle + side], color)

    def ball(self, center, radius, color, stretch=(1, 1, 1), detail=2):
        verts, faces = SPHERES[detail]
        m = Matrix.Translation(center) @ Matrix.Diagonal((radius * stretch[0], radius * stretch[1], radius * stretch[2], 1))
        self.solid(verts, faces, m, color)

    def puff(self, x, y, height, size, colors, base=40, squash=0.92):
        """Nuvem de desenho: três discos com a luz no alto. Cada cor tem sua camada, então as nuvens se fundem."""
        lift = y + LEAN * height
        for k, (scale, shift) in enumerate(((1, 0), (0.76, 0.14), (0.42, 0.3))):
            z = base + k * 20 - y * 0.02
            cx, cy, radius = x - shift * size * 0.6, lift + shift * size, size * scale
            rim = [(cx + radius * math.cos(TAU * i / 28), cy + squash * radius * math.sin(TAU * i / 28) - LEAN * z, z) for i in range(28)]
            self.face(rim, colors[k])

    def rock(self, center, radius, color, seed):
        rnd = random.Random(seed)
        verts, faces = SPHERES[1]
        m = Matrix.Translation(center) @ Matrix.Rotation(rnd.random() * TAU, 4, Vector((rnd.random(), rnd.random(), 1)))
        rough = [v * radius * rnd.uniform(0.7, 1.2) for v in verts]
        self.solid(rough, faces, m, color)

    def crystal(self, center, direction, length, width, color, sides=5, belly=0.4):
        """Dois cones unidos pela base; o maior aponta para `direction`."""
        d = Vector(direction).normalized()
        turn = Vector((0, 0, 1)).rotation_difference(d).to_matrix().to_4x4()
        m = Matrix.Translation(center) @ turn
        low, high = m @ Vector((0, 0, -length * belly)), m @ Vector((0, 0, length * (1 - belly)))
        rim = [m @ Vector((width * math.cos(TAU * i / sides), width * math.sin(TAU * i / sides), 0)) for i in range(sides)]
        for i in range(sides):
            a, b = rim[i], rim[(i + 1) % sides]
            self.face([a, b, high], color, True)
            self.face([b, a, low], color, True)

    def lean(self):
        self.verts = [Vector((v.x, v.y + LEAN * v.z, v.z)) for v in self.verts]
        return self

    def turned(self, angle):
        m = Matrix.Rotation(angle, 4, "Z")
        self.verts = [m @ v for v in self.verts]
        return self


def sphere(detail):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=detail, radius=1)
    o = bpy.context.object
    data = [v.co.copy() for v in o.data.vertices], [list(p.vertices) for p in o.data.polygons]
    bpy.data.objects.remove(o)
    return data


# ───────────── Ataques ─────────────
def arc_slash(t, colors, half, flames=False):
    """O corte varre de um lado ao outro; a cauda alcança a ponta e ele some afinando."""
    m = Model()
    head = -half + 2 * half * ease(clamp(t / 0.6))
    tail = -half + 2 * half * clamp((t - 0.4) / 0.6) ** 1.6 * 0.7
    fade = 1 - clamp((t - 0.45) / 0.55) * 0.85
    for width, reach, color, z in ((44, 100, colors[0], 0), (32, 98, colors[1], 2), (13, 96, colors[2], 4)):
        m.crescent(tail, head, reach, width * fade, color, z, 0.62)
    if flames:
        for i in range(9):
            s = (i + 0.5) / 9
            a = tail + (head - tail) * s
            size = 26 * math.sin(math.pi * s) * fade * (0.7 + 0.5 * (i % 2))
            p = (74 * math.cos(a), 74 * math.sin(a))
            m.blade(p, (p[0] - size * math.cos(a) + size * math.sin(a), p[1] - size * math.sin(a) - size * math.cos(a)), 13 * fade, colors[1], 1, 0.3)
    for i in range(5):  # faíscas soltas na frente do corte
        a = head - 0.16 * i - 0.05
        r = 88 - 9 * (i % 3) + 8 * t
        if a > tail and t > 0.15:
            m.blade((r * math.cos(a), r * math.sin(a)), ((r + 1) * math.cos(a + 0.16), (r + 1) * math.sin(a + 0.16)), 5 * fade, colors[2], 6)
    return m


def claw(t, colors, half):
    m = Model()
    fade = 1 - clamp((t - 0.45) / 0.55) * 0.85
    for k, reach in enumerate((99, 77, 55)):
        d = clamp(t * 1.15 - 0.07 * k)
        head = -half + 2 * half * ease(clamp(d / 0.55))
        tail = -half + 2 * half * clamp((d - 0.4) / 0.6) ** 1.6 * 0.7
        m.crescent(tail, head, reach, 19 * fade, colors[0], 0, 0.6, 28)
        m.crescent(tail + 0.02, head, reach - 2, 13 * fade, colors[1], 2, 0.6, 28)
        m.crescent(tail + 0.05, head, reach - 3, 5 * fade, colors[2], 4, 0.6, 28)
    return m


def sword_trail(m, tail, head, radius, width, fade, t, seed):
    """Fio de luz, estrias no metal e lascas que se soltam ao longo do arco."""
    span = head - tail
    def xy(a, r):
        return (r * math.cos(a), r * math.sin(a))

    def strip(begin, end, offset, breadth, color, layer, peak=0.7):
        m.crescent(tail + span * begin, tail + span * end, radius - offset * fade,
                   breadth * fade, color, layer, peak, 48)

    strip(0, 1, 0, width, "#b33419", 1)
    strip(0.06, 1, 1, width * .87, "#ff6816", 2)
    strip(0.11, 1, 2, width * .66, "#ffbc21", 3)
    strip(0.18, 1, 2, width * .4, "#fff683", 4)
    strip(0.24, 1, 2, width * .25, "#fffff6", 5)
    strip(0, .83, 0, 1.7, "#fff6a0", 6)
    strip(.05, .64, width * .54, 3, "#fff9ab", 7)
    strip(.09, .77, width * 1.1, 4, "#ffb022", 2)
    strip(.25, .68, width * 1.16, 1.6, "#fffde6", 3)
    strip(.25, .57, width * 1.54, 2, "#ff7b21", 1)

    rng = random.Random(seed)
    for i in range(21):
        s = rng.uniform(.08, .96)
        a = tail + span * s
        r = radius - rng.uniform(.52, 1.67) * width * fade
        length = rng.uniform(.03, .22) * span
        m.blade(xy(a, r), xy(max(tail, a - length), r - rng.uniform(2, 14) * fade),
                rng.uniform(1, 4) * fade, ("#ff8a15", "#ffde42", "#fffbe1")[i % 3], 8 + i / 100)

    for i in range(15):
        birth = rng.uniform(.03, .52)
        life = (t - birth) / rng.uniform(.26, .56)
        a = rng.uniform(.15, .85)
        depth = rng.uniform(.68, 1.8)
        if not 0 < life < 1:
            continue
        angle = tail + span * a
        r = radius - width * depth * (1.18 - life)
        x, y = xy(angle, r)
        size = (7 if i % 4 == 0 else 3.5) * math.sin(math.pi * life)
        for j in range(2):
            dx, dy = xy(.32 + j * math.pi / 2, size * (1 + .6 * j))
            m.blade((x - dx, y - dy), (x + dx, y + dy), size * .54,
                    "#ffffbf" if i % 2 else "#ffb226", 10 + i * .1 + j * .02, .5)


def sword_cut(t):
    m = Model()
    half = math.pi / 3
    head = -half + 2 * half * ease(clamp(t / .71))
    tail = -half + 2 * half * clamp((t - .37) / .68) ** 1.65
    fade = 1 - .93 * clamp((t - .48) / .52)
    sword_trail(m, tail, head, 100, 26, fade, t, 31)
    return m


def spin(t):
    m = Model()
    head = TAU * (1.5 * t - .34 * t * t) + .48
    fade = 1 - .92 * clamp((t - .54) / .46)
    length = (1.15 + 1.87 * ease(clamp(t / .4))) * (.52 + .48 * fade)
    for i in range(2):
        a = head + i * math.pi
        sword_trail(m, a - length, a, 120, 30, fade, t, 52 + i)
        m.crescent(a - length * .91, a - length * .12, 63, 6 * fade, "#ff9721", 3, .68)
        m.crescent(a - length * .72, a - length * .14, 62, 3 * fade, "#fff7aa", 4, .71)
        m.crescent(a - length * .98, a - length * .5, 48, 2 * fade, "#ffde7c", 3, .55)
    return m



def nova(t):
    m = Model()
    def pos(a, r):
        return r * math.cos(a), r * math.sin(a)

    radius = 118 * ease(clamp(t / .56))
    fade = 1 - clamp((t - .45) / .55)
    for k in range(6):
        a = k * TAU / 6 + t * .86
        b = a + TAU / 6
        m.crescent(a, b, radius, 7 * fade, "#0facbb", 0)
        m.crescent(a, b, radius, 2.6 * fade, "#a4fff8", 1)
        m.crescent(a + .1, b + .08, radius - 11, 2.7 * fade, "#43f3de", 2)
        m.blade(pos(a, radius - 17 * fade), pos(a, radius), 9 * fade, "#fbf3ff", 3)
        m.blade(pos(a, radius - 26 * fade), pos(a, radius - 8 * fade), 7 * fade, "#b58cff", 2.5)
        m.blade(pos(a, radius - 19), pos(a + TAU / 3, radius - 19), 2.7 * fade, "#8b62e9", 1.5 + .05*k, .5)
    rng = random.Random(313)
    for i in range(12):
        a = TAU * i / 12 + .17
        length = (62 if i % 2 == 0 else 37) * fade
        r = radius * (.78 - .27 * fade) + rng.uniform(-7, 7)
        up = math.sin(math.pi * t) * rng.uniform(15, 36)
        x, y = pos(a, r)
        point = (x, y, up)
        direction = (*pos(a, 1), .72)
        m.crystal(point, direction, length, length * .175, "#8b58ff" if i % 2 else "#39e8eb", 5)
        x, y = pos(a, r + length * .14)
        m.crystal((x, y, up + length * .15), direction, length * .72, length * .066, "#fcffff", 4)
    m.lean()
    bloom = clamp((.79 - t) / .43)
    if bloom:
        for k, (col, r) in enumerate([("#5634ab", 88), ("#19ccc6", 77), ("#87fff0", 65), ("#ffffff", 53)]):
            m.star(8, r * bloom * .34, r * bloom, col, 91 + k, .35 * t, lambda i: .64 if i % 2 else 1)
        m.blade((0, -61*bloom), (0, 114*bloom), 13*bloom, "#edfffd", 96, .37)
    for j in range(36):
        a = rng.random() * TAU
        x, y = pos(a, rng.uniform(.24, .94) * radius)
        y += rng.uniform(2, 40) * t
        s = rng.uniform(2, 9) * fade ** .6
        for k in range(2):
            dx, dy = pos(k*math.pi/2 + .13, s*(1+k*.7))
            m.blade((x-dx, y-dy), (x+dx, y+dy), s*.55, ("#aefff9", "#c398ff", "#ffffff")[j%3], 100+j+k*.1, .5)
    return m


def explosion(t, colors, smoke=("#3a1a2c", "#7d2a33", "#c8541c")):
    m = Model()
    rnd = random.Random(7)
    grow, fade = ease(clamp(t / 0.45)), 1 - clamp((t - 0.4) / 0.6)
    wave = 118 * ease(clamp(t / 0.6))
    if t < 0.95:
        m.ring(wave + 2, 24 * fade + 3, colors[0], 0.1, lambda a: 0.8 + 0.2 * math.sin(9 * a))
        m.ring(wave, 14 * fade + 2, colors[1], 0.2, lambda a: 0.8 + 0.2 * math.sin(9 * a))
    if t < 0.45:
        m.star(11, 46 * grow, 116 * grow, colors[1], 0.5, 0.2, lambda i: 0.75 + 0.25 * (i % 3) / 2)
        m.star(11, 32 * grow, 88 * grow, colors[2], 0.8, 0.2, lambda i: 0.75 + 0.25 * (i % 3) / 2)
    for i in range(16):
        a, far = TAU * i / 16 + rnd.uniform(-0.15, 0.15), rnd.uniform(0.35, 0.86)
        r = 118 * far * grow
        up = rnd.uniform(18, 60) * math.sin(math.pi * clamp(t * 0.9 + 0.1))
        size = rnd.uniform(17, 30) * (0.45 + grow * 0.75) * fade ** 0.7
        p = (r * math.cos(a), r * math.sin(a), 6 + up)
        if size < 2:
            continue
        burning = t < 0.5 or i % 2
        m.puff(p[0] * 0.92, p[1] * 0.92, up, size * 1.25, colors if burning else smoke, 40 if burning else 32)
    if t < 0.6:
        core = 44 * grow * (1 - clamp((t - 0.25) / 0.35))
        if core > 2:
            m.puff(0, -10, 40, core, (colors[1], colors[2], "#ffffff"), 100)
    return m.lean()


def slam(t, ember=FIRE[1], dust="#e9d9bd"):
    m = Model()
    rnd = random.Random(3)
    grow, fade = ease(clamp(t / 0.35)), 1 - clamp((t - 0.45) / 0.55)
    for i in range(9):  # rachaduras em brasa
        a, r, x, y = TAU * i / 9 + rnd.uniform(-0.15, 0.15), 8.0, 0.0, 0.0
        points = [(8 * math.cos(a), 8 * math.sin(a))]
        for k in range(3):
            r += 34 * grow
            b = a + rnd.uniform(-0.2, 0.2)
            points.append((r * math.cos(b), r * math.sin(b)))
        for k in range(3):
            w = (17 - 4.5 * k) * (0.25 + 0.75 * fade)
            m.blade(points[k], points[k + 1], w, "#1d1320", 0.2, 0.3)
            m.blade(points[k], points[k + 1], w * 0.45 * fade, ember, 0.4, 0.3)
    wave = 118 * ease(clamp(t / 0.55))
    m.ring(wave, 13 * fade + 2, dust, 0.1, lambda a: 0.7 + 0.3 * math.sin(13 * a))
    for i in range(14):  # pedras que saltam no anel
        a = TAU * i / 14 + rnd.uniform(-0.1, 0.1)
        r = (0.5 + 0.38 * (i % 3) / 2) * 118 * (0.55 + 0.45 * grow)
        size = rnd.uniform(9, 17) * (1 - clamp((t - 0.7) / 0.3))
        up = rnd.uniform(30, 75) * math.sin(math.pi * clamp(t * 1.15))
        if size > 1:
            m.rock((r * math.cos(a), r * math.sin(a), 4 + up), size, STONE[1] if i % 2 else STONE[2], i)
    for i in range(18):  # poeira
        a = TAU * i / 18
        size = rnd.uniform(8, 14) * math.sin(math.pi * clamp(0.15 + t * 0.85))
        if size > 1:
            m.puff(wave * 0.93 * math.cos(a), wave * 0.93 * math.sin(a), 4, size, ("#8f7f73", "#c9b79c", "#efe3cb"))
    return m.lean()


def rune(_):
    """Círculo mágico no chão; o jogo o faz girar."""
    m = Model()
    for r, w, c in ((119, 5, MINT[1]), (108, 2.5, MINT[1]), (62, 3, MINT[1])):
        m.ring(r, w, c, 0)
    for k in range(2):
        p = [(106 * math.cos(TAU * i / 3 + k * math.pi / 3), 106 * math.sin(TAU * i / 3 + k * math.pi / 3)) for i in range(3)]
        for i in range(3):
            a, b = Vector(p[i]), Vector(p[(i + 1) % 3])
            side = (b - a).orthogonal().normalized() * 1.6
            m.face([(*(a + side), 0), (*(a - side), 0), (*(b - side), 0), (*(b + side), 0)], MINT[1])
    for i in range(6):
        a = TAU * i / 6 + TAU / 12
        c = Matrix.Rotation(a, 4, "Z")
        for size, color, z in ((15, MINT[0], 1), (9, MINT[2], 2)):
            m.face([c @ Vector(v) for v in ((85 - size, 0, z), (85, -size * 0.6, z), (85 + size, 0, z), (85, size * 0.6, z))], color)
    m.star(4, 7, 30, MINT[1], 1)
    m.star(4, 4, 18, MINT[2], 2)
    return m


def portal(t):
    """Redemoinho no chão com aro de pedra. Quatro braços: um quarto de volta fecha o laço."""
    m = Model()
    m.ring(100, 100, INK, 0)
    m.ring(82, 82, VIOLET[0], 1)
    turn = -TAU / 4 * t
    for color, width, shift, z in ((VIOLET[1], 0.62, 0, 2), (MINT[1], 0.34, 0.12, 3), (MINT[2], 0.12, 0.2, 4)):
        for arm in range(4):
            for i in range(26):
                points = []
                for s in (i / 26, (i + 1) / 26):
                    a, r = turn + TAU * arm / 4 + shift + 2.6 * s, 82 * (1 - s) + 6
                    fat = width * math.sin(math.pi * min(1, 0.12 + s * 0.88)) ** 0.8
                    points.append(((r * math.cos(a - fat), r * math.sin(a - fat), z), (r * math.cos(a + fat), r * math.sin(a + fat), z)))
                (p, q), (r2, s2) = points
                m.face([p, q, s2, r2], color)
    m.star(8, 9, 20, MINT[2], 6, turn * 2)
    for i in range(12):
        a0, a1 = TAU * (i + 0.06) / 12, TAU * (i + 0.94) / 12
        for r0, r1, color, z in ((80, 101, STONE[0], 7), (83, 97, STONE[1], 8), (92, 97, STONE[2], 9)):
            m.face([(r * math.cos(a), r * math.sin(a), z) for r, a in ((r0, a0), (r1, a0), (r1, (a0 + a1) / 2), (r1, a1), (r0, a1), (r0, (a0 + a1) / 2))], color)
    glow = 0.5 + 0.5 * math.cos(TAU * t)
    for i in range(4):
        c = Matrix.Rotation(TAU * i / 4 + TAU / 8, 4, "Z")
        for size, color, z in ((15, INK, 10), (11, MINT[0], 11), (5 + 3 * glow, MINT[2], 12)):
            m.face([c @ Vector(v) for v in ((90 - size, 0, z), (90, -size * 0.7, z), (90 + size, 0, z), (90, size * 0.7, z))], color)
    return m


def rush(t):
    """Onda de choque da investida. A frente fica na borda do círculo de dano, a cauda para trás."""
    m = Model()
    beat = math.sin(TAU * t)
    for width, reach, color, z in ((26, 47 + beat, CRIMSON[0], 0), (18, 45 + beat, FIRE[1], 2), (7, 43 + beat, FIRE[2], 4)):
        m.crescent(-1.45, 1.45, reach, width, color, z)
    rnd = random.Random(5)
    for i in range(9):
        y = -38 + 76 * i / 8
        front = math.sqrt(max(0, 42 ** 2 - y * y)) * 0.4
        length = 62 + 34 * ((rnd.random() + t) % 1) + (24 - abs(y) * 0.5)
        m.blade((front, y), (front - length, y * 0.75), 9, CRIMSON[0], 0, 0.2)
        m.blade((front, y), (front - length * 0.75, y * 0.8), 5, FIRE[1] if i % 2 else FIRE[2], 1, 0.2)
    return m


def tail(m, t, colors, half, length, seed):
    rnd = random.Random(seed)
    m.blade((4, 0), (-length, 0), half * 1.7, colors[0], -6, 0.12)
    m.blade((4, 0), (-length * 0.72, 0), half * 1.0, colors[1], -5, 0.12)
    for i in range(4):
        phase = (rnd.random() + t) % 1
        y = half * (0.9 if i % 2 else -0.9) * (1 - phase * 0.6)
        x = -length * (0.2 + 0.75 * phase)
        m.blade((x + 6, y), (x - 9, y), 4 * (1 - phase) + 1, colors[1] if i < 2 else colors[2], -4, 0.4)


def outlined(draw, grow):
    """Peça maior em tinta escura por baixo da peça clara: contorno legível sobre qualquer piso."""
    m = Model()
    draw(m, grow, True)
    draw(m, 0, False)
    return m


def bolt(t):
    m = Model()
    for j in range(3):
        pts = []
        for i in range(19):
            u = i / 18
            a = j * TAU/3 + u * 5 + TAU*t
            r = 5 + 10 * u
            pts.append((-74 + 76*u, math.cos(a)*r, math.sin(a)*r))
        for i, (p, q) in enumerate(zip(pts, pts[1:])):
            w = 3.6 * (i + 1) / 18
            m.face([(x,y+v*w,z) for (x,y,z),v in [(p,1),(q,1),(q,-1),(p,-1)]],
                   ("#ab7aff","#42ffe9","#e1fffc")[j])
    for j,(length,width,col) in enumerate([(98,13,"#593ab7"),(87,10,"#02cdc9"),(70,6,"#9bfff9"),(55,3,"#ffffff")]):
        m.blade((24,0),(24-length,0),width,col,-10+j,.29)
    for j,(length,width,col) in enumerate([(46,12,"#361e76"),(41,10,"#9364fe"),(38,8,"#42fffe"),(27,5,"#ffffff")]):
        m.blade((26-j*2,0),(26-j*2-length,0),2*width,col,16+j,.54)
    for j in range(4):
        a = TAU*(t+j/4)
        x,y = -12+7*math.sin(a), 15*math.cos(a)
        m.blade((x-9,y),(x+9,y),4,"#e6fffe",21+j,.5)
    return m



def polar(a,r):
    return r*math.cos(a), r*math.sin(a)


def rake(t):
    m = Model()
    half = math.radians(50)
    for i in range(3):
        phase = clamp(t*1.15-.075*i)
        fade = 1-.94*clamp((phase-.47)/.53)
        start = -half + 1.43*clamp((phase-.38)/.62)**2
        end = -half + 2*half*ease(clamp(phase/.64))
        r = 100-21*i
        if phase <= 0:
            continue
        for k,(w,c) in enumerate([(19,"#731434"),(15,"#ff2746"),(10,"#ff7035"),(5,"#ffefae")]):
            m.crescent(start,end,r-k,fade*w,c,k,.72)
        m.crescent(start,end,r-17*fade,2.4*fade,"#ff4430",4,.62)
        for j in range(4):
            a=start+(end-start)*(.21+j*.19)
            m.blade(polar(a,r-8*fade),polar(max(start,a-.3),r-24*fade),4*fade,"#ff5331",5)
        for j in range(3):
            a=end-.16*j
            if a>start:
                x,y=polar(a,r-8)
                m.blade((x-6*fade,y-10*fade),(x+4*fade,y+9*fade),4*fade,"#fffabe",6)
    return m


def arrow(t):
    m = Model()
    for j,c in enumerate(["#4b162c","#e11737","#ff8822","#fff690"]):
        m.blade((-79+9*j,0),(17,0),18-4*j,c,j,.77)
    for side in [-1,1]:
        for j,c in enumerate(["#3a1129","#ed1841","#ffb435","#fffada"]):
            m.face([(27-3*j,0,5+j),(-9+2*j,side*(16-j*4),5+j),(-4+j,0,5+j)],c)
        for j in range(2):
            x=-13-12*j
            m.face([(x,0,5+j),(x-14,side*12,5+j),(x-26,side*13,5+j),(x-12,0,5+j)],"#ff3a32" if j else "#ffab32")
            m.blade((x,0),(x-19,side*11),2,"#fff7aa",8+j)
        for j in range(4):
            q=(t+j*.25)%1
            y=side*(8+7*q)
            m.blade((-18-43*q,y),(-40-43*q,y+side*2),4*(1-q),"#ff6041",10+j)
    return m


def detonate(t):
    m = Model()
    rng = random.Random(11)
    fade = 1-clamp((t-.42)/.58)
    r = 118*ease(clamp(t/.56))
    for i in range(9):
        a=TAU*i/9
        for j,c in enumerate(["#ad122c","#ff5725","#ffdb5a"]):
            m.crescent(a,a+.7,r-2*j,(17-6*j)*fade,c,j,.67)
        x,y=polar(a+.21,r*.68)
        m.puff(x,y,10+40*t,(17+10*(i%2))*fade**.68,("#40182a","#732538","#bf3d29"),10)
    m.lean()
    for i in range(16):
        a=TAU*i/16+rng.uniform(-.11,.11)
        d=r*rng.uniform(.63,.96)
        for j,c in enumerate(["#b61536","#ff5015","#ffa919","#fff5a0"]):
            m.blade(polar(a,7),polar(a,d*(.65+.35*fade)-j*8),(39-j*10)*fade,c,60+j,.44)
    for j,c in enumerate(["#f43116","#ffbc12","#fff9bd"]):
        m.star(8,(32-7*j)*fade,(79-14*j)*fade,c,70+j,.16,lambda k: .73 if k%2 else 1)
    for i in range(36):
        a=TAU*i/36
        x,y=polar(a,r*rng.uniform(.61,.94))
        y+=t*rng.uniform(9,45)
        if i%3==0:
            m.rock((x,y,99),rng.uniform(4,9)*fade,"#773544",i)
        else:
            m.blade((x-2,y-6*fade),(x+4,y+14*fade),6*fade,"#ffec68" if i%2 else "#ff5d1d",120)
    return m


def crush(t):
    m = Model()
    rng = random.Random(24)
    r=118*ease(clamp(t/.52))
    fade=1-clamp((t-.45)/.55)
    for i in range(10):
        a=TAU*i/10
        for k,c in enumerate(["#732e2d","#e55023","#ffbc44"]):
            m.crescent(a,a+.626,r-k*2,(16-5*k)*fade,c,k)
        pts=[polar(a+rng.uniform(-.14,.14),r*d) for d in [.14,.44,.64,.9]]
        for j in range(3):
            for k,c in enumerate(["#141323","#ff5525","#ffde72"]):
                m.blade(pts[j],pts[j+1],(17-3*j)*(1,.52,.16)[k]*fade,c,4+k)
        m.blade(pts[1],polar(a+.31,r*.78),6*fade,"#221e29",4)
        u=a+.31
        x,y=polar(u,r*.81)
        h=rng.uniform(20,50)*math.sin(math.pi*clamp(t*1.13))
        w=rng.uniform(9,17)*fade**.62
        for j in range(3):
            v=u+.13*(j-1)
            m.blade(polar(v,r*.62),polar(v,r*.98),w*.65,("#965337","#ffc466","#cc793b")[j],9+j)
        m.rock((x,y,h+12),w,"#63847b",i)
        m.rock((x*.76,y*.76,h*1.42+9),w*.43,"#eca356",i+11)
    m.lean()
    for v in m.verts:
        if v.z > 11 and v.y>0:
            v.y -= v.z*.32
    for i in range(32):
        a=TAU*i/32
        d=r*rng.uniform(.61,.98)
        m.blade(polar(a,d-23*fade),polar(a,d),rng.uniform(2,5)*fade,"#ffd370",99+i)
    return m



def shard(t):
    def draw(m, g, ink):
        base = -30 if ink else 0
        for i in range(4):
            a, b = TAU * (i + t) / 4, TAU * (i + 1 + t) / 4
            w = 11.5 + g
            p, q = (-4, w * math.cos(a), base + w * math.sin(a)), (-4, w * math.cos(b), base + w * math.sin(b))
            m.face([p, q, (30 + g * 1.8, 0, base)], INK if ink else VIOLET[1] if i % 2 else VIOLET[2], not ink)
            m.face([q, p, (-15 - g * 1.6, 0, base)], INK if ink else VIOLET[0], not ink)
    m = outlined(draw, 3)
    m.blade((22, 0), (-6, 0), 5, "#ffffff", 14, 0.5)
    tail(m, t, ("#a3123f", "#ff4f7a", VIOLET[2]), 10, 56, 6)
    return m


def flame(t):
    """Lâmina curva em brasa da chuva do Senhor da Arena."""
    m = Model()
    for g, z, colors in ((2.5, -2, (INK, INK, INK)), (0, 0, CRIMSON)):
        m.face([(29 + g * 2, 0, z), (6, 12 + g, z), (-16 - g, 8 + g, z), (-9, 0, z)], colors[1])
        m.face([(29 + g * 2, 0, z), (-9, 0, z), (-16 - g, -8 - g, z), (6, -12 - g, z)], colors[0])
    m.blade((24, 0), (-7, 0), 7, CRIMSON[2], 2, 0.5)
    m.ball((-9, 0, 4), 5.5, CRIMSON[2])
    lick = 4 * math.sin(TAU * t)
    for y, l in ((7, 44 + lick), (-7, 44 - lick), (0, 62)):
        m.blade((-6, y), (-l, y * 0.5 + lick * 0.4), 11, FIRE[1], -4, 0.25)
        m.blade((-6, y), (-l * 0.7, y * 0.6), 5, FIRE[2], -3, 0.25)
    return m


def soul(t):
    """Alma em chamas: caveira que voa de frente para +X, com a cauda de fogo atrás."""
    m = Model()
    lick = math.sin(TAU * t)
    for g, z, c in ((2.5, -12, (INK,) * 3), (0, -8, SOULS)):
        for k, (y, l) in enumerate(((8, 38 + 5 * lick), (-8, 38 - 5 * lick), (0, 52 + 3 * lick))):
            m.blade((6, y * 0.6), (-l - g * 2, y * 1.1 + 2 * lick), 15 + g * 2, c[0] if k < 2 else c[1], z + k * 0.5, 0.3)
    m.blade((4, 0), (-34 + 3 * lick, -lick), 11, SOULS[2], -5, 0.3)
    m.ball((0, 0, -40), 14.5, INK)
    m.ball((0, 0, 0), 12, SOULS[2])
    m.ball((8, 0, 0), 7.5, SOULS[2], (1, 1.1, 1))
    for s in (1, -1):
        m.ball((3, s * 5, 22), 3.6, "#0b3a2c", (1.15, 0.95, 0.2))
    m.blade((10, 0), (7, 0), 3, "#0b3a2c", 26, 0.5)
    for y in (-3.5, 0, 3.5):
        m.blade((16, y), (11.5, y), 1.8, "#0b3a2c", 26, 0.5)
    return m


def punch(t):
    m = Model()
    drive = ease(clamp(t/.54))
    fade = 1 - clamp((t-.45)/.55)*.96
    x, y = 28 + 46*drive, 19 - 15*drive
    half = math.radians(55)*drive
    for side in [-1,1]:
        for i,(r,w,c) in enumerate([(100,12,"#da233c"),(99,7,"#ff8022"),(98,3,"#fff49c")]):
            m.crescent(side*half,side*.001,r*drive,w*fade,c,i,.81)
        m.crescent(side*half*.68,side*.26,84*drive,3*fade,"#ffb32b",4,.76)
    for i in range(9):
        v = (i-4)*5
        m.blade((x-54+(i%3)*6,28+v*.36),(x+4,y+v*.88), (9 if i%2 else 5)*fade,
                ("#eb3048","#ff8226","#ffe779")[i%3],5+i*.1,.75)
    for i in range(5):
        m.blade((x-48+(i%2)*5,-25+(i-2)*3),(x+1,y+(i-2)*6),
                (6 if i%2 else 4)*fade,("#ff5824","#ffbc36","#ffe779")[i%3],6+i*.1,.63)
    for i in range(13):
        a = TAU*i/13 + .18
        r = (24+18*(i%2))*fade
        dx,dy = math.cos(a),math.sin(a)
        if dx > 0:
            r = min(r, (98-x)/dx)
        for j,c in enumerate(("#ff5420","#ffcf30","#ffffd1")):
            length = r*(1-.15*j)
            m.blade((x,y),(x+length*dx,y+length*dy),(13-j*4)*fade,c,7+j+i*.02,.46)
    if fade > .1:
        def face(points,z,c):
            m.face([(x+u*fade,y+v*fade,z) for u,v in points],c)
        face([(-29,-7),(-8,-16),(12,-14),(17,6),(10,15),(-10,17),(-29,13)],11,"#461629")
        face([(-22,-9),(-5,-13),(11,-10),(11,11),(-7,14),(-22,8)],12,"#e93636")
        face([(-23,-10),(-17,-12),(-17,13),(-23,10)],13,"#ffb631")
        face([(-16,1),(-10,7),(0,2),(-9,-6)],14,"#ffdf65")
        face([(-14,1),(-10,4),(-4,2),(-9,-3)],15,"#fffddd")
        for i in range(4):
            v = i*7-10
            u = 10-abs(1-i)*1.7
            face([(u-6,v-4),(u+5,v-4),(u+7,v+2),(u+3,v+4),(u-7,v+3)],16+i*.1,"#5b1c2a")
            face([(u-4,v-3),(u+4,v-3),(u+5,v+2),(u-4,v+2)],17+i*.1,"#ff8e23")
            face([(u-3,v+1),(u+2,v-2),(u+5,v+2),(u-3,v+2)],18+i*.1,"#fff6ae")
        face([(-12,-8),(-8,-16),(6,-14),(4,-8),(-4,-4)],19,"#9f1733")
        face([(-9,-9),(-7,-14),(4,-13),(-4,-7)],20,"#ff6930")
    return m


def meteor(t):
    m = Model()
    rng = random.Random(41)
    fade = 1 - clamp((t-.46)/.54)
    r = 118*ease(clamp(t/.62))
    def xy(a,d):
        return d*math.cos(a),d*math.sin(a)
    for i in range(12):
        a = i*TAU/12 + rng.uniform(-.09,.09)
        path = [xy(a+rng.uniform(-.12,.12),d*r) for d in (.36,.55,.71,.94)]
        for j in range(2 if 1.1 < a < 2.1 else 0, 3):
            for z,(width,col) in enumerate([(16,"#260f22"),(10,"#f0391b"),(4,"#ffea68")]):
                m.blade(path[j],path[j+1],width*fade*(1-.22*j),col,1+z,.32)
        if 1.1 < a < 2.1:
            continue
        m.blade(path[1],xy(a+.27,r*.81),4*fade,"#ff8138",3.5)
    for j in range(6):
        a = TAU*j/6+t*.6
        for k,(w,col) in enumerate([(23,"#bc1939"),(16,"#ff511a"),(10,"#ffb028"),(4,"#fffadb")]):
            m.crescent(a,a+1.1,r-k,fade*w,col,5+k,.68)
        m.crescent(a+.1,a+.81,r*.72,6*fade,"#ffd45a",9)
    for i in range(36):
        a = i*TAU/36
        d = rng.uniform(.72,.97)*r
        x,y = xy(a,d)
        jump = math.sin(math.pi*clamp(t*1.18))
        lift = rng.uniform(19,51)*jump
        if 4.2 < a < 5.2:
            lift *= .36
        if i%3==0:
            s = rng.uniform(6,12)*fade
            m.rock((x,y,23+lift),s,"#925545" if i%2 else "#60516a",i)
            m.crystal((x,y,24+lift+s*.77),(*xy(a,1),.4),s*1.5,s*.25,"#ffbd50")
        else:
            size = rng.uniform(.7,1)
            for k,c in enumerate(["#ee2732","#ff9c15","#fffbc6"]):
                m.blade((x*.86,y*.86-LEAN*(14+k)),(x*1.05,y*1.05+lift*size*(1-.21*k)-LEAN*(14+k)),
                        (12-4*k)*fade,c,14+k,.28)
    m.lean()
    for i in range(38):
        a = rng.random()*TAU
        x,y = xy(a,r*rng.uniform(.55,.97))
        s = rng.uniform(3,11)*fade**.65
        y += t*45
        m.blade((x-s*.38,y-s),(x+s*.38,y+s),s*.6,"#fff48e" if i%2 else "#ff6b32",120+i)
    return m



def verdant_arrow(m, x, y, angle, scale, z, trail):
    """Ponta de jade, nervura de ouro e penas claras."""
    def point(u, v):
        return x + scale*(u*math.cos(angle)-v*math.sin(angle)), y + scale*(u*math.sin(angle)+v*math.cos(angle))
    def panel(coords, color, layer):
        m.face([(*point(u,v),z+layer) for u,v in coords],color)
    def streak(a,b,width,c,h):
        m.blade(point(*a),point(*b),width*scale,c,z+h,.5)
    if trail:
        streak((-101,0),(4,0),10,"#158e69",0)
        streak((-89,0),(7,0),5,"#eaff97",.2)
    panel([(-56,-3),(7,-3),(7,3),(-56,3)],"#593222",1)
    panel([(-56,-1),(7,-1),(7,2),(-56,2)],"#ffdf75",2)
    for k in [-1,1]:
        panel([(22,0),(-14,15*k),(-6,0)],"#112e30",3)
        panel([(19,0),(-11,12*k),(-3,0)],"#faffbc" if k>0 else "#f9a32b",4)
        panel([(12,0),(-6,8*k),(-1,0)],"#72ff99" if k>0 else "#17986d",5)
        for j in range(2):
            u=-29-j*12
            panel([(u,0),(u-10,k*10),(u-23,k*12),(u-13,0)],"#9cf657" if k>0 else "#20bf7e",3+j)
            streak((u-1,k*2),(u-20,k*11),2,"#faffc7",6+j)
    streak((-5,0),(22,0),3,"#ffffff",8)


def feather(t):
    m = Model()
    verdant_arrow(m,0,0,0,1,0,True)
    for i in range(6):
        u = (t+i/6)%1
        x, y = -16-77*u, (1 if i%2 else -1)*(7+12*u)
        m.blade((x,y),(x-18,y+2),4*(1-u),"#fbff97" if i%2 else "#66ffbf",11+i)
    return m


def volley(t):
    m = Model()
    fade = 1 - clamp((t-.68)/.32)
    for i in range(8):
        a = TAU*i/8 + .28*t
        m.crescent(a,a+.77,118,4*fade,"#5af996",0)
        m.crescent(a+.11,a+.68,111,2*fade,"#fff5aa",1)
        for k in [-1,1]:
            def pos(r, d):
                return r*math.cos(a)-d*math.sin(a),r*math.sin(a)+d*math.cos(a)
            m.blade(pos(118,0),pos(99,8*k),4*fade,"#f3ff8e",2,.65)
    rng = random.Random(13)
    for i in range(13):
        a, r = 2.4*i, 98*math.sqrt((i+.2)/13)
        x,y = r*math.cos(a),r*math.sin(a)
        impact = .35 + .36*rng.random()
        age = t-impact
        up = 310*max(0,-age)
        z = 70-y*.26
        lean = .28 + .06*math.sin(i)
        size = .57*fade
        tip = (x-up*math.sin(lean), y+up*math.cos(lean))
        if age < 0:
            for k,w,c in [(0,8,"#36ce86"),(1,3,"#f5ff93")]:
                m.blade(tip,(tip[0]-31*math.sin(lean)*3,tip[1]+93*math.cos(lean)),w,c,z-2+k,.25)
        else:
            f = max(0,1-age/.34)*fade
            if f > 0:
                for j in range(7):
                    v = TAU*j/7+a
                    length = (14+10*(j%2))*f
                    m.blade((x,y),(x+length*math.cos(v),y+length*math.sin(v)),5*f,
                            "#ffffc4" if j%2 else "#ffca45",z+10+j*.02,.3)
            for k in [-1,1]:
                dx = k*(7+age*24)
                dy = 24*math.sin(age*5)
                m.blade((x+dx,y+dy),(x+dx+k*8*fade,y+dy+9*fade),5*fade,"#96f760",z+11)
        verdant_arrow(m, tip[0]-size*21*math.sin(lean),tip[1]+size*21*math.cos(lean),
                      -math.pi/2+lean,size,z,False)
    return m



def perk(t, kind, warning=False):
    m = Model()
    def xy(a,r,d=0):
        return r*math.cos(a)-d*math.sin(a), r*math.sin(a)+d*math.cos(a)
    def edge(a,points,z,col):
        m.face([(*xy(a,r,d),z) for r,d in points],col)
    fade = 1-clamp((t-.45)/.55)
    radius = 118 if warning else 118*ease(clamp(t/.54))
    dark,mid,light = {
        "trail":("#975324","#ffc13c","#fff7bc"),
        "repel":("#3854b8","#66baff","#e6faff"),
        "cinder":("#af2345","#ff6722","#ffe979")
    }[kind]
    n = {"trail":4,"repel":8,"cinder":9}[kind]
    if warning:
        m.ring(118,3,mid,0)
        for j in range(n):
            a = TAU*j/n
            m.crescent(a+.04,a+TAU/n-.04,109,5,light,1)
            if kind=="repel":
                for s in [-1,1]:m.blade(xy(a,98),xy(a,76,s*14),5,mid,2)
            elif kind=="trail":
                for k in range(2):
                    m.blade(xy(a,84,k*16-8),xy(a,51,8-k*16),5,mid,2+k)
                m.blade(xy(a,74),xy(a,102),10,light,4)
            else:
                m.blade(xy(a,62),xy(a,99),10,mid,2)
        return m
    for i in range(n):
        a=TAU*i/n
        b=a+TAU/n
        if kind=="trail":
            a+=.68*t
            b+=.68*t
            for k in range(3):
                m.crescent(a+.04,b-.04,radius-k*3,(13-4*k)*fade,[dark,mid,light][k],k)
            for k in range(3):
                u=a+k*TAU/12
                r=radius*.78
                edge(u,[(r+19*fade,0),(r,9*fade),(r-23*fade,0),(r,-9*fade)],4,mid)
                m.blade(xy(u,r-14*fade),xy(u,r+14*fade),8*fade,light,5)
            for s in [-1,1]:
                m.blade(xy(a,24,s*11),xy(a,radius*.66,-s*12),6*fade,mid,6+s)
                m.blade(xy(a,18,s*7),xy(a,54,s*7),3*fade,light,8)
        elif kind=="repel":
            for k in range(3):
                r=radius*(1-.14*k)
                m.crescent(a+.02,b-.02,r,12*fade,[mid,light,dark][k],k)
            for k in range(2):
                r=radius*(.76-.22*k)
                for s in [-1,1]:
                    edge(a,[(r,0),(r-20*fade,s*17*fade),(r-10*fade,0)],5+k,[light,mid][k])
                    m.blade(xy(a,28,s*6),xy(a,r-16,s*11),3*fade,mid,3)
        else:
            m.crescent(a,b,radius,9*fade,mid,0)
            for k in range(3):
                r=radius*(.29+.09*(i%3))
                edge(a,[(r-19*fade,0),(r,19*fade),(radius*(.99-.12*(i%3))-k*14*fade,6*fade),(r,-18*fade)],1+k,[dark,mid,light][k])
            for k in range(3):
                x,y=xy(a+.27,radius*.68)
                size=(15-k*4)*fade
                m.blade((x-size*.4,y-size),(x+size*.67,y+size*2.4),size*1.75,[dark,mid,light][k],4+k)
    if kind!="repel":
        for k in range(3):
            size=(61-12*k)*fade
            m.star(4 if kind=="trail" else 7,size*.35,size,[dark,mid,light][k],10+k,t*.6)
    rng=random.Random(87)
    for i in range(30):
        a=rng.uniform(0,TAU)
        r=radius*rng.uniform(.62,.97)
        x,y=xy(a,r)
        s=rng.uniform(3,11)*fade
        if kind=="cinder":
            y+=t*rng.uniform(7,54)
            m.blade((x-2,y-s),(x+2,y+s),s*.69,light,14+i)
        elif kind=="trail":
            for k in [0,1]:
                dx,dy=xy(k*math.pi/2+.18,s*(1+k*.4))
                m.blade((x-dx,y-dy),(x+dx,y+dy),s*.55,light,14+i+k*.1,.5)
        else:
            m.blade(xy(a,r-s*3),xy(a,r),s*.48,light,14+i)
    return m



def frames(count, draw):
    return [draw(i / (count - 1)) for i in range(count)]


def cycle(count, draw):
    return [draw(i / count) for i in range(count)]


def rend(t):
    m = Model()
    half = math.radians(55)
    for i in range(3):
        q = clamp(t*1.16-.08*i)
        if not q:
            continue
        end = half*(2*ease(clamp(q/.7))-1)
        start = half*(1.8*clamp((q-.42)/.58)**2-1)
        f = 1-.94*clamp((q-.48)/.52)
        r = 100-22*i
        for j,c in enumerate(["#8a0f42","#ff1553","#ff78a7","#fffac9"]):
            m.crescent(start,end,r-j,(21-5*j)*f,c,j,.78)
        for k in range(4):
            a=start+(end-start)*(.33+.18*k)
            m.blade(polar(a,r-4),polar(a-.32*f,r-24*f),6*f,"#ff285f",5)
        x,y=polar(end-.09,r-6)
        for a in [end,end+1.57]:
            u,v=polar(a,10*f)
            m.blade((x-u,y-v),(x+u,y+v),4*f,"#fffaba",7,.5)
    return m


def pounce(t):
    m=Model()
    for side in [-1,1]:
        for j,c in enumerate(["#760b43","#ff1549","#ff7e93","#ffefc2"]):
            m.crescent(0,side*1.63,47-j,(24-6*j),c,j,.42)
        for i in range(5):
            q=(i*.4+t)%1
            y=side*(12+7*i)
            x=28-9*i
            for j,c in enumerate(["#ca0646","#ff2c68","#fff4b1"]):
                m.blade((x,y),(x-100+14*j-45*q,y*(.5+q*.54)),12-j*4,c,5+j,.22)
        for i in range(6):
            q=(i/6+t)%1
            x=-18-110*q
            y=side*(33+13*math.sin(i))
            m.blade((x,y),(x-24,y+side*7),5*(1-q),"#ff7293",9)
    return m


def thorn(t):
    m=Model()
    for j,c in enumerate(["#411036","#ad1a6c","#fa338a","#ffd282"]):
        m.blade((-70+9*j,0),(19,0),24-6*j,c,j,.78)
    for side in [-1,1]:
        for j,c in enumerate(["#4f123f","#ff427c","#ffa2f6","#fffaba"]):
            m.face([(25-j*3,0,4+j),(-10+j,side*(15-3*j),4+j),(-22+4*j,0,4+j)],c)
        for i in range(3):
            x=-7-i*13
            y=side*(13+4*math.sin(TAU*t+i))
            m.blade((x,y*.35),(x-24,y),8-i*2,"#ff4846" if i else "#ffaffb",9+i)
    m.blade((17,0),(-21,0),6,"#ffffff",15,.59)
    return m


def conjure(t):
    m=Model()
    r=58*(.5+.5*ease(clamp(t*2)))
    for i in range(6):
        a=i*TAU/6+t*1.58
        for k,c in enumerate(["#592394","#ad45ff","#f5bfff"]):
            m.crescent(a,a+1.06,r-k,(9-3*k),c,k)
        m.blade(polar(a,r*.74),polar(a+TAU/3,r*.74),2,"#b760ff",4+i*.01,.5)
        m.blade(polar(a,r*.68),polar(a,r*1.06),7,"#fff3bd",5,.5)
        m.blade(polar(a,r*.74),polar(a,r),4,"#c54fff",6,.5)
    for v in m.verts:
        v.y*=.57
    for i in range(14):
        q=(t*1.7+i*.33)%1
        a=TAU*i/14
        x,y=polar(a,r*.91)
        y=y*.56+q*49
        s=math.sin(q*math.pi)
        m.blade((x,y-8*s),(x,y+9*s),6*s,"#f6b6ff" if i%2 else "#9749ff",9+i)
    return m



def forge(t):
    m=Model()
    f=1-.95*clamp((t-.5)/.5)
    r=118*ease(clamp(t/.55))
    for i in range(12):
        a=TAU*i/12
        for j,c in enumerate(["#213d5f","#60bce6","#e9fbff"]):
            m.crescent(a,a+.51,r-2*j,(14-5*j)*f,c,j)
        m.crescent(a+.05,a+.46,r*.76,6*f,"#ff8a25",4)
        for k in [-1,1]:
            m.blade(polar(a,r),polar(a+k*.11,r*.74),7*f,"#fce196",5)
        pts=[polar(a,r*.26),polar(a+.12,r*.51),polar(a-.09,r*.65),polar(a,r*.91)]
        for u,v in zip(pts,pts[1:]):
            for j,c in enumerate(["#14162b","#f14414","#ffe68b"]):
                m.blade(u,v,(13-j*5)*f,c,6+j)
        x,y=polar(a+.26,r*.82)
        size=(13 if i%2 else 8)*f
        h=29*math.sin(math.pi*t)
        m.rock((x,y+h*.55,h+18),size,"#618caa",i)
        for j in range(3):
            b=a+.14+.12*j
            m.blade(polar(b,r*.65),polar(b,r*(.87+.06*j)),4*f,"#fff0ae",10)
    return m


def ram(t,royal):
    m=Model()
    colors=("#660735","#e30f33","#ff961b","#ffeab5") if royal else ("#142944","#268ec6","#83dafa","#fff4b4")
    for side in [-1,1]:
        for j,c in enumerate(colors):
            m.crescent(0,side*1.68,47-j*1.5,26-7*j,c,j,.54)
        for i in range(5):
            y=side*(8+i*8)
            x=40-i*8
            span=80+14*math.sin(TAU*t+i)
            for j,c in enumerate(colors):
                m.blade((x,y),(x-span+9*j,y*(.56 if royal else .98)),13-j*3,c,j+4,.25)
        for i in range(3):
            a=side*(.28+i*.44)
            for j in range(2):
                m.blade(polar(a,47),polar(a,19+j*9),13-8*j,"#ffae21" if not j else "#fffccc",9+j)
        for i in range(6):
            q=(t+i/6)%1
            x=-12-99*q
            y=side*(24+17*math.sin(i))
            m.blade((x,y),(x-19,y+side*3),5*(1-q),colors[2],12+i)
    return m


def sovereign(t):
    m=Model()
    half=math.radians(70)
    head=half*(2*ease(clamp(t/.66))-1)
    tail=half*(1.77*clamp((t-.41)/.59)**2-1)
    f=1-.95*clamp((t-.55)/.45)
    for j,c in enumerate(["#810c31","#ff1642","#ff7220","#ffce3b","#fffbd7"]):
        m.crescent(tail,head,100-j*1.3,(36-8*j)*f,c,j,.69)
    for i in range(13):
        a=tail+(head-tail)*(i+.5)/13
        d=(51 if i%3==0 else 33)*f
        for j,c in enumerate(["#b1072f","#ff3e0a","#ffb526"]):
            m.blade(polar(a,88),polar(a-.21*f,88-d+j*7*f),(18-6*j)*f,c,5+j,.32)
        m.blade(polar(a,96),polar(a-.1,85),4*f,"#fffdd2",9)
    for j in range(3):
        m.crescent(tail,head,44+j*6,3*f,"#ff9620",11+j)
    return m


def corona(t):
    m=Model()
    for j,c in enumerate(["#7c0b29","#f41724","#ff9b15","#fff9a4"]):
        m.blade((16-j,0),(-37+j*9,0),27-6*j,c,j,.28)
    for k in [-1,1]:
        y=k*(9+2*math.cos(TAU*t))
        m.blade((8,0),(-25,y),7,"#ff671c",6)
        m.blade((4,0),(-19,y*.89),3,"#fffcbf",7)
    m.blade((7,0),(-12,0),8,"#ffffff",8,.5)
    return m


def war_seal(t,royal):
    m=Model()
    r=78*(.5+.5*ease(clamp(t*2)))
    base,edge=("#ff2d38","#ffba26") if royal else ("#40b6ef","#b8faff")
    n=9 if royal else 8
    for i in range(n):
        a=i*TAU/n+t*1.5
        b=a+TAU/n
        m.crescent(a,b,r,8,base,1)
        m.crescent(a,b,r-2,3,edge,2)
        m.blade(polar(a,r*.72),polar(b,r*.72),3,base,3)
        for side in [-1,1]:
            m.blade(polar(a,r*1.09),polar(a+side*.17,r*.75),6,edge,5)
        m.blade(polar(a,r*.53),polar(a,r),8,base,4)
    for v in m.verts:
        v.y*=.57
    for i in range(24):
        q=(t*1.8+i*.37)%1
        x,y=polar(i*TAU/24,r*.94)
        y=y*.57+q*72
        m.blade((x,y-9),(x+2,y+11),7*math.sin(math.pi*q),edge if i%2 else base,10+i)
    return m


def fissure(t):
    m=Model()
    heat=1-clamp((t-.27)/.68)
    fade=1-.98*clamp((t-.48)/.52)
    def poly(points,z,col):
        m.face([(x,y,z) for x,y in points],col)
    path=[(-44,0),(-27,5),(-17,-4),(5,3),(13,-6),(31,2),(44,0)]
    for i,(p,q) in enumerate(zip(path,path[1:])):
        x,y=p
        u,v=q
        if t==0 and i>3: break
        for k,(w,col) in enumerate([(15,"#100f1e"),(10,"#9b2816"),(7,"#ff6910"),(3.4,"#ffdb40"),(1.5,"#fffce1")]):
            h=w*(fade if k==0 else heat)*(.8 if i%2 else 1)
            if h<.1: continue
            left=h*(.12 if i==0 else .83 if i%2 else 1)
            right=h*(.12 if i==5 or (i==3 and t==0) else 1.25 if i%2 else .67)
            poly([(x-.4,y-left),(u+.4,v-right),(u+.4,v+right),(x-.4,y+left)],k,col)
        if i in (1,2,4):
            sign=1 if i==1 else -1
            for k,col in enumerate(["#141224","#ff6716","#ffed88"]):
                w=(10,5,2)[k]*(fade if not k else heat)
                m.blade(p,(x+8,y+sign*21),w,col,5+k,.15)
                m.blade((x+6,y+sign*16),(x+19,y+sign*29),w*.55,col,5+k)
    for i,(x,y,w,h) in enumerate([(-29,7,10,19),(1,8,15,33),(23,6,9,16),(-14,-8,12,22),(15,-9,8,14)]):
        s=1 if y>0 else -1
        a=clamp((t+.09-i%3*.045)/.88)
        lift=(1-(1-clamp(a*3))**3)*(1-clamp((a-.34)/.66)**1.4)
        if lift<.02: continue
        z=10+i*6
        def slab(points,d,col):
            poly([(x+w*u*fade,y+s*h*v*lift) for u,v in points],z+d,col)
        slab([(-1.18,0),(-.83,.62),(.69,1.1),(1.34,.94),(.93,.13),(.48,-.12)],0,"#0a0b1b")
        slab([(-1,0),(-.69,.56),(.65,1),(-.04,.29)],1,"#784539")
        slab([(-.69,.56),(.65,1),(1.14,.91),(-.04,.29)],2,"#a9b1be")
        slab([(-.04,.29),(1.14,.91),(.78,.15),(.41,-.03)],3,"#374157")
        slab([(-1,0),(-.04,.29),(.41,-.03)],4,"#ff8a1e" if heat>.4 else "#872d1e")
        slab([(-1,0),(-.69,.56),(.65,1),(-.53,.48)],5,"#ffe18c")
    rnd=random.Random(521)
    for i in range(28):
        sign=(-1)**i
        a=clamp((t+rnd.uniform(-.13,.12))/.77)
        x=rnd.uniform(-34,28)+a*13
        y=sign*(7+rnd.uniform(14,34)*4*a*(1-a))
        r=rnd.uniform(1.4,4.4)*math.sin(a*math.pi)
        if r<.1:continue
        if i%3==0:m.rock((x,y,46+i),r,"#aaa6a6",i)
        else:m.blade((x,y),(x+1.4*r,y+sign*r*2.7),r*.7,"#fff2a2" if i%3==1 else "#ff801b",48+i)
    return m


def ivory(t):
    m=Model()
    f=1-.96*clamp((t-.32)/.68)
    end=215-22*(1-clamp(t*4))**2
    for i,(w,c) in enumerate([(33,"#441925"),(26,"#c35522"),(18,"#ffc258"),(9,"#fffbe1")]):
        m.blade((10+t*114,0),(end,0),w*f,c,1+i,.77)
    for s in [-1,1]:
        for n in range(3):
            x=end-12-32*n
            m.blade((x-53,s*16),(x,0),9*f,"#fff4c9" if not n else "#ffac32",8+n,.56)
            m.blade((23+n*22,s*(11+n*3)),(140+n*17,s*(11+n*3)),3*f,"#ffd893",12)
        m.blade((end-78,s*3),(end,s*.1),13*f,"#ffb22c" if s<0 else "#ffffee",16,.56)
    return m


def dirge(t):
    m=Model()
    f=1-.975*clamp((t-.27)/.73)
    for s in [-1,1]:
        for k,(w,c) in enumerate([(44,"#1c2347"),(35,"#166483"),(19,"#32e6cb"),(5,"#dcfff9")]):
            m.blade((0,0),(s*310,0),w*f,c,k,.6)
        for n in range(7):
            x=12+(n+1.35*t)*39
            if x>295:continue
            h=(12+11*math.sin(1.1*n-6*t)**2)*f
            for side in [-1,1]:
                for j,col in enumerate(["#27cfbc","#f1ffff"]):
                    m.blade((s*(x-15),side*h),(s*x,0),(11-7*j)*f,col,8+j,.65)
                m.blade((s*(x-48),side*h),(s*(x-13),side*h),3*f,"#71ffdf",6)
    m.star(4,12*f,33*f,"#ffffff",12)
    return m


def harvest(t):
    m=Model()
    f=1-.975*clamp((t-.34)/.66)
    a=-math.pi/2+2.45*t**2
    b=math.pi/2-.68*(1-clamp(t*4))
    for k,(r,w,col) in enumerate([(135,66,"#201331"),(132,59,"#623599"),(126,44,"#b66fff"),(119,32,"#f8dcff"),(115,22,"#fffaff"),(106,17,"#8757e7"),(79,5,"#ccaaff")]):
        m.crescent(a,b,r,w*f,col,k,.65)
    for i in range(9):
        p=a+(b-a)*(i+.2)/10
        m.blade(polar(p,128),polar(p+.21,68+13*math.cos(3*i)),11*f,"#e9cfff",12,.24)
        m.blade(polar(p,90),polar(p+.16,48),4*f,"#bc6cff",14)
    return m


def venom(t):
    m=Model()
    f=1-.97*clamp((t-.29)/.71)
    r=72-21*(1-clamp(t*4))**2
    for k,(w,col) in enumerate([(14,"#0f3a41"),(10,"#4ed878"),(4,"#eaff92")]):
        m.ring(r-2*k, w*f,col,k,lambda a:1+.24*math.sin(a*11+4*t))
    for i in range(13):
        a=i*TAU/13+.42*t
        for j,col in enumerate(["#0b6949","#80fb49","#fffea8"]):
            m.blade(polar(a-.33,r*.14),polar(a,r*(.97-.085*j-.19*(i%2))),f*(23-7*j),col,4+j,.53)
        x,y=polar(a,r*.7)
        m.rock((x,y+32*math.sin(t*math.pi)*(i%3)*.5,24+i),f*(4+i%4),"#bbff48" if i%2 else "#3ee7a0",i)
    m.star(7,14*f,36*f,"#ffffcd",11,.4+t)
    return m


def capsule(t):
    m=Model()
    flash=math.cos(t*TAU)
    for sign in [-1,1]:
        m.blade((-3,sign*6),(-31+sign*4*flash,sign*11),7,"#23c675",-23)
        m.blade((-6,sign*6),(-24+sign*5*flash,sign*10),4,"#d3ff57",-21)
    m.blade((1,0),(-40-4*flash,0),21,"#057351",-20)
    m.blade((0,0),(-36-3*flash,0),14,"#83fd2e",-19)
    m.blade((0,0),(-28-4*flash,0),8,"#fffed4",-18)
    for r,col,z in [(14,"#081522",0),(12.6,"#d59a49",15),(10.8,"#273446",30),(8.8,"#51ec34",42)]:
        m.ball((0,0,z),r,col)
    for i in range(4):
        a=TAU*(i/4+t)
        m.blade(polar(a,14),polar(a,5),7,"#192638",54)
        m.blade(polar(a,14),polar(a,7),4,"#ffc459",55)
    m.star(4,4,7+flash,"#fffed7",59,t*TAU)
    return m


def relic(t,royal):
    m=Model()
    pulse=math.sin(TAU*t)
    dark,base,edge,core=palette(royal)
    for i in range(5):
        y=(i-2)*5
        m.blade((0,y*.55),(-40-9*math.sin(t*TAU+i*2)-8*(2-abs(i-2)),y+pulse*3),15,base,-9+i)
        m.blade((0,y*.55),(-33-7*math.sin(t*TAU+i*2),y+pulse*3),6,edge,-4+i)
    for r,c,z in [(16,dark,0),(14,base,17),(12,core,34)]:
        m.ball((0,0,z),r,c)
    for s in [-1,1]:
        m.blade((8,0),(-3,10*s),8,dark,50)
        m.ball((3,5*s,54),2.1,edge if royal else "#ff6a26")
        m.blade((-5,s*8),(-19,s*(16+pulse*2)),9,"#e3aa50" if royal else core,57)
    for i in [-1,0,1]:
        m.blade((6,i*5),(17,i*5),6,core,58)
    if royal:
        m.star(4,2,6,"#a64aff",60)
    return m


def palette(royal):
    return ("#190f38","#7133ae","#16edbc","#c9ffef") if royal else ("#34142a","#c04b25","#ffaf3d","#fff0c6")


def relic_hit(t,royal):
    m=Model()
    dark,base,edge,core=palette(royal)
    f=1-.98*clamp((t-.23)/.77)
    r=79*(.65+.35*ease(clamp(t*3)))
    for i in range(12):
        a=i*TAU/12
        m.crescent(a,a+.51,r,13*f,edge,2)
        m.crescent(a,a+.51,r-4,6*f,core,3)
        if royal:
            m.crescent(a-.71,a+.54,r*.82,26*f,base,5)
            m.crescent(a-.54,a+.52,r*.78,15*f,edge,6)
            m.blade(polar(a-.7,r*.19),polar(a,r*.89),10*f,core,7)
        else:
            m.blade(polar(a,r*.14),polar(a,r*.96),26*f,dark,4)
            m.blade(polar(a,r*.19),polar(a,r*.94),20*f,base,5)
            m.blade(polar(a,r*.29),polar(a,r*.96),12*f,core,6)
            x,y=polar(a+.16,r*.64)
            m.rock((x,y,15),7*f,edge,i)
    m.star(6,18*f,51*f,core,24,t*2)
    return m


def cleave(t,royal):
    m=Model()
    dark,base,edge,core=palette(royal)
    f=1-.98*clamp((t-.32)/.68)
    a=-math.pi/2+2*t**3
    b=math.pi/2-.38*(1-clamp(t*5))
    for j,(r,w,col) in enumerate([(100,57,dark),(98,49,base),(94,31,edge),(90,23,core),(85,19,base),(53,6,edge)]):
        m.crescent(a,b,r,w*f,col,j,.65)
    for i in range(10):
        p=a+(b-a)*i/10
        if royal:
            m.crescent(p-.03,p+.31,77,15*f,edge,8)
            m.blade(polar(p,74),polar(p+.39,26),6*f,core,10)
        else:
            m.blade(polar(p,98),polar(p+.27,49),22*f,dark,8)
            m.blade(polar(p,96),polar(p+.27,52),16*f,core,9)
            m.blade(polar(p,88),polar(p+.27,52),6*f,edge,10)
    return m


def bone_lane(t):
    m=Model()
    f=1-.98*clamp((t-.36)/.64)
    for s in [-1,1]:
        m.blade((-90,s*26),(90,s*26),9*f,"#ff8c30",0)
        for j in range(3):
            x=j*60-82
            y=s*(25-7*(j%2))
            for k,(c,w) in enumerate([("#351525",32),("#dc6128",25),("#ffecb4",17)]):
                m.blade((x,-s*3),(x+49,y),w*f,c,k,.27)
    m.blade((-90,0),(90,0),9*f,"#ffd461",5)
    return m


def curse(t):
    m=Model()
    f=1-.98*clamp((t-.28)/.72)
    for sign in [-1,1]:
        m.blade((0,0),(450*sign,0),55*f,"#7528bd",0)
        m.blade((0,0),(450*sign,0),17*f,"#83ffdc",1)
        for j in range(7):
            x=sign*(j*60+18+12*t)
            for s in [-1,1]:
                m.blade((x-sign*23,0),(x,26*s),7*f,"#47ffcc",2)
                m.blade((x,26*s),(x+sign*28,0),10*f,"#cc99ff",3)
            m.blade((x-sign*10,0),(x+sign*10,0),23*f,"#ffffff",4,.5)
    return m


def wisp(t):
    m=Model()
    for s in [-1,1]:
        m.blade((6,0),(-26,s*(10+3*math.sin(t*TAU))),9,"#ad5aff",1)
    for k,(w,c) in enumerate([(23,"#30105d"),(18,"#0fe5b2"),(10,"#f1fff5")]):
        m.blade((-21+5*k,0),(14,0),w,c,2+k,.63)
    return m


def crypt(t,royal):
    m=Model()
    dark,base,edge,core=palette(royal)
    r=90*(.6+.4*ease(clamp(t*3)))
    m.ring(r,5,edge,0)
    m.ring(r*.63,3,base,1)
    for i in range(8):
        a=i*TAU/8+t*(1 if royal else -1)
        m.blade(polar(a,r),polar(a+TAU*3/8,r),5,base,2)
        m.blade(polar(a,r*.73),polar(a,r*1.19),19,core,3,.57)
        m.blade(polar(a,r*.8),polar(a,r*1.12),11,edge,4,.57)
        x,y=polar(a,r*.94)
        m.blade((x,y),(x,y+72*((t+i*.34)%1)),7,edge,5)
    return m


def build_bosses():
    return {
        "fang": (frames(9, lambda t: cleave(t, False)), 24, False, 100, 1.4),
        "reapKing": (frames(9, lambda t: cleave(t, True)), 24, False, 100, 1.4),
        "boneLane": (frames(10, bone_lane), 24, False, 180, 1),
        "curse": (frames(10, curse), 25, False, 900, 1),
        "wisp": (cycle(6, wisp), 20, True, 10, 2),
        "skull": (cycle(6, lambda t: relic(t, False)), 18, True, 14, 2),
        "specter": (cycle(6, lambda t: relic(t, True)), 18, True, 14, 2),
        "shatter": (frames(10, lambda t: relic_hit(t, False)), 24, False, 80, 1.25),
        "vortex": (frames(10, lambda t: relic_hit(t, True)), 24, False, 80, 1.25),
        "crypt": (frames(12, lambda t: crypt(t, False)), 12/.9, False, 90, 1),
        "cryptKing": (frames(12, lambda t: crypt(t, True)), 15, False, 90, 1),
    }


def build():
    effects = {
        # nome: quadros, fps, laço, unit, ampliação para o maior tamanho comum no jogo
        "slash": (frames(7, lambda t: sword_cut(0.12 + 0.88 * t)), 32, False, 100, 1.15),
        "ivory": (frames(8, ivory), 28, False, 215, 1.25),
        "dirge": (frames(10, dirge), 25, False, 620, 1),
        "harvest": (frames(9, harvest), 25, False, 135, 1),
        "capsule": (cycle(8, capsule), 20, True, 12, 3),
        "venom": (frames(10, venom), 25, False, 72, 1.4),
        "fissure": (frames(10, fissure), 22, False, 46, 2),
        "forge": (frames(10, lambda t:forge(.26+.69*t)), 22, False, 118, 1.45),
        "ram": (cycle(4, lambda t:ram(t, False)), 20, True, 47, 1.15),
        "royalRam": (cycle(4, lambda t:ram(t, True)), 20, True, 47, 1.15),
        "sovereign": (frames(8, lambda t:sovereign(.12+.88*t)), 26, False, 100, 1.7),
        "corona": (cycle(4, corona), 16, True, 12, 1),
        "foundrySeal": (frames(12, lambda t:war_seal(t, False)), 12/.9, False, 78, 1.25),
        "royalSeal": (frames(12, lambda t:war_seal(t, True)), 15, False, 78, 1.25),
        "rend": (frames(7, lambda t: rend(.12 + .88 * t)), 30, False, 100, .9),
        "pounce": (cycle(4, pounce), 20, True, 47, 1.15),
        "thorn": (cycle(4, thorn), 20, True, 12, 1),
        "conjure": (frames(12, conjure), 15, False, 58, 1.25),
        "rake": (frames(7, lambda t: rake(0.12 + 0.88 * t)), 30, False, 100, 0.8),
        "crush": (frames(10, lambda t: crush(0.26 + 0.69 * t)), 22, False, 118, 1.45),
        "claw": (frames(7, lambda t: claw(0.12 + 0.88 * t, FIRE, math.radians(52))), 30, False, 100, 0.8),
        "sweep": (frames(8, lambda t: arc_slash(0.12 + 0.88 * t, CRIMSON, math.radians(70), True)), 26, False, 100, 1.7),
        "spin": (frames(9, lambda t: spin(0.05 + 0.95 * t)), 28, False, 120, 1.25),
        "arcane": (frames(9, lambda t: nova(0.26 + 0.69 * t)), 24, False, 118, 1.25),
        "blast": (frames(9, lambda t: detonate(0.26 + 0.69 * t)), 24, False, 118, 1.0),
        "slam": (frames(10, lambda t: slam(0.26 + 0.69 * t)), 22, False, 118, 1.45),
        "rune": ([rune(0)], 1, True, 119, 1.25),
        "rush": (cycle(4, rush), 20, True, 47, 1.15),
        "portal": (cycle(8, portal), 14, True, 100, 0.8),
        "bolt": (cycle(4, bolt), 20, True, 12, 1),
        "arrow": (cycle(4, arrow), 16, True, 12, 1),
        "shard": (cycle(4, shard), 20, True, 12, 1),
        "flame": (cycle(4, flame), 16, True, 12, 1),
        "feather": (cycle(4, feather), 16, True, 12, 1),
        "punch": (frames(5, lambda t: punch(0.2 + 0.8 * t)), 28, False, 100, 0.85),
        "volley": (frames(6, lambda t: volley(0.3 + 0.68 * t)), 24, False, 118, 1.0),
        "soulblast": (frames(9, lambda t: explosion(0.26 + 0.69 * t, SOULS, ("#123a35", "#1c6b55", "#2fae7a"))), 24, False, 118, 0.8),
        "soul": (cycle(4, soul), 14, True, 12, 1.5),
        "meteor": (frames(10, lambda t: meteor(0.26 + 0.69 * t)), 22, False, 118, 1.1),
    }
    for kind in ("trail", "repel", "cinder"):
        effects[kind] = (frames(9, lambda t, k=kind: perk(.26 + .69 * t, k)), 24, False, 118, 1.25)
        effects[kind + "Mark"] = ([perk(0, kind, True)], 1, True, 118, 1.25)
    return effects


# ───────────── Cena, render e atlas ─────────────
bpy.ops.wm.read_factory_settings(use_empty=True)
SPHERES = {d: sphere(d) for d in (1, 2)}
scene = bpy.context.scene
material = bpy.data.materials.new("Luz chapada")
material.use_nodes = True
nodes, links = material.node_tree.nodes, material.node_tree.links
nodes.clear()
attribute = nodes.new("ShaderNodeVertexColor")
attribute.layer_name = "Cor"
emission = nodes.new("ShaderNodeEmission")
output = nodes.new("ShaderNodeOutputMaterial")
links.new(attribute.outputs[0], emission.inputs[0])
links.new(emission.outputs[0], output.inputs[0])

bosses = "--" in sys.argv and "chefes" in sys.argv[sys.argv.index("--") + 1:]
atlas_name = "attacks-bosses" if bosses else "attacks"
scene_name = "chefes" if bosses else "ataques"
GAP, WIDTH = 2, 2304 if bosses else 4096
effects = build_bosses() if bosses else build()
pieces = []
info = {}
for name, (models, fps, loop, unit, scale) in effects.items():
    for m in models:
        m.verts = [v * scale for v in m.verts]
    unit = round(unit * scale, 2)
    points = np.array([v[:2] for m in models for v in m.verts])
    left, bottom = np.floor(points.min(0)).astype(int) - GAP
    right, top = np.ceil(points.max(0)).astype(int) + GAP
    w, h = int(right - left), int(top - bottom)
    pieces.append((h, w, name, models, fps, loop, unit, left, top))

# Ordenar por altura reduz o espaço perdido entre efeitos de tamanhos diferentes.
cells, rows, height = [], [], 0
for h, w, name, models, fps, loop, unit, left, top in sorted(pieces, key=lambda piece: -piece[0]):
    rects = []
    for i, model in enumerate(models):
        # Por altura decrescente, qualquer fila anterior com espaço comporta este quadro.
        for j, (x, y) in enumerate(rows):
            if x + w <= WIDTH:
                break
        else:
            j, x, y = len(rows), 0, height
            rows.append((x, y))
            height += h
        rows[j] = (x + w, y)
        cells.append((f"{name} {i + 1}", model, x - left, -(y + top)))
        rects.append({"x": x, "y": y, "w": w, "h": h})
    info[name] = {"fps": fps, "loop": loop, "unit": unit, "pivot": {"x": int(-left), "y": int(top)}, "frames": rects}
assert height <= 4096 and all(x <= WIDTH for x, _ in rows)

for name, model, ox, oy in cells:
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(model.verts, [], model.faces)
    color = mesh.color_attributes.new("Cor", "FLOAT_COLOR", "CORNER")
    data = np.ones((len(mesh.loops), 4), np.float32)
    for polygon, rgb in zip(mesh.polygons, model.colors):
        data[polygon.loop_start:polygon.loop_start + polygon.loop_total, :3] = rgb
    color.data.foreach_set("color", data.ravel())
    mesh.materials.append(material)
    o = bpy.data.objects.new(name, mesh)
    o.location = (ox, oy, 0)
    scene.collection.objects.link(o)

camera = bpy.data.objects.new("Câmera", bpy.data.cameras.new("Câmera"))
camera.data.type = "ORTHO"
camera.data.ortho_scale = max(WIDTH, height)
camera.data.clip_end = 2000
camera.location = (WIDTH / 2, -height / 2, 900)
scene.collection.objects.link(camera)
scene.camera = camera
scene.render.engine = "CYCLES"
scene.cycles.samples = 24
scene.cycles.use_denoising = False
scene.cycles.max_bounces = 0
scene.render.resolution_x, scene.render.resolution_y = WIDTH, height
scene.render.resolution_percentage = 100
scene.render.film_transparent = True
scene.view_settings.view_transform = "Standard"
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGBA"
scene["arte"] = "RogueFight 2 • efeitos de combate no Blender • sem assets externos"
scene["origem"] = "tools/sprites/ataques.py"
folder = os.path.join(ROOT, "art", "blender", "ataques")
os.makedirs(folder, exist_ok=True)
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(folder, scene_name + ".blend"), compress=True)
temp = os.path.join(tempfile.mkdtemp(), "ataques.png")
scene.render.filepath = temp
bpy.ops.render.render(write_still=True)
base = os.path.join(ROOT, "public", "sprites", atlas_name)
write_png(base + ".png", read_png(temp))
with open(base + ".json", "w", encoding="utf-8", newline="\n") as f:
    json.dump({"image": atlas_name + ".png", "effects": info}, f, separators=(",", ":"))
    f.write("\n")
print("OK", atlas_name, (WIDTH, height), "KB", os.path.getsize(base + ".png") // 1024)
