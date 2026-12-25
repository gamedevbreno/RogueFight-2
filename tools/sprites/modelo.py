"""
Base dos personagens modelados por script: materiais, peças presas a juntas, câmera e exportação do atlas.
Usada por catacumba.py e herois.py.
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


IDLE, WALK = (6, 1.2), (8, 0.72)


def stage(size, feet, source):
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
    scene["origem"] = "tools/sprites/" + source
    return scene


PROOF_TIMES = (0.3, 0.48, 0.6, 0.72, 0.85, 1)


def generate(kinds, source):
    """`kinds`: nome -> (modelo, lado do quadro, altura dos pés, {animação: (quadros, segundos)}). Lê a linha de comando."""
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    proof = None
    if "--prova" in args:
        i = args.index("--prova")
        proof = args[i + 1]
        del args[i:i + 2]
    temp = os.path.join(tempfile.mkdtemp(), "quadro.png")
    for kind in args or kinds:
        make, size, feet, attacks = kinds[kind]
        bpy.ops.wm.read_factory_settings(use_empty=True)
        materials.clear()
        rig, pose = make()
        scene = stage(size, feet, source)

        def shoot(anim, t, degrees):
            pose(anim, t)
            rig.root.rotation_euler = (0, 0, math.radians(degrees))
            scene.render.filepath = temp
            bpy.ops.render.render(write_still=True)
            return read_png(temp)

        if proof:
            shots = [shoot("idle", 0, d) for d in (0, 45, 78, 135, 180)] + [shoot("walk", 0.25, 45)]
            for name in attacks:
                if name not in ("idle", "walk"):
                    shots += [shoot(name, t, 45) for t in PROOF_TIMES]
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

        plan = {k: (*v, k in ("idle", "walk")) for k, v in {"idle": IDLE, "walk": WALK, **attacks}.items()}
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
