"""
Modela, anima e renderiza os inimigos da catacumba (andares 11 a 20) em oito direções.

  blender -b --factory-startup --python-exit-code 1 --python tools/sprites/catacumba.py -- [kind...] [--prova pasta]

O modelo é o próprio script: peças simples presas a juntas (empties) e uma pose por instante. Cada cena vai
para art/blender/<kind>/<kind>.blend, só para inspeção. Vinte pixels por unidade, pés em (0, 0, 0) e frente em
-Y, como nos outros inimigos. `--prova` grava só uma folha de conferência ampliada, sem tocar no atlas.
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
from atlas import bounds, read_png, write_png  # noqa: E402

TAU = math.tau
PX = 20
TILT = 1.27                 # inclinação da câmera dos outros personagens
DIRS = {"down": 0, "downRight": 45, "right": 78, "upRight": 135, "up": 180, "upLeft": 225, "left": 282, "downLeft": 315}
MAX_WIDTH = 4096
MARGIN = 3

BONE, BONE2 = "#efe4c8", "#cdbd98"
DARK, IRON, STEEL = "#1c1a22", "#4a4f5e", "#aab6c4"
SOUL, SOUL2 = "#6dffae", "#d9ffe6"


def linear(color):
    v = [int(color[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in v]


def clamp(t):
    return max(0.0, min(1.0, t))


def ease(t, a, b):
    """0 antes de `a`, 1 depois de `b`, suave no meio."""
    k = clamp((t - a) / (b - a))
    return k * k * (3 - 2 * k)


# ───────────── Materiais ─────────────
materials = {}


def toon(color, glow=False):
    """Três tons chapados pela direção da luz; `glow` = um tom só."""
    key = color, glow
    if key in materials:
        return materials[key]
    m = bpy.data.materials.new(color + (" luz" if glow else ""))
    m.use_nodes = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    nodes.clear()
    emit, out = nodes.new("ShaderNodeEmission"), nodes.new("ShaderNodeOutputMaterial")
    links.new(emit.outputs[0], out.inputs[0])
    rgb = linear(color)
    if glow:
        emit.inputs[0].default_value = (*rgb, 1)
    else:
        geometry, dot, ramp = nodes.new("ShaderNodeNewGeometry"), nodes.new("ShaderNodeVectorMath"), nodes.new("ShaderNodeValToRGB")
        dot.operation = "DOT_PRODUCT"
        dot.inputs[1].default_value = Vector((-0.5, -0.45, 0.74)).normalized()
        links.new(geometry.outputs["Normal"], dot.inputs[0])
        links.new(dot.outputs["Value"], ramp.inputs[0])
        ramp.color_ramp.interpolation = "CONSTANT"
        e = ramp.color_ramp.elements
        e[0].position, e[0].color = 0.0, (rgb[0] * 0.33, rgb[1] * 0.33, rgb[2] * 0.42, 1)
        e[1].position, e[1].color = 0.12, (*(c * 0.72 for c in rgb), 1)
        top = e.new(0.62)
        top.color = (*(min(1, c * 1.12) for c in rgb), 1)
        links.new(ramp.outputs[0], emit.inputs[0])
    materials[key] = m
    return m


def ink():
    """Contorno: casca invertida, visível só por dentro."""
    if "ink" in materials:
        return materials["ink"]
    m = bpy.data.materials.new("Contorno")
    m.use_nodes = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    nodes.clear()
    geometry, mix = nodes.new("ShaderNodeNewGeometry"), nodes.new("ShaderNodeMixShader")
    emit, clear, out = nodes.new("ShaderNodeEmission"), nodes.new("ShaderNodeBsdfTransparent"), nodes.new("ShaderNodeOutputMaterial")
    emit.inputs[0].default_value = (*linear("#12101a"), 1)
    links.new(geometry.outputs["Backfacing"], mix.inputs[0])
    links.new(emit.outputs[0], mix.inputs[1])
    links.new(clear.outputs[0], mix.inputs[2])
    links.new(mix.outputs[0], out.inputs[0])
    materials["ink"] = m
    return m


# ───────────── Peças ─────────────
class Rig:
    def __init__(self, scale=1.0):
        self.root = self.empty("raiz", None, (0, 0, 0))
        self.joints, self.rest = {}, {}
        self.body = self.joint("corpo", None, (0, 0, 0))
        self.body.scale = (scale,) * 3
        self.scale = scale

    def empty(self, name, parent, loc):
        o = bpy.data.objects.new(name, None)
        bpy.context.scene.collection.objects.link(o)
        o.parent, o.location = parent, loc
        return o

    def joint(self, name, parent, loc, rot=(0, 0, 0)):
        o = self.empty(name, self.joints[parent] if parent else self.root, loc)
        o.rotation_euler = rot
        self.joints[name], self.rest[name] = o, (Vector(loc), rot)
        return o

    def pose(self, **moves):
        """`junta=(rx, ry, rz[, dx, dy, dz[, escala]])`, somado ao repouso. O que não vem volta ao repouso."""
        for name, o in self.joints.items():
            loc, rot = self.rest[name]
            m = tuple(moves.get(name, ())) + (0,) * 6
            size = moves[name][6] if len(moves.get(name, ())) > 6 else 1
            o.rotation_euler = [rot[i] + m[i] for i in range(3)]
            o.location = loc + Vector(m[3:6])
            o.scale = (size * (self.scale if name == "corpo" else 1),) * 3

    def mesh(self, joint, verts, faces, color, loc=(0, 0, 0), rot=(0, 0, 0), size=(1, 1, 1), smooth=False, glow=False, line=0.05):
        data = bpy.data.meshes.new("peça")
        data.from_pydata(verts, [], faces)
        data.update()
        o = bpy.data.objects.new("peça", data)
        bpy.context.scene.collection.objects.link(o)
        o.parent, o.location, o.rotation_euler, o.scale = self.joints[joint], loc, rot, size
        data.materials.append(toon(color, glow))
        if smooth:
            data.polygons.foreach_set("use_smooth", [True] * len(data.polygons))
        if line:
            data.materials.append(ink())
            shell = o.modifiers.new("Contorno", "SOLIDIFY")
            shell.thickness = line / self.scale / (sum(size) / 3)
            shell.offset, shell.use_flip_normals, shell.use_rim, shell.material_offset = 1, True, False, 1
        return o

    def ball(self, joint, loc, size, color, rot=(0, 0, 0), **kw):
        size = (size,) * 3 if isinstance(size, (int, float)) else size
        n, rings = 20, 12
        verts = [(0, 0, 1)] + [(math.sin(math.pi * r / rings) * math.cos(TAU * i / n), math.sin(math.pi * r / rings) * math.sin(TAU * i / n),
                                math.cos(math.pi * r / rings)) for r in range(1, rings) for i in range(n)] + [(0, 0, -1)]
        faces = [(0, 1 + i, 1 + (i + 1) % n) for i in range(n)]
        for r in range(rings - 2):
            a = 1 + r * n
            faces += [(a + i, a + n + i, a + n + (i + 1) % n, a + (i + 1) % n) for i in range(n)]
        last, a = len(verts) - 1, 1 + (rings - 2) * n
        faces += [(a + i, last, a + (i + 1) % n) for i in range(n)]
        return self.mesh(joint, verts, faces, color, loc, rot, size, smooth=True, **kw)

    def lathe(self, joint, profile, color, loc=(0, 0, 0), rot=(0, 0, 0), size=(1, 1, 1), sides=18, wave=0.0, smooth=True, **kw):
        """Sólido de revolução em volta de Z. `profile` = (raio, z) de cima para baixo; `wave` recorta a barra."""
        verts, faces = [], []
        for k, (r, z) in enumerate(profile):
            for i in range(sides):
                drop = wave * (1 if i % 2 else -1) if k == len(profile) - 1 else 0
                verts.append((r * math.cos(TAU * i / sides), r * math.sin(TAU * i / sides), z + drop))
        for k in range(len(profile) - 1):
            a, b = k * sides, (k + 1) * sides
            faces += [(a + i, b + i, b + (i + 1) % sides, a + (i + 1) % sides) for i in range(sides)]
        faces.append(tuple(range(sides)))
        faces.append(tuple(range(len(verts) - 1, len(verts) - sides - 1, -1)))
        return self.mesh(joint, verts, faces, color, loc, rot, size, smooth=smooth, **kw)

    def rod(self, joint, a, b, r0, r1, color, sides=10, **kw):
        """Cilindro ou cone de `a` até `b`."""
        a, b = Vector(a), Vector(b)
        d = b - a
        rot = d.to_track_quat("Z", "Y").to_euler()
        return self.lathe(joint, [(r1, d.length), (r0, 0)], color, tuple(a), tuple(rot), sides=sides, **kw)

    def bone(self, joint, a, b, r, color=BONE):
        """Osso com as pontas grossas."""
        self.rod(joint, a, b, r * 0.7, r * 0.7, color)
        self.ball(joint, a, r * 1.15, color)
        self.ball(joint, b, r * 1.15, color)

    def slab(self, joint, points, thick, color, loc=(0, 0, 0), rot=(0, 0, 0), **kw):
        """Polígono no plano XZ, com espessura em Y. Pontos no sentido anti-horário vistos de frente (-Y)."""
        n = len(points)
        verts = [(x, -thick / 2, z) for x, z in points] + [(x, thick / 2, z) for x, z in points]
        faces = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [(i, i + n, (i + 1) % n + n, (i + 1) % n) for i in range(n)]
        return self.mesh(joint, verts, faces, color, loc, rot, **kw)

    def hoop(self, joint, loc, r, tube, color, rot=(0, 0, 0), size=(1, 1, 1), a0=0.0, a1=TAU, **kw):
        n, k = 20, 8
        full = a1 - a0 >= TAU - 1e-6
        verts = [((r + tube * math.cos(TAU * j / k)) * math.cos(a0 + (a1 - a0) * i / n), (r + tube * math.cos(TAU * j / k)) * math.sin(a0 + (a1 - a0) * i / n),
                  tube * math.sin(TAU * j / k)) for i in range(n + (not full)) for j in range(k)]
        m = n + (not full)
        faces = [(i * k + j, (i + 1) % m * k + j, (i + 1) % m * k + (j + 1) % k, i * k + (j + 1) % k) for i in range(n) for j in range(k)]
        return self.mesh(joint, verts, faces, color, loc, rot, size, smooth=True, **kw)

    def flame(self, joint, loc, h, r, color=SOUL, core=SOUL2):
        self.lathe(joint, [(0.02, h), (r * 0.45, h * 0.62), (r * 0.95, h * 0.28), (r, h * 0.12), (r * 0.5, 0)], color, loc, sides=10, glow=True)
        self.lathe(joint, [(0.02, h * 0.62), (r * 0.5, h * 0.25), (r * 0.3, 0.05)], core, (loc[0], loc[1] - r * 0.75, loc[2]), sides=8, glow=True, line=0)

    def skull(self, joint, s=1.0, eyes=SOUL, color=BONE, jaw=True):
        """Crânio com a base em z = 0 da junta e a frente em -Y."""
        self.ball(joint, (0, 0.02 * s, 0.58 * s), (0.56 * s, 0.56 * s, 0.52 * s), color)
        self.ball(joint, (0, -0.2 * s, 0.24 * s), (0.36 * s, 0.32 * s, 0.24 * s), color)
        for x in (-1, 1):
            self.ball(joint, (x * 0.22 * s, -0.47 * s, 0.52 * s), (0.17 * s, 0.1 * s, 0.17 * s), DARK, line=0)
            self.ball(joint, (x * 0.21 * s, -0.55 * s, 0.51 * s), 0.085 * s, eyes, glow=True, line=0)
        self.slab(joint, [(-0.06 * s, 0), (0.06 * s, 0), (0, 0.13 * s)], 0.06 * s, DARK, (0, -0.55 * s, 0.27 * s), line=0)
        if jaw:
            for i in range(-1, 2):
                self.slab(joint, [(-0.02 * s, -0.09 * s), (0.02 * s, -0.09 * s), (0.02 * s, 0.07 * s), (-0.02 * s, 0.07 * s)], 0.04 * s, DARK,
                          (i * 0.13 * s, -0.51 * s, 0.13 * s), line=0)


def crescent(length, width, back=0.75, steps=12):
    """Lâmina de foice no plano XZ: sai da origem e curva para -Z."""
    outer = [(length * math.sin(k * 1.45 / steps), -length * back * (1 - math.cos(k * 1.45 / steps))) for k in range(steps + 1)]
    inner = [(x * 0.97, z - width * (1 - (k / steps) ** 1.6)) for k, (x, z) in enumerate(outer)]
    return inner + outer[::-1][1:]


def scythe(rig, joint, length, blade, color="#5b4636"):
    """Cabo ao longo de Z, centrado na mão; a lâmina sai para +X no alto."""
    rig.rod(joint, (0, 0, -length * 0.42), (0, 0, length * 0.58), 0.06, 0.06, color)
    rig.slab(joint, crescent(blade, 0.34), 0.07, STEEL, (0, 0, length * 0.56))
    rig.ball(joint, (0, 0, length * 0.56), 0.13, SOUL, glow=True)


# ───────────── Inimigos ─────────────
# Cada um devolve o rig e a função de pose (animação, t de 0 a 1).
def swing(t):
    return math.sin(TAU * t)


def spearman():
    r = Rig()
    for s, x in (("E", -1), ("D", 1)):
        r.joint("perna" + s, "corpo", (x * 0.24, 0, 0.78))
        r.bone("perna" + s, (0, 0, 0), (0, 0, -0.62), 0.11)
        r.ball("perna" + s, (0, -0.1, -0.7), (0.15, 0.24, 0.09), IRON)
    r.joint("tronco", "corpo", (0, 0, 0.82))
    r.ball("tronco", (0, 0, 0), (0.3, 0.2, 0.16), BONE2)
    r.rod("tronco", (0, 0.05, 0), (0, 0.05, 0.9), 0.09, 0.09, BONE2)
    for i, w in enumerate((0.32, 0.4, 0.42)):
        r.hoop("tronco", (0, 0, 0.3 + 0.2 * i), w, 0.065, BONE, size=(1, 0.75, 1))
    r.slab("tronco", [(-0.42, 0.2), (-0.62, -0.72), (-0.3, -0.52), (0, -0.8), (0.3, -0.5), (0.62, -0.72), (0.42, 0.2)], 0.07, "#23665f", (0, 0.4, 0.62), (0.14, 0, 0))
    r.hoop("tronco", (0, 0, 0.84), 0.4, 0.11, "#2f857b", size=(1, 0.85, 1))
    r.joint("cabeça", "tronco", (0, -0.04, 0.9))
    r.skull("cabeça", 0.98)
    r.lathe("cabeça", [(0.05, 0.62), (0.36, 0.52), (0.6, 0.22), (0.63, 0)], IRON, (0, 0.05, 0.64), sides=20)
    r.hoop("cabeça", (0, 0.05, 0.66), 0.62, 0.05, BONE2)
    r.slab("cabeça", [(-0.55, 0.1), (0.55, 0.05), (0.42, 0.5), (0, 0.62), (-0.5, 0.5)], 0.1, "#c2483b", (0, 0.05, 1.1), (0, 0, math.pi / 2))
    r.joint("braçoE", "tronco", (-0.46, 0, 0.74))
    r.bone("braçoE", (0, 0, 0), (-0.12, -0.2, -0.45), 0.09)
    r.joint("braçoD", "tronco", (0.46, 0, 0.74))
    r.bone("braçoD", (0, 0, 0), (0.12, -0.25, -0.42), 0.09)
    # A lança aponta para a frente; recua e dispara ao longo de Y.
    r.joint("lança", "tronco", (0.58, -0.3, 0.32), (0.12, 0, 0))
    r.rod("lança", (0, 1.1, 0), (0, -1.35, 0), 0.055, 0.055, "#6b5140")
    r.rod("lança", (0, -1.35, 0), (0, -2.0, 0), 0.17, 0.01, STEEL, sides=6)
    r.hoop("lança", (0, -1.35, 0), 0.09, 0.05, SOUL, (math.pi / 2, 0, 0), glow=True)

    def pose(anim, t):
        if anim == "walk":
            k = swing(t)
            r.pose(pernaE=(0.65 * k, 0, 0), pernaD=(-0.65 * k, 0, 0), corpo=(0.08, 0, 0, 0, 0, 0.08 * abs(k)), braçoE=(-0.5 * k, 0, 0), lança=(0, 0, 0, 0, 0.12 * k, 0))
        elif anim == "attack":
            back, hit = ease(t, 0, 0.55), ease(t, 0.86, 0.97)
            r.pose(tronco=(-0.1 * back + 0.42 * hit, 0, -0.4 * back + 0.55 * hit), lança=(0, 0, 0.35 * back - 0.5 * hit, 0, 0.75 * back - 1.5 * hit, 0.12 * back),
                   braçoD=(0.8 * back - 1.7 * hit, 0, 0), corpo=(0, 0, 0, 0, 0.12 * back - 0.4 * hit, -0.08 * back), pernaE=(-0.3 * back - 0.4 * hit, 0, 0), pernaD=(0.3 * back + 0.35 * hit, 0, 0))
        else:
            r.pose(tronco=(0, 0, 0, 0, 0, 0.04 * swing(t)), cabeça=(0.05 * swing(t), 0, 0), lança=(0, 0, 0, 0, 0, 0.03 * swing(t)))
    return r, pose


def bombardier():
    r = Rig(1.1)
    for s, x in (("E", -1), ("D", 1)):
        r.joint("perna" + s, "corpo", (x * 0.4, 0, 0.42))
        r.bone("perna" + s, (0, 0, 0), (0, 0, -0.26), 0.15)
        r.ball("perna" + s, (0, -0.1, -0.33), (0.2, 0.28, 0.1), BONE2)
    r.joint("pote", "corpo", (0, 0, 0.42))
    iron = "#3d4454"
    r.lathe("pote", [(0.62, 1.32), (0.66, 1.16), (0.84, 0.86), (0.9, 0.5), (0.7, 0.14), (0.36, 0)], iron, sides=24)
    r.hoop("pote", (0, 0, 1.3), 0.66, 0.1, "#6d7689")
    r.lathe("pote", [(0.56, 0.05), (0.56, 0)], SOUL, (0, 0, 1.33), glow=True, line=0)
    r.hoop("pote", (0, 0, 0.34), 0.84, 0.05, "#6d7689")
    r.joint("cara", "pote", (0, -0.62, 0.36), (0.12, 0, 0))
    r.skull("cara", 0.78)
    for s, x in (("E", -1), ("D", 1)):
        r.joint("braço" + s, "pote", (x * 0.84, 0, 0.8))
        r.bone("braço" + s, (0, 0, 0), (x * 0.26, -0.22, -0.34), 0.1)
        r.ball("braço" + s, (x * 0.28, -0.28, -0.42), 0.17, BONE)
    r.joint("fogo", "pote", (0, 0, 1.28))
    r.flame("fogo", (0, 0, 0), 0.95, 0.44)
    r.flame("fogo", (-0.32, 0.05, 0), 0.55, 0.22)
    r.flame("fogo", (0.33, 0.05, 0), 0.62, 0.22)
    r.joint("alma", "pote", (0, 0, 1.5))
    r.ball("alma", (0, 0, 0), 0.34, SOUL2, glow=True)

    def pose(anim, t):
        flick = 0.1 * math.sin(TAU * 2 * t)
        if anim == "walk":
            k = swing(t)
            r.pose(pernaE=(0.7 * k, 0, 0), pernaD=(-0.7 * k, 0, 0), pote=(0, 0.12 * k, 0, 0, 0, 0.07 * abs(k)), braçoE=(0.4 * k, 0, 0), braçoD=(-0.4 * k, 0, 0),
                   fogo=(0.16, -0.1 * k, 0, 0, 0, 0, 1 + flick), alma=(0, 0, 0, 0, 0, -0.3, 0.01))
        elif anim == "attack":  # encolhe, incha e cospe para o alto
            down, up = ease(t, 0, 0.45), ease(t, 0.5, 0.66)
            fly = ease(t, 0.55, 1)
            r.pose(pote=(0, 0, 0, 0, 0, -0.2 * down + 0.42 * up - 0.2 * ease(t, 0.75, 1), 1 + 0.08 * down - 0.1 * up), fogo=(0, 0, 0, 0, 0, 0, 1 - 0.45 * down + 0.95 * up),
                   alma=(0, 0, 0, 0, -0.2 * fly, 1.6 * fly, max(0.01, 1.1 * up - 0.4 * fly)), braçoE=(0, 1.1 * up, 0), braçoD=(0, -1.1 * up, 0), cara=(-0.25 * up, 0, 0))
        else:
            r.pose(pote=(0, 0, 0, 0, 0, 0.03 * swing(t)), fogo=(0, 0.06 * swing(t), 0, 0, 0, 0, 1 + flick), alma=(0, 0, 0, 0, 0, -0.3, 0.01))
    return r, pose


def cloak(r, joint, color, trim, top, height, wide, sides=22):
    """Manto com barra em farrapos, da cintura ao chão."""
    r.lathe(joint, [(top, height), (top * 1.12, height * 0.72), (wide * 0.82, height * 0.34), (wide, 0.12)], color, sides=sides, wave=0.12)
    r.hoop(joint, (0, 0, height * 0.72), top * 1.13, 0.05, trim)


def reaper():
    r = Rig(1.06)
    robe, robe2 = "#5f7196", "#39465f"
    r.joint("manto", "corpo", (0, 0, 0.16))
    cloak(r, "manto", robe, BONE2, 0.42, 1.55, 0.78)
    r.lathe("manto", [(0.5, 0.6), (0.62, 0.1), (0.58, 0)], robe2, (0, 0, -0.06), sides=16, wave=0.1)
    r.joint("tronco", "manto", (0, 0, 1.42))
    r.ball("tronco", (0, 0, 0.08), (0.62, 0.42, 0.3), robe)
    r.joint("cabeça", "tronco", (0, -0.1, 0.2))
    r.skull("cabeça", 0.86)
    # Capuz: casca aberta na frente, com bico atrás.
    r.ball("cabeça", (0, 0.2, 0.56), (0.66, 0.56, 0.64), robe)
    r.hoop("cabeça", (0, -0.16, 0.52), 0.55, 0.1, robe, (math.pi / 2, 0, 0), (0.98, 1.1, 1))
    r.rod("cabeça", (0, 0.4, 0.86), (0, 0.95, 1.0), 0.34, 0.03, robe)
    r.joint("braços", "tronco", (0, 0, 0.05))
    for x in (-1, 1):
        r.rod("braços", (x * 0.5, 0, 0.05), (x * 0.5, -0.5, -0.28), 0.17, 0.26, robe)
        r.ball("braços", (x * 0.5, -0.58, -0.32), 0.14, BONE)
    r.joint("foice", "braços", (0.5, -0.6, -0.3), (0.1, 0.32, 0))
    scythe(r, "foice", 2.7, 1.35)

    def pose(anim, t):
        float_ = 0.07 * swing(t)
        if anim == "walk":
            r.pose(corpo=(0.2, 0, 0, 0, 0, 0.06 + float_), manto=(0.08 * swing(t), 0.06 * swing(t + 0.25), 0), cabeça=(-0.12, 0, 0))
        elif anim == "attack":  # um lado aos 57% do tempo, o outro no fim
            w1, h1 = ease(t, 0, 0.4), ease(t, 0.5, 0.6)
            h2 = ease(t, 0.88, 0.98)
            turn = -1.0 * w1 + 2.3 * h1 - 2.5 * h2
            r.pose(corpo=(0.12, 0, 0, 0, 0, 0.12 * w1), tronco=(0.1, 0, turn), manto=(0, 0, 0.25 * turn), foice=(0.95 * w1, 0.1 * w1, 0), cabeça=(0, 0, -0.55 * turn))
        else:
            r.pose(corpo=(0, 0, 0, 0, 0, float_), foice=(0, 0.05 * swing(t), 0))
    return r, pose


def banshee():
    r = Rig(1.15)
    skin, dress, hair = "#a5f0de", "#4fae9d", "#f2fbf4"
    r.joint("cauda", "corpo", (0, 0, 0.3))
    r.lathe("cauda", [(0.36, 1.2), (0.4, 0.85), (0.56, 0.42), (0.6, 0.08)], dress, sides=20, wave=0.2)
    r.joint("cauda2", "cauda", (0, 0.06, 0.1))
    r.lathe("cauda2", [(0.4, 0.3), (0.3, -0.05), (0.05, -0.42)], skin, sides=12)
    r.joint("tronco", "corpo", (0, 0, 1.46))
    r.ball("tronco", (0, 0, 0), (0.4, 0.3, 0.32), dress)
    r.hoop("tronco", (0, 0, 0.18), 0.27, 0.06, "#e3c86a")
    r.joint("cabeça", "tronco", (0, 0, 0.24))
    r.ball("cabeça", (0, 0, 0.44), (0.48, 0.46, 0.5), skin)
    for x in (-1, 1):
        r.ball("cabeça", (x * 0.19, -0.41, 0.5), (0.12, 0.07, 0.15), DARK, line=0)
        r.ball("cabeça", (x * 0.19, -0.46, 0.49), 0.055, "#fff3b0", glow=True, line=0)
        r.rod("cabeça", (x * 0.19, -0.44, 0.36), (x * 0.22, -0.4, 0.12), 0.035, 0.01, "#23665f", line=0)
    r.joint("boca", "cabeça", (0, -0.42, 0.2))
    r.ball("boca", (0, 0, 0), (0.12, 0.08, 0.13), DARK, line=0)
    r.ball("cabeça", (0, 0.14, 0.56), (0.57, 0.5, 0.52), hair)
    r.joint("cabelo", "cabeça", (0, 0.22, 0.6))
    for i, (x, l) in enumerate(((-0.46, 1.25), (-0.24, 1.6), (0, 1.75), (0.24, 1.6), (0.46, 1.25))):
        r.rod("cabelo", (x, 0.1, 0), (x * 1.5, 0.55, -l), 0.24, 0.02, hair if i % 2 == 0 else "#cfe9df")
    for x in (-1, 1):
        r.rod("cabeça", (x * 0.46, -0.1, 0.6), (x * 0.6, -0.2, -0.42), 0.15, 0.02, hair)
    for s, x in (("E", -1), ("D", 1)):
        r.joint("braço" + s, "tronco", (x * 0.36, -0.04, 0.12))
        r.rod("braço" + s, (0, 0, 0), (x * 0.3, -0.42, -0.36), 0.11, 0.2, dress)
        r.ball("braço" + s, (x * 0.33, -0.48, -0.42), 0.12, skin)

    def pose(anim, t):
        k = swing(t)
        if anim == "walk":
            r.pose(corpo=(0.24, 0, 0, 0, 0, 0.1 + 0.07 * k), cabelo=(0.5 + 0.12 * k, 0, 0.08 * swing(t + 0.25)), cauda=(0.1 * k, 0, 0), cauda2=(0.5 + 0.2 * k, 0, 0), cabeça=(-0.2, 0, 0))
        elif anim == "attack":  # recolhe-se e grita de braços abertos
            gather, cry = ease(t, 0, 0.45), ease(t, 0.5, 0.72)
            shake = 0.05 * math.sin(TAU * 5 * t) * cry
            r.pose(corpo=(0.2 * gather - 0.28 * cry, 0, 0, 0, 0, -0.1 * gather + 0.34 * cry), cabeça=(0.4 * gather - 0.7 * cry, 0, shake * 2), boca=(0, 0, 0, 0, -0.03, -0.04 * cry, 1 + 1.0 * cry),
                   cabelo=(0.2 + 0.95 * cry, 0, shake * 3), braçoE=(-0.5 * gather, 1.5 * cry, -0.6 * gather + 0.6 * cry), braçoD=(-0.5 * gather, -1.5 * cry, 0.6 * gather - 0.6 * cry),
                   cauda2=(0.3 * cry, 0, 0))
        else:
            r.pose(corpo=(0, 0, 0, 0, 0, 0.08 * k), cabelo=(0.06 * k, 0, 0.05 * swing(t + 0.25)), cauda2=(0.15 * k, 0, 0), braçoE=(0, 0.08 * k, 0), braçoD=(0, -0.08 * k, 0))
    return r, pose


def colossus():
    r = Rig(2.7)
    for s, x in (("E", -1), ("D", 1)):
        r.joint("perna" + s, "corpo", (x * 0.4, 0.05, 0.62))
        r.bone("perna" + s, (0, 0, 0), (x * 0.04, 0, -0.4), 0.19, BONE2)
        r.ball("perna" + s, (x * 0.04, -0.1, -0.52), (0.27, 0.36, 0.12), BONE)
    r.joint("tronco", "corpo", (0, 0, 0.68))
    r.ball("tronco", (0, 0.02, 0), (0.46, 0.34, 0.2), BONE2)
    r.ball("tronco", (0, 0.1, 0.62), (0.5, 0.36, 0.5), "#2b2420")
    r.ball("tronco", (0, -0.14, 0.52), 0.27, SOUL, glow=True, line=0)
    for i, w in enumerate((0.5, 0.62, 0.7)):
        for x in (-1, 1):  # costelas abertas no peito, para o núcleo aparecer
            a = -math.pi / 2 + 0.38 if x > 0 else math.pi / 2
            r.hoop("tronco", (0, 0.04, 0.26 + 0.25 * i), w, 0.075, BONE, size=(1, 0.72, 1), a0=a, a1=a + math.pi - 0.38)
    r.ball("tronco", (0, 0.3, 0.98), (0.92, 0.46, 0.36), BONE2)
    for x, y, s in ((-0.62, 0.42, 0.42), (0.6, 0.4, 0.46), (0, 0.58, 0.5)):  # crânios nas costas, virados para trás
        r.joint(f"cranio{x}", "tronco", (x, y, 0.98), (0.35, 0, math.pi + x * 0.8))
        r.skull(f"cranio{x}", s, eyes=DARK, color=BONE)
    r.joint("cabeça", "tronco", (0, -0.42, 0.72), (0.1, 0, 0))
    r.skull("cabeça", 0.98)
    for x in (-1, 1):
        r.rod("cabeça", (x * 0.44, 0, 0.78), (x * 0.92, -0.05, 0.92), 0.17, 0.12, BONE2)
        r.rod("cabeça", (x * 0.92, -0.05, 0.9), (x * 1.08, -0.2, 1.42), 0.13, 0.01, BONE2)
    r.hoop("cabeça", (0, 0.02, 0.8), 0.53, 0.06, "#8a4b34", (0.12, 0, 0))
    for s, x in (("E", -1), ("D", 1)):
        r.joint("ombro" + s, "tronco", (x * 0.96, 0.05, 0.92))
        r.ball("ombro" + s, (0, 0, 0.02), (0.36, 0.36, 0.32), "#8a4b34")
        r.rod("ombro" + s, (x * 0.05, 0, 0.2), (x * 0.16, 0.02, 0.68), 0.13, 0.01, BONE)
        r.bone("ombro" + s, (x * 0.06, 0, -0.12), (x * 0.14, -0.06, -0.52), 0.17)
        r.joint("antebraço" + s, "ombro" + s, (x * 0.14, -0.06, -0.54))
        for dx in (-0.1, 0.1):
            r.bone("antebraço" + s, (dx, 0, 0), (dx * 1.3, -0.12, -0.42), 0.12, BONE if dx > 0 else BONE2)
        r.ball("antebraço" + s, (0, -0.16, -0.6), (0.34, 0.34, 0.28), BONE)
        for i in range(3):
            r.rod("antebraço" + s, ((i - 1) * 0.2, -0.36, -0.62), ((i - 1) * 0.22, -0.5, -0.86), 0.09, 0.01, BONE2)

    def pose(anim, t):
        k = swing(t)
        if anim == "walk":
            r.pose(pernaE=(0.55 * k, 0, 0), pernaD=(-0.55 * k, 0, 0), corpo=(0.05, 0.07 * k, 0, 0, 0, 0.09 * abs(k)), ombroE=(-0.5 * k, 0, 0), ombroD=(0.5 * k, 0, 0), cabeça=(0.05, -0.06 * k, 0))
        elif anim == "attack":  # um braço, depois o outro
            w1, h1, w2, h2 = ease(t, 0, 0.42), ease(t, 0.52, 0.62), ease(t, 0.62, 0.8), ease(t, 0.88, 0.98)
            turn = 0.5 * w1 - 1.2 * h1 + 1.5 * h2
            r.pose(tronco=(0.12 * h1, 0, turn), cabeça=(0, 0, -0.6 * turn), ombroD=(-0.4 * w1 - 0.9 * h1, -1.35 * w1 + 0.9 * h1, 0), antebraçoD=(-0.7 * w1 + 0.3 * h1, 0, 0),
                   ombroE=(-0.4 * w2 - 0.9 * h2, 1.35 * w2 - 0.9 * h2, 0), antebraçoE=(-0.7 * w2 + 0.3 * h2, 0, 0), pernaE=(-0.2 * h1, 0, 0), pernaD=(0.2 * h1, 0, 0))
        elif anim == "ability":  # ergue os dois braços e crava no chão
            up, hit = ease(t, 0, 0.4), ease(t, 0.5, 0.6)
            r.pose(corpo=(-0.12 * up + 0.42 * hit, 0, 0, 0, 0, 0.12 * up - 0.24 * hit), cabeça=(-0.35 * up + 0.2 * hit, 0, 0), ombroE=(-2.7 * up + 2.0 * hit, 0.3 * up, 0), ombroD=(-2.7 * up + 2.0 * hit, -0.3 * up, 0),
                   antebraçoE=(-0.3 * up, 0, 0), antebraçoD=(-0.3 * up, 0, 0), pernaE=(-0.3 * hit, 0, 0), pernaD=(-0.3 * hit, 0, 0))
        else:
            r.pose(tronco=(0, 0, 0, 0, 0, 0.035 * k), cabeça=(0.05 * k, 0, 0), ombroE=(0, 0.05 * k, 0), ombroD=(0, -0.05 * k, 0))
    return r, pose


def lich():
    r = Rig(1.9)
    robe, inner, gold = "#1f7a5a", "#123f38", "#e9c665"
    r.joint("manto", "corpo", (0, 0, 0.16))
    cloak(r, "manto", robe, gold, 0.44, 1.75, 0.92, 24)
    r.lathe("manto", [(0.6, 0.6), (0.76, 0.1), (0.7, 0)], inner, (0, 0, -0.05), sides=18, wave=0.1)
    r.slab("manto", [(-0.17, 1.2), (-0.3, 0.12), (0, -0.05), (0.3, 0.12), (0.17, 1.2)], 0.08, "#f1ead3", (0, -0.7, 0.14), (-0.3, 0, 0))
    r.slab("manto", [(-0.08, 0.62), (0, 0.4), (0.08, 0.62), (0, 0.84)], 0.09, SOUL, (0, -0.76, 0.14), (-0.3, 0, 0), glow=True, line=0)
    r.joint("tronco", "manto", (0, 0, 1.6))
    r.ball("tronco", (0, 0, 0.1), (0.66, 0.42, 0.34), robe)
    for x in (-1, 1):  # ombreiras em ponta
        r.lathe("tronco", [(0.02, 0.5), (0.2, 0.22), (0.36, 0)], gold, (x * 0.62, 0.02, 0.12), (0, x * 0.75, 0), sides=12)
        r.ball("tronco", (x * 0.66, 0, 0.14), 0.12, SOUL, glow=True)
    r.slab("tronco", [(-0.62, 0), (0.62, 0), (0.86, 0.95), (0.42, 0.72), (0, 1.02), (-0.42, 0.72), (-0.86, 0.95)], 0.08, inner, (0, 0.36, 0.1), (-0.18, 0, 0))  # gola
    r.hoop("tronco", (0, -0.06, 0.24), 0.36, 0.08, gold)
    r.joint("cabeça", "tronco", (0, -0.1, 0.26))
    r.skull("cabeça", 0.96)
    r.lathe("cabeça", [(0.6, 0.24), (0.57, 0)], gold, (0, 0.02, 0.8), sides=20)
    for i in range(7):
        a = TAU * i / 7 - math.pi / 2
        tall = 0.62 if i == 0 else 0.42
        r.rod("cabeça", (0.55 * math.cos(a), 0.02 + 0.55 * math.sin(a), 0.98), (0.68 * math.cos(a), 0.02 + 0.68 * math.sin(a), 0.98 + tall), 0.13, 0.01, gold, sides=6)
    r.ball("cabeça", (0, -0.6, 0.93), 0.1, SOUL, glow=True)
    for s, x in (("E", -1), ("D", 1)):
        r.joint("braço" + s, "tronco", (x * 0.58, 0, 0.08))
        r.rod("braço" + s, (0, 0, 0), (x * 0.26, -0.5, -0.36), 0.17, 0.32, robe)
        r.hoop("braço" + s, (x * 0.26, -0.5, -0.36), 0.3, 0.05, gold, (0.95, x * 0.3, 0))
        r.ball("braço" + s, (x * 0.3, -0.6, -0.42), 0.15, BONE)
    r.joint("foice", "braçoD", (0.3, -0.62, -0.42), (0.06, 0.12, 0))
    scythe(r, "foice", 3.0, 1.3, "#3a2f3c")
    r.joint("chama", "braçoE", (-0.3, -0.66, -0.3))
    r.flame("chama", (0, 0, 0), 0.62, 0.24)
    r.joint("almas", "corpo", (0, 0, 1.55))
    for i in range(3):
        a = TAU * i / 3
        r.ball("almas", (1.25 * math.cos(a), 1.25 * math.sin(a), 0.1 * (i - 1)), 0.15, SOUL, glow=True)

    def pose(anim, t):
        k = swing(t)
        orbit = TAU / 3 * t
        if anim == "walk":
            r.pose(corpo=(0.16, 0, 0, 0, 0, 0.08 + 0.05 * k), manto=(0.05 * k, 0.04 * swing(t + 0.25), 0), almas=(0, 0, orbit), cabeça=(-0.1, 0, 0), chama=(0, 0, 0, 0, 0, 0, 1 + 0.1 * k))
        elif anim == "attack":  # foice de um lado e do outro
            w1, h1, h2 = ease(t, 0, 0.42), ease(t, 0.5, 0.6), ease(t, 0.88, 0.98)
            turn = -0.9 * w1 + 2.1 * h1 - 2.3 * h2
            r.pose(corpo=(0.1, 0, 0, 0, 0, 0.1 * w1), tronco=(0.08, 0, turn), manto=(0, 0, 0.2 * turn), foice=(1.0 * w1, 0.1 * w1, 0), cabeça=(0, 0, -0.55 * turn), almas=(0, 0, orbit * 2))
        elif anim == "ability":  # sobe e abre os braços
            up, out = ease(t, 0, 0.5), ease(t, 0.55, 0.75)
            r.pose(corpo=(-0.1 * up, 0, 0, 0, 0, 0.34 * up), braçoE=(-1.1 * up, -0.6 * out, 0), braçoD=(-0.7 * up, 0.5 * out, 0), foice=(0.6 * up, 0, 0), chama=(0.9 * up, 0, 0, 0, 0, 0, 1 + 0.9 * out),
                   cabeça=(-0.2 * up, 0, 0), almas=(0, 0, orbit * 2, 0, 0, 0.3 * up, 1 + 0.35 * out))
        else:
            r.pose(corpo=(0, 0, 0, 0, 0, 0.05 * k), almas=(0, 0, orbit), chama=(0, 0, 0, 0, 0, 0, 1 + 0.12 * k), foice=(0, 0.03 * k, 0))
    return r, pose


# quadro = lado do render em px; pés = altura dos pés a partir da base. attack e ability: (quadros, segundos),
# do começo do aviso ao último golpe de src/entities/enemies/.
KINDS = {
    "spearman": (spearman, 176, 52, {"attack": (10, 0.6)}),
    "bombardier": (bombardier, 144, 30, {"attack": (10, 0.6)}),
    "reaper": (reaper, 192, 56, {"attack": (14, 1.05)}),
    "banshee": (banshee, 160, 34, {"attack": (12, 0.8)}),
    "colossus": (colossus, 336, 84, {"attack": (14, 1.15), "ability": (12, 1.4)}),
    "lich": (lich, 320, 86, {"attack": (14, 1.1), "ability": (10, 0.75)}),
}
IDLE, WALK = (6, 1.2), (8, 0.72)


def stage(size, feet):
    """Câmera ortográfica com os pés em (size / 2, size - feet)."""
    scene = bpy.context.scene
    camera = bpy.data.objects.new("Câmera", bpy.data.cameras.new("Câmera"))
    camera.data.type = "ORTHO"
    camera.data.ortho_scale = size / PX
    scene.collection.objects.link(camera)
    camera.rotation_euler = (TILT, 0, 0)
    up = Vector((0, math.cos(TILT), math.sin(TILT)))
    back = Vector((0, -math.sin(TILT), math.cos(TILT)))
    camera.location = back * 30 + up * ((size / 2 - feet) / PX)
    scene.camera = camera
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 24
    scene.cycles.seed = 23
    scene.cycles.use_denoising = False
    scene.cycles.max_bounces = 0
    scene.cycles.transparent_max_bounces = 48
    scene.cycles.filter_width = 1.0
    scene.render.resolution_x = scene.render.resolution_y = size
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.use_persistent_data = True
    scene.view_settings.view_transform = "Standard"
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene["arte"] = "Modelagem procedural original por Claude no Blender • sem assets externos"
    scene["origem"] = "tools/sprites/catacumba.py"
    return scene


args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
proof = None
if "--prova" in args:
    i = args.index("--prova")
    proof = args[i + 1]
    del args[i:i + 2]
temp = os.path.join(tempfile.mkdtemp(), "quadro.png")
for kind in args or KINDS:
    make, size, feet, attacks = KINDS[kind]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    materials.clear()
    rig, pose = make()
    scene = stage(size, feet)

    def shoot(anim, t, degrees):
        pose(anim, t)
        rig.root.rotation_euler = (0, 0, math.radians(degrees))
        scene.render.filepath = temp
        bpy.ops.render.render(write_still=True)
        return read_png(temp)

    if proof:
        shots = [shoot("idle", 0, d) for d in (0, 45, 78, 135, 180)] + [shoot("walk", 0.25, 45)]
        names = ["attack", "ability"] if "ability" in attacks else ["attack"]
        for name in names:
            shots += [shoot(name, t, 45) for t in (0.3, 0.48, 0.6, 0.72, 0.85, 1)]
        rows = [np.concatenate(shots[i:i + 6], 1) for i in range(0, len(shots), 6)]
        sheet = np.concatenate(rows, 0).astype(np.float32)
        alpha = sheet[..., 3:] / 255
        sheet[..., :3] = sheet[..., :3] * alpha + np.array([42, 38, 34]) * (1 - alpha)
        sheet[..., 3] = 255
        write_png(os.path.join(proof, kind + ".png"), sheet.astype(np.uint8))
        print("PROVA", kind)
        continue

    # `pose` sai pronta para inspeção: parado, de frente.
    pose("idle", 0)
    folder = os.path.join(ROOT, "art", "blender", kind)
    os.makedirs(folder, exist_ok=True)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(folder, kind + ".blend"), compress=True)

    plan = {"idle": (*IDLE, True), "walk": (*WALK, True), **{k: (*v, False) for k, v in attacks.items()}}
    shots = {}
    for d, angle in DIRS.items():
        for anim, (count, _, loop) in plan.items():
            for i in range(count):  # ciclo sem repetir o primeiro quadro; golpe até a última pose
                shots[d, anim, i] = shoot(anim, i / count if loop else i / (count - 1), angle)
    x0, y0, x1, y1 = (int(v) for v in bounds(list(shots.values()), MARGIN))
    assert x0 > 0 and y0 > 0 and x1 < size and y1 < size, f"{kind} não cabe no quadro: {(x0, y0, x1, y1)}"
    w, h = x1 - x0, y1 - y0
    columns = min(MAX_WIDTH // w, math.ceil(math.sqrt(len(shots) * h / w)))
    atlas = np.zeros((math.ceil(len(shots) / columns) * h, columns * w, 4), np.uint8)
    place = {}
    for i, (key, pixels) in enumerate(shots.items()):
        x, y = i % columns * w, i // columns * h
        atlas[y:y + h, x:x + w] = pixels[y0:y1, x0:x1]
        place[key] = {"x": x, "y": y, "w": w, "h": h}

    def frames(anim, count):
        return {d: [place[d, anim, i] for i in range(count)] for d in DIRS}

    anims = {}
    for name in ("idle", "walk", "attack", "dash", "ability", "hurt", "death"):
        if name in plan:
            count, seconds, loop = plan[name]
            anims[name] = {"fps": count / seconds, "loop": loop, "frames": frames(name, count)}
        else:  # não usada pelo jogo
            anims[name] = {"fps": 1, "loop": False, "frames": frames("idle", 1)}
    base = os.path.join(ROOT, "public", "sprites", kind)
    write_png(base + ".png", atlas)
    with open(base + ".json", "w", encoding="utf-8", newline="\n") as f:
        json.dump({"image": kind + ".png", "pivot": {"x": size // 2 - x0, "y": size - feet - y0}, "anims": anims}, f, separators=(",", ":"))
        f.write("\n")
    print("OK", kind, "quadro", (w, h), "atlas", atlas.shape[1::-1], "KB", os.path.getsize(base + ".png") // 1024)
