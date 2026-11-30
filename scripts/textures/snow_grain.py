"""
The snow lying on the blocks, seen close: flakes and grains packed together (owner, 26.11.2026: «Сделай текстуру снега более
реалистичную, такую хлопьями, чтобы она не просто как белый кусок была, а прям чтобы у нее была текстура снега»).
A height field of grains — round ones and flat flakes, big and small, piled in two layers — lit from the upper left: each
grain bright on its lit side, shaded on the other, the hollows between them cool blue-grey (light bouncing in the snow),
broad soft lumps over it all, and a few points that glitter. Tiles. SnowDrifts.tsx fills the drifts and the snow jammed between
the blocks with it.
Seeded: the same picture every run.

    python scripts/textures/snow_grain.py [out.webp]   (numpy, Pillow)  ->  src/assets/textures/winter/snow.webp
"""
import math
import os
import sys

import numpy as np
from PIL import Image

OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'src', 'assets', 'textures', 'winter', 'snow.webp')
SIZE = 256
SCALE = 4
BIG = SIZE * SCALE


def periodic_noise(size, cells, rng):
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


def blur_wrap(img, sigma):
    """A gaussian blur that wraps round the edges (the picture tiles)."""
    n = img.shape[0]
    k = np.fft.fftfreq(n)
    g = np.exp(-2 * (math.pi * sigma) ** 2 * (k[:, None] ** 2 + k[None, :] ** 2))
    return np.real(np.fft.ifft2(np.fft.fft2(img) * g))


def stamp(field, x, y, kernel):
    """Adds `kernel` centred at (x, y), wrapping round, keeping the higher of the two (grains lie on each other)."""
    h, w = kernel.shape
    ys = (np.arange(h) + int(y) - h // 2) % BIG
    xs = (np.arange(w) + int(x) - w // 2) % BIG
    block = field[np.ix_(ys, xs)]
    field[np.ix_(ys, xs)] = np.maximum(block, kernel)


def grain(radius, flat, angle, base):
    """A grain's height: a round cap, or a flake — a flattened, turned ellipse with a few points."""
    r = int(math.ceil(radius * 1.6)) + 2
    yy, xx = np.mgrid[-r:r + 1, -r:r + 1].astype(float)
    ca, sa = math.cos(angle), math.sin(angle)
    u = (xx * ca + yy * sa) / radius
    v = (-xx * sa + yy * ca) / (radius * flat)
    d2 = u * u + v * v
    if flat < 0.8:
        # a flake: six blunt points round its edge
        theta = np.arctan2(v, u)
        d2 = d2 / (1 + 0.18 * np.cos(6 * theta)) ** 2
    cap = np.sqrt(np.clip(1 - d2, 0, 1)) * radius * (0.55 if flat < 0.8 else 1.0)
    return np.where(d2 < 1, base + cap, 0)


def main():
    out = sys.argv[1] if len(sys.argv) > 1 else OUT
    rng = np.random.default_rng(20261126)
    height = np.zeros((BIG, BIG))
    # the lower layer: many small grains packed close; the upper one: fewer, bigger, flakes among them
    for count, small, large, base in ((5200, 1.6, 3.6, 0.0), (1500, 2.8, 6.5, 1.2)):
        for _ in range(count):
            radius = (small + (large - small) * rng.random() ** 1.8) * SCALE / 2
            flat = 1.0 if rng.random() < 0.62 else rng.uniform(0.35, 0.6)
            stamp(height, rng.uniform(0, BIG), rng.uniform(0, BIG), grain(radius, flat, rng.uniform(0, math.pi), base * SCALE))
    # broad soft lumps of the snow's surface
    lumps = periodic_noise(BIG, 4, rng) * 0.6 + periodic_noise(BIG, 9, rng) * 0.3 + periodic_noise(BIG, 22, rng) * 0.1
    surface = height + lumps * 9 * SCALE

    # light from the upper left, a little from the front
    gy, gx = np.gradient(surface)
    gy = (np.roll(surface, -1, 0) - np.roll(surface, 1, 0)) / 2
    gx = (np.roll(surface, -1, 1) - np.roll(surface, 1, 1)) / 2
    nx, ny, nz = -gx, -gy, np.full_like(gx, 1.6)
    norm = np.sqrt(nx * nx + ny * ny + nz * nz)
    light = np.array([-0.5, -0.62, 0.6])
    light /= np.linalg.norm(light)
    lambert = np.clip((nx * light[0] + ny * light[1] + nz * light[2]) / norm, 0, 1)
    # the hollows between the grains: what is lower than its surroundings gets less light
    cavity = np.clip((blur_wrap(height, 3.0 * SCALE) - height) / (2.2 * SCALE), 0, 1)
    shade = np.clip(0.34 + 0.78 * lambert - 0.5 * cavity, 0, 1.08)
    # the lumps' own hollows, cool
    hollow = np.clip((0.55 - lumps) * 1.6, 0, 1) * 0.35

    white = np.array([253, 254, 255], float)
    cool = np.array([186, 204, 230], float)
    deep = np.array([150, 172, 200], float)
    t = np.clip(shade, 0, 1)[..., None]
    rgb = cool * (1 - t) + white * t
    rgb = rgb * (1 - hollow[..., None]) + deep * hollow[..., None] * 0.6 + rgb * hollow[..., None] * 0.4
    rgb += np.clip(shade - 1, 0, None)[..., None] * 120

    small = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8), 'RGB').resize((SIZE, SIZE), Image.LANCZOS)
    pixels = np.asarray(small).astype(float)
    # the glitter: a few points where a flake catches the light square on
    for _ in range(70):
        x, y = rng.integers(0, SIZE, 2)
        pixels[y, x] = 255
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            pixels[(y + dy) % SIZE, (x + dx) % SIZE] = np.maximum(pixels[(y + dy) % SIZE, (x + dx) % SIZE], 238)
    Image.fromarray(np.clip(pixels, 0, 255).astype(np.uint8), 'RGB').save(out, 'WEBP', quality=86, method=6)
    print(out, os.path.getsize(out), 'bytes')


if __name__ == '__main__':
    main()
