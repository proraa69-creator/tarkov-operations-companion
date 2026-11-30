"""
The winter schemes' pictures (src/styles/theme-winter.css, src/styles/winterEffects.css), made here, not drawn or taken:
frost ferns for the window's corners, a roll of snow for the blocks' tops, a starry sky, and the light of the sun through ice
(caustics). Seeded: the same pictures every run. The thick ice of «Лёд» and its ice axe: ice_fracture.py, ice_axe_front.py.

    python scripts/textures/winter.py   (numpy, Pillow)  ->  src/assets/textures/winter/*.webp
"""
import math
import os
import random

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter

OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'src', 'assets', 'textures', 'winter')
os.makedirs(OUT, exist_ok=True)


def save(image, name, quality=88):
    image.save(os.path.join(OUT, name), 'WEBP', quality=quality, method=6)
    print(name, image.size, os.path.getsize(os.path.join(OUT, name)) // 1024, 'KB')


# ---------------------------------------------------------------------------------------------------------------- noise
def periodic_noise(size, cells, rng):
    """Value noise that tiles: a lattice of `cells`x`cells` random values, smoothly interpolated."""
    lattice = rng.random((cells, cells))
    coords = np.arange(size) / size * cells
    i = np.floor(coords).astype(int)
    f = coords - i
    u = f * f * (3 - 2 * f)
    i0 = i % cells
    i1 = (i + 1) % cells
    a = lattice[np.ix_(i0, i0)]
    b = lattice[np.ix_(i0, i1)]
    c = lattice[np.ix_(i1, i0)]
    d = lattice[np.ix_(i1, i1)]
    uy = u[:, None]
    ux = u[None, :]
    return (a * (1 - ux) + b * ux) * (1 - uy) + (c * (1 - ux) + d * ux) * uy


def fbm(size, base, octaves, rng):
    total = np.zeros((size, size))
    amp = 0.5
    norm = 0
    for o in range(octaves):
        total += amp * periodic_noise(size, base * (2 ** o), rng)
        norm += amp
        amp *= 0.5
    return total / norm


# ----------------------------------------------------------------------------------------------------------- frost ferns
def frost_corner(name, seed, corner, size=1024):
    """
    Window frost: feather-like ferns growing from the corner and its two edges inwards, each a stem with side branches at
    60 degrees (ice grows in hexagonal directions), the long side branches branching again; dense and fine at the corner,
    fewer and longer towards the middle, over a faint haze of frost. Drawn twice as large and scaled down for clean lines.
    """
    rng = random.Random(seed)
    big = size * 2
    mask = Image.new('L', (big, big), 0)
    draw = ImageDraw.Draw(mask)
    cx = big if 'right' in corner else 0
    cy = big if 'bottom' in corner else 0
    sx = -1 if 'right' in corner else 1
    sy = -1 if 'bottom' in corner else 1

    def branch(x, y, angle, length, width, level, value):
        steps = max(2, int(length / 6))
        dx = math.cos(angle)
        dy = math.sin(angle)
        curve = rng.uniform(-0.004, 0.004)
        px, py = x, y
        side = 0
        for s in range(steps):
            t = s / steps
            angle += curve
            dx = math.cos(angle)
            dy = math.sin(angle)
            nx = px + dx * (length / steps)
            ny = py + dy * (length / steps)
            w = max(1, int(round(width * (1 - t * 0.75))))
            draw.line([(px, py), (nx, ny)], fill=int(value * (1 - t * 0.35)), width=w)
            # side branches at +-60 degrees, alternating, shorter towards the tip
            if level < 2 and s > 0 and s % (2 if level == 0 else 1) == 0:
                side_len = length * (0.32 if level == 0 else 0.42) * (1 - t) * rng.uniform(0.55, 1.15)
                if side_len > 7:
                    turn = math.radians(60) * (1 if side % 2 == 0 else -1) + rng.uniform(-0.12, 0.12)
                    branch(nx, ny, angle + turn, side_len, max(1, width * 0.55), level + 1, value * 0.8)
                    if level == 0 and rng.random() < 0.85:
                        branch(nx, ny, angle - turn, side_len * rng.uniform(0.7, 1.0), max(1, width * 0.5), level + 1, value * 0.75)
                side += 1
            px, py = nx, ny

    # ferns starting along the two edges of the corner, pointing inwards
    for edge in ('h', 'v'):
        count = 26
        for n in range(count):
            along = (n + rng.random()) / count
            dist = along ** 1.6 * big * 0.95
            if edge == 'h':
                x, y = cx + sx * dist, cy + sy * rng.uniform(0, 14)
                base_angle = math.atan2(sy, 0) + sx * rng.uniform(-0.5, 0.25)
            else:
                x, y = cx + sx * rng.uniform(0, 14), cy + sy * dist
                base_angle = math.atan2(0, sx) + sy * rng.uniform(-0.25, 0.5)
            near = 1 - along
            length = rng.uniform(90, 260) * (0.5 + 1.3 * near)
            branch(x, y, base_angle, length, rng.uniform(3, 5.5), 0, int(rng.uniform(170, 245)))
    # a few long ones from the very corner, diagonally in
    for n in range(7):
        angle = math.atan2(sy, sx) + rng.uniform(-0.55, 0.55)
        branch(cx + sx * rng.uniform(0, 40), cy + sy * rng.uniform(0, 40), angle, rng.uniform(380, 720), 6, 0, 235)

    # the haze of frost, thickest in the corner
    yy, xx = np.mgrid[0:big, 0:big]
    d = np.hypot((xx - cx) / big, (yy - cy) / big)
    nrng = np.random.default_rng(seed)
    haze = np.clip(1 - d / 0.85, 0, 1) ** 2.2 * (0.35 + 0.65 * nrng.random((big, big)) ** 3) * 70
    lines = np.asarray(mask, dtype=np.float64)
    glow = np.asarray(mask.filter(ImageFilter.GaussianBlur(5)), dtype=np.float64) * 0.55
    fade = np.clip(1.15 - d / 1.0, 0, 1) ** 0.8
    alpha = np.clip(np.maximum(lines, glow) + haze, 0, 255) * fade
    alpha_img = Image.fromarray(alpha.astype(np.uint8), 'L').resize((size, size), Image.LANCZOS)
    rgb = Image.new('RGB', (size, size), (238, 247, 255))
    out = rgb.copy()
    out.putalpha(alpha_img)
    save(out, name, 86)


def frost_edge(name, seed, size=640):
    """
    Window frost grown from the middle of an edge (the top one; turned for the others), for frost part way along a block's
    edge rather than in its corner (owner, 26.11.2026: «Может где-то там частично посередине… появиться»): the same ferns as
    frost_corner, starting from the edge, thickest at its middle and thinning out to nothing at both sides, so the picture
    has no hard side wherever it sits along an edge. Saved for the top, the bottom and the right edge.
    """
    rng = random.Random(seed)
    big = size * 2
    mask = Image.new('L', (big, big), 0)
    draw = ImageDraw.Draw(mask)
    cx = big / 2

    def branch(x, y, angle, length, width, level, value):
        steps = max(2, int(length / 6))
        curve = rng.uniform(-0.004, 0.004)
        px, py = x, y
        side = 0
        for s in range(steps):
            t = s / steps
            angle += curve
            nx = px + math.cos(angle) * (length / steps)
            ny = py + math.sin(angle) * (length / steps)
            draw.line([(px, py), (nx, ny)], fill=int(value * (1 - t * 0.35)), width=max(1, int(round(width * (1 - t * 0.75)))))
            if level < 2 and s > 0 and s % (2 if level == 0 else 1) == 0:
                side_len = length * (0.32 if level == 0 else 0.42) * (1 - t) * rng.uniform(0.55, 1.15)
                if side_len > 7:
                    turn = math.radians(60) * (1 if side % 2 == 0 else -1) + rng.uniform(-0.12, 0.12)
                    branch(nx, ny, angle + turn, side_len, max(1, width * 0.55), level + 1, value * 0.8)
                    if level == 0 and rng.random() < 0.85:
                        branch(nx, ny, angle - turn, side_len * rng.uniform(0.7, 1.0), max(1, width * 0.5), level + 1, value * 0.75)
                side += 1
            px, py = nx, ny

    # ferns starting along the edge, most of them near its middle, pointing in (down), longest in the middle
    for n in range(34):
        offset = rng.gauss(0, 0.2) * big
        offset = max(-big * 0.42, min(big * 0.42, offset))
        near = 1 - abs(offset) / (big * 0.45)
        angle = math.pi / 2 + rng.uniform(-0.6, 0.6) + (offset / big) * 0.8
        branch(cx + offset, rng.uniform(0, 14), angle, rng.uniform(170, 420) * (0.45 + 1.2 * near), rng.uniform(3.5, 6), 0, int(rng.uniform(170, 245)))
    for n in range(6):
        branch(cx + rng.uniform(-80, 80), rng.uniform(0, 30), math.pi / 2 + rng.uniform(-0.7, 0.7), rng.uniform(600, 950), 7, 0, 235)
    yy, xx = np.mgrid[0:big, 0:big]
    d = np.hypot((xx - cx) / big * 1.25, yy / big)
    nrng = np.random.default_rng(seed)
    haze = np.clip(1 - d / 0.8, 0, 1) ** 2.2 * (0.35 + 0.65 * nrng.random((big, big)) ** 3) * 70
    lines = np.asarray(mask, dtype=np.float64)
    glow = np.asarray(mask.filter(ImageFilter.GaussianBlur(5)), dtype=np.float64) * 0.55
    # nothing at the picture's sides or its far edge
    side_fade = np.clip(np.sin(np.clip(xx / big, 0, 1) * math.pi) * 1.6, 0, 1) ** 1.4
    fade = np.clip(1.15 - d / 1.0, 0, 1) ** 0.8 * side_fade
    alpha = np.clip(np.maximum(lines, glow) + haze, 0, 255) * fade
    alpha_img = Image.fromarray(alpha.astype(np.uint8), 'L').resize((size, size), Image.LANCZOS)
    out = Image.new('RGB', (size, size), (238, 247, 255))
    out.putalpha(alpha_img)
    save(out, name.replace('{edge}', 'top'), 86)
    save(out.rotate(180), name.replace('{edge}', 'bottom'), 86)
    save(out.rotate(-90, expand=True), name.replace('{edge}', 'right'), 86)


# ------------------------------------------------------------------------------------------------------------- snow cap
def snow_cap(name, seed, width=1200, height=56):
    """A roll of snow lying along a block's top edge: soft rounded drifts, lit from above and blue-grey in their own shade
    near the edge, glints, and lumps curling over the edge. Tiles across (the drifts are whole periods of the width).
    Shown at half size (600 x 28 CSS px), the block's edge at 34 px of the picture (17 CSS px)."""
    rng = np.random.default_rng(seed)
    x = np.arange(width) / width
    profile = np.zeros(width)
    for k, amp in ((3, 4.5), (7, 3.0), (13, 2.0), (23, 1.2), (41, 0.6), (77, 0.3)):
        profile += amp * np.sin(2 * np.pi * (k * x + rng.random()))
    base = 34  # the block's edge, in picture rows
    thick = 17 + profile  # the snow's thickness above the edge
    top = base - np.maximum(6, thick)
    yy = np.arange(height)[:, None]
    # lumps over the edge
    overhang = np.zeros(width)
    prng = random.Random(seed)
    for n in range(20):
        c = prng.uniform(0, width)
        w = prng.uniform(16, 52)
        h = prng.uniform(4, 15)
        d = np.minimum(np.abs(np.arange(width) - c), width - np.abs(np.arange(width) - c))
        overhang = np.maximum(overhang, h * np.clip(1 - (d / w) ** 2, 0, 1) ** 0.55)
    bottom = base + overhang
    inside = (yy >= top[None, :]) & (yy <= bottom[None, :])
    # rounded light: the surface faces up near the top, sideways and down near the edge and under the lumps
    v = (yy - top[None, :]) / np.maximum(4, bottom[None, :] - top[None, :])
    slope = np.gradient(top)
    light = 1.0 - 0.38 * np.clip(v, 0, 1.2) ** 1.6 + 0.06 * np.clip(-slope, -1, 1)
    soft_top = np.clip((yy - top[None, :]) * 0.9 + 0.35, 0, 1)
    soft_low = np.clip((bottom[None, :] - yy) * 0.9 + 0.5, 0, 1)
    alpha = inside * np.minimum(soft_top, soft_low)
    grain = rng.random((height, width))
    sparkle = (grain > 0.993) * 22 * (v < 0.6)
    r = 236 * light + sparkle
    g = 242 * light + sparkle
    b = 255 * np.minimum(1, light + 0.07) + sparkle * 0.4
    rgb = np.stack([np.clip(r, 0, 255), np.clip(g, 0, 255), np.clip(b, 0, 255)], -1)
    image = Image.fromarray(rgb.astype(np.uint8), 'RGB')
    image.putalpha(Image.fromarray((np.clip(alpha, 0, 1) * 252).astype(np.uint8), 'L').filter(ImageFilter.GaussianBlur(0.5)))
    save(image, name, 90)


# ---------------------------------------------------------------------------------------------------------------- stars
def stars(name, seed, size=1024, count=550):
    """A night sky that tiles: mostly faint stars, some bright with a soft halo, a few tinted blue or gold. Half as many as at
    first (owner, 26.11.2026: «уменьши количество звезд в 2 раза. А то непонятно, где снег, где звезды»)."""
    prng = random.Random(seed)
    image = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    glow = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    glow_draw = ImageDraw.Draw(glow)
    for n in range(count):
        x, y = prng.uniform(0, size), prng.uniform(0, size)
        mag = prng.random() ** 3.2
        tint = prng.random()
        colour = (190, 214, 255) if tint < 0.18 else (255, 232, 196) if tint < 0.26 else (246, 248, 255)
        r = 0.45 + mag * 1.3
        a = int(70 + 185 * mag)
        for dx in (-size, 0, size):
            for dy in (-size, 0, size):
                draw.ellipse([x + dx - r, y + dy - r, x + dx + r, y + dy + r], fill=colour + (a,))
                if mag > 0.55:
                    g = r * 4
                    glow_draw.ellipse([x + dx - g, y + dy - g, x + dx + g, y + dy + g], fill=colour + (int(40 * mag),))
    glow = glow.filter(ImageFilter.GaussianBlur(3))
    out = Image.alpha_composite(glow, image)
    save(out, name, 90)


# ------------------------------------------------------------------------------------------------------------- caustics
def caustics(name, seed, size=512):
    """Sunlight through rippled ice: thin bright webs where the light is focused, tiling."""
    rng = np.random.default_rng(seed)
    points = rng.random((22, 2)) * size
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float64)
    warp = (fbm(size, 3, 3, rng) - 0.5) * 26
    xw = xx + warp
    yw = yy + np.roll(warp, size // 3, axis=0)
    f1 = np.full((size, size), 1e9)
    f2 = np.full((size, size), 1e9)
    for px, py in points:
        for ox in (-size, 0, size):
            for oy in (-size, 0, size):
                dist = np.hypot(xw - px - ox, yw - py - oy)
                closer = dist < f1
                f2 = np.where(closer, f1, np.minimum(f2, dist))
                f1 = np.where(closer, dist, f1)
    edge = f2 - f1
    web = np.exp(-edge / 2.2) + 0.35 * np.exp(-edge / 7)
    alpha = np.clip(web * 0.85, 0, 1)
    image = Image.new('RGB', (size, size), (205, 248, 255))
    image.putalpha(Image.fromarray((alpha * 255).astype(np.uint8), 'L').filter(ImageFilter.GaussianBlur(0.8)))
    save(image, name, 86)


if __name__ == '__main__':
    frost_corner('frost-corner.webp', 11, 'top-right')
    frost_corner('frost-corner-2.webp', 23, 'bottom-left', 900)
    frost_corner('frost-corner-3.webp', 37, 'bottom-right')
    frost_edge('frost-edge-{edge}.webp', 41)
    snow_cap('snow-cap.webp', 7)
    stars('stars.webp', 3)
    caustics('caustics.webp', 9)
