"""
Modela, anima e renderiza o Arqueiro e a Lutadora em oito direções.

  blender -b --factory-startup --python-exit-code 1 --python tools/sprites/herois.py -- [archer|fighter] [--prova pasta]

O modelo é o próprio script, com as peças de modelo.py. Frente em -Y; "D" é o lado +X, à direita da tela de frente.
O Espadachim e a Maga vêm de arquivos .blend: personagens.py.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from modelo import TAU, Rig, ease, generate  # noqa: E402

INK, WHITE = "#1b1420", "#fff8ee"
GOLD = "#f2b84b"
LINE = 0.035
SIDES = (("E", -1), ("D", 1))


def swing(t):
    return math.sin(TAU * t)


def bump(t, a, b, c, d):
    """Sobe de `a` a `b` e desce de `c` a `d`."""
    return ease(t, a, b) - ease(t, c, d)


def face(r, skin, iris, brow, lashes=False):
    """Cabeça com a base em z = 0 da junta: rosto liso, olhos grandes de anime."""
    r.ball("cabeça", (0, 0, 0.55), (0.6, 0.55, 0.56), skin, glow=True, line=LINE)
    r.ball("cabeça", (0, -0.1, 0.28), (0.4, 0.4, 0.26), skin, glow=True, line=0)
    for x in (-1, 1):
        turn = (0, 0, x * 0.42)
        r.ball("cabeça", (x * 0.25, -0.5, 0.46), (0.13, 0.05, 0.17), WHITE, turn, glow=True, line=0)
        r.ball("cabeça", (x * 0.245, -0.535, 0.445), (0.095, 0.045, 0.145), iris, turn, glow=True, line=0)
        r.ball("cabeça", (x * 0.24, -0.565, 0.44), (0.05, 0.03, 0.085), INK, turn, glow=True, line=0)
        r.ball("cabeça", (x * 0.21, -0.59, 0.52), 0.035, "#ffffff", glow=True, line=0)
        r.slab("cabeça", [(-0.15, 0), (0.15, 0), (0.13, 0.055), (-0.13, 0.055)], 0.05, INK, (x * 0.255, -0.53, 0.6), (0, x * 0.12, x * 0.42), glow=True, line=0)
        if lashes:
            r.rod("cabeça", (x * 0.37, -0.45, 0.62), (x * 0.47, -0.4, 0.68), 0.03, 0.01, INK, glow=True, line=0)
        r.slab("cabeça", [(-0.12, 0), (0.12, 0), (0.12, 0.045), (-0.12, 0.045)], 0.04, brow, (x * 0.25, -0.53, 0.72), (0, x * 0.2, x * 0.42), glow=True, line=0)
        r.ball("cabeça", (x * 0.58, 0.02, 0.44), (0.07, 0.1, 0.13), skin, line=LINE)
    r.slab("cabeça", [(-0.055, 0), (0.055, 0), (0.055, 0.03), (-0.055, 0.03)], 0.03, "#9a4a3c", (0, -0.5, 0.2), glow=True, line=0)


def lock(r, joint, a, b, w, color):
    """Mecha: cone achatado de `a` até a ponta `b`."""
    r.rod(joint, a, b, w, 0.01, color, sides=6, line=LINE)


def legs(r, cloth, boot, trim, wide=0.15):
    for s, x in SIDES:
        r.joint("perna" + s, "corpo", (x * 0.21, 0, 0.66))
        r.rod("perna" + s, (0, 0, 0.06), (0, 0, -0.34), wide * 1.15, wide, cloth, line=LINE)
        r.rod("perna" + s, (0, 0, -0.28), (0, 0, -0.56), wide * 1.15, wide * 1.05, boot, line=LINE)
        r.ball("perna" + s, (0, -0.09, -0.57), (0.16, 0.24, 0.1), boot, line=LINE)
        r.hoop("perna" + s, (0, 0, -0.27), wide * 1.1, 0.04, trim, line=0)


def arms(r, sleeve, lower, hand, size=0.13):
    for s, x in SIDES:
        r.joint("braço" + s, "tronco", (x * 0.37, 0, 0.5))
        r.ball("braço" + s, (0, 0, 0), 0.16, sleeve, line=LINE)
        r.rod("braço" + s, (0, 0, 0), (0, 0, -0.32), 0.13, 0.11, sleeve, line=LINE)
        r.joint("mão" + s, "braço" + s, (0, 0, -0.32))
        r.rod("mão" + s, (0, 0, 0.02), (0, 0, -0.26), 0.11, 0.12, lower, line=LINE)
        r.ball("mão" + s, (0, 0, -0.34), size, hand, line=LINE)


# ───────────── Arqueiro ─────────────
def archer():
    r = Rig()
    skin, hair, hair2 = "#f6c9a4", "#7d4a30", "#5a3326"
    cloth, dark, leather, wood = "#e3cd9c", "#3f7d46", "#6b3f2a", "#c07a3a"
    legs(r, "#4a4038", leather, GOLD)
    r.joint("tronco", "corpo", (0, 0, 0.7))
    r.lathe("tronco", [(0.2, 0.68), (0.36, 0.56), (0.33, 0.25), (0.36, 0.06), (0.46, -0.2)], cloth, sides=20, wave=0.05, size=(1, 0.8, 1), line=LINE)
    r.hoop("tronco", (0, 0, 0.1), 0.35, 0.06, leather, size=(1, 0.82, 1), line=LINE)
    r.ball("tronco", (0, -0.31, 0.1), (0.08, 0.05, 0.08), GOLD, line=0)
    r.slab("tronco", [(-0.34, 0.1), (-0.24, 0.1), (0.32, 0.56), (0.22, 0.6)], 0.05, leather, (0, -0.31, 0), (-0.05, 0, 0), line=0)
    # Capuz caído e capa curta nas costas.
    r.hoop("tronco", (0, 0.03, 0.62), 0.33, 0.12, dark, (0.12, 0, 0), (1, 0.92, 1), line=LINE)
    r.joint("capa", "tronco", (0, 0.24, 0.62), (0.16, 0, 0))
    r.slab("capa", [(-0.3, 0), (-0.52, -0.82), (-0.26, -0.98), (0, -0.84), (0.26, -0.98), (0.52, -0.82), (0.3, 0)], 0.07, dark, line=LINE)
    # Aljava.
    r.joint("aljava", "tronco", (-0.1, 0.42, 0.3), (0.1, -0.5, 0))
    r.rod("aljava", (0, 0, -0.42), (0, 0, 0.4), 0.13, 0.17, leather, line=LINE)
    r.hoop("aljava", (0, 0, 0.36), 0.17, 0.04, GOLD, line=0)
    for x, y in ((-0.08, 0), (0.07, 0.05), (0.02, -0.08)):
        r.rod("aljava", (x, y, 0.3), (x, y, 0.62), 0.025, 0.025, wood, line=0)
        r.slab("aljava", [(-0.08, 0), (0.08, 0), (0.08, 0.2), (0, 0.14), (-0.08, 0.2)], 0.04, "#d9f59a", (x, y, 0.56), line=LINE)
    r.joint("cabeça", "tronco", (0, -0.02, 0.62))
    face(r, skin, "#3f8f3a", hair2)
    # Cabelo curto e repicado.
    r.ball("cabeça", (0, 0.12, 0.7), (0.64, 0.56, 0.52), hair, line=LINE)
    for i, (x, z, l) in enumerate(((-0.48, 0.92, 0.42), (-0.26, 1.06, 0.45), (0.02, 1.08, 0.5), (0.3, 1.02, 0.45), (0.5, 0.88, 0.4))):
        lock(r, "cabeça", (x * 0.8, 0.05, z - 0.1), (x * 1.5 + 0.12, 0.0, z + l * 0.62), 0.24, hair if i % 2 else "#a0653f")
        lock(r, "cabeça", (x * 0.9, 0.36, z - 0.3), (x * 1.5, 0.85, z - 0.1 - l * 0.3), 0.26, hair2 if i % 2 else hair)
        lock(r, "cabeça", (x * 0.8, 0.42, z - 0.55), (x * 1.2, 0.72, z - 0.98), 0.22, hair if i % 2 else hair2)
    for x, dx, tip in ((-0.46, -0.1, 0.5), (-0.24, 0.02, 0.62), (0.0, 0.14, 0.66), (0.24, 0.12, 0.62), (0.46, 0.1, 0.48)):  # franja
        lock(r, "cabeça", (x, -0.34, 1.0), (x + dx, -0.66 + abs(x) * 0.35, tip + 0.06), 0.17, hair if x else "#a0653f")
    for x in (-1, 1):
        lock(r, "cabeça", (x * 0.56, -0.14, 0.78), (x * 0.62, -0.26, 0.2), 0.13, hair)
    arms(r, cloth, leather, skin)
    # Arco na mão D: de braço estendido, as pontas ficam na vertical e a corda para trás.
    r.joint("arco", "mãoD", (0, 0, -0.36))
    curve = [(s, 0.46 * s * s - (0.12 * max(0, abs(s) - 0.8) / 0.2)) for s in (-1, -0.8, -0.5, -0.2, 0.2, 0.5, 0.8, 1)]
    points = [(0, 0.95 * s, z) for s, z in curve]
    for a, b in zip(points, points[1:]):
        r.rod("arco", a, b, 0.06, 0.06, wood, sides=8, line=LINE)
    for p in (points[0], points[-1]):
        r.ball("arco", p, 0.075, GOLD, line=LINE)
    r.rod("arco", (0, -0.16, 0.01), (0, 0.16, 0.01), 0.085, 0.085, dark, line=LINE)
    low, high = points[0], points[-1]
    r.joint("solta", "arco", (0, 0, 0))
    r.rod("solta", low, high, 0.018, 0.018, "#fff4d0", glow=True, line=0)
    r.joint("puxada", "arco", (0, 0, 0))
    nock = (0, 0, 0.62)
    r.rod("puxada", low, nock, 0.018, 0.018, "#fff4d0", glow=True, line=0)
    r.rod("puxada", high, nock, 0.018, 0.018, "#fff4d0", glow=True, line=0)
    r.rod("puxada", nock, (0, 0, -0.34), 0.03, 0.03, "#ffe9b0", line=LINE)
    r.rod("puxada", (0, 0, -0.32), (0, 0, -0.56), 0.09, 0.01, "#d9f59a", sides=6, line=LINE)
    HIDE = (0, 0, 0, 0, 0, 0, 0.001)

    def aim(k, draw, lift=0.0, **more):
        """k = arco erguido; draw = corda puxada."""
        r.pose(**{
            "tronco": (0, 0, -0.55 * k), "cabeça": (-0.25 * lift, 0, 0.5 * k),
            "braçoD": (-1.5 * k - lift - 0.25 * (1 - k), -0.45 * (1 - k), 0.35 * k), "mãoD": (-0.25 * (1 - k), 0, 0),
            "arco": (-1.15 * (1 - k), 0.75 * (1 - k), 0.35 * k + 1.35 * (1 - k)),
            "braçoE": (-1.2 * k - lift * 0.8, 0.9 * k * draw, 0.5 * k * (1 - draw)), "mãoE": (-0.3 - 1.7 * k * draw, 0, 0),
            "puxada": () if draw > 0.45 else HIDE, "solta": HIDE if draw > 0.45 else (),
            "pernaE": (0.25 * k, 0.1 * k, 0), "pernaD": (-0.25 * k, -0.1 * k, 0), **more})

    def pose(anim, t):
        k = swing(t)
        if anim == "walk":
            aim(0, 0, corpo=(0.08, 0, 0, 0, 0, 0.09 * abs(k)), pernaE=(0.75 * k, 0, 0), pernaD=(-0.75 * k, 0, 0), braçoE=(-0.7 * k, 0.15, 0),
                braçoD=(-0.35 + 0.25 * k, -0.45, 0), capa=(0.35 + 0.1 * k, 0, 0), aljava=(0, 0.06 * k, 0))
        elif anim == "attack":  # a flecha já saiu: solta a corda, segue o tiro e pega outra
            loose = ease(t, 0, 0.15)
            back = ease(t, 0.55, 1)
            aim(1 - 0.35 * back, 1 - loose, corpo=(0.05, 0, 0, 0, 0.12 * loose * (1 - back), 0), capa=(0.45 * loose * (1 - back), 0, 0),
                braçoE=(-1.2, 1.3 + 0.35 * loose - 1.0 * back, 0), mãoE=(-1.9 + 1.5 * loose * (1 - back), 0, 0))
        elif anim == "ability":  # mira o céu e solta
            up, loose, back = ease(t, 0, 0.25), ease(t, 0.35, 0.5), ease(t, 0.75, 1)
            aim(up - 0.4 * back, 1 - loose, 0.95 * up * (1 - back), corpo=(-0.16 * up * (1 - back), 0, 0, 0, 0, -0.05 * up + 0.12 * bump(t, 0.35, 0.5, 0.6, 0.9)),
                capa=(0.3 * loose * (1 - back), 0, 0))
        elif anim == "dash":  # corrida baixa, com a capa ao vento
            low_ = bump(t, 0, 0.25, 0.75, 1)
            aim(0, 0, corpo=(0.55 * low_, 0, 0, 0, 0, -0.12 * low_), pernaE=(0.95 * low_, 0, 0), pernaD=(-0.95 * low_, 0, 0), cabeça=(-0.4 * low_, 0, 0),
                capa=(1.1 * low_, 0, 0), braçoE=(1.0 * low_, 0.2, 0), braçoD=(0.7 * low_, -0.5, 0))
        elif anim == "hurt":
            h = bump(t, 0, 0.25, 0.4, 1)
            aim(0, 0, corpo=(-0.32 * h, 0, 0, 0, 0.15 * h, 0), cabeça=(-0.3 * h, 0, 0.2 * h), braçoE=(-0.7 * h, 0.7 * h, 0), braçoD=(-0.8 * h - 0.2, -0.8 * h - 0.4, 0), pernaD=(-0.4 * h, 0, 0))
        elif anim == "death":
            fall_ = ease(t, 0.25, 0.85)
            aim(0, 0, corpo=(0.2 * ease(t, 0, 0.25) - 1.65 * fall_, 0, 0.35 * fall_, 0, 0.3 * fall_, 0.2 * fall_), pernaE=(-0.4 * bump(t, 0, 0.3, 0.6, 1), 0.2 * fall_, 0), pernaD=(-0.55 * fall_, -0.2 * fall_, 0),
                braçoE=(-0.3, 1.1 * fall_, 0), braçoD=(-0.3, -0.45 - 0.8 * fall_, 0), cabeça=(-0.2 * fall_, 0, 0.3 * fall_), capa=(-0.1 * fall_, 0, 0))
        else:
            aim(0, 0, tronco=(0, 0, 0, 0, 0, 0.025 * k), cabeça=(0.03 * k, 0, 0), capa=(0.04 * swing(t + 0.2), 0, 0), braçoE=(0, 0.14 + 0.03 * k, 0))
    return r, pose


# ───────────── Lutadora ─────────────
def fighter():
    r = Rig()
    skin, hair, hair2 = "#eeb088", "#c9382f", "#8f2230"
    cream, coral, dark, wine, iron = "#fff0d8", "#ff7d55", "#3a3148", "#7c2440", "#59506e"
    legs(r, dark, wine, GOLD, 0.155)
    r.joint("tronco", "corpo", (0, 0, 0.7))
    r.lathe("tronco", [(0.18, 0.66), (0.34, 0.54), (0.3, 0.26), (0.33, 0.08), (0.42, -0.06)], cream, sides=20, size=(1, 0.8, 1), line=LINE)
    r.slab("tronco", [(-0.05, 0.1), (0.05, 0.1), (0.24, 0.56), (0.13, 0.62), (0, 0.32), (-0.13, 0.62), (-0.24, 0.56)], 0.06, coral, (0, -0.28, 0), (-0.1, 0, 0), line=0)
    r.hoop("tronco", (0, 0, 0.08), 0.33, 0.075, coral, size=(1, 0.82, 1), line=LINE)
    for y, turn in ((-0.32, 0), (0.32, 0)):  # abas da túnica, na frente e atrás
        name = "aba" + ("F" if y < 0 else "T")
        r.joint(name, "tronco", (0, y, 0.04), (-0.12 if y < 0 else 0.12, 0, turn))
        r.slab(name, [(-0.18, 0), (-0.23, -0.5), (0, -0.6), (0.23, -0.5), (0.18, 0)], 0.05, cream, line=LINE)
        r.slab(name, [(-0.22, -0.42), (-0.23, -0.5), (0, -0.6), (0.23, -0.5), (0.22, -0.42), (0, -0.52)], 0.07, coral, line=0)
    r.joint("faixa", "tronco", (0.26, 0.26, 0.08), (0.3, 0, 0))  # pontas do cinto
    r.slab("faixa", [(-0.06, 0), (-0.1, -0.62), (0.04, -0.55), (0.06, 0)], 0.04, coral, line=LINE)
    r.joint("cabeça", "tronco", (0, -0.02, 0.6))
    face(r, skin, "#e08a1e", hair2, lashes=True)
    r.ball("cabeça", (0, 0.13, 0.68), (0.65, 0.55, 0.54), hair, line=LINE)
    for x, dx, tip in ((-0.48, -0.08, 0.42), (-0.25, -0.02, 0.64), (0.0, -0.12, 0.7), (0.25, 0.06, 0.64), (0.48, 0.08, 0.42)):
        lock(r, "cabeça", (x, -0.3, 1.02), (x + dx, -0.66 + abs(x) * 0.35, tip + 0.04), 0.18, hair if abs(x) != 0.25 else "#e8574a")
    for x in (-1, 1):
        lock(r, "cabeça", (x * 0.56, -0.14, 0.8), (x * 0.66, -0.3, 0.02), 0.13, hair)
    r.hoop("cabeça", (0, 0.06, 0.84), 0.61, 0.05, cream, (0.16, 0, 0), (1, 0.93, 1), line=0)
    # Rabo de cavalo alto.
    r.ball("cabeça", (0, 0.42, 1.12), 0.2, hair, line=LINE)
    r.hoop("cabeça", (0, 0.5, 1.18), 0.15, 0.06, GOLD, (-0.8, 0, 0), line=LINE)
    r.joint("rabo", "cabeça", (0, 0.54, 1.2))
    for x, y, z, w in ((0, 0.72, -0.95, 0.26), (-0.22, 0.6, -0.72, 0.2), (0.22, 0.6, -0.72, 0.2)):
        r.rod("rabo", (0, 0, 0), (x * 0.8, y * 0.62, 0.02), 0.13, w, hair if x else "#e8574a", sides=8, line=LINE)
        lock(r, "rabo", (x * 0.8, y * 0.6, 0.06), (x * 1.5, y, z), w, hair if x else "#e8574a")
    arms(r, skin, skin, iron, 0.1)
    for s, x in SIDES:  # manoplas grandes
        m = "mão" + s
        r.lathe(m, [(0.17, -0.02), (0.2, -0.1), (0.19, -0.24)], wine, sides=14, line=LINE)
        r.hoop(m, (0, 0, -0.04), 0.17, 0.045, GOLD, line=0)
        r.ball(m, (0, 0, -0.38), (0.24, 0.24, 0.22), iron, line=LINE)
        r.hoop(m, (0, 0, -0.44), 0.2, 0.05, GOLD, line=0)
        for i in range(3):
            r.ball(m, ((i - 1) * 0.12, -0.08, -0.58), 0.075, GOLD, line=0)

    # Guarda: punhos altos na frente do peito.
    def guard(**more):
        r.pose(**{"braçoE": (-0.75, 0.25, 0), "mãoE": (-1.35, 0, 0), "braçoD": (-0.75, -0.25, 0), "mãoD": (-1.35, 0, 0),
                  "pernaE": (-0.18, 0.1, 0), "pernaD": (0.18, -0.1, 0), **more})

    def pose(anim, t):
        k = swing(t)
        if anim == "walk":
            guard(corpo=(0.14, 0, 0, 0, 0, 0.1 * abs(k)), pernaE=(0.85 * k, 0, 0), pernaD=(-0.85 * k, 0, 0), braçoE=(-0.6 - 0.5 * k, 0.25, 0), braçoD=(-0.6 + 0.5 * k, -0.25, 0),
                  rabo=(0.3 + 0.12 * k, 0, 0.1 * swing(t + 0.2)), abaF=(-0.25 * abs(k), 0, 0), abaT=(0.3 * abs(k), 0, 0), faixa=(0.4, 0, 0))
        elif anim == "attack":  # três socos de quatro quadros: jab, direto e gancho
            i = round(t * 11)
            hit = (0.65, 1.0, 0.75, 0.2)[i % 4]
            if i // 4 < 2:
                s, o, x = ("E", "D", 1) if i // 4 == 0 else ("D", "E", -1)
                guard(tronco=(0.12 * hit, 0, 0.75 * x * hit), cabeça=(0, 0, -0.65 * x * hit), corpo=(0.1 * hit, 0, 0, 0, -0.22 * hit, -0.03 * hit), rabo=(0.35 * hit, 0, -0.5 * x * hit),
                      pernaE=(-0.45 * hit, 0.1, 0), pernaD=(0.5 * hit, -0.1, 0), **{"braço" + s: (-0.75 - 0.82 * hit, 0.25 * x * (1 - hit), -0.5 * x * hit), "mão" + s: (-1.35 * (1 - hit), 0, 0),
                                                                           "braço" + o: (-0.5, -0.35 * x, 0), "mão" + o: (-1.8, 0, 0)})
            else:  # gancho de baixo para cima
                guard(tronco=(-0.18 * hit, 0, 0.7 * hit), cabeça=(-0.2 * hit, 0, -0.55 * hit), corpo=(0, 0, 0.1 * hit, 0, -0.18 * hit, 0.3 * hit), rabo=(-0.35 * hit, 0, -0.3 * hit),
                      braçoE=(-0.6 - 1.75 * hit, 0.1, -0.25 * hit), mãoE=(-1.1 + 0.7 * hit, 0, 0), braçoD=(0.3 * hit, -0.4, 0), mãoD=(-1.6, 0, 0),
                      pernaE=(-0.9 * hit, 0, 0), pernaD=(0.35 * hit, 0, 0), abaF=(-0.6 * hit, 0, 0))
        elif anim == "ability":  # salta com o punho erguido e crava no chão
            jump, land, rise = bump(t, 0, 0.2, 0.3, 0.46), ease(t, 0.3, 0.46), ease(t, 0.8, 1)
            down = land * (1 - rise)
            up = ease(t, 0, 0.18) * (1 - land)
            guard(corpo=(0.15 * up + 0.5 * down, 0, 0, 0, 0, 1.15 * jump - 0.24 * down), tronco=(0.25 * down, 0, -0.5 * up + 0.5 * down), cabeça=(-0.35 * down, 0, 0.3 * up - 0.3 * down),
                  braçoE=(-2.9 * up - 0.75 * down - 0.75 * rise, 0.1, 0), mãoE=(-0.2 * up - 1.35 * rise, 0, 0), braçoD=(0.9 * down - 0.3 * up - 0.75 * rise, -0.6 * (1 - rise), 0),
                  pernaE=(-1.0 * up - 1.0 * down, 0, 0), pernaD=(0.8 * up + 0.7 * down, 0, 0), rabo=(-0.7 * up + 0.9 * down, 0, 0), abaF=(-0.7 * down, 0, 0), abaT=(0.6 * up, 0, 0))
        elif anim == "dash":
            low = bump(t, 0, 0.25, 0.75, 1)
            guard(corpo=(0.6 * low, 0, 0, 0, 0, -0.12 * low), cabeça=(-0.45 * low, 0, 0), pernaE=(0.95 * low, 0, 0), pernaD=(-0.95 * low, 0, 0), braçoE=(0.95 * low, 0.25, 0), mãoE=(-0.4, 0, 0),
                  rabo=(0.9 * low, 0, 0), abaT=(0.7 * low, 0, 0), faixa=(0.8 * low, 0, 0))
        elif anim == "hurt":
            h = bump(t, 0, 0.25, 0.4, 1)
            guard(corpo=(-0.32 * h, 0, 0, 0, 0.15 * h, 0), cabeça=(-0.3 * h, 0, -0.2 * h), braçoE=(-0.6, 0.25 + 0.7 * h, 0), braçoD=(-0.6, -0.25 - 0.7 * h, 0), pernaE=(-0.45 * h, 0, 0), rabo=(-0.4 * h, 0, 0))
        elif anim == "death":
            fall_ = ease(t, 0.25, 0.85)
            guard(corpo=(0.2 * ease(t, 0, 0.25) - 1.65 * fall_, 0, -0.35 * fall_, 0, 0.3 * fall_, 0.22 * fall_), braçoE=(-0.75 * (1 - fall_) - 0.2, 0.25 + 1.0 * fall_, 0), mãoE=(-1.35 * (1 - fall_), 0, 0),
                  braçoD=(-0.75 * (1 - fall_) - 0.2, -0.25 - 1.0 * fall_, 0), mãoD=(-1.35 * (1 - fall_), 0, 0), pernaE=(-0.5 * fall_, 0.2 * fall_, 0), pernaD=(0, -0.2 * fall_, 0),
                  cabeça=(-0.2 * fall_, 0, -0.3 * fall_), rabo=(-0.9 * fall_, 0, 0.3 * fall_))
        else:
            guard(corpo=(0, 0, 0, 0, 0, 0.05 * abs(k)), tronco=(0.05, 0, 0), braçoE=(-0.75 + 0.05 * k, 0.25, 0), braçoD=(-0.75 - 0.05 * k, -0.25, 0), rabo=(0.06 * k, 0, 0.08 * swing(t + 0.2)),
                  faixa=(0.08 * k, 0, 0))
    return r, pose


# Durações iguais às do Espadachim e da Maga; attack e ability seguem src/entities/archer.ts e fighter.ts.
COMMON = {"idle": (8, 1.0), "walk": (8, 0.5), "dash": (6, 0.2), "hurt": (6, 0.25), "death": (8, 0.8)}
generate({
    "archer": (archer, 160, 50, {**COMMON, "attack": (6, 0.3), "ability": (8, 0.4)}),
    "fighter": (fighter, 160, 50, {**COMMON, "attack": (12, 0.6), "ability": (9, 0.45)}),
}, "herois.py")
