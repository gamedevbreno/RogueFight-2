"""
Refaz o atlas de um personagem em oito direções a partir de art/blender/<pasta>/v3-animacao.blend.

  blender -b --factory-startup --disable-autoexec art/blender/chaser/v3-animacao.blend \
    --python-exit-code 1 --python tools/sprites/personagens.py -- chaser

O JSON atual diz quais quadros cada animação usa: cada quadro "down" dele é procurado no render novo.
Se algum não bater, o script para sem gravar nada.
"""
import json
import math
import os
import sys
import tempfile

import bpy
import numpy as np
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from atlas import bounds, read_png, write_png  # noqa: E402

MAX_WIDTH = 4096
MARGIN = 3          # o contorno do jogador ocupa 2 px em volta
TOLERANCE = 6.0     # diferença aceita entre o quadro atual e o render; pose ou ângulo errado passa de 9

kind = sys.argv[sys.argv.index("--") + 1]
# Giro do rig em graus. A frente do modelo é -Y, virada para a câmera. De lado, o corpo fica um pouco
# aberto para mostrar o rosto: 80 graus nos jogáveis e 78 nos inimigos, como nos primeiros atlas.
SIDE = 80 if kind in ("swordsman", "mage") else 78
DIRS = {"down": 0, "downRight": 45, "right": SIDE, "upRight": 135,
        "up": 180, "upLeft": 225, "left": 360 - SIDE, "downLeft": 315}
base = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "public", "sprites", kind)
with open(base + ".json", encoding="utf-8") as f:
    old = json.load(f)
sheet = read_png(base + ".png")

scene = bpy.context.scene
rig = next(o for o in bpy.data.objects if o.type == "ARMATURE")
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGBA"
sources = sorted({int(f) for k, v in scene.items() if k in old["anims"] and not isinstance(v, str) for f in v})
# Pés no render inteiro. O atlas pode ter sido recortado: a diferença até o pivô dele é o recorte.
feet = world_to_camera_view(scene, scene.camera, Vector((0, 0, 0)))
FEET = round(feet.x * scene.render.resolution_x), round((1 - feet.y) * scene.render.resolution_y)
CUT = FEET[0] - old["pivot"]["x"], FEET[1] - old["pivot"]["y"]
temp = os.path.join(tempfile.mkdtemp(), "quadro.png")


def shoot(frame, degrees):
    rig.rotation_euler = (0, 0, math.radians(degrees))
    scene.frame_set(frame)
    scene.render.filepath = temp
    bpy.ops.render.render(write_still=True)
    return read_png(temp)


def crop(rect):
    return sheet[rect["y"]:rect["y"] + rect["h"], rect["x"]:rect["x"] + rect["w"]].astype(int)


def difference(rendered, rect):
    a = rendered[CUT[1]:CUT[1] + rect["h"], CUT[0]:CUT[0] + rect["w"]].astype(int)
    b = crop(rect)
    # A cor pesa pelo alfa: pixel transparente não conta.
    return np.abs(a * (a[..., 3:] / 255) - b * (b[..., 3:] / 255)).mean() + np.abs(a[..., 3] - b[..., 3]).mean()


def key(rect):
    return rect["x"], rect["y"]


shots = {(f, d): shoot(f, a) for d, a in DIRS.items() for f in sources}
which, worst = {}, 0.0
for anim in old["anims"].values():
    for rect in anim["frames"]["down"]:
        if key(rect) in which:
            continue
        scores = [(difference(shots[f, "down"], rect), f) for f in sources]
        score, frame = min(scores)
        worst = max(worst, score)
        which[key(rect)] = frame
wrong = []
for name, anim in old["anims"].items():
    for d in ("up", "left", "right"):
        for i, rect in enumerate(anim["frames"][d]):
            score = difference(shots[which[key(anim["frames"]["down"][i])], d], rect)
            worst = max(worst, score)
            if score > TOLERANCE:
                wrong.append((name, d, i, round(score, 2)))
if worst > TOLERANCE:
    print("FALHOU", kind, "diferença", round(worst, 2), wrong[:8])
    sys.exit(1)

used = [(f, d) for d in DIRS for f in sorted(set(which.values()))]
x0, y0, x1, y1 = (int(v) for v in bounds([shots[u] for u in used], MARGIN))
w, h = x1 - x0, y1 - y0
columns = min(MAX_WIDTH // w, math.ceil(math.sqrt(len(used) * h / w)))
rows = math.ceil(len(used) / columns)
atlas = np.zeros((rows * h, columns * w, 4), np.uint8)
place = {}
for i, u in enumerate(used):
    x, y = i % columns * w, i // columns * h
    atlas[y:y + h, x:x + w] = shots[u][y0:y1, x0:x1]
    place[u] = {"x": x, "y": y, "w": w, "h": h}

new = {
    "image": old["image"],
    "pivot": {"x": FEET[0] - x0, "y": FEET[1] - y0},
    "anims": {name: {
        "fps": anim["fps"], "loop": anim["loop"],
        "frames": {d: [place[which[key(r)], d] for r in anim["frames"]["down"]] for d in DIRS},
    } for name, anim in old["anims"].items()},
}
write_png(base + ".png", atlas)
with open(base + ".json", "w", encoding="utf-8", newline="\n") as f:
    json.dump(new, f, ensure_ascii=False, separators=(",", ":"))
    f.write("\n")
print("OK", kind, "pés", FEET, "recorte", CUT, "diferença máxima", round(float(worst), 3), "quadro", (w, h), "atlas", atlas.shape[1::-1],
      "KB", os.path.getsize(base + ".png") // 1024)
