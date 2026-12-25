"""PNG e montagem de atlas com numpy, dentro do Python do Blender."""
import struct
import zlib

import bpy
import numpy as np


def read_png(path):
    """RGBA de 8 bits, origem no alto. CHANNEL_PACKED evita que o Blender pré-multiplique a cor."""
    image = bpy.data.images.load(path, check_existing=False)
    image.colorspace_settings.name = "Non-Color"
    image.alpha_mode = "CHANNEL_PACKED"
    w, h = image.size
    data = np.empty(w * h * 4, np.float32)
    image.pixels.foreach_get(data)
    bpy.data.images.remove(image)
    return np.rint(data.reshape(h, w, 4)[::-1] * 255).astype(np.uint8)


def quantize(pixels, size=256, rounds=6):
    """Paleta RGBA por corte mediano e k-means, com a cor pesada pelo alfa. A cor 0 é a transparente."""
    flat = pixels.reshape(-1, 4)
    packed = flat.view(np.uint32).ravel()
    colors, inverse, count = np.unique(packed, return_inverse=True, return_counts=True)
    rgba = colors.view(np.uint8).reshape(-1, 4).astype(np.float32)
    clear = rgba[:, 3] == 0
    points = np.concatenate([rgba[:, :3] * (rgba[:, 3:] / 255), rgba[:, 3:]], 1)
    weight = np.sqrt(count.astype(np.float32))
    boxes = [np.nonzero(~clear)[0]]
    while len(boxes) < size - 1:
        spread = [np.ptp(points[b], axis=0).max() * weight[b].sum() ** 0.5 if len(b) > 1 else 0 for b in boxes]
        i = int(np.argmax(spread))
        if spread[i] == 0:
            break
        box = boxes.pop(i)
        box = box[np.argsort(points[box][:, np.ptp(points[box], axis=0).argmax()])]
        half = np.cumsum(weight[box])
        cut = min(max(int(np.searchsorted(half, half[-1] / 2)), 1), len(box) - 1)
        boxes += [box[:cut], box[cut:]]
    centers = np.stack([np.average(points[b], axis=0, weights=weight[b]) for b in boxes])
    solid = np.nonzero(~clear)[0]
    for step in range(rounds + 1):
        nearest = np.concatenate([
            ((points[part, None] - centers[None]) ** 2).sum(2).argmin(1)
            for part in np.array_split(solid, max(1, len(solid) // 20000))])
        if step == rounds:
            break
        total = np.bincount(nearest, weight[solid], len(centers))
        for channel in range(4):
            summed = np.bincount(nearest, weight[solid] * points[solid, channel], len(centers))
            centers[:, channel] = np.where(total > 0, summed / np.maximum(total, 1e-9), centers[:, channel])
    alpha = np.maximum(centers[:, 3:], 1)
    palette = np.zeros((len(centers) + 1, 4), np.uint8)
    palette[1:] = np.rint(np.clip(np.concatenate([centers[:, :3] / (alpha / 255), alpha], 1), 0, 255))
    index = np.zeros(len(colors), np.uint8)
    index[solid] = nearest + 1
    return palette, index[inverse].reshape(pixels.shape[:2])


def write_png(path, pixels):
    """PNG de 256 cores, como os primeiros atlas."""
    palette, index = quantize(np.ascontiguousarray(pixels))
    h, w = index.shape
    raw = np.concatenate([np.zeros((h, 1), np.uint8), index], 1).tobytes()

    def chunk(kind, body):
        return struct.pack(">I", len(body)) + kind + body + struct.pack(">I", zlib.crc32(kind + body))

    with open(path, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 3, 0, 0, 0))
                + chunk(b"PLTE", palette[:, :3].tobytes()) + chunk(b"tRNS", palette[:, 3].tobytes())
                + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))


def bounds(frames, margin):
    """Menor caixa que contém todos os quadros, com margem transparente: x0, y0, x1, y1."""
    alpha = np.max([f[..., 3] for f in frames], 0)
    ys, xs = np.nonzero(alpha.max(1))[0], np.nonzero(alpha.max(0))[0]
    h, w = alpha.shape
    return max(0, xs[0] - margin), max(0, ys[0] - margin), min(w, xs[-1] + 1 + margin), min(h, ys[-1] + 1 + margin)
