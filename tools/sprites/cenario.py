"""
Modela o cenário e gera public/sprites/scenery.json e scenery-<andar>.png, um por tipo de andar.
As cenas ficam em art/blender/cenario/cenario.blend.

  blender -b --factory-startup --python-exit-code 1 --python tools/sprites/cenario.py

Uma unidade do Blender é um pixel do jogo. A câmera olha de cima e a altura é inclinada para o alto da
tela, como nos ataques: o topo do bloco e a face da frente aparecem, e os dois juntos medem exatamente o
retângulo de colisão. Os três PNGs têm o mesmo desenho de peças, então um JSON serve para todos.

Obstáculo e moldura são cortados em 3x3: começo, um período e fim em cada eixo. O modelo é feito com três
períodos e só o do meio vai para o atlas, para a peça emendar com ela mesma. O jogo repete o período e
recorta dois deles no meio do vão; por isso as pedras de uma mesma peça têm a mesma cor.
"""
import json
import math
import os
import sys
import tempfile

import bpy
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
sys.path.insert(0, HERE)
from atlas import read_png, write_png  # noqa: E402

TAU = math.tau
LEAN = 0.6
LIGHT = (-0.45, 0.55, 0.7)

FLOOR = 96          # lado do ladrilho; os tamanhos de arena são múltiplos de 48
FLOORS = 6          # os dois últimos são os raros, com desgaste
MEDAL = 512
ORNAMENT = 40
FRONT = 17          # face da frente do obstáculo, na tela
BLOCK = {"x": (13, 32, 10), "y": (13, 32, 10 + FRONT)}
CURB = 8            # rodapé da parede, dentro da arena
MARGIN = {"left": 32, "top": 128, "right": 32, "bottom": 112}
FRAME = {"x": (MARGIN["left"] + CURB, 96, MARGIN["right"] + CURB), "y": (MARGIN["top"] + CURB, 96, MARGIN["bottom"] + CURB)}
WALL_FACE = 84      # face da parede do fundo, na tela

THEMES = {
    # Fortaleza de ardósia: o azul que o jogo já usava.
    "normal": {
        "floor": "#192a3d", "joint": "#132131", "worn": "#22384d", "inlay": ("#22394f", "#2b465d"),
        "top": "#48627a", "rim": "#7590a5", "front": "#4d6880", "ink": "#0a1220",
        "wall": "#34495f", "wallJoint": "#152233", "cap": "#5b758b", "accent": "#4fa3a5", "metal": "#8fa7b5",
    },
    # Fundição tomada pelo musgo: a casa do Tanque colossal.
    "miniboss": {
        "floor": "#1d2b26", "joint": "#16211d", "worn": "#2b3f2f", "inlay": ("#283b32", "#36493a"),
        "top": "#53635a", "rim": "#8d8b68", "front": "#5a6a5c", "ink": "#0b1310",
        "wall": "#3a4b43", "wallJoint": "#17211d", "cap": "#767757", "accent": "#7f9a4e", "metal": "#a8935a",
    },
    # Salão de obsidiana e ouro velho do Senhor da Arena.
    "boss": {
        "floor": "#221a35", "joint": "#1a1329", "worn": "#312549", "inlay": ("#30244a", "#4a3a4e"),
        "top": "#463966", "rim": "#a98a50", "front": "#50427a", "ink": "#0d0818",
        "wall": "#352a52", "wallJoint": "#161026", "cap": "#8d7347", "accent": "#7d4bb0", "metal": "#c3a15c",
    },
    # Catacumba: terra e osso, com o verde das almas. Andares 11 a 20.
    "crypt": {
        "floor": "#2a2622", "joint": "#1c1916", "worn": "#3a342c", "inlay": ("#37312a", "#474036"),
        "top": "#6d6455", "rim": "#a89b80", "front": "#746a59", "ink": "#0f0c0a",
        "wall": "#4a4239", "wallJoint": "#1c1814", "cap": "#8c8069", "accent": "#4fbf7f", "metal": "#d8ccb0",
    },
    # Ossário do Colosso: mais claro, com ferrugem.
    "cryptMiniboss": {
        "floor": "#2e2824", "joint": "#1f1916", "worn": "#443a30", "inlay": ("#3d342c", "#524638"),
        "top": "#7a6c58", "rim": "#c2b392", "front": "#80705a", "ink": "#100b08",
        "wall": "#54473a", "wallJoint": "#201812", "cap": "#a19074", "accent": "#5fa86f", "metal": "#e8dcc0",
    },
    # Sala do trono do Rei Lich: quase preta, com jade.
    "cryptBoss": {
        "floor": "#15211f", "joint": "#0e1716", "worn": "#22332f", "inlay": ("#1f302c", "#2d463e"),
        "top": "#3c5049", "rim": "#b5a988", "front": "#465c53", "ink": "#060b0a",
        "wall": "#2b3d38", "wallJoint": "#0f1816", "cap": "#968b6e", "accent": "#37d08a", "metal": "#e8dcc0",
    },
}


def linear(color):
    v = [int(color[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in v]


def shade(color, k):
    return "#" + "".join(f"{min(255, round(int(color[i:i + 2], 16) * k)):02x}" for i in (1, 3, 5))


class Model:
    """Malha com cor por face. `y` cresce para baixo, como na tela, e `z` sobe em direção à câmera."""

    def __init__(self, x, y, lean=0.0):
        self.x, self.y, self.lean = x, y, lean
        self.verts, self.faces, self.colors = [], [], []

    def face(self, points, color):
        start = len(self.verts)
        self.verts += [(self.x + x, -(self.y + y) + self.lean * z, z) for x, y, z in points]
        self.faces.append(list(range(start, start + len(points))))
        self.colors.append(linear(color))

    def plate(self, x0, y0, x1, y1, z, color):
        self.face([(x0, y0, z), (x0, y1, z), (x1, y1, z), (x1, y0, z)], color)

    def box(self, x0, y0, x1, y1, z0, z1, color, bevel=1.5, side=None):
        """Bloco com a quina de cima chanfrada, que é o que pega a luz."""
        b = min(bevel, (x1 - x0) / 2, (y1 - y0) / 2)
        rims = [[(x0 + i, y0 + i, z), (x0 + i, y1 - i, z), (x1 - i, y1 - i, z), (x1 - i, y0 + i, z)]
                for i, z in ((0, z0), (0, z1 - b), (b, z1))]
        for k, tint in ((0, side or color), (1, color)):
            for i in range(4):
                j = (i + 1) % 4
                self.face([rims[k][i], rims[k][j], rims[k + 1][j], rims[k + 1][i]], tint)
        self.face(rims[2], color)

    def poly(self, points, z, color):
        self.face([(x, y, z) for x, y in points], color)

    def gem(self, cx, cy, rx, ry, z0, z1, color, sides=4):
        rim = [(cx + rx * math.cos(TAU * i / sides), cy + ry * math.sin(TAU * i / sides), z0) for i in range(sides)]
        for i in range(sides):
            self.face([rim[i], rim[(i + 1) % sides], (cx, cy, z1)], color)

    def ring(self, cx, cy, outer, inner, z, color, steps=96, a0=0.0, a1=TAU):
        for i in range(steps):
            a, b = (a0 + (a1 - a0) * k / steps for k in (i, i + 1))
            self.poly([(cx + r * math.cos(t), cy + r * math.sin(t)) for r, t in ((outer, a), (inner, a), (inner, b), (outer, b))], z, color)

    def crack(self, points, width, z, color):
        for i in range(len(points) - 1):
            (ax, ay), (bx, by) = points[i], points[i + 1]
            d = math.hypot(bx - ax, by - ay)
            taper = [width * (1 - k / (len(points) - 1)) + 0.4 for k in (i, i + 1)]
            nx, ny = -(by - ay) / d / 2, (bx - ax) / d / 2
            self.poly([(ax + nx * taper[0], ay + ny * taper[0]), (bx + nx * taper[1], by + ny * taper[1]),
                       (bx - nx * taper[1], by - ny * taper[1]), (ax - nx * taper[0], ay - ny * taper[0])], z, color)


# ───────────── Piso ─────────────
SLABS = [  # x0, y0, x1, y1 em meios ladrilhos, com o tom de cada laje
    [(0, 0, 2, 2, 1.0)],
    [(0, 0, 2, 1, 0.97), (0, 1, 2, 2, 1.03)],
    [(0, 0, 1, 2, 1.03), (1, 0, 2, 2, 0.98)],
    [(0, 0, 1, 1, 0.97), (1, 0, 2, 1, 1.03), (0, 1, 1, 2, 1.02), (1, 1, 2, 2, 0.98)],
    [(0, 0, 2, 2, 1.0)],
    [(0, 0, 1, 1, 1.02), (1, 0, 2, 1, 0.97), (0, 1, 2, 2, 1.0)],
]


def floor_tile(x, y, index, theme, kind):
    m = Model(x, y)
    m.plate(-4, -4, FLOOR + 4, FLOOR + 4, 0, theme["joint"])
    half = FLOOR / 2
    for x0, y0, x1, y1, tone in SLABS[index]:
        m.box(x0 * half + 0.75, y0 * half + 0.75, x1 * half - 0.75, y1 * half - 0.75, 0, 1.4, shade(theme["floor"], tone), 1.2)
    z = 1.6
    if index == 4:
        m.crack([(14, 1), (24, 20), (21, 33), (37, 49), (41, 66)], 2.2, z, theme["joint"])
        m.crack([(21, 33), (12, 45), (10, 55)], 1.6, z, theme["joint"])
        m.crack([(37, 49), (54, 53), (62, 61)], 1.6, z, theme["joint"])
    if index == 5:
        if kind == "miniboss":  # tufos de musgo nas juntas
            for cx, cy, r in ((48, 47, 7), (55, 50, 5), (41, 50, 5), (47, 39, 4), (76, 48, 4)):
                m.poly([(cx + r * math.cos(TAU * i / 7), cy + r * 0.8 * math.sin(TAU * i / 7)) for i in range(7)], z, theme["worn"])
        else:
            for cx, cy, r in ((48, 48, 9),):
                m.poly([(cx, cy - r), (cx - r, cy), (cx, cy + r), (cx + r, cy)], z, theme["worn"])
                m.poly([(cx, cy - r + 4), (cx - r + 4, cy), (cx, cy + r - 4), (cx + r - 4, cy)], z + 0.1, theme["floor"])
    return m


def polar(r, a, c=MEDAL / 2):
    return c + r * math.sin(a), c - r * math.cos(a)


def medallion(x, y, theme, kind):
    """Desenho incrustado no centro da arena, pouco mais claro que o piso."""
    m = Model(x, y)
    c, (dark, light) = MEDAL / 2, theme["inlay"]
    for outer, inner, tint in ((254, 248, light), (240, 237, dark)):
        m.ring(c, c, outer, inner, 0, tint)
    if kind == "normal":  # rosa dos ventos
        m.ring(c, c, 140, 137, 0, dark)
        for i in range(8):
            a, reach = TAU * i / 8, 232 if i % 2 == 0 else 176
            for side, tint in ((-1, light), (1, dark)):
                m.poly([polar(reach, a), polar(66, a + side * math.pi / 8), (c, c)], 0.2 + 0.1 * (i % 2 == 0), tint)
        for i in range(24):
            a = TAU * i / 24
            m.poly([polar(237, a - 0.008), polar(237, a + 0.008), polar(228, a + 0.008), polar(228, a - 0.008)], 0, light)
    elif kind == "miniboss":  # engrenagem
        teeth = 12
        for i in range(teeth):
            a = TAU * i / teeth
            m.poly([polar(222, a - 0.09), polar(222, a + 0.09), polar(184, a + 0.14), polar(184, a - 0.14)], 0, dark)
        m.ring(c, c, 188, 150, 0.1, dark)
        m.ring(c, c, 170, 165, 0.2, light)
        for i in range(6):
            a = TAU * i / 6
            m.poly([polar(152, a - 0.07), polar(152, a + 0.07), polar(60, a + 0.17), polar(60, a - 0.17)], 0, dark)
            m.gem(*polar(169, a + TAU / 12), 7, 7, 0.3, 4, light, 6)
        m.ring(c, c, 68, 40, 0.1, dark)
        m.ring(c, c, 44, 40, 0.2, light)
    elif kind.startswith("crypt"):  # caveira num anel de runas
        for i in range(24):
            a = TAU * i / 24
            m.poly([polar(228, a - 0.03), polar(228, a + 0.03), polar(200, a + 0.012), polar(200, a - 0.012)], 0.1, dark if i % 2 else light)
        m.ring(c, c, 190, 184, 0.1, light)
        if kind == "cryptBoss":  # raios de almas atrás da caveira
            for i in range(12):
                a = TAU * i / 12
                m.poly([polar(180, a), polar(120, a + 0.1), polar(120, a - 0.1)], 0.1, light if i % 2 else dark)
        skull = [(c + 96 * math.sin(TAU * i / 40), c - 18 - 88 * math.cos(TAU * i / 40)) for i in range(40)]
        m.poly(skull[::-1], 0.3, dark)
        m.poly([(c - 56, c + 40), (c - 46, c + 112), (c + 46, c + 112), (c + 56, c + 40)], 0.3, dark)
        for s in (-1, 1):
            m.poly([(c + s * 42 + 27 * math.sin(TAU * i / 20), c - 8 - 25 * math.cos(TAU * i / 20)) for i in range(20)][::-1], 0.5, theme["floor"])
            m.gem(c + s * 42, c - 8, 9, 9, 0.6, 5, shade(theme["accent"], 0.55), 6)
        m.poly([(c, c + 20), (c - 12, c + 46), (c + 12, c + 46)], 0.5, theme["floor"])
        for i in range(-2, 3):
            m.poly([(c + 17 * i - 2, c + 74), (c + 17 * i - 2, c + 112), (c + 17 * i + 2, c + 112), (c + 17 * i + 2, c + 74)], 0.5, theme["floor"])
        if kind != "crypt":  # tíbias cruzadas
            for s in (-1, 1):
                m.crack([(c - s * 128, c + 92), (c + s * 128, c + 156)], 14, 0.2, light)
    else:  # sol negro com coroa de lâminas
        for i in range(16):
            a, reach = TAU * i / 16, 230 if i % 2 == 0 else 186
            for side, tint in ((-1, light), (1, dark)):
                m.poly([polar(reach, a), polar(128, a + side * 0.12), polar(118, a)], 0.1, tint)
        m.ring(c, c, 124, 117, 0.2, light)
        m.ring(c, c, 108, 105, 0.2, dark)
        for k in range(2):  # dois quadrados cruzados
            p = [polar(104, TAU * i / 4 + k * TAU / 8) for i in range(4)]
            q = [polar(94, TAU * i / 4 + k * TAU / 8) for i in range(4)]
            for i in range(4):
                m.poly([p[i], p[(i + 1) % 4], q[(i + 1) % 4], q[i]], 0.2 + 0.1 * k, dark if k else light)
        m.ring(c, c, 40, 30, 0.4, light)
        m.poly([polar(24, 0), polar(9, TAU / 4), polar(24, TAU / 2), polar(9, -TAU / 4)], 0.4, light)
    return m


# ───────────── Obstáculo ─────────────
def block(x, y, theme, kind):
    """Coroa de pedras em volta de um tampo rebaixado, sobre uma face de tijolos."""
    (x0, px, x1), (y0, py, y1) = BLOCK["x"], BLOCK["y"]
    w, h = x0 + 3 * px + x1, y0 + 3 * py + y1
    under = Model(x, y)
    under.plate(-3, -3, w + 3, h + 3, -1, theme["ink"])
    m = Model(x, y, LEAN)
    depth, top = h - FRONT, FRONT / LEAN       # a base fica FRONT px abaixo do topo, na tela
    m.y += FRONT                               # z = 0 é o chão: a base encosta no pé do retângulo
    rim, edge = 10, 1.2
    m.box(edge, edge, w - edge, depth - 0.2, 0, top - 3, shade(theme["top"], 0.55), 0.1, theme["ink"])
    m.plate(rim - 1, rim - 1, w - rim + 1, depth - rim + 1, top - 2.4, theme["top"])
    # Juntas nos limites dos períodos, para o recorte do jogo sempre cair dentro de uma pedra.
    xs = [edge] + [x0 + px * i for i in range(4)] + [w - edge]
    ys = [rim] + [y0 + py * i for i in range(1, 3)] + [depth - rim]
    gap = 0.7
    for i in range(5):
        for a, b in ((edge, rim), (depth - rim, depth - edge)):
            m.box(xs[i] + gap * (i > 0), a, xs[i + 1] - gap * (i < 4), b, top - 4, top, theme["rim"], 1.8)
    for i in range(3):
        for a, b in ((edge, rim), (w - rim, w - edge)):
            m.box(a, ys[i] + gap, b, ys[i + 1] - gap, top - 4, top, theme["rim"], 1.8)
    # Face da frente: fiada de tijolos com rodapé e a sombra da coroa.
    for i in range(5):
        a, b = xs[i] + gap * (i > 0), xs[i + 1] - gap * (i < 4)
        m.face([(a, depth, 5), (b, depth, 5), (b, depth, top - 6), (a, depth, top - 6)], theme["front"])
        m.face([(a, depth, top - 6), (b, depth, top - 6), (b, depth, top - 3), (a, depth, top - 3)], shade(theme["front"], 0.6))
        m.face([(a, depth + 0.3, 0.5), (b, depth + 0.3, 0.5), (b, depth + 0.3, 4.2), (a, depth + 0.3, 4.2)], shade(theme["front"], 0.75))
    if kind != "normal":  # cravos de ferro ou losangos de ouro, só nos cantos: o período é recortado
        for c in (7, w - 6):
            r, z = (3 if kind in ("miniboss", "crypt") else 4), 14
            m.face([(c - r, depth + 1, z), (c, depth + 1, z - r * 1.4), (c + r, depth + 1, z), (c, depth + 1, z + r * 1.4)], theme["metal"])
    return [under, m]


def ornament(x, y, index, theme, kind):
    """Peça fixa no centro do tampo dos blocos maiores."""
    m = Model(x, y)
    c = ORNAMENT / 2
    dark, metal = shade(theme["top"], 0.68), theme["metal"]
    if index == 0:
        m.poly([(c, 1), (1, c), (c, 39), (39, c)], 0, dark)
        m.poly([(c, 5), (5, c), (c, 35), (35, c)], 0.2, shade(theme["top"], 0.88))
        m.gem(c, c, 10, 10, 0.4, 9, theme["accent"], 4 if kind == "normal" else 6 if kind == "miniboss" else 8)
    else:
        m.ring(c, c, 18, 13, 0, dark, 40)
        m.ring(c, c, 16.5, 14.5, 0.3, shade(metal, 0.8), 40)
        for i in range(4):
            a = TAU * i / 4 + TAU / 8
            m.gem(c + 15.5 * math.cos(a), c + 15.5 * math.sin(a), 3.6, 3.6, 0.5, 4, metal, 6)
        m.gem(c, c, 5, 5, 0.3, 4, shade(theme["accent"], 0.8), 6)
    return m


# ───────────── Parede de borda ─────────────
def frame(x, y, theme, kind):
    """Parede do fundo de frente; as outras, vistas por cima. O rodapé entra CURB px na arena."""
    (x0, px, x1), (y0, py, y1) = FRAME["x"], FRAME["y"]
    w, h = x0 + 3 * px + x1, y0 + 3 * py + y1
    left, top, right, bottom = MARGIN["left"], MARGIN["top"], w - MARGIN["right"], h - MARGIN["bottom"]
    m = Model(x, y)
    ink, cap, wall = theme["ink"], theme["cap"], theme["wall"]
    for a in ((-4, -4, w + 4, top), (-4, bottom, w + 4, h + 4), (-4, top, left, bottom), (right, top, w + 4, bottom)):
        m.plate(*a, 0, ink)
    # Rodapé, em pedras de meio período; a emenda da peça cai sempre em junta ou no meio de uma pedra.
    cut_x = [left] + [x0 + i * 48 for i in range(7)] + [right]
    cut_y = [top + CURB] + [y0 + i * 48 for i in range(1, 6)] + [bottom - CURB]
    for a, b in ((top, top + CURB), (bottom - CURB, bottom)):
        m.plate(left, a, right, b, 0.1, theme["wallJoint"])
        for i in range(len(cut_x) - 1):
            m.box(cut_x[i] + 0.6, a + 0.4, cut_x[i + 1] - 0.6, b - 0.4, 0.2, 3, shade(cap, 0.85), 1.6)
    for a, b in ((left, left + CURB), (right - CURB, right)):
        m.plate(a, top, b, bottom, 0.1, theme["wallJoint"])
        for i in range(len(cut_y) - 1):
            m.box(a + 0.4, cut_y[i] + 0.6, b - 0.4, cut_y[i + 1] - 0.6, 0.2, 3, shade(cap, 0.85), 1.6)

    # Face do fundo: fiadas de 21 px com junta desencontrada, mais escuras no alto.
    face = top - WALL_FACE
    m.plate(left, face, right, top, 0.1, theme["wallJoint"])
    for row in range(4):
        tint = shade(wall, 0.62 + 0.12 * row)
        edges = [x0 + 16 * (row % 2) + 32 * i for i in range(-1, 11)]
        for a, b in zip(edges, edges[1:]):
            a, b = max(a, left), min(b, right)
            if b - a > 3:
                m.box(a + 0.6, face + 21 * row + 0.6, b - 0.6, face + 21 * (row + 1) - 0.6, 0.2, 2.4, tint, 1.4)
    for i in range(4):  # pilares nos limites do período; até 8 px para cada lado, o recorte da parede não os alcança
        cx = x0 + px * i
        m.box(cx - 6, face, cx + 6, top, 0, 7, shade(wall, 1.05), 2.5)
        m.box(cx - 8, top - 12, cx + 8, top, 0, 9, shade(cap, 0.8), 2.5)
        m.box(cx - 8, face, cx + 8, face + 9, 0, 9, shade(cap, 0.8), 2.5)
    for i in range(3):  # estandarte, grelha ou nicho, sempre inteiro dos dois lados da emenda
        cx = x0 + px * i + 48
        if kind == "normal":
            m.poly([(cx - 11, face + 12), (cx - 11, face + 56), (cx, face + 66), (cx + 11, face + 56), (cx + 11, face + 12)], 4, shade(theme["accent"], 0.55))
            m.poly([(cx, face + 24), (cx - 6, face + 34), (cx, face + 44), (cx + 6, face + 34)], 4.2, shade(theme["metal"], 0.8))
            m.box(cx - 13, face + 9, cx + 13, face + 13, 4, 7, shade(theme["metal"], 0.75), 1)
        elif kind == "miniboss":
            m.box(cx - 13, face + 22, cx + 13, face + 62, 2, 5, shade(cap, 0.7), 2)
            m.plate(cx - 10, face + 25, cx + 10, face + 59, 5.2, ink)
            for k in range(3):
                m.box(cx - 7.5 + 6 * k, face + 25, cx - 4.5 + 6 * k, face + 59, 5.2, 8, shade(theme["metal"], 0.7), 1)
        elif kind.startswith("crypt"):  # nicho com caveira de olhos acesos
            m.box(cx - 15, face + 18, cx + 15, face + 64, 2, 5, shade(cap, 0.8), 2)
            m.plate(cx - 12, face + 21, cx + 12, face + 61, 5.2, ink)
            bone = shade(theme["metal"], 0.72)
            m.poly([(cx + 8.5 * math.sin(TAU * i / 16), face + 42 - 8.5 * math.cos(TAU * i / 16)) for i in range(16)][::-1], 6, bone)
            m.plate(cx - 5, face + 47, cx + 5, face + 56, 6, bone)
            for s in (-1, 1):
                m.gem(cx + s * 3.6, face + 43, 2.6, 2.6, 6.3, 7, theme["accent"], 6)
            m.plate(cx - 0.6, face + 51, cx + 0.6, face + 56, 6.3, ink)
        else:
            m.poly([(cx - 11, face + 12), (cx - 11, face + 68), (cx, face + 58), (cx + 11, face + 68), (cx + 11, face + 12)], 4, shade(theme["accent"], 0.62))
            m.box(cx - 13, face + 9, cx + 13, face + 13, 4, 7, theme["metal"], 1)
            m.ring(cx, face + 34, 8, 5.5, 4.2, theme["metal"], 24)
            m.gem(cx, face + 34, 3, 3, 4.2, 6, theme["metal"], 4)

    # Topo das paredes.
    def crown(a0, b0, a1, b1):
        m.box(a0 + 0.6, b0 + 0.6, a1 - 0.6, b1 - 0.6, 1, 5, cap, 2)

    full_x = [-3] + [x0 + i * 48 for i in range(7)] + [w + 3]
    for i in range(len(full_x) - 1):
        crown(full_x[i], face - 16, full_x[i + 1], face - 1)
        crown(full_x[i], bottom + 1, full_x[i + 1], bottom + 17)
    side_y = [face - 1, top - 36] + [y0 + i * 48 for i in range(7)]
    side_y[-1] = bottom + 1
    for i in range(len(side_y) - 1):
        crown(left - 17, side_y[i], left - 1, side_y[i + 1])
        crown(right + 1, side_y[i], right + 17, side_y[i + 1])
    # Lado de fora: fiadas que somem no escuro.
    for k in range(3):
        tint = shade(wall, 0.5 - 0.14 * k)
        for i in range(len(full_x) - 1):
            m.box(full_x[i] + 0.8, bottom + 19 + 24 * k, full_x[i + 1] - 0.8, bottom + 42 + 24 * k, 0.2, 2, tint, 1.4)
    return m


# ───────────── Cena, render e atlas ─────────────
def span(axis, periods):
    return axis[0] + axis[1] * periods + axis[2]


AT = {"medal": (8, 8), "frame": (540, 8), "block": (932, 8), "ornament": (932, 170), "floor": (8, 584)}
WIDTH, HEIGHT = 1072, 696


def build(kind):
    theme = THEMES[kind]
    parts = [("Medalhão", [medallion(*AT["medal"], theme, kind)]), ("Parede de borda", [frame(*AT["frame"], theme, kind)]),
             ("Obstáculo", block(*AT["block"], theme, kind))]
    for i in range(2):
        parts.append((f"Ornamento {i + 1}", [ornament(AT["ornament"][0] + 48 * i, AT["ornament"][1], i, theme, kind)]))
    for i in range(FLOORS):
        parts.append((f"Piso {i + 1}", [floor_tile(AT["floor"][0] + 108 * i, AT["floor"][1], i, theme, kind)]))
    return parts


bpy.ops.wm.read_factory_settings(use_empty=True)
material = bpy.data.materials.new("Pedra")
material.use_nodes = True
nodes, links = material.node_tree.nodes, material.node_tree.links
nodes.clear()
attribute = nodes.new("ShaderNodeVertexColor")
attribute.layer_name = "Cor"
diffuse = nodes.new("ShaderNodeBsdfDiffuse")
output = nodes.new("ShaderNodeOutputMaterial")
links.new(attribute.outputs[0], diffuse.inputs[0])
links.new(diffuse.outputs[0], output.inputs[0])
# Luz ambiente + sol somam 1 numa face virada para cima: a cor da paleta sai igual no PNG.
AMBIENT = 0.4
world = bpy.data.worlds.new("Ambiente")
world.use_nodes = True
background = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
background.inputs[0].default_value = (1, 1, 1, 1)
background.inputs[1].default_value = AMBIENT
sun = bpy.data.lights.new("Sol", "SUN")
length = math.sqrt(sum(v * v for v in LIGHT))
sun.energy = (1 - AMBIENT) * math.pi * length / LIGHT[2]
sun.use_shadow = False  # a sombra no piso depende do tamanho do obstáculo: quem a desenha é o jogo
direction = [v / length for v in LIGHT]


def make_scene(kind, scene):
    scene.name = kind
    scene.world = world
    for name, models in build(kind):
        verts, faces, colors = [], [], []
        for m in models:
            faces += [[i + len(verts) for i in f] for f in m.faces]
            verts += m.verts
            colors += m.colors
        mesh = bpy.data.meshes.new(f"{kind} {name}")
        mesh.from_pydata(verts, [], faces)
        layer = mesh.color_attributes.new("Cor", "FLOAT_COLOR", "CORNER")
        data = np.ones((len(mesh.loops), 4), np.float32)
        for polygon, rgb in zip(mesh.polygons, colors):
            data[polygon.loop_start:polygon.loop_start + polygon.loop_total, :3] = rgb
        layer.data.foreach_set("color", data.ravel())
        mesh.materials.append(material)
        scene.collection.objects.link(bpy.data.objects.new(mesh.name, mesh))
    lamp = bpy.data.objects.new(f"{kind} Sol", sun)
    lamp.rotation_mode = "QUATERNION"
    lamp.rotation_quaternion = Vector(direction).to_track_quat("Z", "Y")
    scene.collection.objects.link(lamp)
    camera = bpy.data.objects.new(f"{kind} Câmera", bpy.data.cameras.new(f"{kind} Câmera"))
    camera.data.type = "ORTHO"
    camera.data.ortho_scale = max(WIDTH, HEIGHT)
    camera.data.clip_end = 1000
    camera.location = (WIDTH / 2, -HEIGHT / 2, 500)
    scene.collection.objects.link(camera)
    scene.camera = camera
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 128
    scene.cycles.seed = 18
    scene.cycles.use_denoising = False
    scene.cycles.max_bounces = 0
    scene.cycles.filter_width = 1.0
    scene.render.resolution_x, scene.render.resolution_y = WIDTH, HEIGHT
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.view_settings.view_transform = "Standard"
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene["arte"] = "Modelagem procedural original por Claude no Blender • sem assets externos"
    scene["origem"] = "tools/sprites/cenario.py"


scenes = {}
for kind in THEMES:
    scenes[kind] = bpy.context.scene if not scenes else bpy.data.scenes.new(kind)
    make_scene(kind, scenes[kind])
folder = os.path.join(ROOT, "art", "blender", "cenario")
os.makedirs(folder, exist_ok=True)
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(folder, "cenario.blend"), compress=True)


def middle(axis):
    """Colunas do modelo de três períodos que vão para o atlas: começo, período do meio e fim."""
    a, p, b = axis
    return np.r_[0:a, a + p:a + 2 * p, a + 3 * p:a + 3 * p + b]


def cut(pixels, name, w, h, dx=0):
    x, y = AT[name][0] + dx, AT[name][1]
    return pixels[y:y + h, x:x + w]


def sliced(pixels, name, axes):
    source = cut(pixels, name, span(axes["x"], 3), span(axes["y"], 3))
    return source[middle(axes["y"])][:, middle(axes["x"])]


FX, FY = span(FRAME["x"], 1), span(FRAME["y"], 1)
BX, BY = span(BLOCK["x"], 1), span(BLOCK["y"], 1)
SHEET = (MEDAL + 3 * FLOOR, MEDAL + 32)
base = os.path.join(ROOT, "public", "sprites")
layout = {}
temp = tempfile.mkdtemp()
for kind, scene in scenes.items():
    path = os.path.join(temp, f"{kind}.png")
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True, scene=scene.name)
    pixels = read_png(path)
    sheet = np.zeros((SHEET[1], SHEET[0], 4), np.uint8)

    def put(x, y, piece):
        h, w = piece.shape[:2]
        assert not sheet[y:y + h, x:x + w].any(), "peças sobrepostas no atlas"
        sheet[y:y + h, x:x + w] = piece
        return {"x": x, "y": y, "w": w, "h": h}

    solid = sliced(pixels, "block", BLOCK)
    assert (solid[..., 3] == 255).all(), "o obstáculo precisa cobrir todo o retângulo de colisão"
    tiles = [cut(pixels, "floor", FLOOR, FLOOR, 108 * i) for i in range(FLOORS)]
    assert all((t[..., 3] == 255).all() for t in tiles), "piso com furo"
    layout = {
        "images": {k: f"scenery-{k}.png" for k in THEMES},
        "medallion": put(0, 0, cut(pixels, "medal", MEDAL, MEDAL)),
        "frame": {**put(MEDAL, 0, sliced(pixels, "frame", FRAME)), "cols": FRAME["x"], "rows": FRAME["y"], "margin": MARGIN},
        "block": {**put(MEDAL + FX + 8, 0, solid), "cols": BLOCK["x"], "rows": BLOCK["y"], "front": FRONT},
        "ornaments": [put(MEDAL + FX + 8, 80 + 48 * i, cut(pixels, "ornament", ORNAMENT, ORNAMENT, 48 * i)) for i in range(2)],
        "floors": [put(MEDAL + FLOOR * (i % 3), FY + FLOOR * (i // 3), t) for i, t in enumerate(tiles)],
    }
    target = os.path.join(base, f"scenery-{kind}.png")
    write_png(target, sheet)
    print("OK cenário", kind, SHEET, "KB", os.path.getsize(target) // 1024)
with open(os.path.join(base, "scenery.json"), "w", encoding="utf-8", newline="\n") as f:
    json.dump(layout, f, separators=(",", ":"))
    f.write("\n")
